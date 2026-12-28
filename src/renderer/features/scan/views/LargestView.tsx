/** The largest files of the disk with the folders they lie in; one kind or all. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { KindId, KindRow, NodeRow, ScanOverview } from '@shared/api'
import { csvDate } from '@shared/csv'
import { formatDate, formatExactBytes, formatNumber, shortPath, shownName } from '@shared/format'
import { allPages, SaveList } from '../../../components/SaveList'
import { EmptyState } from '../../../components/ui'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { usePagedRows } from '../../../lib/pagedRows'
import { LoadError } from '../LoadError'
import { folderOf, Marks, sizeOf, Swatch } from '../parts'
import { revealInExplorer, select, tableMarks, useDisk } from '../store'

/** How far down the engine's list goes (src/scan/view.ts). */
const LIMIT = 5000

export function LargestView({ overview, kinds }: { overview: ScanOverview; kinds: KindRow[] }) {
  const scanId = overview.id
  const kind = useDisk((s) => s.largestKind)
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const marked = useDisk((s) => s.marked)
  const [cursor, setCursor] = useState(-1)
  const source = useCallback(
    (offset: number, limit: number) => window.rs.scan.largest(scanId, { ...(kind ? { kind } : {}), offset, limit }),
    [scanId, kind]
  )
  const rows = usePagedRows<NodeRow>(source, `${scanId} ${kind}`, rev)
  const node = selected && 'node' in selected ? selected.node : null
  const loaded = rows.rowAt(cursor)
  // End goes to a row that is still on its way: it is chosen as soon as it comes.
  const waits = cursor >= 0 && !loaded && rows.total !== null
  const at = waits || (node !== null && loaded?.id === node) ? cursor : -1
  const missed = useRef(false)
  useEffect(() => {
    if (waits) missed.current = true
    else if (missed.current && loaded) {
      missed.current = false
      select({ node: loaded.id })
    }
  }, [waits, loaded])
  const choose = (largestKind: KindId | ''): void => {
    setCursor(-1)
    useDisk.setState({ largestKind, scroll: {}, marked: [] })
  }
  const nameOfKind = (id: KindId) => kinds.find((k) => k.kind === id)?.name ?? ''

  const columns: Column<NodeRow>[] = [
    {
      id: 'name',
      header: 'Nazwa i folder',
      width: 'minmax(0,1fr)',
      cell: (row) => (
        <span className="flex min-w-0 flex-col leading-tight" title={shortPath(row.path)}>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 truncate" data-testid="row-name">
              {shownName(row.name)}
            </span>
            <Marks row={row} />
          </span>
          <span className="truncate text-[12px] text-muted">{folderOf(row.path, row.name)}</span>
        </span>
      )
    },
    {
      id: 'kind',
      header: 'Rodzaj',
      width: '150px',
      cell: (row) => (
        <span className="flex items-center gap-1.5 text-[12px]">
          <Swatch kind={row.kind} />
          <span className="truncate">{nameOfKind(row.kind)}</span>
        </span>
      )
    },
    {
      id: 'alloc',
      header: 'Rozmiar',
      width: '92px',
      align: 'right',
      cell: (row) => (
        <span title={formatExactBytes(row.alloc)} data-testid="row-size">
          {sizeOf(row)}
        </span>
      )
    },
    { id: 'mtime', header: 'Zmieniony', width: '112px', align: 'right', cell: (row) => formatDate(row.mtime) },
    // Windows writes down openings only on some computers; a date it does not keep would be a made-up one.
    ...(overview.lastAccessOn === true ? [{ id: 'atime', header: 'Otwarty', width: '112px', align: 'right' as const, cell: (row: NodeRow) => formatDate(row.atime) }] : [])
  ]

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-1.5">
        <label className="flex items-center gap-2 text-[12px] text-muted">
          Rodzaj
          <select
            className="input w-auto"
            value={kind}
            onChange={(e) => choose(e.target.value as KindId | '')}
            data-testid="largest-kind"
          >
            <option value="">wszystkie</option>
            {kinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
        {rows.total === LIMIT && <span className="text-[12px] text-muted">Lista obejmuje {formatNumber(LIMIT)} największych plików.</span>}
        {!!rows.total && (
          <span className="ml-auto">
            <SaveList
              name={`Największe pliki ${overview.volume.letter ?? 'sieć'}`}
              header={['Ścieżka', 'Rodzaj', 'Rozmiar na dysku (bajty)', 'Zmieniony', ...(overview.lastAccessOn === true ? ['Otwarty'] : [])]}
              rows={async () => (await allPages(source)).map((r) => [shortPath(r.path), nameOfKind(r.kind), r.alloc, csvDate(r.mtime), ...(overview.lastAccessOn === true ? [csvDate(r.atime)] : [])])}
            />
          </span>
        )}
      </div>
      {rows.error ? (
        <LoadError>{rows.error}</LoadError>
      ) : rows.total === 0 ? (
        <EmptyState why="Na tym dysku nie ma plików tego rodzaju, które zajmują miejsce." {...(kind ? { action: { label: 'Pokaż wszystkie rodzaje', run: () => choose('') } } : {})} />
      ) : (
        <VirtualTable
          label="Największe pliki"
          data-testid="largest-table"
          columns={columns}
          total={rows.total ?? 1}
          rowAt={rows.rowAt}
          onRange={rows.ensure}
          rowHeight={44}
          selected={at}
          marks={tableMarks(marked, rows.rowAt, at, rows.whole)}
          onSelect={(i) => {
            setCursor(i)
            const row = rows.rowAt(i)
            if (row) select({ node: row.id })
          }}
          initialScroll={useDisk.getState().scroll.largest}
          onScrollTop={(top) => void (useDisk.getState().scroll.largest = top)}
          onActivate={(i) => {
            const row = rows.rowAt(i)
            if (row) void revealInExplorer(scanId, row.id)
          }}
          onMenu={(i, point) => {
            const row = rows.rowAt(i)
            if (row) useDisk.setState({ menu: { at: point, row, path: row.path, scanId } })
          }}
        />
      )}
    </>
  )
}
