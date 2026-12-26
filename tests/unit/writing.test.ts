import { expect, it } from 'vitest'
import { addDays } from '../../src/lib/dates'
import { fromMarkdown, photoIds, plainText, plainToMarkdown, toMarkdown, type RichNode } from '../../src/lib/richText'
import { currentStreak, longestStreak } from '../../src/lib/streak'

const t = (text: string, ...marks: string[]): RichNode => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) })
const p = (...content: RichNode[]): RichNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) })
const h = (...content: RichNode[]): RichNode => ({ type: 'heading', attrs: { level: 2 }, ...(content.length ? { content } : {}) })
const ul = (...items: RichNode[]): RichNode => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [i] })) })
const quote = (...content: RichNode[]): RichNode => ({ type: 'blockquote', content })
const br: RichNode = { type: 'hardBreak' }
const photo = (id = 'a'.repeat(32)): RichNode => ({ type: 'photo', attrs: { id } })
const doc = (...content: RichNode[]): RichNode => ({ type: 'doc', content })

it('writes ordinary Markdown', () => {
  expect(toMarkdown(doc(h(t('Remain')), p(t('Not '), t('strive', 'bold'), t('.')), quote(p(t('The vine'))), ul(p(t('one')), p(t('two', 'italic'))))))
    .toBe('## Remain\n\nNot **strive**.\n\n> The vine\n\n- one\n- *two*')
})

it('reads back exactly what was written, whatever is typed', () => {
  const texts = ['a', ' b ', '# no', '## no', '- no', '-', '> no', '1. no', '*', '**', '\\', '\\\\', '_x_', '[a](b)', '<b>', '`', 'é 🙏', '2 * 3 * 4', '~~', '+', `![](photo:${'b'.repeat(32)})`]
  const sets = [[], ['bold'], ['italic'], ['bold', 'italic']]
  let seed = 7
  const pick = <T,>(list: T[]): T => list[(seed = (seed * 48271) % 2147483647) % list.length]!
  const line = (make: (...c: RichNode[]) => RichNode) => {
    const out: RichNode[] = []
    let last = ''
    for (let i = pick([0, 1, 2, 3, 4]); i > 0; i--) {
      if (pick([0, 0, 0, 1])) {
        out.push(br)
        last = ''
        continue
      }
      const marks = pick(sets)
      if (out.length && last === marks.join()) continue // the editor joins neighbours with the same formatting
      last = marks.join()
      out.push(t(pick(texts), ...marks))
    }
    return make(...out)
  }
  for (let i = 0; i < 5000; i++) {
    const blocks = Array.from({ length: pick([1, 2, 3, 4]) }, () => pick([
      () => line(p), () => line(p), () => line(h), () => ul(line(p), line(p)), () => quote(line(p)), () => quote(line(p), line(p)), () => photo(),
    ])())
    const markdown = toMarkdown(doc(...blocks))
    // Compared as Markdown too, because a break's own formatting has no visible effect.
    expect(toMarkdown(fromMarkdown(markdown))).toBe(markdown)
    const bare = (n: RichNode): RichNode => (n.type === 'hardBreak' ? br : n.content ? { ...n, content: n.content.map(bare) } : n)
    expect(bare(fromMarkdown(markdown))).toEqual(doc(...blocks))
  }
})

it('survives the trimming done on save', () => {
  for (const d of [doc(h()), doc(p(t('a')), ul(p())), doc(quote(p(t('a')), p())), doc(p(t('a'), br))]) {
    expect(fromMarkdown(toMarkdown(d).trim()).content!.map((n) => n.type)).toEqual(d.content!.map((n) => n.type))
  }
  expect(fromMarkdown('')).toEqual(doc(p()))
})

it('keeps older plain entries as they were', () => {
  const old = '# not a heading\n- not a list\n\n2 * 3 * 4'
  expect(fromMarkdown(plainToMarkdown(old)).content!.map((n) => [n.type, n.content?.[0]?.text])).toEqual(
    [['paragraph', '# not a heading'], ['paragraph', '- not a list'], ['paragraph', undefined], ['paragraph', '2 * 3 * 4']])
})

it('gives just the words for the list', () => {
  expect(plainText('## Remain\n\nNot **strive**\\\nat all\n\n- one\n- two')).toBe('Remain Not strive at all one two')
  expect(plainText('## \n\n- ')).toBe('')
})

it('finds photos, but not typed text that looks like one', () => {
  const markdown = toMarkdown(doc(photo(), p(t(`![](photo:${'b'.repeat(32)})`)), photo('c'.repeat(32))))
  expect(photoIds(markdown)).toEqual(['a'.repeat(32), 'c'.repeat(32)])
  expect(plainText(toMarkdown(doc(photo(), p(t('under')))))).toBe('under')
})

it('counts the streak by entry date', () => {
  const days = new Set(['2026-12-24', '2026-12-23', '2026-12-22', '2026-12-20'])
  expect(currentStreak(days, '2026-12-25')).toBe(3) // today isn't over
  expect(currentStreak(days, '2026-12-26')).toBe(0)
  expect(currentStreak(new Set([...days, '2026-12-25']), '2026-12-25')).toBe(4)
  expect(currentStreak(new Set([...days, '2026-12-21']), '2026-12-25')).toBe(5) // a late entry repairs it
  expect(longestStreak(days)).toBe(3)
  expect(longestStreak(new Set())).toBe(0)
})

it('steps over month, year and clock changes', () => {
  expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  let day = '2026-01-01'
  for (let i = 0; i < 365; i++) day = addDays(day, 1)
  expect(day).toBe('2027-01-01')
})
