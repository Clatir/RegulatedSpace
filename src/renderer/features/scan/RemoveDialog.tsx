/**
 * „Usuń” from a scan: what will go, then the quarantine by default or removal for good with Windows' consent. Nothing
 * leaves before a button is pressed, and what the service refuses is said at its path.
 */
import { useState } from 'react'
import type { NodeRow } from '@shared/api'
import { counted, formatNumber, formatSize, shownName } from '@shared/format'
import { nowhereOf, STOPPED } from '@shared/bin'
import { LINKS_UNKNOWN } from '@shared/net'
import type { PutResult } from '@shared/quarantine'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { cx } from '../../components/ui'
import { errorText } from '../../lib/errors'
import { BinProgress } from '../quarantine/BinProgress'
import { NotMoved } from '../quarantine/NotMoved'
import { apartFromLeft, askAgain } from '../quarantine/purge'
import { apartFromStopped, removedWords, toastMoved } from '../quarantine/store'
import { apartFromLost, forGoodNote, linksWords, LOST_TITLE } from '../quarantine/words'
import { ownerOf, ownerWarning } from '../programs/owners'
import { ownerOn } from './disks'
import { sizeOf } from './parts'
import { blockReason, outermost, removalNote, removalTotals, staysTaken } from './removal'
import { useDisk, type DiskState } from './store'

type Step = { at: 'ask' } | { at: 'move' | 'erase' } | { at: 'failed'; error: string; refused?: boolean; nowhere?: string[]; unsure?: true } | { at: 'refused'; refused: PutResult[] }

function Removal({ scanId, volume, rows }: NonNullable<DiskState['removal']>) {
  const [step, setStep] = useState<Step>({ at: 'ask' })
  // The rows as they were asked about: the numbers of the buttons do not move under the hand.
  const [asked] = useState(() => {
    const offered = outermost(rows.filter((r) => !blockReason(r, volume)))
    const kept = rows.filter((r) => blockReason(r, volume))
    return { offered, kept, sum: removalTotals(offered) }
  })
  const { offered, kept, sum } = asked
  const busy = step.at === 'move' || step.at === 'erase'
  const close = () => {
    if (!busy) useDisk.setState({ removal: null })
  }
  const nodes = offered.map((r) => r.id)
  const bytesOf = (path: string): number => offered.find((r) => r.path === path)?.alloc ?? 0

  const finish = (all: PutResult[]) => {
    const refused = apartFromStopped(all)
    useDisk.setState({ marked: [] })
    if (refused.length) setStep({ at: 'refused', refused })
    else useDisk.setState({ removal: null })
  }

  const move = async () => {
    setStep({ at: 'move' })
    try {
      const r = await window.rs.bin.put(scanId, nodes)
      if (!r.ok) return setStep({ at: 'failed', error: r.error })
      toastMoved(r.value, bytesOf)
      finish(r.value.filter((x) => !x.id || x.error))
    } catch (e) {
      setStep({ at: 'failed', error: errorText(e) })
    }
  }

  const erase = async () => {
    setStep({ at: 'erase' })
    try {
      const r = await window.rs.bin.erase(scanId, nodes, sum)
      if (!r.ok && r.waiting) {
        useDisk.setState({ marked: [], removal: null })
        return askAgain(r.waiting, r.error)
      }
      if (!r.ok) {
        const lost = new Set(r.nowhere)
        if (lost.size) useDisk.setState((s) => ({ marked: s.marked.filter((m) => !lost.has(m.path)) }))
        return setStep({ at: 'failed', error: r.error, refused: r.code === 'zgoda' || r.code === STOPPED, ...(lost.size && { nowhere: [...lost] }), ...(r.unsure && { unsure: true }) })
      }
      const stayed = new Set(r.value.refused.map((x) => x.path))
      finish(apartFromLeft(r.value.refused, r.value.removed.places ? removedWords(r.value.removed, staysTaken(offered.filter((o) => !stayed.has(o.path)))) : null))
    } catch (e) {
      setStep({ at: 'failed', error: errorText(e) })
    }
  }

  const nowhere = (step.at === 'failed' && step.nowhere) || []
  /** With the size each had, so without what nobody knows the place of. */
  const listed = offered.filter((r) => !nowhere.includes(r.path))
  const amount = formatSize(sum.bytes)
  const title =
    step.at === 'refused'
      ? apartFromLost(step.refused)[0].length
        ? 'Nie wszystko udało się usunąć'
        : LOST_TITLE
      : step.at === 'failed'
        ? 'Nie usunięto wszystkiego'
        : offered.length === 1
          ? `Usunąć „${shownName(offered[0]!.name)}”?`
          : offered.length
            ? `Usunąć zaznaczone: ${counted(offered.length, 'pozycję', 'pozycje', 'pozycji')}?`
            : 'Tego nie da się usunąć'
  const offer = offered.length > 0 && (step.at === 'ask' || busy)
  const note = (r: NodeRow): string | undefined => removalNote(r, ownerOn(volume, ownerOf(r.path)))

  return (
    <Dialog
      title={title}
      wide
      onClose={close}
      data-testid="remove-dialog"
      actions={
        offer ? (
          <>
            <button type="button" className="btn" onClick={close} disabled={busy}>
              Anuluj
            </button>
            <button type="button" className="btn" onClick={() => void erase()} disabled={busy} data-testid="remove-erase">
              Usuń trwale: {amount}
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void move()} disabled={busy} data-autofocus="" data-testid="remove-move">
              Przenieś do kwarantanny: {amount}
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
        <NotMoved rows={step.refused} testId="remove-refused" otherwise="Nie udało się usunąć." />
      ) : (
        <>
          <NotMoved rows={nowhereOf(nowhere, step.at === 'failed' && step.unsure)} testId="remove-refused" />
          {listed.length > 0 && (
            <>
              {!nowhere.length && (
                <p className="num" data-testid="remove-sum">
                  Liczba plików: {formatNumber(sum.files)}. Rozmiar na dysku: {amount}.
                </p>
              )}
              {nowhere.length > 0 && <p className="leading-snug">Pozostałe zaznaczone:</p>}
              <PathList label={step.at === 'failed' ? 'Co było zaznaczone' : 'Co zniknie'} testId="remove-paths" rows={listed.map((r) => ({ path: r.path, amount: sizeOf(r), note: note(r) }))} />
              {step.at !== 'failed' && (
                <>
                  <p className="leading-snug">Miejsce wróci dopiero po opróżnieniu kwarantanny. Do tego czasu wszystko da się przywrócić.</p>
                  <p className="leading-snug text-muted">{forGoodNote(volume.kind !== 'network', volume.kind === 'network')}</p>
                  {volume.serverLinks && offered.some((r) => r.dir) && (
                    <p className="leading-snug text-warn" data-testid="remove-links">
                      {linksWords(LINKS_UNKNOWN)}
                    </p>
                  )}
                </>
              )}
            </>
          )}
          {kept.length > 0 && (
            <>
              <p>Tego nie da się usunąć:</p>
              <PathList label="Czego nie da się usunąć" testId="remove-kept" rows={kept.map((r) => ({ path: r.path, note: blockReason(r, volume) ?? undefined }))} />
            </>
          )}
          {step.at === 'failed' && (
            <p className={cx('leading-snug', !step.refused && 'text-danger')} role="alert" data-testid="remove-error">
              {step.error}
            </p>
          )}
          {busy && <BinProgress or="przeniesienie" steps={step.at === 'erase'} />}
        </>
      )}
    </Dialog>
  )
}

export function RemoveDialog() {
  const removal = useDisk((s) => s.removal)
  return removal ? <Removal {...removal} /> : null
}
