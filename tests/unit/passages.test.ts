import { describe, expect, it } from 'vitest'
import { BOOKS } from '../../src/data/books'
import { isValidPassage, journalChapters, nextChapter, passageLabel, percent, tapSpan } from '../../src/lib/passages'

const ch = (b: string, c1: number, c2 = c1) => ({ b, c1, c2 })
const vs = (b: string, c: number, v1: number, v2 = v1) => ({ b, c1: c, c2: c, v1, v2 })

it('has the published chapter and verse totals', () => {
  expect(BOOKS).toHaveLength(66)
  expect(BOOKS.flatMap((b) => b.verses)).toHaveLength(1189)
  expect(BOOKS.flatMap((b) => b.verses).reduce((a, b) => a + b, 0)).toBe(31102)
})

it.each([
  [ch('JHN', 15), 'John 15'],
  [ch('JHN', 15, 16), 'John 15–16'],
  [vs('JHN', 15, 1, 17), 'John 15:1–17'],
  [vs('JHN', 3, 16), 'John 3:16'],
  [ch('PSA', 23), 'Psalm 23'],
  [ch('PSA', 1, 3), 'Psalms 1–3'],
  [ch('JUD', 1), 'Jude'],
  [vs('JUD', 1, 5, 9), 'Jude 5–9'],
])('labels a passage', (p, label) => expect(passageLabel(p)).toBe(label))

it('suggests the next chapter, across books and back to the start', () => {
  expect(nextChapter(ch('JHN', 15, 16))).toEqual(ch('JHN', 17))
  expect(nextChapter(ch('MAL', 4))).toEqual(ch('MAT', 1))
  expect(nextChapter(ch('REV', 22))).toEqual(ch('GEN', 1))
})

it('rejects passages that do not exist', () => {
  for (const p of [ch('XXX', 1), ch('JHN', 22), ch('JHN', 0), ch('JHN', 5, 3), vs('JHN', 15, 1, 28), vs('JHN', 15, 5, 2),
    { b: 'JHN', c1: 1, c2: 2, v1: 1, v2: 2 }, { b: 'JHN', c1: 1, c2: 1, v1: 1 }]) {
    expect(isValidPassage(p)).toBe(false)
  }
})

it('picks one, then a range, then starts again', () => {
  expect(tapSpan({}, false, 5)).toEqual({ lo: 5, hi: 5 })
  expect(tapSpan({ lo: 5, hi: 5 }, false, 8)).toEqual({ lo: 5, hi: 8 })
  expect(tapSpan({ lo: 5, hi: 5 }, true, 8)).toEqual({ lo: 8, hi: 8 })
  expect(tapSpan({ lo: 5, hi: 8 }, false, 9)).toEqual({ lo: 9, hi: 9 })
  expect(tapSpan({ lo: 5, hi: 5 }, false, 2)).toEqual({ lo: 2, hi: 2 })
})

describe('tracker', () => {
  it('counts a chapter once every verse is covered', () => {
    const some = journalChapters([vs('JHN', 12, 1, 19), ch('RUT', 1, 2)])
    expect([...some.full]).toEqual(['RUT.1', 'RUT.2'])
    expect([...some.part]).toEqual(['JHN.12'])
    expect(journalChapters([vs('JHN', 12, 1, 19), vs('JHN', 12, 20, 50)]).full.has('JHN.12')).toBe(true)
  })
  it('never rounds up to 100%', () => {
    expect([percent(0, 1189), percent(1, 1189), percent(152, 1189), percent(1188, 1189), percent(1189, 1189)])
      .toEqual(['0%', '0.1%', '12%', '99%', '100%'])
  })
})
