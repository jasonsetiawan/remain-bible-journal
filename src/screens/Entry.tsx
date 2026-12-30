import { useRef, useState } from 'react'
import { useSync } from '../cloud'
import { cleanPhotos, deleteEntry, isNote, markdownOf, nextNumber, saveEntry, suggestedPassage, yearOf, type Draft, type Entry } from '../db'
import { shortDay, today } from '../lib/dates'
import { isValidPassage, passageLabel } from '../lib/passages'
import { photoIds, plainText, plainToMarkdown } from '../lib/richText'
import { Icon, RoundButton, Sheet, leaveTo } from '../ui'
import { BackgroundSheet } from './Background'
import { DatePicker, PassagePicker } from './Pickers'
import { Writing } from './Writing'

// Unsaved writing is kept on the device, so a closed app or a back gesture never loses it.
type Saved = Draft & { base?: Entry['vv'] }
function loadDraft(key: string): Saved | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null') as (Saved & { format?: 'md' }) | null
    if (d && typeof d.text === 'string' && typeof d.title === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.date) &&
      Array.isArray(d.passages) && d.passages.every(isValidPassage)) {
      const { format, ...draft } = d
      return format === 'md' ? draft : { ...draft, text: plainToMarkdown(d.text) }
    }
  } catch { /* an unreadable draft is ignored */ }
  return undefined
}

type Open = { kind: 'date' } | { kind: 'passage'; index: number } | { kind: 'background' } | { kind: 'discard' } | { kind: 'delete' }

export function EntryScreen({ id, entries, day, back }: { id?: string; entries: Entry[]; day?: string; back: string }) {
  const current = id ? entries.find((e) => e.id === id) : undefined
  // Syncing can delete or change this entry while it's open here. The writing on screen stays.
  const [opened] = useState(current)
  const entry = current ?? opened
  const { account } = useSync()
  // A new entry opened from an empty day in the calendar starts on that day, with its own draft.
  const start = day && /^\d{4}-\d\d-\d\d$/.test(day) && day < today() ? day : undefined
  const key = `draft:${id ?? (start ? `new:${start}` : 'new')}`
  const [original] = useState<Draft>(() => entry
    ? { title: entry.title, date: entry.date, passages: entry.passages, text: markdownOf(entry) }
    : { title: '', date: start ?? today(), passages: [suggestedPassage(entries)], text: '' })
  const [{ base = opened?.vv, ...restored }] = useState<Saved>(() => loadDraft(key) ?? original)
  const [draft, setDraft] = useState<Draft>(restored)
  // The editor can report a change before the screen redraws, so changes build on this.
  const latest = useRef(draft)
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
    const next = { ...latest.current, ...part }
    latest.current = next
    setDraft(next)
    try {
      localStorage.setItem(key, JSON.stringify({ ...next, format: 'md', base }))
    } catch { /* storage is full; Save still works */ }
  }
  const finish = () => {
    localStorage.removeItem(key)
    cleanPhotos().catch(() => { /* tried again when the app next opens */ })
    leaveTo(back)
  }
  // The editor may add an empty last line, which isn't a change.
  const compare = (d: Draft) => JSON.stringify({ ...d, text: d.text.trim() })
  const changed = compare(draft) !== compare(original)
  const blank = !plainText(draft.text) && !photoIds(draft.text).length
  // A new entry is only worth asking about once something has been typed.
  const dirty = id ? changed : !blank || !!draft.title.trim()
  const year = yearOf(draft.date)
  const note = isNote(draft)
  const n = entry?.n && yearOf(entry.date) === year ? entry.n : nextNumber(entries.filter((e) => e.id !== id), year)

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
  /** Without any scripture the entry is a note. */
  const remove = (index: number) => change({ passages: draft.passages.filter((_, i) => i !== index) })

  return (
    <main className="editor">
      <header className="row">
        <RoundButton icon="close" label="Close" onClick={() => (dirty ? setOpen({ kind: 'discard' }) : finish())} />
        <div className="row">
          {entry && <RoundButton icon="trash" label="Delete entry" onClick={() => setOpen({ kind: 'delete' })} />}
          <button type="button" className="save" disabled={busy || blank}
            onClick={() => {
              // Browsers are more willing to protect the journal's storage once the app is in use.
              void navigator.storage?.persist?.()
              void run(() => saveEntry(draft, id, undefined, undefined, base))
            }}>Save</button>
        </div>
      </header>

      <div className="title">
        <h1>{note ? 'Note:' : `#${n}`}</h1>
        <input aria-label="Title" placeholder="Add a title" maxLength={60} autoComplete="off" value={draft.title}
          onChange={(e) => change({ title: e.target.value })} />
      </div>

      <div className="chips">
        <button type="button" className="chip" onClick={() => setOpen({ kind: 'date' })}>
          <Icon name="calendar" /> {draft.date === today() ? `Today, ${shortDay(draft.date).split(', ')[1]}` : shortDay(draft.date)}
        </button>
        {draft.passages.map((p, index) => (
          <span key={index} className="chip removable">
            <button type="button" onClick={() => setOpen({ kind: 'passage', index })}><Icon name="book" /> {passageLabel(p)}</button>
            <button type="button" aria-label={`Remove ${passageLabel(p)}`} onClick={() => remove(index)}><Icon name="close" size={16} /></button>
          </span>
        ))}
        {note ? (
          <button type="button" className="chip outlined" onClick={() => setOpen({ kind: 'passage', index: 0 })}><Icon name="book" /> Add scripture</button>
        ) : (
          <>
            <button type="button" className="chip icon-only" aria-label="Add another passage"
              onClick={() => setOpen({ kind: 'passage', index: draft.passages.length })}><Icon name="plus" /></button>
            <button type="button" className="chip outlined" onClick={() => setOpen({ kind: 'background' })}><Icon name="info" /> Background</button>
          </>
        )}
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      <Writing initial={draft.text} onChange={(text) => change({ text })} />

      {open?.kind === 'date' && (
        <DatePicker value={draft.date} written={new Set(entries.map((e) => e.date))} onClose={close}
          onPick={(date) => { change({ date }); close() }} />
      )}
      {open?.kind === 'passage' && (
        <PassagePicker value={draft.passages[open.index]} near={(draft.passages.at(-1) ?? suggestedPassage(entries)).b} onClose={close}
          onPick={(p) => {
            const passages = [...draft.passages]
            passages[open.index] = p
            change({ passages })
            close()
          }}
          onRemove={open.index < draft.passages.length ? () => { remove(open.index); close() } : undefined} />
      )}
      {open?.kind === 'background' && <BackgroundSheet passages={draft.passages} email={account?.email} onClose={close} />}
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
          <h2>Delete {entry!.n ? `#${entry!.n}` : 'this note'}?</h2>
          <p className="muted">This can't be undone. {entry!.n > 0 && 'Other entries keep their numbers. '}It's also deleted on your other {account ? 'devices when they sync' : 'device after the next import'}.</p>
          <div className="pair">
            <button type="button" className="button plain" disabled={busy} onClick={() => void run(() => deleteEntry(id!))}>Delete</button>
            <button type="button" className="button" onClick={close}>Keep it</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}
