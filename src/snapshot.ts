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

export type Snapshot = {
  version: number
  rooms: RoomRow[]
  needs: NeedRow[]
  items: ItemRow[]
  posts: PostRow[]
  tags: TagRow[]
  need_tags: NeedTagRow[]
  activity: Row[]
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

export function seedCache(s: Snapshot) {
  const rooms = [...s.rooms].sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
  const roomById = new Map(rooms.map((r) => [r.id, r]))
  const needById = new Map(s.needs.map((n) => [n.id, n]))
  const needsByRoom = groupBy(s.needs, (n) => n.room_id)
  const itemsByNeed = groupBy(s.items, (i) => i.need_id)
  const postsByItem = groupBy(s.posts, (p) => p.item_id)
  const tagById = new Map(s.tags.map((t) => [t.id, t]))
  const tagOrder = (a: TagRow, b: TagRow) => a.sort - b.sort || byName(a.name, b.name)

  const tagsOfNeed = new Map<string, string[]>()
  for (const [needId, links] of groupBy(s.need_tags, (l) => l.need_id)) {
    const tags = links.map((l) => tagById.get(l.tag_id)).filter((t): t is TagRow => !!t).sort(tagOrder)
    tagsOfNeed.set(needId, tags.map((t) => t.name))
  }
  const itemsOfRoom = (roomId: string) => (needsByRoom.get(roomId) ?? []).flatMap((n) => itemsByNeed.get(n.id) ?? [])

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
    const live = itemsOfRoom(room.id).filter((i) => i.status !== 'rejected')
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

  // need screens: /needs/:id
  const needItems = (needId: string) =>
    [...(itemsByNeed.get(needId) ?? [])].sort((a, b) => a.sort - b.sort || b.created_at - a.created_at)
  for (const need of s.needs) {
    const room = roomById.get(need.room_id)
    if (!room) continue
    setCached(`/needs/${need.id}`, {
      need: { ...need, tags: tagsOfNeed.get(need.id) ?? [] },
      room: { id: room.id, name: room.name, icon: room.icon },
      items: needItems(need.id).map((i) => ({ ...i, post_count: (postsByItem.get(i.id) ?? []).length })),
    })
  }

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
  setCached('/items', {
    items: s.items
      .flatMap((i) => {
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
            room_id: room.id,
            room_name: room.name,
            room_icon: room.icon,
            room_sort: room.sort,
            post_count: (postsByItem.get(i.id) ?? []).length,
            tags: tagsOfNeed.get(i.need_id) ?? [],
          },
        ]
      })
      .sort((a, b) => b.created_at - a.created_at),
  })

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
