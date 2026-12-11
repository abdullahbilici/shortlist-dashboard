import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { prefetch, type Item } from '../api'
import { entryState, navigate } from '../router'
import { sortItems, type SortKey } from './ItemViews'

export type Sibling = Pick<Item, 'id' | 'title' | 'image_url' | 'price' | 'quantity' | 'status' | 'sort' | 'created_at'>

/** The list a candidate was opened from (a plan, a filtered list), in the order it was shown. */
export type BrowseList = {
  label: string
  items: Pick<Item, 'id' | 'title' | 'image_url'>[]
  /** Set when opened from a need's list, so the candidate page shows that need above it. */
  needId?: string
}

/** Stored with the candidate's history entry when it is opened from a list. */
export function browseState(list: BrowseList) {
  return {
    browse: {
      label: list.label,
      needId: list.needId,
      items: list.items.map(({ id, title, image_url }) => ({ id, title, image_url })),
    },
  }
}

const NEED_SORTS: SortKey[] = ['manual', 'price_asc', 'price_desc', 'newest']

/** The order the need page currently shows (its sort preference is per device). */
function needSortPref(): SortKey {
  try {
    const v = localStorage.getItem('hd_sort_need') as SortKey | null
    return v && NEED_SORTS.includes(v) ? v : 'manual'
  } catch {
    return 'manual'
  }
}

const SWIPE_DISTANCE = 70
const EDGE = 24 // leave screen edges to the phone's own back gesture

function isTyping(el: EventTarget | null) {
  const node = el as HTMLElement | null
  return !!node?.closest?.('input, textarea, select, [contenteditable="true"]')
}

const overlayOpen = () => !!document.querySelector('.sheet-backdrop, .menu-layer')

/**
 * Previous/next candidate: within the list the candidate was opened from (a plan, a filtered
 * list), else within its need. Side buttons on desktop, arrow keys, and a horizontal swipe on
 * `swipeArea` on touch screens; it wraps around at the ends. Moving between candidates replaces
 * the history entry, so "back" returns to the list.
 */
export function useSiblingNav(
  currentId: string,
  siblings: Sibling[] | undefined,
  swipeArea: RefObject<HTMLElement | null>,
) {
  const browse = entryState().browse as BrowseList | undefined
  const fromList = browse?.items.some((s) => s.id === currentId) ? browse : undefined
  const ordered = useMemo<Pick<Sibling, 'id' | 'title' | 'image_url'>[]>(
    () => fromList?.items ?? sortItems((siblings ?? []) as Item[], needSortPref()),
    // the list comes with the history entry and does not change while on this candidate
    [siblings, !!fromList],
  )
  const index = ordered.findIndex((s) => s.id === currentId)
  // wraps around: after the last candidate comes the first one again
  const n = ordered.length
  const prev = index >= 0 && n > 1 ? ordered[(index - 1 + n) % n] : null
  const next = index >= 0 && n > 1 ? ordered[(index + 1) % n] : null

  const go = (target: { id: string } | null) => target && navigate(`/i/${target.id}`, true)
  // the swipe area only exists once the page has data, so (re)bind the touch listeners then
  const ready = siblings !== undefined

  // warm up the neighbours so stepping to them shows no loading state
  useEffect(() => {
    for (const s of [prev, next]) {
      if (!s) continue
      prefetch(`/items/${s.id}`)
      if (s.image_url) new Image().src = s.image_url
    }
  }, [prev?.id, next?.id])

  // keep the latest targets for the listeners below without re-binding them on every render
  const targets = useRef({ prev, next })
  targets.current = { prev, next }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || overlayOpen()) return
      if (e.key === 'ArrowLeft' && targets.current.prev) go(targets.current.prev)
      if (e.key === 'ArrowRight' && targets.current.next) go(targets.current.next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const el = swipeArea.current
    if (!el) return
    let x0 = 0
    let y0 = 0
    let dx = 0
    let mode: 'idle' | 'deciding' | 'swiping' | 'ignored' = 'idle'

    const reset = () => {
      el.style.transition = 'transform 0.2s ease-out'
      el.style.transform = ''
    }
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      const inside = (e.target as HTMLElement).closest('.composer-wrap, input, textarea')
      if (e.touches.length > 1 || inside || overlayOpen() || t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) {
        mode = 'ignored'
        return
      }
      x0 = t.clientX
      y0 = t.clientY
      dx = 0
      mode = 'deciding'
    }
    const onMove = (e: TouchEvent) => {
      if (mode === 'idle' || mode === 'ignored') return
      const t = e.touches[0]
      dx = t.clientX - x0
      const dy = t.clientY - y0
      if (mode === 'deciding') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
        mode = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'swiping' : 'ignored'
        if (mode === 'ignored') return
      }
      e.preventDefault()
      const { prev: p, next: n } = targets.current
      const blocked = (dx > 0 && !p) || (dx < 0 && !n)
      el.style.transition = 'none'
      el.style.transform = `translateX(${blocked ? dx * 0.15 : dx * 0.5}px)`
    }
    const onEnd = () => {
      if (mode === 'swiping') {
        const { prev: p, next: n } = targets.current
        if (dx > SWIPE_DISTANCE && p) go(p)
        else if (dx < -SWIPE_DISTANCE && n) go(n)
        reset()
      }
      mode = 'idle'
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [swipeArea, ready])

  return { prev, next, index, total: ordered.length, go, label: fromList?.label ?? '' }
}

/** Fixed chevron buttons at the screen edges (desktop only, see CSS). */
export function SiblingButtons({
  prev,
  next,
  go,
}: {
  prev: Pick<Sibling, 'id' | 'title'> | null
  next: Pick<Sibling, 'id' | 'title'> | null
  go: (s: Pick<Sibling, 'id'>) => void
}) {
  return (
    <>
      {prev && (
        <button
          type="button"
          className="sibling-nav prev"
          onClick={() => go(prev)}
          aria-label={`Önceki aday: ${prev.title}`}
          title={prev.title}
        >
          <ChevronLeft size={22} />
        </button>
      )}
      {next && (
        <button
          type="button"
          className="sibling-nav next"
          onClick={() => go(next)}
          aria-label={`Sonraki aday: ${next.title}`}
          title={next.title}
        >
          <ChevronRight size={22} />
        </button>
      )}
    </>
  )
}
