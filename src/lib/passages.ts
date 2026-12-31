import { BOOKS, bookName, getBook, type Book } from '../data/books'
import { appLang, type Lang } from './language'

/** One passage in one book: a chapter, several chapters, or verses within one chapter. */
export interface Passage {
  /** Book id, such as "JHN". */
  b: string
  c1: number
  c2: number
  v1?: number
  v2?: number
}

/** "JHN.3" */
export const chapterKey = (book: string, chapter: number) => `${book}.${chapter}`

export const chapterKeys = (book: Book) => book.verses.map((_, i) => chapterKey(book.id, i + 1))

/** Bibles number some chapters differently, so verses up to the higher count can be picked. */
export const verseCount = (book: Book, chapter: number) => Math.max(book.verses[chapter - 1] ?? 0, book.versesTb[chapter - 1] ?? 0)

/** Verses that only exist in the numbering of Terjemahan Baru, such as Psalm 51:20. */
export const onlyInTb = (p: Passage) => !!p.v2 && p.v2 > (getBook(p.b)?.verses[p.c1 - 1] ?? 0)

export function isValidPassage(p: Passage): boolean {
  const book = getBook(p.b)
  if (!book || p.c1 < 1 || p.c2 < p.c1 || p.c2 > book.verses.length) return false
  if (p.v1 === undefined && p.v2 === undefined) return true
  if (p.v1 === undefined || p.v2 === undefined) return false
  return p.c1 === p.c2 && p.v1 >= 1 && p.v2 >= p.v1 && p.v2 <= verseCount(book, p.c1)
}

const range = (a: number, b: number) => (a === b ? String(a) : `${a}\u2013${b}`)

export function passageLabel(p: Passage, lang: Lang = appLang()): string {
  const book = getBook(p.b)
  if (!book) return p.b
  const name = lang === 'en' && book.id === 'PSA' && p.c1 === p.c2 ? 'Psalm' : bookName(book, lang)
  const verses = p.v1 && p.v2 ? range(p.v1, p.v2) : ''
  if (book.verses.length === 1) return verses ? `${name} ${verses}` : name
  return `${name} ${verses ? `${p.c1}:${verses}` : range(p.c1, p.c2)}`
}

/** The chapter to suggest after this passage. After Revelation 22 it returns to Genesis 1. */
export function nextChapter(p: Passage): Passage {
  const i = BOOKS.findIndex((b) => b.id === p.b)
  if (p.c2 < BOOKS[i]!.verses.length) return { b: p.b, c1: p.c2 + 1, c2: p.c2 + 1 }
  return { b: BOOKS[(i + 1) % BOOKS.length]!.id, c1: 1, c2: 1 }
}

export interface Span {
  lo?: number
  hi?: number
}

/** First tap picks one; a tap further on makes a range; any other tap starts again. */
export function tapSpan(span: Span, fresh: boolean, x: number): Required<Span> {
  return !fresh && span.lo !== undefined && span.lo === span.hi && x > span.lo ? { lo: span.lo, hi: x } : { lo: x, hi: x }
}

/** Chapters the journal covers: fully (every verse, over any number of entries) or in part. */
export function journalChapters(passages: Passage[]): { full: Set<string>; part: Set<string> } {
  const seen = new Map<string, Set<number>>()
  for (const p of passages) {
    const book = getBook(p.b)
    if (!book) continue
    for (let c = p.c1; c <= p.c2; c++) {
      const key = chapterKey(p.b, c)
      const verses = seen.get(key) ?? new Set<number>()
      for (let v = p.v1 ?? 1; v <= (p.v2 ?? verseCount(book, c)); v++) verses.add(v)
      seen.set(key, verses)
    }
  }
  const full = new Set<string>()
  const part = new Set<string>()
  for (const [key, verses] of seen) {
    const [b, c] = key.split('.')
    const book = getBook(b!)!
    const i = Number(c) - 1
    // Every verse of either numbering is the whole chapter.
    ;(verses.size >= Math.min(book.verses[i]!, book.versesTb[i]!) ? full : part).add(key)
  }
  return { full, part }
}

/** Never rounds up, so 100% only shows when every chapter is read. */
export function percent(n: number, of: number): string {
  const p = (n / of) * 100
  if (p === 0 || p >= 10) return `${Math.floor(p)}%`
  const tenths = String(Math.max(0.1, Math.floor(p * 10) / 10))
  return `${appLang() === 'id' ? tenths.replace('.', ',') : tenths}%`
}
