// The background of a scripture and answers to questions about it, written by Gemini.
// Kept on the device once opened, so they work offline.
import { db, type SavedBackground } from './db'
import { passageLabel, type Passage } from './lib/passages'

/** In the order the helper sends them (server/background.ts). */
export const HEADINGS = ['When and where', 'Who wrote it', 'Life at the time', 'In the book', 'Where views differ']
/** Each person's questions for one scripture. The helper enforces it. */
export const QUESTIONS = 2

export type Problem = 'signed-out' | 'limit' | 'not-ready' | 'failed'
export type Background = SavedBackground | { problem: Problem }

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
  const id = passageLabel(p)
  const going = asking.get(id)
  if (going) return going
  const task = load(id, p).catch((): Background => ({ problem: 'failed' })).finally(() => asking.delete(id))
  asking.set(id, task)
  return task
}

async function load(id: string, p: Passage): Promise<Background> {
  const saved = await db.backgrounds.get(id)
  if (saved) return saved
  const { parts, problem } = await send('background', p)
  if (problem || parts?.length !== HEADINGS.length) return { problem: problem === 'used' ? 'failed' : problem ?? 'failed' }
  const background = { id, parts }
  await db.backgrounds.put(background)
  return background
}

/** Asks a question about a scripture whose background is already here. The answer is added to it. */
export async function ask(p: Passage, question: string): Promise<Background> {
  const id = passageLabel(p)
  const { answer, left = 0, problem } = await send('question', { ...p, question })
  if (problem !== 'used' && (problem || !answer)) return { problem: problem ?? 'failed' }
  return db.transaction('rw', db.backgrounds, async () => {
    const saved = await db.backgrounds.get(id)
    if (!saved) return { problem: 'failed' as const }
    // Used up on another device: nothing to add here.
    const next = answer ? { ...saved, left, asked: [...saved.asked ?? [], { question, answer }] } : { ...saved, left: 0 }
    await db.backgrounds.put(next)
    return next
  })
}
