import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Circle, CircleCheck, ClipboardList, Copy, Heart, HeartOff, PackageCheck, Pencil, Plus, Search, Undo2, X } from 'lucide-react'
import { api, DATA_CHANGED, type Item, type Plan } from '../api'
import { useContextMenu } from '../components/ContextMenu'
import { PlanEditor } from '../components/Plans'
import { browseState } from '../components/SiblingNav'
import { AddItemSheet, EditItemSheet } from '../components/AddItem'
import { Progress, Thumb, TopBar } from '../components/ui'
import { formatPrice } from '../format'
import { RoomIcon } from '../icons'
import { entryState, Link } from '../router'
import { currentSnapshot } from '../sync'
import type { Snapshot } from '../snapshot'

type Filter = 'missing' | 'all'

const norm = (s: string) => s.toLocaleLowerCase('tr-TR')

/** The latest on-device snapshot, refreshed whenever new data arrives. */
function useSnapshot() {
  const [snap, setSnap] = useState(currentSnapshot)
  useEffect(() => {
    const onChange = () => setSnap(currentSnapshot())
    window.addEventListener(DATA_CHANGED, onChange)
    return () => window.removeEventListener(DATA_CHANGED, onChange)
  }, [])
  return snap
}

/** A candidate's photos (stored as a JSON list), falling back to its cover. */
const photoList = (raw: unknown, cover: string): string[] => {
  try {
    const list = JSON.parse(typeof raw === 'string' ? raw : '[]')
    if (Array.isArray(list) && list.length) return list.map(String)
  } catch {
    /* fall through */
  }
  return cover ? [cover] : []
}
const photoOf = (raw: unknown, cover: string) => photoList(raw, cover)[0] ?? ''

/** Rooms with their needs, every need with its candidates, from the on-device copy. */
function useModel(snap: Snapshot | null) {
  return useMemo(() => {
    if (!snap) return null
    const rooms = [...snap.rooms].sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
    const needs = [...snap.needs].sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
    const live = snap.items.filter((i) => i.status !== 'rejected')
    // which needs each candidate is in: the one it is listed under, and the others
    const needsOf = new Map<string, string[]>()
    for (const i of live) needsOf.set(i.id, [i.need_id])
    for (const r of snap.item_needs ?? []) needsOf.get(r.item_id)?.push(r.need_id)
    const itemsOf = new Map<string, typeof live>()
    for (const i of live) for (const n of needsOf.get(i.id) ?? []) itemsOf.set(n, [...(itemsOf.get(n) ?? []), i])
    const needById = new Map(needs.map((n) => [n.id, n]))
    return { rooms, needs, itemsOf, needsOf, needById, liveIds: new Set(live.map((i) => i.id)) }
  }, [snap])
}

/**
 * Builds a plan need by need: the needs on one side (a ✓ when the plan covers them), the chosen
 * need's candidates as cards on the other; tapping a card puts it in or takes it out of the plan.
 * This is the plan's own page: copy, rename and delete live here too, and the bar at the bottom
 * shows what it costs and how many required needs it covers.
 */
export function PlanBuilder({ id }: { id: string }) {
  const snap = useSnapshot()
  const model = useModel(snap)
  const plan = snap?.plans?.find((p) => p.id === id)
  // where the page was (need, filter, search) lives in this history entry, so coming back from a
  // candidate or any other link lands on the same spot instead of the first need
  const [saved] = useState(() => (entryState().plan ?? {}) as { n?: string; filter?: Filter; query?: string })
  const [filter, setFilter] = useState<Filter>(saved.filter === 'missing' ? 'missing' : 'all')
  // search across needs (and their rooms) and candidates (name, store)
  const [query, setQuery] = useState(saved.query ?? '')
  const searchRef = useRef<HTMLInputElement>(null)
  const q = norm(query.trim())
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [loaded, setLoaded] = useState(false)
  const [current, setCurrent] = useState<string>(() => saved.n ?? new URLSearchParams(location.search).get('n') ?? '')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<'edit' | 'copy' | null>(null)
  const [editingItem, setEditingItem] = useState<string | null>(null)
  const menu = useContextMenu()
  const busy = useRef(new Set<string>())
  // rooms folded shut in the needs list, remembered per plan on this device
  const closedKey = `hd_plan_rooms_closed_${id}`
  const [closed, setClosed] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(closedKey) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  const toggleRoom = (roomId: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(roomId)) next.delete(roomId)
      else next.add(roomId)
      try {
        localStorage.setItem(closedKey, JSON.stringify([...next]))
      } catch {
        /* storage unavailable */
      }
      return next
    })
  const stripRef = useRef<HTMLDivElement>(null)

  // the plan's candidates, as the server has them (pending taps stay as they are)
  useEffect(() => {
    if (!snap) return
    setPicked((prev) => {
      const next = new Set((snap.plan_items ?? []).filter((r) => r.plan_id === id).map((r) => r.item_id))
      for (const itemId of busy.current) if (prev.has(itemId)) next.add(itemId)
      else next.delete(itemId)
      return next
    })
    setLoaded(true)
  }, [snap, id])

  const covered = useMemo(() => {
    const set = new Set<string>()
    if (!model) return set
    for (const itemId of picked) if (model.liveIds.has(itemId)) for (const n of model.needsOf.get(itemId) ?? []) set.add(n)
    return set
  }, [picked, model])

  const isOpen = (n: { id: string; status: string; required?: number }) => n.required !== 0 && n.status !== 'done' && !covered.has(n.id)
  const needMatches = (n: { title: string; room_id: string }) =>
    !q || norm(n.title).includes(q) || norm(model?.rooms.find((r) => r.id === n.room_id)?.name ?? '').includes(q)
  const itemMatches = (i: { title: string; store?: unknown }) =>
    !q || norm(i.title).includes(q) || norm(String(i.store ?? '')).includes(q)
  const shown = useMemo(
    () =>
      model
        ? model.needs
            .filter((n) => filter === 'all' || isOpen(n))
            .filter((n) => needMatches(n) || (model.itemsOf.get(n.id) ?? []).some(itemMatches))
        : [],
    [model, filter, covered, q],
  )
  const ordered = useMemo(
    () => (model ? model.rooms.flatMap((r) => shown.filter((n) => n.room_id === r.id)) : []),
    [model, shown],
  )

  // start on the asked need, else the first one in the list
  useEffect(() => {
    if (!model || !loaded) return
    // while searching, stay on a need the search shows
    if (q ? ordered.some((n) => n.id === current) : current && model.needById.has(current)) return
    if (ordered[0]) setCurrent(ordered[0].id)
  }, [model, loaded, ordered, current, q])

  // remember the spot in this history entry (and the need in the URL, so a reload keeps it too)
  useEffect(() => {
    if (!current) return
    const url = `${location.pathname}?n=${encodeURIComponent(current)}`
    history.replaceState({ ...entryState(), plan: { n: current, filter, query } }, '', url)
  }, [current, filter, query])

  // keep the chosen need (and on phones its room) in view
  const mobileRef = useRef<HTMLDivElement>(null)
  const itemsRef = useRef<HTMLElement>(null)
  useEffect(() => {
    stripRef.current?.querySelector<HTMLElement>('.builder-need.on')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    for (const el of mobileRef.current?.querySelectorAll<HTMLElement>('.builder-room-tab.on, .builder-need.on') ?? [])
      el.scrollIntoView({ block: 'nearest', inline: 'center' })
    setFocus('')
  }, [current])

  // keyboard (wide screens): ↑/↓ needs, ←/→ candidates, space puts the highlighted one in or out, enter opens it
  // the highlighted candidate, by id so it stays on the same card when the order changes
  const [focus, setFocus] = useState('')
  const [kbActive, setKbActive] = useState(false)
  const kbActiveRef = useRef(false)
  kbActiveRef.current = kbActive
  const keys = useRef<{
    needs: string[]
    allNeeds: string[]
    current: string
    cards: string[]
    focus: string
    toggle: (itemId: string) => void
  } | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current
      const el = e.target as HTMLElement | null
      if (!k || e.metaKey || e.ctrlKey || e.altKey) return
      if (el?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('.sheet-backdrop, .menu-layer')) return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
        return
      }
      const step = (list: string[], from: string, by: number) => list[(list.indexOf(from) + by + list.length) % list.length]
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!k.needs.length) return
        e.preventDefault()
        setKbActive(true)
        setCurrent(step(k.needs, k.current, e.key === 'ArrowDown' ? 1 : -1))
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (!k.cards.length) return
        e.preventDefault()
        setKbActive(true)
        const at = k.cards.indexOf(k.focus)
        const by = e.key === 'ArrowRight' ? 1 : -1
        setFocus(at < 0 ? k.cards[by > 0 ? 0 : k.cards.length - 1] : k.cards[(at + by + k.cards.length) % k.cards.length])
      } else if (e.key === ' ' && k.cards.length) {
        e.preventDefault()
        setKbActive(true)
        const target = k.cards.includes(k.focus) ? k.focus : k.cards[0]
        setFocus(target)
        k.toggle(target)
      } else if (e.key === 'Enter' && kbActiveRef.current && k.cards.length) {
        e.preventDefault()
        document.querySelector<HTMLAnchorElement>('.builder-card.kb .builder-card-link')?.click()
      }
    }
    // the highlight is for the keyboard only; touching or clicking hides it again
    const onPointer = () => setKbActive(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [])
  // phones: a sideways swipe over the candidates moves to the previous or next need
  useEffect(() => {
    const el = itemsRef.current
    if (!el) return
    let x0 = 0
    let y0 = 0
    let tracking = false
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      tracking = e.touches.length === 1 && t.clientX > 24 && t.clientX < window.innerWidth - 24
      x0 = t.clientX
      y0 = t.clientY
    }
    const onEnd = (e: TouchEvent) => {
      if (!tracking) return
      tracking = false
      const t = e.changedTouches[0]
      const dx = t.clientX - x0
      const dy = t.clientY - y0
      const k = keys.current
      if (!k || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || !k.allNeeds.length) return
      const at = k.allNeeds.indexOf(k.current)
      const next = k.allNeeds[(at + (dx < 0 ? 1 : -1) + k.allNeeds.length) % k.allNeeds.length]
      if (next) setCurrent(next)
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchend', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchend', onEnd)
    }
  }, [loaded])

  // the highlighted card stays in view
  useEffect(() => {
    if (kbActive) document.querySelector('.builder-card.kb')?.scrollIntoView({ block: 'nearest' })
  }, [focus, kbActive, current])

  if (!snap || !model) return <TopBar />
  if (!plan) {
    return (
      <>
        <TopBar />
        <main className="page">
          <p className="collection-empty">Plan bulunamadı.</p>
        </main>
      </>
    )
  }

  const need = model.needById.get(current)
  const room = need && model.rooms.find((r) => r.id === need.room_id)
  // the plan's picks for this need come first
  const candidates = need
    ? [...(model.itemsOf.get(need.id) ?? [])]
        // a search that matched candidates (not the need itself) shows just those
        .filter((i) => needMatches(need) || itemMatches(i))
        .sort((a, b) => Number(picked.has(b.id)) - Number(picked.has(a.id)))
    : []

  const planItems = [...picked].map((i) => snap.items.find((x) => x.id === i)).filter((i) => !!i && i.status !== 'rejected')
  // what each room adds to the plan: a candidate in several needs (a furniture set) is split evenly
  // over them, so a set covering the living room and the bedroom counts in both; those rooms show ≈
  const roomTotals = new Map<string, number>()
  const roughRooms = new Set<string>()
  for (const i of planItems) {
    const rooms = (model.needsOf.get(i!.id) ?? [i!.need_id])
      .map((n) => model.needById.get(n)?.room_id)
      .filter((r): r is string => !!r)
    if (!rooms.length) continue
    const share = ((i!.price ?? 0) * (i!.quantity ?? 1)) / rooms.length
    for (const r of rooms) roomTotals.set(r, (roomTotals.get(r) ?? 0) + share)
    if (new Set(rooms).size > 1) for (const r of rooms) roughRooms.add(r)
  }
  const cost = (list: typeof planItems) => list.reduce((t, i) => t + (i!.price ?? 0) * (i!.quantity ?? 1), 0)
  const total = cost(planItems)
  const spent = cost(planItems.filter((i) => i!.status === 'bought'))
  const bought = planItems.filter((i) => i!.status === 'bought').length
  // opening a candidate steps through the plan's candidates
  const browse = browseState({ label: plan.name, items: planItems.map((i) => ({ id: i!.id, title: i!.title, image_url: i!.image_url })) })
  const required = model.needs.filter((n) => n.required !== 0)
  const done = required.filter((n) => n.status === 'done' || covered.has(n.id)).length

  async function toggle(itemId: string) {
    const on = picked.has(itemId)
    busy.current.add(itemId)
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.delete(itemId)
      else next.add(itemId)
      return next
    })
    try {
      await api(`/plans/${id}/items/${itemId}`, { method: on ? 'DELETE' : 'PUT' })
    } catch (e) {
      alert((e as Error).message)
      setPicked((prev) => {
        const next = new Set(prev)
        if (on) next.add(itemId)
        else next.delete(itemId)
        return next
      })
    } finally {
      busy.current.delete(itemId)
    }
  }

  async function setStatus(itemId: string, status: string) {
    try {
      await api(`/items/${itemId}`, { method: 'PATCH', body: { status } })
    } catch (e) {
      alert((e as Error).message)
    }
  }

  keys.current = {
    needs: ordered.filter((n) => q || !closed.has(n.room_id)).map((n) => n.id),
    allNeeds: ordered.map((n) => n.id),
    current,
    cards: candidates.map((i) => i.id),
    focus,
    toggle,
  }

  return (
    <>
      <TopBar crumbs={[{ label: plan.name, to: `/p/${id}` }]} onEdit={() => setEditing('edit')} />
      <main className="page builder-page">
        <section className="room-header builder-title">
          <span className="room-icon lg">
            <ClipboardList size={26} />
          </span>
          <div className="room-header-text">
            <h1 className="title">{plan.name}</h1>
            <p className="subtitle tnum">
              {bought} / {planItems.length} aday alındı
            </p>
          </div>
          <button type="button" className="btn sm ghost plan-copy" onClick={() => setEditing('copy')}>
            <Copy size={15} />
            Kopyala
          </button>
        </section>
        <Progress value={bought} total={planItems.length} />

        <div className="builder-head">
          <label className="search builder-search">
            <Search size={16} aria-hidden />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuery('')
                  searchRef.current?.blur()
                }
              }}
              placeholder="İhtiyaç ya da aday ara"
              aria-label="Planda ara"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Aramayı temizle">
                <X size={14} strokeWidth={2.5} />
              </button>
            )}
          </label>
          <div className="fact-pills" role="radiogroup" aria-label="Gösterilen ihtiyaçlar">
            <button type="button" role="radio" aria-checked={filter === 'all'} className={`pill ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
              Hepsi
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={filter === 'missing'}
              className={`pill ${filter === 'missing' ? 'on' : ''}`}
              onClick={() => setFilter('missing')}
            >
              Sadece eksikler
            </button>
          </div>
        </div>

        <div className="builder">
          {/* phones: pick a room, then one of its needs; swipe the candidates to move between needs */}
          <div className="builder-mobile" ref={mobileRef}>
            <div className="builder-strip builder-room-strip" role="tablist" aria-label="Odalar">
              {model.rooms.map((r) => {
                const list = shown.filter((n) => n.room_id === r.id)
                if (!list.length) return null
                const done = list.filter((n) => n.status === 'done' || covered.has(n.id)).length
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="tab"
                    aria-selected={need?.room_id === r.id}
                    className={`builder-room-tab ${need?.room_id === r.id ? 'on' : ''}`}
                    onClick={() => setCurrent(list[0].id)}
                  >
                    <RoomIcon name={r.icon} size={14} />
                    {r.name}
                    <span className="tnum">
                      {done}/{list.length}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="builder-strip builder-need-strip" aria-label="İhtiyaçlar">
              {shown
                .filter((n) => n.room_id === need?.room_id)
                .map((n) => {
                  const ok = n.status === 'done' || covered.has(n.id)
                  return (
                    <button
                      key={n.id}
                      type="button"
                      className={`builder-need ${n.id === current ? 'on' : ''} ${ok ? 'ok' : ''} ${n.required === 0 ? 'optional' : ''}`}
                      onClick={() => setCurrent(n.id)}
                    >
                      {ok ? <CircleCheck size={16} strokeWidth={2.25} /> : <Circle size={16} strokeWidth={2} />}
                      <span>{n.title}</span>
                    </button>
                  )
                })}
            </div>
          </div>

          <nav className="builder-needs" ref={stripRef} aria-label="İhtiyaçlar">
            {model.rooms.map((r) => {
              const list = shown.filter((n) => n.room_id === r.id)
              if (!list.length) return null
              return (
                <div key={r.id} className={`builder-room ${closed.has(r.id) && !q ? 'closed' : ''}`}>
                  <button
                    type="button"
                    className="builder-room-head"
                    aria-expanded={!closed.has(r.id)}
                    onClick={() => toggleRoom(r.id)}
                  >
                    <RoomIcon name={r.icon} size={14} />
                    <span className="builder-room-name">{r.name}</span>
                    {!!roomTotals.get(r.id) && (
                      <span className="builder-room-total tnum" title={roughRooms.has(r.id) ? 'Birden fazla odayı kapsayan takımlar odalara bölünerek tahmini hesaplandı' : undefined}>
                        {roughRooms.has(r.id) ? '≈ ' : ''}
                        {formatPrice(Math.round(roomTotals.get(r.id)!))}
                      </span>
                    )}
                    <span className="builder-room-count tnum">
                      {list.filter((n) => n.status === 'done' || covered.has(n.id)).length}/{list.length}
                    </span>
                    <ChevronDown size={15} className="builder-room-chevron" aria-hidden />
                  </button>
                  {list.map((n) => {
                    const ok = n.status === 'done' || covered.has(n.id)
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={`builder-need ${n.id === current ? 'on' : ''} ${ok ? 'ok' : ''} ${n.required === 0 ? 'optional' : ''}`}
                        onClick={() => setCurrent(n.id)}
                      >
                        {ok ? <CircleCheck size={17} strokeWidth={2.25} /> : <Circle size={17} strokeWidth={2} />}
                        <span>{n.title}</span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
            {!shown.length && <p className="empty-note">{q ? 'Eşleşen ihtiyaç ya da aday yok.' : 'Eksik ihtiyaç kalmadı.'}</p>}
          </nav>

          <section className="builder-items" aria-live="polite" ref={itemsRef}>
            {need && (
              <>
                <div className="builder-items-head">
                  <div>
                    {room && (
                      <Link to={`/r/${room.id}`} className="eyebrow builder-room-link">
                        {room.name}
                      </Link>
                    )}
                    <h2>
                      <Link to={`/n/${need.id}`} className="builder-need-link">
                        {need.title}
                      </Link>
                      {need.required === 0 && <span className="builder-optional">opsiyonel</span>}
                    </h2>
                  </div>
                  <button type="button" className="btn sm ghost" onClick={() => setAdding(true)}>
                    <Plus size={15} />
                    Aday ekle
                  </button>
                </div>
                {candidates.length === 0 ? (
                  <button type="button" className="empty-card" onClick={() => setAdding(true)}>
                    <strong>Bu ihtiyacın adayı yok</strong>
                    <span>Aday ekle, sonra buradan plana koy.</span>
                  </button>
                ) : (
                  <div className="builder-cards">
                    {candidates.map((i) => {
                      const on = picked.has(i.id)
                      const others = (model.needsOf.get(i.id) ?? [])
                        .filter((n) => n !== need.id)
                        .map((n) => model.needById.get(n)?.title)
                        .filter(Boolean)
                      return (
                        <div
                          key={i.id}
                          className={`builder-card ${on ? 'on' : ''} ${kbActive && i.id === (focus || candidates[0]?.id) ? 'kb' : ''}`}
                          {...menu.trigger({
                            title: i.title,
                            href: `/i/${i.id}`,
                            actions: [
                              { label: 'Düzenle', icon: Pencil, onSelect: () => setEditingItem(i.id) },
                              i.status === 'favorite'
                                ? { label: 'Favoriden çıkar', icon: HeartOff, onSelect: () => setStatus(i.id, 'candidate') }
                                : { label: 'Favori yap', icon: Heart, onSelect: () => setStatus(i.id, 'favorite') },
                              i.status === 'bought'
                                ? { label: 'Alındı işaretini kaldır', icon: Undo2, onSelect: () => setStatus(i.id, 'candidate') }
                                : { label: 'Alındı olarak işaretle', icon: PackageCheck, onSelect: () => setStatus(i.id, 'bought') },
                            ],
                            deleteLabel: 'Adayı sil',
                            onDelete: async () => {
                              await api(`/items/${i.id}`, { method: 'DELETE' })
                            },
                          })}
                        >
                          <div className="builder-card-image">
                            <Link to={`/i/${i.id}`} state={browse} className="builder-card-link" aria-label={`${i.title} sayfasını aç`}>
                              <Thumb src={photoOf(i.photos, i.image_url)} alt="" />
                            </Link>
                            <button
                              type="button"
                              className="builder-card-check"
                              aria-pressed={on}
                              aria-label={on ? 'Plandan çıkar' : 'Plana ekle'}
                              onClick={() => toggle(i.id)}
                            >
                              {on ? <Check size={16} strokeWidth={3} /> : <Plus size={16} strokeWidth={2.5} />}
                            </button>
                            {i.status === 'bought' && <span className="builder-card-bought">Alındı</span>}
                            {i.status === 'favorite' && (
                              <span className="builder-card-fav" aria-label="Favori">
                                <Heart size={13} fill="currentColor" />
                              </span>
                            )}
                          </div>
                          <Link to={`/i/${i.id}`} state={browse} className="builder-card-text">
                            <span className="builder-card-title">{i.title}</span>
                            {!!others.length && <span className="builder-card-also">+ {others.join(', ')}</span>}
                            <span className="builder-card-price tnum">
                              {formatPrice((i.price ?? 0) * (i.quantity ?? 1)) || 'Fiyat yok'}
                            </span>
                          </Link>
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </main>

      <div className="builder-bar">
        <div className="builder-bar-inner">
          <span className="builder-bar-figure">
            <small>Toplam</small>
            <span className="tnum">{formatPrice(total) || '₺0'}</span>
          </span>
          <span className="builder-bar-figure">
            <small>Kalan</small>
            <span className="tnum">{formatPrice(total - spent) || '₺0'}</span>
          </span>
          <span className="builder-bar-progress tnum">
            {done} / {required.length} zorunlu ihtiyaç tamam
          </span>
        </div>
      </div>

      {adding && need && <AddItemSheet needIds={[need.id]} onClose={() => setAdding(false)} onAdded={() => {}} />}
      {menu.element}
      {editingItem &&
        (() => {
          const raw = snap.items.find((x) => x.id === editingItem)
          if (!raw) return null
          const item = { ...raw, photos: photoList(raw.photos, raw.image_url) } as unknown as Item
          return (
            <EditItemSheet item={item} needIds={model.needsOf.get(item.id) ?? [item.need_id]} onClose={() => setEditingItem(null)} />
          )
        })()}
      {editing && (
        <PlanEditor
          plan={editing === 'edit' ? (plan as unknown as Plan) : undefined}
          copyFrom={editing === 'copy' ? (plan as unknown as Plan) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
