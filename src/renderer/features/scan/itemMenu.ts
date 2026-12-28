/** What can be done with a place of a scan: the same menu in every view. */
import type { NodeRow } from '@shared/api'
import type { ScanVolume } from '@shared/scanFormat'
import type { MenuEntry } from '../../components/ContextMenu'
import { askFree, askMove } from '../move/store'
import { cloudReason, isCloud, moveReason } from '../move/rules'
import { ownerOf } from '../programs/owners'
import { uninstallHere, usePrograms } from '../programs/store'
import { uninstallBlock } from '../programs/words'
import { blockReason } from './removal'
import { askRemoval, askRemovalOf, copyPath, revealInExplorer, setKeep, showInFolders, showOnMap, useDisk, type ViewId } from './store'

export const revealLabel = (row: NodeRow): string => (row.dir ? 'Otwórz folder' : 'Pokaż w Eksploratorze')
export const keepLabel = (row: NodeRow): string => (row.keep ? 'Zdejmij oznaczenie' : 'Nie ruszać')

/** „Usuń” of the row, or of all the marked ones when the row is one of them. */
function removeEntry(row: NodeRow, volume: ScanVolume): MenuEntry {
  const { marked } = useDisk.getState()
  if (marked.length > 1 && marked.some((m) => m.id === row.id)) return { label: `Usuń zaznaczone (${marked.length})…`, onPick: () => void askRemoval(), testId: 'menu-remove' }
  const why = blockReason(row, volume)
  return { label: 'Usuń…', ...(why ? { disabled: why } : { note: 'Najpierw pokaże, co zniknie.' }), onPick: () => askRemovalOf([row]), testId: 'menu-remove' }
}

/** „Odinstaluj” of the program the place belongs to, or of each one the folder holds. */
function uninstallEntries(row: NodeRow): MenuEntry[] {
  const running = usePrograms.getState().uninstalling
  return (ownerOf(row.path)?.programs ?? []).map((program, i) => {
    const why = uninstallBlock(program, running)
    return { label: `Odinstaluj „${program.name}”`, ...(why ? { disabled: why } : {}), onPick: () => uninstallHere(program), testId: `menu-uninstall-${i}` }
  })
}


/** What makes room without losing the content: another disk, or for a cloud's file the cloud itself. */
function awayEntry(scanId: string, row: NodeRow, volume: ScanVolume): MenuEntry {
  const cloud = isCloud(row)
  const why = cloud ? cloudReason(row) : moveReason(row, volume)
  const state = why ? { disabled: why } : {}
  return cloud
    ? { label: 'Zostaw tylko w chmurze…', ...state, onPick: () => askFree(scanId, row), testId: 'menu-cloud' }
    : { label: 'Przenieś na inny dysk…', ...state, onPick: () => askMove(scanId, row), testId: 'menu-move' }
}

export function itemMenu(scanId: string, row: NodeRow, view: ViewId | 'old', volume: ScanVolume): MenuEntry[] {
  const out: MenuEntry[] = [
    { label: revealLabel(row), onPick: () => void revealInExplorer(scanId, row.id), testId: 'menu-reveal' },
    { label: 'Kopiuj ścieżkę', onPick: () => copyPath(row.path), testId: 'menu-copy' }
  ]
  // The disk itself has no place in the tree and is not marked.
  if (row.id === 0) return out
  const jumps: MenuEntry[] = []
  if (view !== 'folders') jumps.push({ label: 'Pokaż w folderach', onPick: () => showInFolders(row.id), testId: 'menu-folders' })
  if (view !== 'map') jumps.push({ label: 'Pokaż na mapie', onPick: () => void showOnMap(scanId, row.id), testId: 'menu-map' })
  if (row.otherNames > 0) jumps.push({ label: 'Inne nazwy tego pliku', onPick: () => useDisk.setState({ namesOf: row }), testId: 'menu-names' })
  if (jumps.length) out.push({ kind: 'separator' }, ...jumps)
  out.push({ kind: 'separator' }, { label: keepLabel(row), onPick: () => void setKeep(scanId, row, !row.keep), testId: 'menu-keep' }, awayEntry(scanId, row, volume), removeEntry(row, volume), ...(volume.kind === 'internal' ? uninstallEntries(row) : []))
  return out
}
