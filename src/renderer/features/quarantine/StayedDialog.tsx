/** What „Przywróć” or „Cofnij” did not bring back, over whatever page it was asked for on. */
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { useBin } from './store'

export function StayedDialog() {
  const stayed = useBin((s) => s.stayed)
  const asked = useBin((s) => s.asks.length > 0)
  const close = () => useBin.setState({ stayed: [] })
  // One window at a time: the question about the rest comes first.
  if (!stayed.length || asked) return null
  const lying = stayed.filter((r) => !r.gone)
  const gone = stayed.filter((r) => r.gone)
  return (
    <Dialog
      title={lying.length ? 'Nie wszystko udało się przywrócić' : 'Tego nie ma już w kwarantannie'}
      wide
      onClose={close}
      data-testid="stayed-dialog"
      actions={
        <button type="button" className="btn" onClick={close} data-autofocus="">
          Zamknij
        </button>
      }
    >
      {lying.length > 0 && (
        <>
          <p className="leading-snug">Te pozycje nadal leżą w kwarantannie.</p>
          <PathList label="Czego nie udało się przywrócić" testId="stayed-paths" rows={lying.map((r) => ({ path: r.path, note: r.error, bad: true }))} />
        </>
      )}
      {gone.length > 0 && (
        <>
          <p className="leading-snug">Te pozycje zostały już wcześniej przywrócone albo usunięte.</p>
          <PathList label="Czego nie ma już w kwarantannie" testId="stayed-gone" rows={gone.map((r) => ({ path: r.path }))} />
        </>
      )}
    </Dialog>
  )
}
