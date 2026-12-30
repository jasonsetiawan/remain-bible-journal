import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useSync } from '../cloud'
import { db, headOf, isNote, markdownOf, newestFirst, yearOf, type Entry } from '../db'
import { backupDue, lastExportAt, remindLater } from '../lib/backup'
import { monthTitle, shortDay, today } from '../lib/dates'
import { passageLabel } from '../lib/passages'
import { photoIds, plainText } from '../lib/richText'
import { Icon, RoundButton, go } from '../ui'
import { openSearch } from './Search'
import { GoogleButton } from './Google'
import { StreakCalendar, StreakCard } from './Streak'

export function JournalScreen({ entries }: { entries: Entry[] }) {
  const now = today()
  const [calendar, setCalendar] = useState(false)
  const [, setPostponed] = useState(false)
  const cloud = useSync()
  // While syncing works, the journal is already kept somewhere else.
  const synced = cloud.account !== null && (!cloud.problem || cloud.problem === 'offline')
  const signInAgain = !!cloud.account && (cloud.problem === 'again' || cloud.problem === 'other') && Date.now() >= Number(localStorage.getItem('signInLater'))
  const due = synced || signInAgain ? 0 : backupDue(entries)
  const year = yearOf(now)
  const thisYear = entries.filter((e) => yearOf(e.date) === year)
  const notes = thisYear.filter(isNote).length
  const count = thisYear.length - notes
  const counts = [
    ...(count || !notes ? [count === 1 ? '1 entry' : `${count} entries`] : []),
    ...(notes ? [notes === 1 ? '1 note' : `${notes} notes`] : []),
  ].join(' and ')
  const months: { title: string; items: Entry[] }[] = []
  for (const e of newestFirst(entries)) {
    const title = monthTitle(e.date)
    if (months.at(-1)?.title !== title) months.push({ title, items: [] })
    months.at(-1)!.items.push(e)
  }

  return (
    <main className="with-bar">
      <header className="page-head">
        <div>
          <h1>Journal</h1>
          <p className="muted">{counts} in {year}</p>
        </div>
        <div className="row">
          {entries.length > 0 && <RoundButton icon="search" label="Search" onClick={openSearch} />}
          <RoundButton icon="sync" label="Sync and backup" onClick={() => go('/sync')} />
        </div>
      </header>

      {entries.length === 0 && (
        <div className="empty">
          <div className="empty-number">#1</div>
          <h2>Your first entry starts here</h2>
          <p className="muted">Read a chapter, then tap + and write what's on your mind.</p>
          <div className="start">
            {cloud.account === null && <GoogleButton onError={(result) => go(`/sync/${result}`)} />}
            <button type="button" className="pill" onClick={() => go('/sync')}>Import a file{cloud.account === null && ' instead'}</button>
            {cloud.account === null && <p className="small muted">Or start writing now and sign in later.</p>}
            <a className="small muted about-link" href="./about.html">About and privacy</a>
          </div>
        </div>
      )}

      {entries.length > 0 && <StreakCard entries={entries} onOpen={() => setCalendar(true)} />}
      {calendar && <StreakCalendar entries={entries} onClose={() => setCalendar(false)} />}

      {signInAgain && (
        <section className="card reminder">
          <div>
            <h2>Sign in to keep syncing</h2>
            <p className="muted">Google needs you to sign in again. New entries are safe on this device until then.</p>
          </div>
          <div className="pair">
            <button type="button" className="button quiet"
              onClick={() => { localStorage.setItem('signInLater', String(Date.now() + 86_400_000)); setPostponed(true) }}>Later</button>
            <button type="button" className="button" onClick={() => go('/sync')}>Sign in</button>
          </div>
        </section>
      )}

      {due > 0 && (
        <section className="card reminder">
          <div>
            <h2>Back up your journal</h2>
            <p className="muted">You've written {due} entries {lastExportAt() ? 'since your last export' : 'and never exported them'}. They're only on this device.</p>
          </div>
          <div className="pair">
            <button type="button" className="button quiet" onClick={() => { remindLater(); setPostponed(true) }}>Later</button>
            <button type="button" className="button" onClick={() => go('/sync')}>Export</button>
          </div>
        </section>
      )}

      {months.map((m) => (
        <section key={m.title} className="stack">
          <h2 className="month">{m.title}</h2>
          {m.items.map((e) => (
            <a key={e.id} className="card entry" href={`#/entry/${encodeURIComponent(e.id)}`}>
              <span className="entry-top">
                <strong>{headOf(e)}</strong>
                <span className="small muted">{e.date === now ? 'Today' : shortDay(e.date)}</span>
              </span>
              <Excerpt markdown={markdownOf(e)} />
              {(!isNote(e) || e.title) && <span className="small muted semibold">{e.passages.map(passageLabel).join(' · ') || 'Note'}</span>}
              {e.conflictOf && <span className="small semibold">Second version, edited on another device</span>}
            </a>
          ))}
        </section>
      ))}
    </main>
  )
}

function Excerpt({ markdown }: { markdown: string }) {
  const photo = photoIds(markdown)[0]
  return (
    <span className="entry-body">
      <span className="excerpt">{plainText(markdown)}</span>
      {photo && <Thumb id={photo} />}
    </span>
  )
}

function Thumb({ id }: { id: string }) {
  const thumb = useLiveQuery(() => db.thumbs.get(id), [id])
  return thumb
    ? <img className="thumb" src={thumb.data} alt="Has a photo" />
    : <span className="thumb" role="img" aria-label="Has a photo"><Icon name="photo" size={24} /></span>
}
