import { BOOKS } from '../data/books'
import type { PlanPlace } from '../db'
import type { Text } from '../text'
import { chapterKey, passageLabel, type Passage } from './passages'

export interface Plan {
  id: string
  name: Text
  info: Text
  days: number
  /** Its first and last book. */
  from: string
  to: string
}

/** Never change the days or books of a plan people follow: their place is a day number. Add a new plan instead. */
export const PLANS: Plan[] = [
  { id: 'gospels', name: 'The Gospels', info: '30 days, about 3 chapters a day', days: 30, from: 'MAT', to: 'JHN' },
  { id: 'proverbs', name: 'Proverbs', info: '31 days, 1 chapter a day', days: 31, from: 'PRO', to: 'PRO' },
  { id: 'psalms', name: 'Psalms', info: '60 days, 2 or 3 chapters a day', days: 60, from: 'PSA', to: 'PSA' },
  { id: 'nt', name: 'New Testament', info: '90 days, about 3 chapters a day', days: 90, from: 'MAT', to: 'REV' },
  { id: 'bible', name: 'Whole Bible', info: '365 days, 3 or 4 chapters a day', days: 365, from: 'GEN', to: 'REV' },
]
export const planOf = (id: string) => PLANS.find((p) => p.id === id)

/** The reading for a day, from 1. The chapters are spread evenly over the days. */
export function readingOf(plan: Plan, day: number): Passage[] {
  const at = (id: string) => BOOKS.findIndex((b) => b.id === id)
  const chapters = BOOKS.slice(at(plan.from), at(plan.to) + 1).flatMap((b) => b.verses.map((_, i) => ({ b: b.id, c: i + 1 })))
  const upTo = (days: number) => Math.floor((days * chapters.length) / plan.days)
  const reading: Passage[] = []
  for (const { b, c } of chapters.slice(upTo(day - 1), upTo(day))) {
    const last = reading.at(-1)
    if (last?.b === b) last.c2 = c
    else reading.push({ b, c1: c, c2: c })
  }
  return reading
}

/** "Matthew 28 · Mark 1–2" */
export const readingLabel = (plan: Plan, day: number) => readingOf(plan, day).map((p) => passageLabel(p)).join(' · ')

/** "MAT.28", "MRK.1", "MRK.2" */
export const readingKeys = (plan: Plan, day: number) =>
  readingOf(plan, day).flatMap((p) => Array.from({ length: p.c2 - p.c1 + 1 }, (_, i) => chapterKey(p.b, p.c1 + i)))

/** The plan being followed: the one chosen last. `day` is past the end once it's finished. */
export function followed(places: PlanPlace[]): { plan: Plan; place: PlanPlace; finished: boolean } | undefined {
  const place = places.filter((p) => p.since && planOf(p.id)).sort((a, b) => b.since - a.since)[0]
  const plan = place && planOf(place.id)
  return plan && { plan, place, finished: place.day > plan.days }
}
