import { afterEach, expect, it } from 'vitest'
import type { Entry } from '../../src/db'
import { setAppLang } from '../../src/lib/language'
import { passageLabel, type Passage } from '../../src/lib/passages'
import { booksWritten, prepare, search } from '../../src/lib/search'

const entry = (n: number, text: string, passages: Passage[], title = ''): Entry => ({
  id: String(n), n, nAt: 0, title, date: `2026-01-${String(n).padStart(2, '0')}`, passages, text, format: 'md', createdAt: n, updatedAt: n, vv: {},
})
const ch = (b: string, c1: number, c2 = c1): Passage => ({ b, c1, c2 })
const vs = (b: string, c: number, v1: number, v2: number): Passage => ({ b, c1: c, c2: c, v1, v2 })
const entries = [
  entry(1, 'He washed their feet **know**ing what was coming.', [ch('JHN', 13), ch('PSA', 23)]),
  entry(2, "Fruit comes later, and I can't force it. Unknown.", [vs('JHN', 15, 1, 17)], 'The vine'),
  entry(3, 'Peace first, then staying. Señor.', [ch('JHN', 14, 15)]),
  entry(4, 'Contend.', [vs('JUD', 1, 3, 8)]),
  entry(5, 'Love.', [ch('1CO', 13)]),
  entry(6, 'Walk in light.', [ch('1JN', 1)]),
  entry(7, 'On the mountain.\n\n![](photo:' + 'a'.repeat(32) + ')', [ch('MAT', 5)]),
]
afterEach(() => setAppLang('en'))
const all = prepare(entries)
const find = (q: string) => search(all, q).map((r) => r.entry.n)

it('finds words from their start, in the title and writing, newest first', () => {
  expect(find('know')).toEqual([1])
  expect(find('KNOWING')).toEqual([1]) // bold inside a word doesn't split it
  expect(find('vine later')).toEqual([2])
  expect(find('vine peace')).toEqual([])
  expect(find('senor')).toEqual([3])
  expect(find('can’t')).toEqual([2])
  expect(find('coming.')).toEqual([1])
  expect(find('photo')).toEqual([])
  expect(find('th')).toEqual([7, 3, 2, 1])
})

it('finds scripture by book, chapter, verse and short name', () => {
  expect(find('John')).toEqual([3, 2, 1]) // not 1 John
  expect(find('John 15')).toEqual([3, 2])
  expect(find('jn15')).toEqual([3, 2])
  expect(find('John 15:20')).toEqual([3])
  expect(find('John 15:99')).toEqual([])
  expect(find('john 13-14')).toEqual([3, 1])
  expect(find('psalm 23')).toEqual([1])
  expect(find('Psalms')).toEqual([1])
  expect(find('1 john 1')).toEqual([6])
  expect(find('corinthians 13')).toEqual([5])
  expect(find('Jude 5')).toEqual([4])
  expect(find('jude 20')).toEqual([])
  expect(find('John 99')).toEqual([])
})

it.each(['en', 'id'] as const)('finds an entry by the scripture label shown on it (%s)', (lang) => {
  setAppLang(lang)
  for (const e of entries) for (const p of e.passages) for (const label of [passageLabel(p, 'en'), passageLabel(p, 'id')]) expect(find(label), label).toContain(e.n)
})

it('finds scripture by its Indonesian name, without mixing up English words', () => {
  const more = prepare([...entries, entry(8, 'Holy.', [ch('ISA', 6)]), entry(9, 'Yes, Lord.', [ch('1KI', 3)])])
  const findIn = (q: string) => search(more, q).map((r) => r.entry.n)
  expect(findIn('yes')).toEqual([9])
  expect(findIn('yes 6')).toEqual([8])
  expect(findIn('Yohanes 15:5')).toEqual([3, 2])
  expect(findIn('1 Raja-raja 3')).toEqual([9])
  setAppLang('id')
  expect(findIn('yesaya')).toEqual([8])
  expect(findIn('raja')).toEqual([9])
  expect(findIn('yoh')).toEqual([3, 2, 1])
  expect(findIn('John')).toEqual([3, 2, 1])
  expect(booksWritten(entries)[0]!.name).toBe('Yohanes')
})

it('copes with any typing', () => {
  for (const q of ['', '  ', '(', '[a', '\\', '*', '???', '1', '🙏', 'İ', '- 5', ':', 'c++', 'john 15:', '^$', 'a\\^$.*+?()[]{}|/-\'"z']) expect(() => find(q), q).not.toThrow()
  expect(find('???')).toEqual([])
  expect(find('john 15:')).toEqual([])
})

it('splits the excerpt without changing the words, and brings a late match into view', () => {
  const long = `${'Çok uzun bir söz. '.repeat(20)}Then grace, twice: grace.`
  const [r] = search(prepare([entry(1, long, [ch('GEN', 1)])]), 'grace')
  expect(r!.excerpt.filter((p) => p.hit).map((p) => p.text)).toEqual(['grace', 'grace'])
  expect(r!.excerpt[0]!.text).toMatch(/^… .{5,30}$/)
  expect(search(all, 'señor')[0]!.excerpt.map((p) => p.text).join('')).toBe('Peace first, then staying. Señor.')
})

it('lists the books written about, most first', () => {
  expect(booksWritten(entries).slice(0, 2).map((b) => [b.name, b.count])).toEqual([['John', 3], ['Psalms', 1]])
})
