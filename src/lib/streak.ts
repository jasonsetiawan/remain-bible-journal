import { addDays } from './dates'

/** Days in a row with an entry, up to `today`. Until today is written, the streak still stands from yesterday. */
export function currentStreak(written: Set<string>, today: string): number {
  let day = written.has(today) ? today : addDays(today, -1)
  let count = 0
  while (written.has(day)) {
    count++
    day = addDays(day, -1)
  }
  return count
}

export function longestStreak(written: Set<string>): number {
  let longest = 0
  for (const start of written) {
    if (written.has(addDays(start, -1))) continue
    let count = 1
    while (written.has(addDays(start, count))) count++
    longest = Math.max(longest, count)
  }
  return longest
}
