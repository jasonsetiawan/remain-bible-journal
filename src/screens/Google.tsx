import { useEffect, useRef, useState } from 'react'
import { account as savedAccount, join, previewJoin, signOut, sync, unsaved, useSync, waiting, type JoinPreview } from '../cloud'
import { db } from '../db'
import { ago } from '../lib/dates'
import { endSession, signInUrl, type SyncProblem } from '../lib/drive'
import { t, type Text } from '../text'
import { Sheet, leaveTo } from '../ui'
import { Clashes } from './Settings'

const count = (n: number, one: Text, many: Text) => (n === 1 ? t(one) : t(many, { n }))

/** How signing in ended when it didn't work. The keys come from functions/api. */
const RESULTS: Record<string, [title: Text, text: Text]> = {
  cancelled: ["You're not signed in", 'Nothing was changed.'],
  'no-drive': ['Remain needs a place for your journal', 'Sign in again and tick the box for Google Drive. Remain only sees its own folder there, not your files.'],
  failed: ["Signing in didn't work", 'Your journal is unchanged. Check your internet and try again.'],
  unavailable: ["Google sign-in isn't available here", 'Your journal still works on this device. Use export and import instead.'],
}

const PROBLEMS: Record<Exclude<SyncProblem, 'offline'>, [title: Text, text: Text]> = {
  again: ['Sign in to keep syncing', 'Google needs you to sign in again. New entries are safe on this device until then.'],
  other: ["That's a different Google account", 'The journal on this device belongs to the account below. Sign in with that one to keep syncing.'],
  full: ['Your Google storage is full', 'New entries are safe on this device. They sync once there is space.'],
  newer: ['Remain needs an update', 'Another device has a newer version. Close Remain and open it again while online.'],
  failed: ["Couldn't sync", 'Everything is safe on this device. Remain will try again by itself.'],
}

export function GoogleButton({ label = t('Continue with Google'), email, onError }: { label?: string; email?: string; onError: (result: string) => void }) {
  const [busy, setBusy] = useState(false)
  async function start() {
    setBusy(true)
    try {
      const url = await signInUrl(email)
      if (!url) throw new Error('unavailable')
      localStorage.removeItem('endSession') // or the new sign-in would be ended by an earlier sign-out
      location.assign(url)
    } catch (err) {
      onError((err as Error).message === 'unavailable' ? 'unavailable' : 'failed')
      setBusy(false)
    }
  }
  // Coming back with the Back gesture can show this page as it was left.
  useEffect(() => {
    const shown = () => setBusy(false)
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [])
  return (
    <button type="button" className="button google" disabled={busy} onClick={() => void start()}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      {label}
    </button>
  )
}

type Open = { kind: 'join'; preview: JoinPreview } | { kind: 'out'; waiting: number; draft: boolean } | { kind: 'wait'; count: number }

export function GoogleCard({ result, onExport }: { result: string; onExport: () => void }) {
  const cloud = useSync()
  const [problem, setProblem] = useState<string>()
  const [checking, setChecking] = useState(false)
  const [open, setOpen] = useState<Open>()
  const [busy, setBusy] = useState(false)
  const handled = useRef(false)

  // Back from Google
  useEffect(() => {
    if (!result) { handled.current = false; return }
    if (handled.current) return
    handled.current = true
    leaveTo('/sync')
    if (result !== 'signed-in') {
      setProblem(result in RESULTS ? result : 'failed')
      return
    }
    void (async () => {
      setChecking(true)
      setProblem(undefined)
      try {
        if (await savedAccount()) return await sync()
        const preview = await previewJoin()
        if (preview.mine.entries || preview.mine.chapters) return setOpen({ kind: 'join', preview })
        await join(preview.account)
        await sync()
        if (await db.entries.count()) leaveTo('/')
      } catch {
        setProblem('failed')
      } finally {
        setChecking(false)
      }
    })()
  }, [result])

  const accept = async (preview: JoinPreview) => {
    setOpen(undefined)
    await join(preview.account)
    await sync()
  }
  const refuse = () => {
    setOpen(undefined)
    localStorage.setItem('endSession', '1') // finished later if this fails
    endSession().then(() => localStorage.removeItem('endSession')).catch(() => { /* see finishSignOut */ })
  }
  async function askSignOut() {
    setBusy(true)
    if (cloud.waiting) await sync()
    const count = await unsaved()
    setOpen(count ? { kind: 'wait', count } : { kind: 'out', waiting: await waiting(), draft: Object.keys(localStorage).some((k) => k.startsWith('draft:')) })
    setBusy(false)
  }
  async function confirmSignOut() {
    setBusy(true)
    if (await signOut()) {
      leaveTo('/')
      location.reload() // nothing of this journal stays in memory
      return
    }
    setBusy(false)
    await askSignOut() // something changed while the question was open
  }
  const close = () => setOpen(undefined)

  if (cloud.account === undefined) return null
  const stopped = cloud.problem === 'again' || cloud.problem === 'other'
  const [title, text]: [string, string] = cloud.problem === 'offline'
    ? [t('Waiting for internet'), cloud.waiting
      ? count(cloud.waiting, "1 change is saved on this device. It syncs when you're back online.", "{n} changes are saved on this device. They sync when you're back online.")
      : t('Everything on this device is already synced.')]
    : cloud.problem ? [t(PROBLEMS[cloud.problem][0]), t(PROBLEMS[cloud.problem][1])]
      : [cloud.busy || cloud.waiting || !cloud.at ? t('Syncing…') : t('Synced {ago}', { ago: ago(cloud.at) }), t('New entries, photos and tracker changes sync by themselves.')]

  return (
    <>
      {problem && <div className="alert" role="alert"><strong>{t(RESULTS[problem]![0])}</strong><br />{t(RESULTS[problem]![1])}</div>}
      {cloud.account ? (
        <section className="card action">
          <div role="status">
            <h2>{title}</h2>
            <p className="muted">{text}</p>
            <p className="muted">{cloud.account.email}</p>
          </div>
          {stopped ? <GoogleButton label={t('Sign in again')} email={cloud.account.email} onError={setProblem} /> : (
            <div className="pair">
              <button type="button" className="button quiet" disabled={busy} onClick={() => void askSignOut()}>{t('Sign out')}</button>
              <button type="button" className="button" disabled={cloud.busy} onClick={() => void sync()}>{cloud.problem ? t('Try again') : t('Sync now')}</button>
            </div>
          )}
        </section>
      ) : (
        <section className="card action">
          <div>
            <h2>{t('Sync with Google')}</h2>
            <p className="muted" role="status">{checking ? t('Checking your Google account…') : t("Using more than one device? Sign in to keep your journal the same on all of them. It's saved in your own Google Drive, and no one else using Remain can see it.")}</p>
          </div>
          {!checking && <GoogleButton onError={setProblem} />}
        </section>
      )}

      {open?.kind === 'join' && <JoinCheck preview={open.preview} onCancel={refuse} onJoin={() => void accept(open.preview)} />}
      {open?.kind === 'out' && (
        <Sheet label={t('Sign out')} onClose={close}>
          <div><h2>{t('Sign out on this device?')}</h2><p className="muted">{cloud.account?.email}</p></div>
          <p>{t('Your journal will be removed from this device. It stays in your Google Drive and comes back when you sign in again.')}</p>
          {open.waiting > 0 && <p className="tile">{count(open.waiting, "1 change isn't in Google yet, only in the file you exported.", "{n} changes aren't in Google yet, only in the file you exported.")}</p>}
          {open.draft && <p className="tile">{t("You have an entry you haven't saved yet. It will be lost.")}</p>}
          <div className="pair">
            <button type="button" className="button plain" onClick={close}>{t('Cancel')}</button>
            <button type="button" className="button" disabled={busy} onClick={() => void confirmSignOut()}>{t('Sign out')}</button>
          </div>
        </Sheet>
      )}
      {open?.kind === 'wait' && (
        <Sheet label={t('Not synced yet')} onClose={close}>
          <div><h2>{count(open.count, "1 change isn't synced yet", "{n} changes aren't synced yet")}</h2><p className="muted">{cloud.account?.email}</p></div>
          <p>{t(open.count === 1 ? 'Signing out now would lose it. Connect to the internet and sync, or export a file first.' : 'Signing out now would lose them. Connect to the internet and sync, or export a file first.')}</p>
          <div className="pair">
            <button type="button" className="button plain" onClick={close}>{t('Cancel')}</button>
            <button type="button" className="button" onClick={() => { close(); onExport() }}>{t('Export journal')}</button>
          </div>
        </Sheet>
      )}
    </>
  )
}

function JoinCheck({ preview: { account, mine, theirs }, onCancel, onJoin }: { preview: JoinPreview; onCancel: () => void; onJoin: () => void }) {
  const entries = (n: number) => count(n, '1 entry', '{n} entries')
  const rows = theirs
    ? [[t('On this device'), entries(mine.entries)], [t('In your Google account'), entries(theirs.entries)], [t('Together'), entries(theirs.together)]]
    : [[t('Entries'), mine.entries], [t('Chapters read'), mine.chapters]]
  return (
    <Sheet label={t('Check before syncing')} onClose={onCancel}>
      <div>
        <h2>{theirs ? t('Put both journals together?') : t('Save this journal to your account?')}</h2>
        <p className="muted">{account.email}</p>
      </div>
      <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {theirs && <Clashes summary={theirs.summary} />}
      <p className="muted">{theirs ? t('Only continue if the journal on this device is yours.') : t('Only continue if this journal is yours. It stays on this device too.')}</p>
      <div className="pair">
        <button type="button" className="button plain" onClick={onCancel}>{t('Cancel')}</button>
        <button type="button" className="button" onClick={onJoin}>{theirs ? t('Put together') : t('Save and sync')}</button>
      </div>
    </Sheet>
  )
}
