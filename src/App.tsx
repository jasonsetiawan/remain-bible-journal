import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useReducer, useSyncExternalStore } from 'react'
import { startSyncing } from './cloud'
import { cleanPhotos, db } from './db'
import { appLang, watchLang } from './lib/language'
import { EntryScreen } from './screens/Entry'
import { JournalScreen } from './screens/Journal'
import { PlansScreen } from './screens/Plans'
import { SearchScreen } from './screens/Search'
import { SettingsScreen } from './screens/Settings'
import { TrackerScreen } from './screens/Tracker'
import { t } from './text'
import { Icon, go } from './ui'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function App() {
  useSyncExternalStore(watchLang, appLang) // draws everything again in the new language
  const path = useSyncExternalStore(subscribe, () => location.hash.replace(/^#/, ''))
  const [, screen = '', arg = '', extra] = path.split('/')
  const entries = useLiveQuery(() => db.entries.filter((e) => !e.deletedAt).toArray(), [])
  const ticks = useLiveQuery(() => db.ticks.toArray(), [])
  const plans = useLiveQuery(() => db.plans.toArray(), [])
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

  if (!entries || !ticks || !plans) return null
  if (screen === 'entry') {
    return <EntryScreen key={path} id={arg === 'new' ? undefined : decodeURIComponent(arg)} entries={entries} plans={plans}
      day={extra} back={extra === 'search' || extra === 'tracker' ? `/${extra}` : '/'} />
  }
  if (screen === 'search') return <SearchScreen entries={entries} />
  if (screen === 'plans') return <PlansScreen places={plans} />
  if (screen === 'sync') return <SettingsScreen result={arg} />

  const tracker = screen === 'tracker'
  return (
    <>
      {tracker ? <TrackerScreen entries={entries} ticks={ticks} plans={plans} /> : <JournalScreen entries={entries} plans={plans} />}
      <div className="bottom">
        <nav aria-label={t('Main')}>
          <a href="#/" aria-label={t('Journal')} aria-current={tracker ? undefined : 'page'}><Icon name="journal" size={22} />{!tracker && t('Journal')}</a>
          <a href="#/tracker" aria-label={t('Tracker')} aria-current={tracker ? 'page' : undefined}><Icon name="tracker" size={22} />{tracker && t('Tracker')}</a>
        </nav>
        <button type="button" className="add" aria-label={t('New entry')} onClick={() => go('/entry/new')}><Icon name="plus" size={30} /></button>
      </div>
    </>
  )
}
