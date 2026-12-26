import { deviceId, type Entry } from '../db'
import { splitDay } from './dates'

const REMIND_AFTER = 10
const WEEK_MS = 7 * 86_400_000

/** When the journal was last exported from this device, in milliseconds. 0 if never. */
export function lastExportAt(): number {
  const at = Number(localStorage.getItem('lastExportAt'))
  if (at) return at
  const day = localStorage.getItem('lastExport') // earlier versions kept only the day
  if (!day) return 0
  const { year, month, date } = splitDay(day)
  return new Date(year, month, date).getTime()
}

export const remindLater = () => localStorage.setItem('remindAt', String(Date.now() + WEEK_MS))

/** Entries written on this device since its last export. Imported ones already exist somewhere else. */
export const notBackedUp = (entries: Entry[], since: number, device: string) =>
  entries.filter((e) => e.createdAt > since && e.vv[device]).length

/** How many entries to remind about, or 0 when it isn't time. */
export function backupDue(entries: Entry[]): number {
  if (Date.now() < Number(localStorage.getItem('remindAt'))) return 0
  const count = notBackedUp(entries, lastExportAt(), deviceId())
  return count >= REMIND_AFTER ? count : 0
}
