import { background, question, readPassage, type Store } from '../../server/background'

// The helper: a Cloudflare Pages Function, the only part of Remain that runs on a server.
// It keeps you signed in to Google, and asks Gemini for the background of a scripture. Your journal never passes through it: the app talks to Google Drive itself.

interface Env {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** For backgrounds: a key from Google AI Studio, and a KV namespace to save the answers in. */
  GEMINI_API_KEY?: string
  BACKGROUNDS?: Store
}
interface Context {
  request: Request
  env: Env
  params: { action: string }
}
/** What the sign-in cookie holds, encrypted so that only this helper can read it. */
interface Session {
  refreshToken: string
  id: string
  email: string
}

const DRIVE = 'https://www.googleapis.com/auth/drive.appdata' // this app's own hidden folder, and nothing else in Drive
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SESSION = 'remain_session'
const STARTED = 'remain_signin'
const YEAR = 365 * 86_400

// ---- Small tools ----

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const fromBase64url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const sha256 = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

const cookieKey = async (secret: string) =>
  crypto.subtle.importKey('raw', await sha256(`remain cookie ${secret}`), 'AES-GCM', false, ['encrypt', 'decrypt'])

async function seal(value: unknown, name: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new TextEncoder().encode(JSON.stringify(value))
  const additionalData = new TextEncoder().encode(name)
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, await cookieKey(secret), data)
  return `${base64url(iv)}.${base64url(new Uint8Array(sealed))}`
}

/** Reads a sealed cookie. Missing, changed or sealed with an older secret: undefined. */
async function unseal<T>(request: Request, name: string, secret: string): Promise<T | undefined> {
  const found = (request.headers.get('Cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))
  const [iv, data] = found?.slice(name.length + 1).split('.') ?? []
  if (!iv || !data) return undefined
  try {
    const additionalData = new TextEncoder().encode(name)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64url(iv), additionalData }, await cookieKey(secret), fromBase64url(data))
    return JSON.parse(new TextDecoder().decode(plain)) as T
  } catch {
    return undefined
  }
}

const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/api; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`

function reply(status: number, body: unknown, cookies: string[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  for (const c of cookies) headers.append('Set-Cookie', c)
  return new Response(JSON.stringify(body), { status, headers })
}

function backToApp(origin: string, result: string, cookies: string[]): Response {
  const headers = new Headers({ Location: `${origin}/#/sync/${result}`, 'Cache-Control': 'no-store' })
  for (const c of cookies) headers.append('Set-Cookie', c)
  return new Response(null, { status: 302, headers })
}

const askGoogle = (values: Record<string, string>) => fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(values) })

// ---- The actions ----

/** Gives the app the address of Google's sign-in page. */
async function signin(request: Request, origin: string, id: string, secret: string): Promise<Response> {
  const { email } = await request.json().catch(() => ({})) as { email?: unknown }
  const started = { state: random(), verifier: random() }
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: id,
    redirect_uri: `${origin}/api/callback`,
    response_type: 'code',
    scope: `openid email ${DRIVE}`,
    access_type: 'offline',
    state: started.state,
    code_challenge: base64url(await sha256(started.verifier)),
    code_challenge_method: 'S256',
    // Google only hands out a lasting sign-in when it shows its permission page.
    ...(typeof email === 'string' && email ? { prompt: 'consent', login_hint: email } : { prompt: 'consent select_account' }),
  }).toString()
  return reply(200, { url: url.toString() }, [cookie(STARTED, await seal(started, STARTED, secret), 600)])
}

/** Google sends the browser back here. */
async function callback(request: Request, origin: string, id: string, secret: string): Promise<Response> {
  const query = new URL(request.url).searchParams
  const clear = cookie(STARTED, '', 0)
  const started = await unseal<{ state: string; verifier: string }>(request, STARTED, secret)
  if (query.get('error') === 'access_denied') return backToApp(origin, 'cancelled', [clear])
  const code = query.get('code')
  if (!code || !started || query.get('state') !== started.state) return backToApp(origin, 'failed', [clear])

  const answer = await askGoogle({
    grant_type: 'authorization_code', code, code_verifier: started.verifier,
    client_id: id, client_secret: secret, redirect_uri: `${origin}/api/callback`,
  }).catch(() => undefined)
  if (!answer?.ok) return backToApp(origin, 'failed', [clear])
  const got = await answer.json() as { refresh_token?: string; id_token?: string; scope?: string }
  // Google's page lets people leave Drive unticked.
  if (!got.scope?.split(' ').includes(DRIVE)) return backToApp(origin, 'no-drive', [clear])
  if (!got.refresh_token || !got.id_token) return backToApp(origin, 'failed', [clear])
  // It came straight from Google over https, so its signature doesn't need checking again.
  const who = JSON.parse(new TextDecoder().decode(fromBase64url(got.id_token.split('.')[1]!))) as { sub: string; email?: string }
  const session: Session = { refreshToken: got.refresh_token, id: who.sub, email: who.email ?? '' }
  return backToApp(origin, 'signed-in', [clear, cookie(SESSION, await seal(session, SESSION, secret), YEAR)])
}

/** Swaps the sign-in cookie for a pass to Drive that lasts about an hour. */
async function token(request: Request, id: string, secret: string): Promise<Response> {
  const session = await unseal<Session>(request, SESSION, secret)
  if (!session) return reply(401, { error: 'signed-out' })
  const answer = await askGoogle({
    grant_type: 'refresh_token', refresh_token: session.refreshToken, client_id: id, client_secret: secret,
  }).catch(() => undefined)
  if (!answer?.ok) {
    const { error } = await answer?.json().catch(() => ({})) as { error?: string } ?? {}
    return error === 'invalid_grant' ? reply(401, { error: 'signed-out' }, [cookie(SESSION, '', 0)]) : reply(502, { error: 'google' })
  }
  const got = await answer.json() as { access_token: string; expires_in: number }
  // Sent again each time, so the cookie only runs out after a year without use.
  return reply(200, { token: got.access_token, seconds: got.expires_in, id: session.id, email: session.email },
    [cookie(SESSION, await seal(session, SESSION, secret), YEAR)])
}

/** Only for people who are signed in, so strangers can't use up the free limit. */
async function askAbout(request: Request, env: Env, secret: string, own: boolean): Promise<Response> {
  const session = await unseal<Session>(request, SESSION, secret)
  if (!session) return reply(401, { error: 'signed-out' })
  const body = await request.json().catch(() => undefined) as { question?: unknown; lang?: unknown } | null | undefined
  const passage = readPassage(body)
  if (!passage) return reply(400, { error: 'wrong-passage' })
  const lang = body?.lang === 'id' ? 'id' : 'en'
  const asked = typeof body?.question === 'string' ? body.question.trim() : ''
  if (own && (!asked || asked.length > 200)) return reply(400, { error: 'wrong-question' })
  if (!env.GEMINI_API_KEY || !env.BACKGROUNDS) return reply(503, { error: 'not-set-up' })
  // Counts are kept under scrambled IDs, so the storage never says who asked, or about which scripture.
  const scramble = async (text: string) => base64url(await sha256(`remain person ${secret} ${text}`))
  const person = await scramble(session.id)
  const { GEMINI_API_KEY: key, BACKGROUNDS: store } = env
  const { b, c1, c2, v1, v2 } = passage
  const result = await (own
    ? question(passage, lang, asked, person, await scramble(JSON.stringify([session.id, b, c1, c2, v1, v2])), key, store)
    : background(passage, lang, person, key, store)).catch(() => ({ error: 'failed' as const }))
  return reply(!('error' in result) ? 200 : result.error === 'failed' ? 502 : 429, result)
}

export async function onRequest({ request, env, params }: Context): Promise<Response> {
  const { origin } = new URL(request.url)
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = env
  if (params.action === 'callback' && request.method === 'GET') {
    return id && secret ? callback(request, origin, id, secret) : backToApp(origin, 'failed', [])
  }
  if (request.method !== 'POST') return reply(404, { error: 'not-found' })
  // Other websites can't use someone's sign-in.
  if (request.headers.get('Origin') !== origin) return reply(403, { error: 'wrong-site' })
  if (params.action === 'signout') return reply(200, {}, [cookie(SESSION, '', 0), cookie(STARTED, '', 0)])
  if (!id || !secret) return reply(503, { error: 'not-set-up' })
  if (params.action === 'signin') return signin(request, origin, id, secret)
  if (params.action === 'token') return token(request, id, secret)
  if (params.action === 'background') return askAbout(request, env, secret, false)
  if (params.action === 'question') return askAbout(request, env, secret, true)
  return reply(404, { error: 'not-found' })
}
