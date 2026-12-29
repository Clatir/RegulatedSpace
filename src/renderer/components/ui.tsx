// adapted from RD src/renderer/components/ui.tsx @ 36452d6
/** The small parts every page is made of. */
import { createContext, useContext, type ReactNode } from 'react'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/**
 * A page: its name at the top, its actions on the right, the content below. `fill` – the content takes the height and
 * scrolls by itself (a long list); otherwise the page scrolls and its cards keep a readable width.
 */
export function PageFrame({ title, actions, fill, children }: { title: ReactNode; actions?: ReactNode; fill?: boolean; children: ReactNode }) {
  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex min-h-[49px] shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-5 py-2">
        <h1 className="text-[16px] font-semibold">{title}</h1>
        {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {fill ? (
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      ) : (
        // Room below the last card: the messages in the corner never cover its buttons for good.
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-20">
          <div className="flex max-w-[860px] flex-col gap-4">{children}</div>
        </div>
      )}
    </div>
  )
}

/** A card whose body is rows: inside it a `Field` has the name on the left and the control on the right. */
const RowsContext = createContext(false)

export function Section({ title, tag, rows, children, ...rest }: { title: ReactNode; tag?: ReactNode; rows?: boolean; children: ReactNode; 'data-testid'?: string }) {
  return (
    <section className="rounded-lg border border-line bg-panel" data-testid={rest['data-testid']}>
      <h2 className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[14px] font-medium">
        {title}
        {tag && <span className="ml-auto text-[12px] font-normal text-muted">{tag}</span>}
      </h2>
      {rows ? (
        <RowsContext.Provider value>
          <div className="flex flex-col px-4" data-rowcard="">
            {children}
          </div>
        </RowsContext.Provider>
      ) : (
        <div className="flex flex-col gap-3 px-4 py-3">{children}</div>
      )}
    </section>
  )
}

export function Field({ label, hint, children, ...rest }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; 'data-testid'?: string }) {
  const inRows = useContext(RowsContext)
  return (
    <div className={cx('flex items-center justify-between gap-x-4 gap-y-2 narrow:flex-wrap', !inRows && 'py-1')} data-testid={rest['data-testid']}>
      <div className="min-w-0 flex-1 narrow:min-w-[180px]">
        <div className="text-[13px] leading-snug">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] leading-snug text-muted">{hint}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{children}</div>}
    </div>
  )
}

export function Toggle({ checked, onChange, label, disabled, ...rest }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; 'data-testid'?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-testid={rest['data-testid']}
      onClick={() => onChange(!checked)}
      className={cx('relative h-[20px] w-[36px] shrink-0 rounded-full border transition-colors duration-150', checked ? 'border-accent bg-accent' : 'border-line-strong bg-line', disabled && 'opacity-50')}
    >
      <span className={cx('absolute top-[2px] h-[14px] w-[14px] rounded-full transition-all duration-150', checked ? 'left-[18px] bg-on-accent' : 'left-[2px] bg-muted')} />
    </button>
  )
}

/** One choice of a few, side by side. The arrows move the choice, Tab leaves the group. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  ...rest
}: {
  value: T
  options: ReadonlyArray<{ value: T; label: ReactNode; disabled?: boolean }>
  onChange: (v: T) => void
  'aria-label': string
  'data-testid'?: string
}) {
  const step = (from: number, by: 1 | -1, group: HTMLElement) => {
    for (let k = 1; k < options.length; k++) {
      const i = (from + by * k + options.length * k) % options.length
      const o = options[i]!
      if (o.disabled) continue
      onChange(o.value)
      group.querySelectorAll<HTMLElement>('[role="radio"]')[i]?.focus()
      return
    }
  }
  // With nothing chosen the first one is where the Tab key enters.
  const entry = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div role="radiogroup" aria-label={rest['aria-label']} data-testid={rest['data-testid']} className="inline-flex flex-wrap overflow-hidden rounded-lg border border-line-strong bg-panel">
      {options.map((o, i) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={i === entry ? 0 : -1}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
              if (!by) return
              e.preventDefault()
              step(i, by, e.currentTarget.parentElement!)
            }}
            className={cx(
              'flex min-h-[28px] items-center justify-center px-3 py-1 leading-tight transition-colors duration-100',
              i > 0 && 'border-l border-line-strong',
              active ? 'bg-accent-soft font-medium text-fg' : o.disabled ? 'bg-hover text-muted' : 'text-muted hover:bg-hover hover:text-fg'
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** `value` 0–100; null = how much is left is not known, the bar only shows that the work goes on. */
export function ProgressBar({ value, label, ...rest }: { value: number | null; label: string; 'data-testid'?: string }) {
  const percent = value === null ? null : Math.max(0, Math.min(100, value))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent === null ? undefined : Math.round(percent)}
      data-testid={rest['data-testid']}
      className="h-[6px] w-full overflow-hidden rounded-full bg-line"
    >
      <div className={cx('h-full rounded-full bg-accent', percent === null && 'w-1/4 animate-busy')} style={percent === null ? undefined : { width: `${percent}%` }} />
    </div>
  )
}

/** An empty state says why nothing is here and offers what to do. */
export function EmptyState({ why, action, ...rest }: { why: ReactNode; action?: { label: string; run: () => void }; 'data-testid'?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center text-muted" data-testid={rest['data-testid'] ?? 'empty-state'}>
      <div className="max-w-[460px] leading-relaxed">{why}</div>
      {action && (
        <button type="button" className="btn btn-accent" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  )
}
