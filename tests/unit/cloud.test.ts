import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { join, leave, markExported, previewJoin, syncOnce, unsaved, waiting } from '../../src/cloud'
import { JournalDB, deleteEntry, saveEntry, setTicks } from '../../src/db'
import { signedInAs } from '../../src/lib/drive'
import { exportJson } from '../../src/sync'
import { FakeGoogle } from '../fakeGoogle'

let google: FakeGoogle
let who: string | undefined
let phone: JournalDB
let pc: JournalDB
let run = 0

const nameOf = (on: JournalDB) => (on === phone ? 'phone' : 'pc')
const draft = (text: string) => ({ title: '', date: '2026-12-25', text, passages: [{ b: 'JHN', c1: 15, c2: 15 }] })
const write = (on: JournalDB, text: string, id?: string, base?: Record<string, number>) => saveEntry(draft(text), id, on, nameOf(on), base)
const sync = (on: JournalDB) => syncOnce(on, nameOf(on))
const signIn = async (on: JournalDB) => join((await previewJoin(on)).account, on)
const live = async (on: JournalDB) =>
  (await on.entries.toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.n - b.n).map((e) => `#${e.n} ${e.text}`)
const tick = (ms = 1000) => vi.setSystemTime(Date.now() + ms)
const DAY = 86_400_000

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
  google = new FakeGoogle()
  who = 'sam'
  vi.stubGlobal('fetch', async (address: string, init: RequestInit = {}) => {
    if (google.broken === 'offline') throw new TypeError('Failed to fetch')
    if (address === '/api/token') {
      return who ? Response.json({ token: who, seconds: 3600, id: who, email: `${who}@example.com` }) : Response.json({}, { status: 401 })
    }
    const { status, body } = google.drive(init.method ?? 'GET', address, new Headers(init.headers).get('Authorization') ?? '', String(init.body ?? ''))
    return new Response(status === 204 ? null : body, { status })
  })
  phone = new JournalDB(`cloud-phone-${++run}`)
  pc = new JournalDB(`cloud-pc-${run}`)
})
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await phone.delete()
  await pc.delete()
})

it('does nothing until signed in', async () => {
  await write(phone, 'private')
  await sync(phone)
  expect(google.log).toEqual([])
})

it('keeps two devices the same: entries, edits, deletions and ticks', async () => {
  const a = await write(phone, 'a')
  await setTicks(['GEN.1'], true, phone)
  await signIn(phone)
  await sync(phone)
  expect(await waiting(phone)).toBe(0)
  await signIn(pc)
  await sync(pc)
  expect(await live(pc)).toEqual(['#1 a'])
  expect((await pc.ticks.get('GEN.1'))?.read).toBe(true)

  tick()
  await write(pc, 'a, changed', a)
  await write(pc, 'b')
  expect(await waiting(pc)).toBe(2)
  await sync(pc)
  await sync(phone)
  expect(await live(phone)).toEqual(['#1 a, changed', '#2 b'])
  tick()
  await deleteEntry(a, phone, 'phone')
  await sync(phone)
  await sync(pc)
  expect(await live(pc)).toEqual(['#2 b'])
})

it('settles: once both match, syncing only looks at the list', async () => {
  await write(phone, 'a')
  tick()
  await write(pc, 'b')
  await signIn(phone)
  await signIn(pc)
  for (const on of [phone, pc, phone, pc]) await sync(on)
  expect(await live(phone)).toEqual(['#1 a', '#2 b'])
  expect(await live(pc)).toEqual(await live(phone))
  google.log = []
  await sync(phone)
  await sync(pc)
  expect(google.log).toEqual(['GET list', 'GET list'])
})

it('loses nothing when two devices sync at the same moment', async () => {
  await signIn(phone)
  await signIn(pc)
  await write(phone, 'from phone')
  tick()
  await write(pc, 'from pc')
  await Promise.all([sync(phone), sync(pc)])
  await Promise.all([sync(phone), sync(pc)])
  await Promise.all([sync(phone), sync(pc)])
  expect(await live(phone)).toEqual(['#1 from phone', '#2 from pc'])
  expect(await live(pc)).toEqual(await live(phone))
})

it('keeps both versions when an entry was edited on both devices', async () => {
  const id = await write(phone, 'start')
  await signIn(phone)
  await sync(phone)
  await signIn(pc)
  await sync(pc)
  tick()
  await write(phone, 'phone version', id)
  tick()
  await write(pc, 'pc version', id)
  for (const on of [phone, pc, phone, pc]) await sync(on)
  expect(await live(phone)).toEqual(['#1 pc version', '#2 phone version'])
  expect(await live(pc)).toEqual(await live(phone))
})

it('keeps both versions when another edit arrives while the entry is open', async () => {
  const id = await write(phone, 'start')
  await signIn(phone)
  await sync(phone)
  await signIn(pc)
  await sync(pc)
  const base = (await phone.entries.get(id))!.vv // the phone opens the entry
  tick()
  await write(pc, 'pc version', id)
  await sync(pc)
  await sync(phone)
  tick()
  await write(phone, 'phone version', id, base)
  for (const on of [phone, pc, phone]) await sync(on)
  expect(await live(phone)).toEqual(['#1 phone version', '#2 pc version'])
  expect(await live(pc)).toEqual(await live(phone))
  // Saving again from there is an ordinary edit
  await write(phone, 'phone again', id, (await phone.entries.get(id))!.vv)
  expect(await live(phone)).toEqual(['#1 phone again', '#2 pc version'])
})

it('previews joining without changing anything, and tells accounts apart', async () => {
  await write(phone, 'a')
  await setTicks(['GEN.1'], true, phone)
  expect(await previewJoin(phone)).toEqual({ account: { id: 'sam', email: 'sam@example.com' }, mine: { entries: 1, chapters: 2 } })
  await signIn(phone)
  await sync(phone)
  tick()
  await write(pc, 'b')
  expect((await previewJoin(pc)).theirs).toMatchObject({ entries: 1, together: 2, summary: { renumbered: [{ from: 1, to: 2 }] } })
  expect(await live(pc)).toEqual(['#1 b'])

  who = 'kim'
  expect((await previewJoin(pc)).theirs).toBeUndefined()
  await expect(sync(phone)).rejects.toMatchObject({ problem: 'other' })
  expect(google.folder('kim')).toEqual([])
})

it('signing out removes the journal only when it is safe elsewhere, and signing in brings it back', async () => {
  await signIn(phone)
  await write(phone, 'a')
  expect(await leave(phone)).toBe(false)
  expect(await live(phone)).toEqual(['#1 a'])
  await sync(phone)
  expect(await leave(phone)).toBe(true)
  expect(await phone.entries.count() + await phone.ticks.count() + await phone.cloud.count()).toBe(0)
  await signIn(phone)
  await sync(phone)
  expect(await live(phone)).toEqual(['#1 a'])

  await write(phone, 'b')
  await markExported(await exportJson(phone), phone)
  expect([await waiting(phone), await unsaved(phone)]).toEqual([1, 0])
  await write(phone, 'c')
  expect(await unsaved(phone)).toBe(1)
})

it('syncs photos, and later removes ones nobody uses', async () => {
  const photo = 'a'.repeat(32)
  const picture = 'data:image/jpeg;base64,AAAA'
  await phone.photos.put({ id: photo, data: picture })
  await phone.thumbs.put({ id: photo, data: picture })
  const id = await write(phone, `![](photo:${photo})`)
  await signIn(phone)
  await sync(phone)
  expect(google.log.filter((l) => l === 'POST new')).toHaveLength(2)
  expect(google.folder('sam').map((f) => f.name)).toEqual([`photo-${photo}.json`, 'journal-phone.json']) // the photo goes first
  await signIn(pc)
  await sync(pc)
  expect(await pc.photos.get(photo)).toEqual({ id: photo, data: picture })
  expect(await pc.thumbs.get(photo)).toEqual({ id: photo, data: picture })
  await write(phone, 'no photo', id)
  await sync(phone)
  expect(google.folder('sam')).toHaveLength(3)
  tick(2 * DAY)
  await sync(phone)
  expect(google.folder('sam').map((f) => f.name)).toEqual(['journal-phone.json', 'journal-pc.json'])
})

it('says why it stopped, and carries on afterwards', async () => {
  await signIn(phone)
  await write(phone, 'a')
  google.broken = 'offline'
  await expect(sync(phone)).rejects.toMatchObject({ problem: 'offline' })
  google.broken = 'full'
  await expect(sync(phone)).rejects.toMatchObject({ problem: 'full' })
  google.broken = undefined
  who = undefined
  await expect(signedInAs(true)).rejects.toMatchObject({ problem: 'again' })
  expect(await live(phone)).toEqual(['#1 a'])
  who = 'sam'
  await sync(phone)
  expect(await waiting(phone)).toBe(0)
  // The hidden folder was emptied from Google's side
  google.folder('sam').length = 0
  await sync(phone)
  expect(google.folder('sam')).toHaveLength(1)
  google.folder('sam')[0]!.content = google.folder('sam')[0]!.content.replace('"version":3', '"version":99')
  await expect(sync(phone)).rejects.toMatchObject({ problem: 'newer' })
})
