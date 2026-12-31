import { useMemo, useState } from 'react'
import { BOOKS, bookName, getBook, type Book } from '../data/books'
import { isNote, moveInPlan, setTicks, type Entry, type PlanPlace, type Tick } from '../db'
import { appLang } from '../lib/language'
import { chapterKey, chapterKeys, journalChapters, percent } from '../lib/passages'
import { readingKeys, type Plan } from '../lib/plans'
import { t } from '../text'
import { Icon, Segments, Sheet } from '../ui'
import { PlanCard } from './Plans'

export function TrackerScreen({ entries, ticks, plans }: { entries: Entry[]; ticks: Tick[]; plans: PlanPlace[] }) {
  const { full, part } = useMemo(() => journalChapters(entries.flatMap((e) => e.passages)), [entries])
  const mine = useMemo(() => new Set(ticks.filter((tick) => tick.read).map((tick) => tick.id)), [ticks])
  const [half, setHalf] = useState(() => {
    const latest = entries.filter((e) => !isNote(e)).reduce<Entry | undefined>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), undefined)
    return getBook(latest?.passages[0]?.b ?? '')?.testament === 'NT' ? 1 : 0
  })
  const [openId, setOpenId] = useState<string>()
  const [undo, setUndo] = useState<{ book: Book; ids: string[]; read: boolean }>()
  const [undoDay, setUndoDay] = useState<{ plan: Plan; day: number; ids: string[] }>()

  const isRead = (key: string) => mine.has(key) || full.has(key)
  const readIn = (book: Book) => chapterKeys(book).filter(isRead).length
  // Chapters read in the journal can't be unchecked here, only the ones ticked by hand.
  const byHand = (book: Book) => chapterKeys(book).filter((k) => mine.has(k))
  const setAll = (book: Book, read: boolean) => {
    const ids = read ? chapterKeys(book).filter((k) => !isRead(k)) : byHand(book)
    setUndo({ book, ids, read })
    setUndoDay(undefined)
    void setTicks(ids, read)
  }
  const readDay = (plan: Plan, day: number) => {
    const ids = readingKeys(plan, day).filter((k) => !isRead(k))
    setUndoDay({ plan, day, ids })
    setUndo(undefined)
    void moveInPlan(plan.id, day + 1, ids, true)
  }
  const undoReading = () => {
    if (undoDay) void moveInPlan(undoDay.plan.id, undoDay.day, undoDay.ids, false)
    setUndoDay(undefined)
  }
  const undoMark = () => {
    if (undo) void setTicks(undo.ids, !undo.read)
    setUndo(undefined)
  }
  const stat = (books: Book[]) => {
    const read = books.reduce((n, b) => n + readIn(b), 0)
    const total = books.reduce((n, b) => n + b.verses.length, 0)
    return { percent: percent(read, total), width: `${(read / total) * 100}%`, count: t('{a} of {b} chapters', { a: read.toLocaleString(appLang()), b: total.toLocaleString(appLang()) }) }
  }
  const all = stat(BOOKS)
  const testaments = (['OT', 'NT'] as const).map((half) => ({
    name: half === 'OT' ? t('Old Testament') : t('New Testament'), ...stat(BOOKS.filter((b) => b.testament === half)),
  }))
  const open = openId ? getBook(openId) : undefined
  const canUndo = !!undo && undo.book === open

  return (
    <main className="with-bar">
      <header className="page-head"><h1>{t('Tracker')}</h1></header>
      <PlanCard places={plans} onRead={readDay} />

      <section className="progress">
        <div>
          <h2>{t('Whole Bible')}</h2>
          <div className="big">{all.percent}</div>
          <div className="track thick"><i style={{ width: all.width }} /></div>
          <p>{all.count}</p>
        </div>
        <div className="halves">
          {testaments.map((one) => (
            <div key={one.name}>
              <h2>{one.name}</h2>
              <div className="mid">{one.percent}</div>
              <div className="track"><i style={{ width: one.width }} /></div>
              <p>{one.count}</p>
            </div>
          ))}
        </div>
      </section>

      <Segments names={[t('Old Testament'), t('New Testament')]} value={half} onChange={setHalf} />

      <ul className="book-list">
        {BOOKS.filter((b) => b.testament === (half ? 'NT' : 'OT')).map((b) => {
          const read = readIn(b)
          const done = read === b.verses.length
          return (
            <li key={b.id}>
              <button type="button" className="book-name" onClick={() => setOpenId(b.id)}>
                <span>{bookName(b)}</span><span className="small muted">{t('{a} of {b}', { a: read, b: b.verses.length })}</span>
              </button>
              {/* A finished book opens instead of clearing, so one tap can't wipe it. */}
              <button type="button" className="tick" aria-label={t(done ? '{name}, all read' : 'Mark all of {name} as read', { name: bookName(b) })}
                onClick={() => (done ? setOpenId(b.id) : setAll(b, true))}>
                <span className={done ? 'ring done' : 'ring'}>{done && <Icon name="check" size={16} />}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {undoDay && !open && (
        <div className="toast" role="status">
          <span>{t('Day {n} done', { n: undoDay.day })}</span>
          <button type="button" onClick={undoReading}>{t('Undo')}</button>
        </div>
      )}
      {undo && !open && (
        <div className="toast" role="status">
          <span>{t(undo.read ? '{name} marked as read' : '{name} unchecked', { name: bookName(undo.book) })}</span>
          <button type="button" onClick={undoMark}>{t('Undo')}</button>
        </div>
      )}

      {open && (
        <Sheet label={t('{name} chapters read', { name: bookName(open) })} onClose={() => setOpenId(undefined)}>
          <div className="sheet-head">
            <div className="grow">
              <h2>{bookName(open)}</h2>
              <p className="small muted">{t('{a} of {b} chapters read', { a: readIn(open), b: open.verses.length })}</p>
            </div>
            {canUndo && <button type="button" className="pill" onClick={undoMark}>{t('Undo')}</button>}
          </div>
          <div className="pair">
            <button type="button" className="pill grow" disabled={readIn(open) === open.verses.length} onClick={() => setAll(open, true)}>{t('Check all')}</button>
            <button type="button" className="pill grow" disabled={!byHand(open).length} onClick={() => setAll(open, false)}>{t('Uncheck all')}</button>
          </div>
          <div className="grid scroll">
            {open.verses.map((_, i) => {
              const key = chapterKey(open.id, i + 1)
              const fromJournal = full.has(key)
              const some = !isRead(key) && part.has(key)
              return (
                <button key={key} type="button" aria-pressed={isRead(key)} disabled={fromJournal} className={some ? 'some' : undefined}
                  aria-label={t(fromJournal ? 'Chapter {n}, read in your journal' : some ? 'Chapter {n}, some verses read' : 'Chapter {n}', { n: i + 1 })}
                  onClick={() => { setUndo(undefined); setUndoDay(undefined); void setTicks([key], !mine.has(key)) }}>
                  {i + 1}<i className={fromJournal ? 'dot on' : 'dot'} />
                </button>
              )
            })}
          </div>
          <p className="legend"><i className="dot on" /> {t('From your journal')} <i className="box" /> {t('Some verses read')}</p>
        </Sheet>
      )}
    </main>
  )
}
