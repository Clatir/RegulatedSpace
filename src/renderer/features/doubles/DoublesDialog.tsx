/** The question before chosen duplicates go to the quarantine, and what stayed. */
import { useState } from 'react'
import type { DoubleFile } from '@shared/doubles'
import { counted, formatSize } from '@shared/format'
import type { PutResult } from '@shared/quarantine'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { errorText } from '../../lib/errors'
import { BinProgress } from '../quarantine/BinProgress'
import { apartFromStopped, toastMoved } from '../quarantine/store'
import { reloadDoubles, useDoubles } from './store'

type Step = { at: 'ask' | 'move' } | { at: 'failed'; error: string } | { at: 'refused'; refused: PutResult[] }

export function DoublesDialog({ run, files, bytes, disk }: { run: number; files: DoubleFile[]; bytes: number; disk: string }) {
  const [step, setStep] = useState<Step>({ at: 'ask' })
  // The list of the page changes while the files go; the question does not.
  const [asked] = useState({ files, bytes })
  const close = (): void => {
    if (step.at !== 'move') useDoubles.setState({ asking: false })
  }
  const move = async (): Promise<void> => {
    setStep({ at: 'move' })
    try {
      const r = await window.rs.doubles.take(run, asked.files.map((f) => f.id))
      if (!r.ok) return setStep({ at: 'failed', error: r.error })
      toastMoved(r.value, (path) => asked.files.find((f) => f.path === path)?.alloc ?? 0)
      useDoubles.setState({ chosen: new Set() })
      await reloadDoubles()
      const refused = apartFromStopped(r.value.filter((x) => !x.id || x.error))
      if (refused.length) setStep({ at: 'refused', refused })
      else useDoubles.setState({ asking: false })
    } catch (e) {
      setStep({ at: 'failed', error: errorText(e) })
    }
  }
  const cloud = asked.files.some((f) => f.cloud)
  const other = asked.files.some((f) => !f.path.startsWith(disk))
  const note = (f: DoubleFile): string | undefined => (f.cloud ? 'Zniknie też z chmury i z innych komputerów.' : f.path.startsWith(disk) ? undefined : 'Inny dysk: to może być kopia zapasowa.')
  const offer = step.at === 'ask' || step.at === 'move'

  return (
    <Dialog
      title={step.at === 'refused' ? 'Nie wszystko udało się przenieść' : `Przenieść ${counted(asked.files.length, 'duplikat', 'duplikaty', 'duplikatów')}?`}
      wide
      onClose={close}
      data-testid="doubles-dialog"
      actions={
        offer ? (
          <>
            <button type="button" className="btn mr-auto" onClick={close} disabled={step.at === 'move'}>
              Anuluj
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void move()} disabled={step.at === 'move'} data-autofocus="" data-testid="doubles-move">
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
      {step.at === 'refused' ? (
        <PathList label="Czego nie udało się przenieść" testId="doubles-refused" rows={step.refused.map((r) => ({ path: r.path, note: r.error ?? 'Nie udało się przenieść.', bad: true }))} />
      ) : (
        <>
          <p className="leading-snug">Z każdej grupy zostaje co najmniej jeden taki sam plik. Program sprawdzi go jeszcze raz, zanim cokolwiek przeniesie.</p>
          <PathList label="Co zniknie" testId="doubles-paths" rows={asked.files.map((f) => ({ path: f.path, amount: formatSize(f.alloc), note: note(f) }))} />
          {(cloud || other) && <p className="leading-snug text-warn">{cloud && 'Część plików leży w folderze chmury. '}{other && 'Część plików leży na innym dysku i może być kopią zapasową.'}</p>}
          <p className="leading-snug">Miejsce wróci dopiero po opróżnieniu kwarantanny. Do tego czasu wszystko da się przywrócić.</p>
          {step.at === 'failed' && (
            <p className="leading-snug text-danger" role="alert" data-testid="doubles-failed">
              {step.error}
            </p>
          )}
          {step.at === 'move' && <BinProgress or="przeniesienie" />}
        </>
      )}
    </Dialog>
  )
}
