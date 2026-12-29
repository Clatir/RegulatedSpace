/** The disk by kind of thing. A kind opens to its largest places; the rows add up to the files of the disk. */
import { useState } from 'react'
import type { KindRow, NodeRow, ScanOverview } from '@shared/api'
import { formatExactBytes, formatNumber, shortPath, shownName } from '@shared/format'
import { Size } from '../../../components/Size'
import { cx } from '../../../components/ui'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { KindOfRow, Marks, Share, sizeOf, Swatch } from '../parts'
import { revealInExplorer, select, showInFolders, useDisk } from '../store'

type Line = { kind: 'kind'; row: KindRow; open: boolean } | { kind: 'place'; place: NodeRow }

export function KindsView({ overview, kinds }: { overview: ScanOverview; kinds: KindRow[] }) {
  const scanId = overview.id
  const openKinds = useDisk((s) => s.kindsOpen)
  const selected = useDisk((s) => s.selected)
  const [cursor, setCursor] = useState(-1)
  const lines: Line[] = kinds.flatMap((row) => {
    const open = openKinds.includes(row.kind)
    return [{ kind: 'kind', row, open } as Line, ...(open ? row.top.map((place): Line => ({ kind: 'place', place })) : [])]
  })
  const node = selected && 'node' in selected ? selected.node : null
  const current = lines[cursor]
  const at = current && (current.kind === 'kind' || current.place.id === node) ? cursor : lines.findIndex((l) => l.kind === 'place' && l.place.id === node)

  const toggle = (row: KindRow, to = !openKinds.includes(row.kind)) =>
    useDisk.setState({ kindsOpen: to ? [...openKinds.filter((k) => k !== row.kind), row.kind] : openKinds.filter((k) => k !== row.kind) })

  const columns: Column<Line>[] = [
    {
      id: 'name',
      header: 'Rodzaj i największe miejsca',
      width: 'minmax(0,1fr)',
      cell: (line) =>
        line.kind === 'kind' ? (
          <span className="flex items-center gap-2">
            <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true" className={cx('shrink-0 text-muted', line.open && 'rotate-90')}>
              <path d="M2 1l4 3-4 3z" fill="currentColor" />
            </svg>
            <Swatch kind={line.row.kind} />
            <span className="truncate font-medium" data-testid="row-name">
              {line.row.name}
            </span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5 pl-[26px]" title={shortPath(line.place.path)}>
            <KindOfRow dir={line.place.dir} />
            <span className="min-w-0 truncate" data-testid="row-name">
              {shownName(line.place.path)}
            </span>
            <Marks row={line.place} />
          </span>
        )
    },
    { id: 'share', header: 'Udział', width: '160px', cell: (line) => <Share part={line.kind === 'kind' ? line.row.alloc : line.place.alloc} whole={overview.balance.files} /> },
    {
      id: 'alloc',
      header: 'Rozmiar',
      width: '96px',
      align: 'right',
      cell: (line) =>
        line.kind === 'kind' ? (
          <Size bytes={line.row.alloc} data-testid="row-size" />
        ) : (
          <span title={formatExactBytes(line.place.alloc)} data-testid="row-size">
            {sizeOf(line.place)}
          </span>
        )
    },
    { id: 'files', header: 'Pliki', width: '88px', align: 'right', cell: (line) => formatNumber(line.kind === 'kind' ? line.row.files : line.place.files) }
  ]

  return (
    <>
      <VirtualTable
        label="Rodzaje"
        data-testid="kinds-table"
        columns={columns}
        total={lines.length}
        rowAt={(i) => lines[i]}
        selected={at}
        onSelect={(i) => {
          setCursor(i)
          const line = lines[i]
          select(line?.kind === 'place' ? { node: line.place.id } : null)
        }}
        rowAria={(i) => {
          const line = lines[i]
          return line?.kind === 'kind' ? { level: 1, expanded: line.open } : { level: 2 }
        }}
        onActivate={(i) => {
          const line = lines[i]
          if (line?.kind === 'kind') toggle(line.row)
          else if (line?.kind === 'place') {
            if (line.place.dir) showInFolders(line.place.id)
            else void revealInExplorer(scanId, line.place.id)
          }
        }}
        onKey={(e, i, move) => {
          const line = lines[i]
          if (!line || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
          e.preventDefault()
          if (line.kind === 'kind') {
            if (e.key === 'ArrowRight' && line.open) move(i + 1)
            else toggle(line.row, e.key === 'ArrowRight')
          } else if (e.key === 'ArrowLeft') move(lines.slice(0, i).map((l) => l.kind).lastIndexOf('kind'))
        }}
        onMenu={(i, point) => {
          const line = lines[i]
          if (line?.kind === 'place') useDisk.setState({ menu: { at: point, row: line.place, path: line.place.path, scanId } })
        }}
      />
      <div className="num flex shrink-0 justify-between border-t border-line px-5 py-1.5 text-[12px] text-muted">
        <span>Każdy plik liczy się do jednego rodzaju.</span>
        <span data-testid="kinds-total">Razem pliki na dysku: <Size bytes={overview.balance.files} /></span>
      </div>
    </>
  )
}
