import { useState } from 'react'
import { account, markExported } from '../cloud'
import { cleanPhotos } from '../db'
import { shortDay, today } from '../lib/dates'
import { FileError, applyImport, exportJson, parseFile, previewImport, type FileProblem, type ImportSummary, type JournalData } from '../sync'
import { Icon, RoundButton, Sheet, leaveTo } from '../ui'
import { GoogleCard } from './Google'

const PROBLEMS: Record<FileProblem | 'failed', [title: string, text: string]> = {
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
export function SyncScreen({ result }: { result: string }) {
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
    setMessage(shared ? 'Exported.' : `Saved ${name}.json to your downloads. Send it to your other device.`)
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
    setMessage('Import finished. Your journal is up to date.')
  })

  return (
    <main className="stack wide">
      <header className="row">
        <RoundButton icon="back" label="Back to Journal" onClick={() => leaveTo('/')} />
        <h1 className="bar-title">Sync and backup</h1>
      </header>
      {message && <p className="notice" role="status">{message}</p>}
      {problem && <div className="alert" role="alert"><strong>{PROBLEMS[problem][0]}</strong><br />{PROBLEMS[problem][1]}</div>}

      <GoogleCard result={result} onExport={() => void doExport()} />
      <section className="card action">
        <div><h2>Export</h2><p className="muted">Save your entries, photos and tracker as one file, then send it to your other device.</p></div>
        <button type="button" className="button" onClick={() => void doExport()}><Icon name="up" /> Export journal</button>
      </section>
      <section className="card action">
        <div><h2>Import</h2><p className="muted">Open a file from your other device. It adds to this journal and never replaces it.</p></div>
        <label className="button quiet">
          <Icon name="down" /> Choose a file
          <input type="file" onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void choose(file)
          }} />
        </label>
      </section>
      <div className="notes">
        <p>Last export: {lastExport ? shortDay(lastExport) : 'not yet'}</p>
        <p>To match by file, export and import once each way.</p>
        <p>Anyone with the file can see your journal and photos.</p>
        <a className="about-link" href="./about.html">About and privacy</a>
      </div>

      {pending && <ImportCheck {...pending} onImport={() => void doImport()} onClose={() => setPending(undefined)} />}
    </main>
  )
}

function ImportCheck({ name, summary: s, onImport, onClose }: {
  name: string; summary: ImportSummary; onImport: () => void; onClose: () => void
}) {
  const rows = ([
    ['New entries', s.added],
    ['Updated entries', s.updated],
    ['Deleted entries', s.deleted],
    ['New photos', s.photos],
    ['Chapters changed by hand', s.ticks],
  ] as const).filter(([, n]) => n > 0)
  const nothing = !rows.length && !s.renumbered.length && !s.bothEdited

  return (
    <Sheet label="Check this import" onClose={onClose}>
      <div>
        <h2>{nothing ? 'Nothing new in this file' : 'Add this to your journal?'}</h2>
        <p className="small muted">{name}</p>
      </div>
      {rows.length > 0 && <dl>{rows.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>}
      <Clashes summary={s} />
      {nothing ? <button type="button" className="button" onClick={onClose}>Done</button> : (
        <div className="pair">
          <button type="button" className="button plain" onClick={onClose}>Cancel</button>
          <button type="button" className="button" onClick={onImport}>Import</button>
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
        <div className="tile"><strong>Both devices have a #{first.from}</strong><br />Both entries are kept. The one written later becomes #{first.to}.</div>
      )}
      {clashes > 0 && s.renumbered.length > 1 && (
        <div className="tile"><strong>Both devices used the same numbers</strong><br />All entries are kept. {clashes === 1 ? 'The one' : `The ${clashes}`} written later {clashes === 1 ? 'gets a new number' : 'get new numbers'}.</div>
      )}
      {s.bothEdited > 0 && (
        <div className="tile">
          <strong>{s.bothEdited === 1 ? '1 entry was' : `${s.bothEdited} entries were`} edited on both devices</strong><br />
          Both versions are kept. The older one becomes a new entry, and you can delete the one you don't want.
        </div>
      )}
    </>
  )
}
