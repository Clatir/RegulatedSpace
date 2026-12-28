/** The other names of a file: the same content, counted once. */
import type { NodeRow } from '@shared/api'
import { Dialog } from '../../components/Dialog'
import { copyPath, useDisk } from './store'
import { useAsked } from './useAsked'

export function NamesDialog({ scanId, row }: { scanId: string; row: NodeRow }) {
  const names = useAsked(`names ${scanId} ${row.id}`, 0, () => window.rs.scan.names(scanId, row.id))
  const close = () => useDisk.setState({ namesOf: null })
  return (
    <Dialog
      title="Inne nazwy tego pliku"
      wide
      onClose={close}
      data-testid="names-dialog"
      actions={
        <button type="button" className="btn" onClick={close}>
          Zamknij
        </button>
      }
    >
      <p className="leading-snug text-muted">
        Ten plik ma kilka nazw i wszystkie prowadzą do tej samej treści. Na dysku zajmuje miejsce tylko raz. Pierwsza z poniższych ścieżek to zaznaczona pozycja.
      </p>
      {names.error && <p className="text-danger">{names.error}</p>}
      <ul className="overflow-hidden rounded-lg border border-line">
        {[row.path, ...(names.data ?? [])].map((path) => (
          <li key={path} className="flex items-center gap-3 border-b border-line px-3 py-1.5 last:border-b-0" data-testid="names-row">
            <span className="selectable min-w-0 flex-1 break-all">{path}</span>
            <button type="button" className="btn shrink-0" onClick={() => void copyPath(path)} aria-label={`Kopiuj ścieżkę: ${path}`}>
              Kopiuj
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
