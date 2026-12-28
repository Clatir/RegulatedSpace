/** Looking for files and folders of the scan by name, kind, size and age. */
import { useCallback, useEffect, useState } from 'react'
import type { KindId, KindRow, NodeRow, ScanOverview, SearchPage, SearchQuery } from '@shared/api'
import { counted, formatDate, formatExactBytes, formatNumber, formatSize, shortPath, shownName } from '@shared/format'
import { EmptyState } from '../../../components/ui'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { usePagedRows } from '../../../lib/pagedRows'
import { LoadError } from '../LoadError'
import { folderOf, KindOfRow, Marks, sizeOf, Swatch } from '../parts'
import { NO_SEARCH, revealInExplorer, select, showInFolders, tableMarks, useDisk, type Search } from '../store'

const MB = 1024 ** 2
const GB = 1024 ** 3
const DAY = 86_400_000
/** Typing rests for so long before the names are gone through. */
const REST_MS = 250

const SIZES: [number, string][] = [
  [0, 'dowolny'],
  [MB, 'od 1 MB'],
  [10 * MB, 'od 10 MB'],
  [100 * MB, 'od 100 MB'],
  [GB, 'od 1 GB'],
  [10 * GB, 'od 10 GB']
]
const AGES: [number, string][] = [
  [0, 'kiedykolwiek'],
  [-7, 'w ostatnich 7 dniach'],
  [-30, 'w ostatnich 30 dniach'],
  [182, 'ponad pół roku temu'],
  [365, 'ponad rok temu'],
  [730, 'ponad 2 lata temu']
]

/** Days are counted back from the scan: that is when the dates were read. */
export function queryOf(s: Search, scannedAt: number): Omit<SearchQuery, 'offset' | 'limit'> | null {
  const text = s.text.trim()
  if (!text && !s.kind && !s.minBytes && !s.days) return null
  return {
    text,
    ...(s.what && { what: s.what }),
    ...(s.kind && { kind: s.kind }),
    ...(s.minBytes && { minBytes: s.minBytes }),
    ...(s.days > 0 && { before: scannedAt - s.days * DAY }),
    ...(s.days < 0 && { after: scannedAt + s.days * DAY })
  }
}

function Choice<T extends string | number>({ label, value, options, onChange, testId }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; testId: string }) {
  return (
    <label className="flex items-center gap-1.5 text-[12px] text-muted">
      {label}
      <select className="input w-auto" value={String(value)} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])} data-testid={testId}>
        {options.map(([v, text]) => (
          <option key={String(v)} value={String(v)}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

/** A file with more names is one file: the further names are said apart, so that the count is the one of „Rodzaje”. */
const foundWords = ({ found, links }: { found: number; links: number }): string =>
  `${counted(found - links, 'pozycja', 'pozycje', 'pozycji')}${links ? ` i ${counted(links, 'dalsza nazwa', 'dalsze nazwy', 'dalszych nazw')} tych samych plików` : ''}`

const NOTHING: SearchPage = { rows: [], total: 0, found: 0, links: 0, bytes: 0 }

export function SearchView({ overview, kinds }: { overview: ScanOverview; kinds: KindRow[] }) {
  const scanId = overview.id
  const wanted = useDisk((s) => s.search)
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const marked = useDisk((s) => s.marked)
  const [asked, setAsked] = useState(wanted)
  const [sum, setSum] = useState<{ key: string; found: number; links: number; bytes: number } | null>(null)
  const [cursor, setCursor] = useState(-1)
  useEffect(() => {
    if (asked === wanted) return
    const timer = setTimeout(() => {
      setCursor(-1)
      setAsked(wanted)
    }, asked.text === wanted.text ? 0 : REST_MS)
    return () => clearTimeout(timer)
  }, [asked, wanted])

  const query = queryOf(asked, overview.finishedAt)
  const key = JSON.stringify(query)
  const source = useCallback(
    async (offset: number, limit: number): Promise<SearchPage> => {
      const q = JSON.parse(key) as Omit<SearchQuery, 'offset' | 'limit'> | null
      const page = q ? await window.rs.scan.search(scanId, { ...q, offset, limit }) : NOTHING
      setSum({ key, found: page.found, links: page.links, bytes: page.bytes })
      return page
    },
    [scanId, key]
  )
  const rows = usePagedRows<NodeRow>(source, `${scanId} ${key}`, rev)
  const node = selected && 'node' in selected ? selected.node : null
  const at = node !== null && rows.rowAt(cursor)?.id === node ? cursor : -1
  const change = (part: Partial<Search>): void => useDisk.setState((s) => ({ search: { ...s.search, ...part }, marked: [], scroll: { ...s.scroll, search: 0 } }))
  const kindOptions: [KindId | '', string][] = [['', 'każdy'], ...kinds.map((k): [KindId, string] => [k.kind, k.name])]
  const shown = sum?.key === key ? sum : null

  const columns: Column<NodeRow>[] = [
    {
      id: 'name',
      header: 'Nazwa i folder',
      width: 'minmax(0,1fr)',
      cell: (row) => (
        <span className="flex min-w-0 flex-col leading-tight" title={shortPath(row.path)}>
          <span className="flex min-w-0 items-center gap-1.5">
            <KindOfRow dir={row.dir} />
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
          <span className="truncate">{kinds.find((k) => k.kind === row.kind)?.name ?? ''}</span>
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
    { id: 'mtime', header: 'Zmieniony', width: '112px', align: 'right', cell: (row) => formatDate(row.mtime) }
  ]

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line px-5 py-1.5">
        <input
          type="search"
          autoFocus
          className="input w-[220px]"
          placeholder="Nazwa, np. umowa 2024 albo *.psd"
          aria-label="Szukaj po nazwie"
          value={wanted.text}
          maxLength={1000}
          onChange={(e) => change({ text: e.target.value })}
          data-testid="search-text"
        />
        <Choice label="Co" value={wanted.what} options={[['', 'pliki i foldery'], ['files', 'pliki'], ['folders', 'foldery']]} onChange={(what) => change({ what })} testId="search-what" />
        <Choice label="Rodzaj" value={wanted.kind} options={kindOptions} onChange={(kind) => change({ kind })} testId="search-kind" />
        <Choice label="Rozmiar" value={wanted.minBytes} options={SIZES} onChange={(minBytes) => change({ minBytes })} testId="search-size" />
        <Choice label="Zmieniony" value={wanted.days} options={AGES} onChange={(days) => change({ days })} testId="search-age" />
        {wanted !== NO_SEARCH && queryOf(wanted, 0) && (
          <button type="button" className="btn" onClick={() => change(NO_SEARCH)}>
            Wyczyść
          </button>
        )}
      </div>
      {query && shown && shown.found > 0 && (
        <p className="num shrink-0 border-b border-line px-5 py-1.5 text-[12px] text-muted" role="status" data-testid="search-sum">
          {foundWords(shown)}, razem na dysku {formatSize(shown.bytes)}.{rows.total !== null && rows.total < shown.found && ` Lista pokazuje ${formatNumber(rows.total)} największych.`}
        </p>
      )}
      {rows.error ? (
        <LoadError>{rows.error}</LoadError>
      ) : !query ? (
        <EmptyState why="Wpisz część nazwy albo wybierz rodzaj, rozmiar lub datę. Szukam w wyniku tego skanu, nie na dysku." />
      ) : rows.total === 0 ? (
        <EmptyState why="Nic takiego nie ma w tym skanie." />
      ) : (
        <VirtualTable
          label="Znalezione"
          data-testid="search-table"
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
            if (row?.dir) showInFolders(row.id)
            else if (row) void revealInExplorer(scanId, row.id)
          }}
          onMenu={(i, point) => {
            const row = rows.rowAt(i)
            if (row) useDisk.setState({ menu: { at: point, row, path: row.path, scanId } })
          }}
          initialScroll={useDisk.getState().scroll.search}
          onScrollTop={(top) => void (useDisk.getState().scroll.search = top)}
        />
      )}
    </>
  )
}
