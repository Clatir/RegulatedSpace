/** What the tabs of „Co zamula” share: what could not be read, a list with the chosen row's bar, the warning dialog. */
import type { ReactNode } from 'react'
import { Dialog } from '../../components/Dialog'
import { useApp } from '../../store/app'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { useToastLift } from '../../lib/useToastLift'
import { load, useSlow, type Loaded, type ReadingId, type TabId } from './store'

/** Sentences about what is missing from a list: the list is then not the whole truth. */
export function Gaps({ gaps }: { gaps: readonly string[] }) {
  if (!gaps.length) return null
  return (
    <ul className="shrink-0 border-b border-line px-5 py-1 text-[12px] leading-snug text-warn" data-testid="slow-gaps">
      {gaps.map((g) => (
        <li key={g}>{g}</li>
      ))}
    </ul>
  )
}

/** Why nothing can be changed now, null when it can. The changes are the privileged helper's. */
export function useChangeBlock(): string | null {
  const status = useApp((s) => s.helper)
  const busy = useSlow((s) => s.busy)
  if (status?.agent !== 'running' || status.helper?.state !== 'ready') return 'Zmiany wprowadza pomocnik, a nie jest gotowy.'
  return busy ? 'Trwa zmiana.' : null
}

/** A reason that stays on view: a disabled button says nothing by itself. */
export const Why = ({ children }: { children: ReactNode }) => (
  <p className="min-w-0 flex-1 text-[12px] leading-snug text-muted" data-testid="slow-why">
    {children}
  </p>
)

/** A reading that is on its way or failed; null when there is something to show. */
export function Waiting({ of, id }: { of: Loaded<unknown>; id: ReadingId }) {
  if (of.data) return null
  if (!of.error) return <p className="px-5 py-4 text-muted">Czytam…</p>
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-4" role="alert" data-testid="slow-error">
      <p className="text-danger">{of.error}</p>
      <button type="button" className="btn" onClick={() => void load(id)}>
        Spróbuj ponownie
      </button>
    </div>
  )
}

export function Bar({ children }: { children: ReactNode }) {
  const bar = useToastLift<HTMLElement>()
  return (
    <section ref={bar} className="flex min-h-[60px] max-h-[45%] shrink-0 flex-col justify-center gap-1.5 overflow-y-auto border-t border-line bg-side px-5 py-2" aria-label="Zaznaczona pozycja" data-testid="slow-bar">
      {children}
    </section>
  )
}

/** A list whose chosen row has its details and buttons below it. The first row is chosen until another one is. */
export function EntryList<R extends { id: string }>({ tab, label, rows, columns, bar, empty }: { tab: TabId; label: string; rows: R[]; columns: Column<R>[]; bar: (row: R) => ReactNode; empty: string }) {
  const chosen = useSlow((s) => s.selected[tab])
  const jump = useSlow((s) => s.jump)
  const found = rows.findIndex((r) => r.id === chosen)
  const at = found < 0 && rows.length ? 0 : found
  const row = rows[at]
  const select = (i: number) => useSlow.setState((s) => ({ selected: { ...s.selected, [tab]: rows[i]!.id } }))
  if (!rows.length) return <p className="px-5 py-4 text-muted">{empty}</p>
  return (
    <>
      <div className="flex min-h-[120px] flex-1 flex-col">
        <VirtualTable label={label} total={rows.length} rowAt={(i) => rows[i]} rowHeight={44} selected={at} onSelect={select} showKey={found < 0 ? undefined : jump} onShown={() => useSlow.setState({ jump: undefined })} columns={columns} data-testid={`${tab}-table`} />
      </div>
      {row && <Bar>{bar(row)}</Bar>}
    </>
  )
}

/** Two lines of a row: the name in full and what tells it apart below. */
export function Name({ name, below, tags }: { name: string; below: string; tags?: (string | false | null)[] }) {
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="max-w-full shrink-0 truncate" data-testid="row-name" title={name}>
          {name}
        </span>
        {(tags ?? []).filter((t): t is string => !!t).map((t) => (
          <span key={t} className="min-w-0 truncate rounded-[4px] border border-line-strong px-1 text-[11px] leading-[15px] text-muted">
            {t}
          </span>
        ))}
      </span>
      <span className="truncate text-[12px] text-muted" title={below}>
        {below}
      </span>
    </span>
  )
}

export function WarnDialog() {
  const warn = useSlow((s) => s.warn)
  if (!warn) return null
  const close = () => useSlow.setState({ warn: null })
  return (
    <Dialog
      title={`Zmienić „${warn.name}”?`}
      onClose={close}
      data-testid="warn-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zostaw bez zmian
          </button>
          <button type="button" className="btn btn-accent" onClick={warn.go} data-testid="warn-confirm">
            Mimo to zmień
          </button>
        </>
      }
    >
      <p className="leading-snug" data-testid="warn-text">
        {warn.warning}
      </p>
      <p className="leading-snug text-muted">Zmianę można potem cofnąć w zakładce „Zmiany”.</p>
    </Dialog>
  )
}
