import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { JournalDB, cleanPhotos, deleteEntry, saveEntry, setTicks, suggestedPassage } from '../../src/db'
import { notBackedUp } from '../../src/lib/backup'
import { applyImport, exportJson, parseFile } from '../../src/sync'

let phone: JournalDB
let pc: JournalDB
let run = 0

const draft = (text: string, date = '2026-12-25') => ({ title: '', date, text, passages: [{ b: 'JHN', c1: 15, c2: 15 }] })
const write = (on: JournalDB, text: string, id?: string, date?: string) =>
  saveEntry(draft(text, date), id, on, on === phone ? 'phone' : 'pc')
const load = async (json: string, on: JournalDB) => applyImport(parseFile(json), on)
const send = async (from: JournalDB, to: JournalDB) => load(await exportJson(from), to)
const live = async (on: JournalDB) =>
  (await on.entries.toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.n - b.n || a.text.localeCompare(b.text)).map((e) => `#${e.n} ${e.text}`)
const tick = (ms = 1000) => vi.setSystemTime(Date.now() + ms)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
  phone = new JournalDB(`phone-${++run}`)
  pc = new JournalDB(`pc-${run}`)
})
afterEach(async () => {
  vi.useRealTimers()
  await phone.delete()
  await pc.delete()
})

it('numbers by order written, per year, and never renumbers on edit or delete', async () => {
  const a = await write(phone, 'a')
  const b = await write(phone, 'b', undefined, '2026-03-01')
  await write(phone, 'old', undefined, '2025-12-31')
  await write(phone, 'c')
  expect(await live(phone)).toEqual(['#1 a', '#1 old', '#2 b', '#3 c'])
  await write(phone, 'a2', a)
  await deleteEntry(b, phone, 'phone')
  await write(phone, 'd')
  expect(await live(phone)).toEqual(['#1 a2', '#1 old', '#3 c', '#4 d'])
})

it('suggests the chapter after the first passage of the entry written last', async () => {
  await saveEntry({ ...draft('x'), passages: [{ b: 'JHN', c1: 15, c2: 15 }, { b: 'PSA', c1: 80, c2: 80 }] }, undefined, phone, 'phone')
  tick()
  await saveEntry({ ...draft('y', '2026-01-01'), passages: [{ b: 'RUT', c1: 1, c2: 1 }] }, undefined, phone, 'phone')
  expect(suggestedPassage(await phone.entries.toArray())).toEqual({ b: 'RUT', c1: 2, c2: 2 })
})

const note = (on: JournalDB, text: string, id?: string, date?: string) =>
  saveEntry({ ...draft(text, date), passages: [] }, id, on, on === phone ? 'phone' : 'pc')

it('gives notes no number, and keeps your place', async () => {
  const a = await write(phone, 'a')
  tick()
  const n = await note(phone, 'just a day')
  await write(phone, 'b')
  expect(await live(phone)).toEqual(['#0 just a day', '#1 a', '#2 b'])
  tick()
  await note(phone, 'later note')
  expect(suggestedPassage(await phone.entries.toArray())).toEqual({ b: 'JHN', c1: 16, c2: 16 })
  await write(phone, 'now with scripture', n)
  await note(phone, 'a, now a note', a)
  expect(await live(phone)).toEqual(['#0 a, now a note', '#0 later note', '#2 b', '#3 now with scripture'])
})

it('syncs notes, and only asks for the newer version when there are some', async () => {
  await write(phone, 'a')
  expect(JSON.parse(await exportJson(phone)).version).toBe(3)
  await note(phone, 'one')
  await note(pc, 'two')
  expect(JSON.parse(await exportJson(phone)).version).toBe(4)
  expect((await send(phone, pc)).renumbered).toEqual([])
  await send(pc, phone)
  expect(await live(pc)).toEqual(['#0 one', '#0 two', '#1 a'])
  expect(await live(phone)).toEqual(await live(pc))
})

it.each([['note', 'scripture'], ['scripture', 'note']])('agrees when one device makes it a %s and the other then keeps the %s', async (first) => {
  const id = await write(phone, 'start')
  await write(phone, 'other')
  await send(phone, pc)
  tick()
  await (first === 'note' ? note(phone, 'now a note', id) : write(phone, 'still scripture', id))
  tick()
  await (first === 'note' ? write(pc, 'still scripture', id) : note(pc, 'now a note', id))
  const [a, b] = [await exportJson(phone), await exportJson(pc)]
  await load(b, phone)
  tick()
  await load(a, pc)
  for (let i = 0; i < 2; i++) { await send(phone, pc); await send(pc, phone) }
  expect(await live(phone)).toEqual(await live(pc))
  const all = await live(phone)
  expect(all).toHaveLength(3)
  expect(all).toContain('#0 now a note')
  expect(all).toContain('#2 other')
  expect(all.find((t) => t.endsWith('still scripture'))).toMatch(/^#[13] /)
  expect(await send(phone, pc)).toMatchObject({ added: 0, updated: 0, bothEdited: 0, renumbered: [] })
})

it('copies entries and ticks, and importing twice changes nothing', async () => {
  await write(phone, 'grace')
  await setTicks(['GEN.1', 'GEN.2'], true, phone)
  expect(await send(phone, pc)).toMatchObject({ added: 1, ticks: 2 })
  expect(await send(phone, pc)).toEqual({ added: 0, updated: 0, deleted: 0, bothEdited: 0, ticks: 0, plans: 0, photos: 0, renumbered: [] })
  tick()
  await setTicks(['GEN.1'], false, pc)
  await send(pc, phone)
  expect((await phone.ticks.get('GEN.1'))?.read).toBe(false)
})

it('gives the entry written later a new number when both devices used the same one', async () => {
  await write(phone, 'first')
  tick()
  await write(pc, 'second')
  const [a, b] = [await exportJson(phone), await exportJson(pc)]
  expect((await load(b, phone)).renumbered).toEqual([{ from: 1, to: 2 }])
  await load(a, pc)
  expect(await live(phone)).toEqual(['#1 first', '#2 second'])
  expect(await live(pc)).toEqual(['#1 first', '#2 second'])
})

it('agrees on numbers even when more is written before the return trip', async () => {
  await write(phone, 'first')
  tick()
  await write(pc, 'second')
  await send(pc, phone)
  tick()
  await write(phone, 'third')
  await send(phone, pc)
  expect(await live(pc)).toEqual(['#1 first', '#2 second', '#3 third'])
  expect((await send(pc, phone)).renumbered).toEqual([])
  expect(await live(phone)).toEqual(await live(pc))
})

it('agrees on numbers when the other device\'s clock runs ahead', async () => {
  await write(phone, 'first')
  tick(3_600_000)
  await write(pc, 'second')
  tick(-3_590_000)
  await send(pc, phone)
  await write(phone, 'third')
  await send(phone, pc)
  expect(await live(pc)).toEqual(await live(phone))
  expect((await send(pc, phone)).renumbered).toEqual([])
})

it('sends an edit, and an old file cannot undo it, even with a wrong clock', async () => {
  const id = await write(phone, 'v1')
  const old = await exportJson(phone)
  await send(phone, pc)
  tick(-86_400_000)
  await write(pc, 'v2', id)
  expect(await send(pc, phone)).toMatchObject({ updated: 1, bothEdited: 0 })
  await load(old, phone)
  expect(await live(phone)).toEqual(['#1 v2'])
})

it('asks for the newer version when a verse only exists in Terjemahan Baru', async () => {
  const psalm = (v2: number) => saveEntry({ title: '', date: '2026-01-05', passages: [{ b: 'PSA', c1: 51, c2: 51, v1: 1, v2 }], text: 'x' }, undefined, phone, 'phone')
  await psalm(19)
  expect(JSON.parse(await exportJson(phone)).version).toBe(3)
  await psalm(21)
  expect(JSON.parse(await exportJson(phone)).version).toBe(5)
  await send(phone, pc)
  expect(await live(pc)).toEqual(await live(phone))
})

it('keeps both versions when an entry was edited on both, the older as a new entry', async () => {
  const id = await write(phone, 'start')
  await write(phone, 'other')
  await send(phone, pc)
  tick()
  await write(phone, 'older edit', id)
  tick()
  await write(pc, 'newer edit', id)
  const [a, b] = [await exportJson(phone), await exportJson(pc)]
  expect(await load(b, phone)).toMatchObject({ bothEdited: 1, renumbered: [{ from: 1, to: 3 }] })
  tick()
  await load(a, pc)
  const expected = ['#1 newer edit', '#2 other', '#3 older edit']
  expect(await live(phone)).toEqual(expected)
  expect(await live(pc)).toEqual(expected)
  await send(phone, pc)
  expect(await send(pc, phone)).toMatchObject({ bothEdited: 0, added: 0, renumbered: [] })
  expect(await live(phone)).toEqual(expected)
})

it('carries a deletion across, but writing beats a deletion', async () => {
  const gone = await write(phone, 'private words')
  const kept = await write(phone, 'keep')
  await send(phone, pc)
  tick()
  await deleteEntry(gone, phone, 'phone')
  await deleteEntry(kept, phone, 'phone')
  await write(pc, 'keep, with more', kept)
  expect(await send(phone, pc)).toMatchObject({ deleted: 1 })
  await send(pc, phone)
  expect(await live(pc)).toEqual(['#2 keep, with more'])
  expect(await live(phone)).toEqual(['#2 keep, with more'])
  expect(await exportJson(pc)).not.toContain('private words')
})

it('carries photos in use, once, and cleans up the rest', async () => {
  const [used, drafted, loose] = ['a', 'b', 'c'].map((c) => c.repeat(32)) as [string, string, string]
  const jpeg = (s: string) => `data:image/jpeg;base64,${s}`
  for (const id of [used, drafted, loose]) {
    await phone.photos.add({ id, data: jpeg('full') })
    await phone.thumbs.add({ id, data: jpeg('tiny') })
  }
  const entry = await write(phone, `look\n\n![](photo:${used})`)
  await cleanPhotos(phone, () => [JSON.stringify({ text: `x\n\n![](photo:${drafted})` })])
  expect(await phone.photos.toCollection().primaryKeys()).toEqual([used, drafted])

  expect(await send(phone, pc)).toMatchObject({ added: 1, photos: 1 })
  expect(await pc.photos.toArray()).toEqual([{ id: used, data: jpeg('full') }])
  expect(await pc.thumbs.toArray()).toEqual([{ id: used, data: jpeg('tiny') }])
  expect(await send(phone, pc)).toMatchObject({ updated: 0, photos: 0 })

  tick()
  await deleteEntry(entry, phone, 'phone')
  await send(phone, pc)
  await cleanPhotos(pc, () => [])
  expect(await pc.photos.count() + await pc.thumbs.count()).toBe(0)
  expect(await exportJson(phone)).not.toContain('full')
})

it('counts only entries written here since the last export', async () => {
  await write(phone, 'before')
  tick()
  const exported = Date.now()
  tick()
  await write(phone, 'after')
  await write(pc, 'elsewhere')
  await send(pc, phone)
  const entries = await phone.entries.toArray()
  expect(notBackedUp(entries, exported, 'phone')).toBe(1)
  expect(notBackedUp(entries, 0, 'phone')).toBe(2)
})

it('rejects wrong, damaged and newer files', async () => {
  await write(phone, 'safe')
  const good = JSON.parse(await exportJson(phone))
  const problem = (file: unknown) => {
    try {
      parseFile(typeof file === 'string' ? file : JSON.stringify(file))
    } catch (err) {
      return (err as { problem: string }).problem
    }
    return 'accepted'
  }
  expect(problem(good)).toBe('accepted')
  expect(problem('{oops')).toBe('not-journal')
  expect(problem('null')).toBe('not-journal')
  expect(problem({ ...good, version: 6 })).toBe('newer')
  expect(problem({ ...good, version: 1 })).toBe('accepted') // from before formatting
  const { photos: _, ...before } = good
  expect(problem({ ...before, version: 2 })).toBe('accepted') // from before photos
  expect(problem({ ...good, photos: [{ id: 'a'.repeat(32), data: 'https://example.com/x.jpg', thumb: '' }] })).toBe('damaged')
  expect(problem({ ...good, entries: [{ id: 1 }] })).toBe('damaged')
  expect(problem({ ...good, ticks: [{ id: 'JHN.99', read: true, updatedAt: 1 }] })).toBe('damaged')
})
