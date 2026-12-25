import { useState } from 'react'
import { deleteEntry, nextNumber, saveEntry, suggestedPassage, yearOf, type Draft, type Entry } from '../db'
import { shortDay, today } from '../lib/dates'
import { isValidPassage, passageLabel } from '../lib/passages'
import { Icon, RoundButton, Sheet, leaveTo } from '../ui'
import { DatePicker, PassagePicker } from './Pickers'

// Unsaved writing is kept on the device, so a closed app or a back gesture never loses it.
function loadDraft(key: string): Draft | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null
    if (d && typeof d.text === 'string' && typeof d.title === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.date) &&
      d.passages.length > 0 && d.passages.every(isValidPassage)) return d
  } catch { /* an unreadable draft is ignored */ }
  return undefined
}

type Open = { kind: 'date' } | { kind: 'passage'; index: number } | { kind: 'discard' } | { kind: 'delete' }

export function EntryScreen({ id, entries }: { id?: string; entries: Entry[] }) {
  const entry = id ? entries.find((e) => e.id === id) : undefined
  const key = `draft:${id ?? 'new'}`
  const [original] = useState<Draft>(() => entry
    ? { title: entry.title, date: entry.date, passages: entry.passages, text: entry.text }
    : { title: '', date: today(), passages: [suggestedPassage(entries)], text: '' })
  const [draft, setDraft] = useState<Draft>(() => loadDraft(key) ?? original)
  const [open, setOpen] = useState<Open>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (id && !entry) {
    return (
      <main className="stack">
        <p>This entry no longer exists.</p>
        <button type="button" className="button" onClick={() => leaveTo('/')}>Back to Journal</button>
      </main>
    )
  }

  const change = (part: Partial<Draft>) => {
    const next = { ...draft, ...part }
    setDraft(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch { /* storage is full; Save still works */ }
  }
  const finish = () => {
    localStorage.removeItem(key)
    leaveTo('/')
  }
  const changed = JSON.stringify(draft) !== JSON.stringify(original)
  // A new entry is only worth asking about once something has been typed.
  const dirty = id ? changed : !!(draft.text.trim() || draft.title.trim())
  const year = yearOf(draft.date)
  const n = entry && yearOf(entry.date) === year ? entry.n : nextNumber(entries.filter((e) => e.id !== id), year)

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    try {
      await task()
      finish()
    } catch {
      setError('This could not be saved. Your writing is still here, so try again.')
      setOpen(undefined)
      setBusy(false)
    }
  }

  const close = () => setOpen(undefined)

  return (
    <main className="editor">
      <header className="row">
        <RoundButton icon="close" label="Close" onClick={() => (dirty ? setOpen({ kind: 'discard' }) : finish())} />
        <div className="row">
          {entry && <RoundButton icon="trash" label="Delete entry" onClick={() => setOpen({ kind: 'delete' })} />}
          <button type="button" className="save" disabled={busy || !draft.text.trim()}
            onClick={() => void run(() => saveEntry(draft, id))}>Save</button>
        </div>
      </header>

      <div className="title">
        <h1>#{n}</h1>
        <input aria-label="Title" placeholder="Add a title" maxLength={60} autoComplete="off" value={draft.title}
          onChange={(e) => change({ title: e.target.value })} />
      </div>

      <div className="chips">
        <button type="button" className="chip" onClick={() => setOpen({ kind: 'date' })}>
          <Icon name="calendar" /> {draft.date === today() ? `Today, ${shortDay(draft.date).split(', ')[1]}` : shortDay(draft.date)}
        </button>
        {draft.passages.map((p, index) => (
          <button key={index} type="button" className="chip" onClick={() => setOpen({ kind: 'passage', index })}>
            <Icon name="book" /> {passageLabel(p)}
          </button>
        ))}
        <button type="button" className="chip icon-only" aria-label="Add another passage"
          onClick={() => setOpen({ kind: 'passage', index: draft.passages.length })}><Icon name="plus" /></button>
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      <textarea aria-label="Entry" placeholder="What's on your mind?" value={draft.text}
        onChange={(e) => change({ text: e.target.value })} />

      {open?.kind === 'date' && (
        <DatePicker value={draft.date} written={new Set(entries.map((e) => e.date))} onClose={close}
          onPick={(date) => { change({ date }); close() }} />
      )}
      {open?.kind === 'passage' && (
        <PassagePicker value={draft.passages[open.index]} near={draft.passages.at(-1)!.b} onClose={close}
          onPick={(p) => {
            const passages = [...draft.passages]
            passages[open.index] = p
            change({ passages })
            close()
          }}
          onRemove={draft.passages.length > 1 && open.index < draft.passages.length
            ? () => { change({ passages: draft.passages.filter((_, i) => i !== open.index) }); close() }
            : undefined} />
      )}
      {open?.kind === 'discard' && (
        <Sheet label="Discard changes" onClose={close}>
          <h2>{id ? 'Discard your changes?' : 'Discard this entry?'}</h2>
          <div className="pair">
            <button type="button" className="button plain" onClick={finish}>Discard</button>
            <button type="button" className="button" onClick={close}>Keep writing</button>
          </div>
        </Sheet>
      )}
      {open?.kind === 'delete' && (
        <Sheet label="Delete entry" onClose={close}>
          <h2>Delete #{entry!.n}?</h2>
          <p className="muted">This can't be undone. Other entries keep their numbers. It's also deleted on your other device after the next import.</p>
          <div className="pair">
            <button type="button" className="button plain" disabled={busy} onClick={() => void run(() => deleteEntry(id!))}>Delete</button>
            <button type="button" className="button" onClick={close}>Keep it</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}
