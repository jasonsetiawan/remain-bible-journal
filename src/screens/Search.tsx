import { useEffect, useMemo, useRef, useState } from 'react'
import { headOf, isNote, type Entry } from '../db'
import { shortDay, today } from '../lib/dates'
import { passageLabel } from '../lib/passages'
import { booksWritten, prepare, search } from '../lib/search'
import { t } from '../text'
import { Icon, RoundButton, go, leaveTo } from '../ui'

// Remembered until the app closes, so leaving an entry returns to the results.
const KEY = 'search'

export function openSearch() {
  sessionStorage.removeItem(KEY)
  go('/search')
}

export function SearchScreen({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState(() => sessionStorage.getItem(KEY) ?? '')
  const input = useRef<HTMLInputElement>(null)
  const all = useMemo(() => prepare(entries), [entries])
  const results = useMemo(() => search(all, query), [all, query])
  const idle = !query.trim()

  useEffect(() => {
    if (!input.current?.value) input.current?.focus()
  }, [])
  const change = (text: string) => {
    setQuery(text)
    sessionStorage.setItem(KEY, text)
  }

  return (
    <main className="search">
      <form role="search" className="row" onSubmit={(e) => { e.preventDefault(); input.current?.blur() }}>
        <RoundButton icon="back" label={t('Back to Journal')} onClick={() => leaveTo('/')} />
        <div className="search-box">
          <input ref={input} aria-label={t('Search your journal')} placeholder={t('Words or scripture')} autoComplete="off" enterKeyHint="search"
            value={query} onChange={(e) => change(e.target.value)} />
          {query && (
            <button type="button" aria-label={t('Clear')} onClick={() => { change(''); input.current?.focus() }}><Icon name="close" size={18} /></button>
          )}
        </div>
      </form>

      {idle && (
        <section className="stack">
          {entries.length > 0 && <h2 className="month">{t("Books you've written about")}</h2>}
          <div className="chips">
            {booksWritten(entries).map((b) => (
              <button key={b.id} type="button" className="chip" onClick={() => change(b.name)}>{b.name} <span className="muted">{b.count}</span></button>
            ))}
          </div>
          <p className="muted hint">{t('Or type a word, a title, or a scripture like John 15.')}</p>
        </section>
      )}

      {!idle && results.length === 0 && (
        <div className="empty" role="status">
          <h2>{t('Nothing for "{query}"', { query: query.trim() })}</h2>
          <p className="muted">{t('Try a shorter word, or a scripture like John 15.')}</p>
        </div>
      )}

      {!idle && results.length > 0 && (
        <section className="stack">
          <h2 className="month" role="status">{results.length === 1 ? t('1 entry') : t('{n} entries', { n: results.length })}</h2>
          {results.map(({ entry: e, excerpt, passages }) => (
            <a key={e.id} className="card entry" href={`#/entry/${encodeURIComponent(e.id)}/search`}>
              <span className="entry-top">
                <strong>{headOf(e)}</strong>
                <span className="small muted">{e.date === today() ? t('Today') : shortDay(e.date)}</span>
              </span>
              <span className="excerpt muted">{excerpt.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</span>
              <span className="small muted semibold">
                {e.passages.map((p, i) => <span key={i}>{i > 0 && ' · '}{passages[i] ? <mark>{passageLabel(p)}</mark> : passageLabel(p)}</span>)}
                {isNote(e) && e.title && t('Note')}
              </span>
            </a>
          ))}
        </section>
      )}
    </main>
  )
}
