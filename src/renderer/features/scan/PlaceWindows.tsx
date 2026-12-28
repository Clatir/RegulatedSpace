/** The menu and the windows of a place of a scan, on every page that lists such places. */
import type { KeyboardEvent } from 'react'
import type { ScanSummary } from '@shared/api'
import { ContextMenu } from '../../components/ContextMenu'
import { isEditable, modalOpen } from '../../lib/escape'
import { FreeDialog } from '../move/FreeDialog'
import { MoveDialog } from '../move/MoveDialog'
import { FinishedDialog, UninstallAsked } from '../programs/Dialogs'
import { itemMenu } from './itemMenu'
import { NamesDialog } from './NamesDialog'
import { RemoveDialog } from './RemoveDialog'
import { askRemoval, copyPath, useDisk, type ViewId } from './store'

/** Delete acts on the result only, never from a field or from the disks above it. */
export function deleteKey(e: KeyboardEvent): void {
  const inResult = e.target instanceof HTMLElement && e.target.closest('[data-testid^="view-"], [data-testid="details"]')
  if (e.key !== 'Delete' || !inResult || modalOpen() || isEditable(e.target)) return
  e.preventDefault()
  void askRemoval()
}

export function PlaceWindows({ scan, view }: { scan: ScanSummary | null; view: ViewId | 'old' }) {
  const menu = useDisk((s) => s.menu)
  const namesOf = useDisk((s) => s.namesOf)
  return (
    <>
      {menu && scan && menu.scanId === scan.id && (
        <ContextMenu
          label={menu.path}
          at={menu.at}
          onClose={() => useDisk.setState({ menu: null })}
          items={menu.row ? itemMenu(scan.id, menu.row, view, scan.volume) : [{ label: 'Kopiuj ścieżkę', onPick: () => copyPath(menu.path), testId: 'menu-copy' }]}
        />
      )}
      {namesOf && scan && <NamesDialog scanId={scan.id} row={namesOf} />}
      <RemoveDialog />
      <MoveDialog />
      <FreeDialog />
      <UninstallAsked />
      <FinishedDialog />
    </>
  )
}
