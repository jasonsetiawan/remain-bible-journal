import type { Entry } from '../db'
import { WEEK, addDays, splitDay, today } from '../lib/dates'
import { currentStreak, longestStreak } from '../lib/streak'
import { Icon, Sheet, go } from '../ui'
import { Month } from './Pickers'

const daysWritten = (entries: Entry[]) => new Set(entries.map((e) => e.date))

export function StreakCard({ entries, onOpen }: { entries: Entry[]; onOpen: () => void }) {
  const now = today()
  const written = daysWritten(entries)
  const streak = currentStreak(written, now)
  const { year, month, date } = splitDay(now)
  const monday = addDays(now, -((new Date(year, month, date).getDay() + 6) % 7))
  const note = written.has(now) ? 'You wrote today' : streak ? `Write today to make it ${streak + 1}` : 'Write today to start again'

  return (
    <button type="button" className="streak" aria-label={`${streak} day streak. Open calendar`} onClick={onOpen}>
      <span className="streak-top"><b>{streak}</b><span><strong>day streak</strong><span className="small">{note}</span></span></span>
      <span className="week">
        {WEEK.map((name, i) => {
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
  const latest = new Map<string, Entry>()
  for (const e of entries) if (e.n > (latest.get(e.date)?.n ?? 0)) latest.set(e.date, e)

  return (
    <Sheet label="Days you wrote" onClose={onClose}>
      <Month start={now} cell={(day) => {
        const entry = latest.get(day)
        return {
          label: entry ? ', open entry' : ', write an entry',
          className: `${entry ? 'wrote' : 'blank'}${day === now ? ' now' : ''}`,
          onClick: () => go(entry ? `/entry/${encodeURIComponent(entry.id)}` : day === now ? '/entry/new' : `/entry/new/${day}`),
        }
      }}>
        {(month) => (
          <dl className="stats">
            <div><dt>Day streak</dt><dd>{currentStreak(written, now)}</dd></div>
            <div><dt>Longest</dt><dd>{longestStreak(written)}</dd></div>
            <div><dt>This month</dt><dd>{[...written].filter((d) => d.startsWith(month)).length}</dd></div>
          </dl>
        )}
      </Month>
      <p className="small muted">Filled days have an entry. Tap one to open it, or tap an empty day to write for it.</p>
    </Sheet>
  )
}
