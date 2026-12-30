/** What lies in the quarantine: the ready ones on top, several to be chosen, put back or removed for good. */
import { useDeferredValue, useEffect, useMemo, useRef } from 'react'
import { counted, formatDate, formatDateTime, formatNumber, formatSize, shownName } from '@shared/format'
import { QUARANTINE_DAYS, type QuarantineItem } from '@shared/quarantine'
import { cx, EmptyState } from '../../components/ui'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { keepFocus } from '../../lib/focus'
import { nextOrder } from '../../lib/lists'
import { useToastLift } from '../../lib/useToastLift'
import { go } from '../../store/nav'
import { useHelperInTheWay } from '../scan/HelperBanner'
import { copyPath } from '../scan/store'
import { BinProgress } from './BinProgress'
import { askPurge, showPurge, usePurge } from './purge'
import { reloadBin, restore, useBin } from './store'
import { BIN_COLUMNS, emptyNote, findInQuarantine, foreignNote, leftWords, returnWords, sharedNote, sortQuarantine, totalsOf } from './words'

const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')
const files = (n: number): string => counted(n, 'plik', 'pliki', 'plików')

function AllBox({ all, some, label, onChange }: { all: boolean; some: boolean; label: string; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => void (box.current!.indeterminate = some && !all), [some, all])
  return (
    <label className="flex items-center gap-2 text-[12px]">
      <input ref={box} type="checkbox" className="accent-accent" checked={all} onChange={(e) => onChange(e.target.checked)} data-testid="bin-all" />
      {label}
    </label>
  )
}

function List({ items }: { items: QuarantineItem[] }) {
  const ticked = useBin((s) => s.ticked)
  const selected = useBin((s) => s.selected)
  const removing = usePurge((s) => s.purge?.going ?? false)
  const windowOpen = usePurge((s) => s.purge !== null && !s.purge.hidden)
  const busy = useBin((s) => s.progress !== null) || removing
  const bar = useToastLift<HTMLElement>()
  const now = Date.now()
  // Many thousands of things may lie here, and a click on one of them must not count them all anew.
  const { ready, sum, returns, readySum } = useMemo(() => {
    const ready = sortQuarantine(items.filter((r) => r.expired))
    return { ready, sum: totalsOf(items), returns: returnWords(items), readySum: totalsOf(ready) }
  }, [items])
  const search = useBin((s) => s.search)
  const sought = useDeferredValue(search)
  const order = useBin((s) => s.order)
  const rows = useMemo(() => sortQuarantine(findInQuarantine(items, sought), order), [items, sought, order])
  // Only what is on view may go: a thing ticked before the search is counted apart, and no button touches it.
  const { chosen, chosenSum, unseen } = useMemo(() => {
    const chosen = ticked.size ? rows.filter((r) => ticked.has(r.id)) : []
    return { chosen, chosenSum: totalsOf(chosen), unseen: ticked.size && rows.length < items.length ? items.filter((r) => ticked.has(r.id)).length - chosen.length : 0 }
  }, [items, rows, ticked])
  // Then both buttons would do the same.
  const allReady = ready.length === items.length
  const at = useMemo(() => (selected === null ? -1 : rows.findIndex((r) => r.id === selected)), [rows, selected])
  const row = rows[at]

  const setTicked = (ticked: ReadonlySet<string>) => useBin.setState({ ticked })
  const tick = (id: string) => {
    const next = new Set(ticked)
    if (!next.delete(id)) next.add(id)
    setTicked(next)
  }
  const marks = {
    any: chosen.length > 0,
    has: (i: number) => ticked.has(rows[i]?.id ?? ''),
    toggle: (i: number) => tick(rows[i]!.id),
    range: (from: number, to: number) => setTicked(new Set([...ticked, ...rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((r) => r.id)])),
    // The boxes are on view, so a click on a row does not empty them.
    clear: () => undefined
  }
  const ask = (what: QuarantineItem[]) => askPurge(what, 'Usunąć trwale?')

  const columns: Column<QuarantineItem>[] = [
    {
      id: 'tick',
      header: '',
      width: '40px',
      cell: (r) => (
        <input
          type="checkbox"
          tabIndex={-1}
          className="accent-accent"
          aria-label={`Zaznacz: ${r.path}`}
          checked={ticked.has(r.id)}
          // The row takes the click, so that a range with Shift starts here.
          readOnly
          data-testid="bin-tick"
        />
      )
    },
    {
      id: 'path',
      header: 'Skąd',
      sortKey: 'path',
      width: 'minmax(0,1fr)',
      cell: (r) => (
        <span className="min-w-0 leading-tight whitespace-normal" title={r.path}>
          <span className={cx('break-all', r.foreign ? 'line-clamp-1' : 'line-clamp-2')} data-testid="row-path">
            {shownName(r.path)}
          </span>
          {r.foreign && (
            <span className="block truncate text-[12px] text-warn" data-testid="row-foreign">
              {foreignNote(r)}
            </span>
          )}
        </span>
      )
    },
    { id: 'when', header: 'Przeniesiono', sortKey: 'when', width: '116px', align: 'right', cell: (r) => formatDate(r.movedAt) },
    {
      id: 'bytes',
      header: 'Rozmiar',
      sortKey: 'bytes',
      width: '92px',
      align: 'right',
      cell: (r) => <span data-testid="row-size">{formatSize(r.bytes)}</span>
    },
    {
      id: 'left',
      header: 'Zostało',
      sortKey: 'left',
      width: '152px',
      cell: (r) => (
        <span className={cx('text-[12px]', r.expired ? 'font-medium text-warn' : 'text-muted')} data-testid="row-left">
          {leftWords(r, now)}
        </span>
      )
    }
  ]

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-1.5">
        <div className="min-w-[280px] flex-1">
          <p className="num font-medium" data-testid="bin-sum">
            W kwarantannie: {positions(items.length)}, {files(sum.files)}, {formatSize(sum.bytes)}.
          </p>
          <p className="text-[12px] leading-snug text-muted">Miejsce wróci dopiero po usunięciu stąd. Nic nie znika samo, także po {QUARANTINE_DAYS} dniach.</p>
          {returns && (
            <p className="num text-[12px] leading-snug text-muted" data-testid="bin-returns">
              {returns}
            </p>
          )}
        </div>
        <span className="flex flex-wrap gap-2">
          {ready.length > 0 && !allReady && (
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => askPurge(ready, 'Opróżnić to, co jest gotowe do usunięcia?')}
              disabled={busy}
              data-testid="bin-empty-ready"
            >
              Opróżnij gotowe do usunięcia: {formatSize(readySum.bytes)}…
            </button>
          )}
          {items.length > 0 && (
            <button
              type="button"
              className={cx('btn', allReady && 'btn-accent')}
              onClick={() => askPurge(items, 'Opróżnić kwarantannę?', emptyNote(items, rows.length))}
              disabled={busy}
              data-testid="bin-empty-all"
            >
              Opróżnij kwarantannę: {formatSize(sum.bytes)}…
            </button>
          )}
        </span>
        <span className="flex items-center gap-3 text-[12px]">
          {rows.length < items.length && (
            <span className="num text-muted" role="status" data-testid="bin-found">
              {formatNumber(rows.length)} z {formatNumber(items.length)}
            </span>
          )}
          <input type="search" className="input w-[180px]" placeholder="Szukaj" aria-label="Szukaj w kwarantannie" value={search} onChange={(e) => useBin.setState({ search: e.target.value })} data-testid="bin-search" />
        </span>
      </div>
      <div className="flex min-h-[40px] shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-1">
        <AllBox
          all={rows.length > 0 && chosen.length === rows.length}
          some={chosen.length > 0}
          label={rows.length < items.length ? `Zaznacz pasujące: ${formatNumber(rows.length)}` : 'Zaznacz wszystkie'}
          onChange={(on) => {
            const next = new Set(ticked)
            for (const r of rows) {
              if (on) next.add(r.id)
              else next.delete(r.id)
            }
            setTicked(next)
          }}
        />
        {chosen.length > 0 ? (
          <>
            <span className="num text-[12px] text-muted" data-testid="bin-chosen">
              Zaznaczone: {positions(chosen.length)}, {formatSize(chosenSum.bytes)}
              {unseen > 0 && `. Zasłonięte przez szukanie: ${formatNumber(unseen)}, przyciski ich nie ruszą.`}
            </span>
            <span className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                className="btn"
                onClick={(e) => {
                  keepFocus(e.currentTarget)
                  void restore(chosen.map((r) => r.id))
                }}
                disabled={busy}
                data-testid="bin-restore"
              >
                Przywróć zaznaczone
              </button>
              <button type="button" className="btn" onClick={() => ask(chosen)} disabled={busy} data-testid="bin-purge">
                Usuń trwale: {formatSize(chosenSum.bytes)}…
              </button>
            </span>
          </>
        ) : (
          <span className="text-[12px] text-muted" data-testid="bin-none">
            {unseen > 0 ? `Zaznaczone pozycje zasłania szukanie: ${formatNumber(unseen)}.` : 'Zaznacz pola (także spacją, Ctrl albo Shift), żeby przywrócić lub usunąć kilka naraz.'}
          </span>
        )}
      </div>
      {busy && !windowOpen && (
        <div className="flex shrink-0 items-end gap-3 border-b border-line px-5 py-1.5" data-testid="bin-strip">
          <div className="min-w-0 flex-1">
            <BinProgress or={removing ? 'liczenie' : 'przywrocenie'} />
          </div>
          {removing && (
            <button type="button" className="btn shrink-0" onClick={showPurge} data-testid="purge-show">
              Pokaż okno
            </button>
          )}
        </div>
      )}
      {!rows.length && (
        <div className="flex flex-col items-start gap-3 px-5 py-4" data-testid="bin-nothing">
          <p className="text-muted">Nic w kwarantannie nie pasuje do szukania.</p>
          <button type="button" className="btn" onClick={() => useBin.setState({ search: '' })}>
            Pokaż wszystkie
          </button>
        </div>
      )}
      <div className={cx('flex min-h-[160px] flex-1 flex-col', !rows.length && 'hidden')}>
        <VirtualTable
          label="Zawartość kwarantanny"
          data-testid="bin-table"
          columns={columns}
          total={rows.length}
          rowAt={(i) => rows[i]}
          rowHeight={48}
          sort={order}
          onSort={(key) => useBin.setState({ order: nextOrder(order, key, BIN_COLUMNS) })}
          selected={at}
          onSelect={(i) => useBin.setState({ selected: rows[i]!.id })}
          marks={marks}
          onKey={(e, i) => {
            if (e.key === 'Delete') {
              e.preventDefault()
              if (!busy) ask(chosen.length ? chosen : [rows[i]!])
            }
          }}
        />
      </div>
      <section ref={bar} className="flex min-h-[60px] shrink-0 flex-col justify-center gap-1 border-t border-line bg-side px-5 py-1.5" aria-label="Zaznaczona pozycja" data-testid="bin-details">
        {row ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="min-w-[320px] flex-1">
              <div className="selectable font-medium break-all" data-testid="bin-path">
                {shownName(row.path)}
              </div>
              <div className="num text-[12px] leading-snug text-muted">
                {[`przeniesiono ${formatDateTime(row.movedAt)}`, row.reason, row.dir ? files(row.files) : null, formatSize(row.bytes), row.partial ? 'to, co zostało po przerwanym usuwaniu' : null, leftWords(row, now)].filter(Boolean).join(' · ')}
              </div>
              {row.foreign && (
                <div className="text-[12px] leading-snug text-warn" data-testid="bin-foreign">
                  {row.foreign === 'obca' ? 'Przeniesiona na innym komputerze albo przez kogoś innego. „Przywróć” najpierw zapyta i pokaże, dokąd trafi.' : 'Nie wiadomo, kto ją tu przeniósł. „Przywróć” najpierw zapyta i pokaże, dokąd trafi.'}
                </div>
              )}
              {row.shared && (
                <div className="text-[12px] leading-snug text-muted" data-testid="bin-shared">
                  {sharedNote(row)}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn"
                onClick={(e) => {
                  keepFocus(e.currentTarget)
                  void restore([row.id])
                }}
                disabled={busy}
                data-testid="row-restore"
              >
                Przywróć
              </button>
              <button type="button" className="btn" onClick={() => ask([row])} disabled={busy} data-testid="row-purge">
                Usuń trwale: {formatSize(row.bytes)}…
              </button>
              <button type="button" className="btn" onClick={() => copyPath(row.path)}>
                Kopiuj ścieżkę
              </button>
            </div>
          </div>
        ) : (
          <p className="text-muted">Zaznacz pozycję, żeby zobaczyć pełną ścieżkę, przywrócić ją albo usunąć.</p>
        )}
      </section>
    </>
  )
}

/** Things that lie there and are not on the list: silence would say that the list is whole. */
function Gaps({ gaps }: { gaps: readonly string[] }) {
  if (!gaps.length) return null
  return (
    <div className="shrink-0 border-b border-line px-5 py-1.5 text-warn" role="status" data-testid="bin-gaps">
      <p className="font-medium">Lista nie obejmuje wszystkiego. Tego nie da się stąd przywrócić ani usunąć:</p>
      <ul className="max-h-[72px] overflow-y-auto text-[12px] leading-snug">
        {gaps.map((g) => (
          <li key={g} className="break-words">
            {shownName(g)}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ContentTab() {
  const gaps = useBin((s) => s.gaps)
  const items = useBin((s) => s.items)
  const error = useBin((s) => s.error)
  const readAt = useBin((s) => s.readAt)
  const noHelper = useHelperInTheWay()
  // The banner above says what is wrong and offers the way out; a second try would end the same.
  if (error && noHelper) return <p className="px-5 py-4 text-muted">Nie wiadomo, co leży w kwarantannie.</p>
  if (error && !items)
    return (
      <div className="flex flex-col items-start gap-3 px-5 py-4" role="alert" data-testid="bin-error">
        <p className="text-danger">Nie udało się odczytać kwarantanny, więc nie wiadomo, co w niej leży. {error}</p>
        <div className="flex gap-2">
          <button type="button" className="btn btn-accent" onClick={() => void reloadBin()}>
            Spróbuj ponownie
          </button>
          <button type="button" className="btn" onClick={() => go('settings')}>
            Przejdź do Ustawień
          </button>
        </div>
      </div>
    )
  if (!items) return <p className="px-5 py-4 text-muted">Czytam kwarantannę…</p>
  const old = error && (
    <div className="flex shrink-0 items-center gap-4 border-b border-line px-5 py-1.5" role="alert" data-testid="bin-old">
      <p className="min-w-0 flex-1 leading-snug text-warn">
        Nie udało się odświeżyć listy, więc nie wiadomo, co leży tu teraz. To stan z {formatDateTime(readAt)}. {error}
      </p>
      <button type="button" className="btn shrink-0" onClick={() => void reloadBin()}>
        Spróbuj ponownie
      </button>
    </div>
  )
  if (!items.length && gaps.length) return <Gaps gaps={gaps} />
  if (!items.length && !old)
    return (
      <EmptyState
        why="Kwarantanna jest pusta. Trafia tu to, co usuwasz na ekranach „Dysk”, „Stare pliki” i „Czyszczenie”, oryginały plików przeniesionych na inny dysk i to, co zostaje po odinstalowanych programach. Nic nie znika stąd samo."
        action={{ label: 'Przejdź do Dysku', run: () => go('disk') }}
        data-testid="bin-empty"
      />
    )
  return (
    <>
      {old}
      <Gaps gaps={gaps} />
      <List items={items} />
    </>
  )
}
