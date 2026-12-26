// Entries are saved as Markdown. This handles only what the editor can make (headings, bold, italic,
// lists, quotes, line breaks, photos), so writing always comes back exactly as it was typed.
// Blocks are separated by a blank line; an extra blank line is an empty paragraph.

export interface RichNode {
  type?: string
  attrs?: Record<string, unknown>
  marks?: { type: string }[]
  text?: string
  content?: RichNode[]
}

// ---- Writing Markdown ----

const has = (node: RichNode, mark: string) => !!node.marks?.some((m) => m.type === mark)
const stars = (bold: boolean, italic: boolean) => (bold ? '**' : '') + (italic ? '*' : '')

function inlineOut(nodes: RichNode[] = []): string {
  let out = ''
  let bold = false
  let italic = false
  for (const node of nodes) {
    const b = has(node, 'bold')
    const i = has(node, 'italic')
    // Each run of stars switches bold (2), italic (1) or both (3).
    out += stars(b !== bold, i !== italic)
    bold = b
    italic = i
    out += node.type === 'hardBreak' ? '\\\n' : (node.text ?? '').replace(/[\\*_`[\]<~]/g, '\\$&').replace(/\r?\n/g, '\\\n')
  }
  return out + stars(bold, italic)
}

const lines = (nodes: RichNode[] = []) => nodes.map((n) => inlineOut(n.content))

function blockOut(node: RichNode): string {
  switch (node.type) {
    case 'heading':
      return `## ${inlineOut(node.content)}`
    case 'bulletList':
      return (node.content ?? []).map((item) => `- ${inlineOut(item.content?.[0]?.content)}`).join('\n')
    case 'blockquote':
      return lines(node.content).map((l) => `> ${l}`).join('\n>\n')
    case 'photo':
      return `![](photo:${String(node.attrs?.id)})`
    default:
      // Text that only looks like a heading, list or quote is escaped.
      return inlineOut(node.content).replace(/^[#\-+>]/, '\\$&').replace(/^(\d+)([.)])/, '$1\\$2')
  }
}

export const toMarkdown = (doc: RichNode): string => (doc.content ?? []).map(blockOut).join('\n\n')

// ---- Reading Markdown ----

/** Splits on `by`, ignoring anything after a backslash. */
function split(text: string, by: string): string[] {
  const parts: string[] = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text.startsWith(by, i)) {
      parts.push(text.slice(start, i))
      start = i + by.length
      i = start - 1
    }
  }
  return [...parts, text.slice(start)]
}

function inlineIn(text: string): RichNode[] {
  const nodes: RichNode[] = []
  let run = ''
  let bold = false
  let italic = false
  const marks = () => [...(bold ? [{ type: 'bold' }] : []), ...(italic ? [{ type: 'italic' }] : [])]
  const flush = () => {
    if (run) nodes.push({ type: 'text', text: run, ...(bold || italic ? { marks: marks() } : {}) })
    run = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (c === '\\') {
      const next = text[++i]
      if (next === '\n') {
        flush()
        nodes.push({ type: 'hardBreak', ...(bold || italic ? { marks: marks() } : {}) })
      } else run += next ?? ''
    } else if (c === '*') {
      let count = 1
      while (count < 3 && text[i + 1] === '*') {
        count++
        i++
      }
      flush()
      if (count !== 1) bold = !bold
      if (count !== 2) italic = !italic
    } else run += c
  }
  flush()
  return nodes
}

const block = (type: string, text: string, attrs?: Record<string, unknown>): RichNode => {
  const content = inlineIn(text)
  return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) }
}

export function fromMarkdown(markdown: string): RichNode {
  return {
    type: 'doc',
    content: split(markdown, '\n\n').map((chunk) => {
      if (/^##( |$)/.test(chunk)) return block('heading', chunk.slice(3), { level: 2 })
      if (/^-( |$)/m.test(chunk) && chunk.startsWith('-')) {
        return { type: 'bulletList', content: split(chunk, '\n').map((l) => ({ type: 'listItem', content: [block('paragraph', l.slice(2))] })) }
      }
      if (/^>/.test(chunk)) {
        return { type: 'blockquote', content: split(chunk, '\n').filter((_, i) => i % 2 === 0).map((l) => block('paragraph', l.slice(2))) }
      }
      const photo = /^!\[\]\(photo:([0-9a-f]{32})\)$/.exec(chunk)
      if (photo) return { type: 'photo', attrs: { id: photo[1] } }
      return block('paragraph', chunk)
    }),
  }
}

/** Entries written before formatting existed: every line is a paragraph and no symbol is special. */
export const plainToMarkdown = (text: string): string =>
  toMarkdown({ type: 'doc', content: text.split(/\r?\n/).map((l) => ({ type: 'paragraph', content: l ? [{ type: 'text', text: l }] : [] })) })

/** The photos a text refers to, in order. */
export const photoIds = (markdown: string): string[] => [...markdown.matchAll(/!\[\]\(photo:([0-9a-f]{32})\)/g)].map((m) => m[1]!)

/** Just the words, for the entry list and for checking whether anything was written. */
export function plainText(markdown: string): string {
  const words = (n: RichNode): string => {
    if (n.type === 'hardBreak') return ' '
    if (n.text !== undefined) return n.text
    return (n.content ?? []).map(words).join(n.type === 'doc' || n.type === 'bulletList' || n.type === 'blockquote' ? ' ' : '')
  }
  return words(fromMarkdown(markdown)).replace(/\s+/g, ' ').trim()
}
