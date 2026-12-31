import Dexie, { type EntityTable } from 'dexie'
import { journalChapters, nextChapter, type Passage } from './lib/passages'
import { followed, planOf, readingKeys, readingOf } from './lib/plans'
import { t } from './text'
import { photoIds, plainToMarkdown } from './lib/richText'

export interface Entry {
  id: string
  /** The number in its title, counted per calendar year. 0 for a note, which is an entry without a scripture. */
  n: number
  /** When `n` was last assigned. Import can renumber, so numbers merge on their own. */
  nAt: number
  title: string
  /** Local calendar day, YYYY-MM-DD. */
  date: string
  passages: Passage[]
  text: string
  /** 'md' when `text` is Markdown. Missing on entries from before formatting, which are plain text. */
  format?: 'md'
  createdAt: number
  updatedAt: number
  /** Kept as a marker so the deletion reaches the other device. */
  deletedAt?: number
  /** Edits made by each device. Tells "newer" apart from "edited on both". */
  vv: Record<string, number>
  /** Set on the second version when an entry was edited on two devices. */
  conflictOf?: string
}

/** A chapter ticked by hand. Chapters read in the journal are worked out from the entries. */
export interface Tick {
  /** "JHN.3" */
  id: string
  read: boolean
  updatedAt: number
}

/** Someone's place in a reading plan. Kept when they switch, so they can go back to it. */
export interface PlanPlace {
  /** See lib/plans.ts. */
  id: string
  /** The day to read next, from 1. One past the last day once finished. */
  day: number
  /** When it was chosen, for the plan being followed. 0 for the others. */
  since: number
  updatedAt: number
}

/** Pictures never change once added. An entry's text refers to them by id. */
export interface Photo {
  id: string
  /** A data: address, so it can go straight into the export file. */
  data: string
}

/** This device's side of syncing. Only there while signed in. */
export interface Cloud {
  id: 'google'
  account: { id: string; email: string }
  /** When everything last matched Google, in milliseconds. */
  at: number
  /** Stamps of the records Google has from this device, and of those in the last exported file. See cloud.ts. */
  pushed: Record<string, string>
  exported?: Record<string, string>
  /** Checksums of the Drive files already read. */
  seen: Record<string, string>
  /** This device's own file in Drive. */
  fileId?: string
}

/** What Gemini wrote about a scripture, kept so it opens offline. */
export interface SavedBackground {
  /** Its English name whatever the language, such as "John 15". */
  id: string
  /** In English. Empty when it was only opened in Indonesian. */
  parts: string[]
  partsId?: string[]
  /** This person's own questions, asked on this device. */
  asked?: { question: string; answer: string }[]
  /** How many questions they have left. Missing until the first one. */
  left?: number
}

export class JournalDB extends Dexie {
  entries!: EntityTable<Entry, 'id'>
  ticks!: EntityTable<Tick, 'id'>
  plans!: EntityTable<PlanPlace, 'id'>
  photos!: EntityTable<Photo, 'id'>
  /** Small versions, so the entry list doesn't load every full picture. */
  thumbs!: EntityTable<Photo, 'id'>
  cloud!: EntityTable<Cloud, 'id'>
  backgrounds!: EntityTable<SavedBackground, 'id'>

  constructor(name = 'bible-journal-2') {
    super(name)
    // Never edit a released version; add this.version(6) for changes.
    this.version(1).stores({ entries: 'id', ticks: 'id' })
    this.version(2).stores({ photos: 'id', thumbs: 'id' })
    this.version(3).stores({ cloud: 'id' })
    this.version(4).stores({ backgrounds: 'id' })
    // The version before this one skipped plans in the files it read from Google, so they're all read once more.
    this.version(5).stores({ plans: 'id' }).upgrade((tx) => tx.table('cloud').toCollection().modify({ seen: {} }))
  }
}

export const db = new JournalDB()

/** crypto.randomUUID only exists on https and localhost, not when opened over home Wi-Fi. */
export function newId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function deviceId(): string {
  const saved = localStorage.getItem('deviceId')
  if (saved) return saved
  const id = newId().slice(0, 8)
  localStorage.setItem('deviceId', id)
  return id
}

export const yearOf = (day: string) => day.slice(0, 4)

export const isNote = (e: Pick<Entry, 'passages'>) => e.passages.length === 0

/** "#12 Letting go", or a note's own title. */
export const headOf = (e: Entry) => (isNote(e) ? e.title || t('Note') : `#${e.n}${e.title && ` ${e.title}`}`)

/** By day, then by when they were written. */
export const newestFirst = (entries: Entry[]) =>
  [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt || b.n - a.n)

/** The next free number in a year. Expects entries that aren't deleted. */
export function nextNumber(live: Entry[], year: string): number {
  return live.reduce((max, e) => (yearOf(e.date) === year ? Math.max(max, e.n) : max), 0) + 1
}

/** Follows the first passage of the entry written last, so a side passage doesn't change your place. Neither does a note. */
export function suggestedPassage(live: Entry[]): Passage {
  const last = live.filter((e) => !isNote(e)).reduce<Entry | undefined>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), undefined)
  return last?.passages[0] ? nextChapter(last.passages[0]) : { b: 'GEN', c1: 1, c2: 1 }
}

/** What a new entry starts with: the plan's next reading, or else the next chapter. */
export function nextScriptures(live: Entry[], places: PlanPlace[]): Passage[] {
  const now = followed(places)
  return now && !now.finished ? readingOf(now.plan, now.place.day) : [suggestedPassage(live)]
}

/** The writing as Markdown, whenever it was written. */
export const markdownOf = (e: Pick<Entry, 'text' | 'format'>) => (e.format === 'md' ? e.text : plainToMarkdown(e.text))

export interface Draft {
  title: string
  date: string
  passages: Passage[]
  /** Markdown */
  text: string
}

type Edits = Entry['vv']
const bump = (vv: Edits, device: string) => ({ ...vv, [device]: (vv[device] ?? 0) + 1 })

export const joinEdits = (a: Edits, b: Edits) => {
  const out = { ...a }
  for (const [device, count] of Object.entries(b)) out[device] = Math.max(out[device] ?? 0, count)
  return out
}

/** The second version of an entry edited in two places. Its id comes from its edit history, so every device creates the same copy. */
export function secondVersion(e: Entry): Entry {
  const history = Object.entries(e.vv).sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, c]) => `${d}.${c}`).join('_')
  return { ...e, id: `${e.id}~${history}`, conflictOf: e.id }
}

/**
 * `base` is the edit history the writing started from. If syncing brought in another device's edit since then, both versions are kept.
 */
export async function saveEntry(draft: Draft, id?: string, on = db, device = deviceId(), base?: Edits): Promise<string> {
  return on.transaction('rw', on.entries, on.plans, async () => {
    const old = id ? await on.entries.get(id) : undefined
    const now = Date.now()
    let { n, nAt } = old ?? { n: 0, nAt: now }
    if (isNote(draft)) {
      if (n) [n, nAt] = [0, Math.max(now, nAt + 1)]
    } else if (!n || !old || old.deletedAt || yearOf(old.date) !== yearOf(draft.date)) {
      const others = await on.entries.filter((e) => !e.deletedAt && e.id !== old?.id).toArray()
      n = nextNumber(others, yearOf(draft.date))
      nAt = Math.max(now, nAt + 1)
    }
    const entry: Entry = {
      id: old?.id ?? newId(),
      n,
      nAt,
      title: draft.title.trim(),
      date: draft.date,
      passages: draft.passages,
      text: draft.text.trim(),
      format: 'md',
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
      vv: bump(joinEdits(old?.vv ?? {}, base ?? {}), device),
      ...(old?.conflictOf ? { conflictOf: old.conflictOf } : {}),
    }
    await on.entries.put(entry)
    const missed = old && base && !old.deletedAt && Object.entries(old.vv).some(([d, count]) => count > (base[d] ?? 0))
    if (missed && JSON.stringify([old.title, old.date, old.passages, markdownOf(old)]) !== JSON.stringify([entry.title, entry.date, entry.passages, entry.text])) {
      const live = await on.entries.filter((e) => !e.deletedAt).toArray()
      await on.entries.put({ ...secondVersion(old), n: isNote(old) ? 0 : nextNumber(live, yearOf(old.date)), nAt: now })
    }
    await followWriting(on)
    return entry.id
  })
}

export async function deleteEntry(id: string, on = db, device = deviceId()): Promise<void> {
  await on.transaction('rw', on.entries, async () => {
    const old = await on.entries.get(id)
    if (!old) return
    const now = Date.now()
    await on.entries.put({ ...old, title: '', text: '', passages: [], updatedAt: now, deletedAt: now, vv: bump(old.vv, device) })
  })
}

// ---- Reading plans ----

/** Later than what it replaces, even if another device's clock runs ahead. */
const later = (place?: PlanPlace) => Math.max(Date.now(), (place?.updatedAt ?? 0) + 1)

/** Follows a plan from where it was left, or stops following any. */
export async function choosePlan(id?: string, on = db): Promise<void> {
  await on.transaction('rw', on.plans, async () => {
    for (const place of await on.plans.filter((p) => p.since > 0).toArray()) await on.plans.put({ ...place, since: 0, updatedAt: later(place) })
    const plan = id && planOf(id)
    if (!plan) return
    const old = await on.plans.get(plan.id)
    await on.plans.put({ id: plan.id, day: old && old.day <= plan.days ? old.day : 1, since: Date.now(), updatedAt: later(old) })
  })
}

/** Moves to another day and ticks its chapters, or unticks them to undo that. */
export async function moveInPlan(id: string, day: number, chapters: string[], read: boolean, on = db): Promise<void> {
  await on.transaction('rw', on.plans, on.ticks, async () => {
    const place = await on.plans.get(id)
    if (!place) return
    await on.plans.put({ ...place, day, updatedAt: later(place) })
    await setTicks(chapters, read, on)
  })
}

/** A day is done once everything in its reading has been written about since the plan was chosen, in one entry or several. */
async function followWriting(on: JournalDB): Promise<void> {
  const now = followed(await on.plans.toArray())
  if (!now || now.finished) return
  const { plan, place } = now
  const written = await on.entries.filter((e) => !e.deletedAt && e.createdAt >= place.since).toArray()
  const { full } = journalChapters(written.flatMap((e) => e.passages))
  let { day } = place
  while (day <= plan.days && readingKeys(plan, day).every((key) => full.has(key))) day++
  if (day > place.day) await on.plans.put({ ...place, day, updatedAt: later(place) })
}

const savedDrafts = () => Object.keys(localStorage).filter((k) => k.startsWith('draft:')).map((k) => localStorage.getItem(k) ?? '')

/** Deletes pictures that no entry or unsaved draft uses any more. */
export async function cleanPhotos(on = db, drafts = savedDrafts): Promise<void> {
  await on.transaction('rw', on.entries, on.photos, on.thumbs, async () => {
    const texts = (await on.entries.toArray()).map((e) => e.text)
    const ids = await on.photos.toCollection().primaryKeys()
    const used = new Set([...texts, ...drafts()].flatMap(photoIds))
    const unused = ids.filter((id) => !used.has(id))
    await on.photos.bulkDelete(unused)
    await on.thumbs.bulkDelete(unused)
  })
}

export async function setTicks(ids: string[], read: boolean, on = db): Promise<void> {
  const updatedAt = Date.now()
  await on.ticks.bulkPut(ids.map((id) => ({ id, read, updatedAt })))
}
