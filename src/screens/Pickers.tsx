import { useState, type ReactNode } from 'react'
import { BOOKS, bookName, getBook } from '../data/books'
import { monthName, splitDay, toDay, today, week } from '../lib/dates'
import { passageLabel, tapSpan, verseCount, type Passage, type Span } from '../lib/passages'
import { t } from '../text'
import { RoundButton, Segments, Sheet } from '../ui'

interface Cell {
  label: string
  className?: string
  pressed?: boolean
  mark?: ReactNode
  onClick: () => void
}

/** One month with arrows to move between months. Days still to come can't be tapped. */
export function Month({ start, cell, children }: { start: string; cell: (day: string) => Cell; children?: (month: string) => ReactNode }) {
  const now = today()
  const [{ year, month }, setView] = useState(() => splitDay(start))
  const move = (by: number) => {
    const d = new Date(year, month + by, 1)
    setView({ year: d.getFullYear(), month: d.getMonth(), date: 1 })
  }
  const lead = (new Date(year, month, 1).getDay() + 6) % 7 // weeks start on Monday
  const length = new Date(year, month + 1, 0).getDate()
  const key = toDay(year, month, 1).slice(0, 7)

  return (
    <>
      {children?.(key)}
      <div className="sheet-head">
        <RoundButton icon="back" label={t('Previous month')} onClick={() => move(-1)} />
        <h2 className="center">{monthName(month)} {year}</h2>
        <RoundButton icon="forward" label={t('Next month')} disabled={key >= now.slice(0, 7)} onClick={() => move(1)} />
      </div>
      <div className="calendar">
        {week().map((d) => <span key={d} className="weekday">{d}</span>)}
        {Array.from({ length }, (_, i) => {
          const day = toDay(year, month, i + 1)
          const { label, className, pressed, mark, onClick } = cell(day)
          return (
            <button key={day} type="button" disabled={day > now} aria-pressed={pressed} className={className}
              aria-label={`${i + 1} ${monthName(month)}${label}`}
              style={i === 0 ? { gridColumnStart: lead + 1 } : undefined} onClick={onClick}>{i + 1}{mark}</button>
          )
        })}
      </div>
    </>
  )
}

export function DatePicker({ value, written, onPick, onClose }: {
  value: string; written: Set<string>; onPick: (day: string) => void; onClose: () => void
}) {
  return (
    <Sheet label={t('Choose a date')} onClose={onClose}>
      <Month start={value} cell={(day) => ({
        label: written.has(day) ? t(', written') : '',
        pressed: day === value,
        mark: <i className={written.has(day) ? 'dot on' : 'dot'} />,
        onClick: () => onPick(day),
      })} />
      <p className="legend"><i className="dot on" /> {t('Days you wrote')}</p>
    </Sheet>
  )
}

function NumberGrid({ count, span, noun, onTap }: { count: number; span: Span; noun: 'Chapter {n}' | 'Verse {n}'; onTap: (n: number) => void }) {
  const { lo, hi } = span
  return (
    <div className="grid scroll">
      {Array.from({ length: count }, (_, i) => {
        const n = i + 1
        const inside = lo !== undefined && hi !== undefined && n >= lo && n <= hi
        return (
          <button key={n} type="button" aria-label={t(noun, { n })} aria-pressed={inside}
            className={inside && n !== lo && n !== hi ? 'between' : undefined} onClick={() => onTap(n)}>{n}</button>
        )
      })}
    </div>
  )
}

/** Book, then chapters, then optionally verses. `value` is the passage being changed, if any. */
export function PassagePicker({ value, near, onPick, onRemove, onClose }: {
  value?: Passage; near: string; onPick: (p: Passage) => void; onRemove?: () => void; onClose: () => void
}) {
  const [step, setStep] = useState<'books' | 'chapters' | 'verses'>(value ? 'chapters' : 'books')
  const [bookId, setBookId] = useState(value?.b ?? near)
  const [half, setHalf] = useState(getBook(bookId)?.testament === 'NT' ? 1 : 0)
  const [chapters, setChapters] = useState<Span>(value ? { lo: value.c1, hi: value.c2 } : {})
  const [verses, setVerses] = useState<Span>(value?.v1 ? { lo: value.v1, hi: value.v2 } : {})
  // While fresh, the first tap replaces the selection instead of extending it.
  const [fresh, setFresh] = useState(true)

  const book = getBook(bookId)!
  const { lo, hi } = chapters
  const single = lo !== undefined && lo === hi
  const picked: Passage | undefined = lo === undefined ? undefined : {
    b: bookId, c1: lo, c2: hi!, ...(single && verses.lo ? { v1: verses.lo, v2: verses.hi } : {}),
  }
  const show = (next: typeof step) => { setStep(next); setFresh(true) }

  if (step === 'books') {
    return (
      <Sheet key="books" label={t('Choose a book')} onClose={onClose}>
        <h2>{t('Choose a book')}</h2>
        <Segments names={[t('Old Testament'), t('New Testament')]} value={half} onChange={setHalf} />
        <div className="books scroll">
          {BOOKS.filter((b) => b.testament === (half ? 'NT' : 'OT')).map((b) => (
            <button key={b.id} type="button" aria-pressed={b.id === bookId} onClick={() => {
              if (b.id !== bookId || lo === undefined) {
                setBookId(b.id)
                setChapters(b.verses.length === 1 ? { lo: 1, hi: 1 } : {})
                setVerses({})
              }
              show('chapters')
            }}>{bookName(b)}</button>
          ))}
        </div>
      </Sheet>
    )
  }

  if (step === 'verses' && picked && lo !== undefined) {
    return (
      <Sheet key="verses" label={t('Choose verses')} onClose={onClose}>
        <div className="sheet-head">
          <RoundButton icon="back" label={t('Back to chapters')} onClick={() => show('chapters')} />
          <h2>{passageLabel({ b: bookId, c1: lo, c2: lo })}</h2>
        </div>
        <p className="muted">{t('Tap one verse, or the first and last.')}</p>
        <NumberGrid count={verseCount(book, lo)} span={verses} noun="Verse {n}" onTap={(n) => { setVerses(tapSpan(verses, fresh, n)); setFresh(false) }} />
        <button type="button" className="button" onClick={() => onPick(picked)}>
          {verses.lo ? t('Use {name}', { name: passageLabel(picked) }) : t('Use whole chapter')}
        </button>
      </Sheet>
    )
  }

  return (
    <Sheet key="chapters" label={t('Choose chapters')} onClose={onClose}>
      <div className="sheet-head">
        <RoundButton icon="back" label={t('Back to books')} onClick={() => show('books')} />
        <h2>{bookName(book)}</h2>
        {onRemove && <button type="button" className="pill" onClick={onRemove}>{t('Remove')}</button>}
      </div>
      <p className="muted">{t('Tap one chapter, or the first and last.')}</p>
      <NumberGrid count={book.verses.length} span={chapters} noun="Chapter {n}"
        onTap={(n) => { setChapters(tapSpan(chapters, fresh, n)); setVerses({}); setFresh(false) }} />
      <div className="pair">
        {single && <button type="button" className="button plain" onClick={() => show('verses')}>{t('Choose verses')}</button>}
        <button type="button" className="button" disabled={!picked} onClick={() => picked && onPick(picked)}>
          {picked ? t('Use {name}', { name: passageLabel(picked) }) : t('Pick a chapter')}
        </button>
      </div>
    </Sheet>
  )
}
