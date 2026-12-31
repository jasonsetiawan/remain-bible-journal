import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BOOKS } from '../../src/data/books'
import { JournalDB, choosePlan, deleteEntry, moveInPlan, nextScriptures, saveEntry } from '../../src/db'
import type { Passage } from '../../src/lib/passages'
import { PLANS, followed, planOf, readingKeys, readingLabel } from '../../src/lib/plans'
import { applyImport, exportJson, parseFile } from '../../src/sync'

let phone: JournalDB
let pc: JournalDB
let run = 0
const tick = (ms = 1000) => vi.setSystemTime(Date.now() + ms)
const ch = (b: string, c1: number, c2 = c1): Passage => ({ b, c1, c2 })
const write = (on: JournalDB, passages: Passage[], id?: string) => { tick(); return saveEntry({ title: '', date: '2026-12-31', passages, text: 'x' }, id, on, on === phone ? 'phone' : 'pc') }
const send = async (from: JournalDB, to: JournalDB) => applyImport(parseFile(await exportJson(from)), to)
const now = async (on: JournalDB) => {
  const f = followed(await on.plans.toArray())
  return f && `${f.plan.id} ${f.finished ? 'finished' : f.place.day}`
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
  phone = new JournalDB(`plans-phone-${++run}`)
  pc = new JournalDB(`plans-pc-${run}`)
})
afterEach(async () => {
  vi.useRealTimers()
  await phone.delete()
  await pc.delete()
})

it('reads every chapter of a plan once, in order, with something for every day', () => {
  for (const plan of PLANS) {
    const days = Array.from({ length: plan.days }, (_, i) => readingKeys(plan, i + 1))
    const from = BOOKS.findIndex((b) => b.id === plan.from)
    const all = BOOKS.slice(from, BOOKS.findIndex((b) => b.id === plan.to) + 1).flatMap((b) => b.verses.map((_, i) => `${b.id}.${i + 1}`))
    expect(days.flat(), plan.id).toEqual(all)
    const [low, high] = [Math.min(...days.map((d) => d.length)), Math.max(...days.map((d) => d.length))]
    expect(high - low, plan.id).toBeLessThanOrEqual(1)
    expect(plan.info).toContain(`${plan.days} days`)
    if (plan.info.includes(' or ')) expect(plan.info).toContain(`${low} or ${high} chapters`)
    else if (!plan.info.includes('about')) expect(plan.info).toContain(`${high} chapter a day`)
  }
  expect(readingLabel(planOf('gospels')!, 4)).toBe('Matthew 9–11')
})

it('finishes a day once its whole reading is written about, in one entry or several', async () => {
  await write(phone, [ch('MAT', 1, 28)]) // before the plan, so it doesn't count
  tick()
  await choosePlan('gospels', phone)
  expect(nextScriptures(await phone.entries.toArray(), await phone.plans.toArray())).toEqual([ch('MAT', 1, 2)])
  await write(phone, [ch('MAT', 1)])
  await write(phone, [ch('ROM', 8)])
  await write(phone, [])
  expect(await now(phone)).toBe('gospels 1')
  await write(phone, [ch('MAT', 2, 3)])
  expect(await now(phone)).toBe('gospels 2')
  await write(phone, [ch('MAT', 4, 8)]) // Matthew 3 was already written
  expect(await now(phone)).toBe('gospels 4')
})

it('does nothing to other entries when there is no plan or it is finished', async () => {
  await write(phone, [ch('MAT', 1, 2)])
  expect(await now(phone)).toBeUndefined()
  await choosePlan('proverbs', phone)
  await write(phone, [ch('PRO', 1, 31)])
  expect(await now(phone)).toBe('proverbs finished')
  const last = await write(phone, [ch('JHN', 3)])
  expect(nextScriptures(await phone.entries.toArray(), await phone.plans.toArray())).toEqual([ch('JHN', 4)])
  await deleteEntry(last, phone, 'phone')
  tick()
  await choosePlan('proverbs', phone)
  expect(await now(phone)).toBe('proverbs 1')
})

it('keeps the place when switching or stopping, and Mark as read can be undone', async () => {
  await choosePlan('gospels', phone)
  await moveInPlan('gospels', 2, ['MAT.1', 'MAT.2'], true, phone)
  expect((await phone.ticks.get('MAT.2'))?.read).toBe(true)
  await moveInPlan('gospels', 1, ['MAT.1', 'MAT.2'], false, phone)
  expect(await now(phone)).toBe('gospels 1')
  expect((await phone.ticks.get('MAT.2'))?.read).toBe(false)
  await moveInPlan('gospels', 4, [], true, phone)
  tick()
  await choosePlan('psalms', phone)
  expect(await now(phone)).toBe('psalms 1')
  await choosePlan(undefined, phone)
  expect(await now(phone)).toBeUndefined()
  await choosePlan('gospels', phone)
  expect(await now(phone)).toBe('gospels 4')
})

it('follows the plan on every device, and the one chosen last wins', async () => {
  await choosePlan('gospels', phone)
  await moveInPlan('gospels', 4, [], true, phone)
  expect(await send(phone, pc)).toMatchObject({ plans: 1 })
  expect(await send(phone, pc)).toMatchObject({ plans: 0 })
  tick()
  await write(pc, [ch('MAT', 9, 11)])
  await choosePlan('nt', phone) // at the same time, on the other device
  tick()
  await send(pc, phone)
  await send(phone, pc)
  expect([await now(phone), await now(pc)]).toEqual(['nt 1', 'nt 1'])
  tick()
  await choosePlan(undefined, pc)
  await send(pc, phone)
  expect(await now(phone)).toBeUndefined()
})

it('reads the files in Google again after updating, since the version before skipped plans', async () => {
  const old = new Dexie(phone.name)
  old.version(4).stores({ entries: 'id', ticks: 'id', photos: 'id', thumbs: 'id', cloud: 'id', backgrounds: 'id' })
  await old.table('cloud').put({ id: 'google', at: 5, seen: { a: 'x' } })
  await old.table('entries').put({ id: 'e' })
  old.close()
  expect(await phone.cloud.get('google')).toMatchObject({ at: 5, seen: {} })
  expect(await phone.entries.count()).toBe(1)
  const { plans: _, ...file } = JSON.parse(await exportJson(pc))
  expect(parseFile(JSON.stringify(file)).plans).toEqual([]) // files from before plans still open
})
