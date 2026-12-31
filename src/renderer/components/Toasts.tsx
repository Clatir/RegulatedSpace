// adapted from RD src/renderer/components/Toasts.tsx @ 36452d6
/**
 * The messages in the bottom right corner. An error and the end of something long stay until closed; the others go by themselves, not while pointed at.
 * A page with a bar of buttons at the bottom sets `--toast-lift` so that the messages do not cover it.
 */
import { useEffect, useState } from 'react'
import { closeToast, pressToast, useToasts, type Toast } from '../store/toasts'
import { cx } from './ui'

const INFO_MS = 6000
const ACTION_MS = 12000

function ToastRow({ t }: { t: Toast }) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held || t.kind === 'error' || t.stays) return
    const timer = setTimeout(() => closeToast(t.id), t.action ? ACTION_MS : INFO_MS)
    return () => clearTimeout(timer)
  }, [held, t])
  return (
    <div
      role={t.kind === 'error' ? 'alert' : 'status'}
      className={cx('pointer-events-auto flex max-w-[520px] animate-slide-up items-start gap-3 rounded-lg border bg-raised px-3 py-2', t.kind === 'error' ? 'border-danger/70' : 'border-line-strong')}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      data-testid="toast"
    >
      <span className="selectable min-w-0 flex-1 [overflow-wrap:anywhere]">
        {t.kind === 'error' && <span className="mr-2 font-medium text-danger">Błąd</span>}
        {t.text}
      </span>
      {t.action && (
        <button type="button" className="shrink-0 font-medium text-accent hover:underline" onClick={() => pressToast(t.id)} data-testid="toast-action">
          {t.action.label}
        </button>
      )}
      <button type="button" className="shrink-0 px-1 text-muted hover:text-fg" aria-label="Zamknij komunikat" title="Zamknij" onClick={() => closeToast(t.id)} data-testid="toast-close">
        ×
      </button>
    </div>
  )
}

export function Toasts() {
  const toasts = useToasts((s) => s.toasts)
  return (
    <div className="pointer-events-none fixed right-3 bottom-[calc(0.75rem+var(--toast-lift,0px))] z-[60] flex flex-col items-end gap-1.5">
      {toasts.map((t) => (
        <ToastRow key={t.id} t={t} />
      ))}
    </div>
  )
}
