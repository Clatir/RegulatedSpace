/**
 * A table of any length that draws only the rows on view (lib/virtual) and asks for those it does not have yet
 * (lib/pagedRows). One stop of Tab: ↑ ↓ Page Up, Page Down, Home and End move the chosen row, Enter opens it,
 * Shift+F10 or the menu key opens its menu; `onKey` gets the rest (a tree's ← →). With `marks` several rows can be
 * chosen as in Windows: Ctrl and Shift with the mouse or the arrows, Space, and a click on a box in the row.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { scrollToShow, spacerHeight, virtualRows } from '../lib/virtual'
import { isMenuKey, menuPoint, type Point } from './ContextMenu'
import { cx } from './ui'

export interface Column<R> {
  id: string
  header: string
  /** A track of the CSS grid: `96px`, `minmax(0,1fr)`. */
  width: string
  align?: 'right'
  /** The header sorts by this. */
  sortKey?: string
  cell: (row: R, index: number) => ReactNode
}

export interface VirtualTableProps<R> {
  label: string
  columns: ReadonlyArray<Column<R>>
  total: number
  /** Undefined while the row is on its way. */
  rowAt: (index: number) => R | undefined
  onRange?: (first: number, last: number) => void
  rowHeight?: number
  /** −1 = none. */
  selected: number
  onSelect: (index: number) => void
  onActivate?: (index: number) => void
  onMenu?: (index: number, at: Point) => void
  /** `choose` moves the chosen row and scrolls to it. */
  onKey?: (e: KeyboardEvent, index: number, choose: (to: number) => void) => void
  /** Rows of a tree: their level (from 1) and, for a folder, whether it is open. */
  rowAria?: (index: number) => { level: number; expanded?: boolean }
  /** A new value brings the chosen row into view and moves the focus to the table (a jump from another view). */
  showKey?: number
  onShown?: () => void
  /** Where the list was scrolled when it was last on view. */
  initialScroll?: number
  onScrollTop?: (top: number) => void
  sort?: { key: string; desc: boolean }
  onSort?: (key: string) => void
  /** Several rows at once; who owns the table keeps them, as only it knows what stands in which row. */
  marks?: {
    any: boolean
    has: (index: number) => boolean
    /** With no marks yet the chosen row comes along with `index`. */
    toggle: (index: number) => void
    range: (from: number, to: number) => void
    clear: () => void
  }
  'data-testid'?: string
}

const HEADER_PX = 30
/** What a column that gives way keeps in a window too narrow for all of them; then the table scrolls sideways. */
const LEAST_PX = { flexible: 140, limited: 110 }

/** The tracks of the grid and the width below which the table scrolls instead of squeezing a name to nothing. */
export function tracks(widths: readonly string[]): { template: string; least: number } {
  let least = 0
  const template = widths.map((w) => {
    if (w === 'minmax(0,1fr)' || w === '1fr') {
      least += LEAST_PX.flexible
      return `minmax(${LEAST_PX.flexible}px,1fr)`
    }
    const [, limited, px] = /^(minmax\(0,)?(\d+)px\)?$/.exec(w) ?? []
    least += limited ? Math.min(Number(px), LEAST_PX.limited) : Number(px ?? 0)
    return w
  })
  return { template: template.join(' '), least }
}

export function VirtualTable<R>(p: VirtualTableProps<R>) {
  const rowHeight = p.rowHeight ?? 32
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setHeight(el.clientHeight || 600)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const viewport = Math.max(rowHeight, height - HEADER_PX)
  const rows = virtualRows(scrollTop, viewport, rowHeight, p.total)
  useEffect(() => {
    if (rows.last > rows.first) p.onRange?.(rows.first, rows.last)
  }, [rows.first, rows.last, p.onRange])

  const restored = useRef(false)
  useLayoutEffect(() => {
    const el = box.current!
    if (restored.current || !p.total) return
    restored.current = true
    if (!p.initialScroll) return
    el.scrollTop = p.initialScroll
    setScrollTop(el.scrollTop)
  }, [p.total])

  const shown = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (p.showKey === undefined || p.showKey === shown.current || p.selected < 0 || p.selected >= p.total) return
    shown.current = p.showKey
    const el = box.current!
    // In the middle of the view, so that the folders around it are seen too.
    const middle = Math.max(0, p.selected - Math.floor(viewport / rowHeight / 2))
    el.scrollTop = scrollToShow(middle, el.scrollTop, rowHeight, rowHeight, p.total)
    setScrollTop(el.scrollTop)
    show(p.selected)
    el.focus({ preventScroll: true })
    p.onShown?.()
  }, [p.showKey, p.selected, p.total])

  /** True when the list had to scroll for it. */
  const show = (index: number): boolean => {
    const el = box.current!
    const to = scrollToShow(index, el.scrollTop, viewport, rowHeight, p.total)
    if (to === el.scrollTop) return false
    el.scrollTop = to
    // What the browser kept of it (it clamps and may round).
    setScrollTop(el.scrollTop)
    return true
  }
  const lastViewport = useRef(viewport)
  useLayoutEffect(() => {
    const before = lastViewport.current
    lastViewport.current = viewport
    // A bar that grows under the list (the details of the chosen row) must not cover the row it describes.
    if (viewport >= before || p.selected < 0) return
    const top = box.current!.scrollTop
    if (scrollToShow(p.selected, top, before, rowHeight, p.total) === top) show(p.selected)
  }, [viewport])

  const choose = (index: number) => {
    if (!p.total) return
    const i = Math.max(0, Math.min(p.total - 1, index))
    p.onSelect(i)
    show(i)
  }
  const page = Math.max(1, Math.floor(viewport / rowHeight) - 1)
  /** Where a range with Shift starts: the last row chosen without it. */
  const anchor = useRef(-1)
  const rangeTo = (to: number) => {
    if (anchor.current < 0 || anchor.current >= p.total) anchor.current = Math.max(0, p.selected)
    p.marks!.range(anchor.current, to)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (isMenuKey(e) && p.onMenu && p.selected >= 0) {
      e.preventDefault()
      const index = p.selected
      const open = () => p.onMenu!(index, menuPoint(null, document.getElementById(`${id}-${index}`) ?? box.current))
      // A scroll closes an open menu, so after one the menu waits for the next frame, when the scroll has been told.
      if (show(index)) requestAnimationFrame(open)
      else open()
      return
    }
    if (e.altKey || e.metaKey) return
    if (e.key === ' ' && p.marks && p.selected >= 0) {
      e.preventDefault()
      anchor.current = p.selected
      return p.marks.toggle(p.selected)
    }
    if (e.ctrlKey && !p.marks) return
    const moves: Record<string, number> = { ArrowDown: p.selected + 1, ArrowUp: p.selected - 1, PageDown: p.selected + page, PageUp: p.selected - page, Home: 0, End: p.total - 1 }
    const to = moves[e.key]
    if (to !== undefined) {
      e.preventDefault()
      if (p.marks && p.total) {
        if (e.shiftKey) rangeTo(Math.max(0, Math.min(p.total - 1, to)))
        else {
          anchor.current = Math.max(0, Math.min(p.total - 1, to))
          // Ctrl moves without touching what is marked.
          if (!e.ctrlKey) p.marks.clear()
        }
      }
      return choose(to)
    }
    if (e.ctrlKey) return
    if (p.selected < 0) return
    // A held key does it once.
    if (e.repeat && (e.key === 'Enter' || e.key === 'Delete')) return e.preventDefault()
    if (e.key === 'Enter' && p.onActivate) {
      e.preventDefault()
      return p.onActivate(p.selected)
    }
    p.onKey?.(e, p.selected, choose)
  }

  const { template, least } = tracks(p.columns.map((c) => c.width))
  const drawn: number[] = []
  for (let i = rows.first; i < rows.last; i++) drawn.push(i)

  return (
    <div
      ref={box}
      role={p.rowAria ? 'treegrid' : 'grid'}
      tabIndex={0}
      aria-label={p.label}
      aria-rowcount={p.total + 1}
      aria-multiselectable={p.marks ? true : undefined}
      aria-activedescendant={p.selected >= rows.first && p.selected < rows.last ? `${id}-${p.selected}` : undefined}
      data-testid={p['data-testid']}
      className="min-h-0 flex-1 overflow-auto outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop)
        p.onScrollTop?.(e.currentTarget.scrollTop)
      }}
      onKeyDown={onKeyDown}
    >
      <div role="row" aria-rowindex={1} className="sticky top-0 z-10 grid items-center border-b border-line bg-bg text-[12px] text-muted" style={{ gridTemplateColumns: template, height: HEADER_PX, minWidth: least }}>
        {p.columns.map((c) => {
          const sorted = c.sortKey !== undefined && p.sort?.key === c.sortKey
          return (
            <div key={c.id} role="columnheader" aria-sort={sorted ? (p.sort!.desc ? 'descending' : 'ascending') : undefined} className={cx('min-w-0 truncate px-3', c.align === 'right' && 'text-right')}>
              {c.sortKey && p.onSort ? (
                <button type="button" className={cx('hover:text-fg', sorted && 'font-medium text-fg')} onClick={() => p.onSort!(c.sortKey!)}>
                  {c.header}
                  {sorted && <span aria-hidden="true">{p.sort!.desc ? ' ↓' : ' ↑'}</span>}
                </button>
              ) : (
                c.header
              )}
            </div>
          )
        })}
      </div>
      <div className="relative" style={{ height: spacerHeight(rowHeight, p.total), minWidth: least }}>
        {drawn.map((i) => {
          const row = p.rowAt(i)
          const chosen = i === p.selected
          const marked = p.marks?.any ? p.marks.has(i) : chosen
          return (
            <div
              key={i}
              id={`${id}-${i}`}
              role="row"
              aria-rowindex={i + 2}
              aria-selected={marked}
              aria-level={p.rowAria?.(i).level}
              aria-expanded={p.rowAria?.(i).expanded}
              data-testid="table-row"
              className={cx(
                'absolute right-0 left-0 grid items-center border-b border-line',
                p.marks?.any && marked ? 'bg-accent-soft' : chosen ? 'bg-selected' : 'hover:bg-hover',
                chosen && 'shadow-[inset_2px_0_0_var(--color-accent)]'
              )}
              style={{ gridTemplateColumns: template, height: rowHeight, top: rows.top + (i - rows.first) * rowHeight }}
              onClick={(e) => {
                if (p.marks && e.shiftKey) rangeTo(i)
                else {
                  if (p.marks && (e.ctrlKey || e.metaKey || (e.target as Element).closest('input[type=checkbox]'))) p.marks.toggle(i)
                  else p.marks?.clear()
                  anchor.current = i
                }
                p.onSelect(i)
                box.current?.focus({ preventScroll: true })
              }}
              onDoubleClick={() => p.onActivate?.(i)}
              onContextMenu={(e) => {
                if (!p.onMenu) return
                e.preventDefault()
                if (p.marks && !p.marks.has(i)) p.marks.clear()
                p.onSelect(i)
                p.onMenu(i, menuPoint(e.nativeEvent, e.currentTarget))
              }}
            >
              {p.columns.map((c) => (
                <div key={c.id} role="gridcell" className={cx('min-w-0 truncate px-3', c.align === 'right' && 'num text-right')}>
                  {row === undefined ? <span className="text-muted">…</span> : c.cell(row, i)}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
