/** Removal for good: how many files, how much and from where, before Windows asks for its consent. */
import { useState } from 'react'
import { formatNumber, formatSize } from '@shared/format'
import type { QuarantineItem } from '@shared/quarantine'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { ProgressBar } from '../../components/ui'
import { errorText } from '../../lib/errors'
import { toast } from '../../store/toasts'
import { reloadBin, removedWords } from './store'
import { totalsOf } from './words'

export function PurgeDialog({ items, title, onClose }: { items: QuarantineItem[]; title: string; onClose: () => void }) {
  // As asked: the numbers of the button are the ones the service is held to.
  const [asked] = useState(() => ({ items, sum: totalsOf(items) }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = formatSize(asked.sum.bytes)
  const close = () => {
    if (!busy) onClose()
  }

  const purge = async () => {
    setBusy(true)
    try {
      const r = await window.rs.bin.purge(
        asked.items.map((i) => i.id),
        asked.sum
      )
      if (r.ok) {
        toast(removedWords(r.value))
        return onClose()
      }
      setError(r.error)
      // The list may no longer be what it was: read it again behind the window.
      void reloadBin()
    } catch (e) {
      setError(errorText(e))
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
      <PathList label="Co zniknie" testId="purge-paths" rows={asked.items.map((i) => ({ path: i.path, amount: formatSize(i.bytes) }))} />
      <p className="leading-snug">Tego nie da się cofnąć. Windows zapyta o zgodę.</p>
      {busy && (
        <div role="status">
          <ProgressBar value={null} label="Usuwanie" />
          <p className="mt-1 text-[12px] text-muted">Czekam na odpowiedź w oknie zgody Windowsa…</p>
        </div>
      )}
      {error && (
        <p className="leading-snug text-danger" role="alert" data-testid="purge-error">
          {error}
        </p>
      )}
    </Dialog>
  )
}
