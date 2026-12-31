/** What the search for duplicates did not compare, and why. */
import type { DoublesFound } from '@shared/doubles'
import { formatNumber } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { useDoubles } from './store'

export function LeftDialog({ found }: { found: DoublesFound }) {
  const close = (): void => useDoubles.setState({ leftOpen: false })
  const { left } = found
  const lines: [string, number][] = [
    ['Mniejsze niż wybrany rozmiar albo bez miejsca na dysku', left.small],
    ['Pliki Windowsa, programów, gier, kodu i niedokończonego przenoszenia', left.owned],
    ['Pliki w folderach chmury', left.cloud],
    ['Pliki w koszu i w kwarantannie', left.away],
    ...(found.unfinished ? [['Nieporównane do końca, bo szukanie przerwano', found.unfinished] as [string, number]] : [])
  ]
  return (
    <Dialog
      title="Czego nie porównano"
      wide
      onClose={close}
      data-testid="doubles-left-dialog"
      actions={
        <button type="button" className="btn" onClick={close} data-autofocus="">
          Zamknij
        </button>
      }
    >
      <dl className="num grid grid-cols-[1fr_auto] gap-x-6 gap-y-1">
        {lines.map(([text, n]) => (
          <div key={text} className="contents">
            <dt className="text-muted">{text}</dt>
            <dd className="text-right">{formatNumber(n)}</dd>
          </div>
        ))}
      </dl>
      {found.unreadTotal > 0 && (
        <>
          <p className="leading-snug">Nie udało się porównać: {formatNumber(found.unreadTotal)}.</p>
          <PathList label="Czego nie udało się porównać" testId="doubles-unread" rows={found.unread.map((u) => ({ path: u.path, note: u.error, bad: true }))} />
          {found.unreadTotal > found.unread.length && <p className="text-[12px] text-muted">Lista pokazuje pierwsze {formatNumber(found.unread.length)}.</p>}
        </>
      )}
    </Dialog>
  )
}
