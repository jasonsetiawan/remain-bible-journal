import { useMemo, useState } from 'react'
import { BOOKS, getBook, type Book } from '../data/books'
import { isNote, setTicks, type Entry, type Tick } from '../db'
import { chapterKey, chapterKeys, journalChapters, percent } from '../lib/passages'
import { Icon, Segments, Sheet } from '../ui'

export function TrackerScreen({ entries, ticks }: { entries: Entry[]; ticks: Tick[] }) {
  const { full, part } = useMemo(() => journalChapters(entries.flatMap((e) => e.passages)), [entries])
  const mine = useMemo(() => new Set(ticks.filter((t) => t.read).map((t) => t.id)), [ticks])
  const [half, setHalf] = useState(() => {
    const latest = entries.filter((e) => !isNote(e)).reduce<Entry | undefined>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), undefined)
    return getBook(latest?.passages[0]?.b ?? '')?.testament === 'NT' ? 1 : 0
  })
  const [openId, setOpenId] = useState<string>()
  const [undo, setUndo] = useState<{ book: Book; ids: string[]; read: boolean }>()

  const isRead = (key: string) => mine.has(key) || full.has(key)
  const readIn = (book: Book) => chapterKeys(book).filter(isRead).length
  // Chapters read in the journal can't be unchecked here, only the ones ticked by hand.
  const byHand = (book: Book) => chapterKeys(book).filter((k) => mine.has(k))
  const setAll = (book: Book, read: boolean) => {
    const ids = read ? chapterKeys(book).filter((k) => !isRead(k)) : byHand(book)
    setUndo({ book, ids, read })
    void setTicks(ids, read)
  }
  const undoMark = () => {
    if (undo) void setTicks(undo.ids, !undo.read)
    setUndo(undefined)
  }
  const stat = (books: Book[]) => {
    const read = books.reduce((n, b) => n + readIn(b), 0)
    const total = books.reduce((n, b) => n + b.verses.length, 0)
    return { percent: percent(read, total), width: `${(read / total) * 100}%`, count: `${read.toLocaleString('en')} of ${total.toLocaleString('en')} chapters` }
  }
  const all = stat(BOOKS)
  const testaments = (['OT', 'NT'] as const).map((t) => ({
    name: t === 'OT' ? 'Old Testament' : 'New Testament', ...stat(BOOKS.filter((b) => b.testament === t)),
  }))
  const open = openId ? getBook(openId) : undefined
  const canUndo = !!undo && undo.book === open

  return (
    <main className="with-bar">
      <header className="page-head"><h1>Tracker</h1></header>

      <section className="progress">
        <div>
          <h2>Whole Bible</h2>
          <div className="big">{all.percent}</div>
          <div className="track thick"><i style={{ width: all.width }} /></div>
          <p>{all.count}</p>
        </div>
        <div className="halves">
          {testaments.map((t) => (
            <div key={t.name}>
              <h2>{t.name}</h2>
              <div className="mid">{t.percent}</div>
              <div className="track"><i style={{ width: t.width }} /></div>
              <p>{t.count}</p>
            </div>
          ))}
        </div>
      </section>

      <Segments names={['Old Testament', 'New Testament']} value={half} onChange={setHalf} />

      <ul className="book-list">
        {BOOKS.filter((b) => b.testament === (half ? 'NT' : 'OT')).map((b) => {
          const read = readIn(b)
          const done = read === b.verses.length
          return (
            <li key={b.id}>
              <button type="button" className="book-name" onClick={() => setOpenId(b.id)}>
                <span>{b.name}</span><span className="small muted">{read} of {b.verses.length}</span>
              </button>
              {/* A finished book opens instead of clearing, so one tap can't wipe it. */}
              <button type="button" className="tick" aria-label={done ? `${b.name}, all read` : `Mark all of ${b.name} as read`}
                onClick={() => (done ? setOpenId(b.id) : setAll(b, true))}>
                <span className={done ? 'ring done' : 'ring'}>{done && <Icon name="check" size={16} />}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {undo && !open && (
        <div className="toast" role="status">
          <span>{undo.book.name} {undo.read ? 'marked as read' : 'unchecked'}</span>
          <button type="button" onClick={undoMark}>Undo</button>
        </div>
      )}

      {open && (
        <Sheet label={`${open.name} chapters read`} onClose={() => setOpenId(undefined)}>
          <div className="sheet-head">
            <div className="grow">
              <h2>{open.name}</h2>
              <p className="small muted">{readIn(open)} of {open.verses.length} chapters read</p>
            </div>
            {canUndo && <button type="button" className="pill" onClick={undoMark}>Undo</button>}
          </div>
          <div className="pair">
            <button type="button" className="pill grow" disabled={readIn(open) === open.verses.length} onClick={() => setAll(open, true)}>Check all</button>
            <button type="button" className="pill grow" disabled={!byHand(open).length} onClick={() => setAll(open, false)}>Uncheck all</button>
          </div>
          <div className="grid scroll">
            {open.verses.map((_, i) => {
              const key = chapterKey(open.id, i + 1)
              const fromJournal = full.has(key)
              const some = !isRead(key) && part.has(key)
              return (
                <button key={key} type="button" aria-pressed={isRead(key)} disabled={fromJournal} className={some ? 'some' : undefined}
                  aria-label={`Chapter ${i + 1}${fromJournal ? ', read in your journal' : some ? ', some verses read' : ''}`}
                  onClick={() => { setUndo(undefined); void setTicks([key], !mine.has(key)) }}>
                  {i + 1}<i className={fromJournal ? 'dot on' : 'dot'} />
                </button>
              )
            })}
          </div>
          <p className="legend"><i className="dot on" /> From your journal <i className="box" /> Some verses read</p>
        </Sheet>
      )}
    </main>
  )
}
