/** Folders crowded with small files: how many, how much they take, and whose they are. */
import { useState } from 'react'
import type { CrowdPlace, ScanOverview } from '@shared/api'
import { counted, formatDate, formatExactBytes, formatNumber, formatSize, shortPath, shownName, UNKNOWN } from '@shared/format'
import { EmptyState } from '../../../components/ui'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { useCrowdCategories } from '../../clean/crowds'
import { ownerIn } from '../../programs/owners'
import { usePrograms } from '../../programs/store'
import { LoadError } from '../LoadError'
import { folderOf, Marks, sizeOf } from '../parts'
import { select, showInFolders, useDisk } from '../store'
import { useAsked } from '../useAsked'

/** Folders a person fills, not a program. */
const OWN = /^[a-z]:\\users\\[^\\]+\\(documents|desktop|downloads|pictures|videos|music|onedrive[^\\]*)(\\|$)/i

export function CrowdsView({ overview }: { overview: ScanOverview }) {
  const scanId = overview.id
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const programs = usePrograms((s) => s.data)
  const reading = usePrograms((s) => s.loading)
  const asked = useAsked(`crowds ${scanId}`, rev, () => window.rs.scan.crowds(scanId))
  const categories = useCrowdCategories(scanId)
  const [cursor, setCursor] = useState(-1)
  const crowds = asked.data ?? []
  const node = selected && 'node' in selected ? selected.node : null
  const at = crowds[cursor]?.row.id === node ? cursor : crowds.findIndex((c) => c.row.id === node)

  /** The program, or what else the place is. */
  const whose = ({ row }: CrowdPlace): { text: string; why?: string } => {
    const owner = ownerIn(programs, row.path)
    // A folder the program only lies in is not its own: uninstalling would leave these files.
    if (owner && owner.how !== 'wokol') return { text: owner.programs.map((p) => shownName(p.name)).join(', '), why: owner.why }
    if (row.kind === 'system') return { text: 'Windows' }
    if (row.kind === 'kod') return { text: 'kod i projekty' }
    if (OWN.test(row.path)) return { text: 'Twoje pliki' }
    // The catalog knows many a store of a program that is not in the list of Windows, such as Edge.
    const known = categories.get(row.id)
    if (known) return { text: known.name, why: 'Tak nazywa ten folder katalog czyszczenia.' }
    return { text: !programs && reading ? 'sprawdzam…' : UNKNOWN }
  }

  if (asked.error) return <LoadError>{asked.error}</LoadError>
  if (!asked.data) return <p className="px-5 py-3 text-muted">Szukam folderów z małymi plikami…</p>
  if (!crowds.length) return <EmptyState why="Na tym dysku nie ma folderu, w którym leży co najmniej 1000 małych plików." />

  const files = crowds.reduce((sum, c) => sum + c.row.files, 0)
  const bytes = crowds.reduce((sum, c) => sum + c.row.alloc, 0)
  const lost = crowds.reduce((sum, c) => sum + c.lost, 0)
  const columns: Column<CrowdPlace>[] = [
    {
      id: 'name',
      header: 'Folder',
      width: 'minmax(0,1fr)',
      cell: ({ row, random }) => (
        <span className="flex min-w-0 flex-col leading-tight" title={shortPath(row.path)}>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 truncate" data-testid="row-name">
              {shownName(row.name)}
            </span>
            {random && <span className="shrink-0 rounded-[4px] border border-line-strong px-1 text-[11px] leading-[15px] text-muted">losowe nazwy</span>}
            <Marks row={row} />
          </span>
          <span className="truncate text-[12px] text-muted">{folderOf(row.path, row.name)}</span>
        </span>
      )
    },
    {
      id: 'owner',
      header: 'Program',
      width: '180px',
      cell: (c) => {
        const { text, why } = whose(c)
        const category = categories.get(c.row.id)
        return (
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate" title={why ? `${text}. ${why}` : text} data-testid="row-owner">
              {text}
            </span>
            {category && (
              <span className="truncate text-[12px] text-muted" title={`Kategoria „${category.name}” na stronie „Czyszczenie”`} data-testid="row-category">
                opróżni „Czyszczenie”
              </span>
            )}
          </span>
        )
      }
    },
    { id: 'files', header: 'Pliki', width: '92px', align: 'right', cell: ({ row, here }) => <span data-testid="row-files" title={here < row.files ? `Tylko w chmurze: ${formatNumber(row.files - here)}` : undefined}>{formatNumber(row.files)}</span> },
    { id: 'average', header: 'Średnio', width: '84px', align: 'right', cell: ({ row, here }) => formatSize(row.alloc / here) },
    {
      id: 'alloc',
      header: 'Rozmiar',
      width: '92px',
      align: 'right',
      cell: ({ row, lost: ends }) => (
        <span title={`${formatExactBytes(row.alloc)}, z tego puste końcówki ${formatSize(ends)}`} data-testid="row-size">
          {sizeOf(row)}
        </span>
      )
    },
    { id: 'newest', header: 'Ostatnia zmiana', width: '124px', align: 'right', cell: (c) => formatDate(c.newest) }
  ]
  return (
    <>
      <p className="num shrink-0 border-b border-line px-5 py-2 leading-snug text-muted" data-testid="crowds-sum">
        {counted(crowds.length, 'folder', 'foldery', 'folderów')}, {crowds.length === 1 ? 'w którym' : 'w których'} leży co najmniej 1000 małych plików: razem {counted(files, 'plik', 'pliki', 'plików')}, {formatSize(bytes)}. Z tego {formatSize(lost)} to puste końcówki, bo każdy plik zajmuje na dysku całe klastry.
      </p>
      <VirtualTable
        label="Foldery z małymi plikami"
        data-testid="crowds-table"
        columns={columns}
        total={crowds.length}
        rowAt={(i) => crowds[i]}
        rowHeight={44}
        selected={at}
        onSelect={(i) => {
          setCursor(i)
          if (crowds[i]) select({ node: crowds[i]!.row.id })
        }}
        onActivate={(i) => crowds[i] && showInFolders(crowds[i]!.row.id)}
        onMenu={(i, point) => {
          const row = crowds[i]?.row
          if (row) useDisk.setState({ menu: { at: point, row, path: row.path, scanId } })
        }}
        initialScroll={useDisk.getState().scroll.crowds}
        onScrollTop={(top) => void (useDisk.getState().scroll.crowds = top)}
      />
    </>
  )
}
