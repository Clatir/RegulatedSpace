/** The move under way on the pages of a scan, when its window is hidden. */
import { formatPercent } from '@shared/format'
import { ProgressBar } from '../../components/ui'
import { stopMove, useLooking, useMove } from './store'
import { percentOf, phaseWords } from './words'

export function MoveStrip() {
  const going = useMove((s) => s.going)
  const progress = useMove((s) => s.progress)
  const hidden = useMove((s) => s.hidden)
  const stopping = useMove((s) => s.stopping)
  const looking = useLooking()
  if (!going || !hidden) return null
  return (
    <section className="mx-5 mt-2 flex shrink-0 items-center gap-4 rounded-lg border border-line-strong bg-panel px-4 py-2.5" aria-label="Postęp przenoszenia" data-testid="move-strip">
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-baseline gap-x-2">
          <span className="min-w-0 truncate font-medium">Przenoszę „{going.name}”</span>
          <span className="shrink-0 text-muted" role="status">
            {phaseWords(progress)}
          </span>
          {progress && progress.total > 0 && <span className="num ml-auto text-muted">{formatPercent(progress.done, progress.total)}</span>}
        </div>
        <ProgressBar value={percentOf(progress)} label={`Przenoszenie: ${phaseWords(progress)}`} />
        {looking && (
          <p className="mt-1 text-[12px]" data-testid="move-looking">
            {looking}
          </p>
        )}
      </div>
      <button type="button" className="btn shrink-0" onClick={() => useMove.setState({ hidden: false })} data-testid="move-show">
        Pokaż okno
      </button>
      <button type="button" className="btn shrink-0" disabled={stopping || (progress?.phase === 'quarantine' && !looking)} onClick={stopMove}>
        {stopping ? 'Przerywam…' : 'Przerwij'}
      </button>
    </section>
  )
}
