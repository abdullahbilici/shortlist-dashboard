import { useState } from 'react'
import { CircleAlert, CircleDashed, ImagePlus, Plus } from 'lucide-react'
import { api, useData, type Item, type Need, type Room } from '../api'
import { ErrorBox, Loading, TopBar } from '../components/ui'
import { InlineText } from '../components/InlineEdit'
import { useOrderedList } from '../components/Sortable'
import { useContextMenu } from '../components/ContextMenu'
import { AddItemSheet } from '../components/AddItem'
import {
  ItemCollection,
  SortControl,
  sortItems,
  usePref,
  VIEW_MODES,
  ViewToggle,
  type SortKey,
} from '../components/ItemViews'
import { NEED_STATUS, NEED_STATUS_ORDER } from '../icons'

const NEED_SORTS: SortKey[] = ['manual', 'price_asc', 'price_desc', 'newest']

type Data = {
  need: Need
  room: Pick<Room, 'id' | 'name' | 'icon'>
  items: Item[]
}

export function NeedPage({ id }: { id: string }) {
  const { data, error, reload } = useData<Data>(`/needs/${id}`)
  const [adding, setAdding] = useState(false)

  async function update(fields: Partial<Pick<Need, 'title' | 'notes' | 'status'>> | { required: boolean }) {
    await api(`/needs/${id}`, { method: 'PATCH', body: fields })
    await reload()
  }

  const menu = useContextMenu()

  const [items, setItems] = useOrderedList(data?.items)
  const [view, setView] = usePref('hd_view_need', 'list', VIEW_MODES)
  const [sort, setSort] = usePref<SortKey>('hd_sort_need', 'manual', NEED_SORTS)
  const shown = sortItems(items, sort)

  const itemMenu = (it: Item) =>
    menu.trigger({
      title: it.title,
      href: `/i/${it.id}`,
      deleteLabel: 'Adayı sil',
      onDelete: async () => {
        await api(`/items/${it.id}`, { method: 'DELETE' })
        await reload()
      },
    })

  async function reorder(next: Item[]) {
    setItems(next)
    await api(`/needs/${id}/items/order`, { method: 'PUT', body: { ids: next.map((i) => i.id) } }).catch((e) =>
      alert(e.message),
    )
  }

  return (
    <>
      <TopBar
        crumbs={
          data
            ? [
                { label: data.room.name, to: `/r/${data.room.id}` },
                { label: data.need.title, to: `/n/${data.need.id}` },
              ]
            : []
        }
      />
      <main className="page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {data && (
          <>
            <InlineText
              as="h1"
              className="title"
              value={data.need.title}
              placeholder="Başlık"
              required
              maxLength={120}
              onSave={(title) => update({ title })}
            />
            <InlineText
              multiline
              className="notes"
              value={data.need.notes}
              placeholder="Not ekle: ölçüler, bütçe, renk tercihi"
              maxLength={5000}
              onSave={(notes) => update({ notes })}
            />
            <div className="need-controls">
              <div className="segmented" role="radiogroup" aria-label="Durum">
                {NEED_STATUS_ORDER.map((s) => {
                  const Icon = NEED_STATUS[s].icon
                  return (
                    <button
                      key={s}
                      role="radio"
                      aria-checked={data.need.status === s}
                      className={data.need.status === s ? 'selected' : ''}
                      onClick={() => update({ status: s })}
                    >
                      <Icon size={15} strokeWidth={2} />
                      {NEED_STATUS[s].label}
                    </button>
                  )
                })}
              </div>
              <div className="segmented" role="radiogroup" aria-label="Zorunlu mu">
                {(
                  [
                    [true, 'Zorunlu', CircleAlert],
                    [false, 'Opsiyonel', CircleDashed],
                  ] as const
                ).map(([value, label, Icon]) => {
                  const on = (data.need.required !== 0) === value
                  return (
                    <button
                      key={label}
                      role="radio"
                      aria-checked={on}
                      className={on ? 'selected' : ''}
                      onClick={() => !on && update({ required: value })}
                    >
                      <Icon size={15} strokeWidth={2} />
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="section-head">
              <h2>
                Adaylar <span className="count">{data.items.length}</span>
              </h2>
              {data.items.length > 0 && (
                <button className="btn primary sm" onClick={() => setAdding(true)}>
                  <Plus size={16} />
                  Aday ekle
                </button>
              )}
            </div>

            {data.items.length === 0 ? (
              <button className="empty-card" onClick={() => setAdding(true)}>
                <span className="empty-icon">
                  <ImagePlus size={24} strokeWidth={1.5} />
                </span>
                <strong>İlk adayı ekle</strong>
                <span>Mağaza linkini yapıştırman yeterli. Fotoğrafı, ismi ve fiyatı otomatik gelir.</span>
              </button>
            ) : (
              <>
                {data.items.length > 1 && (
                  <div className="collection-toolbar">
                    <SortControl value={sort} options={NEED_SORTS} onChange={setSort} />
                    <ViewToggle value={view} onChange={setView} />
                  </div>
                )}
                <ItemCollection
                  items={shown}
                  browse={{ label: '', needId: id, items: shown }}
                  view={view}
                  menu={itemMenu}
                  onReorder={sort === 'manual' ? reorder : undefined}
                />
              </>
            )}
          </>
        )}
      </main>

      {adding && <AddItemSheet needIds={[id]} onClose={() => setAdding(false)} onAdded={reload} />}
      {menu.element}
    </>
  )
}
