import { useState } from 'react'
import { api, getName, type Item } from '../api'
import { navigate } from '../router'
import { needsByIds, type CoveredNeed } from './CoveredNeeds'
import { draftFrom, draftToBody, ItemForm } from './ItemForm'
import { Sheet } from './ui'

/**
 * New candidate, picking the needs it goes into (at least one), like tags. From a need's page that
 * need is already picked and the page stays; from anywhere else it opens the new candidate.
 */
export function AddItemSheet({
  needIds = [],
  onClose,
  onAdded,
}: {
  needIds?: string[]
  onClose: () => void
  /** Stay where we are and refresh instead of opening the new candidate. */
  onAdded?: () => void
}) {
  const [needs, setNeeds] = useState<CoveredNeed[]>(() => needsByIds(needIds))
  return (
    <Sheet title="Yeni aday" onClose={onClose}>
      <ItemForm
        initial={draftFrom()}
        submitLabel="Ekle"
        needs={{ value: needs, onChange: setNeeds }}
        onSubmit={async (d) => {
          const { item } = await api<{ item: Item }>('/items', {
            method: 'POST',
            body: { ...draftToBody(d), need_ids: needs.map((n) => n.id), author: getName() },
          })
          onClose()
          if (onAdded) onAdded()
          else navigate(`/i/${item.id}`)
        }}
      />
    </Sheet>
  )
}

/**
 * Editing a candidate, including which needs it is in (at least one), so a set can be put into more
 * needs from wherever it is edited.
 */
export function EditItemSheet({
  item,
  needIds,
  onClose,
  onSaved,
  onDeleted,
}: {
  item: Item
  needIds: string[]
  onClose: () => void
  onSaved?: () => void
  onDeleted?: () => void
}) {
  const [needs, setNeeds] = useState<CoveredNeed[]>(() => needsByIds(needIds))
  return (
    <Sheet title="Adayı düzenle" onClose={onClose}>
      <ItemForm
        initial={draftFrom(item)}
        submitLabel="Kaydet"
        needs={{ value: needs, onChange: setNeeds }}
        onSubmit={async (d) => {
          await api(`/items/${item.id}`, { method: 'PATCH', body: draftToBody(d) })
          const ids = needs.map((n) => n.id)
          if (ids.join() !== needIds.join()) await api(`/items/${item.id}/needs`, { method: 'PUT', body: { need_ids: ids } })
          onClose()
          onSaved?.()
        }}
        onDelete={async () => {
          await api(`/items/${item.id}`, { method: 'DELETE' })
          onClose()
          onDeleted?.()
        }}
      />
    </Sheet>
  )
}
