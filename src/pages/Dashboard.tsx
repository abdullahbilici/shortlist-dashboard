import { useState } from 'react'
import { PlanGrid } from '../components/Plans'
import { ArrowRight, Plus } from 'lucide-react'
import { api, useData, type Room } from '../api'
import { ErrorBox, Loading, Progress, Sheet, TopBar } from '../components/ui'
import { SimpleForm } from '../components/SimpleForm'
import { ROOM_ICONS, RoomIcon } from '../icons'
import { Link, navigate } from '../router'
import { SortableItem, SortableList, useOrderedList } from '../components/Sortable'
import { useContextMenu } from '../components/ContextMenu'
import { ActivityBell } from '../components/ActivityPanel'
import { AddItemSheet } from '../components/AddItem'

export function RoomEditor({ room, onClose, onSaved }: { room?: Room; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(room?.name ?? '')
  const [icon, setIcon] = useState(room?.icon ?? 'package')

  return (
    <Sheet title={room ? 'Odayı düzenle' : 'Yeni oda'} onClose={onClose}>
      <SimpleForm
        submitLabel={room ? 'Kaydet' : 'Oda ekle'}
        canSubmit={name.trim().length > 0}
        onSubmit={async () => {
          if (room) {
            await api(`/rooms/${room.id}`, { method: 'PATCH', body: { name, icon } })
            onSaved()
          } else {
            const { room: created } = await api<{ room: Room }>('/rooms', { method: 'POST', body: { name, icon } })
            navigate(`/r/${created.id}`)
          }
        }}
        onDelete={
          room
            ? async () => {
                await api(`/rooms/${room.id}`, { method: 'DELETE' })
                navigate('/', true)
              }
            : undefined
        }
        deleteConfirm="Oda ve içindekiler silinsin mi? Tekrar dokun"
      >
        <label className="field">
          <span>Oda adı</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ör. Misafir odası"
            maxLength={80}
          />
        </label>
        <div className="field">
          <span>Simge</span>
          <div className="icon-grid" role="radiogroup" aria-label="Simge">
            {Object.keys(ROOM_ICONS).map((key) => (
              <button
                type="button"
                key={key}
                role="radio"
                aria-checked={icon === key}
                aria-label={key}
                className={icon === key ? 'icon-choice selected' : 'icon-choice'}
                onClick={() => setIcon(key)}
              >
                <RoomIcon name={key} size={20} />
              </button>
            ))}
          </div>
        </div>
      </SimpleForm>
    </Sheet>
  )
}

export function Dashboard() {
  const { data, error, reload } = useData<{ rooms: Room[] }>('/rooms')
  const [adding, setAdding] = useState(false)
  const [addingItem, setAddingItem] = useState(false)
  const menu = useContextMenu()

  const [rooms, setRooms] = useOrderedList(data?.rooms)

  async function reorder(next: Room[]) {
    setRooms(next)
    await api('/rooms/order', { method: 'PUT', body: { ids: next.map((r) => r.id) } }).catch((e) => alert(e.message))
  }

  return (
    <>
      <TopBar
        actions={
          <>
            <button type="button" className="btn primary sm topbar-add" onClick={() => setAddingItem(true)}>
              <Plus size={16} />
              Aday ekle
            </button>
            <ActivityBell />
          </>
        }
      />
      <main className="page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {data && (
          <>
            <div className="section-head first">
              <h2>Odalar</h2>
              <span className="section-links">
                <Link to="/ihtiyaclar" className="section-link">
                  İhtiyaç listesi
                  <ArrowRight size={15} />
                </Link>
                <Link to="/urunler" className="section-link">
                  Tüm adaylar
                  <ArrowRight size={15} />
                </Link>
              </span>
            </div>
            <SortableList items={rooms} layout="grid" onReorder={reorder}>
              <div className="room-grid">
                {rooms.map((r) => (
                  <SortableItem key={r.id} id={r.id}>
                    <Link
                    to={`/r/${r.id}`}
                    className="room-card"
                    {...menu.trigger({
                      title: r.name,
                      href: `/r/${r.id}`,
                      deleteLabel: 'Odayı sil',
                      onDelete: async () => {
                        await api(`/rooms/${r.id}`, { method: 'DELETE' })
                        await reload()
                      },
                    })}
                  >
                      <span className="room-icon">
                        <RoomIcon name={r.icon} size={22} />
                      </span>
                      <span className="room-name">{r.name}</span>
                      <span className="room-meta">
                        <span>
                          {r.done_count ?? 0}/{r.need_count ?? 0} ihtiyaç
                        </span>
                        {!!r.item_count && <span>{r.item_count} aday</span>}
                      </span>
                      <Progress value={r.done_count ?? 0} total={r.need_count ?? 0} />
                    </Link>
                  </SortableItem>
                ))}
                <button className="room-card add-card" onClick={() => setAdding(true)}>
                  <span className="room-icon">
                    <Plus size={22} strokeWidth={1.75} />
                  </span>
                  <span className="room-name">Oda ekle</span>
                </button>
              </div>
            </SortableList>
            <PlanGrid />
          </>
        )}
      </main>
      {menu.element}
      {adding && <RoomEditor onClose={() => setAdding(false)} onSaved={reload} />}
      {addingItem && <AddItemSheet onClose={() => setAddingItem(false)} />}
    </>
  )
}

