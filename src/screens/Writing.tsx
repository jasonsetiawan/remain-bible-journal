import { Blockquote } from '@tiptap/extension-blockquote'
import { ListItem } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { Selection } from '@tiptap/pm/state'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useRef, useState } from 'react'
import { addPhoto } from '../lib/photos'
import { fromMarkdown, toMarkdown } from '../lib/richText'
import { t } from '../text'
import { Icon } from '../ui'
import { PhotoNode } from './Photo'

// Only what richText.ts can save. Anything else that is pasted in becomes plain text.
const extensions = [
  StarterKit.configure({
    heading: { levels: [2] },
    blockquote: false, listItem: false,
    code: false, codeBlock: false, horizontalRule: false, link: false, orderedList: false, strike: false, underline: false,
    // Only a photo needs an empty line after it, to give you somewhere to type.
    trailingNode: { notAfter: ['paragraph', 'heading', 'bulletList', 'blockquote'] },
  }),
  ListItem.extend({ content: 'paragraph' }),
  PhotoNode,
  Blockquote.extend({ content: 'paragraph+' }),
  Placeholder.configure({ placeholder: ({ node, editor }) => (node.type.name === 'heading' ? t('Heading') : editor.isEmpty ? t("What's on your mind?") : '') }),
]

/** An entry that ends with a photo opens with an empty line below it to type on. */
function open(markdown: string) {
  const doc = fromMarkdown(markdown)
  if (doc.content?.at(-1)?.type === 'photo') doc.content.push({ type: 'paragraph' })
  return doc
}

export function Writing({ initial, onChange }: { initial: string; onChange: (markdown: string) => void }) {
  const editor = useEditor({
    extensions,
    content: open(initial),
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Entry') } },
    onUpdate: ({ editor }) => onChange(toMarkdown(editor.getJSON())),
  })
  const on = useEditorState({
    editor,
    selector: ({ editor }) => ({
      heading: editor.isActive('heading'), bold: editor.isActive('bold'), italic: editor.isActive('italic'),
      list: editor.isActive('bulletList'), quote: editor.isActive('blockquote'),
    }),
  })
  const picker = useRef<HTMLInputElement>(null)
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState('')

  async function insert(file: File) {
    setAdding(true)
    setProblem('')
    try {
      const id = await addPhoto(file)
      if (editor.isDestroyed) return
      editor.chain().focus().command(({ tr, state }) => {
        // The photo goes below the paragraph, list or quote you're in, or replaces an empty line.
        const { $from, $to } = tr.selection
        const emptyLine = $from.depth === 1 && $from.parent.type.name === 'paragraph' && !$from.parent.content.size && $from.sameParent($to)
        const end = $to.depth ? $to.after(1) : $to.pos
        const start = emptyLine ? $from.before(1) : end
        const nodes = [state.schema.nodes.photo!.create({ id })]
        if (end === tr.doc.content.size) nodes.push(state.schema.nodes.paragraph!.create())
        tr.replaceWith(start, end, nodes)
        tr.setSelection(Selection.near(tr.doc.resolve(start + 1))).scrollIntoView()
        return true
      }).run()
    } catch (err) {
      const full = /quota/i.test(`${(err as Error).name} ${(err as Error).message}`)
      setProblem(full ? t("There isn't enough space on this device for that photo.") : t("That photo couldn't be opened. Try a JPEG or PNG."))
    } finally {
      setAdding(false)
    }
  }

  const run = () => editor.chain().focus()
  const tools = [
    { label: t('Heading'), active: on.heading, face: 'H', use: () => run().toggleHeading({ level: 2 }).run() },
    { label: t('Bold'), active: on.bold, face: 'B', use: () => run().toggleBold().run() },
    { label: t('Italic'), active: on.italic, face: <em>I</em>, use: () => run().toggleItalic().run() },
    { label: t('List'), active: on.list, face: <Icon name="list" />, use: () => run().toggleBulletList().run() },
    { label: t('Quote'), active: on.quote, face: <Icon name="quote" />, use: () => run().toggleBlockquote().run() },
  ]

  return (
    <>
      {problem && <p className="alert" role="alert">{problem}</p>}
      <EditorContent editor={editor} className="writing" />
      <div className="tools" role="toolbar" aria-label={t('Formatting')}>
        {tools.map((t) => (
          // Keeping focus in the text stops the phone keyboard from closing.
          <button key={t.label} type="button" aria-label={t.label} aria-pressed={t.active} onMouseDown={(e) => e.preventDefault()} onClick={t.use}>{t.face}</button>
        ))}
        <i className="divider" />
        <button type="button" aria-label={t('Add a photo')} disabled={adding} onClick={() => picker.current?.click()}><Icon name="photo" size={22} /></button>
      </div>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void insert(file)
      }} />
    </>
  )
}
