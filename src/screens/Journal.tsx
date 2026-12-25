import type { Entry } from '../db'
import { yearOf } from '../db'
import { monthTitle, shortDay, today } from '../lib/dates'
import { passageLabel } from '../lib/passages'
import { RoundButton, go } from '../ui'

export function JournalScreen({ entries }: { entries: Entry[] }) {
  const now = today()
  const year = yearOf(now)
  const count = entries.filter((e) => yearOf(e.date) === year).length
  const months: { title: string; items: Entry[] }[] = []
  for (const e of [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n)) {
    const title = monthTitle(e.date)
    if (months.at(-1)?.title !== title) months.push({ title, items: [] })
    months.at(-1)!.items.push(e)
  }

  return (
    <main className="with-bar">
      <header className="page-head">
        <div>
          <h1>Journal</h1>
          <p className="muted">{count} {count === 1 ? 'entry' : 'entries'} in {year}</p>
        </div>
        <RoundButton icon="sync" label="Export and import" onClick={() => go('/sync')} />
      </header>

      {entries.length === 0 && (
        <div className="empty">
          <div className="empty-number">#1</div>
          <h2>Your first entry starts here</h2>
          <p className="muted">Read a chapter, then tap + and write what's on your mind.</p>
          <button type="button" className="pill" onClick={() => go('/sync')}>Import from another device</button>
        </div>
      )}

      {months.map((m) => (
        <section key={m.title} className="stack">
          <h2 className="month">{m.title}</h2>
          {m.items.map((e) => (
            <a key={e.id} className="card entry" href={`#/entry/${encodeURIComponent(e.id)}`}>
              <span className="entry-top">
                <strong>#{e.n}{e.title && ` ${e.title}`}</strong>
                <span className="small muted">{e.date === now ? 'Today' : shortDay(e.date)}</span>
              </span>
              <span className="excerpt">{e.text}</span>
              <span className="small muted semibold">{e.passages.map(passageLabel).join(' · ')}</span>
              {e.conflictOf && <span className="small semibold">Second version, edited on another device</span>}
            </a>
          ))}
        </section>
      ))}
    </main>
  )
}
