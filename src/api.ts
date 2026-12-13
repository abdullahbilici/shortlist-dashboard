import { useCallback, useEffect, useState } from 'react'

export type NeedStatus = 'open' | 'decided' | 'done'
export type ItemStatus = 'candidate' | 'favorite' | 'chosen' | 'rejected' | 'bought'

export type Room = {
  id: string
  name: string
  icon: string
  notes: string
  created_at: number
  need_count?: number
  done_count?: number
  decided_count?: number
  item_count?: number
  chosen_total?: number
  chosen_items?: number
  bought_items?: number
  planned_total?: number
  spent_total?: number
}

export type Plan = {
  id: string
  name: string
  sort: number
  created_at: number
  updated_at: number
  /** Candidates in the plan and what they cost; spent_total is the part already bought. */
  item_count?: number
  bought_count?: number
  /** Needs not done that have no candidate in the plan. */
  missing_count?: number
  total?: number
  spent_total?: number
}

export type Need = {
  id: string
  room_id: string
  title: string
  notes: string
  status: NeedStatus
  /** 1 = required (counts as missing in a plan), 0 = optional. */
  required?: number
  sort: number
  created_at: number
  updated_at: number
  item_count?: number
}

export type Item = {
  id: string
  need_id: string
  title: string
  url: string
  image_url: string
  price: number | null
  /** How many you would buy; totals use price * quantity. */
  quantity: number
  currency: string
  store: string
  notes: string
  status: ItemStatus
  /** All photos, cover first (only on the candidate's own screen). */
  photos?: string[]
  /** The status set by hand; `status` reads "chosen" when the candidate is in a plan. */
  base_status?: ItemStatus
  created_by: string
  created_at: number
  updated_at: number
  sort?: number
  post_count?: number
}

/** An item with the names of the need and room it belongs to (all-products screen). */
export type ItemWithContext = Item & {
  need_title: string
  need_sort: number
  room_id: string
  room_name: string
  room_icon: string
  room_sort: number
  /** Titles of the other needs this candidate also covers. */
  covers?: string[]
}

export type Post = {
  id: string
  item_id: string
  author: string
  body: string
  link_url: string
  link_title: string
  link_image: string
  image_url: string
  created_at: number
}

export type Preview = {
  url: string
  title: string
  image: string
  price: number | null
  currency: string
  store: string
}

export type Activity = {
  id: string
  actor: string
  action:
    | 'room_created'
    | 'need_created'
    | 'item_created'
    | 'post_created'
    | 'need_status'
    | 'item_status'
    | 'note_updated'
    | 'renamed'
    | 'deleted'
  subject: string
  context: string
  detail: string
  link: string
  created_at: number
}

const writeListeners = new Set<() => void>()

/** Called after every successful change we make (POST/PUT/PATCH/DELETE). */
export function onWrite(fn: () => void) {
  writeListeners.add(fn)
  return () => writeListeners.delete(fn)
}

export class AuthError extends Error {}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = opts.body !== undefined
  const headers: Record<string, string> = { 'x-author': encodeURIComponent(getName()) }
  if (hasBody) headers['content-type'] = 'application/json'
  const res = await fetch('/api' + path, {
    method: opts.method ?? 'GET',
    headers,
    body: hasBody ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  })
  if (res.status === 401 && path !== '/login') {
    window.dispatchEvent(new Event('hd:unauthorized'))
    throw new AuthError('unauthorized')
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new Error(data.error || `İstek başarısız (${res.status})`)
  if ((opts.method ?? 'GET') !== 'GET') writeListeners.forEach((fn) => fn())
  return data as T
}

/**
 * In-memory copy of the last response per GET path. Pages render it immediately and refresh
 * in the background (stale-while-revalidate), so moving between screens shows no loading state.
 */
const cache = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()

/** Puts a ready-made response into the cache (used when building screens from the snapshot). */
export function setCached(path: string, data: unknown) {
  cache.set(path, data)
}

/** Fired when fresh data arrived from the server (another device changed something). */
export const DATA_CHANGED = 'hd:data-changed'

/** Loads `path` into the cache ahead of time (e.g. the next candidate), without rendering anything. */
export function prefetch(path: string) {
  if (cache.has(path) || inflight.has(path)) return
  const p = api(path)
    .then((d) => cache.set(path, d))
    .catch(() => {})
    .finally(() => inflight.delete(path))
  inflight.set(path, p)
}

/** Loads a GET endpoint (showing any cached copy first) and refreshes it whenever the tab becomes visible again. */
export function useData<T>(path: string) {
  const [data, setData] = useState<T | null>(() => (cache.get(path) as T | undefined) ?? null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const fresh = await api<T>(path)
      cache.set(path, fresh)
      setData(fresh)
      setError(null)
    } catch (e) {
      if (!(e instanceof AuthError)) setError((e as Error).message)
    }
  }, [path])

  useEffect(() => {
    setData((cache.get(path) as T | undefined) ?? null)
    setError(null)
    reload()
  }, [path, reload])

  // something changed on the server: show the rebuilt copy at once, then confirm with a fetch
  useEffect(() => {
    const onChanged = () => {
      const cached = cache.get(path) as T | undefined
      if (cached) setData(cached)
      reload()
    }
    window.addEventListener(DATA_CHANGED, onChanged)
    return () => window.removeEventListener(DATA_CHANGED, onChanged)
  }, [path, reload])

  return { data, error, reload }
}

const NAME_KEY = 'hd_name'

export function getName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name)
  } catch {
    /* storage unavailable */
  }
}
