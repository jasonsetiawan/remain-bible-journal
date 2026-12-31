import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useSync } from '../cloud'
import { db, headOf, isNote, markdownOf, newestFirst, yearOf, type Entry, type PlanPlace } from '../db'
import { backupDue, lastExportAt, remindLater } from '../lib/backup'
import { monthTitle, shortDay, today } from '../lib/dates'
import { passageLabel } from '../lib/passages'
import { photoIds, plainText } from '../lib/richText'
import { t } from '../text'
import { Icon, RoundButton, go } from '../ui'
import { NextReading } from './Plans'
import { AboutLink } from './Settings'
import { openSearch } from './Search'
import { GoogleButton } from './Google'
import { StreakCalendar, StreakCard } from './Streak'

export function JournalScreen({ entries, plans }: { entries: Entry[]; plans: PlanPlace[] }) {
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
    ...(count || !notes ? [count === 1 ? t('1 entry') : t('{n} entries', { n: count })] : []),
    ...(notes ? [notes === 1 ? t('1 note') : t('{n} notes', { n: notes })] : []),
  ]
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
          <h1>{t('Journal')}</h1>
          <p className="muted">{t('{counts} in {year}', { counts: counts.length > 1 ? t('{a} and {b}', { a: counts[0]!, b: counts[1]! }) : counts[0]!, year })}</p>
        </div>
        <div className="row">
          {entries.length > 0 && <RoundButton icon="search" label={t('Search')} onClick={openSearch} />}
          <RoundButton icon="settings" label={t('Settings')} onClick={() => go('/sync')} />
        </div>
      </header>

      {entries.length === 0 && (
        <div className="empty">
          <div className="empty-number">#1</div>
          <h2>{t('Your first entry starts here')}</h2>
          <p className="muted">{t("Read a chapter, then tap + and write what's on your mind.")}</p>
          <div className="start">
            {cloud.account === null && <GoogleButton onError={(result) => go(`/sync/${result}`)} />}
            <button type="button" className="pill" onClick={() => go('/sync')}>{t(cloud.account === null ? 'Import a file instead' : 'Import a file')}</button>
            {cloud.account === null && <p className="small muted">{t('Or start writing now and sign in later.')}</p>}
            <AboutLink className="small muted about-link" />
          </div>
        </div>
      )}

      {entries.length > 0 && <StreakCard entries={entries} onOpen={() => setCalendar(true)} />}
      {entries.length > 0 && <NextReading places={plans} />}
      {calendar && <StreakCalendar entries={entries} onClose={() => setCalendar(false)} />}

      {signInAgain && (
        <section className="card reminder">
          <div>
            <h2>{t('Sign in to keep syncing')}</h2>
            <p className="muted">{t('Google needs you to sign in again. New entries are safe on this device until then.')}</p>
          </div>
          <div className="pair">
            <button type="button" className="button quiet"
              onClick={() => { localStorage.setItem('signInLater', String(Date.now() + 86_400_000)); setPostponed(true) }}>{t('Later')}</button>
            <button type="button" className="button" onClick={() => go('/sync')}>{t('Sign in')}</button>
          </div>
        </section>
      )}

      {due > 0 && (
        <section className="card reminder">
          <div>
            <h2>{t('Back up your journal')}</h2>
            <p className="muted">{t(lastExportAt() ? "You've written {n} entries since your last export. They're only on this device." : "You've written {n} entries and never exported them. They're only on this device.", { n: due })}</p>
          </div>
          <div className="pair">
            <button type="button" className="button quiet" onClick={() => { remindLater(); setPostponed(true) }}>{t('Later')}</button>
            <button type="button" className="button" onClick={() => go('/sync')}>{t('Export')}</button>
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
                <span className="small muted">{e.date === now ? t('Today') : shortDay(e.date)}</span>
              </span>
              <Excerpt markdown={markdownOf(e)} />
              {(!isNote(e) || e.title) && <span className="small muted semibold">{e.passages.map((p) => passageLabel(p)).join(' · ') || t('Note')}</span>}
              {e.conflictOf && <span className="small semibold">{t('Second version, edited on another device')}</span>}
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
    ? <img className="thumb" src={thumb.data} alt={t('Has a photo')} />
    : <span className="thumb" role="img" aria-label={t('Has a photo')}><Icon name="photo" size={24} /></span>
}
