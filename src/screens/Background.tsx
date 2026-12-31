import { useEffect, useRef, useState, type FormEvent } from 'react'
import { HEADINGS, QUESTIONS, ask, getBackground, type Background, type Problem, type Shown } from '../background'
import { passageLabel, type Passage } from '../lib/passages'
import { t, type Text } from '../text'
import { Sheet } from '../ui'
import { GoogleButton } from './Google'

const PROBLEMS: Record<Exclude<Problem, 'signed-out'>, [title: Text, text: Text]> = {
  limit: ['No new backgrounds left today', 'Try again tomorrow. Backgrounds already saved still open.'],
  'not-ready': ["Background isn't ready yet", "It hasn't been switched on for Remain. Everything else works as usual."],
  failed: ["Couldn't get this background", 'Check your connection and try again. Backgrounds already saved still open.'],
}

export function BackgroundSheet({ passages, email, onClose }: { passages: Passage[]; email?: string; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [found, setFound] = useState<{ index: number; round: number; background: Background }>()
  const [signInFailed, setSignInFailed] = useState(false)
  const passage = passages[index]!
  const name = passageLabel(passage)

  useEffect(() => {
    let left = false
    void getBackground(passage).then((background) => { if (!left) setFound({ index, round, background }) })
    return () => { left = true }
  }, [passage, index, round])

  const background = found?.index === index && found.round === round ? found.background : undefined
  const problem = background && 'problem' in background ? background.problem : undefined

  const tabs = passages.length > 1 && (
    <div className="tabs">
      {passages.map((p, i) => <button key={i} type="button" className="pill" aria-pressed={i === index} onClick={() => setIndex(i)}>{passageLabel(p)}</button>)}
    </div>
  )

  return (
    <Sheet label={t('Background')} onClose={onClose}>
      {problem === 'signed-out' ? (
        <>
          <div><h2>{t('Sign in to use Background')}</h2><p className="muted">{t('It is free. Signing in also keeps your journal synced through your own Google Drive.')}</p></div>
          {signInFailed && <p className="alert" role="alert">{t("Signing in didn't work. Check your internet and try again.")}</p>}
          <div className="pair">
            <button type="button" className="button plain" onClick={onClose}>{t('Not now')}</button>
            <GoogleButton label={t('Sign in')} email={email} onError={() => setSignInFailed(true)} />
          </div>
        </>
      ) : problem ? (
        <>
          {tabs}
          <div role="alert">
            <h2>{t(PROBLEMS[problem][0])}</h2>
            <p className="muted">{t(PROBLEMS[problem][1])}</p>
          </div>
          {problem !== 'failed' ? <button type="button" className="button" onClick={onClose}>{t('Close')}</button> : (
            <div className="pair">
              <button type="button" className="button plain" onClick={onClose}>{t('Close')}</button>
              <button type="button" className="button" onClick={() => setRound(round + 1)}>{t('Try again')}</button>
            </div>
          )}
        </>
      ) : (
        <>
          <h2>{t('Background on {name}', { name })}</h2>
          {tabs}
          {background && 'parts' in background ? (
            <>
              <div key={name} className="scroll background" tabIndex={0} role="region" aria-label={t('Background on {name}', { name })}>
                {background.parts.map((text, i) => <section key={i} lang={background.lang}><h3>{HEADINGS[background.lang][i]}</h3><p>{text}</p></section>)}
                <Questions passage={passage} background={background} onChange={(next) => setFound({ index, round, background: next })} />
                <p className="small muted">{t('Written by Gemini, which can be wrong. Google gets the scripture name and your questions, never your entry.')}</p>
              </div>
              <button type="button" className="button" onClick={onClose}>{t('Done')}</button>
            </>
          ) : (
            <>
              <div role="status" className="asking"><p className="muted">{t('Asking Gemini…')}</p><i /><i /><i /><i /></div>
              <button type="button" className="button plain" onClick={onClose}>{t('Cancel')}</button>
            </>
          )}
        </>
      )}
    </Sheet>
  )
}

/** The person's own questions, after the background. */
function Questions({ passage, background, onChange }: { passage: Passage; background: Shown; onChange: (next: Background) => void }) {
  const [text, setText] = useState('')
  const [waiting, setWaiting] = useState('')
  const [error, setError] = useState('')
  const last = useRef<HTMLElement>(null)
  const shown = useRef(true)
  const name = passageLabel(passage)
  const asked = background.asked ?? []
  const left = background.left ?? QUESTIONS
  const rows = [...asked, ...(waiting ? [{ question: waiting, answer: '' }] : [])]

  useEffect(() => {
    shown.current = true
    return () => { shown.current = false }
  }, [])
  // Follows a question that was just asked, not ones from before.
  const count = useRef(rows.length)
  useEffect(() => {
    if (rows.length > count.current) last.current?.scrollIntoView({ block: 'nearest' })
    count.current = rows.length
  }, [rows.length])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const question = text.trim()
    if (!question || waiting) return
    setError('')
    setText('')
    setWaiting(question)
    const next = await ask(passage, question).catch((): Background => ({ problem: 'failed' }))
    if (!shown.current) return // moved to another scripture; a good answer is already saved
    setWaiting('')
    if (!('problem' in next) || next.problem === 'signed-out') return onChange(next)
    setText(question)
    setError(next.problem === 'limit' ? t('No more questions today. Try again tomorrow.') : t("Couldn't get an answer. This question wasn't counted, so try again."))
  }

  return (
    <>
      {rows.map(({ question, answer }, i) => (
        <section key={i} ref={i === rows.length - 1 ? last : undefined} className="asked">
          <p className="small muted">{t('You asked')}</p>
          <h3>{question}</h3>
          <p role="status">{answer || t('Asking Gemini…')}</p>
        </section>
      ))}
      {left > 0 && !waiting ? (
        <form className="ask" onSubmit={(e) => void submit(e)}>
          <div>
            <input aria-label={t('Ask about {name}', { name })} placeholder={t('Ask about {name}', { name })} maxLength={200} autoComplete="off" enterKeyHint="send"
              value={text} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="button plain" disabled={!text.trim()}>{t('Ask')}</button>
          </div>
          {error && <p className="small" role="alert">{error}</p>}
          <p className="small muted">{left === 1 ? t('1 question left for this scripture') : t('{n} questions for this scripture', { n: left })}</p>
        </form>
      ) : !waiting && (
        <p className="small muted">{t("You've asked both questions for this scripture.")}{asked.length < QUESTIONS && ` ${t('Answers stay on the device where you asked.')}`}</p>
      )}
    </>
  )
}
