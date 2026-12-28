/** What the tabs of „Co zamula” share: what could not be read, a list with the chosen row's bar, the warning dialog. */
import { useEffect, useState, type ReactNode } from 'react'
import { formatNumber, plural, shortPath } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { cx } from '../../components/ui'
import { useApp } from '../../store/app'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { matches, nextOrder, ordered, type By, type Order } from '../../lib/lists'
import { useToastLift } from '../../lib/useToastLift'
import { load, showAll, useSlow, type Loaded, type ReadingId, type TabId } from './store'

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

/** Reads again and says that it does: some readings take ten seconds, and what is on view stays as it was. */
export function Again({ ids, className, ...rest }: { ids: readonly ReadingId[]; className?: string; 'data-testid': string }) {
  const [reading, setReading] = useState(false)
  const read = (): void => {
    setReading(true)
    void load(...ids).finally(() => setReading(false))
  }
  return (
    <button type="button" className={cx('btn', className)} disabled={reading} aria-busy={reading} onClick={read} data-testid={rest['data-testid']}>
      {reading ? 'Czytam…' : 'Odczytaj ponownie'}
    </button>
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

/** „usługa, usługi, usług” */
export type Noun = readonly [string, string, string]

/** Above a list: its filters, the search and how many rows are left of how many. */
export function ListTools({ tab, shown, total, noun, children }: { tab: TabId; shown: number; total: number; noun: Noun; children?: ReactNode }) {
  const search = useSlow((s) => s.search[tab] ?? '')
  const write = (value: string) => useSlow.setState((s) => ({ search: { ...s.search, [tab]: value } }))
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-5 py-1.5 text-[12px]">
      {children}
      <span className="ml-auto flex items-center gap-3">
        <span className="num text-muted" role="status" data-testid="list-count">
          {shown === total ? `${formatNumber(total)} ${plural(total, ...noun)}` : `${formatNumber(shown)} z ${formatNumber(total)}`}
        </span>
        <input type="search" className="input w-[180px]" placeholder="Szukaj" aria-label="Szukaj na liście" value={search} onChange={(e) => write(e.target.value)} data-testid="list-search" />
      </span>
    </div>
  )
}

export function NothingFits({ tab }: { tab: TabId }) {
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-4" data-testid="list-nothing">
      <p className="text-muted">Nic tu nie pasuje do wyszukiwania i filtrów.</p>
      <button type="button" className="btn" onClick={() => showAll(tab)}>
        Pokaż wszystkie
      </button>
    </div>
  )
}

interface EntryListProps<R> {
  tab: TabId
  label: string
  noun: Noun
  /** The whole list; `only` is what the filters leave of it. */
  entries: readonly R[]
  only?: (row: R) => boolean
  filters?: ReactNode
  /** What the search looks through. */
  text: (row: R) => string
  first: Order
  by: Readonly<Record<string, By<R>>>
  columns: Column<R>[]
  bar: (row: R) => ReactNode
  gaps?: readonly string[]
  empty: string
}

/**
 * A list whose chosen row has its details and buttons below it. At first the top row is chosen, and that choice stays with
 * it: whatever moves on the list later, the buttons never come to stand for another entry by themselves.
 */
export function EntryList<R extends { id: string }>(p: EntryListProps<R>) {
  const { tab } = p
  const chosen = useSlow((s) => s.selected[tab])
  const jump = useSlow((s) => s.jump)
  const search = useSlow((s) => s.search[tab] ?? '')
  const order = useSlow((s) => s.order[tab]) ?? p.first
  const rows = ordered(
    p.entries.filter((r) => (p.only?.(r) ?? true) && matches(p.text(r), search)),
    order,
    p.by
  )
  const found = rows.findIndex((r) => r.id === chosen)
  const top = chosen === undefined ? rows[0]?.id : undefined
  useEffect(() => {
    if (top !== undefined) useSlow.setState((s) => ({ selected: { [tab]: top, ...s.selected } }))
  }, [tab, top])
  const at = top === undefined ? found : 0
  const row = rows[at]
  const select = (i: number) => useSlow.setState((s) => ({ selected: { ...s.selected, [tab]: rows[i]!.id } }))
  return (
    <>
      <Gaps gaps={p.gaps ?? []} />
      {p.entries.length > 0 && (
        <ListTools tab={tab} shown={rows.length} total={p.entries.length} noun={p.noun}>
          {p.filters}
        </ListTools>
      )}
      {!p.entries.length ? (
        <p className="px-5 py-4 text-muted">{p.empty}</p>
      ) : !rows.length ? (
        <NothingFits tab={tab} />
      ) : (
        <div className="flex min-h-[120px] flex-1 flex-col">
          <VirtualTable
            label={p.label}
            total={rows.length}
            rowAt={(i) => rows[i]}
            rowHeight={44}
            selected={at}
            onSelect={select}
            showKey={found < 0 ? undefined : jump}
            onShown={() => useSlow.setState({ jump: undefined })}
            initialScroll={useSlow.getState().scroll[tab]}
            onScrollTop={(top) => useSlow.setState((s) => ({ scroll: { ...s.scroll, [tab]: top } }))}
            sort={order}
            onSort={(key) => useSlow.setState((s) => ({ order: { ...s.order, [tab]: nextOrder(order, key, p.by) } }))}
            columns={p.columns.map((c) => (p.by[c.id] ? { ...c, sortKey: c.id } : c))}
            data-testid={`${tab}-table`}
          />
        </div>
      )}
      {rows.length > 0 && <Bar>{row ? p.bar(row) : <p className="text-muted">Zaznacz pozycję, żeby zobaczyć szczegóły.</p>}</Bar>}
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
      <span className="truncate text-[12px] text-muted" title={shortPath(below)}>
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
