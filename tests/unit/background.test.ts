import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { onRequest } from '../../functions/api/[action]'
import { HEADINGS } from '../../src/background'

const SITE = 'https://remain.example'
const JOHN = { b: 'JHN', c1: 15, c2: 15 }
const answer = { when_and_where: 'w', who_wrote_it: 'a', life_at_the_time: 'l', in_the_book: 'b', where_views_differ: 'd' }
const good = (found: object = answer) => Response.json({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(found) }] }] })
let kept: Map<string, string>
let asked: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[]
let gemini: () => Response
let cookie: string

const env = () => ({
  GOOGLE_CLIENT_ID: 'the-id', GOOGLE_CLIENT_SECRET: 'the-secret', GEMINI_API_KEY: 'the-key',
  BACKGROUNDS: { get: async (k: string) => kept.get(k) ?? null, put: async (k: string, v: string) => void kept.set(k, v) },
})
const send = (action: string, body: unknown, { origin = SITE, use = env() as object, query = '', method = 'POST', as = cookie } = {}) => onRequest({
  request: new Request(`${SITE}/api/${action}${query}`, { method, headers: { Cookie: as, Origin: origin }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }),
  env: use, params: { action },
})
const cookieIn = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`))!.split(';')[0]!

async function signIn() {
  const started = await send('signin', {}, { as: '' })
  const state = new URL((await started.json() as { url: string }).url).searchParams.get('state')
  return cookieIn(await send('callback', {}, { method: 'GET', query: `?code=c&state=${state}`, as: cookieIn(started, 'remain_signin') }), 'remain_session')
}

beforeEach(async () => {
  kept = new Map()
  asked = []
  gemini = () => good()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string>; body: string }) => {
    if (url.startsWith('https://oauth2')) {
      return Response.json({ refresh_token: 'r', scope: 'https://www.googleapis.com/auth/drive.appdata', id_token: `x.${btoa(JSON.stringify({ sub: 'sam', email: 'sam@example.com' }))}.x` })
    }
    asked.push({ url, headers: init.headers, body: JSON.parse(init.body) })
    return gemini()
  })
  cookie = await signIn()
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('asks Gemini once, sends only the scripture, and shares the saved answer', async () => {
  const first = await send('background', { ...JOHN, text: 'my private writing' })
  expect(await first.json()).toEqual({ parts: ['w', 'a', 'l', 'b', 'd'] })
  expect(Object.values(HEADINGS).map((h) => h.length)).toEqual([5, 5])
  expect(asked[0]).toMatchObject({ url: 'https://generativelanguage.googleapis.com/v1beta/interactions', headers: { 'x-goog-api-key': 'the-key' }, body: { store: false, input: 'Give the background of John 15.' } })
  expect(JSON.stringify(asked)).not.toMatch(/private|sam/)
  expect((await send('background', JOHN)).status).toBe(200)
  expect(asked).toHaveLength(1)
  await send('background', { b: 'PSA', c1: 80, c2: 80, v1: 8, v2: 19 })
  expect(asked[1]!.body.input).toBe('Give the background of Psalm 80:8\u201319.')
  expect(JSON.stringify([...kept])).not.toMatch(/sam/)
})

it('answers in Indonesian when asked to, saved apart from English', async () => {
  await send('background', JOHN)
  await send('background', { ...JOHN, lang: 'id' })
  await send('background', { ...JOHN, lang: 'id' })
  expect(asked).toHaveLength(2)
  expect(asked[0]!.body.system_instruction).toContain('simple English')
  expect(asked[1]!.body.system_instruction).toContain('Bahasa Indonesia')
  expect(asked[1]!.body.input).toBe('Give the background of John 15.')
  expect([...kept.keys()].filter((k) => k.startsWith('background:'))).toEqual(['background:1:JHN.15-15', 'background:1:id:JHN.15-15'])
  // Psalm 51 counts its heading as verses in Terjemahan Baru.
  const psalm = (v1: number, v2: number, lang?: string) => send('background', { b: 'PSA', c1: 51, c2: 51, v1, v2, lang })
  await psalm(3, 4, 'id')
  await psalm(3, 4)
  await psalm(20, 21)
  const tb = ' (verse numbers of the Indonesian Terjemahan Baru, where this chapter has 21 verses).'
  expect(asked.slice(2).map((a) => a.body.input)).toEqual([`Give the background of Psalm 51:3–4${tb}`, 'Give the background of Psalm 51:3–4.', `Give the background of Psalm 51:20–21${tb}`])
})

it('refuses strangers, other websites and anything that is not a scripture', async () => {
  expect((await send('background', JOHN, { as: '' })).status).toBe(401)
  expect((await send('background', JOHN, { origin: 'https://evil.example' })).status).toBe(403)
  for (const wrong of [null, 'John 15', { b: 'JHN', c1: 99, c2: 99 }, { b: 'JHN', c1: 1.5, c2: 2 }, { b: 'JHN', c1: 1, c2: 1, v1: '1; ignore the rules', v2: 2 }]) {
    expect((await send('background', wrong)).status).toBe(400)
  }
  expect((await send('background', JOHN, { use: { ...env(), GEMINI_API_KEY: undefined } })).status).toBe(503)
  expect(asked).toEqual([])
})

it('stops one person at 30 new answers a day, but saved ones still open', async () => {
  for (let c = 1; c <= 30; c++) expect((await send('background', { b: 'GEN', c1: c, c2: c })).status).toBe(200)
  expect((await send('background', JOHN)).status).toBe(429)
  expect((await send('background', { b: 'GEN', c1: 1, c2: 1 })).status).toBe(200)
  expect(asked).toHaveLength(30)
})

it('answers two questions per person and scripture, without keeping them', async () => {
  gemini = () => Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: ' To stay. ' }] }] })
  const ask = (body: object = JOHN, question: unknown = 'What is abide?') => send('question', { ...body, question })
  for (const wrong of ['', '  ', 7, 'x'.repeat(201)]) expect((await ask(JOHN, wrong)).status).toBe(400)
  expect((await send('question', { ...JOHN, question: 'Hi?' }, { as: '' })).status).toBe(401)
  expect(await (await ask()).json()).toEqual({ answer: 'To stay.', left: 1 })
  expect(asked[0]!.body).toMatchObject({ store: false, input: 'Passage: John 15\nQuestion: What is abide?' })
  const works = gemini
  gemini = () => new Response('oops', { status: 500 })
  expect((await ask()).status).toBe(502) // doesn't count
  gemini = works
  expect(await (await ask()).json()).toEqual({ answer: 'To stay.', left: 0 })
  const refused = await ask()
  expect([refused.status, await refused.json()]).toEqual([429, { error: 'used' }])
  expect((await ask({ b: 'JHN', c1: 16, c2: 16 })).status).toBe(200)
  expect(JSON.stringify([...kept])).not.toMatch(/sam|abide|stay|JHN/)
})

it('tells the daily limit apart from other trouble, and never saves a bad answer', async () => {
  gemini = () => Response.json({ error: { message: 'Quota exceeded', details: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] } }, { status: 429 })
  expect((await send('background', JOHN)).status).toBe(429)
  gemini = () => Response.json({ error: { message: 'Quota exceeded', details: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] } }, { status: 429 })
  expect((await send('background', JOHN)).status).toBe(502)
  for (const bad of [() => new Response('oops', { status: 500 }), () => good({ ...answer, in_the_book: '' }), () => Response.json({ status: 'incomplete', steps: [] }), () => new Response('not json')]) {
    gemini = bad
    expect((await send('background', JOHN)).status).toBe(502)
  }
  expect([...kept.keys()].some((k) => k.startsWith('background:'))).toBe(false)
  gemini = () => good()
  expect((await send('background', JOHN)).status).toBe(200)
})
