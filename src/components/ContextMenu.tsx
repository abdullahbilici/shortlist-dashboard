import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Trash2, type LucideIcon } from 'lucide-react'
import { navigate } from '../router'

type MenuTarget = {
  title: string
  href?: string
  /** Extra actions listed between "Aç" and delete. */
  actions?: { label: string; icon: LucideIcon; onSelect: () => void }[]
  /** Leave both out for a menu without delete. */
  deleteLabel?: string
  onDelete?: () => Promise<void>
}

type OpenMenu = MenuTarget & { x: number; y: number }

const LONG_PRESS_MS = 450
const MOVE_TOLERANCE = 10

/**
 * Right click (desktop) or long press (touch) on an element opens a small action menu.
 * `trigger(target)` returns the handlers to spread on the element; render `element` once per page.
 */
export function useContextMenu() {
  const [open, setOpen] = useState<OpenMenu | null>(null)
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null)
  const suppressClick = useRef(false)

  const close = useCallback(() => setOpen(null), [])

  const trigger = useCallback((target: MenuTarget) => {
    const show = (x: number, y: number) => {
      setOpen({ ...target, x, y })
      navigator.vibrate?.(8)
    }
    return {
      onContextMenu: (e: MouseEvent) => {
        e.preventDefault()
        // a long press on Android also fires contextmenu; the menu is already open then
        if (press.current?.fired) return
        show(e.clientX, e.clientY)
      },
      onTouchStart: (e: TouchEvent) => {
        const t = e.touches[0]
        const state = { timer: 0, x: t.clientX, y: t.clientY, fired: false }
        state.timer = window.setTimeout(() => {
          state.fired = true
          suppressClick.current = true
          show(state.x, state.y)
        }, LONG_PRESS_MS)
        press.current = state
      },
      onTouchMove: (e: TouchEvent) => {
        const p = press.current
        if (!p) return
        const t = e.touches[0]
        if (Math.abs(t.clientX - p.x) > MOVE_TOLERANCE || Math.abs(t.clientY - p.y) > MOVE_TOLERANCE) {
          clearTimeout(p.timer)
          press.current = null
        }
      },
      onTouchEnd: (e: TouchEvent) => {
        const p = press.current
        if (!p) return
        clearTimeout(p.timer)
        if (p.fired) e.preventDefault()
        press.current = null
      },
      onClickCapture: (e: MouseEvent) => {
        if (suppressClick.current) {
          e.preventDefault()
          e.stopPropagation()
          suppressClick.current = false
        }
      },
    }
  }, [])

  const element = open ? createPortal(<Menu menu={open} onClose={close} />, document.body) : null
  return { trigger, element }
}

function Menu({ menu, onClose }: { menu: OpenMenu; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: menu.x, top: menu.y })
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  // keep the menu fully on screen
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const pad = 8
    setPos({
      left: Math.max(pad, Math.min(menu.x, window.innerWidth - width - pad)),
      top: Math.max(pad, Math.min(menu.y, window.innerHeight - height - pad)),
    })
  }, [menu.x, menu.y, confirming])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onClose, { passive: true })
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  async function remove() {
    if (!confirming) return setConfirming(true)
    setBusy(true)
    try {
      await menu.onDelete?.()
      onClose()
    } catch (err) {
      alert((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div
      className="menu-layer"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onTouchStart={(e) => e.target === e.currentTarget && onClose()}
      onContextMenu={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div ref={ref} className="menu" role="menu" style={pos}>
        <div className="menu-title">{menu.title}</div>
        {menu.href && !confirming && (
          <button
            role="menuitem"
            className="menu-item"
            onClick={() => {
              onClose()
              navigate(menu.href!)
            }}
          >
            <ArrowUpRight size={16} />
            Aç
          </button>
        )}
        {!confirming &&
          menu.actions?.map((a) => (
            <button
              key={a.label}
              role="menuitem"
              className="menu-item"
              onClick={() => {
                onClose()
                a.onSelect()
              }}
            >
              <a.icon size={16} />
              {a.label}
            </button>
          ))}
        {menu.onDelete && (
          <button role="menuitem" className={`menu-item danger ${confirming ? 'armed' : ''}`} onClick={remove} disabled={busy}>
            <Trash2 size={16} />
            {confirming ? 'Evet, sil' : menu.deleteLabel}
          </button>
        )}
        {confirming && <p className="menu-note">Bu işlem geri alınamaz.</p>}
      </div>
    </div>
  )
}
