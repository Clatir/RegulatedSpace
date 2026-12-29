/** Removal for good: how many files, how much and from where, before Windows asks for its consent. */
import { useState } from 'react'
import { formatNumber, formatSize } from '@shared/format'
import { NOTED } from '@shared/bin'
import { onNetwork } from '@shared/net'
import type { QuarantineItem } from '@shared/quarantine'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { cx } from '../../components/ui'
import { errorText } from '../../lib/errors'
import { toast } from '../../store/toasts'
import { BinProgress } from './BinProgress'
import { reloadBin, removedWords } from './store'
import { consentWords, foreignNote, returnWords, sharedNote, totalsOf } from './words'

export function PurgeDialog({ items, title, onClose }: { items: QuarantineItem[]; title: string; onClose: () => void }) {
  // As asked: the numbers of the button are the ones the service is held to.
  const [asked] = useState(() => ({ items, sum: totalsOf(items) }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; refused: boolean } | null>(null)
  /** What there is to know of the server, read there after the first click: the second one goes on. */
  const [noted, setNoted] = useState<string | null>(null)
  const amount = formatSize(asked.sum.bytes)
  const returns = returnWords(asked.items)
  const close = () => {
    if (!busy) onClose()
  }

  const purge = async () => {
    setBusy(true)
    try {
      const r = await window.rs.bin.purge(
        asked.items.map((i) => i.id),
        { ...asked.sum, ...(noted !== null && { note: noted }) }
      )
      if (r.ok) {
        toast(removedWords(r.value, asked.items.some((i) => i.shared)))
        return onClose()
      }
      if (r.code === NOTED) {
        setNoted(r.error)
        return setBusy(false)
      }
      setError({ text: r.error, refused: r.code === 'zgoda' })
      // The list may no longer be what it was: read it again behind the window.
      void reloadBin()
    } catch (e) {
      setError({ text: errorText(e), refused: false })
    }
    setBusy(false)
  }

  return (
    <Dialog
      title={title}
      wide
      onClose={close}
      data-testid="purge-dialog"
      actions={
        error ? (
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={close} disabled={busy} data-autofocus="">
              Anuluj
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void purge()} disabled={busy} data-testid="purge-confirm">
              Usuń trwale: {amount}
            </button>
          </>
        )
      }
    >
      <p className="num" data-testid="purge-sum">
        Liczba plików: {formatNumber(asked.sum.files)}. Rozmiar na dysku: {amount}.
      </p>
      <PathList label="Co zniknie" testId="purge-paths" rows={asked.items.map((i) => ({ path: i.path, amount: formatSize(i.bytes), note: [sharedNote(i), foreignNote(i)].filter(Boolean).join(' ') || undefined }))} />
      {returns && (
        <p className="num leading-snug" data-testid="purge-returns">
          {returns}
        </p>
      )}
      <p className="leading-snug" data-testid="purge-consent">Tego nie da się cofnąć. {consentWords(asked.items.some((i) => !onNetwork(i.id)), asked.items.some((i) => onNetwork(i.id)))}</p>
      {noted && !error && (
        <p className="leading-snug text-warn" role="status" data-testid="purge-noted">
          {noted} Nic jeszcze nie zniknęło. Jeśli mimo to chcesz usunąć, kliknij „Usuń trwale” jeszcze raz.
        </p>
      )}
      {busy && (
        <BinProgress or="zgoda" />
      )}
      {error && (
        <p className={cx('leading-snug', !error.refused && 'text-danger')} role="alert" data-testid="purge-error">
          {error.text}
        </p>
      )}
    </Dialog>
  )
}
