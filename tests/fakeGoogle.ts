import { createHash } from 'node:crypto'

interface Stored { id: string; name: string; content: string; createdTime: string }

/** A stand-in for the sign-in helper and Google Drive, so tests never touch a real account. */
export class FakeGoogle {
  /** Each account's hidden folder. */
  folders = new Map<string, Stored[]>()
  /** Set to make requests fail. */
  broken?: 'offline' | 'full'
  log: string[] = []
  #next = 1

  folder(account: string) {
    if (!this.folders.has(account)) this.folders.set(account, [])
    return this.folders.get(account)!
  }

  #info = ({ id, name, content, createdTime }: Stored) => ({ id, name, createdTime, md5Checksum: createHash('md5').update(content).digest('hex') })

  /** Answers a request to googleapis.com. The access token is the account's name. */
  drive(method: string, address: string, auth: string, body: string): { status: number; body: string } {
    const url = new URL(address)
    const account = auth.replace('Bearer ', '')
    if (!account) return { status: 401, body: '{}' }
    const files = this.folder(account)
    const id = url.pathname.split('/files/')[1]
    const file = files.find((f) => f.id === id)
    const json = (value: unknown) => ({ status: 200, body: JSON.stringify(value) })
    this.log.push(`${method} ${file?.name ?? id ?? (method === 'GET' ? 'list' : 'new')}`)
    if (id && !file) return { status: 404, body: '{}' }
    if (method === 'GET' && !file) {
      if (url.searchParams.get('spaces') !== 'appDataFolder') return { status: 403, body: '{}' }
      const from = Number(url.searchParams.get('pageToken') ?? 0) // two at a time, so paging is always tested
      return json({ files: files.slice(from, from + 2).map(this.#info), ...(from + 2 < files.length ? { nextPageToken: String(from + 2) } : {}) })
    }
    if (method === 'GET') return { status: 200, body: file!.content }
    if (method === 'DELETE') {
      files.splice(files.indexOf(file!), 1)
      return { status: 204, body: '' }
    }
    if (this.broken === 'full') return { status: 403, body: '{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}' }
    if (method === 'PATCH') {
      file!.content = body
      return json(this.#info(file!))
    }
    const [, head, content] = body.split(/--remain-part-7f3a9c(?:\r\n|--)/).map((part) => part.split('\r\n\r\n')[1]?.replace(/\r\n$/, ''))
    const { name, parents } = JSON.parse(head!) as { name: string; parents: string[] }
    if (parents[0] !== 'appDataFolder') return { status: 403, body: '{}' }
    const created = { id: `f${this.#next++}`, name, content: content!, createdTime: new Date(Date.now()).toISOString() }
    files.push(created)
    return json(this.#info(created))
  }
}
