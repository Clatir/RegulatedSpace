/** „Dysk”: the disks, a scan from the click to its result, and the views of that result. */
import { useEffect } from 'react'
import { ContextMenu } from '../../components/ContextMenu'
import { EmptyState, PageFrame } from '../../components/ui'
import { diskList, diskName } from './disks'
import { DiskStrip, useScanBlock } from './DiskStrip'
import { HelperBanner } from './HelperBanner'
import { itemMenu } from './itemMenu'
import { NamesDialog } from './NamesDialog'
import { ScanResult } from './ScanResult'
import { ScanStatus } from './ScanStatus'
import { copyPath, currentDisk, currentScan, loadDisk, startScan, useDisk } from './store'

function NoScan() {
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  const chosen = useDisk(currentDisk)
  const scanning = useDisk((s) => s.progress !== null)
  const block = useScanBlock()
  if (!volumes || !scans) return null
  const entry = diskList(volumes, scans).find((d) => d.key === chosen)
  if (scanning) return <EmptyState why="Wynik pojawi się, gdy skan się skończy. W tym czasie można przejść na inną stronę." />
  if (!entry) return <EmptyState why="Nie ma jeszcze żadnego dysku do pokazania." />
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
  const scan = useDisk(currentScan)
  const menu = useDisk((s) => s.menu)
  const view = useDisk((s) => s.view)
  const namesOf = useDisk((s) => s.namesOf)
  return (
    <PageFrame title="Dysk" fill>
      {/* The page scrolls only in a window too low for the summary and a usable list. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <DiskStrip />
        <HelperBanner />
        <ScanStatus />
        {scan ? <ScanResult scan={scan} /> : <NoScan />}
      </div>
      {menu && (
        <ContextMenu
          label={menu.path}
          at={menu.at}
          onClose={() => useDisk.setState({ menu: null })}
          items={menu.row && scan ? itemMenu(scan.id, menu.row, view) : [{ label: 'Kopiuj ścieżkę', onPick: () => void copyPath(menu.path), testId: 'menu-copy' }]}
        />
      )}
      {namesOf && scan && <NamesDialog scanId={scan.id} row={namesOf} />}
    </PageFrame>
  )
}
