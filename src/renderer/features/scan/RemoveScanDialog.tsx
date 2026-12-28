/** The question before a saved scan is deleted; its result cannot be brought back. */
import type { ScanSummary } from '@shared/api'
import { formatDateTime } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { diskName } from './disks'
import { removeScan } from './store'

export function RemoveScanDialog({ scan, onClose }: { scan: Pick<ScanSummary, 'id' | 'volume' | 'finishedAt'>; onClose: () => void }) {
  return (
    <Dialog
      title="Usunąć ten skan z historii?"
      onClose={onClose}
      data-testid="scan-remove-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus="">
            Anuluj
          </button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              onClose()
              void removeScan(scan.id)
            }}
            data-testid="scan-remove-confirm"
          >
            Usuń z historii
          </button>
        </>
      }
    >
      <p className="leading-snug">
        Zniknie zapisany wynik skanu dysku {diskName(scan.volume)} z {formatDateTime(scan.finishedAt)}. Pliki na dysku zostają bez zmian.
      </p>
    </Dialog>
  )
}
