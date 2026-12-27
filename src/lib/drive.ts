// Google Drive and the sign-in helper (functions/api). Nothing here knows what a journal looks like.

/** Why syncing stopped. `again`: Google needs a new sign-in. `other`: signed in as someone else. */
export type SyncProblem = 'offline' | 'again' | 'other' | 'full' | 'newer' | 'failed'

export class SyncError extends Error {
  constructor(readonly problem: SyncProblem) {
    super(problem)
  }
}

export interface Account {
  id: string
  email: string
}
export interface DriveFile {
  id: string
  name: string
  /** Changes when the content does. */
  md5Checksum?: string
  createdTime?: string
}

const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) })
  } catch {
    throw new SyncError('offline')
  }
}

const helper = (action: string, body: unknown = {}) =>
  request(`/api/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

let pass: { token: string; until: number; account: Account } | undefined

async function getPass(fresh = false) {
  if (pass && !fresh && Date.now() < pass.until) return pass
  pass = undefined
  const res = await helper('token')
  if (res.status === 401) throw new SyncError('again')
  const got = res.ok ? await res.json().catch(() => undefined) as { token: string; seconds: number; id: string; email: string } | undefined : undefined
  if (!got?.token) throw new SyncError('failed')
  pass = { token: got.token, until: Date.now() + (got.seconds - 60) * 1000, account: { id: got.id, email: got.email } }
  return pass
}

/** Who this browser is signed in as. `fresh` asks the helper again, for right after signing in. */
export const signedInAs = async (fresh = false) => (await getPass(fresh)).account

/** The address of Google's sign-in page, or undefined where sign-in isn't set up. */
export async function signInUrl(email?: string): Promise<string | undefined> {
  const res = await helper('signin', { email })
  const got = await res.json().catch(() => undefined) as { url?: string } | undefined
  return res.ok ? got?.url : undefined
}

export async function endSession(): Promise<void> {
  pass = undefined
  if (!(await helper('signout')).ok) throw new SyncError('failed')
}

async function drive(url: string, init: RequestInit = {}): Promise<Response> {
  const send = async (fresh: boolean) => {
    const { token } = await getPass(fresh)
    return request(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  }
  let res = await send(false)
  if (res.status === 401) res = await send(true)
  if (res.ok || res.status === 404) return res
  const reason = await res.text().catch(() => '')
  throw new SyncError(res.status === 401 ? 'again' : /storageQuotaExceeded/.test(reason) ? 'full' : 'failed')
}

const need = (res: Response) => {
  if (!res.ok) throw new SyncError('failed')
  return res
}

export async function listFiles(): Promise<DriveFile[]> {
  const files: DriveFile[] = []
  let page = ''
  do {
    const query = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,md5Checksum,createdTime)' })
    if (page) query.set('pageToken', page)
    const got = await need(await drive(`${FILES}?${query}`)).json() as { files: DriveFile[]; nextPageToken?: string }
    files.push(...got.files)
    page = got.nextPageToken ?? ''
  } while (page)
  return files
}

/** The content, or undefined if the file is gone. */
export async function readFile(id: string): Promise<string | undefined> {
  const res = await drive(`${FILES}/${id}?alt=media`)
  return res.status === 404 ? undefined : res.text()
}

export async function createFile(name: string, content: string): Promise<DriveFile> {
  const edge = 'remain-part-7f3a9c'
  const head = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' })
  const part = (body: string) => `--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n`
  const res = await drive(`${UPLOAD}?uploadType=multipart&fields=id,name,md5Checksum`, {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body: `${part(head)}${part(content)}--${edge}--`,
  })
  return need(res).json() as Promise<DriveFile>
}

/** Replaces the content, or returns undefined if the file is gone. */
export async function updateFile(id: string, content: string): Promise<DriveFile | undefined> {
  const res = await drive(`${UPLOAD}/${id}?uploadType=media&fields=id,name,md5Checksum`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: content,
  })
  return res.status === 404 ? undefined : res.json() as Promise<DriveFile>
}

export const removeFile = async (id: string) => void await drive(`${FILES}/${id}`, { method: 'DELETE' })
