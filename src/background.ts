// The background of a scripture and answers to questions about it, written by Gemini.
// Kept on the device once opened, so they work offline.
import { db, type SavedBackground } from './db'
import { backgroundLang, type Lang } from './lib/language'
import { passageLabel, type Passage } from './lib/passages'

/** In the order the helper sends them (server/background.ts). */
export const HEADINGS: Record<Lang, string[]> = {
  en: ['When and where', 'Who wrote it', 'Life at the time', 'In the book', 'Where views differ'],
  id: ['Kapan dan di mana', 'Siapa penulisnya', 'Kehidupan saat itu', 'Dalam kitab ini', 'Perbedaan pandangan'],
}
/** Each person's questions for one scripture. The helper enforces it. */
export const QUESTIONS = 2

export type Problem = 'signed-out' | 'limit' | 'not-ready' | 'failed'
/** `parts` are in `lang`. Questions stay in the language they were asked in. */
export type Shown = Pick<SavedBackground, 'parts' | 'asked' | 'left'> & { lang: Lang }
export type Background = Shown | { problem: Problem }

const inLang = (saved: SavedBackground, lang: Lang): Shown =>
  ({ lang, parts: (lang === 'id' ? saved.partsId : saved.parts) ?? [], asked: saved.asked, left: saved.left })
/** The helper answers in English unless told otherwise. */
const about = (p: Passage, lang: Lang) => (lang === 'en' ? p : { ...p, lang })

async function send(action: string, body: object): Promise<{ parts?: string[]; answer?: string; left?: number; problem?: Problem | 'used' }> {
  try {
    const res = await fetch(`/api/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(50_000),
    })
    if (res.ok) return await res.json()
    if (res.status === 401) return { problem: 'signed-out' }
    if (res.status === 503) return { problem: 'not-ready' }
    if (res.status === 429) return { problem: (await res.json() as { error?: string }).error === 'used' ? 'used' : 'limit' }
  } catch { /* offline, or an answer that can't be read */ }
  return { problem: 'failed' }
}

const asking = new Map<string, Promise<Background>>()

export function getBackground(p: Passage): Promise<Background> {
  const id = passageLabel(p, 'en')
  const lang = backgroundLang()
  const key = `${lang} ${id}`
  const going = asking.get(key)
  if (going) return going
  const task = load(id, p, lang).catch((): Background => ({ problem: 'failed' })).finally(() => asking.delete(key))
  asking.set(key, task)
  return task
}

async function load(id: string, p: Passage, lang: Lang): Promise<Background> {
  const saved = await db.backgrounds.get(id)
  if (saved && inLang(saved, lang).parts.length) return inLang(saved, lang)
  const { parts, problem } = await send('background', about(p, lang))
  if (problem || parts?.length !== HEADINGS[lang].length) return { problem: problem === 'used' ? 'failed' : problem ?? 'failed' }
  return db.transaction('rw', db.backgrounds, async () => {
    // Keeps the other language and any questions.
    const next = { ...await db.backgrounds.get(id) ?? { id, parts: [] }, ...(lang === 'id' ? { partsId: parts } : { parts }) }
    await db.backgrounds.put(next)
    return inLang(next, lang)
  })
}

/** Asks a question about a scripture whose background is already here. The answer is added to it. */
export async function ask(p: Passage, question: string): Promise<Background> {
  const id = passageLabel(p, 'en')
  const lang = backgroundLang()
  const { answer, left = 0, problem } = await send('question', { ...about(p, lang), question })
  if (problem !== 'used' && (problem || !answer)) return { problem: problem ?? 'failed' }
  return db.transaction('rw', db.backgrounds, async () => {
    const saved = await db.backgrounds.get(id)
    if (!saved) return { problem: 'failed' as const }
    // Used up on another device: nothing to add here.
    const next = answer ? { ...saved, left, asked: [...saved.asked ?? [], { question, answer }] } : { ...saved, left: 0 }
    await db.backgrounds.put(next)
    return inLang(next, lang)
  })
}
