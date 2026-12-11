import { useEffect, useRef, useState, type ReactNode } from 'react'
import { browseState, type BrowseList } from './SiblingNav'
import { ArrowUpDown, ArrowUpRight, Check, ChevronDown, LayoutGrid, List, MessageCircle } from 'lucide-react'
import type { Item, ItemWithContext } from '../api'
import { formatPrice, lineTotal } from '../format'
import { ITEM_STATUS } from '../icons'
import { Link } from '../router'
import { SortableItem, SortableList } from './Sortable'
import { Popover, Thumb } from './ui'

// ---------- preferences ----------

/** A small per-device preference kept in localStorage (view mode, sort order). */
export function usePref<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  const [value, setValue] = useState<T>(() => {
    try {
      const v = localStorage.getItem(key) as T | null
      return v && allowed.includes(v) ? v : fallback
    } catch {
      return fallback
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* storage unavailable */
    }
  }, [key, value])
  return [value, setValue] as const
}

// ---------- sorting ----------

export type SortKey = 'manual' | 'newest' | 'price_asc' | 'price_desc' | 'room'

export const SORT_LABEL: Record<SortKey, string> = {
  manual: 'Bizim sıramız',
  newest: 'En yeni',
  price_asc: 'Fiyat: düşükten yükseğe',
  price_desc: 'Fiyat: yüksekten düşüğe',
  room: 'Odaya göre',
}

/** Shorter labels for the sort button on narrow screens. */
const SORT_SHORT: Record<SortKey, string> = {
  manual: 'Bizim sıra',
  newest: 'En yeni',
  price_asc: 'Fiyat artan',
  price_desc: 'Fiyat azalan',
  room: 'Odaya göre',
}

export function sortItems<T extends Item>(items: T[], key: SortKey): T[] {
  const list = [...items]
  // items without a price always go last, whatever the direction
  const price = (i: T, dir: 1 | -1) => {
    const total = lineTotal(i)
    return total == null ? Infinity : total * dir
  }
  switch (key) {
    case 'newest':
      return list.sort((a, b) => b.created_at - a.created_at)
    case 'price_asc':
      return list.sort((a, b) => price(a, 1) - price(b, 1))
    case 'price_desc':
      return list.sort((a, b) => price(a, -1) - price(b, -1))
    case 'room':
      return list.sort((a, b) => {
        const x = a as unknown as ItemWithContext
        const y = b as unknown as ItemWithContext
        return x.room_sort - y.room_sort || x.need_sort - y.need_sort || (x.sort ?? 0) - (y.sort ?? 0)
      })
    default:
      return list
  }
}

export function SortControl({
  value,
  options,
  onChange,
}: {
  value: SortKey
  options: SortKey[]
  onChange: (v: SortKey) => void
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`sort-control ${anchor ? 'open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={() => setAnchor(anchor ? null : ref.current!.getBoundingClientRect())}
      >
        <ArrowUpDown size={15} />
        <span className="label-long">{SORT_LABEL[value]}</span>
        <span className="label-short">{SORT_SHORT[value]}</span>
        <ChevronDown size={14} className="sort-chevron" />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label="Sıralama">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              role="menuitemradio"
              aria-checked={o === value}
              className={`menu-item ${o === value ? 'checked' : ''}`}
              onClick={() => {
                onChange(o)
                setAnchor(null)
              }}
            >
              <span className="menu-check">{o === value && <Check size={16} strokeWidth={2.5} />}</span>
              {SORT_LABEL[o]}
            </button>
          ))}
        </Popover>
      )}
    </>
  )
}


export type ViewMode = 'grid' | 'list'
export const VIEW_MODES = ['list', 'grid'] as const

export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  return (
    <div className="view-toggle" role="radiogroup" aria-label="Görünüm">
      <button
        type="button"
        role="radio"
        aria-checked={value === 'list'}
        aria-label="Liste görünümü"
        className={value === 'list' ? 'selected' : ''}
        onClick={() => onChange('list')}
      >
        <List size={16} />
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === 'grid'}
        aria-label="Kart görünümü"
        className={value === 'grid' ? 'selected' : ''}
        onClick={() => onChange('grid')}
      >
        <LayoutGrid size={16} />
      </button>
    </div>
  )
}

// ---------- item card / row ----------

type MenuTrigger = (item: Item) => Record<string, unknown>

function StoreButton({ item }: { item: Item }) {
  if (!item.url) return null
  return (
    <button
      type="button"
      className="store-link"
      aria-label={`${item.store || 'Mağaza'} sayfasını aç`}
      title={item.store || 'Mağaza sayfası'}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        window.open(item.url, '_blank', 'noopener,noreferrer')
      }}
    >
      <ArrowUpRight size={16} strokeWidth={2.25} />
    </button>
  )
}

function StatusBadge({ item }: { item: Item }) {
  if (item.status === 'candidate') return null
  const st = ITEM_STATUS[item.status]
  const Icon = st.icon
  return (
    <span className={`badge badge-${item.status}`}>
      <Icon size={13} strokeWidth={2.25} />
      {st.label}
    </span>
  )
}

/** 'full' shows "Room · Need", 'need' only the need (when items are already grouped by room). */
export type ContextMode = 'full' | 'need'

function contextOf(item: Item, mode?: ContextMode): string | null {
  const c = item as Partial<ItemWithContext>
  if (!mode) {
    // a need's own list: say which other needs this candidate is also in
    const others = c.covers ?? []
    if (!others.length) return null
    const shown = others.slice(0, 2).join(', ')
    return `${item.store ? `${item.store} · ` : ''}+ ${shown}${others.length > 2 ? ` +${others.length - 2}` : ''}`
  }
  if (!c.need_title) return null
  const base = mode === 'need' || !c.room_name ? c.need_title : `${c.room_name} · ${c.need_title}`
  // a set covering other needs too: name the first ones
  const extra = c.covers ?? []
  if (!extra.length) return base
  const shown = extra.slice(0, 2).join(', ')
  return `${base} + ${shown}${extra.length > 2 ? ` +${extra.length - 2}` : ''}`
}

type ItemLinkProps = { item: Item; showContext?: ContextMode; menu?: MenuTrigger; browse?: BrowseList }

export function ItemCard({ item, showContext, menu, browse }: ItemLinkProps) {
  const ctx = contextOf(item, showContext)
  return (
    <Link to={`/i/${item.id}`} state={browse && browseState(browse)} className={`item-card item-${item.status}`} {...(menu?.(item) ?? {})}>
      <div className="item-image">
        <Thumb src={item.image_url} alt={item.title} />
        <StatusBadge item={item} />
        <StoreButton item={item} />
      </div>
      <div className="item-body">
        {ctx && <span className="item-context">{ctx}</span>}
        <span className="item-title">{item.title}</span>
        <span className="item-price">{formatPrice(lineTotal(item), item.currency) || 'Fiyat yok'}</span>
        {item.quantity > 1 && (
          <span className="item-qty tnum">
            {item.quantity} adet{item.price != null && <> × {formatPrice(item.price, item.currency)}</>}
          </span>
        )}
        <span className="item-foot">
          <span className="item-store">{item.store}</span>
          {!!item.post_count && (
            <span className="item-comments">
              <MessageCircle size={13} />
              {item.post_count}
            </span>
          )}
        </span>
      </div>
    </Link>
  )
}

export function ItemRow({ item, showContext, menu, browse }: ItemLinkProps) {
  const ctx = contextOf(item, showContext)
  const st = ITEM_STATUS[item.status]
  const Icon = st.icon
  return (
    <Link to={`/i/${item.id}`} state={browse && browseState(browse)} className={`item-row item-${item.status}`} {...(menu?.(item) ?? {})}>
      <Thumb src={item.image_url} alt="" className="item-row-thumb" />
      <span className="item-row-main">
        <span className="item-row-title">{item.title}</span>
        <span className="item-row-meta">
          {item.status !== 'candidate' && (
            <span className={`row-status status-${item.status}`}>
              <Icon size={12} strokeWidth={2.5} />
              {st.label}
            </span>
          )}
          <span>{ctx ?? item.store}</span>
          {!!item.post_count && (
            <span className="item-comments">
              <MessageCircle size={12} />
              {item.post_count}
            </span>
          )}
        </span>
      </span>
      <span className="item-row-price">
        {formatPrice(lineTotal(item), item.currency)}
        {item.quantity > 1 && <small className="tnum">{item.quantity} adet</small>}
      </span>
      <StoreButton item={item} />
    </Link>
  )
}

/**
 * Grid or list of items; drag-to-reorder when `onReorder` is given. Opening one remembers
 * `browse` (the whole list shown on the page, e.g. all groups of a plan) so the candidate page
 * steps through it; without `browse`, through this collection's own items.
 */
export function ItemCollection<T extends Item>({
  items,
  view,
  showContext,
  menu,
  onReorder,
  browse,
}: {
  items: T[]
  view: ViewMode
  showContext?: ContextMode
  menu?: MenuTrigger
  onReorder?: (next: T[]) => void
  browse?: BrowseList
}) {
  const list = browse ?? { label: '', items }
  const render = (it: T): ReactNode =>
    view === 'grid' ? (
      <ItemCard item={it} showContext={showContext} menu={menu} browse={list} />
    ) : (
      <ItemRow item={it} showContext={showContext} menu={menu} browse={list} />
    )
  const className = view === 'grid' ? 'item-grid' : 'item-list'

  if (!onReorder) {
    return (
      <div className={className}>
        {items.map((it) => (
          <div key={it.id}>{render(it)}</div>
        ))}
      </div>
    )
  }
  return (
    <SortableList items={items} layout={view === 'grid' ? 'grid' : 'list'} onReorder={onReorder}>
      <div className={className}>
        {items.map((it) => (
          <SortableItem key={it.id} id={it.id}>
            {render(it)}
          </SortableItem>
        ))}
      </div>
    </SortableList>
  )
}
