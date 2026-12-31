import { useState } from 'react'
import { account, markExported } from '../cloud'
import { cleanPhotos } from '../db'
import { shortDay, today } from '../lib/dates'
import { LANGUAGES, appLang, backgroundChoice, setAppLang, setBackgroundLang, type Lang } from '../lib/language'
import { FileError, applyImport, exportJson, parseFile, previewImport, type FileProblem, type ImportSummary, type JournalData } from '../sync'
import { t, type Text } from '../text'
import { Icon, RoundButton, Sheet, leaveTo } from '../ui'
import { GoogleCard } from './Google'

const PROBLEMS: Record<FileProblem | 'failed', [title: Text, text: Text]> = {
  'not-journal': ["That file isn't a journal export", 'Nothing was changed. Look for a file that starts with "bible-journal".'],
  newer: ['That file is from a newer version', 'Nothing was changed. Update the app on this device, then try again.'],
  damaged: ['That file is damaged', 'Nothing was changed. Export it again on your other device.'],
  failed: ["That didn't work", 'Your journal is unchanged. Try again.'],
}

/** Opens the share menu on a phone. Returns false when the file should be downloaded instead. */
async function share(json: string, name: string): Promise<boolean> {
  if (!navigator.canShare || !matchMedia('(pointer: coarse)').matches) return false
  // Some Android browsers refuse to share .json, so offer the same content as .txt.
  const file = [new File([json], `${name}.json`, { type: 'application/json' }), new File([json], `${name}.txt`, { type: 'text/plain' })]
    .find((f) => navigator.canShare({ files: [f] }))
  if (!file) return false
  try {
    await navigator.share({ files: [file] })
    return true
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    return false
  }
}

function download(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** `result` is how signing in with Google ended, when the browser comes back from there. */
export function SettingsScreen({ result }: { result: string }) {
  const [message, setMessage] = useState('')
  const [problem, setProblem] = useState<keyof typeof PROBLEMS>()
  const [pending, setPending] = useState<{ name: string; data: JournalData; summary: ImportSummary }>()
  const [lastExport, setLastExport] = useState(() => localStorage.getItem('lastExport'))

  async function run(task: () => Promise<void>) {
    setMessage('')
    setProblem(undefined)
    try {
      await task()
    } catch (err) {
      if ((err as Error).name === 'AbortError') return // the share menu was closed
      setPending(undefined)
      setProblem(err instanceof FileError ? err.problem : 'failed')
    }
  }

  const doExport = () => run(async () => {
    const name = `bible-journal-${today()}`
    const at = Date.now() // before reading, so nothing written meanwhile counts as exported
    const json = await exportJson()
    const shared = await share(json, name)
    if (!shared) download(json, name)
    if (await account()) await markExported(json)
    localStorage.setItem('lastExport', today())
    localStorage.setItem('lastExportAt', String(at))
    localStorage.removeItem('remindAt')
    setLastExport(today())
    setMessage(shared ? t('Exported.') : t('Saved {name} to your downloads. Send it to your other device.', { name: `${name}.json` }))
  })
  const choose = (file: File) => run(async () => {
    const data = parseFile(await file.text())
    setPending({ name: file.name, data, summary: await previewImport(data) })
  })
  const doImport = () => run(async () => {
    if (!pending) return
    await applyImport(pending.data)
    cleanPhotos().catch(() => { /* tried again when the app next opens */ })
    setPending(undefined)
    setMessage(t('Import finished. Your journal is up to date.'))
  })

  return (
    <main className="stack wide">
      <header className="row">
        <RoundButton icon="back" label={t('Back to Journal')} onClick={() => leaveTo('/')} />
        <h1 className="bar-title">{t('Settings')}</h1>
      </header>
      {message && <p className="notice" role="status">{message}</p>}
      {problem && <div className="alert" role="alert"><strong>{t(PROBLEMS[problem][0])}</strong><br />{t(PROBLEMS[problem][1])}</div>}

      <Languages />
      <GoogleCard result={result} onExport={() => void doExport()} />
      <section className="card action">
        <div><h2>{t('Export')}</h2><p className="muted">{t('Want a copy to keep or move? Save your entries, photos and tracker as one file.')}</p></div>
        <button type="button" className="button" onClick={() => void doExport()}><Icon name="up" /> {t('Export journal')}</button>
      </section>
      <section className="card action">
        <div><h2>{t('Import')}</h2><p className="muted">{t('Have a file from another device? Open it here. It adds to this journal and never replaces it.')}</p></div>
        <label className="button quiet">
          <Icon name="down" /> {t('Choose a file')}
          <input type="file" onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void choose(file)
          }} />
        </label>
      </section>
      <div className="notes">
        <p>{t('Last export: {day}', { day: lastExport ? shortDay(lastExport) : t('not yet') })}</p>
        <p>{t('To match by file, export and import once each way.')}</p>
        <p>{t('Anyone with the file can see your journal and photos.')}</p>
        <AboutLink className="about-link" />
        <p>{t('Version {version}', { version: import.meta.env.VITE_VERSION as string })}</p>
      </div>

      {pending && <ImportCheck {...pending} onImport={() => void doImport()} onClose={() => setPending(undefined)} />}
    </main>
  )
}

export const AboutLink = ({ className }: { className: string }) =>
  <a className={className} href={appLang() === 'id' ? './tentang.html' : './about.html'}>{t('About and privacy')}</a>

function Languages() {
  const [open, setOpen] = useState<'app' | 'background'>()
  const background = backgroundChoice()
  const options = (Object.entries(LANGUAGES) as [Lang, string][]).map(([lang, name]) => ({ lang, name }))
  const list: { lang?: Lang; name: string }[] = open === 'background' ? [{ name: t('Same as app') }, ...options] : options
  const chosen = open === 'background' ? background : appLang()
  const title = open === 'background' ? t('Background language') : t('App language')
  return (
    <section className="card settings">
      <button type="button" onClick={() => setOpen('app')}>
        <strong>{t('App language')}</strong><span className="muted">{LANGUAGES[appLang()]} <Icon name="forward" size={18} /></span>
      </button>
      <button type="button" onClick={() => setOpen('background')}>
        <strong>{t('Background language')}</strong><span className="muted">{background ? LANGUAGES[background] : t('Same as app')} <Icon name="forward" size={18} /></span>
      </button>
      {open && (
        <Sheet label={title} onClose={() => setOpen(undefined)}>
          <div>
            <h2>{title}</h2>
            <p className="muted">{open === 'app' ? t('Your own writing is never translated.') : t("For Gemini's backgrounds and answers.")}</p>
          </div>
          <div className="options">
            {list.map(({ lang, name }) => (
              <button key={name} type="button" lang={lang} aria-pressed={lang === chosen} onClick={() => {
                if (open === 'background') setBackgroundLang(lang)
                else setAppLang(lang!)
                setOpen(undefined)
              }}>{name}</button>
            ))}
          </div>
        </Sheet>
      )}
    </section>
  )
}

function ImportCheck({ name, summary: s, onImport, onClose }: {
  name: string; summary: ImportSummary; onImport: () => void; onClose: () => void
}) {
  const rows = ([
    [t('New entries'), s.added],
    [t('Updated entries'), s.updated],
    [t('Deleted entries'), s.deleted],
    [t('New photos'), s.photos],
    [t('Chapters changed by hand'), s.ticks],
    [t('Reading plans'), s.plans],
  ] as const).filter(([, n]) => n > 0)
  const nothing = !rows.length && !s.renumbered.length && !s.bothEdited

  return (
    <Sheet label={t('Check this import')} onClose={onClose}>
      <div>
        <h2>{nothing ? t('Nothing new in this file') : t('Add this to your journal?')}</h2>
        <p className="small muted">{name}</p>
      </div>
      {rows.length > 0 && <dl>{rows.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>}
      <Clashes summary={s} />
      {nothing ? <button type="button" className="button" onClick={onClose}>{t('Done')}</button> : (
        <div className="pair">
          <button type="button" className="button plain" onClick={onClose}>{t('Cancel')}</button>
          <button type="button" className="button" onClick={onImport}>{t('Import')}</button>
        </div>
      )}
    </Sheet>
  )
}

/** Explains what happens where two journals don't agree. */
export function Clashes({ summary: s }: { summary: ImportSummary }) {
  // Second versions get a new number too, but are explained separately.
  const clashes = s.renumbered.length - s.bothEdited
  const first = s.renumbered[0]
  return (
    <>
      {clashes === 1 && s.renumbered.length === 1 && first && (
        <div className="tile"><strong>{t('Both devices have a #{n}', { n: first.from })}</strong><br />{t('Both entries are kept. The one written later becomes #{n}.', { n: first.to })}</div>
      )}
      {clashes > 0 && s.renumbered.length > 1 && (
        <div className="tile"><strong>{t('Both devices used the same numbers')}</strong><br />{clashes === 1 ? t('All entries are kept. The one written later gets a new number.') : t('All entries are kept. The {n} written later get new numbers.', { n: clashes })}</div>
      )}
      {s.bothEdited > 0 && (
        <div className="tile">
          <strong>{s.bothEdited === 1 ? t('1 entry was edited on both devices') : t('{n} entries were edited on both devices', { n: s.bothEdited })}</strong><br />
          {t("Both versions are kept. The older one becomes a new entry, and you can delete the one you don't want.")}
        </div>
      )}
    </>
  )
}
