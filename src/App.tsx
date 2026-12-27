import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useReducer, useSyncExternalStore } from 'react'
import { startSyncing } from './cloud'
import { cleanPhotos, db } from './db'
import { EntryScreen } from './screens/Entry'
import { JournalScreen } from './screens/Journal'
import { SearchScreen } from './screens/Search'
import { SyncScreen } from './screens/Sync'
import { TrackerScreen } from './screens/Tracker'
import { Icon, go } from './ui'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function App() {
  const path = useSyncExternalStore(subscribe, () => location.hash.replace(/^#/, ''))
  const [, screen = '', arg = '', extra] = path.split('/')
  const entries = useLiveQuery(() => db.entries.filter((e) => !e.deletedAt).toArray(), [])
  const ticks = useLiveQuery(() => db.ticks.toArray(), [])
  // Coming back to the app the next morning should show the new day.
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])
  useEffect(startSyncing, [])
  useEffect(() => {
    cleanPhotos().catch(() => { /* tried again next time */ })
  }, [])
  useEffect(() => {
    // The braces matter: newer browsers return a promise here, which React would treat as a cleanup function.
    void window.scrollTo(0, 0)
  }, [path])

  if (!entries || !ticks) return null
  if (screen === 'entry') {
    return <EntryScreen key={path} id={arg === 'new' ? undefined : decodeURIComponent(arg)} entries={entries}
      day={extra} back={extra === 'search' ? '/search' : '/'} />
  }
  if (screen === 'search') return <SearchScreen entries={entries} />
  if (screen === 'sync') return <SyncScreen result={arg} />

  const tracker = screen === 'tracker'
  return (
    <>
      {tracker ? <TrackerScreen entries={entries} ticks={ticks} /> : <JournalScreen entries={entries} />}
      <div className="bottom">
        <nav aria-label="Main">
          <a href="#/" aria-label="Journal" aria-current={tracker ? undefined : 'page'}><Icon name="journal" size={22} />{!tracker && 'Journal'}</a>
          <a href="#/tracker" aria-label="Tracker" aria-current={tracker ? 'page' : undefined}><Icon name="tracker" size={22} />{tracker && 'Tracker'}</a>
        </nav>
        <button type="button" className="add" aria-label="New entry" onClick={() => go('/entry/new')}><Icon name="plus" size={30} /></button>
      </div>
    </>
  )
}
