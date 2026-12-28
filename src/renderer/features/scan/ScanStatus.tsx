/** The scan under way, on every disk's view, and the one that failed. */
import { formatPercent } from '@shared/format'
import { ProgressBar } from '../../components/ui'
import { diskName } from './disks'
import { cancelScan, startScan, useDisk } from './store'
import { phaseWords } from './words'

export function ScanStatus() {
  const progress = useDisk((s) => s.progress)
  const worked = useDisk((s) => s.worked)
  const failed = useDisk((s) => s.failed)
  const volumes = useDisk((s) => s.volumes)
  const named = (path: string) => diskName(volumes?.find((v) => v.path === path) ?? { letter: null, path })

  if (progress) {
    const known = progress.total > 0
    return (
      <section className="mx-5 mt-2 flex shrink-0 items-center gap-4 rounded-lg border border-line-strong bg-panel px-4 py-2.5" aria-label="Postęp skanu" data-testid="scan-progress">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">Skan dysku {named(progress.volume)}</span>
            <span className="text-muted" role="status" data-testid="scan-phase">
              {phaseWords(progress.phase, worked)}
            </span>
            {known && <span className="num ml-auto text-muted">{formatPercent(progress.done, progress.total)}</span>}
          </div>
          <ProgressBar value={known ? (progress.done / progress.total) * 100 : null} label={`Postęp: ${phaseWords(progress.phase, worked)}`} />
        </div>
        <button type="button" className="btn shrink-0" onClick={cancelScan} data-testid="scan-cancel">
          Przerwij
        </button>
      </section>
    )
  }
  if (!failed) return null
  const volume = volumes?.find((v) => v.path === failed.volume)
  return (
    <section className="mx-5 mt-2 flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-danger/70 bg-panel px-4 py-2.5" role="alert" data-testid="scan-failed">
      <p className="selectable min-w-[260px] flex-1">
        <span className="font-medium text-danger">Skan dysku {named(failed.volume)} się nie udał.</span> {failed.error}
      </p>
      {volume && (
        <button type="button" className="btn" onClick={() => void startScan(volume)}>
          Spróbuj ponownie
        </button>
      )}
      <button type="button" className="btn" onClick={() => useDisk.setState({ failed: null })}>
        Zamknij
      </button>
    </section>
  )
}
