import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ImageOff, Pencil, Trash2, X } from 'lucide-react'
import { goBack, Link } from '../router'
import { app } from '../config'
import { RoomIcon } from '../icons'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    // capture phase so Esc works even when a child stops propagation
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    document.body.classList.add('no-scroll')
    // take focus so keyboard shortcuts reach the page right away
    if (!sheetRef.current?.contains(document.activeElement)) sheetRef.current?.focus({ preventScroll: true })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('no-scroll')
    }
  }, [])

  // Pull down to dismiss on touch screens: from the header at any time, or from the
  // content when it is already scrolled to the top (like iOS sheets).
  useEffect(() => {
    const el = sheetRef.current
    const scroller = bodyRef.current
    if (!el || !scroller) return
    let startY = 0
    let dy = 0
    let fromHeader = false
    let atTopOnStart = false
    let dragging = false

    const onStart = (e: TouchEvent) => {
      startY = e.touches[0].clientY
      dy = 0
      dragging = false
      fromHeader = !!(e.target as HTMLElement).closest('.sheet-drag')
      atTopOnStart = scroller.scrollTop <= 0
    }
    const onMove = (e: TouchEvent) => {
      dy = e.touches[0].clientY - startY
      if (!dragging) {
        // only start once the finger clearly moves down while the list is at its top
        if (dy > 6 && (fromHeader || (atTopOnStart && scroller.scrollTop <= 0))) dragging = true
        else return
      }
      e.preventDefault() // stop the list from scrolling / page bouncing while dragging
      el.style.transition = 'none'
      el.style.transform = `translateY(${Math.max(0, dy)}px)`
    }
    const onEnd = () => {
      if (!dragging) return
      dragging = false
      el.style.transition = 'transform 0.2s ease-out'
      if (dy > 90) {
        el.style.transform = 'translateY(100%)'
        setTimeout(() => closeRef.current(), 160)
      } else {
        el.style.transform = ''
      }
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
  }, [])

  // Portal to <body>: an ancestor with backdrop-filter/transform (the sticky top bar) would
  // otherwise become the containing block of this fixed overlay and clip it.
  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={sheetRef} className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="sheet-drag">
          <div className="sheet-grabber" aria-hidden />
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Kapat">
              <X size={18} />
            </button>
          </div>
        </div>
        {/* only this part scrolls, so iOS overscroll bounce never drags the header along */}
        <div ref={bodyRef} className="sheet-body">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** `wideOnly`: hidden on narrow screens (used when the page title already repeats it). */
export type Crumb = { label: string; to: string; wideOnly?: boolean }

export function TopBar({
  crumbs = [],
  onEdit,
  actions,
}: {
  crumbs?: Crumb[]
  onEdit?: () => void
  actions?: ReactNode
}) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="topbar-left">
          {crumbs.length > 0 && (
            // only visible in the installed app (see html.standalone), where there is no browser back button
            <button
              type="button"
              className="icon-btn back-btn"
              aria-label="Geri"
              onClick={() => goBack(crumbs.length > 1 ? crumbs[crumbs.length - 2].to : '/')}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <Link to="/" className="brand" aria-label="Ana sayfa">
            <span className="brand-mark">
              <RoomIcon name={app.icon} size={16} strokeWidth={2.25} />
            </span>
            <span>{app.name}</span>
          </Link>
          {crumbs.length > 0 && (
            <nav className="crumbs" aria-label="Konum">
              {crumbs.map((c, i) => (
                <span key={c.to} className={`crumb ${i === crumbs.length - 1 ? 'current' : ''} ${c.wideOnly ? 'wide-only' : ''}`}>
                  <span className="crumb-sep">/</span>
                  {i === crumbs.length - 1 ? (
                    <span className="crumb-label" aria-current="page">
                      {c.label}
                    </span>
                  ) : (
                    <Link to={c.to}>{c.label}</Link>
                  )}
                </span>
              ))}
            </nav>
          )}
        </div>
        {actions}
        {onEdit && (
          <button className="icon-btn" onClick={onEdit} aria-label="Düzenle" title="Düzenle">
            <Pencil size={18} />
          </button>
        )}
      </div>
    </header>
  )
}

/** True when the browser already has this image decoded or cached, so it can show without a fade. */
function isCached(src: string): boolean {
  if (!src) return false
  const probe = new Image()
  probe.src = src
  return probe.complete && probe.naturalWidth > 0
}

export function Thumb({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [broken, setBroken] = useState(false)
  const [state, setState] = useState<'cached' | 'loading' | 'loaded'>(() => (isCached(src) ? 'cached' : 'loading'))
  useEffect(() => {
    setBroken(false)
    setState(isCached(src) ? 'cached' : 'loading')
  }, [src])
  if (!src || broken) {
    return (
      <div className={`thumb thumb-empty ${className}`} aria-hidden>
        <ImageOff size={18} strokeWidth={1.5} />
      </div>
    )
  }
  return (
    <img
      className={`thumb ${state === 'loading' ? 'is-loading' : state === 'loaded' ? 'is-loaded' : ''} ${className}`}
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onLoad={() => setState((s) => (s === 'loading' ? 'loaded' : s))}
      onError={() => setBroken(true)}
    />
  )
}

export function Progress({ value, total }: { value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0
  return (
    <span className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${pct}%` }} />
    </span>
  )
}

export function Loading() {
  return (
    <div className="loading" aria-label="Yükleniyor">
      <span className="spinner" />
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box">
      <p>{message}</p>
      {onRetry && (
        <button className="btn sm" onClick={onRetry}>
          Tekrar dene
        </button>
      )}
    </div>
  )
}

/** Turns URLs inside plain text into clickable links. */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/gi)
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//i.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer">
            {p.length > 48 ? p.slice(0, 45) + '...' : p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

/**
 * Two-step delete: the first tap arms the button, the second one runs the action.
 * Used instead of window.confirm, which some embedded browsers silently dismiss.
 */
export function ConfirmButton({
  onConfirm,
  confirmLabel,
  disabled,
  compact,
  small,
}: {
  onConfirm: () => void | Promise<void>
  confirmLabel: string
  disabled?: boolean
  compact?: boolean
  small?: boolean
}) {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])

  const onClick = () => {
    if (!armed) return setArmed(true)
    setArmed(false)
    onConfirm()
  }

  if (compact) {
    return (
      <button
        type="button"
        className={armed ? 'confirm-chip armed' : 'icon-btn tiny'}
        onClick={onClick}
        disabled={disabled}
        aria-label={armed ? confirmLabel : 'Sil'}
      >
        {armed ? confirmLabel : <Trash2 size={14} />}
      </button>
    )
  }

  return (
    <button
      type="button"
      className={`btn danger ${small ? 'sm' : ''} ${armed ? 'armed' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <Trash2 size={small ? 15 : 16} />
      {armed ? confirmLabel : 'Sil'}
    </button>
  )
}

/** Small floating menu under an anchor rect, styled like the context menu. */
export function Popover({
  anchor,
  onClose,
  label,
  children,
}: {
  anchor: DOMRect
  onClose: () => void
  label: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 6 })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const pad = 8
    let top = anchor.bottom + 6
    if (top + height > window.innerHeight - pad) top = Math.max(pad, anchor.top - height - 6)
    setPos({ left: Math.max(pad, Math.min(anchor.left, window.innerWidth - width - pad)), top })
  }, [anchor])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onClose, { passive: true })
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  return createPortal(
    <div className="menu-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="menu" role="menu" aria-label={label} style={pos}>
        {children}
      </div>
    </div>,
    document.body,
  )
}
