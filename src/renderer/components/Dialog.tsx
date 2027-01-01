// adapted from RD src/renderer/components/Dialog.tsx @ 36452d6
/**
 * A dialog: over the page, closed by Esc and by its own buttons. It opens on a click, or by itself with a result somebody waits for (`unasked`). Tab stays inside it, the focus
 * goes back where it was when it closes (lib/focus when that is gone), and the pages' shortcuts wait meanwhile.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { modalOpen, onModal, tabTarget, topModal, useEscapeLayer } from '../lib/escape'
import { keepFocus } from '../lib/focus'
import { cx } from './ui'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Dialog({
  title,
  children,
  actions,
  onClose,
  wide,
  unasked,
  ...rest
}: {
  title: ReactNode
  children: ReactNode
  actions?: ReactNode
  onClose: () => void
  wide?: boolean
  /** Appears while the person may be typing: the focus goes to the window itself, so that no key presses anything in it. */
  unasked?: boolean
  'data-testid'?: string
}) {
  useEscapeLayer(true, onClose)
  const scrim = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const heading = useId()
  const mine = useRef(0)
  /** The focus fell out and waits on the box for a button that may take it. */
  const fallen = useRef(false)
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const modal = onModal(box.current)
    mine.current = modal.id
    if (scrim.current) scrim.current.style.zIndex = `${modal.layer}`
    const named = box.current?.querySelector<HTMLElement>('[data-autofocus]:not([disabled])')
    const first = named ?? box.current?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), select:not([disabled])')
    ;((!unasked && first) || box.current)?.focus()
    // Tab of the whole document while this is the newest dialog: with the focus gone to the body it comes back in.
    const onKey = (e: KeyboardEvent) => {
      const b = box.current
      if (e.key !== 'Tab' || e.defaultPrevented || !b || topModal() !== modal.id) return
      const inside = b.querySelectorAll<HTMLElement>(FOCUSABLE).length
      // The messages lie beside the window and come after its last button.
      const items = [b, ...document.querySelectorAll('.toasts')].flatMap((e) => Array.from(e.querySelectorAll<HTMLElement>(FOCUSABLE)))
      const active = document.activeElement
      const index = active instanceof HTMLElement ? items.indexOf(active) : -1
      const over = items.length > inside && index >= inside - (e.shiftKey ? 0 : 1)
      const to = tabTarget(items.length, index, e.shiftKey) ?? (over ? index + (e.shiftKey ? -1 : 1) : null)
      if (to === null) return
      e.preventDefault()
      ;(items[to] ?? b).focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      modal.off()
      // Over another window only its own button may take the focus back.
      if (!modalOpen()) keepFocus(before)
      else if (before?.isConnected) before.focus()
    }
  }, [])
  // The button that had the focus may be gone or off after the answer it asked for: the next Enter must meet something.
  useEffect(() => {
    const b = box.current
    const active = document.activeElement
    if (!b || topModal() !== mine.current || !(active === null || active === document.body || (active === b && fallen.current))) return
    const next = b.querySelector<HTMLElement>('[data-autofocus]:not([disabled])')
    fallen.current = !next
    ;(next ?? b).focus()
  })
  return (
    <div ref={scrim} className="scrim fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-10 low:py-2" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        data-testid={rest['data-testid']}
        // The second click of a double click, and a key still held since the button that opened this window, agree to nothing.
        onClickCapture={(e) => {
          if (e.detail > 1 && (e.target as Element).closest('button')) e.stopPropagation()
        }}
        onKeyDownCapture={(e) => {
          if (e.repeat && (e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest('button')) e.preventDefault()
        }}
        className={cx('flex w-full low:max-h-[calc(100vh-16px)] animate-fade-in flex-col rounded-lg border border-line-strong bg-panel outline-none', wide ? 'max-w-[760px]' : 'max-w-[520px]')}
      >
        <h2 id={heading} className="shrink-0 border-b border-line px-4 py-2.5 text-[14px] font-medium">
          {title}
        </h2>
        {/* In a low window the title and the buttons stay in sight and only what is between them scrolls. */}
        <div className="flex max-h-[70vh] low:max-h-none low:min-h-0 low:flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">{children}</div>
        {actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-2.5">{actions}</div>}
      </div>
    </div>
  )
}
