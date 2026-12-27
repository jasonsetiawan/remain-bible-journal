import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { onRequest } from '../../functions/api/[action]'

const SITE = 'https://remain.example'
const DRIVE = 'https://www.googleapis.com/auth/drive.appdata'
const env = { GOOGLE_CLIENT_ID: 'the-id', GOOGLE_CLIENT_SECRET: 'the-secret' }
let jar: Map<string, string>
let toGoogle: Record<string, string>[]
let google: () => Response

/** Like a browser: sends the cookies it was given. */
async function call(action: string, { method = 'POST', origin = SITE, query = '', body = '{}', use = env as Partial<typeof env> } = {}) {
  const headers = new Headers({ Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') })
  if (method === 'POST') headers.set('Origin', origin)
  const res = await onRequest({ request: new Request(`${SITE}/api/${action}${query}`, { method, headers, ...(method === 'POST' ? { body } : {}) }), env: use, params: { action } })
  for (const line of res.headers.getSetCookie()) {
    expect(line).toMatch(/; HttpOnly; Secure; SameSite=Lax$/)
    const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!
    if (value) jar.set(name!, value)
    else jar.delete(name!)
  }
  return res
}
const start = async (body?: string) => new URL((await (await call('signin', { body })).json() as { url: string }).url)
const finish = async (state: string) => (await call('callback', { method: 'GET', query: `?code=abc&state=${state}` })).headers.get('Location')
const signedIn = (scope = `openid ${DRIVE}`) => () => Response.json({
  refresh_token: 'refresh-me', scope, id_token: `x.${Buffer.from(JSON.stringify({ sub: '42', email: 'jörg@example.com' })).toString('base64url')}.x`,
})

beforeEach(() => {
  jar = new Map()
  toGoogle = []
  google = signedIn()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('https://oauth2.googleapis.com/token')
    toGoogle.push(Object.fromEntries(init.body as URLSearchParams))
    return google()
  })
})
afterEach(() => vi.unstubAllGlobals())

it('signs in, hands out passes, and signs out', async () => {
  const url = await start()
  const asked = Object.fromEntries(url.searchParams)
  expect(url.host).toBe('accounts.google.com')
  expect(asked).toMatchObject({ client_id: 'the-id', redirect_uri: `${SITE}/api/callback`, access_type: 'offline', scope: `openid email ${DRIVE}`, prompt: 'consent select_account' })
  expect(await finish(asked.state!)).toBe(`${SITE}/#/sync/signed-in`)
  const verifier = toGoogle[0]!.code_verifier!
  expect(Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url')).toBe(asked.code_challenge)
  expect([...jar.keys()]).toEqual(['remain_session'])
  expect(jar.get('remain_session')).not.toContain('refresh-me')

  google = () => Response.json({ access_token: 'pass', expires_in: 3599 })
  expect(await (await call('token')).json()).toEqual({ token: 'pass', seconds: 3599, id: '42', email: 'jörg@example.com' })
  expect(toGoogle[1]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-me' })
  await call('signout')
  expect((await call('token')).status).toBe(401)
})

it('suggests the same account when signing in again', async () => {
  const url = await start('{"email":"a@example.com"}')
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ login_hint: 'a@example.com', prompt: 'consent' })
})

it('refuses a sign-in it did not start, a changed cookie, and other websites', async () => {
  await start()
  expect(await finish('someone-elses')).toBe(`${SITE}/#/sync/failed`)
  expect(toGoogle).toEqual([])
  const { searchParams } = await start()
  await finish(searchParams.get('state')!)
  const good = jar.get('remain_session')!
  jar.set('remain_session', good.slice(0, -4) + (good.endsWith('AAAA') ? 'BBBB' : 'AAAA'))
  expect((await call('token')).status).toBe(401)
  jar.set('remain_session', good)
  expect((await call('token', { origin: 'https://evil.example' })).status).toBe(403)
  expect((await call('token', { method: 'GET' })).status).toBe(404)
})

it('explains a sign-in that was cancelled, left Drive unticked, or is not set up', async () => {
  await start()
  expect((await call('callback', { method: 'GET', query: '?error=access_denied' })).headers.get('Location')).toBe(`${SITE}/#/sync/cancelled`)
  google = signedIn('openid')
  expect(await finish((await start()).searchParams.get('state')!)).toBe(`${SITE}/#/sync/no-drive`)
  expect(jar.size).toBe(0)
  expect((await call('signin', { use: {} })).status).toBe(503)
})

it('tells an ended sign-in apart from trouble at Google', async () => {
  await finish((await start()).searchParams.get('state')!)
  google = () => new Response('oops', { status: 500 })
  expect((await call('token')).status).toBe(502)
  expect(jar.size).toBe(1)
  google = () => Response.json({ error: 'invalid_grant' }, { status: 400 })
  expect((await call('token')).status).toBe(401)
  expect(jar.size).toBe(0)
})
