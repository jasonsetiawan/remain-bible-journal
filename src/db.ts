import Dexie, { type EntityTable } from 'dexie'
import { nextChapter, type Passage } from './lib/passages'

export interface Entry {
  id: string
  /** The number in its title, counted per calendar year. */
  n: number
  /** When `n` was last assigned. Import can renumber, so numbers merge on their own. */
  nAt: number
  title: string
  /** Local calendar day, YYYY-MM-DD. */
  date: string
  passages: Passage[]
  text: string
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

export class JournalDB extends Dexie {
  entries!: EntityTable<Entry, 'id'>
  ticks!: EntityTable<Tick, 'id'>

  constructor(name = 'bible-journal-2') {
    super(name)
    // Never edit a released version; add this.version(2) for changes.
    this.version(1).stores({ entries: 'id', ticks: 'id' })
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

/** The next free number in a year. Expects entries that aren't deleted. */
export function nextNumber(live: Entry[], year: string): number {
  return live.reduce((max, e) => (yearOf(e.date) === year ? Math.max(max, e.n) : max), 0) + 1
}

/** Follows the first passage of the entry written last, so a side passage doesn't change your place. */
export function suggestedPassage(live: Entry[]): Passage {
  const last = live.reduce<Entry | undefined>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), undefined)
  return last?.passages[0] ? nextChapter(last.passages[0]) : { b: 'GEN', c1: 1, c2: 1 }
}

export interface Draft {
  title: string
  date: string
  passages: Passage[]
  text: string
}

const bump = (vv: Record<string, number>, device: string) => ({ ...vv, [device]: (vv[device] ?? 0) + 1 })

export async function saveEntry(draft: Draft, id?: string, on = db, device = deviceId()): Promise<string> {
  return on.transaction('rw', on.entries, async () => {
    const old = id ? await on.entries.get(id) : undefined
    const now = Date.now()
    let { n, nAt } = old ?? { n: 0, nAt: now }
    if (!old || old.deletedAt || yearOf(old.date) !== yearOf(draft.date)) {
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
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
      vv: bump(old?.vv ?? {}, device),
      ...(old?.conflictOf ? { conflictOf: old.conflictOf } : {}),
    }
    await on.entries.put(entry)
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

export async function setTicks(ids: string[], read: boolean, on = db): Promise<void> {
  const updatedAt = Date.now()
  await on.ticks.bulkPut(ids.map((id) => ({ id, read, updatedAt })))
}
