import { z } from 'zod'
import { db, isNote, joinEdits, nextNumber, secondVersion, yearOf, type Entry, type JournalDB, type Photo, type PlanPlace, type Tick } from './db'
import { isValidPassage, onlyInTb } from './lib/passages'
import { photoIds } from './lib/richText'

interface Records {
  entries: Entry[]
  ticks: Tick[]
  plans: PlanPlace[]
}

export interface JournalData extends Records {
  photos: (Photo & { thumb: string })[]
}

export interface ImportSummary {
  added: number
  updated: number
  deleted: number
  /** Edited on both devices: both versions are kept. */
  bothEdited: number
  ticks: number
  plans: number
  photos: number
  /** Entries that had to take a new number. */
  renumbered: { from: number; to: number }[]
}

// ---- Merging ----

type Order = 'equal' | 'newer' | 'older' | 'concurrent'

/** How `a` relates to `b`. */
function compare(a: Entry['vv'], b: Entry['vv']): Order {
  let ahead = false
  let behind = false
  for (const device of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[device] ?? 0
    const y = b[device] ?? 0
    if (x > y) ahead = true
    if (x < y) behind = true
  }
  if (ahead && behind) return 'concurrent'
  return ahead ? 'newer' : behind ? 'older' : 'equal'
}

/** JSON with sorted keys, so both devices compare records the same way. */
const stable = (value: unknown) =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )

const writing = (e: Entry) => stable([e.title, e.date, e.passages, e.text, e.format])

/** The number travels separately from the writing: the latest assignment wins. */
function laterNumber(a: Entry, b: Entry): Pick<Entry, 'n' | 'nAt'> {
  if (a.nAt !== b.nAt) return a.nAt > b.nAt ? { n: a.n, nAt: a.nAt } : { n: b.n, nAt: b.nAt }
  return { n: Math.min(a.n, b.n), nAt: a.nAt }
}

/** Gives the same answer on both devices, whichever one imports. */
function firstWins(a: Entry, b: Entry): boolean {
  if (!a.deletedAt !== !b.deletedAt) return !a.deletedAt // writing beats a deletion
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt
  return stable(a) > stable(b)
}

function mergeEntry(mine: Entry, theirs: Entry): { entry: Entry; copy?: Entry } {
  const number = laterNumber(mine, theirs)
  const order = compare(mine.vv, theirs.vv)
  if (order === 'newer' || order === 'equal') return { entry: { ...mine, ...number } }
  if (order === 'older') return { entry: { ...theirs, ...number } }

  const [winner, loser] = firstWins(mine, theirs) ? [mine, theirs] : [theirs, mine]
  const entry = { ...winner, ...number, vv: joinEdits(mine.vv, theirs.vv) }
  if (loser.deletedAt || writing(winner) === writing(loser)) return { entry }
  return { entry, copy: secondVersion(loser) }
}

/** Two entries can't share a number in a year: the one written first keeps it. Notes have none. */
function fixNumbers(all: Map<string, Entry>, now: number): ImportSummary['renumbered'] {
  // An entry can become a note on one device while the other still numbers it, or the other way round.
  for (const e of all.values()) if (!e.deletedAt && isNote(e) && e.n) all.set(e.id, { ...e, n: 0 })
  const live = () => [...all.values()].filter((e) => !e.deletedAt)
  const taken = new Set<string>()
  const moved: ImportSummary['renumbered'] = []
  const order = live().sort((a, b) =>
    Number(!!a.conflictOf) - Number(!!b.conflictOf) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  const waiting = order.filter((e) => {
    if (isNote(e)) return false
    if (!e.n) return true
    const slot = `${yearOf(e.date)}#${e.n}`
    if (taken.has(slot)) return true
    taken.add(slot)
    return false
  })
  for (const e of waiting) {
    const n = nextNumber(live(), yearOf(e.date))
    if (e.n) moved.push({ from: e.n, to: n })
    // Always later than the number it replaces, even if the other device's clock runs ahead.
    all.set(e.id, { ...e, n, nAt: Math.max(now, e.nAt + 1) })
  }
  return moved
}

export function merge(mine: Records & { photoIds: string[] }, theirs: JournalData, now = Date.now()): { changes: JournalData; summary: ImportSummary } {
  const before = new Map(mine.entries.map((e) => [e.id, e]))
  const all = new Map(before)
  const summary: ImportSummary = { added: 0, updated: 0, deleted: 0, bothEdited: 0, ticks: 0, plans: 0, photos: 0, renumbered: [] }

  for (const incoming of theirs.entries) {
    const current = all.get(incoming.id)
    if (!current) {
      all.set(incoming.id, incoming)
      if (!incoming.deletedAt) summary.added++
      continue
    }
    const { entry, copy } = mergeEntry(current, incoming)
    all.set(entry.id, entry)
    if (copy && !all.has(copy.id)) all.set(copy.id, copy)
    if (copy) summary.bothEdited++
    else if (entry.deletedAt && !current.deletedAt) summary.deleted++
    else if (!entry.deletedAt && writing(entry) !== writing(current)) summary.updated++
  }
  summary.renumbered = fixNumbers(all, now)

  const myTicks = new Map(mine.ticks.map((t) => [t.id, t]))
  const ticks = theirs.ticks.filter((t) => {
    const current = myTicks.get(t.id)
    if (!current || t.updatedAt > current.updatedAt) return true
    return t.updatedAt === current.updatedAt && t.read && !current.read
  })
  summary.ticks = ticks.filter((t) => t.read !== (myTicks.get(t.id)?.read ?? false)).length

  const myPlans = new Map(mine.plans.map((p) => [p.id, p]))
  const plans = theirs.plans.filter((p) => {
    const current = myPlans.get(p.id)
    if (!current || p.updatedAt !== current.updatedAt) return !current || p.updatedAt > current.updatedAt
    return p.day > current.day || (p.day === current.day && p.since > current.since)
  })
  summary.plans = plans.length

  const entries = [...all.values()].filter((e) => {
    const old = before.get(e.id)
    return !old || stable(old) !== stable(e)
  })
  // Pictures never change, so only the ones an entry uses and this device lacks are added.
  const used = new Set([...all.values()].flatMap((e) => photoIds(e.text)))
  const have = new Set(mine.photoIds)
  const photos = theirs.photos.filter((p) => used.has(p.id) && !have.has(p.id))
  summary.photos = photos.length
  return { changes: { entries, ticks, plans, photos }, summary }
}

/** Several journals as one, with the last one's changes summed up. Nothing is saved. */
export function combine(journals: JournalData[]): JournalData & { summary: ImportSummary } {
  const entries = new Map<string, Entry>()
  const ticks = new Map<string, Tick>()
  const plans = new Map<string, PlanPlace>()
  let summary: ImportSummary = { added: 0, updated: 0, deleted: 0, bothEdited: 0, ticks: 0, plans: 0, photos: 0, renumbered: [] }
  for (const journal of journals) {
    const got = merge({ entries: [...entries.values()], ticks: [...ticks.values()], plans: [...plans.values()], photoIds: [] }, journal)
    got.changes.entries.forEach((e) => entries.set(e.id, e))
    got.changes.ticks.forEach((t) => ticks.set(t.id, t))
    got.changes.plans.forEach((p) => plans.set(p.id, p))
    summary = got.summary
  }
  return { entries: [...entries.values()], ticks: [...ticks.values()], plans: [...plans.values()], photos: [], summary }
}

// ---- The file ----

const FORMAT = 'bible-journal'
// 2 added formatted text, 3 photos, 4 notes, which have number 0, and 5 verses only Terjemahan Baru has. Older files still open.
const VERSION = 5

const passage = z.object({
  b: z.string(),
  c1: z.number().int(),
  c2: z.number().int(),
  v1: z.number().int().optional(),
  v2: z.number().int().optional(),
}).refine(isValidPassage)

const picture = z.string().regex(/^data:image\/jpeg;base64,/)

const photoSchema = z.object({ id: z.string().regex(/^[0-9a-f]{32}$/), data: picture, thumb: picture })

const fileSchema = z.object({
  format: z.literal(FORMAT),
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(VERSION)]),
  exportedAt: z.string(),
  entries: z.array(z.object({
    id: z.string().min(1),
    n: z.number().int().nonnegative(),
    nAt: z.number(),
    title: z.string(),
    date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
    passages: z.array(passage),
    text: z.string(),
    format: z.literal('md').optional(),
    createdAt: z.number(),
    updatedAt: z.number(),
    deletedAt: z.number().optional(),
    vv: z.record(z.string(), z.number().int().nonnegative()),
    conflictOf: z.string().optional(),
  })),
  ticks: z.array(z.object({
    id: z.string().refine((id) => {
      const [b, c, extra] = id.split('.')
      return extra === undefined && isValidPassage({ b: b ?? '', c1: Number(c), c2: Number(c) })
    }),
    read: z.boolean(),
    updatedAt: z.number(),
  })),
  // Added without a new version number: older versions of the app skip it.
  plans: z.array(z.object({
    id: z.string().min(1),
    day: z.number().int().positive(),
    since: z.number().nonnegative(),
    updatedAt: z.number(),
  })).default([]),
  photos: z.array(photoSchema).default([]),
})

const readAll = async (on: JournalDB) => {
  const [entries, ticks, plans, photoIds] = await Promise.all([on.entries.toArray(), on.ticks.toArray(), on.plans.toArray(), on.photos.toCollection().primaryKeys()])
  return { entries, ticks, plans, photoIds }
}

async function usedPhotos(entries: Entry[], on: JournalDB): Promise<JournalData['photos']> {
  const ids = [...new Set(entries.flatMap((e) => photoIds(e.text)))]
  const [full, small] = await Promise.all([on.photos.bulkGet(ids), on.thumbs.bulkGet(ids)])
  return ids.flatMap((id, i) => (full[i] && small[i] ? [{ id, data: full[i].data, thumb: small[i].data }] : []))
}

export async function exportJson(on = db): Promise<string> {
  const data = await on.transaction('r', on.entries, on.ticks, on.plans, on.photos, on.thumbs, async () => {
    const { entries, ticks, plans } = await readAll(on)
    return { entries, ticks, plans, photos: await usedPhotos(entries, on) }
  })
  return journalJson(data)
}

export const journalJson = ({ entries, ticks, plans, photos = [] }: Records & Partial<JournalData>) =>
  // The lowest version that fits, so a device that hasn't updated yet can still read it.
  JSON.stringify(fileSchema.parse({ format: FORMAT, version: entries.some((e) => e.passages.some(onlyInTb)) ? VERSION : entries.some((e) => !e.n) ? 4 : 3, exportedAt: new Date().toISOString(), entries, ticks, plans, photos }))

/** One photo as kept in Google Drive. Undefined if it can't be used. */
export function parsePhoto(text = ''): JournalData['photos'][number] | undefined {
  try {
    return photoSchema.parse(JSON.parse(text))
  } catch {
    return undefined
  }
}

export type FileProblem = 'not-journal' | 'newer' | 'damaged'

export class FileError extends Error {
  constructor(readonly problem: FileProblem) {
    super(problem)
  }
}

export function parseFile(text: string): JournalData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new FileError('not-journal')
  }
  const head = raw as { format?: unknown; version?: unknown } | null
  if (head?.format !== FORMAT) throw new FileError('not-journal')
  if (typeof head.version === 'number' && head.version > VERSION) throw new FileError('newer')
  const result = fileSchema.safeParse(raw)
  if (!result.success) throw new FileError('damaged')
  const { entries, ticks, plans, photos } = result.data
  return { entries, ticks, plans, photos }
}

export const previewImport = async (data: JournalData, on = db) => merge(await readAll(on), data).summary

/** All or nothing: if anything fails, the journal is unchanged. */
export async function applyImport(data: JournalData, on = db): Promise<ImportSummary> {
  return on.transaction('rw', on.entries, on.ticks, on.plans, on.photos, on.thumbs, async () => {
    const { changes, summary } = merge(await readAll(on), data)
    await on.entries.bulkPut(changes.entries)
    await on.ticks.bulkPut(changes.ticks)
    await on.plans.bulkPut(changes.plans)
    await on.photos.bulkPut(changes.photos.map(({ id, data }) => ({ id, data })))
    await on.thumbs.bulkPut(changes.photos.map(({ id, thumb }) => ({ id, data: thumb })))
    return summary
  })
}
