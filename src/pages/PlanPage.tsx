import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ClipboardList, Copy } from 'lucide-react'
import { api, useData, type ItemWithContext, type Plan } from '../api'
import { ErrorBox, Loading, Progress, TopBar } from '../components/ui'
import { ItemCollection, usePref, VIEW_MODES, ViewToggle } from '../components/ItemViews'
import { useContextMenu } from '../components/ContextMenu'
import { PlanEditor } from '../components/Plans'
import { formatPrice, lineTotal } from '../format'
import { RoomIcon } from '../icons'
import { Link } from '../router'
import { TagChips } from '../components/Tags'

type Group = { id: string; name: string; icon: string; items: ItemWithContext[]; total: number }

/** A need the plan has no candidate for yet. */
type MissingNeed = {
  id: string
  title: string
  room_id: string
  room_name: string
  room_icon: string
  item_count: number
  tags: string[]
}

/** Stored in the same set as the closed rooms, but means the opposite: this section starts closed. */
const MISSING_OPEN = 'missing-open'

/** Needs this plan leaves open, by room; each opens the need to pick a candidate. */
function MissingNeeds({ needs, open, onToggle }: { needs: MissingNeed[]; open: boolean; onToggle: () => void }) {
  const rooms: { id: string; name: string; icon: string; needs: MissingNeed[] }[] = []
  for (const n of needs) {
    if (rooms[rooms.length - 1]?.id !== n.room_id) rooms.push({ id: n.room_id, name: n.room_name, icon: n.room_icon, needs: [] })
    rooms[rooms.length - 1].needs.push(n)
  }
  return (
    <section className={`missing-needs plan-group ${open ? '' : 'closed'}`}>
      <button type="button" className="group-head group-toggle missing-head" aria-expanded={open} onClick={onToggle}>
        <h2>Eksik ihtiyaçlar</h2>
        <span className="count">{needs.length}</span>
        <ChevronDown size={18} className="group-chevron" aria-hidden />
      </button>
      {open &&
        (needs.length === 0 ? (
          <p className="empty-note">Bu plan bütün ihtiyaçları karşılıyor.</p>
        ) : (
          rooms.map((r) => (
            <div key={r.id} className="missing-room">
              <h3 className="missing-room-name">
                <RoomIcon name={r.icon} size={14} />
                {r.name}
              </h3>
              <ul className="list">
                {r.needs.map((n) => (
                  <li key={n.id}>
                    <Link to={`/n/${n.id}`} className="list-row missing-row">
                      <span className="list-main">
                        <span className="list-title">{n.title}</span>
                        <span className="list-meta">
                          <span className="list-meta-text">{n.item_count ? `${n.item_count} aday` : 'Aday yok'}</span>
                          <TagChips tags={n.tags} />
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        ))}
    </section>
  )
}

/** Rooms folded shut on this plan's page, remembered on the device. */
function useClosedRooms(planId: string) {
  const key = `hd_plan_closed_${planId}`
  const [closed, setClosed] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...closed]))
    } catch {
      /* storage unavailable */
    }
  }, [key, closed])
  const toggle = (roomId: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(roomId)) next.delete(roomId)
      else next.add(roomId)
      return next
    })
  return { closed, toggle, setClosed }
}

/** One plan: what it costs, and its candidates grouped by room, like the all-candidates screen. */
export function PlanPage({ id }: { id: string }) {
  const { data, error, reload } = useData<{ plan: Plan; items: ItemWithContext[]; missing?: MissingNeed[] }>(
    `/plans/${id}`,
  )
  const [view, setView] = usePref('hd_view_plan', 'list', VIEW_MODES)
  const [editing, setEditing] = useState<'edit' | 'copy' | null>(null)
  const menu = useContextMenu()
  const { closed, toggle, setClosed } = useClosedRooms(id)

  const groups = useMemo(() => {
    const out: Group[] = []
    for (const raw of data?.items ?? []) {
      // everything here is chosen; show what was set by hand (favorite, bought) instead
      const it = raw.status === 'chosen' ? { ...raw, status: raw.base_status ?? 'candidate' } : raw
      if (out[out.length - 1]?.id !== it.room_id)
        out.push({ id: it.room_id, name: it.room_name, icon: it.room_icon, items: [], total: 0 })
      const g = out[out.length - 1]
      g.items.push(it)
      g.total += lineTotal(it) ?? 0
    }
    return out
  }, [data])

  const anyRoomClosed = groups.some((g) => closed.has(g.id))

  // opening a candidate steps through the whole plan in this order, closed rooms included
  const browse = useMemo(
    () => ({ label: data?.plan.name ?? '', items: groups.flatMap((g) => g.items) }),
    [data, groups],
  )

  const itemMenu = (it: { id: string; title: string }) =>
    menu.trigger({
      title: it.title,
      href: `/i/${it.id}`,
      deleteLabel: 'Plandan çıkar',
      onDelete: async () => {
        await api(`/plans/${id}/items/${it.id}`, { method: 'DELETE' })
        await reload()
      },
    })

  const plan = data?.plan
  const total = plan?.total ?? 0
  const spent = plan?.spent_total ?? 0

  return (
    <>
      <TopBar
        crumbs={plan ? [{ label: plan.name, to: `/p/${plan.id}` }] : []}
        onEdit={plan ? () => setEditing('edit') : undefined}
      />
      <main className="page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {plan && (
          <>
            <section className="room-header">
              <span className="room-icon lg">
                <ClipboardList size={26} />
              </span>
              <div className="room-header-text">
                <h1 className="title">{plan.name}</h1>
                <p className="subtitle tnum">
                  {plan.bought_count ?? 0} / {plan.item_count ?? 0} aday alındı
                </p>
              </div>
              <button type="button" className="btn sm ghost plan-copy" onClick={() => setEditing('copy')}>
                <Copy size={15} />
                Kopyala
              </button>
            </section>

            <Progress value={plan.bought_count ?? 0} total={plan.item_count ?? 0} />
            <dl className="stats plan-stats">
              <div className="stat">
                <dt>Toplam</dt>
                <dd className="tnum">{formatPrice(total) || '₺0'}</dd>
              </div>
              <div className="stat">
                <dt>Alındı</dt>
                <dd className="tnum">{formatPrice(spent) || '₺0'}</dd>
              </div>
              <div className="stat">
                <dt>Kalan</dt>
                <dd className="tnum">{formatPrice(total - spent) || '₺0'}</dd>
              </div>
            </dl>

            {groups.length === 0 ? (
              <p className="collection-empty">
                Bu planda henüz aday yok. Bir adayın sayfasındaki Planlar bölümünden ekleyebilirsin.
              </p>
            ) : (
              <>
                <div className="collection-toolbar plan-toolbar">
                  <button
                    type="button"
                    className="sort-control"
                    onClick={() =>
                      setClosed(
                        anyRoomClosed
                          ? new Set([...closed].filter((k) => k === MISSING_OPEN))
                          : new Set(groups.map((g) => g.id)),
                      )
                    }
                  >
                    {anyRoomClosed ? 'Tümünü aç' : 'Tümünü kapat'}
                  </button>
                  <ViewToggle value={view} onChange={setView} />
                </div>
                {groups.map((g) => {
                  const open = !closed.has(g.id)
                  return (
                    <section key={g.id} className={`product-group plan-group ${open ? '' : 'closed'}`}>
                      <button
                        type="button"
                        className="group-head group-toggle"
                        aria-expanded={open}
                        onClick={() => toggle(g.id)}
                      >
                        <span className="room-icon sm">
                          <RoomIcon name={g.icon} size={16} />
                        </span>
                        <h2>{g.name}</h2>
                        <span className="count">{g.items.length}</span>
                        <span className="group-total tnum">{formatPrice(g.total) || '₺0'}</span>
                        <ChevronDown size={18} className="group-chevron" aria-hidden />
                      </button>
                      {open && <ItemCollection items={g.items} view={view} showContext="need" menu={itemMenu} browse={browse} />}
                    </section>
                  )
                })}
              </>
            )}

            <MissingNeeds
              needs={data.missing ?? []}
              open={closed.has(MISSING_OPEN)}
              onToggle={() => toggle(MISSING_OPEN)}
            />
          </>
        )}
      </main>
      {menu.element}
      {plan && editing && (
        <PlanEditor
          plan={editing === 'edit' ? plan : undefined}
          copyFrom={editing === 'copy' ? plan : undefined}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
    </>
  )
}
