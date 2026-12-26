// Days are local calendar days written YYYY-MM-DD, never UTC, which can be a different day.

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
export const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function toDay(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function today(): string {
  const d = new Date()
  return toDay(d.getFullYear(), d.getMonth(), d.getDate())
}

export function splitDay(day: string): { year: number; month: number; date: number } {
  const [y, m, d] = day.split('-').map(Number)
  return { year: y!, month: m! - 1, date: d! }
}

export function addDays(day: string, by: number): string {
  const { year, month, date } = splitDay(day)
  const d = new Date(year, month, date + by)
  return toDay(d.getFullYear(), d.getMonth(), d.getDate())
}

/** "Fri, 25 Dec", with the year when it isn't this year. */
export function shortDay(day: string): string {
  const { year, month, date } = splitDay(day)
  const label = `${WEEKDAYS[new Date(year, month, date).getDay()]}, ${date} ${MONTHS[month]!.slice(0, 3)}`
  return year === splitDay(today()).year ? label : `${label} ${year}`
}

export function monthTitle(day: string): string {
  const { year, month } = splitDay(day)
  return `${MONTHS[month]} ${year}`
}
