/** „Stare pliki” (D38): large files nobody has opened for long, from the scan of the chosen disk. */
import { useCallback, useEffect, useState } from 'react'
import type { NodeRow, OldFiles, ScanOverview } from '@shared/api'
import { counted, formatDate, formatDateTime, formatExactBytes, formatSize, shortPath, shownName } from '@shared/format'
import { EmptyState, PageFrame } from '../../components/ui'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { usePagedRows } from '../../lib/pagedRows'
import { go } from '../../store/nav'
import { LeftCopies } from '../move/LeftCopies'
import { MoveStrip } from '../move/MoveStrip'
import { Uninstalling } from '../programs/Dialogs'
import { DetailsBar } from '../scan/DetailsBar'
import { diskList, diskName } from '../scan/disks'
import { LoadError } from '../scan/LoadError'
import { folderOf, Marks, sizeOf } from '../scan/parts'
import { deleteKey, PlaceWindows } from '../scan/PlaceWindows'
import { chooseDisk, currentDisk, currentScan, loadDisk, reloadScans, revealInExplorer, select, tableMarks, useDisk } from '../scan/store'
import { useAsked } from '../scan/useAsked'
import { AGES, SIZES, useOld } from './store'

const DATE_WORDS = (on: boolean | null, network: boolean): string =>
  on
    ? 'Liczy się data ostatniego otwarcia albo zmiany, zależnie od tego, co było później.'
    : `${on === null ? `Nie wiadomo, czy ${network ? 'serwer' : 'Windows na tym komputerze'} zapisuje, kiedy plik był otwarty` : 'Windows na tym komputerze nie zapisuje, kiedy plik był otwarty'}, więc liczy się data ostatniej zmiany. Film oglądany wczoraj też może tu być.`
/** What was chosen on another page is not on this list, and after a change of the filter it may not be either. */
const clear = (): void => useDisk.setState({ selected: null, marked: [], menu: null })

function List({ overview }: { overview: ScanOverview }) {
  const { minBytes, days } = useOld()
  const scanId = overview.id
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const marked = useDisk((s) => s.marked)
  const [cursor, setCursor] = useState(-1)
  const [sum, setSum] = useState<Pick<OldFiles, 'total' | 'alloc' | 'programsKnown'> | null>(null)
  const source = useCallback(
    async (offset: number, limit: number) => {
      const r = await window.rs.scan.old(scanId, { minBytes, days, offset, limit })
      setSum({ total: r.total, alloc: r.alloc, programsKnown: r.programsKnown })
      return r
    },
    [scanId, minBytes, days]
  )
  const rows = usePagedRows<NodeRow>(source, `${scanId} ${minBytes} ${days}`, rev)
  const opened = overview.lastAccessOn === true
  const node = selected && 'node' in selected ? selected.node : null
  const at = cursor >= 0 && node !== null && rows.rowAt(cursor)?.id === node ? cursor : -1
  useEffect(() => {
    setCursor(-1)
    clear()
  }, [minBytes, days])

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
    ...(opened ? [{ id: 'atime', header: 'Otwarty', width: '112px', align: 'right' as const, cell: (row: NodeRow) => formatDate(row.atime) }] : []),
    { id: 'mtime', header: 'Zmieniony', width: '112px', align: 'right', cell: (row) => formatDate(row.mtime) }
  ]
  return (
    <>
      <p className="shrink-0 border-b border-line px-5 py-2 leading-snug text-muted" data-testid="old-date">
        {DATE_WORDS(overview.lastAccessOn, overview.volume.kind === 'network')} Bez plików Windowsa, programów, gier, kodu i Kosza.
        {sum && !sum.programsKnown && <span className="text-warn"> Lista programów jest niepełna, więc mogą tu być też pliki programów i gier.</span>}
        {sum && sum.total > 0 && (
          <span className="num ml-2 font-medium text-fg" data-testid="old-sum">
            {counted(sum.total, 'plik', 'pliki', 'plików')}, {formatSize(sum.alloc)}
          </span>
        )}
      </p>
      <div className="flex min-h-[200px] flex-1 flex-col" data-testid="view-old">
        {rows.error ? (
          <LoadError>{rows.error}</LoadError>
        ) : rows.total === 0 ? (
          <EmptyState why="Nie ma tu plików, które są tak duże i leżą tak długo. Zmniejsz rozmiar albo czas." data-testid="old-empty" />
        ) : (
          <VirtualTable
            label="Stare pliki"
            data-testid="old-table"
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
      </div>
      <DetailsBar overview={overview} move several />
    </>
  )
}

export function OldPage() {
  useEffect(() => {
    loadDisk()
    clear()
    return clear
  }, [])
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  const lost = useDisk((s) => s.scansError)
  const key = useDisk(currentDisk)
  const scan = useDisk(currentScan)
  const rev = useDisk((s) => s.rev)
  const { minBytes, days } = useOld()
  const overview = useAsked(scan ? `overview ${scan.id}` : null, rev, () => window.rs.scan.overview(scan!.id))
  const disks = volumes && scans ? diskList(volumes, scans) : []
  const toDisk = { label: 'Przejdź do Dysku', run: () => go('disk') }

  return (
    <PageFrame title="Stare pliki" fill>
      <div className="flex min-h-0 flex-1 flex-col" onKeyDown={deleteKey}>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-1.5 text-[12px] text-muted">
          <label className="flex items-center gap-2">
            Dysk
            <select className="input w-auto" value={key ?? ''} onChange={(e) => chooseDisk(e.target.value)} disabled={!disks.length} data-testid="old-disk">
              {disks.map((d) => (
                <option key={d.key} value={d.key}>
                  {diskName(d.info)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Rozmiar
            <select className="input w-auto" value={minBytes} onChange={(e) => useOld.setState({ minBytes: Number(e.target.value) })} data-testid="old-size">
              {SIZES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Nieruszane od
            <select className="input w-auto" value={days} onChange={(e) => useOld.setState({ days: Number(e.target.value) })} data-testid="old-days">
              {AGES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {scan && <span className="num ml-auto">Skan z {formatDateTime(scan.finishedAt)}</span>}
        </div>
        <MoveStrip />
        <Uninstalling />
        <LeftCopies className="mx-5 mt-2" />
        {!volumes || !scans ? null : lost ? (
          <LoadError retry={() => void reloadScans()}>Nie udało się odczytać historii skanów. {lost}</LoadError>
        ) : !disks.length ? (
          // A computer has a disk: none on either list means that the list was not read.
          <EmptyState why="Nie udało się odczytać listy dysków, więc nie wiadomo, co na nich leży." />
        ) : !scan ? (
          <EmptyState why="Ten dysk nie był jeszcze skanowany, więc nie wiadomo, co na nim leży." action={toDisk} data-testid="old-no-scan" />
        ) : overview.error ? (
          <LoadError>Nie udało się otworzyć wyniku skanu. {overview.error}</LoadError>
        ) : overview.data ? (
          <List key={scan.id} overview={overview.data} />
        ) : (
          <p className="px-5 py-4 text-muted">Wczytuję wynik skanu…</p>
        )}
      </div>
      <PlaceWindows scan={scan} view="old" />
    </PageFrame>
  )
}
