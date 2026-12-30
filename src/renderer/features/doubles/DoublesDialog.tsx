/** The question before chosen duplicates go to the quarantine, and what stayed. */
import { useState } from 'react'
import { freedBy, type DoubleFile, type DoublesTaken } from '@shared/doubles'
import { counted, formatSize } from '@shared/format'
import type { PutResult } from '@shared/quarantine'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { errorText } from '../../lib/errors'
import { BinProgress } from '../quarantine/BinProgress'
import { apartFromLeft, askAgain } from '../quarantine/purge'
import { apartFromStopped, removedWords, toastMoved } from '../quarantine/store'
import { forGoodNote, refusal } from '../quarantine/words'
import { reloadDoubles, useDoubles, type Asked } from './store'

type Step = { at: 'ask' } | { at: 'move'; forGood: boolean } | { at: 'failed'; error: string } | { at: 'left'; refused: PutResult[]; lost: DoublesTaken['lost']; error: string | null }

export function DoublesDialog({ asked }: { asked: Asked }) {
  const { disk } = asked
  const [step, setStep] = useState<Step>({ at: 'ask' })
  const close = (): void => {
    if (step.at !== 'move') useDoubles.setState({ asking: null })
  }
  const take = async (forGood: boolean): Promise<void> => {
    setStep({ at: 'move', forGood })
    try {
      const r = await window.rs.doubles.take(asked.run, asked.files.map((f) => f.id), forGood)
      if (!r.ok) return setStep({ at: 'failed', error: r.error })
      const { results, lost, removed, notRemoved, waiting } = r.value
      const sizes = new Map(asked.files.map((f) => [f.path, freedBy(f)]))
      if (!forGood) toastMoved(results, (path) => sizes.get(path) ?? 0)
      useDoubles.setState({ chosen: new Set() })
      await reloadDoubles()
      const stayed = results.filter((x) => !x.id || x.error)
      const refused = apartFromStopped(forGood ? apartFromLeft(stayed, removed?.places ? removedWords(removed, asked.files.some((f) => f.shared)) : null) : stayed)
      if (waiting) askAgain(waiting, notRemoved ?? '')
      if (refused.length || lost.length) setStep({ at: 'left', refused, lost, error: waiting ? null : notRemoved })
      else if (notRemoved && !waiting) setStep({ at: 'failed', error: notRemoved })
      else useDoubles.setState({ asking: null })
    } catch (e) {
      setStep({ at: 'failed', error: errorText(e) })
    }
  }
  const other = asked.files.some((f) => !f.path.startsWith(disk))
  const note = (f: DoubleFile): string | undefined => [!f.path.startsWith(disk) && 'Inny dysk: to może być kopia zapasowa.', f.shared && 'Ma jeszcze inną nazwę: miejsce nie wróci, dopóki ona zostaje.', f.byHand === 'obok-programu' && 'Leży obok programu, który może go potrzebować.'].filter(Boolean).join(' ') || undefined
  const offer = step.at === 'ask' || step.at === 'move'

  return (
    <Dialog
      title={step.at === 'left' ? (step.lost.length ? 'Sprawdź, czego brakuje' : 'Nie wszystko udało się usunąć') : `Usunąć ${counted(asked.files.length, 'duplikat', 'duplikaty', 'duplikatów')}?`}
      wide
      onClose={close}
      data-testid="doubles-dialog"
      actions={
        offer ? (
          <>
            <button type="button" className="btn" onClick={close} disabled={step.at === 'move'}>
              Anuluj
            </button>
            <button type="button" className="btn" onClick={() => void take(true)} disabled={step.at === 'move'} data-testid="doubles-erase">
              Usuń trwale: {formatSize(asked.bytes)}
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void take(false)} disabled={step.at === 'move'} data-autofocus="" data-testid="doubles-move">
              Przenieś do kwarantanny: {formatSize(asked.bytes)}
            </button>
          </>
        ) : (
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
        )
      }
    >
      {step.at === 'left' ? (
        <>
          {step.error && (
            <p className="leading-snug" data-testid="doubles-not-removed">
              {step.error}
            </p>
          )}
          {step.lost.length > 0 && (
            <>
              <p className="leading-snug text-danger" role="alert">
                Te kopie są w kwarantannie, a takiego samego pliku na swoim miejscu może już nie być. Przywróć je, zanim opróżnisz kwarantannę.
              </p>
              <PathList label="Kopie do przywrócenia" testId="doubles-lost" rows={step.lost.map((l) => ({ path: l.path, note: l.why, bad: true }))} />
            </>
          )}
          {step.refused.length > 0 && <PathList label="Czego nie udało się usunąć" testId="doubles-refused" rows={step.refused.map((r) => ({ path: r.path, note: refusal(r), bad: true }))} />}
        </>
      ) : (
        <>
          <p className="leading-snug">Z każdej grupy zostaje co najmniej jeden taki sam plik. Program sprawdzi go jeszcze raz, zanim cokolwiek przeniesie.</p>
          <PathList label="Co zniknie" testId="doubles-paths" rows={asked.files.map((f) => ({ path: f.path, amount: formatSize(f.alloc), note: note(f) }))} />
          {other && <p className="leading-snug text-warn">Część plików leży na innym dysku i może być kopią zapasową.</p>}
          <p className="leading-snug">Miejsce wróci dopiero po opróżnieniu kwarantanny. Do tego czasu wszystko da się przywrócić.</p>
          <p className="leading-snug text-muted">{forGoodNote((asked.net ?? 0) < asked.files.length, !!asked.net)}</p>
          {step.at === 'failed' && (
            <p className="leading-snug text-danger" role="alert" data-testid="doubles-failed">
              {step.error}
            </p>
          )}
          {step.at === 'move' && <BinProgress or="przeniesienie" steps={step.forGood} />}
        </>
      )}
    </Dialog>
  )
}
