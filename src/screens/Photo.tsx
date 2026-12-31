import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { t } from '../text'
import { Icon, RoundButton } from '../ui'

function PhotoView({ node, deleteNode }: NodeViewProps) {
  // null while loading, undefined when this device doesn't have the picture
  const photo = useLiveQuery(() => db.photos.get(node.attrs.id as string), [node.attrs.id], null)
  return (
    <NodeViewWrapper className="photo" contentEditable={false}>
      {photo ? <img src={photo.data} alt={t('Your photo')} draggable={false} /> : (
        <div className="photo-missing">{photo === undefined && <><Icon name="photo" size={36} /><span className="small">{t("This photo isn't on this device")}</span></>}</div>
      )}
      <RoundButton icon="close" label={t('Remove photo')} onMouseDown={(e) => e.preventDefault()} onClick={deleteNode} />
    </NodeViewWrapper>
  )
}

/** A photo on its own line. The entry holds only its id; the picture is in the database. */
export const PhotoNode = Node.create({
  name: 'photo',
  group: 'block',
  atom: true,
  addAttributes: () => ({ id: { default: '', renderHTML: ({ id }) => ({ 'data-photo': id as string }) } }),
  parseHTML: () => [{
    tag: 'img[data-photo]',
    getAttrs: (el) => {
      const id = el.getAttribute('data-photo') ?? ''
      return /^[0-9a-f]{32}$/.test(id) && { id }
    },
  }],
  renderHTML: ({ HTMLAttributes }) => ['img', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(PhotoView),
})
