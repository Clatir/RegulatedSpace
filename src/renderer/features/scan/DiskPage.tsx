/** „Dysk”: the disks, a scan from the click to its result, and the views of that result. */
import { useEffect } from 'react'
import { ContextMenu } from '../../components/ContextMenu'
import { EmptyState, PageFrame } from '../../components/ui'
import { isEditable, modalOpen } from '../../lib/escape'
import { diskList, diskName } from './disks'
import { DoublesDialog } from '../doubles/DoublesDialog'
import { useDoubles } from '../doubles/store'
import { FinishedDialog, UninstallAsked, Uninstalling } from '../programs/Dialogs'
import { loadPrograms, usePrograms } from '../programs/store'
import { AllDisks, AllDisksButton, useNewest } from './AllDisks'
import { DiskStrip, useScanBlock } from './DiskStrip'
import { ScanSeveral } from './ScanSeveral'
import { HelperBanner } from './HelperBanner'
import { itemMenu } from './itemMenu'
import { LoadError } from './LoadError'
import { NamesDialog } from './NamesDialog'
import { RemoveDialog } from './RemoveDialog'
import { ScanResult } from './ScanResult'
import { ScanStatus } from './ScanStatus'
import { askRemoval, copyPath, currentDisk, currentScan, loadDisk, reloadScans, startScan, useDisk } from './store'

function NoScan() {
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  const chosen = useDisk(currentDisk)
  const progress = useDisk((s) => s.progress)
  const block = useScanBlock()
  const lost = useDisk((s) => s.scansError)
  if (!volumes || !scans) return null
  const entry = diskList(volumes, scans).find((d) => d.key === chosen)
  if (progress.some((p) => p.volume === entry?.volume?.path)) return <EmptyState why="Wynik pojawi się, gdy skan się skończy. W tym czasie można przejść na inną stronę." />
  if (!entry) return <EmptyState why="Nie ma jeszcze żadnego dysku do pokazania." />
  if (lost) return <LoadError retry={() => void reloadScans()}>Nie udało się odczytać historii skanów, więc nie wiadomo, czy dysk {diskName(entry.info)} był skanowany. {lost}</LoadError>
  const volume = entry.volume
  return (
    <EmptyState
      why={`Dysk ${diskName(entry.info)} nie był jeszcze skanowany. Skan przeczyta cały dysk i pokaże, co zajmuje miejsce. Niczego przy tym nie zmienia i nie pobiera plików z chmury.`}
      action={volume && !block(entry) ? { label: `Skanuj dysk ${diskName(entry.info)}`, run: () => void startScan(volume) } : undefined}
    />
  )
}

export function DiskPage() {
  useEffect(loadDisk, [])
  // Whose the folders are: read once, later visits have it from the pages that keep it fresh.
  useEffect(() => {
    if (!usePrograms.getState().data) loadPrograms()
  }, [])
  const scan = useDisk(currentScan)
  const menu = useDisk((s) => s.menu)
  const view = useDisk((s) => s.view)
  const namesOf = useDisk((s) => s.namesOf)
  const doubles = useDoubles((s) => s.asking)
  const newest = useNewest()
  const all = useDisk((s) => s.all) && newest !== null
  return (
    <PageFrame title="Dysk" fill actions={<><AllDisksButton /><ScanSeveral /></>}>
      {/* The page scrolls only in a window too low for the summary and a usable list. */}
      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        onKeyDown={(e) => {
          // Delete acts on the result only, never from a field or from the disks above it.
          const inResult = e.target instanceof HTMLElement && e.target.closest('[data-testid^="view-"], [data-testid="details"]')
          // Two views have a cursor of their own and no word about what was selected elsewhere.
          const own = all || view === 'doubles'
          if (e.key !== 'Delete' || own || !inResult || modalOpen() || isEditable(e.target)) return
          e.preventDefault()
          void askRemoval()
        }}
      >
        <DiskStrip />
        <HelperBanner />
        <ScanStatus />
        <Uninstalling />
        {all ? <AllDisks {...newest} /> : scan ? <ScanResult scan={scan} /> : <NoScan />}
      </div>
      {menu && menu.scanId === scan?.id && (
        <ContextMenu
          label={menu.path}
          at={menu.at}
          onClose={() => useDisk.setState({ menu: null })}
          items={menu.row ? itemMenu(scan.id, menu.row, view, scan.volume) : [{ label: 'Kopiuj ścieżkę', onPick: () => copyPath(menu.path), testId: 'menu-copy' }]}
        />
      )}
      {namesOf && scan && <NamesDialog scanId={scan.id} row={namesOf} />}
      <RemoveDialog />
      {/* Not in its view: a scan that ends in the middle takes the view away for a moment, and the answer would have nowhere to go. */}
      {doubles && <DoublesDialog key={doubles.run} asked={doubles} />}
      <UninstallAsked />
      <FinishedDialog />
    </PageFrame>
  )
}
