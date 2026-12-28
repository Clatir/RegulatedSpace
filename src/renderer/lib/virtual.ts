/**
 * The arithmetic of a list that draws only the rows on view. A browser cuts an element taller than about 33 million px,
 * so above MAX_SCROLL_PX the scroll bar is a scaled picture of the list: every row stays reachable.
 */
export const MAX_SCROLL_PX = 10_000_000
const OVERSCAN = 8

export interface VirtualRows {
  /** The first drawn row. */
  first: number
  /** One past the last drawn row. */
  last: number
  /** Where the first drawn row stands inside the spacer, px. */
  top: number
}

export const spacerHeight = (rowHeight: number, total: number): number => Math.min(total * rowHeight, MAX_SCROLL_PX)

/** How many px of the list one px of the scroll bar is worth. */
function ratio(viewport: number, rowHeight: number, total: number): number {
  const full = total * rowHeight
  return full > MAX_SCROLL_PX ? (full - viewport) / (MAX_SCROLL_PX - viewport) : 1
}

export function virtualRows(scrollTop: number, viewport: number, rowHeight: number, total: number): VirtualRows {
  if (total <= 0) return { first: 0, last: 0, top: 0 }
  const at = scrollTop * ratio(viewport, rowHeight, total)
  const onView = Math.min(total - 1, Math.floor(at / rowHeight))
  const first = Math.max(0, onView - OVERSCAN)
  const last = Math.min(total, Math.ceil((at + viewport) / rowHeight) + OVERSCAN)
  return { first, last, top: scrollTop + first * rowHeight - at }
}

/**
 * The scroll position that shows row `index` whole, moving as little as possible; in whole px, as a browser may keep it,
 * rounded to the side that keeps the row on view.
 */
export function scrollToShow(index: number, scrollTop: number, viewport: number, rowHeight: number, total: number): number {
  const k = ratio(viewport, rowHeight, total)
  const at = scrollTop * k
  const top = index * rowHeight
  if (top < at) return Math.floor(top / k)
  if (top + rowHeight > at + viewport) return Math.ceil((top + rowHeight - viewport) / k)
  return scrollTop
}
