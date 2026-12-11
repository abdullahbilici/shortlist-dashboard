import { useMemo, useState } from 'react'
import { Check, Plus, Search, X } from 'lucide-react'
import { api } from '../api'
import { currentSnapshot } from '../sync'
import { RoomIcon } from '../icons'
import { Link } from '../router'
import { Sheet } from './ui'

export type CoveredNeed = { id: string; title: string; room_id: string; room_name: string }

const norm = (s: string) => s.toLocaleLowerCase('tr-TR')

/** Every need, by room, for picking the ones a candidate also covers. */
function NeedPicker({
  ownNeedId,
  selected,
  onClose,
  onSave,
}: {
  ownNeedId: string
  selected: string[]
  onClose: () => void
  onSave: (ids: string[]) => Promise<void>
}) {
  const [picked, setPicked] = useState(() => new Set(selected))
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const rooms = useMemo(() => {
    const snap = currentSnapshot()
    if (!snap) return []
    const q = norm(query.trim())
    return [...snap.rooms]
      .sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
      .map((r) => ({
        room: r,
        needs: snap.needs
          .filter((n) => n.room_id === r.id && n.id !== ownNeedId)
          .filter((n) => !q || norm(n.title).includes(q) || norm(r.name).includes(q))
          .sort((a, b) => a.sort - b.sort || a.created_at - b.created_at),
      }))
      .filter((g) => g.needs.length)
  }, [query, ownNeedId])

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <Sheet title="Karşıladığı ihtiyaçlar" onClose={onClose}>
      <div className="need-picker">
        <label className="search">
          <Search size={16} aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="İhtiyaç ya da oda ara" aria-label="Ara" />
        </label>
        <div className="need-picker-list">
          {rooms.map(({ room, needs }) => (
            <div key={room.id} className="need-picker-room">
              <h3 className="missing-room-name">
                <RoomIcon name={room.icon} size={14} />
                {room.name}
              </h3>
              {needs.map((n) => {
                const on = picked.has(n.id)
                return (
                  <button
                    key={n.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    className={`need-pick ${on ? 'on' : ''}`}
                    onClick={() => toggle(n.id)}
                  >
                    <span className="need-pick-box">{on && <Check size={14} strokeWidth={3} />}</span>
                    {n.title}
                  </button>
                )
              })}
            </div>
          ))}
          {!rooms.length && <p className="empty-note">Eşleşen ihtiyaç yok.</p>}
        </div>
        <div className="form-actions">
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onSave([...picked])
                onClose()
              } catch (e) {
                alert((e as Error).message)
                setBusy(false)
              }
            }}
          >
            {busy ? 'Kaydediliyor' : `Kaydet${picked.size ? ` (${picked.size})` : ''}`}
          </button>
        </div>
      </div>
    </Sheet>
  )
}

/**
 * The needs a candidate covers: the one it is listed under, plus any others (a set covering the
 * sofa, the dining table, the chairs). In a plan it fills all of them.
 */
export function CoveredNeeds({
  itemId,
  own,
  covers,
  onChange,
}: {
  itemId: string
  own: { id: string; title: string }
  covers: CoveredNeed[]
  onChange: () => void
}) {
  const [picking, setPicking] = useState(false)
  const save = async (ids: string[]) => {
    await api(`/items/${itemId}/needs`, { method: 'PUT', body: { need_ids: ids } })
    onChange()
  }
  return (
    <div className="fact">
      <dt>İhtiyaçlar</dt>
      <dd className="fact-links">
        <Link to={`/n/${own.id}`} className="fact-link">
          {own.title}
        </Link>
        {covers.map((n) => (
          <span key={n.id} className="fact-link-wrap">
            <Link to={`/n/${n.id}`} className="fact-link" title={`${n.room_name} · ${n.title}`}>
              {n.title}
            </Link>
            <button
              type="button"
              className="fact-x"
              aria-label={`${n.title} çıkar`}
              onClick={() => save(covers.filter((c) => c.id !== n.id).map((c) => c.id))}
            >
              <X size={12} strokeWidth={2.5} />
            </button>
          </span>
        ))}
        <button type="button" className="fact-add" onClick={() => setPicking(true)}>
          <Plus size={13} strokeWidth={2.25} />
          Ekle
        </button>
      </dd>
      {picking && (
        <NeedPicker ownNeedId={own.id} selected={covers.map((c) => c.id)} onClose={() => setPicking(false)} onSave={save} />
      )}
    </div>
  )
}
