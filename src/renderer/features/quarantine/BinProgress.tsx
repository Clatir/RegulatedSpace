/** What is being moved, put back or removed: how far it is, and „Przerwij” wherever it can still be stopped. */
import { useEffect, useState } from 'react'
import type { BinProgress as Progress } from '@shared/bin'
import { ProgressBar } from '../../components/ui'
import { listenToBin, useBin } from './store'
import { lookingWords, progressWords } from './words'

/** `steps`: a removal for good from outside the quarantine goes through it, so there are two of them. */
export function BinProgress({ or, steps }: { or: Progress['what']; steps?: boolean }) {
  const p = useBin((s) => s.progress)
  const [stopping, setStopping] = useState(false)
  const { what, far } = p ?? { what: or, far: undefined }
  // It can be asked for on a page that never opened the quarantine.
  useEffect(listenToBin, [])
  const { text, share, stops } = progressWords(p ?? { what: or, done: 0, total: 0 })
  // A click counts for the parts to come as well; the way back after it is a thing of its own.
  const fresh = !p || what === 'przywrocenie'
  useEffect(() => void (fresh && setStopping(false)), [fresh])
  // The click before it was about the parts to come; this waiting ends with one of its own.
  const looking = lookingWords(p) !== null
  useEffect(() => void (looking && setStopping(false)), [looking])
  const step = !steps ? '' : what === 'przeniesienie' || what === 'pozwolenie' ? 'Krok 1 z 2. ' : what === 'przywrocenie' ? '' : 'Krok 2 z 2. '
  return (
    <div role="status" className="flex items-end gap-3" data-testid="bin-progress">
      <div className="min-w-0 flex-1">
        <ProgressBar value={share} label={text} />
        <p className="num mt-1 text-[12px] text-muted">
          {step}
          {stopping && stops ? 'Kończę bieżącą część…' : text}
        </p>
        {p?.note && <p className="mt-1 text-[12px]">{p.note}</p>}
      </div>
      {stops && !far && (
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
