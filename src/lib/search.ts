import { BOOKS, bookName, getBook, type Book } from '../data/books'
import { markdownOf, newestFirst, type Entry } from '../db'
import { appLang, type Lang } from './language'
import { verseCount, type Passage } from './passages'
import { plainText } from './richText'

export interface Part {
  text: string
  hit: boolean
}

export interface Result {
  entry: Entry
  /** The start of the writing, or the part around the first match, split so matches can stand out. */
  excerpt: Part[]
  /** For each passage of the entry, whether it matched. */
  passages: boolean[]
}

/** Lower case without accents. Every character keeps its place, so matches line up with the original. */
const fold = (text: string) =>
  text.replace(/[^\0-\x7f]/g, (c) => (c === '\u2019' ? "'" : c.normalize('NFD')[0]!)).toLowerCase()

// ---- Scripture ----

interface Wanted {
  books: string[]
  c1?: number
  c2?: number
  v1?: number
  v2?: number
}

function findBooks(name: string, hasChapter: boolean): string[] {
  if (name.length < (hasChapter ? 2 : 3)) return []
  const mine = appLang()
  const key = (b: Book, lang: Lang) => bookName(b, lang).toLowerCase().replace(/[ -]/g, '')
  const langs: Lang[] = [mine, mine === 'id' ? 'en' : 'id']
  // Names work in both languages. Indonesian short names such as "yes" (Isaiah) are also English words, so there they need a chapter.
  const exact = BOOKS.filter((b) => langs.some((l) => key(b, l) === name) || b.aliases.includes(name) || ((hasChapter || mine === 'id') && b.aliasId === name))
  if (hasChapter && exact.length) return exact.map((b) => b.id)
  for (const lang of hasChapter ? langs : [mine]) {
    const found = BOOKS.filter((b) => exact.includes(b) || key(b, lang).startsWith(name))
    if (found.length) return found.map((b) => b.id)
  }
  if (exact.length || name.length <= 3) return exact.map((b) => b.id)
  // "corinthians" means both letters, but "john" doesn't mean 1 John.
  return BOOKS.filter((b) => /^\d/.test(b.name) && langs.some((l) => key(b, l).slice(1).startsWith(name))).map((b) => b.id)
}

/** Reads "John", "jn 15", "John 14-15", "John 15:5" or "John 15:1-17". Expects folded text. */
function readScripture(query: string): Wanted | undefined {
  const m = /^((?:[123] ?)?[a-z][a-z -]*?)(?: ?(\d+)(?::(\d+))?(?: ?[-\u2013] ?(\d+))?)?$/.exec(query)
  if (!m) return undefined
  const [c, v, end] = [m[2], m[3], m[4]].map((n) => (n ? Number(n) : undefined))
  const books = findBooks(m[1]!.replace(/[ -]/g, ''), c !== undefined)
  if (!books.length) return undefined
  if (c === undefined) return { books }
  if (v !== undefined) return { books, c1: c, c2: c, v1: v, v2: end ?? v }
  // In a book with one chapter, "Jude 5" is a verse.
  if (books.every((b) => getBook(b)!.verses.length === 1) && (end ?? c) > 1) return { books, c1: 1, c2: 1, v1: c, v2: end ?? c }
  return { books, c1: c, c2: end ?? c }
}

function covers(p: Passage, want: Wanted): boolean {
  if (!want.books.includes(p.b)) return false
  if (want.c1 === undefined || want.c2 === undefined) return true
  if (p.c2 < want.c1 || p.c1 > want.c2) return false
  if (want.v1 === undefined || want.v2 === undefined) return true
  // A whole chapter includes its verses, but not ones the chapter doesn't have.
  return (p.v1 ?? 1) <= want.v2 && (p.v2 ?? verseCount(getBook(p.b)!, want.c1)) >= want.v1
}

// ---- Words ----

/** Splits text at every word that starts with one of `words`. */
function split(text: string, words: string[]): Part[] {
  if (!words.length) return [{ text, hit: false }]
  const starts = words.map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('|')
  const parts: Part[] = []
  let at = 0
  for (const m of fold(text).matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${starts})[\\p{L}\\p{N}]*`, 'gu'))) {
    if (m.index > at) parts.push({ text: text.slice(at, m.index), hit: false })
    at = m.index + m[0].length
    parts.push({ text: text.slice(m.index, at), hit: true })
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false })
  return parts
}

/** Brings a match far into the entry into view. */
function around(parts: Part[]): Part[] {
  const [first, ...rest] = parts
  if (!first || first.hit || !rest.length || first.text.length <= 45) return parts
  return [{ text: `\u2026 ${first.text.slice(-30).replace(/^\S*\s/, '')}`, hit: false }, ...rest]
}

export type Searchable = { entry: Entry; text: string }[]

/** Done once per visit, so typing stays quick in a long journal. */
export const prepare = (entries: Entry[]): Searchable =>
  newestFirst(entries).map((entry) => ({ entry, text: plainText(markdownOf(entry)) }))

/** Entries whose title and writing contain every word, or that include the scripture. Newest first. */
export function search(all: Searchable, query: string): Result[] {
  const q = fold(query).trim().replace(/\s+/g, ' ')
  const want = readScripture(q)
  const words = q.split(' ').map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean)
  const found: Result[] = []
  for (const { entry, text } of all) {
    const passages = entry.passages.map((p) => !!want && covers(p, want))
    const inWords = words.length > 0 && words.every((w) => split(`${entry.title} ${text}`, [w]).some((p) => p.hit))
    if (!inWords && !passages.includes(true)) continue
    found.push({ entry, passages, excerpt: around(split(text, inWords ? words : [])) })
  }
  return found
}

/** The books written about, most entries first. */
export function booksWritten(entries: Entry[]): { id: string; name: string; count: number }[] {
  return BOOKS.map((b) => ({ id: b.id, name: bookName(b), count: entries.filter((e) => e.passages.some((p) => p.b === b.id)).length }))
    .filter((b) => b.count)
    .sort((a, b) => b.count - a.count)
}
