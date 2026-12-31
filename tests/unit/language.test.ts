import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, expect, it } from 'vitest'
import { BOOKS, getBook } from '../../src/data/books'
import { monthTitle, shortDay, week } from '../../src/lib/dates'
import { setAppLang } from '../../src/lib/language'
import { isValidPassage, journalChapters, onlyInTb, passageLabel, percent } from '../../src/lib/passages'
import { TRANSLATIONS, t } from '../../src/text'

const ch = (b: string, c1: number, c2 = c1) => ({ b, c1, c2 })
const vs = (b: string, c: number, v1: number, v2 = v1) => ({ b, c1: c, c2: c, v1, v2 })
afterEach(() => setAppLang('en'))

it('keeps every {name} in a translation, and has no translation the app no longer uses', () => {
  const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
  const code = ['src', 'src/screens', 'src/lib'].flatMap((d) => readdirSync(d).filter((f) => /\.tsx?$/.test(f) && f !== 'text.ts').map((f) => readFileSync(`${d}/${f}`, 'utf8'))).join('\n')
  for (const [english, indonesian] of Object.entries(TRANSLATIONS)) {
    expect(names(indonesian), english).toEqual(names(english))
    expect(code.includes(`'${english}'`) || code.includes(JSON.stringify(english)), `unused: ${english}`).toBe(true)
  }
})

it('shows words, dates, numbers and scriptures in Indonesian', () => {
  setAppLang('id')
  expect(t('{n} entries', { n: 3 })).toBe('3 entri')
  expect(shortDay('2020-08-06')).toBe('Kam, 6 Agu 2020')
  expect(monthTitle('2026-12-30')).toBe('Desember 2026')
  expect(week()).toEqual(['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'])
  expect(percent(76, 1000)).toBe('7,6%')
  expect([ch('PSA', 23), ch('PSA', 1, 3), vs('JHN', 15, 1, 17), ch('REV', 1)].map((p) => passageLabel(p))).toEqual(['Mazmur 23', 'Mazmur 1–3', 'Yohanes 15:1–17', 'Wahyu 1'])
  expect(passageLabel(ch('PSA', 23), 'en')).toBe('Psalm 23')
  expect(new Set(BOOKS.map((b) => b.nameId)).size).toBe(66)
})

it('lets you pick the verses of Terjemahan Baru as well', () => {
  expect(BOOKS.filter((b) => b.versesTb.length !== b.verses.length)).toEqual([])
  expect(BOOKS.flatMap((b) => b.versesTb.filter((n, i) => n !== b.verses[i]))).toHaveLength(94)
  expect(getBook('PSA')!.versesTb[50]).toBe(21)
  expect(isValidPassage(vs('PSA', 51, 1, 21))).toBe(true)
  expect(isValidPassage(vs('PSA', 51, 22))).toBe(false)
  expect(isValidPassage(vs('JOB', 41, 34))).toBe(true) // 34 in English Bibles, 25 in TB
  expect([vs('PSA', 51, 20), vs('PSA', 51, 19), ch('PSA', 51)].map(onlyInTb)).toEqual([true, false, false])
  const read = (p: ReturnType<typeof vs>) => journalChapters([p]).full.size
  expect([read(vs('PSA', 51, 1, 19)), read(vs('PSA', 51, 3, 21)), read(vs('PSA', 51, 1, 10)), read(vs('JOB', 41, 1, 25))]).toEqual([1, 1, 0, 1])
})
