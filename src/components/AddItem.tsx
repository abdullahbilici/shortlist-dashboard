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
