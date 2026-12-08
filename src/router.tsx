import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react'

/** Position of the current entry within this app's own history (0 = first page opened). */
function currentIndex(): number {
  const idx = (history.state as { idx?: number } | null)?.idx
  return typeof idx === 'number' ? idx : 0
}

export function navigate(to: string, replace = false) {
  if (replace) history.replaceState({ idx: currentIndex() }, '', to)
  else history.pushState({ idx: currentIndex() + 1 }, '', to)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

/** Goes back within the app when possible; otherwise (opened directly on a deep link) goes up to `fallback`. */
export function goBack(fallback: string) {
  if (currentIndex() > 0) history.back()
  else navigate(fallback, true)
}

export function usePath(): string {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const onPop = () => setPath(location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  return path
}

/** True when the app runs installed on the device (no browser back button there). */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: string }

export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigate(to)
  }
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  )
}
