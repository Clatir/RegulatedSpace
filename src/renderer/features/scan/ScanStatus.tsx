/** The scans under way, on every disk's view, and those that failed. */
import type { ScanProgress } from '@shared/api'
import { counted, formatPercent } from '@shared/format'
import { ProgressBar } from '../../components/ui'
import { diskName } from './disks'
import { cancelScan, closeFailed, startScan, useDisk } from './store'
import { phaseWords } from './words'

/** A walk of folders cannot know how many there will be, only how many it has seen. */
const amount = (p: ScanProgress): string | null =>
  p.total > 0 ? formatPercent(p.done, p.total) : p.phase === 'walk' && p.done > 0 ? `znaleziono ${counted(p.done, 'plik albo folder', 'pliki i foldery', 'plików i folderów')}` : null
const going = (p: ScanProgress): boolean => p.phase !== 'saving' && p.phase !== 'cancelling'

export function ScanStatus() {
  const progress = useDisk((s) => s.progress)
  const failed = useDisk((s) => s.failed)
  const volumes = useDisk((s) => s.volumes)
  const named = (path: string) => diskName(volumes?.find((v) => v.path === path) ?? { letter: null, path })

  return (
    <>
      {progress.length > 0 && (
        <section className="mx-5 mt-2 shrink-0 rounded-lg border border-line-strong bg-panel px-4 py-1" aria-label="Postęp skanu" data-testid="scan-progress">
          {progress.map((p) => {
            const words = phaseWords(p.phase)
            const said = amount(p)
            return (
              <div key={p.volume} className="flex items-center gap-4 py-1.5" data-testid={`scan-progress-${p.volume}`}>
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">Skan dysku {named(p.volume)}</span>
                    <span className="text-muted" role="status">
                      <span className="sr-only">Dysk {named(p.volume)} </span>
                      <span data-testid="scan-phase">{words}</span>
                    </span>
                    {said && (
                      <span className="num ml-auto text-muted" data-testid="scan-amount">
                        {said}
                      </span>
                    )}
                  </div>
                  {/* A disk that waits has no work to show the progress of. */}
                  {p.phase !== 'waiting' && <ProgressBar value={p.total > 0 ? (p.done / p.total) * 100 : null} label={`Dysk ${named(p.volume)}: ${words}`} />}
                </div>
                {/* The result is being written: there is nothing left to stop. */}
                {p.phase !== 'saving' && (
                  <button type="button" className="btn shrink-0" disabled={!going(p)} onClick={() => cancelScan(p.volume)} aria-label={`Przerwij skan dysku ${named(p.volume)}`} data-testid="scan-cancel">
                    Przerwij
                  </button>
                )}
              </div>
            )
          })}
          {progress.filter(going).length > 1 && (
            <div className="flex justify-end border-t border-line py-1.5">
              <button type="button" className="btn" onClick={() => cancelScan()} data-testid="scan-cancel-all">
                Przerwij wszystkie
              </button>
            </div>
          )}
        </section>
      )}
      {failed.map((f) => {
        const volume = volumes?.find((v) => v.path === f.volume)
        return (
          <section key={f.volume} className="mx-5 mt-2 flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-danger/70 bg-panel px-4 py-2.5" role="alert" data-testid="scan-failed">
            <p className="selectable min-w-[260px] flex-1">
              <span className="font-medium text-danger">Skan dysku {named(f.volume)} się nie udał.</span> {f.error}
            </p>
            {volume && (
              <button type="button" className="btn" onClick={() => void startScan(volume)}>
                Spróbuj ponownie
              </button>
            )}
            <button type="button" className="btn" onClick={() => closeFailed(f.volume)}>
              Zamknij
            </button>
          </section>
        )
      })}
    </>
  )
}
