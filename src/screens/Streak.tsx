import { newestFirst, type Entry } from '../db'
import { addDays, splitDay, today, week } from '../lib/dates'
import { currentStreak, longestStreak } from '../lib/streak'
import { t } from '../text'
import { Icon, Sheet, go } from '../ui'
import { Month } from './Pickers'

const daysWritten = (entries: Entry[]) => new Set(entries.map((e) => e.date))

export function StreakCard({ entries, onOpen }: { entries: Entry[]; onOpen: () => void }) {
  const now = today()
  const written = daysWritten(entries)
  const streak = currentStreak(written, now)
  const { year, month, date } = splitDay(now)
  const monday = addDays(now, -((new Date(year, month, date).getDay() + 6) % 7))
  const note = written.has(now) ? t('You wrote today') : streak ? t('Write today to make it {n}', { n: streak + 1 }) : t('Write today to start again')

  return (
    <button type="button" className="streak" aria-label={t('{n} day streak. Open calendar', { n: streak })} onClick={onOpen}>
      <span className="streak-top"><b>{streak}</b><span><strong>{t('day streak')}</strong><span className="small">{note}</span></span></span>
      <span className="week">
        {week().map((name, i) => {
          const day = addDays(monday, i)
          const wrote = written.has(day)
          return <span key={name}>{name}<i className={`${wrote ? 'wrote' : ''} ${day === now ? 'now' : ''}`}>{wrote && <Icon name="check" size={16} />}</i></span>
        })}
      </span>
    </button>
  )
}

export function StreakCalendar({ entries, onClose }: { entries: Entry[]; onClose: () => void }) {
  const now = today()
  const written = daysWritten(entries)
  const latest = new Map(newestFirst(entries).reverse().map((e) => [e.date, e]))

  return (
    <Sheet label={t('Days you wrote')} onClose={onClose}>
      <Month start={now} cell={(day) => {
        const entry = latest.get(day)
        return {
          label: entry ? t(', open entry') : t(', write an entry'),
          className: `${entry ? 'wrote' : 'blank'}${day === now ? ' now' : ''}`,
          onClick: () => go(entry ? `/entry/${encodeURIComponent(entry.id)}` : day === now ? '/entry/new' : `/entry/new/${day}`),
        }
      }}>
        {(month) => (
          <dl className="stats">
            <div><dt>{t('Day streak')}</dt><dd>{currentStreak(written, now)}</dd></div>
            <div><dt>{t('Longest')}</dt><dd>{longestStreak(written)}</dd></div>
            <div><dt>{t('This month')}</dt><dd>{[...written].filter((d) => d.startsWith(month)).length}</dd></div>
          </dl>
        )}
      </Month>
      <p className="small muted">{t('Filled days have an entry or a note. Tap one to open it, or tap an empty day to write for it.')}</p>
    </Sheet>
  )
}
