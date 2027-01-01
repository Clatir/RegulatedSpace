/** Removal for good: how many files, how much and from where, before Windows asks for its consent; then how far it is, and what stayed. */
import { useMemo } from 'react'
import { STOPPED, UNKNOWN } from '@shared/bin'
import { counted, formatNumber, formatSize } from '@shared/format'
import { onNetwork } from '@shared/net'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { cx } from '../../components/ui'
import { BinProgress } from './BinProgress'
import { closePurge, hidePurge, putBack, runPurge, usePurge, type Purge } from './purge'
import { consentWords, foreignNote, lostWords, returnWords, sharedNote, totalsOf } from './words'

/** Things of one removal can be a hundred thousand, and its progress is told every second. */
function usePaths({ items, left, sum }: Purge) {
  return useMemo(() => {
    const why = new Map(left.map((l) => [l.id, l]))
    const asked = new Set(items.map((i) => i.id))
    const total = totalsOf(items)
    const apart = left.filter((l) => !asked.has(l.id))
    const rowsOf = (some: typeof left) => some.map((l) => ({ path: l.path, note: l.error, bad: true }))
    // Where the disk says something else than the list, the numbers of its rows are the old ones.
    const known = total.files === sum.files && total.bytes === sum.bytes
    return {
      rows: items.map((i) => {
        const stays = why.get(i.id)
        const bad = stays !== undefined && stays.code !== STOPPED && stays.code !== UNKNOWN
        return { path: i.path, amount: known ? formatSize(i.bytes) : undefined, note: bad ? stays.error : [sharedNote(i), foreignNote(i)].filter(Boolean).join(' ') || undefined, bad }
      }),
      kept: rowsOf(apart.filter((l) => l.code !== UNKNOWN)),
      lost: rowsOf(apart.filter((l) => l.code === UNKNOWN)),
      returns: returnWords(items),
      near: items.some((i) => !onNetwork(i.id)),
      far: items.some((i) => onNetwork(i.id))
    }
  }, [items, left, sum])
}

function Window({ purge }: { purge: Purge }) {
  const { items, sum, title, going, waits, note, why, noted, gone } = purge
  const { rows, kept, lost, returns, near, far } = usePaths(purge)
  const amount = formatSize(sum.bytes)
  const close = (
    <button type="button" className="btn" onClick={closePurge} data-autofocus="" data-testid="purge-close">
      {waits ? 'Zostaw w kwarantannie' : why || gone || !items.length ? 'Zamknij' : 'Anuluj'}
    </button>
  )
  return (
    <Dialog
      title={going ? 'Trwałe usuwanie' : title}
      wide
      unasked={purge.unasked}
      onClose={going ? hidePurge : closePurge}
      data-testid="purge-dialog"
      actions={
        going ? (
          <button type="button" className="btn" onClick={hidePurge} data-autofocus="" data-testid="purge-hide">
            Schowaj okno
          </button>
        ) : (
          <>
            {waits && items.length > 0 && (
              <button type="button" className="btn mr-auto" onClick={putBack} data-testid="purge-back">
                Przywróć na miejsce
              </button>
            )}
            {close}
            {items.length > 0 && (
              <button type="button" className="btn btn-accent" onClick={() => void runPurge()} data-testid="purge-confirm">
                Usuń trwale: {amount}
              </button>
            )}
          </>
        )
      }
    >
      {why && (
        <p className={cx('leading-snug', !why.calm && 'text-danger')} role="alert" data-testid="purge-error">
          {why.text}
        </p>
      )}
      {gone && (
        <p className="num leading-snug" role="status" data-testid="purge-gone">
          {gone}
        </p>
      )}
      {lost.length > 0 && (
        <>
          <p className="leading-snug">{lostWords(lost.length)}</p>
          <PathList label="O czym nie wiadomo, gdzie leży" testId="purge-lost" rows={lost} />
        </>
      )}
      {kept.length > 0 && (
        <>
          <p className="leading-snug">Tego nie da się teraz usunąć. Nadal leży w kwarantannie:</p>
          <PathList label="Czego nie da się usunąć" testId="purge-kept" rows={kept} />
        </>
      )}
      {items.length > 0 && (
        <>
          <p className="num" data-testid="purge-sum">
            {purge.left.length > kept.length + lost.length && `W kwarantannie zostało: ${counted(items.length, 'pozycja', 'pozycje', 'pozycji')}. `}Liczba plików: {formatNumber(sum.files)}. Rozmiar na dysku: {amount}.
          </p>
          <PathList label={going ? 'Co znika' : 'Co zniknie'} testId="purge-paths" rows={rows} />
          {returns && (
            <p className="num leading-snug" data-testid="purge-returns">
              {returns}
            </p>
          )}
          {note && (
            <p className="num leading-snug" data-testid="purge-note">
              {note}
            </p>
          )}
          {!going && (
            <p className="leading-snug" data-testid="purge-consent">
              Tego nie da się cofnąć. {consentWords(near, far)}
            </p>
          )}
        </>
      )}
      {noted && !why && (
        <p className="leading-snug text-warn" role="status" data-testid="purge-noted">
          {noted} Nic jeszcze nie zniknęło. Jeśli mimo to chcesz usunąć, kliknij „Usuń trwale” jeszcze raz.
        </p>
      )}
      {going && <BinProgress or="liczenie" />}
    </Dialog>
  )
}

export function PurgeDialog() {
  const purge = usePurge((s) => s.purge)
  return purge && !purge.hidden ? <Window purge={purge} /> : null
}
