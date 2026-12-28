/** What can be done with a place of a scan: the same menu in every view. */
import type { NodeRow } from '@shared/api'
import type { MenuEntry } from '../../components/ContextMenu'
import { copyPath, revealInExplorer, setKeep, showInFolders, showOnMap, useDisk, type ViewId } from './store'

export const revealLabel = (row: NodeRow): string => (row.dir ? 'Otwórz folder' : 'Pokaż w Eksploratorze')
export const keepLabel = (row: NodeRow): string => (row.keep ? 'Zdejmij oznaczenie' : 'Nie ruszać')

export function itemMenu(scanId: string, row: NodeRow, view: ViewId): MenuEntry[] {
  const out: MenuEntry[] = [
    { label: revealLabel(row), onPick: () => void revealInExplorer(scanId, row.id), testId: 'menu-reveal' },
    { label: 'Kopiuj ścieżkę', onPick: () => void copyPath(row.path), testId: 'menu-copy' }
  ]
  // The disk itself has no place in the tree and is not marked.
  if (row.id === 0) return out
  const jumps: MenuEntry[] = []
  if (view !== 'folders') jumps.push({ label: 'Pokaż w folderach', onPick: () => showInFolders(row.id), testId: 'menu-folders' })
  if (view !== 'map') jumps.push({ label: 'Pokaż na mapie', onPick: () => void showOnMap(scanId, row.id), testId: 'menu-map' })
  if (row.otherNames > 0) jumps.push({ label: 'Inne nazwy tego pliku', onPick: () => useDisk.setState({ namesOf: row }), testId: 'menu-names' })
  if (jumps.length) out.push({ kind: 'separator' }, ...jumps)
  out.push({ kind: 'separator' }, { label: keepLabel(row), onPick: () => void setKeep(scanId, row, !row.keep), testId: 'menu-keep' })
  return out
}
