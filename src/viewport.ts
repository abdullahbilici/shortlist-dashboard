/**
 * On phones the on-screen keyboard does not shrink the page; it only covers it (iOS Safari) and
 * leaves scrollable empty space. We track the part that is actually visible and expose it as CSS
 * variables, so the login screen, bottom sheets and the comment box can sit above the keyboard:
 *
 *   --vv-height  height of the visible area
 *   --vv-top     how far the visible area is scrolled down inside the page
 *   --kb         height covered by the keyboard (0 when closed)
 *
 * <html> also gets the class "kb-open" while the keyboard is up.
 */
const KEYBOARD_MIN = 80 // smaller differences are browser toolbars, not a keyboard

export function trackVisualViewport() {
  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement
  let frame = 0

  const update = () => {
    frame = 0
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
    const open = kb > KEYBOARD_MIN
    root.style.setProperty('--vv-height', `${vv.height}px`)
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`)
    root.style.setProperty('--kb', `${open ? kb : 0}px`)
    root.classList.toggle('kb-open', open)
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }

  vv.addEventListener('resize', schedule)
  vv.addEventListener('scroll', schedule)
  window.addEventListener('orientationchange', schedule)
  update()
}
