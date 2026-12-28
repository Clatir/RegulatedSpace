/** One scan: its summary, the views of the same result and the chosen place. */
import type { ScanSummary } from '@shared/api'
import { Segmented } from '../../components/ui'
import { DetailsBar } from './DetailsBar'
import { scansOf, diskKey } from './disks'
import { Summary } from './Summary'
import { removeScan, setView, useDisk, type ViewId } from './store'
import { useAsked } from './useAsked'
import { CloudView } from './views/CloudView'
import { FoldersView } from './views/FoldersView'
import { GrowthView } from './views/GrowthView'
import { KindsView } from './views/KindsView'
import { LargestView } from './views/LargestView'
import { MapView } from './views/MapView'

export function ScanResult({ scan }: { scan: ScanSummary }) {
  const id = scan.id
  const rev = useDisk((s) => s.rev)
  const chosen = useDisk((s) => s.view)
  const scans = useDisk((s) => s.scans)
  const overview = useAsked(`overview ${id}`, rev, () => window.rs.scan.overview(id))
  const kinds = useAsked(`kinds ${id}`, rev, () => window.rs.scan.kinds(id))
  const cloud = useAsked(`cloud ${id}`, 0, () => window.rs.scan.cloud(id))

  if (overview.error)
    return (
      <div className="flex flex-col items-start gap-3 px-5 py-4" role="alert">
        <p className="text-danger">Nie udało się otworzyć wyniku skanu. {overview.error}</p>
        <button type="button" className="btn" onClick={() => void removeScan(id)}>
          Usuń z historii
        </button>
      </div>
    )
  if (!overview.data) return <p className="px-5 py-4 text-muted">Wczytuję wynik skanu…</p>

  const history = scansOf(scans ?? [], diskKey(scan.volume))
  const older = history.filter((s) => s.finishedAt < scan.finishedAt)
  const views: { value: ViewId; label: string }[] = [
    { value: 'folders', label: 'Foldery' },
    { value: 'map', label: 'Mapa' },
    { value: 'largest', label: 'Największe pliki' },
    { value: 'kinds', label: 'Rodzaje' },
    ...(cloud.data?.length ? [{ value: 'cloud' as const, label: 'Chmura' }] : []),
    ...(older.length ? [{ value: 'growth' as const, label: 'Co przybyło' }] : [])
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
        {view === 'kinds' && kinds.data && <KindsView key={id} overview={overview.data} kinds={kinds.data} />}
        {view === 'cloud' && cloud.data && <CloudView key={id} overview={overview.data} places={cloud.data} />}
        {view === 'growth' && <GrowthView key={id} overview={overview.data} older={older} />}
        {kinds.error && view !== 'folders' && <p className="px-5 py-3 text-danger">{kinds.error}</p>}
      </div>
      <DetailsBar overview={overview.data} />
    </>
  )
}
