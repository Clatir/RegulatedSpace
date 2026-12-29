/**
 * Where the focus goes when the button it was on is gone: to the table of the page, else to the page itself. Never to the
 * body, from which the keyboard starts over at the side menu.
 */
import { modalOpen } from './escape'

const PAGE = 'main [role="grid"], main [role="treegrid"]'

let stop: (() => void) | null = null

const lost = (): boolean => document.activeElement === null || document.activeElement === document.body

/**
 * Gives the focus back to `el`, or keeps it there, and watches it: the answer to a click often takes its button away only
 * later, when the list has been read again.
 */
export function keepFocus(el: Element | null): void {
  stop?.()
  const back = el instanceof HTMLElement && el !== document.body && el.isConnected && !el.matches(':disabled') ? el : null
  const to = back ?? document.querySelector<HTMLElement>(PAGE) ?? document.querySelector<HTMLElement>('main')
  if (!to) return
  if (to !== document.activeElement) to.focus()
  const done = (): void => {
    watch.disconnect()
    document.removeEventListener('focusin', moved, true)
    stop = null
  }
  // The person, or a window, has taken the focus elsewhere: it is not ours to move any more.
  const moved = (e: FocusEvent): void => {
    if (e.target !== to) done()
  }
  const watch = new MutationObserver(() => {
    if (to.isConnected && !to.matches(':disabled')) return
    done()
    if (!modalOpen() && (lost() || document.activeElement === to)) keepFocus(null)
  })
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
  document.addEventListener('focusin', moved, true)
  stop = done
}
