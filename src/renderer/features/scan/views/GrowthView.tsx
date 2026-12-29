/** What came and what went between an older scan of the disk and the one on view. */
import { useState } from 'react'
import type { Growth, GrowthRow, ScanOverview, ScanSummary, SpecialRow } from '@shared/api'
import { formatDateTime, shortPath, shownName } from '@shared/format'
import { Size } from '../../../components/Size'
import { cx, EmptyState, Segmented } from '../../../components/ui'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { weekBefore, weekFrom } from '../disks'
import { LoadError } from '../LoadError'
import { folderOf, KindOfRow } from '../parts'
import { openMenu, select, showInFolders, useDisk } from '../store'
import { useAsked } from '../useAsked'

type Line = { kind: 'place'; row: GrowthRow } | { kind: 'special'; special: SpecialRow }

const unknown = (line: Line): boolean => line.kind === 'place' && line.row.state === 'nie wiadomo'

const COUNTED: Record<NonNullable<GrowthRow['counted']>, string> = {
  tutaj: 'Przedtem ten plik liczył się przy innej nazwie. ',
  'gdzie indziej': 'Ten plik liczy się teraz przy innej nazwie. '
}

/** What the numbers of a row do not say goes before the folder. */
function secondLine(row: GrowthRow, name: string): string {
  if (row.state === 'nie wiadomo') return 'Jeden z tych skanów nie odczytał tego folderu.'
  if (row.rest) return shownName(row.path)
  return `${row.counted ? COUNTED[row.counted] : ''}${shownName(folderOf(row.path, name))}`
}

const lastPart = (path: string): string => path.replace(/\\$/, '').split('\\').at(-1) ?? path

/** More taken is the one to look at, less is what came back; the sign says the same without colour. */
const tone = (change: number): string => (change > 0 ? 'text-warn' : change < 0 ? 'text-accent' : 'text-muted')

export function GrowthView({ overview, older }: { overview: ScanOverview; older: ScanSummary[] }) {
  const chosen = useDisk((s) => s.growthOlder)
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const [cursor, setCursor] = useState(-1)
  const last = older[0]!
  const week = weekBefore(older, overview.finishedAt)
  const base = chosen === 'week' ? week : (older.find((s) => s.id === chosen) ?? last)
  // The same scan can be both the last one and the one of a week ago: then what was clicked counts.
  const against = chosen === 'week' ? 'week' : base === last ? 'last' : base === week ? 'week' : 'other'
  const compare = (growthOlder: string | null): void => useDisk.setState({ growthOlder, selected: null })
  const asked = useAsked<Growth>(base && `growth ${overview.id} ${base.id}`, rev, () => window.rs.scan.growth(overview.id, base!.id))
  const growth = asked.data
  const lines: Line[] = growth ? [...growth.rows.map((row): Line => ({ kind: 'place', row })), ...growth.special.map((special): Line => ({ kind: 'special', special }))] : []

  const matches = (line: Line | undefined): boolean => {
    if (!line || !selected) return false
    if (line.kind === 'special') return 'special' in selected && selected.special === line.special.id
    return line.row.id === null ? 'gone' in selected && selected.gone === line.row.path : 'node' in selected && selected.node === line.row.id
  }
  const at = matches(lines[cursor]) ? cursor : lines.findIndex(matches)

  const columns: Column<Line>[] = [
    {
      id: 'name',
      header: 'Miejsce',
      width: 'minmax(0,1fr)',
      cell: (line) => {
        if (line.kind === 'special')
          return (
            <span className="truncate" title={line.special.note}>
              {shownName(line.special.name)}
            </span>
          )
        const { row } = line
        const name = lastPart(row.path)
        const shown = shownName(name)
        return (
          <span className="flex min-w-0 flex-col leading-tight" title={shortPath(row.path)}>
            <span className="flex min-w-0 items-center gap-1.5">
              <KindOfRow dir={row.dir} />
              <span className="min-w-0 truncate" data-testid="row-name">
                {row.rest ? `Drobne zmiany w folderze ${shown}` : shown}
              </span>
            </span>
            <span className="truncate text-[12px] text-muted">{secondLine(row, name)}</span>
          </span>
        )
      }
    },
    { id: 'state', header: 'Co się stało', width: '104px', cell: (line) => (line.kind === 'place' ? <span className="text-[12px]">{line.row.state}</span> : null) },
    { id: 'before', header: 'Było', width: '88px', align: 'right', cell: (line) => (line.kind === 'place' && !line.row.rest ? <Size bytes={line.row.before} /> : '') },
    { id: 'after', header: 'Jest', width: '88px', align: 'right', cell: (line) => (line.kind === 'place' && !line.row.rest ? <Size bytes={line.row.after} /> : '') },
    {
      id: 'change',
      header: 'Zmiana',
      width: '104px',
      align: 'right',
      cell: (line) => {
        const change = unknown(line) ? null : line.kind === 'place' ? line.row.change : line.special.bytes
        return (
          <Size bytes={change} change className={cx('font-medium', tone(change ?? 0))} data-testid="row-change" />
        )
      }
    }
  ]

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-1.5">
        <Segmented<'last' | 'week' | 'other'>
          aria-label="Od kiedy liczyć zmiany"
          value={against}
          options={[
            { value: 'last', label: 'Od ostatniego skanu' },
            { value: 'week', label: 'W tym tygodniu' }
          ]}
          onChange={(v) => compare(v === 'week' ? 'week' : null)}
          data-testid="growth-against"
        />
        <label className="flex items-center gap-2 text-[12px] text-muted">
          Porównaj ze skanem z
          <select className="input num w-auto" value={base?.id ?? ''} onChange={(e) => compare(e.target.value)} data-testid="growth-older">
            {!base && (
              <option value="" disabled>
                nie ma takiego skanu
              </option>
            )}
            {older.map((s) => (
              <option key={s.id} value={s.id}>
                {formatDateTime(s.finishedAt)}
              </option>
            ))}
          </select>
        </label>
        {growth && (
          <p className="num" data-testid="growth-total">
            Od {formatDateTime(growth.older.finishedAt)} do {formatDateTime(growth.newer.finishedAt)} zajęte miejsce:{' '}
            <Size bytes={growth.change} change className={cx('font-semibold', tone(growth.change))} />, w tym pliki{' '}
            <Size bytes={growth.files} change className={cx('font-semibold', tone(growth.files))} />.
          </p>
        )}
      </div>
      {!base ? (
        <EmptyState
          why={`Nie ma skanu tego dysku starszego od oglądanego o co najmniej 7 dni, więc to porównanie pokaże dopiero skan zrobiony od ${formatDateTime(weekFrom(older.at(-1)!.finishedAt))}.`}
          data-testid="growth-no-week"
        />
      ) : asked.error ? (
        <LoadError>{asked.error}</LoadError>
      ) : !growth ? (
        <p className="px-5 py-3 text-muted">Porównuję skany…</p>
      ) : lines.length === 0 ? (
        <EmptyState why="Między tymi skanami nic się nie zmieniło." />
      ) : (
        <VirtualTable
          label="Co przybyło i ubyło"
          data-testid="growth-table"
          columns={columns}
          total={lines.length}
          rowAt={(i) => lines[i]}
          rowHeight={44}
          selected={at}
          onSelect={(i) => {
            setCursor(i)
            const line = lines[i]
            if (!line) return
            if (line.kind === 'special') select({ special: line.special.id })
            else select(line.row.id === null ? { gone: line.row.path } : { node: line.row.id })
          }}
          onActivate={(i) => {
            const line = lines[i]
            if (line?.kind === 'place' && line.row.id !== null) showInFolders(line.row.id)
          }}
          onMenu={(i, point) => {
            const line = lines[i]
            if (line?.kind !== 'place') return
            if (line.row.id !== null) void openMenu(overview.id, line.row.id, point)
            else useDisk.setState({ menu: { at: point, row: null, path: line.row.path, scanId: overview.id } })
          }}
        />
      )}
    </>
  )
}
