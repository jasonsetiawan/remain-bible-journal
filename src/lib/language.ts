// The two language settings, kept on this device: one for the app, one for backgrounds from Gemini.

export type Lang = 'en' | 'id'
export const LANGUAGES: Record<Lang, string> = { en: 'English', id: 'Bahasa Indonesia' }

const isLang = (value: unknown): value is Lang => value === 'en' || value === 'id'
const read = (key: string): Lang | undefined => {
  // The server and the logic tests have no page, so they always use English.
  const saved = typeof document === 'undefined' ? undefined : localStorage.getItem(key)
  return isLang(saved) ? saved : undefined
}

/** Until someone chooses, the app follows the device. "in" is an old code for Indonesian. */
const fromDevice = (): Lang => (typeof document !== 'undefined' && /^(id|in)\b/i.test(navigator.language) ? 'id' : 'en')

let app = read('lang') ?? fromDevice()
let background = read('backgroundLang')
const watchers = new Set<() => void>()

export const appLang = () => app
/** What was chosen for backgrounds. Undefined means the same as the app. */
export const backgroundChoice = () => background
export const backgroundLang = (): Lang => background ?? app

export const watchLang = (cb: () => void) => {
  watchers.add(cb)
  return () => { watchers.delete(cb) }
}

const showOnPage = () => { if (typeof document !== 'undefined') document.documentElement.lang = app }
showOnPage()

export function setAppLang(lang: Lang): void {
  app = lang
  if (typeof document !== 'undefined') localStorage.setItem('lang', lang)
  showOnPage()
  watchers.forEach((cb) => cb())
}

export function setBackgroundLang(lang?: Lang): void {
  background = lang
  if (typeof document !== 'undefined') {
    if (lang) localStorage.setItem('backgroundLang', lang)
    else localStorage.removeItem('backgroundLang')
  }
  watchers.forEach((cb) => cb())
}
