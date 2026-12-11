import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { api, useData, type Item, type Need, type Room } from '../api'
import { ErrorBox, Loading, Progress, Thumb, TopBar } from '../components/ui'
import { InlineText } from '../components/InlineEdit'
import { formatPrice, lineTotal } from '../format'
import { NEED_STATUS, ROOM_ICONS, RoomIcon } from '../icons'
import { Link } from '../router'
import { SortableItem, SortableList, useOrderedList } from '../components/Sortable'
import { useContextMenu } from '../components/ContextMenu'
import { byTagOrder, matchesTag, TagChips, TagFilter, useTagNames } from '../components/Tags'

type RoomItem = Pick<Item, 'id' | 'need_id' | 'title' | 'image_url' | 'status' | 'price' | 'quantity'>

export function RoomPage({ id }: { id: string }) {
  const { data, error, reload } = useData<{ room: Room; needs: Need[]; items: RoomItem[] }>(`/rooms/${id}`)
  const [pickingIcon, setPickingIcon] = useState(false)
  const [tagFilter, setTagFilter] = useState('')
  const tagOrder = useTagNames()
  const menu = useContextMenu()
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [needs, setNeeds] = useOrderedList(data?.needs)

  async function reorder(next: Need[]) {
    setNeeds(next)
    await api(`/rooms/${id}/needs/order`, { method: 'PUT', body: { ids: next.map((n) => n.id) } }).catch((e) =>
      alert(e.message),
    )
  }

  async function updateRoom(fields: Partial<Pick<Room, 'name' | 'icon' | 'notes'>>) {
    await api(`/rooms/${id}`, { method: 'PATCH', body: fields })
    await reload()
  }

  async function addNeed(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      await api(`/rooms/${id}/needs`, { method: 'POST', body: { title } })
      setTitle('')
      await reload()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const itemsByNeed = new Map<string, RoomItem[]>()
  for (const it of data?.items ?? []) {
    const list = itemsByNeed.get(it.need_id) ?? []
    list.push(it)
    itemsByNeed.set(it.need_id, list)
  }
  const done = data?.needs.filter((n) => n.status === 'done').length ?? 0

  const roomTags = byTagOrder([...new Set(needs.flatMap((n) => n.tags ?? []))], tagOrder)
  const shownNeeds = needs.filter((n) => matchesTag(n.tags, tagFilter))
  const shownItems = shownNeeds.flatMap((n) => itemsByNeed.get(n.id) ?? [])
  const priceOf = (status: string) =>
    shownItems.filter((i) => i.status === status).reduce((s, i) => s + (lineTotal(i) ?? 0), 0)

  const needRow = (n: Need) => {
    const items = itemsByNeed.get(n.id) ?? []
    const pick = items.find((i) => i.status === 'bought' || i.status === 'chosen')
    const st = NEED_STATUS[n.status]
    const StatusIcon = st.icon
    const meta = pick ? pick.title : items.length ? `${items.length} aday` : n.status !== 'open' ? st.label : ''
    return (
      <Link
        to={`/n/${n.id}`}
        className={`list-row need-${n.status}`}
        {...menu.trigger({
          title: n.title,
          href: `/n/${n.id}`,
          deleteLabel: 'İhtiyacı sil',
          onDelete: async () => {
            await api(`/needs/${n.id}`, { method: 'DELETE' })
            await reload()
          },
        })}
      >
        <span className={`status-icon need-${n.status}`} title={st.label}>
          <StatusIcon size={18} strokeWidth={2} />
        </span>
        <span className="list-main">
          <span className="list-title">{n.title}</span>
          {(meta || !!n.tags?.length) && (
            <span className="list-meta">
              {meta && <span className="list-meta-text">{meta}</span>}
              <TagChips tags={n.tags ?? []} />
            </span>
          )}
        </span>
        {items.length > 0 && (
          <span className="thumb-stack">
            {items.slice(0, 3).map((i) => (
              <Thumb key={i.id} src={i.image_url} alt="" className="thumb-xs" />
            ))}
          </span>
        )}
      </Link>
    )
  }

  return (
    <>
      <TopBar crumbs={data ? [{ label: data.room.name, to: `/r/${data.room.id}` }] : []} />
      <main className="page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {data && (
          <>
            <section className="room-header">
              <button
                type="button"
                className={`room-icon lg icon-trigger ${pickingIcon ? 'open' : ''}`}
                onClick={() => setPickingIcon((v) => !v)}
                aria-label="Simgeyi değiştir"
                aria-expanded={pickingIcon}
              >
                <RoomIcon name={data.room.icon} size={26} />
              </button>
              <div className="room-header-text">
                <InlineText
                  as="h1"
                  className="title"
                  value={data.room.name}
                  placeholder="Oda adı"
                  required
                  maxLength={80}
                  onSave={(name) => updateRoom({ name })}
                />
                <p className="subtitle">
                  {done} / {data.needs.length} ihtiyaç tamamlandı
                </p>
              </div>
            </section>
            {pickingIcon && (
              <div className="icon-grid icon-picker" role="radiogroup" aria-label="Simge">
                {Object.keys(ROOM_ICONS).map((key) => (
                  <button
                    type="button"
                    key={key}
                    role="radio"
                    aria-checked={data.room.icon === key}
                    aria-label={key}
                    className={data.room.icon === key ? 'icon-choice selected' : 'icon-choice'}
                    onClick={async () => {
                      setPickingIcon(false)
                      await updateRoom({ icon: key })
                    }}
                  >
                    <RoomIcon name={key} size={20} />
                  </button>
                ))}
              </div>
            )}
            <Progress value={done} total={data.needs.length} />
            <dl className="stats room-stats">
              <div className="stat">
                <dt>Oda maliyeti</dt>
                <dd className="tnum">{formatPrice(priceOf('bought') + priceOf('chosen')) || '₺0'}</dd>
              </div>
              <div className="stat">
                <dt>Harcanan</dt>
                <dd className="tnum">{formatPrice(priceOf('bought')) || '₺0'}</dd>
              </div>
              <div className="stat">
                <dt>Alınacak</dt>
                <dd className="tnum">{formatPrice(priceOf('chosen')) || '₺0'}</dd>
              </div>
            </dl>
            <InlineText
              multiline
              className="notes"
              value={data.room.notes ?? ''}
              placeholder="Not ekle: ölçüler, renk paleti, bütçe"
              maxLength={5000}
              onSave={(notes) => updateRoom({ notes })}
            />

            <form className="quick-add" onSubmit={addNeed}>
              <Plus size={18} className="quick-add-icon" aria-hidden />
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="İhtiyaç ekle, ör. Ayna"
                maxLength={120}
                aria-label="Yeni ihtiyaç"
              />
              {title.trim() && (
                <button className="btn primary sm" disabled={busy}>
                  Ekle
                </button>
              )}
            </form>

            {roomTags.length > 0 && (
              <div className="collection-toolbar list-toolbar">
                <TagFilter value={tagFilter} options={roomTags} onChange={setTagFilter} />
                {tagFilter && (
                  <span className="fineprint tnum filter-summary">
                    <span>{shownNeeds.length} ihtiyaç</span>
                  </span>
                )}
              </div>
            )}

            {tagFilter ? (
              // filtered view: plain list, since reordering a subset would scramble the full order
              <ul className="list">
                {shownNeeds.map((n) => (
                  <li key={n.id}>{needRow(n)}</li>
                ))}
              </ul>
            ) : (
              <SortableList items={needs} layout="list" onReorder={reorder}>
                <ul className="list">
                  {needs.map((n) => (
                    <SortableItem key={n.id} id={n.id} as="li">
                      {needRow(n)}
                    </SortableItem>
                  ))}
                </ul>
              </SortableList>
            )}
          </>
        )}
      </main>
      {menu.element}
    </>
  )
}
