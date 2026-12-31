import { liveQuery } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import { db, deviceId, type Cloud, type Entry, type JournalDB, type PlanPlace, type Tick } from './db'
import { SyncError, createFile, endSession, listFiles, readFile, removeFile, signedInAs, updateFile, type Account, type DriveFile, type SyncProblem } from './lib/drive'
import { journalChapters } from './lib/passages'
import { photoIds } from './lib/richText'
import { FileError, applyImport, combine, journalJson, parseFile, parsePhoto, type ImportSummary, type JournalData } from './sync'

// Every device writes only its own journal file in Drive and reads everyone's, then merges them the way import does.
// Two devices syncing at the same moment therefore can't overwrite each other.
const journalName = (device: string) => `journal-${device}.json`
const isJournal = (f: DriveFile) => f.name.startsWith('journal-')
const photoName = (id: string) => `photo-${id}.json`
const DAY_MS = 86_400_000

// ---- What hasn't reached Google yet ----

/** One short text per record that changes whenever the record does. */
function stamps({ entries, ticks, plans }: { entries: Entry[]; ticks: Tick[]; plans: PlanPlace[] }): Record<string, string> {
  const out: Record<string, string> = {}
  for (const e of entries) out[e.id] = `${e.n}.${e.nAt}.${Object.entries(e.vv).sort(([a], [b]) => (a < b ? -1 : 1)).join(';')}`
  for (const t of ticks) out[t.id] = `${t.updatedAt}.${t.read}`
  for (const p of plans) out[`plan ${p.id}`] = `${p.updatedAt}.${p.day}.${p.since}`
  return out
}
const readRecords = async (on: JournalDB) => ({ entries: await on.entries.toArray(), ticks: await on.ticks.toArray(), plans: await on.plans.toArray() })
const missingFrom = (now: Record<string, string>, ...kept: (Record<string, string> | undefined)[]) =>
  Object.keys(now).filter((id) => !kept.some((k) => k?.[id] === now[id])).length

export const account = async (on = db) => (await on.cloud.get('google'))?.account

/** How many changes Google doesn't have yet. */
export async function waiting(on = db): Promise<number> {
  const cloud = await on.cloud.get('google')
  return cloud ? missingFrom(stamps(await readRecords(on)), cloud.pushed) : 0
}

/** How many changes would be lost if this device's journal were removed. */
export async function unsaved(on = db): Promise<number> {
  const cloud = await on.cloud.get('google')
  return missingFrom(stamps(await readRecords(on)), cloud?.pushed, cloud?.exported)
}

/** An exported file counts as a safe copy when signing out. */
export async function markExported(json: string, on = db): Promise<void> {
  await on.cloud.update('google', { exported: stamps(parseFile(json)) })
}

// ---- Syncing ----

/** One at a time, even with the app open in two tabs. */
const alone = <T,>(task: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('remain-sync', task) as Promise<T> : task()

const update = (part: Partial<Cloud>, on: JournalDB) => on.cloud.update('google', part)

async function open(file: DriveFile): Promise<JournalData | undefined> {
  const text = await readFile(file.id)
  try {
    return text === undefined ? undefined : parseFile(text)
  } catch (err) {
    throw err instanceof FileError && err.problem === 'newer' ? new SyncError('newer') : err
  }
}

export const syncOnce = (on = db, device = deviceId()) => alone(async () => {
  const start = await on.cloud.get('google')
  if (!start) return
  if ((await signedInAs()).id !== start.account.id) throw new SyncError('other')
  const files = await listFiles()

  // 1. Bring in what the other devices wrote. This device's own file too, in case its journal was removed since.
  const seen: Record<string, string> = {}
  for (const file of files.filter(isJournal)) {
    if (!file.md5Checksum || start.seen[file.id] !== file.md5Checksum) {
      const data = await open(file)
      if (data) await applyImport(data, on)
    }
    if (file.md5Checksum) seen[file.id] = file.md5Checksum
  }
  await update({ seen }, on)

  // 2. Photos: fetch the ones this device lacks and send the ones Drive lacks, before the entries that show them.
  const inDrive = new Map(files.map((f) => [f.name, f]))
  const usedIn = (entries: Entry[]) => [...new Set(entries.flatMap((e) => photoIds(e.text)))]
  const records = await readRecords(on)
  for (const id of usedIn(records.entries)) {
    const file = inDrive.get(photoName(id))
    const [full, small] = [await on.photos.get(id), await on.thumbs.get(id)]
    if (full && small && !file) {
      await createFile(photoName(id), JSON.stringify({ id, data: full.data, thumb: small.data }))
    } else if (file && !(full && small)) {
      const photo = parsePhoto(await readFile(file.id))
      if (photo?.id !== id) continue
      await on.transaction('rw', on.photos, on.thumbs, async () => {
        await on.photos.put({ id, data: photo.data })
        await on.thumbs.put({ id, data: photo.thumb })
      })
    }
  }

  // 3. Send this device's journal as it was read above, if anything in it is new to Google. Later changes wait for the next round,
  // so an entry never arrives before its photo.
  const now = stamps(records)
  const mine = files.find((f) => f.name === journalName(device))
  if (missingFrom(now, start.pushed) || !mine) {
    const json = journalJson(records)
    const id = mine?.id ?? start.fileId
    const sent = (id && await updateFile(id, json)) || await createFile(journalName(device), json)
    if (sent.md5Checksum) seen[sent.id] = sent.md5Checksum
    await update({ pushed: now, fileId: sent.id, seen }, on)
  }

  // 4. Remove photos nobody uses any more. A new one may belong to an entry that's still on its way.
  const used = new Set(usedIn(records.entries).map(photoName))
  for (const f of files) {
    if (f.name.startsWith('photo-') && !used.has(f.name) && f.createdTime && Date.now() - Date.parse(f.createdTime) > DAY_MS) await removeFile(f.id)
  }
  await update({ at: Date.now() }, on)
})

// ---- Signing in and out ----

export interface JoinPreview {
  account: Account
  mine: { entries: number; chapters: number }
  /** Missing when the account has no journal yet. */
  theirs?: { entries: number; together: number; summary: ImportSummary }
}

const liveCount = (entries: Entry[]) => entries.filter((e) => !e.deletedAt).length

/** What signing in would do to the journal on this device. Changes nothing. */
export async function previewJoin(on = db): Promise<JoinPreview> {
  const who = await signedInAs(true)
  const { entries, ticks, plans } = await readRecords(on)
  const live = entries.filter((e) => !e.deletedAt)
  const chapters = new Set(ticks.filter((t) => t.read).map((t) => t.id))
  for (const key of journalChapters(live.flatMap((e) => e.passages)).full) chapters.add(key)
  const preview: JoinPreview = { account: who, mine: { entries: live.length, chapters: chapters.size } }

  const found: JournalData[] = []
  for (const file of (await listFiles()).filter(isJournal)) {
    const data = await open(file)
    if (data) found.push(data)
  }
  const theirs = combine(found)
  if (theirs.entries.length || theirs.ticks.length) {
    const { entries: all, summary } = combine([{ entries, ticks, plans, photos: [] }, theirs])
    preview.theirs = { entries: liveCount(theirs.entries), together: liveCount(all), summary }
  }
  return preview
}

/** Ties this device's journal to an account. The next sync puts both together. */
export async function join(who: Account, on = db): Promise<void> {
  await on.cloud.put({ id: 'google', account: who, at: 0, pushed: {}, seen: {} })
}

/** Removes the journal from this device. Returns false, changing nothing, if something isn't saved elsewhere. */
export const leave = (on = db) => alone(() =>
  on.transaction('rw', on.tables, async () => {
    if (await unsaved(on)) return false
    await Promise.all(on.tables.map((t) => t.clear()))
    return true
  }))

const KEEP = ['deviceId', 'lang', 'backgroundLang']
export async function signOut(): Promise<boolean> {
  if (!(await leave())) return false
  // Unsaved drafts, the last search and reminders belong to the person signing out.
  for (const key of Object.keys(localStorage)) if (!KEEP.includes(key)) localStorage.removeItem(key)
  sessionStorage.clear()
  localStorage.setItem('endSession', '1')
  await finishSignOut()
  return true
}

/** Without internet the sign-in cookie can't be cleared yet, so it's done when the app is next online. */
export async function finishSignOut(): Promise<void> {
  if (!localStorage.getItem('endSession')) return
  try {
    await endSession()
    localStorage.removeItem('endSession')
  } catch { /* tried again later */ }
}

// ---- Syncing by itself, and what the screens show ----

interface Status {
  busy: boolean
  problem?: SyncProblem
}
let status: Status = { busy: false }
const watchers = new Set<() => void>()
const setStatus = (next: Status) => {
  status = next
  watchers.forEach((w) => w())
}

let running: Promise<void> | undefined
let again = false
/** Never throws: what went wrong is kept for the screens. */
export function sync(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    if (!(await account())) return
    setStatus({ ...status, busy: true })
    try {
      do {
        again = false
        await syncOnce()
      } while (again)
      setStatus({ busy: false })
    } catch (err) {
      const problem = err instanceof SyncError ? err.problem : 'failed'
      setStatus({ busy: false, problem: problem === 'failed' && !navigator.onLine ? 'offline' : problem })
    }
  })().finally(() => { running = undefined })
  return running
}

/** Google won't let syncing continue until the person signs in, so trying by itself is pointless. */
const stuck = () => status.problem === 'again' || status.problem === 'other'

export function startSyncing(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tryNow = () => {
    clearTimeout(timer)
    if (!stuck()) void sync()
  }
  const onVisible = () => {
    void (async () => {
      if (document.visibilityState === 'visible' || await waiting()) tryNow()
    })()
  }
  const online = () => {
    void finishSignOut()
    tryNow()
  }
  // A moment after the last change, so ticking ten chapters syncs once.
  const changes = liveQuery(() => waiting()).subscribe((count) => {
    clearTimeout(timer)
    if (count) timer = setTimeout(tryNow, 2_000)
  })
  const every = setInterval(() => { if (document.visibilityState === 'visible') tryNow() }, 5 * 60_000)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', online)
  online()
  return () => {
    clearTimeout(timer)
    clearInterval(every)
    changes.unsubscribe()
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', online)
  }
}

export interface SyncState extends Status {
  /** null when not signed in, undefined while loading. */
  account: Account | null | undefined
  /** When everything last matched Google. 0 if never. */
  at: number
  waiting: number
}
export function useSync(): SyncState {
  const now = useSyncExternalStore((cb) => {
    watchers.add(cb)
    return () => watchers.delete(cb)
  }, () => status)
  const saved = useLiveQuery(async () => {
    const cloud = await db.cloud.get('google')
    return cloud
      ? { account: cloud.account, at: cloud.at, waiting: await waiting() }
      : { account: null, at: 0, waiting: 0 }
  }, [])
  return { ...now, account: undefined, at: 0, waiting: 0, ...saved }
}
