/**
 * Phones handle the on-screen keyboard in two ways:
 * - iOS Safari tabs: the keyboard covers the page, which keeps its size (only the visible part shrinks);
 * - installed iOS web apps (and Android): the page itself shrinks to the space above the keyboard.
 *
 * We track the visible part and expose it as CSS variables, so the sign-in screen, bottom sheets
 * and the comment box fit above the keyboard in both cases:
 *
 *   --vv-height  height of the visible area
 *   --vv-top     how far the visible area is scrolled down inside the page
 *   --kb         part of the page hidden behind the keyboard (0 when the page itself shrank)
 *
 * <html> gets "kb-open" while a keyboard is up, judged against the full height seen without one.
 */
const KEYBOARD_MIN = 120 // smaller changes are browser toolbars, not a keyboard

export function trackVisualViewport() {
  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement
  let frame = 0
  let fullHeight = vv.height
  let width = window.innerWidth

  const update = () => {
    frame = 0
    // a rotation or window resize changes what "full height" means
    if (window.innerWidth !== width) {
      width = window.innerWidth
      fullHeight = vv.height
    }
    fullHeight = Math.max(fullHeight, vv.height)
    const hidden = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
    const open = fullHeight - vv.height > KEYBOARD_MIN
    root.style.setProperty('--vv-height', `${vv.height}px`)
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`)
    root.style.setProperty('--kb', `${open ? hidden : 0}px`)
    root.classList.toggle('kb-open', open)
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }

  vv.addEventListener('resize', schedule)
  vv.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  window.addEventListener('orientationchange', schedule)
  update()
}
