import { useState } from 'react'
import { Layers, Pencil, Tag as TagIcon, type LucideIcon } from 'lucide-react'
import { api, useData, type Tag } from '../api'
import { formatPrice } from '../format'
import { Link } from '../router'
import { InlineText } from './InlineEdit'
import { ConfirmButton, Progress, Sheet } from './ui'
import { SortableItem, SortableList, useOrderedList } from './Sortable'

type Totals = Pick<Tag, 'need_count' | 'done_count' | 'spent_total' | 'planned_total'>

function TagRow({
  name,
  to,
  icon: Icon,
  totals,
  fixed,
}: {
  name: string
  to: string
  icon: LucideIcon
  totals: Totals
  fixed?: boolean
}) {
  return (
    <Link to={to} className={`list-row tag-row ${fixed ? 'fixed' : ''}`}>
      <span className="status-icon">
        <Icon size={17} strokeWidth={2} />
      </span>
      <span className="list-main">
        <span className="list-title">{name}</span>
        <span className="list-meta">
          {totals.done_count}/{totals.need_count} ihtiyaç tamamlandı
        </span>
        <Progress value={totals.done_count} total={totals.need_count} />
      </span>
      <span className="tag-money">
        <span>
          <small>Harcanan</small>
          {formatPrice(totals.spent_total) || '₺0'}
        </span>
        <span>
          <small>Alınacak</small>
          {formatPrice(totals.planned_total) || '₺0'}
        </span>
      </span>
    </Link>
  )
}

/** Dashboard section: progress and money per tag, plus renaming/deleting tags. */
export function TagSummary() {
  const { data, reload } = useData<{ tags: Tag[]; all: Totals }>('/tags')
  const [editing, setEditing] = useState(false)
  const [tags, setTags] = useOrderedList(data?.tags)
  if (!tags.length) return null

  async function reorder(next: Tag[]) {
    setTags(next)
    await api('/tags/order', { method: 'PUT', body: { ids: next.map((t) => t.id) } }).catch((e) => alert(e.message))
  }

  return (
    <>
      <div className="section-head">
        <h2>Etiketler</h2>
        <button type="button" className="section-link" onClick={() => setEditing(true)}>
          <Pencil size={14} />
          Düzenle
        </button>
      </div>
      {data?.all && (
        // "Hepsi" is not a real tag: it covers every need, cannot be moved, renamed or deleted
        <ul className="list tag-list">
          <li>
            <TagRow name="Hepsi" to="/urunler" icon={Layers} totals={data.all} fixed />
          </li>
        </ul>
      )}
      <SortableList items={tags} layout="list" onReorder={reorder}>
        <ul className="list tag-list">
          {tags.map((t) => (
            <SortableItem key={t.id} id={t.id} as="li">
              <TagRow name={t.name} to={`/urunler?etiket=${encodeURIComponent(t.name)}`} icon={TagIcon} totals={t} />
            </SortableItem>
          ))}
        </ul>
      </SortableList>

      {editing && (
        <Sheet title="Etiketleri düzenle" onClose={() => setEditing(false)}>
          <p className="fineprint sheet-intro">
            Yeni adı var olan bir etiketle aynıysa ikisi birleşir. Silmek etiketi ihtiyaçlardan kaldırır, ihtiyaçlar
            silinmez.
          </p>
          <ul className="tag-manage">
            {tags.map((t) => (
              <li key={t.id}>
                <InlineText
                  className="tag-manage-name"
                  value={t.name}
                  placeholder="Etiket adı"
                  required
                  maxLength={40}
                  onSave={async (name) => {
                    await api(`/tags/${t.id}`, { method: 'PATCH', body: { name } })
                    await reload()
                  }}
                />
                <span className="fineprint">{t.need_count} ihtiyaç</span>
                <ConfirmButton
                  compact
                  confirmLabel="Sil"
                  onConfirm={async () => {
                    await api(`/tags/${t.id}`, { method: 'DELETE' })
                    await reload()
                  }}
                />
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  )
}
