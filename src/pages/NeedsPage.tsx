import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { api, useData, type Need, type Room } from '../api'
import { ErrorBox, Loading, TopBar } from '../components/ui'
import { NEED_STATUS, RoomIcon } from '../icons'
import { Link } from '../router'
import { RoomEditor } from './Dashboard'

type Data = { rooms: Pick<Room, 'id' | 'name' | 'icon'>[]; needs: (Need & { item_count: number })[] }

/** "+ İhtiyaç ekle" under a room: a text button that turns into an input. */
function AddNeed({ roomId, onAdded }: { roomId: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      await api(`/rooms/${roomId}/needs`, { method: 'POST', body: { title } })
      setTitle('')
      onAdded()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <button type="button" className="fact-add needs-add" onClick={() => setOpen(true)}>
        <Plus size={14} strokeWidth={2.25} />
        İhtiyaç ekle
      </button>
    )
  return (
    <form className="quick-add needs-quick-add" onSubmit={submit}>
      <Plus size={18} className="quick-add-icon" aria-hidden />
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => !title.trim() && setOpen(false)}
        placeholder="ör. Ayna"
        maxLength={120}
        aria-label="Yeni ihtiyaç"
      />
      {title.trim() && (
        <button className="btn primary sm" disabled={busy}>
          Ekle
        </button>
      )}
    </form>
  )
}

/**
 * Every need, room by room, marked required or optional. Required needs are what a plan has to
 * cover; optional ones never show up as missing.
 */
export function NeedsPage() {
  const { data, error, reload } = useData<Data>('/needs')
  const [addingRoom, setAddingRoom] = useState(false)

  async function setRequired(n: Need, required: boolean) {
    await api(`/needs/${n.id}`, { method: 'PATCH', body: { required } })
    reload()
  }

  const required = data?.needs.filter((n) => n.required !== 0).length ?? 0
  const optional = (data?.needs.length ?? 0) - required

  return (
    <>
      <TopBar crumbs={[{ label: 'İhtiyaç listesi', to: '/ihtiyaclar' }]} />
      <main className="page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {data && (
          <>
            <h1 className="title">İhtiyaç listesi</h1>
            <p className="subtitle tnum">
              {required} zorunlu · {optional} opsiyonel
            </p>

            {data.rooms.map((r) => {
              const needs = data.needs.filter((n) => n.room_id === r.id)
              return (
                <section key={r.id} className="needs-room">
                  <Link to={`/r/${r.id}`} className="group-head">
                    <span className="room-icon sm">
                      <RoomIcon name={r.icon} size={16} />
                    </span>
                    <h2>{r.name}</h2>
                    <span className="count">{needs.length}</span>
                  </Link>
                  <ul className="list">
                    {needs.map((n) => {
                      const st = NEED_STATUS[n.status]
                      const Icon = st.icon
                      const isRequired = n.required !== 0
                      return (
                        <li key={n.id} className={`needs-row ${isRequired ? '' : 'optional'}`}>
                          <span className={`status-icon need-${n.status}`} title={st.label}>
                            <Icon size={18} strokeWidth={2} />
                          </span>
                          <Link to={`/n/${n.id}`} className="list-main">
                            <span className="list-title">{n.title}</span>
                            <span className="list-meta">
                              <span className="list-meta-text">{n.item_count ? `${n.item_count} aday` : 'Aday yok'}</span>
                            </span>
                          </Link>
                          <div className="fact-pills" role="radiogroup" aria-label={`${n.title}: zorunlu mu`}>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={isRequired}
                              className={`pill ${isRequired ? 'on' : ''}`}
                              onClick={() => !isRequired && setRequired(n, true)}
                            >
                              Zorunlu
                            </button>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={!isRequired}
                              className={`pill pill-candidate ${!isRequired ? 'on' : ''}`}
                              onClick={() => isRequired && setRequired(n, false)}
                            >
                              Opsiyonel
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  <AddNeed roomId={r.id} onAdded={reload} />
                </section>
              )
            })}

            <button type="button" className="fact-add needs-add-room" onClick={() => setAddingRoom(true)}>
              <Plus size={14} strokeWidth={2.25} />
              Oda ekle
            </button>
          </>
        )}
      </main>
      {addingRoom && <RoomEditor onClose={() => setAddingRoom(false)} onSaved={reload} />}
    </>
  )
}
