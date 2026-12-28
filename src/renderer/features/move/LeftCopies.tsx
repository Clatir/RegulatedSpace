/** A copy that a broken off move left without its name. It may be the only one by now, so only a click sends it away. */
import { useEffect } from 'react'
import { counted, formatSize } from '@shared/format'
import { cx } from '../../components/ui'
import { useApp } from '../../store/app'
import { loadLeft, putLeft, useMove } from './store'

export function LeftCopies({ className }: { className?: string }) {
  const agent = useApp((s) => s.helper?.agent)
  useEffect(() => {
    if (agent === 'running') void loadLeft()
  }, [agent])
  const left = useMove((s) => s.left)
  const error = useMove((s) => s.leftError)
  const putting = useMove((s) => s.putting)
  if (!left.length && !error) return null
  return (
    <section className={cx('flex shrink-0 flex-col gap-2 rounded-lg border border-line-strong bg-panel px-4 py-2.5', className)} aria-label="Kopie po przerwanym przenoszeniu" data-testid="left-copies">
      {left.map((c) => (
        <div key={c.id} className="flex items-center gap-4" data-testid="left-copy">
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              Po przerwanym przenoszeniu została kopia
              <span className="num ml-2 font-normal text-muted">{c.bytes === null ? 'rozmiar: nie wiadomo' : `${formatSize(c.bytes)}, ${counted(c.files ?? 0, 'plik', 'pliki', 'plików')}`}</span>
            </p>
            <p className="selectable text-[12px] break-all">{c.path}</p>
            <p className="text-[12px]">
              Najpierw sprawdź, czy oryginał jest na swoim miejscu
              {c.from && (
                <>
                  : <span className="selectable break-all">„{c.from}”</span>
                </>
              )}
              . Jeśli go nie ma, ta kopia może być jedyna.
            </p>
            <p className="text-[12px] text-muted">Kopia może być niepełna. Program jej nie używa: oddaj ją do kwarantanny albo zmień jej nazwę w Eksploratorze, jeśli chcesz ją zatrzymać.</p>
          </div>
          <button type="button" className="btn shrink-0" disabled={putting !== null} onClick={() => void putLeft(c.id)} data-testid="left-put">
            {putting === c.id ? 'Oddaję…' : 'Do kwarantanny'}
          </button>
        </div>
      ))}
      {error && (
        <p className="leading-snug text-warn" role="alert" data-testid="left-error">
          {error}
        </p>
      )}
    </section>
  )
}
