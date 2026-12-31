import { appLang, type Lang } from '../lib/language'

export interface Book {
  id: string
  name: string
  testament: 'OT' | 'NT'
  aliases: string[]
  /** Its name and short name in Indonesian Bibles. */
  nameId: string
  aliasId: string
  /** Verses in each chapter, as numbered in the KJV and most English Bibles. */
  verses: number[]
  /** The same in Terjemahan Baru (TB and TB2), which often counts a psalm's heading as verse 1. */
  versesTb: number[]
}

type Row = [id: string, name: string, aliases: string, verses: string]

const OT: Row[] = [
  ['GEN', 'Genesis', 'gen ge gn', '31,25,24,26,32,22,24,22,29,32,32,20,18,24,21,16,27,33,38,18,34,24,20,67,34,35,46,22,35,43,55,32,20,31,29,43,36,30,23,23,57,38,34,34,28,34,31,22,33,26'],
  ['EXO', 'Exodus', 'ex exo exod', '22,25,22,31,23,30,25,32,35,29,10,51,22,31,27,36,16,27,25,26,36,31,33,18,40,37,21,43,46,38,18,35,23,35,35,38,29,31,43,38'],
  ['LEV', 'Leviticus', 'lev le lv', '17,16,17,35,19,30,38,36,24,20,47,8,59,57,33,34,16,30,37,27,24,33,44,23,55,46,34'],
  ['NUM', 'Numbers', 'num nu nm', '54,34,51,49,31,27,89,26,23,36,35,16,33,45,41,50,13,32,22,29,35,41,30,25,18,65,23,31,40,16,54,42,56,29,34,13'],
  ['DEU', 'Deuteronomy', 'deut deu dt', '46,37,29,49,33,25,26,20,29,22,32,32,18,29,23,22,20,22,21,20,23,30,25,22,19,19,26,68,29,20,30,52,29,12'],
  ['JOS', 'Joshua', 'josh jos', '18,24,17,24,15,27,26,35,27,43,23,24,33,15,63,10,18,28,51,9,45,34,16,33'],
  ['JDG', 'Judges', 'judg jdg', '36,23,31,24,31,40,25,35,57,18,40,15,25,20,20,31,13,31,30,48,25'],
  ['RUT', 'Ruth', 'rut ru', '22,23,18,22'],
  ['1SA', '1 Samuel', '1sam 1sa 1sm', '28,36,21,22,12,21,17,22,27,27,15,25,23,52,35,23,58,30,24,42,15,23,29,22,44,25,12,25,11,31,13'],
  ['2SA', '2 Samuel', '2sam 2sa 2sm', '27,32,39,12,25,23,29,18,13,19,27,31,39,33,37,23,29,33,43,26,22,51,39,25'],
  ['1KI', '1 Kings', '1kgs 1ki 1kin', '53,46,28,34,18,38,51,66,28,29,43,33,34,31,34,34,24,46,21,43,29,53'],
  ['2KI', '2 Kings', '2kgs 2ki 2kin', '18,25,27,44,27,33,20,29,37,36,21,21,25,29,38,20,41,37,37,21,26,20,37,20,30'],
  ['1CH', '1 Chronicles', '1chr 1ch 1chron', '54,55,24,43,26,81,40,40,44,14,47,40,14,17,29,43,27,17,19,8,30,19,32,31,31,32,34,21,30'],
  ['2CH', '2 Chronicles', '2chr 2ch 2chron', '17,18,17,22,14,42,22,18,31,19,23,16,22,15,19,14,19,34,11,37,20,12,21,27,28,23,9,27,36,27,21,33,25,33,27,23'],
  ['EZR', 'Ezra', 'ezr', '11,70,13,24,17,22,28,36,15,44'],
  ['NEH', 'Nehemiah', 'neh ne', '11,20,32,23,19,19,73,18,38,39,36,47,31'],
  ['EST', 'Esther', 'est esth', '22,23,15,17,14,14,10,17,32,3'],
  ['JOB', 'Job', 'jb', '22,13,26,21,27,30,21,22,35,22,20,25,28,22,35,22,16,21,29,29,34,30,17,25,6,14,23,28,25,31,40,22,33,37,16,33,24,41,30,24,34,17'],
  ['PSA', 'Psalms', 'psalm ps psa pss', '6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6'],
  ['PRO', 'Proverbs', 'prov pro prv', '33,22,35,27,23,35,27,36,18,32,31,28,25,35,33,33,28,24,29,30,31,29,35,34,28,28,27,28,27,33,31'],
  ['ECC', 'Ecclesiastes', 'eccl ecc qoheleth', '18,26,22,16,20,12,29,17,18,20,10,14'],
  ['SNG', 'Song of Songs', 'song sng sos songofsolomon canticles', '17,17,11,16,16,13,13,14'],
  ['ISA', 'Isaiah', 'isa is', '31,22,26,6,30,13,25,22,21,34,16,6,22,32,9,14,14,7,25,6,17,25,18,23,12,21,13,29,24,33,9,20,24,17,10,22,38,22,8,31,29,25,28,28,25,13,15,22,26,11,23,15,12,17,13,12,21,14,21,22,11,12,19,12,25,24'],
  ['JER', 'Jeremiah', 'jer', '19,37,25,31,31,30,34,22,26,25,23,17,27,22,21,21,27,23,15,18,14,30,40,10,38,24,22,17,32,24,40,44,26,22,19,32,21,28,18,16,18,22,13,30,5,28,7,47,39,46,64,34'],
  ['LAM', 'Lamentations', 'lam', '22,22,66,22,22'],
  ['EZK', 'Ezekiel', 'ezek ezk eze', '28,10,27,17,17,14,27,18,11,22,25,28,23,23,8,63,24,32,14,49,32,31,49,27,17,21,36,26,21,26,18,32,33,31,15,38,28,23,29,49,26,20,27,31,25,24,23,35'],
  ['DAN', 'Daniel', 'dan dn', '21,49,30,37,31,28,28,27,27,21,45,13'],
  ['HOS', 'Hosea', 'hos', '11,23,5,19,15,11,16,14,17,15,12,14,16,9'],
  ['JOL', 'Joel', 'jol jl', '20,32,21'],
  ['AMO', 'Amos', 'amo am', '15,16,15,13,27,14,17,14,15'],
  ['OBA', 'Obadiah', 'obad oba ob', '21'],
  ['JON', 'Jonah', 'jon', '17,10,10,11'],
  ['MIC', 'Micah', 'mic', '16,13,12,13,15,16,20'],
  ['NAM', 'Nahum', 'nah nam', '15,13,19'],
  ['HAB', 'Habakkuk', 'hab', '17,20,19'],
  ['ZEP', 'Zephaniah', 'zeph zep', '18,15,20'],
  ['HAG', 'Haggai', 'hag', '15,23'],
  ['ZEC', 'Zechariah', 'zech zec', '21,13,10,14,11,15,14,23,17,12,17,14,9,21'],
  ['MAL', 'Malachi', 'mal', '14,17,18,6'],
]

const NT: Row[] = [
  ['MAT', 'Matthew', 'matt mat mt', '25,23,17,25,48,34,29,34,38,42,30,50,58,36,39,28,27,35,30,34,46,46,39,51,46,75,66,20'],
  ['MRK', 'Mark', 'mrk mk mar', '45,28,35,41,43,56,37,38,50,52,33,44,37,72,47,20'],
  ['LUK', 'Luke', 'luk lk', '80,52,38,44,39,49,50,56,62,42,54,59,35,35,32,31,37,43,48,47,38,71,56,53'],
  ['JHN', 'John', 'jhn jn joh', '51,25,36,54,47,71,53,59,41,42,57,50,38,31,27,33,26,40,42,31,25'],
  ['ACT', 'Acts', 'act ac', '26,47,26,37,42,15,60,40,43,48,30,25,52,28,41,40,34,28,41,38,40,30,35,27,27,32,44,31'],
  ['ROM', 'Romans', 'rom ro rm', '32,29,31,25,21,23,25,39,33,21,36,21,14,23,33,27'],
  ['1CO', '1 Corinthians', '1cor 1co', '31,16,23,21,13,20,40,13,27,33,34,31,13,40,58,24'],
  ['2CO', '2 Corinthians', '2cor 2co', '24,17,18,18,21,18,16,24,15,18,33,21,14'],
  ['GAL', 'Galatians', 'gal ga', '24,21,29,31,26,18'],
  ['EPH', 'Ephesians', 'eph', '23,22,21,32,33,24'],
  ['PHP', 'Philippians', 'phil php', '30,30,21,23'],
  ['COL', 'Colossians', 'col', '29,23,25,18'],
  ['1TH', '1 Thessalonians', '1thess 1th 1thes', '10,20,13,18,28'],
  ['2TH', '2 Thessalonians', '2thess 2th 2thes', '12,17,18'],
  ['1TI', '1 Timothy', '1tim 1ti', '20,15,16,16,25,21'],
  ['2TI', '2 Timothy', '2tim 2ti', '18,26,17,22'],
  ['TIT', 'Titus', 'tit', '16,15,15'],
  ['PHM', 'Philemon', 'phlm phm philem', '25'],
  ['HEB', 'Hebrews', 'heb', '14,18,19,16,14,20,28,13,28,39,40,29,25'],
  ['JAS', 'James', 'jas jam jm', '27,26,18,17,20'],
  ['1PE', '1 Peter', '1pet 1pe 1pt', '25,25,22,19,14'],
  ['2PE', '2 Peter', '2pet 2pe 2pt', '21,22,18'],
  ['1JN', '1 John', '1jn 1jo 1joh', '10,29,24,21,21'],
  ['2JN', '2 John', '2jn 2jo 2joh', '13'],
  ['3JN', '3 John', '3jn 3jo 3joh', '14'],
  ['JUD', 'Jude', 'jud', '25'],
  ['REV', 'Revelation', 'rev re revelations', '20,29,22,11,14,17,17,13,21,11,19,17,18,20,8,21,18,24,21,15,27,21'],
]

// In the order of the Bible: name, then short name.
const INDONESIAN = [
  'Kejadian:kej', 'Keluaran:kel', 'Imamat:im', 'Bilangan:bil', 'Ulangan:ul', 'Yosua:yos',
  'Hakim-hakim:hak', 'Rut:rut', '1 Samuel:1sam', '2 Samuel:2sam', '1 Raja-raja:1raj', '2 Raja-raja:2raj',
  '1 Tawarikh:1taw', '2 Tawarikh:2taw', 'Ezra:ezr', 'Nehemia:neh', 'Ester:est', 'Ayub:ayb',
  'Mazmur:mzm', 'Amsal:ams', 'Pengkhotbah:pkh', 'Kidung Agung:kid', 'Yesaya:yes', 'Yeremia:yer',
  'Ratapan:rat', 'Yehezkiel:yeh', 'Daniel:dan', 'Hosea:hos', 'Yoel:yl', 'Amos:am',
  'Obaja:ob', 'Yunus:yun', 'Mikha:mi', 'Nahum:nah', 'Habakuk:hab', 'Zefanya:zef',
  'Hagai:hag', 'Zakharia:za', 'Maleakhi:mal', 'Matius:mat', 'Markus:mrk', 'Lukas:luk',
  'Yohanes:yoh', 'Kisah Para Rasul:kis', 'Roma:rm', '1 Korintus:1kor', '2 Korintus:2kor', 'Galatia:gal',
  'Efesus:ef', 'Filipi:flp', 'Kolose:kol', '1 Tesalonika:1tes', '2 Tesalonika:2tes', '1 Timotius:1tim',
  '2 Timotius:2tim', 'Titus:tit', 'Filemon:flm', 'Ibrani:ibr', 'Yakobus:yak', '1 Petrus:1ptr',
  '2 Petrus:2ptr', '1 Yohanes:1yoh', '2 Yohanes:2yoh', '3 Yohanes:3yoh', 'Yudas:yud', 'Wahyu:why',
].map((s) => s.split(':') as [string, string])

/** The chapters where TB has a different number of verses, as chapter:verses. Three copies of its text agree on every chapter. */
const TB: Record<string, string> = {
  EXO: '5:24 6:29', '1SA': '20:43 23:28 24:23', '1KI': '22:54', NEH: '8:19', JOB: '38:38 39:38 40:28 41:25',
  PSA: '3:9 4:9 5:13 6:11 7:18 8:10 9:21 12:9 18:51 19:15 20:10 21:14 22:32 30:13 31:25 34:23 36:13 38:23 39:14 40:18 41:14 42:12 44:27 45:18 46:12 47:10 48:15 49:21 51:21 52:11 53:7 54:9 55:24 56:14 57:12 58:12 59:18 60:14 61:9 62:13 63:12 64:11 65:14 67:8 68:36 69:37 70:6 75:11 76:13 77:21 80:20 81:17 83:19 84:13 85:14 88:19 89:53 92:16 102:29 108:14 140:14 142:8',
  ECC: '4:17 5:19', ISA: '8:23 9:20', DAN: '5:30 6:29', HOS: '1:12 2:22 11:11 12:15 13:15 14:10', MIC: '4:14 5:14', HAG: '1:14 2:24',
  ACT: '19:40', ROM: '7:26', '2CO': '13:13', '3JN': '1:15', REV: '12:18',
}
function inTb(id: string, verses: number[]): number[] {
  const counts = [...verses]
  for (const [chapter, count] of (TB[id]?.split(' ') ?? []).map((s) => s.split(':').map(Number))) counts[chapter! - 1] = count!
  return counts
}

type Named = Omit<Book, 'nameId' | 'aliasId'>
const toBook = (testament: 'OT' | 'NT') => ([id, name, aliases, verses]: Row): Named => ({
  id,
  name,
  testament,
  aliases: aliases.split(' '),
  verses: verses.split(',').map(Number),
  versesTb: inTb(id, verses.split(',').map(Number)),
})

export const BOOKS: Book[] = [...OT.map(toBook('OT')), ...NT.map(toBook('NT'))]
  .map((book, i) => ({ ...book, nameId: INDONESIAN[i]![0], aliasId: INDONESIAN[i]![1] }))

export const bookName = (book: Book, lang: Lang = appLang()) => (lang === 'id' ? book.nameId : book.name)

const byId = new Map(BOOKS.map((b) => [b.id, b]))

export const getBook = (id: string): Book | undefined => byId.get(id)
