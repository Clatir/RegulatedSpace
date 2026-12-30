/** What the tabs of „Co zamula” share: what could not be read, a list with the chosen row's bar, the warning dialog. */
import { useEffect, useState, type ReactNode } from 'react'
import { formatDuration, formatNumber, plural, shortPath } from '@shared/format'
import type { Protected } from '@shared/slow'
import { ContextMenu, type MenuEntry, type Point } from '../../components/ContextMenu'
import { Dialog } from '../../components/Dialog'
import { cx } from '../../components/ui'
import { Stale } from '../../components/Stale'
import { useApp } from '../../store/app'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { matches, nextOrder, ordered, type By, type Order } from '../../lib/lists'
import { useToastLift } from '../../lib/useToastLift'
import { uninstallsAt } from '../programs/owners'
import { uninstallHere, usePrograms } from '../programs/store'
import { copyPath } from '../scan/store'
import { offerMenu, uninstallActions, type Action, type Now, type Offer } from './offers'
import { load, readingSince, showAll, useSlow, type Loaded, type ReadingId, type TabId } from './store'
import { changingWords } from './words'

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

/** The changes are the privileged helper's; null when it is ready. */
export function useHelperBlock(): string | null {
  const ready = useApp((s) => s.helper?.agent === 'running' && s.helper.helper?.state === 'ready')
  return ready ? null : 'Zmiany wprowadza pomocnik, a nie jest gotowy.'
}

/** What the buttons wait for, null when for nothing. */
export function useChanging(): string | null {
  const busy = useSlow((s) => s.busy)
  const changing = useSlow((s) => s.changing)
  return busy ? changingWords(changing) : null
}

/** Why nothing can be changed now, null when it can. */
export function useChangeBlock(): string | null {
  const helper = useHelperBlock()
  const changing = useChanging()
  return helper ?? changing
}

export const useNow = (): Now => ({ block: useChangeBlock() })

/** A reason that stays on view: a disabled button says nothing by itself. */
export const Why = ({ children }: { children: ReactNode }) => (
  <p className="min-w-0 grow basis-[320px] text-[12px] leading-snug text-muted" data-testid="slow-why">
    {children}
  </p>
)

/** Shorter ones need no word about how long they take. */
const LONG_MS = 5000

/** Up to two minutes may pass here, and the page must not look as if it had stopped. */
export function Reading({ id }: { id: ReadingId }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(clock)
  }, [])
  const ms = now - (readingSince(id) ?? now)
  return <>Czytam…{ms >= LONG_MS && <span className="num"> {formatDuration(ms)}. Zaraz po włączeniu komputera trwa to dłużej.</span>}</>
}

/** A reading that is on its way or failed; null when there is something to show. */
export function Waiting({ of, id }: { of: Loaded<unknown>; id: ReadingId }) {
  if (of.data) return null
  if (!of.error)
    return (
      <p className="px-5 py-4 text-muted">
        <Reading id={id} />
      </p>
    )
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-4" role="alert" data-testid="slow-error">
      <p className="text-danger">{of.error}</p>
      <button type="button" className="btn" onClick={() => void load(id)}>
        Spróbuj ponownie
      </button>
    </div>
  )
}

function useAgain(ids: readonly ReadingId[]): [boolean, () => void] {
  const [reading, setReading] = useState(false)
  const read = (): void => {
    setReading(true)
    void load(...ids).finally(() => setReading(false))
  }
  return [reading, read]
}

/** Over a list that could not be read again: it stays on view, and says from when it is. */
export function StaleReading({ id }: { id: ReadingId }) {
  const { data, error, readAt } = useSlow((s) => s.read[id])
  const [reading, read] = useAgain([id])
  return data && error ? <Stale error={error} at={readAt ?? null} reading={reading} onRetry={read} data-testid="slow-stale" /> : null
}

/** Reads again and says that it does: some readings take ten seconds, and what is on view stays as it was. */
export function Again({ ids, className, ...rest }: { ids: readonly ReadingId[]; className?: string; 'data-testid': string }) {
  const [reading, read] = useAgain(ids)
  return (
    <button type="button" className={cx('btn', className)} disabled={reading} aria-busy={reading} onClick={read} data-testid={rest['data-testid']}>
      {reading ? 'Czytam…' : 'Odśwież'}
    </button>
  )
}

export function Bar({ children, className }: { children: ReactNode; className?: string }) {
  const bar = useToastLift<HTMLElement>()
  return (
    <section ref={bar} className={cx('flex max-h-[45%] shrink-0 flex-col justify-center gap-1.5 overflow-y-auto border-t border-line bg-side px-5 py-2', className ?? 'min-h-[60px]')} aria-label="Zaznaczona pozycja" data-testid="slow-bar">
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
  /** The menu of the right button: the same actions as in the bar. */
  menu: (row: R) => MenuEntry[]
  gaps?: readonly string[]
  empty: string
}

/**
 * A list whose chosen row has its details and buttons below it. At first the top row is chosen, and that choice stays with
 * it: whatever moves on the list later, the buttons never come to stand for another entry by themselves.
 */
export function EntryList<R extends { id: string; name: string }>(p: EntryListProps<R>) {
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
  const [menu, setMenu] = useState<{ id: string; at: Point } | null>(null)
  const inMenu = menu && rows.find((r) => r.id === menu.id)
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
            onMenu={(i, at) => setMenu({ id: rows[i]!.id, at })}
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
      {menu && inMenu && <ContextMenu label={inMenu.name} heading at={menu.at} items={p.menu(inMenu)} onClose={() => setMenu(null)} />}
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

/** The buttons of an offer; `beside` goes with the one it is named after. */
export function Buttons({ offer, beside = {} }: { offer: Offer; beside?: Record<string, ReactNode> }) {
  return (
    <>
      {offer.actions.map((a) => {
        const button = (
          <button key={a.testId} type="button" className={cx('btn', a.main && 'btn-accent')} disabled={a.off !== null} title={a.off ?? a.note} onClick={a.run} data-testid={a.testId}>
            {a.label}
          </button>
        )
        return beside[a.testId] ? (
          <span key={a.testId} className="flex items-center gap-1.5">
            {button}
            {beside[a.testId]}
          </span>
        ) : (
          button
        )
      })}
      {offer.why && <Why>{offer.why}</Why>}
    </>
  )
}

/** „Odinstaluj program” for the file of a chosen thing, and what is known of its program. `guarded`: of that thing. */
export function useUninstall(program: string | null, guarded: Protected | null): { actions: Action[]; words: string | null } {
  const data = usePrograms((s) => s.data)
  const uninstalling = usePrograms((s) => s.uninstalling)
  const error = usePrograms((s) => s.error)
  if (!program) return { actions: [], words: null }
  if (!data) return { actions: [], words: error ? `Nie wiadomo, do którego programu należy ten plik. ${error}` : null }
  const choices = uninstallsAt(program, { data, uninstalling })
  if (!choices.length) return { actions: [], words: null }
  const names = `Program: ${choices.map((c) => c.program.name).join(', ')}.`
  const never = choices.length === 1 && !choices[0]!.program.canUninstall ? ` ${choices[0]!.why}` : ''
  return { actions: uninstallActions(choices, (p) => uninstallHere(p, guarded)), words: names + never }
}

/** What stands in the bar of a chosen entry: its details, then what can be done with it. */
export function EntryBar({ children, offer, program, guarded, beside }: { children: ReactNode; offer: Offer; program: string | null; guarded: Protected | null; beside?: Record<string, ReactNode> }) {
  const uninstall = useUninstall(program, guarded)
  return (
    <>
      <div className="min-w-0">
        {children}
        {guarded && guarded.warning !== offer.why && <p className="text-[12px] leading-snug text-warn">{guarded.warning}</p>}
        {uninstall.words && (
          <p className="text-[12px] text-muted" data-testid="slow-program">
            {uninstall.words}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Buttons offer={{ ...offer, actions: [...offer.actions, ...uninstall.actions] }} beside={beside} />
      </div>
    </>
  )
}

/** The menu of a row: what its bar offers, and the path. */
export const rowMenu = (offer: Offer, program: string | null, guarded: Protected | null): MenuEntry[] => {
  const uninstall = program ? uninstallActions(uninstallsAt(program), (p) => uninstallHere(p, guarded)) : []
  return [...offerMenu(offer), ...offerMenu({ actions: uninstall, why: null }).filter(() => uninstall.length > 0), ...(program ? [{ kind: 'separator' } as const, { label: 'Kopiuj ścieżkę', onPick: () => copyPath(program), testId: 'menu-copy' }] : [])]
}

export function WarnDialog() {
  const warn = useSlow((s) => s.warn)
  if (!warn) return null
  const close = () => useSlow.setState({ warn: null })
  return (
    <Dialog
      title={warn.title}
      onClose={close}
      data-testid="warn-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={close} data-autofocus="">
            {warn.no}
          </button>
          <button type="button" className="btn btn-accent" onClick={warn.go} data-testid="warn-confirm">
            {warn.yes}
          </button>
        </>
      }
    >
      <p className="leading-snug" data-testid="warn-text">
        {warn.warning}
      </p>
      {warn.note && <p className="leading-snug text-muted">{warn.note}</p>}
    </Dialog>
  )
}
