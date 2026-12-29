/** What is being moved, put back or removed: how far it is, and „Przerwij” between two parts. */
import { useEffect, useState } from 'react'
import { formatNumber } from '@shared/format'
import { ProgressBar } from '../../components/ui'
import { listenToBin, useBin } from './store'

const WORDS = { przeniesienie: 'Przenoszę do kwarantanny', przywrocenie: 'Przywracam', pozwolenie: 'Czekam na odpowiedź w oknie zgody Windowsa…', zgoda: 'Czekam na odpowiedź w oknie zgody Windowsa…', usuwanie: 'Usuwam z dysku sieciowego' } as const

export function BinProgress({ or }: { or: keyof typeof WORDS }) {
  const p = useBin((s) => s.progress)
  const [stopping, setStopping] = useState(false)
  const what = p?.what ?? or
  // It can be asked for on a page that never opened the quarantine.
  useEffect(listenToBin, [])
  useEffect(() => setStopping(false), [what])
  const asks = what === 'zgoda' || what === 'pozwolenie'
  const counts = p && !asks && what !== 'usuwanie' && p.total > 1
  const text = asks ? WORDS[what] : counts ? `${WORDS[what]}: ${formatNumber(p.done)} z ${formatNumber(p.total)}` : `${WORDS[what]}…`
  return (
    <div role="status" className="flex items-end gap-3" data-testid="bin-progress">
      <div className="min-w-0 flex-1">
        <ProgressBar value={counts ? (100 * p.done) / p.total : null} label={WORDS[what]} />
        <p className="num mt-1 text-[12px] text-muted">{stopping && !asks ? 'Kończę bieżącą część…' : text}</p>
        {p?.note && <p className="mt-1 text-[12px]">{p.note}</p>}
      </div>
      {counts && (
        <button
          type="button"
          className="btn"
          disabled={stopping}
          onClick={() => {
            setStopping(true)
            void window.rs.bin.stop()
          }}
          data-testid="bin-stop"
        >
          Przerwij
        </button>
      )}
    </div>
  )
}
