// adapted from RD src/renderer/components/ContextMenu.tsx @ 36452d6
/**
 * The menu of the right button, Shift+F10 and the menu key: the program's own, over the page, cut to the window. Keys:
 * ↑ ↓ (skipping what is off), Home, End, Enter, space; Esc, Tab, a press outside, the wheel and a resize close it. The
 * focus goes back where it was.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { shownName } from '@shared/format'
import { isEditable, onModal, useEscapeLayer } from '../lib/escape'
import { cx } from './ui'

export interface MenuItem {
  kind?: 'item'
  label: string
  /** Why it cannot be picked now; said under it. */
  disabled?: string
  /** A grey line under it: what the pick does. */
  note?: string
  danger?: boolean
  onPick: () => void
  testId?: string
}

export type MenuEntry = MenuItem | { kind: 'separator' }

export interface Point {
  x: number
  y: number
}

const MARGIN = 8

export const isMenuKey = (ev: { key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean =>
  ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey && !ev.ctrlKey && !ev.altKey)

/** Where a menu opens: at the pointer, for a key at the element's lower left. */
export function menuPoint(ev: { clientX?: number; clientY?: number } | null, from: Element | null): Point {
  if (ev?.clientX !== undefined && ev.clientY !== undefined && (ev.clientX !== 0 || ev.clientY !== 0)) return { x: ev.clientX, y: ev.clientY }
  const r = from?.getBoundingClientRect()
  return r ? { x: r.left + 8, y: r.bottom } : { x: MARGIN, y: MARGIN }
}

/** The right button and the menu key on an element: `{...menuBind(open)}`. */
export function menuBind(open: (at: Point) => void) {
  return {
    onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
      if (isEditable(e.target)) return
      e.preventDefault()
      open(menuPoint(e.nativeEvent, e.currentTarget))
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget || !isMenuKey(e)) return
      e.preventDefault()
      open(menuPoint(null, e.currentTarget))
    }
  }
}

/** A menu of `size` opened at `at`, kept inside the window. */
export function menuPlace(at: Point, size: { w: number; h: number }, view: { width: number; height: number }): { left: number; top: number } {
  return {
    left: Math.max(MARGIN, Math.min(at.x, view.width - size.w - MARGIN)),
    top: Math.max(MARGIN, Math.min(at.y, view.height - size.h - MARGIN))
  }
}

/** The next enabled index from `from` (−1: none yet) by `step`, wrapping; −1 when nothing is enabled. */
export function moveIndex(enabled: readonly boolean[], from: number, step: 1 | -1): number {
  const n = enabled.length
  const start = from < 0 ? (step === 1 ? -1 : n) : from
  for (let k = 1; k <= n; k++) {
    const i = (((start + step * k) % n) + n) % n
    if (enabled[i]) return i
  }
  return -1
}

/** What an item is, wherever it stands: the items may change while the menu is open. */
const keyOf = (e: MenuEntry | undefined, i: number): string => (e && e.kind !== 'separator' && e.testId) || `${i}`
const usable = (e: MenuEntry): boolean => e.kind !== 'separator' && !e.disabled

export function ContextMenu({ at, items, onClose, label, heading = false }: { at: Point; items: readonly MenuEntry[]; onClose: () => void; label: string; /** Shows the label too: over a list that moves it says whose menu this is. */ heading?: boolean }) {
  const [origin] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  const closing = useRef(onClose)
  closing.current = onClose
  useEscapeLayer(true, onClose)
  const root = useRef<HTMLDivElement>(null)
  const nodes = useRef<Array<HTMLElement | null>>([])
  const enabled = items.map(usable)
  const [chosen, setChosen] = useState(() => {
    const first = moveIndex(enabled, -1, 1)
    return first < 0 ? null : keyOf(items[first], first)
  })
  // Kept by what it is: an item that went away or was switched off never hands the focus, and the next Enter, to another.
  const active = items.findIndex((e, i) => keyOf(e, i) === chosen)
  const setActive = (i: number) => setChosen(keyOf(items[i], i))
  const [place, setPlace] = useState({ left: at.x, top: at.y })

  useLayoutEffect(() => {
    const r = root.current?.getBoundingClientRect()
    if (!r) return
    const next = menuPlace(at, { w: r.width, h: r.height }, { width: window.innerWidth, height: window.innerHeight })
    if (next.left !== place.left || next.top !== place.top) setPlace(next)
  })
  useEffect(() => {
    ;(nodes.current[active] ?? root.current)?.focus({ preventScroll: true })
  }, [active, chosen])
  useEffect(() => {
    const modal = onModal()
    if (root.current) root.current.style.zIndex = `${modal.layer}`
    const away = (e: Event) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return
      closing.current()
    }
    document.addEventListener('pointerdown', away, true)
    // Not `scroll`: a list also moves by itself, when a row goes away or the bar under it grows with the row just chosen.
    window.addEventListener('wheel', away, { capture: true, passive: true })
    window.addEventListener('resize', away)
    window.addEventListener('blur', away)
    return () => {
      modal.off()
      document.removeEventListener('pointerdown', away, true)
      window.removeEventListener('wheel', away, true)
      window.removeEventListener('resize', away)
      window.removeEventListener('blur', away)
      // Back to where it was – unless something the pick opened has the focus already.
      const now = document.activeElement
      if (origin?.isConnected && (!now || now === document.body)) origin.focus()
    }
  }, [origin])

  const pick = (i: number) => {
    const e = items[i]
    if (!e || e.kind === 'separator' || e.disabled) return
    closing.current()
    e.onPick()
  }

  return createPortal(
    <div
      ref={root}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      data-testid="context-menu"
      className="fixed z-50 flex max-w-[380px] min-w-[220px] animate-fade-in flex-col overflow-y-auto rounded-lg border border-line-strong bg-panel py-1 outline-none"
      style={{ left: place.left, top: place.top, maxHeight: window.innerHeight - 2 * MARGIN }}
      // The events of a portal travel up the opener's tree: none of the menu's is the opener's.
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onKeyDown={(ev) => {
        ev.stopPropagation()
        const to = (i: number) => {
          ev.preventDefault()
          if (i >= 0) setActive(i)
        }
        if (ev.key === 'ArrowDown') return to(moveIndex(enabled, active, 1))
        if (ev.key === 'ArrowUp') return to(moveIndex(enabled, active, -1))
        if (ev.key === 'Home') return to(moveIndex(enabled, -1, 1))
        if (ev.key === 'End') return to(moveIndex(enabled, enabled.length, -1))
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault()
          return pick(active)
        }
        if (ev.key === 'Escape' || ev.key === 'Tab') {
          ev.preventDefault()
          closing.current()
        }
      }}
    >
      {heading && (
        <p aria-hidden="true" className="mb-1 w-0 min-w-full border-b border-line px-3 pt-0.5 pb-1.5 text-[12px] font-medium [overflow-wrap:anywhere]" data-testid="menu-heading">
          {shownName(label)}
        </p>
      )}
      {items.map((e, i) =>
        e.kind === 'separator' ? (
          <div key={i} role="separator" className="my-1 border-t border-line" />
        ) : (
          <div
            key={keyOf(e, i)}
            ref={(el) => void (nodes.current[i] = el)}
            role="menuitem"
            tabIndex={-1}
            aria-disabled={e.disabled ? true : undefined}
            aria-description={e.disabled ?? e.note}
            data-testid={e.testId}
            className={cx('flex flex-col px-3 py-1.5 outline-none', e.disabled ? 'text-muted' : 'focus:bg-hover', e.danger && !e.disabled && 'text-danger')}
            onClick={() => pick(i)}
            onPointerMove={() => !e.disabled && active !== i && setActive(i)}
          >
            <span className="[overflow-wrap:anywhere]">{e.label}</span>
            {(e.disabled ?? e.note) && (
              <span aria-hidden="true" className="w-0 min-w-full text-[11px] leading-snug text-muted">
                {e.disabled ?? e.note}
              </span>
            )}
          </div>
        )
      )}
    </div>,
    document.body
  )
}
