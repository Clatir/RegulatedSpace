/** „Przenieś na inny dysk”: where to, then the copying with „Przerwij”, then what came of it. */
import { formatPercent, formatSize, shownName } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { cx, ProgressBar } from '../../components/ui'
import { go } from '../../store/nav'
import { pickFolder, startMove, stopMove, useLooking, useMove } from './store'
import { movedTitle, movedWords, percentOf, phaseWords } from './words'

const close = (): void => useMove.setState({ asked: null, done: null, error: null })

function Done() {
  const done = useMove((s) => s.done)!
  return (
    <Dialog
      title={movedTitle(done.result, shownName(done.row.name))}
      onClose={close}
      data-testid="move-done"
      actions={
        <>
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
          {done.result.original !== 'place' && (
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                close()
                go('quarantine')
              }}
            >
              Przejdź do Kwarantanny
            </button>
          )}
        </>
      }
    >
      <p className="selectable leading-snug break-all" data-testid="move-to">
        {done.result.to}
      </p>
      <p className="leading-snug" data-testid="move-result">
        {movedWords(done.result)}
      </p>
    </Dialog>
  )
}

export function MoveDialog() {
  const { asked, folder, notes, error, going, progress, stopping, hidden, done } = useMove()
  const looking = useLooking()
  if (done) return <Done />
  if (!asked || (going && hidden)) return null
  const { row } = asked
  const hide = () => useMove.setState({ hidden: true })
  const amount = formatSize(row.alloc)
  return (
    <Dialog
      title={`Przenieść „${shownName(row.name)}” na inny dysk?`}
      wide
      onClose={going ? hide : close}
      data-testid="move-dialog"
      actions={
        going ? (
          <>
            <button type="button" className="btn mr-auto" disabled={stopping || (progress?.phase === 'quarantine' && !looking)} onClick={stopMove} data-testid="move-stop">
              {stopping ? 'Przerywam…' : 'Przerwij'}
            </button>
            <button type="button" className="btn" onClick={hide} data-autofocus="" data-testid="move-hide">
              Schowaj okno
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={close} data-autofocus="">
              Anuluj
            </button>
            <button type="button" className="btn btn-accent" disabled={!folder || notes === null} onClick={() => void startMove()} data-testid="move-go">
              Przenieś: {amount}
            </button>
          </>
        )
      }
    >
      <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2">
        <dt className="text-muted">Skąd</dt>
        <dd className="selectable col-span-2 min-w-0 break-all" data-testid="move-from">
          {row.path}
        </dd>
        <dt className="text-muted">Dokąd</dt>
        <dd className="selectable min-w-0 break-all" data-testid="move-folder">
          {folder ? `${folder.replace(/\\+$/, '')}\\${row.name}` : <span className="text-muted">Nie wybrano jeszcze folderu na innym dysku.</span>}
        </dd>
        <dd>
          <button type="button" className={cx('btn', going && 'invisible')} onClick={() => void pickFolder()} data-testid="move-pick">
            Wybierz folder…
          </button>
        </dd>
      </dl>
      {going ? (
        <div role="status" data-testid="move-progress">
          <ProgressBar value={percentOf(progress)} label={phaseWords(progress)} />
          <p className="num mt-1 text-[12px] text-muted">
            {phaseWords(progress)}
            {progress && progress.total > 0 ? `: ${formatPercent(progress.done, progress.total)}. Każdy plik jest kopiowany i porównywany, więc to potrwa.` : '…'}
          </p>
          {looking && (
            <p className="mt-1 text-[12px]" data-testid="move-looking">
              {looking}
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="leading-snug">Program skopiuje pliki, porówna kopię z oryginałem i dopiero wtedy odda oryginał do kwarantanny. Miejsce wróci po jej opróżnieniu.</p>
          <p className="leading-snug text-muted">Programy, które otwierają te pliki ze starego miejsca, trzeba będzie wskazać na nowo. Niczego nie nadpisuje.</p>
          {folder && notes === null && (
            <p className="leading-snug text-muted" role="status">
              Sprawdzam nowe miejsce…
            </p>
          )}
          {notes?.map((note) => (
            <p key={note} className="leading-snug text-warn" data-testid="move-note">
              {note}
            </p>
          ))}
          {row.otherNames > 0 && <p className="leading-snug text-warn">Ten plik ma jeszcze inne nazwy, więc miejsce nie wróci, dopóki one zostają.</p>}
        </>
      )}
      {error && (
        <p className="leading-snug text-danger" role="alert" data-testid="move-error">
          {error}
        </p>
      )}
    </Dialog>
  )
}
