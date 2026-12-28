/** The folders of a cloud drive: what lies on this disk and what only in the cloud. */
import { useState } from 'react'
import type { CloudPlace, ScanOverview } from '@shared/api'
import { formatNumber, shortPath, shownName } from '@shared/format'
import { Size } from '../../../components/Size'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { openMenu, select, showInFolders, useDisk } from '../store'

export function CloudView({ overview, places }: { overview: ScanOverview; places: CloudPlace[] }) {
  const scanId = overview.id
  const selected = useDisk((s) => s.selected)
  const [cursor, setCursor] = useState(-1)
  const node = selected && 'node' in selected ? selected.node : null
  const at = places[cursor]?.id === node ? cursor : places.findIndex((p) => p.id === node)
  const columns: Column<CloudPlace>[] = [
    {
      id: 'path',
      header: 'Folder w chmurze',
      width: 'minmax(0,1fr)',
      cell: (p) => (
        <span title={shortPath(p.path)} data-testid="row-name">
          {shownName(p.path)}
        </span>
      )
    },
    { id: 'disk', header: 'Na dysku', width: '96px', align: 'right', cell: (p) => <Size bytes={p.onDisk} data-testid="row-size" /> },
    { id: 'cloud', header: 'Tylko w chmurze', width: '124px', align: 'right', cell: (p) => <Size bytes={p.onlyInCloud} data-testid="row-cloud" /> },
    { id: 'files', header: 'Plików na dysku', width: '130px', align: 'right', cell: (p) => formatNumber(p.filesOnDisk) },
    { id: 'away', header: 'Plików w chmurze', width: '142px', align: 'right', cell: (p) => formatNumber(p.filesInCloud) }
  ]
  return (
    <>
      <p className="shrink-0 border-b border-line px-5 py-2 leading-snug text-muted">
        Pliki „tylko w chmurze” nie zajmują miejsca na tym dysku. Kolumna „Tylko w chmurze” mówi, ile zajęłyby po pobraniu. Skan niczego nie pobiera.
      </p>
      <VirtualTable
        label="Chmura"
        data-testid="cloud-table"
        columns={columns}
        total={places.length}
        rowAt={(i) => places[i]}
        selected={at}
        onSelect={(i) => {
          setCursor(i)
          if (places[i]) select({ node: places[i]!.id })
        }}
        onActivate={(i) => places[i] && showInFolders(places[i]!.id)}
        onMenu={(i, point) => places[i] && void openMenu(scanId, places[i]!.id, point)}
      />
    </>
  )
}
