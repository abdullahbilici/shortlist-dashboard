import { setCached } from './api'

/**
 * Builds every screen's API response from one snapshot of the raw tables, so all pages can be
 * shown instantly. The shapes and orderings mirror the worker's endpoints; each page still
 * fetches its own endpoint in the background, so any difference is corrected right away.
 */

type Row = Record<string, unknown>
type RoomRow = { id: string; name: string; icon: string; sort: number; created_at: number } & Row
type NeedRow = { id: string; room_id: string; title: string; status: string; sort: number; created_at: number } & Row
type ItemRow = {
  id: string
  need_id: string
  title: string
  image_url: string
  price: number | null
  quantity: number
  status: string
  sort: number
  created_at: number
} & Row
type PostRow = { id: string; item_id: string; created_at: number } & Row
type TagRow = { id: string; name: string; sort: number } & Row
type NeedTagRow = { need_id: string; tag_id: string }
type PlanRow = { id: string; name: string; sort: number; created_at: number } & Row
type PlanItemRow = { plan_id: string; item_id: string }
type ItemNeedRow = { item_id: string; need_id: string; sort?: number }

export type Snapshot = {
  version: number
  rooms: RoomRow[]
  needs: NeedRow[]
  items: ItemRow[]
  posts: PostRow[]
  tags: TagRow[]
  need_tags: NeedTagRow[]
  activity: Row[]
  /** Missing in copies saved before plans existed. */
  plans?: PlanRow[]
  plan_items?: PlanItemRow[]
  /** Extra needs a candidate covers besides its own (sets, bundles). */
  item_needs?: ItemNeedRow[]
}

/**
 * Candidates and needs with "chosen"/"decided" worked out like the worker does: a candidate in any
 * plan reads as chosen (unless bought or rejected), and a need with one as decided.
 */
function withPlans(s: Snapshot): Pick<Snapshot, 'items' | 'needs'> {
  if (!s.plans) return { items: s.items, needs: s.needs }
  const inPlan = new Set((s.plan_items ?? []).map((r) => r.item_id))
  const items = s.items.map((i) => ({
    ...i,
    base_status: i.status,
    status: i.status === 'bought' || i.status === 'rejected' || !inPlan.has(i.id) ? i.status : 'chosen',
  }))
  const extras = groupBy(s.item_needs ?? [], (r) => r.item_id)
  const decided = new Set(
    items
      .filter((i) => i.status === 'chosen')
      .flatMap((i) => [i.need_id, ...(extras.get(i.id) ?? []).map((r) => r.need_id)]),
  )
  const needs = s.needs.map((n) => (n.status !== 'done' && decided.has(n.id) ? { ...n, status: 'decided' } : n))
  return { items, needs }
}

const byName = (a: string, b: string) => a.localeCompare(b, 'tr', { sensitivity: 'base' })
const total = (items: ItemRow[], status: string) =>
  items.filter((i) => i.status === status).reduce((s, i) => s + (i.price ?? 0) * (i.quantity ?? 1), 0)
const itemRank = (status: string) => ({ bought: 0, chosen: 1, favorite: 2, candidate: 3 } as Record<string, number>)[status] ?? 4

function groupBy<T, K>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>()
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r])
  return m
}

export function seedCache(raw: Snapshot) {
  const s: Snapshot = { ...raw, ...withPlans(raw) }
  const rooms = [...s.rooms].sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
  const roomById = new Map(rooms.map((r) => [r.id, r]))
  const needById = new Map(s.needs.map((n) => [n.id, n]))
  const needsByRoom = groupBy(s.needs, (n) => n.room_id)
  // which needs each candidate is in (the one it is listed under, and the others), each with its order
  // there; in a need's own list every member is an equal
  const itemById = new Map(s.items.map((i) => [i.id, i]))
  const memberships = [
    ...s.items.map((i) => ({ item_id: i.id, need_id: i.need_id, sort: i.sort })),
    ...(raw.item_needs ?? []).map((r) => ({ item_id: r.item_id, need_id: r.need_id, sort: r.sort ?? 0 })),
  ]
  /** A need's candidates, each with its order in that need. */
  const itemsByNeed = new Map<string, ItemRow[]>()
  for (const m of memberships) {
    const i = itemById.get(m.item_id)
    if (i) itemsByNeed.set(m.need_id, [...(itemsByNeed.get(m.need_id) ?? []), { ...i, sort: m.sort }])
  }
  const needIdsOf = groupBy(memberships, (m) => m.item_id)
  const postsByItem = groupBy(s.posts, (p) => p.item_id)
  const tagById = new Map(s.tags.map((t) => [t.id, t]))
  const tagOrder = (a: TagRow, b: TagRow) => a.sort - b.sort || byName(a.name, b.name)

  const tagsOfNeed = new Map<string, string[]>()
  for (const [needId, links] of groupBy(s.need_tags, (l) => l.need_id)) {
    const tags = links.map((l) => tagById.get(l.tag_id)).filter((t): t is TagRow => !!t).sort(tagOrder)
    tagsOfNeed.set(needId, tags.map((t) => t.name))
  }
  /** The needs a candidate is in other than `except` (by default the one it is listed under). */
  const otherNeeds = (itemId: string, except?: string) => {
    const own = except ?? itemById.get(itemId)?.need_id
    return (needIdsOf.get(itemId) ?? [])
      .filter((m) => m.need_id !== own)
      .map((m) => needById.get(m.need_id))
      .filter((n): n is NeedRow => !!n)
  }
  /** A room's candidates, once each, as members of the room's needs (need_id = the need there). */
  const membersOfRoom = (roomId: string) =>
    (needsByRoom.get(roomId) ?? []).flatMap((n) => (itemsByNeed.get(n.id) ?? []).map((i) => ({ ...i, need_id: n.id })))
  const itemsOfRoom = (roomId: string) => [...new Map(membersOfRoom(roomId).map((i) => [i.id, i])).values()]

  // dashboard: /rooms
  setCached('/rooms', {
    rooms: rooms.map((r) => {
      const needs = needsByRoom.get(r.id) ?? []
      const items = itemsOfRoom(r.id)
      return {
        ...r,
        need_count: needs.length,
        done_count: needs.filter((n) => n.status === 'done').length,
        decided_count: needs.filter((n) => n.status === 'decided').length,
        item_count: items.length,
        chosen_total: total(items, 'chosen') + total(items, 'bought'),
        chosen_items: items.filter((i) => i.status === 'chosen').length,
        bought_items: items.filter((i) => i.status === 'bought').length,
        planned_total: total(items, 'chosen'),
        spent_total: total(items, 'bought'),
      }
    }),
  })

  // group screens: /rooms/:id
  for (const room of rooms) {
    const needs = [...(needsByRoom.get(room.id) ?? [])].sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
    const live = membersOfRoom(room.id).filter((i) => i.status !== 'rejected')
    setCached(`/rooms/${room.id}`, {
      room,
      needs: needs.map((n) => ({
        ...n,
        item_count: (itemsByNeed.get(n.id) ?? []).filter((i) => i.status !== 'rejected').length,
        tags: tagsOfNeed.get(n.id) ?? [],
      })),
      items: [...live]
        .sort((a, b) => itemRank(a.status) - itemRank(b.status) || a.created_at - b.created_at)
        .map((i) => ({
          id: i.id,
          need_id: i.need_id,
          title: i.title,
          image_url: i.image_url,
          status: i.status,
          price: i.price,
          quantity: i.quantity,
        })),
    })
  }

  const needItems = (needId: string) =>
    [...(itemsByNeed.get(needId) ?? [])].sort((a, b) => a.sort - b.sort || b.created_at - a.created_at)

  // candidate screens: /items/:id
  for (const item of s.items) {
    const need = needById.get(item.need_id)
    const room = need && roomById.get(need.room_id)
    if (!need || !room) continue
    setCached(`/items/${item.id}`, {
      item,
      need: { id: need.id, title: need.title, room_id: need.room_id },
      room: { id: room.id, name: room.name, icon: room.icon },
      posts: [...(postsByItem.get(item.id) ?? [])].sort((a, b) => a.created_at - b.created_at),
      plan_ids: (raw.plan_items ?? []).filter((r) => r.item_id === item.id).map((r) => r.plan_id),
      // every need it is in, the one it is listed under first
      needs: [
        need,
        ...otherNeeds(item.id).sort((x, y) => {
          const rx = roomById.get(x.room_id)
          const ry = roomById.get(y.room_id)
          return (rx?.sort ?? 0) - (ry?.sort ?? 0) || (rx?.created_at ?? 0) - (ry?.created_at ?? 0) || x.sort - y.sort || x.created_at - y.created_at
        }),
      ]
        .filter((n) => roomById.has(n.room_id))
        .map((n) => ({ id: n.id, title: n.title, room_id: n.room_id, room_name: roomById.get(n.room_id)!.name })),
      siblings: needItems(item.need_id).map((i) => ({
        id: i.id,
        title: i.title,
        image_url: i.image_url,
        price: i.price,
        quantity: i.quantity,
        status: i.status,
        sort: i.sort,
        created_at: i.created_at,
      })),
    })
  }

  // all candidates: /items
  const listItems = s.items.flatMap((i) => {
    const need = needById.get(i.need_id)
    const room = need && roomById.get(need.room_id)
    if (!need || !room) return []
    // the list endpoint leaves out the notes
    const { notes: _notes, ...rest } = i
    return [
      {
        ...rest,
        need_title: need.title,
        need_sort: need.sort,
        need_created_at: need.created_at,
        room_id: room.id,
        room_name: room.name,
        room_icon: room.icon,
        room_sort: room.sort,
        room_created_at: room.created_at,
        post_count: (postsByItem.get(i.id) ?? []).length,
        covers: otherNeeds(i.id).map((n) => n.title),
        tags: tagsOfNeed.get(i.need_id) ?? [],
      },
    ]
  })
  type ListItem = (typeof listItems)[number]
  const withoutSortKeys = ({ need_created_at: _n, room_created_at: _r, ...i }: ListItem) => i
  const listById = new Map(listItems.map((i) => [i.id, i]))
  setCached('/items', {
    items: [...listItems]
      .sort((a, b) => b.created_at - a.created_at)
      .map(withoutSortKeys),
  })

  // need screens: /needs/:id
  for (const need of s.needs) {
    const room = roomById.get(need.room_id)
    if (!room) continue
    setCached(`/needs/${need.id}`, {
      need: { ...need, tags: tagsOfNeed.get(need.id) ?? [] },
      room: { id: room.id, name: room.name, icon: room.icon },
      items: needItems(need.id).map((i) => ({
        ...i,
        post_count: (postsByItem.get(i.id) ?? []).length,
        covers: otherNeeds(i.id, need.id).map((n) => n.title),
      })),
    })
  }


  // plans: /plans and /plans/:id (what each costs: everything in it, and the part already bought)
  if (raw.plans) {
    const byPlan = groupBy(raw.plan_items ?? [], (r) => r.plan_id)
    const cost = (items: ItemRow[]) => items.reduce((t, i) => t + (i.price ?? 0) * (i.quantity ?? 1), 0)
    // needs in room and need order, for "what does this plan still leave open"
    const openNeeds = s.needs
      .filter((n) => n.status !== 'done' && roomById.has(n.room_id))
      .sort((a, b) => {
        const ra = roomById.get(a.room_id)!
        const rb = roomById.get(b.room_id)!
        return ra.sort - rb.sort || ra.created_at - rb.created_at || a.sort - b.sort || a.created_at - b.created_at
      })
    const plans = raw.plans.map((p) => {
      const items = (byPlan.get(p.id) ?? [])
        .map((r) => listById.get(r.item_id))
        .filter((i): i is (typeof listItems)[number] => !!i && i.status !== 'rejected')
        .sort(
          (a, b) =>
            a.room_sort - b.room_sort ||
            a.room_created_at - b.room_created_at ||
            a.need_sort - b.need_sort ||
            a.need_created_at - b.need_created_at ||
            a.sort - b.sort,
        )
      const covered = new Set(items.flatMap((i) => (needIdsOf.get(i.id) ?? []).map((m) => m.need_id)))
      const missing = openNeeds
        .filter((n) => !covered.has(n.id))
        .map((n) => {
          const room = roomById.get(n.room_id)!
          return {
            id: n.id,
            title: n.title,
            room_id: room.id,
            room_name: room.name,
            room_icon: room.icon,
            item_count: (itemsByNeed.get(n.id) ?? []).filter((i) => i.status !== 'rejected').length,
            tags: tagsOfNeed.get(n.id) ?? [],
          }
        })
      const plan = {
        ...p,
        missing_count: missing.length,
        item_count: items.length,
        bought_count: items.filter((i) => i.status === 'bought').length,
        total: cost(items),
        spent_total: cost(items.filter((i) => i.status === 'bought')),
      }
      setCached(`/plans/${p.id}`, {
        plan,
        items: items.map(({ need_created_at: _n, room_created_at: _r, ...i }) => i),
        missing,
      })
      return plan
    })
    setCached('/plans', { plans })
  }

  // tag summary: /tags
  const used = groupBy(s.need_tags, (l) => l.tag_id)
  setCached('/tags', {
    tags: [...s.tags]
      .filter((t) => used.has(t.id))
      .sort(tagOrder)
      .map((t) => {
        const needs = (used.get(t.id) ?? []).map((l) => needById.get(l.need_id)).filter((n): n is NeedRow => !!n)
        const items = needs.flatMap((n) => itemsByNeed.get(n.id) ?? [])
        return {
          id: t.id,
          name: t.name,
          need_count: needs.length,
          done_count: needs.filter((n) => n.status === 'done').length,
          spent_total: total(items, 'bought'),
          planned_total: total(items, 'chosen'),
        }
      }),
    all: {
      need_count: s.needs.length,
      done_count: s.needs.filter((n) => n.status === 'done').length,
      spent_total: total(s.items, 'bought'),
      planned_total: total(s.items, 'chosen'),
    },
  })

  // recent updates
  setCached('/activity?limit=100', { activity: s.activity })
}
