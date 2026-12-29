/** „Zostaw tylko w chmurze”: the content stays there and its place on this disk comes back. */
import { formatSize, shownName } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { startFree, useMove } from './store'
import { freedWords, pinWords } from './words'

export function FreeDialog() {
  const cloud = useMove((s) => s.cloud)
  const { freeing, freed, error } = useMove()
  if (!cloud) return null
  const pins = pinWords(cloud.row)
  const close = () => {
    if (!freeing) useMove.setState({ cloud: null, freed: null, error: null })
  }
  return (
    <Dialog
      title={freed ? 'Zlecone chmurze' : `Zostawić „${shownName(cloud.row.name)}” tylko w chmurze?`}
      wide
      onClose={close}
      data-testid="free-dialog"
      actions={
        freed ? (
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={close} disabled={freeing} data-autofocus="">
              Anuluj
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void startFree()} disabled={freeing} data-testid="free-go">
              {freeing ? 'Pytam chmurę…' : `Zostaw tylko w chmurze: ${formatSize(cloud.row.alloc)}`}
            </button>
          </>
        )
      }
    >
      {freed ? (
        <>
          <p className="leading-snug" data-testid="free-result">
            {freedWords(freed)}
          </p>
          {freed.reasons.length > 0 && <PathList label="Co zostało na dysku" testId="free-skipped" rows={freed.reasons.map((r) => ({ path: r.example, amount: `${r.count}`, note: r.reason, bad: true }))} />}
        </>
      ) : (
        <>
          <p className="selectable leading-snug break-all">{cloud.row.path}</p>
          <p className="leading-snug">Pliki zostają na swoim miejscu na liście, ale ich treść będzie tylko w chmurze. Otwarcie pliku pobierze go znowu i wymaga internetu.</p>
          {pins && (
            <p className="leading-snug" data-testid="free-pins">
              {pins}
            </p>
          )}
          <p className="leading-snug text-muted">Plik, którego chmura jeszcze nie ma albo nie ma jego ostatnich zmian, zostaje na dysku.</p>
        </>
      )}
      {error && (
        <p className="leading-snug text-danger" role="alert" data-testid="free-error">
          {error}
        </p>
      )}
    </Dialog>
  )
}
