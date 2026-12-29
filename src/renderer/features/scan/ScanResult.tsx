/** One scan: its summary, the views of the same result and the chosen place. */
import { useState } from 'react'
import type { ScanSummary } from '@shared/api'
import { formatDateTime } from '@shared/format'
import { EmptyState, Segmented } from '../../components/ui'
import { DoublesView } from '../doubles/DoublesView'
import { DetailsBar } from './DetailsBar'
import { scansOf, diskKey, weekFrom } from './disks'
import { LoadError } from './LoadError'
import { RemoveScanDialog } from './RemoveScanDialog'
import { Summary } from './Summary'
import { setView, useDisk, type ViewId } from './store'
import { UsageChart, useUsage, worthChart } from './UsageChart'
import { useAsked } from './useAsked'
import { CloudView } from './views/CloudView'
import { CrowdsView } from './views/CrowdsView'
import { FoldersView } from './views/FoldersView'
import { GrowthView } from './views/GrowthView'
import { KindsView } from './views/KindsView'
import { LargestView } from './views/LargestView'
import { MapView } from './views/MapView'
import { SearchView } from './views/SearchView'

export function ScanResult({ scan }: { scan: ScanSummary }) {
  const id = scan.id
  const rev = useDisk((s) => s.rev)
  const chosen = useDisk((s) => s.view)
  const scans = useDisk((s) => s.scans)
  const overview = useAsked(`overview ${id}`, rev, () => window.rs.scan.overview(id))
  const kinds = useAsked(`kinds ${id}`, rev, () => window.rs.scan.kinds(id))
  const [removing, setRemoving] = useState(false)
  const usage = useUsage(scan, scans)
  const cloud = useAsked(`cloud ${id}`, rev, () => window.rs.scan.cloud(id))

  if (overview.error)
    return (
      <>
        <LoadError
          more={
            <button type="button" className="btn" onClick={() => setRemoving(true)} data-testid="scan-remove">
              Usuń z historii
            </button>
          }
        >
          Nie udało się otworzyć wyniku skanu. {overview.error}
        </LoadError>
        {removing && <RemoveScanDialog scan={scan} onClose={() => setRemoving(false)} />}
      </>
    )
  if (!overview.data) return <p className="px-5 py-4 text-muted">Wczytuję wynik skanu…</p>

  const history = scansOf(scans ?? [], diskKey(scan.volume))
  const charted = worthChart(usage)
  const older = history.filter((s) => s.finishedAt < scan.finishedAt)
  const views: { value: ViewId; label: string }[] = [
    { value: 'folders', label: 'Foldery' },
    { value: 'map', label: 'Mapa' },
    { value: 'largest', label: 'Największe pliki' },
    { value: 'crowds', label: 'Małe pliki' },
    { value: 'kinds', label: 'Rodzaje' },
    ...(cloud.data?.length ? [{ value: 'cloud' as const, label: 'Chmura' }] : []),
    ...(older.length || charted ? [{ value: 'growth' as const, label: 'Co przybyło' }] : []),
    { value: 'doubles', label: 'Duplikaty' },
    { value: 'search', label: 'Szukaj' }
  ]
  const view = views.some((v) => v.value === chosen) ? chosen : 'folders'

  return (
    <>
      <Summary overview={overview.data} history={history} />
      <div className="shrink-0 border-b border-line px-5 py-1.5 short:py-1">
        <Segmented aria-label="Widok wyniku" value={view} options={views} onChange={setView} data-testid="views" />
      </div>
      <div className="flex min-h-[200px] flex-1 flex-col" data-testid={`view-${view}`}>
        {view === 'folders' && <FoldersView key={id} overview={overview.data} />}
        {view === 'map' && kinds.data && <MapView key={id} overview={overview.data} kinds={kinds.data} />}
        {view === 'largest' && kinds.data && <LargestView key={id} overview={overview.data} kinds={kinds.data} />}
        {view === 'doubles' && <DoublesView overview={overview.data} scans={scans ?? []} />}
        {view === 'search' && kinds.data && <SearchView key={id} overview={overview.data} kinds={kinds.data} />}
        {view === 'crowds' && <CrowdsView key={id} overview={overview.data} />}
        {view === 'kinds' && kinds.data && <KindsView key={id} overview={overview.data} kinds={kinds.data} />}
        {view === 'cloud' && cloud.data && <CloudView key={id} overview={overview.data} places={cloud.data} />}
        {view === 'growth' && charted && <UsageChart points={usage} />}
        {view === 'growth' && older.length > 0 && <GrowthView key={id} overview={overview.data} older={older} />}
        {view === 'growth' && older.length === 0 && <EmptyState why={`Nie ma wcześniejszego skanu tego dysku, z którym można porównać ten. To, co urosło w tym tygodniu, pokaże skan zrobiony od ${formatDateTime(weekFrom(scan.finishedAt))}.`} />}
        {kinds.error && view !== 'folders' && <LoadError>{kinds.error}</LoadError>}
      </div>
      {view !== 'doubles' && <DetailsBar overview={overview.data} several={view === 'folders' || view === 'largest' || view === 'search'} />}
    </>
  )
}
