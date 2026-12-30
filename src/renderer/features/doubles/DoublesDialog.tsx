/** The question before chosen duplicates go to the quarantine, how far that is, and what stayed. */
import type { DoubleFile } from '@shared/doubles'
import { counted, formatNumber, formatSize } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { cx, ProgressBar } from '../../components/ui'
import { BinProgress } from '../quarantine/BinProgress'
import { forGoodNote, refusal } from '../quarantine/words'
import { closeDoubles, hideDoubles, showDoubles, takeDoubles, useDoubles, type Asked } from './store'

/** Before anything moves, and again after it, the files that stay are looked at: it is a work of its own and has a number of its own. */
function Working({ forGood }: { forGood: boolean }) {
  const checking = useDoubles((s) => (s.progress?.phase === 'zostaja' ? s.progress : null))
  if (!checking) return <BinProgress or="przeniesienie" steps={forGood} />
  return (
    <div role="status" data-testid="doubles-checking">
      <ProgressBar value={checking.total ? (100 * checking.done) / checking.total : null} label="Sprawdzanie plików, które zostają" />
      <p className="num mt-1 text-[12px] text-muted">
        Sprawdzam pliki, które zostają: {formatNumber(checking.done)} z {formatNumber(checking.total)}
      </p>
    </div>
  )
}

/** On the page while the window is hidden. */
export function DoublesStrip() {
  const hidden = useDoubles((s) => s.asking !== null && s.hidden)
  const step = useDoubles((s) => s.step)
  if (!hidden || step.at !== 'move') return null
  return (
    <section className="mx-5 mt-2 flex shrink-0 items-end gap-4 rounded-lg border border-line-strong bg-panel px-4 py-2.5" aria-label="Postęp usuwania duplikatów" data-testid="doubles-strip">
      <div className="min-w-0 flex-1">
        <Working forGood={step.forGood} />
      </div>
      <button type="button" className="btn shrink-0" onClick={showDoubles} data-testid="doubles-show">
        Pokaż okno
      </button>
    </section>
  )
}

export function DoublesDialog() {
  const asked = useDoubles((s) => s.asking)
  const hidden = useDoubles((s) => s.hidden)
  return asked && !hidden ? <Window key={asked.run} asked={asked} /> : null
}

function Window({ asked }: { asked: Asked }) {
  const { disk } = asked
  const step = useDoubles((s) => s.step)
  const unasked = useDoubles((s) => s.unasked)
  const other = asked.files.some((f) => !f.path.startsWith(disk))
  const note = (f: DoubleFile): string | undefined => [!f.path.startsWith(disk) && 'Inny dysk: to może być kopia zapasowa.', f.shared && 'Ma jeszcze inną nazwę: miejsce nie wróci, dopóki ona zostaje.', f.byHand === 'obok-programu' && 'Leży obok programu, który może go potrzebować.'].filter(Boolean).join(' ') || undefined

  return (
    <Dialog
      title={step.at === 'left' ? (step.lost.length ? 'Sprawdź, czego brakuje' : step.unsure ? 'Sprawdź, co zostało usunięte' : 'Nie wszystko udało się usunąć') : step.at === 'move' ? 'Trwa usuwanie duplikatów' : `Usunąć ${counted(asked.files.length, 'duplikat', 'duplikaty', 'duplikatów')}?`}
      wide
      unasked={unasked}
      onClose={closeDoubles}
      data-testid="doubles-dialog"
      actions={
        step.at === 'move' ? (
          <button type="button" className="btn" onClick={hideDoubles} data-autofocus="" data-testid="doubles-hide">
            Schowaj okno
          </button>
        ) : step.at === 'ask' ? (
          <>
            <button type="button" className="btn" onClick={closeDoubles}>
              Anuluj
            </button>
            <button type="button" className="btn" onClick={() => void takeDoubles(true)} data-testid="doubles-erase">
              Usuń trwale: {formatSize(asked.bytes)}
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void takeDoubles(false)} data-autofocus="" data-testid="doubles-move">
              Przenieś do kwarantanny: {formatSize(asked.bytes)}
            </button>
          </>
        ) : (
          <button type="button" className="btn" onClick={closeDoubles} data-autofocus="">
            Zamknij
          </button>
        )
      }
    >
      {step.at === 'left' ? (
        <>
          {step.error && (
            <p className="leading-snug" data-testid="doubles-not-removed">
              {step.error}
            </p>
          )}
          {step.lost.length > 0 && (
            <>
              <p className="leading-snug text-danger" role="alert">
                Te kopie są w kwarantannie, a takiego samego pliku na swoim miejscu może już nie być. Przywróć je, zanim opróżnisz kwarantannę.
              </p>
              <PathList label="Kopie do przywrócenia" testId="doubles-lost" rows={step.lost.map((l) => ({ path: l.path, note: l.why, bad: true }))} />
            </>
          )}
          {step.refused.length > 0 && <PathList label="Czego nie udało się usunąć" testId="doubles-refused" rows={step.refused.map((r) => ({ path: r.path, note: refusal(r), bad: true }))} />}
        </>
      ) : (
        <>
          <p className="leading-snug">Z każdej grupy zostaje co najmniej jeden taki sam plik. Program sprawdzi go jeszcze raz, zanim cokolwiek przeniesie.</p>
          <PathList label="Co zniknie" testId="doubles-paths" rows={asked.files.map((f) => ({ path: f.path, amount: formatSize(f.alloc), note: note(f) }))} />
          {other && <p className="leading-snug text-warn">Część plików leży na innym dysku i może być kopią zapasową.</p>}
          <p className="leading-snug">Miejsce wróci dopiero po opróżnieniu kwarantanny. Do tego czasu wszystko da się przywrócić.</p>
          {step.at === 'ask' && <p className="leading-snug text-muted">{forGoodNote((asked.net ?? 0) < asked.files.length, !!asked.net)}</p>}
          {step.at === 'failed' && (
            <p className={cx('leading-snug', !step.calm && 'text-danger')} role="alert" data-testid="doubles-failed">
              {step.error}
            </p>
          )}
          {step.at === 'move' && <Working forGood={step.forGood} />}
        </>
      )}
    </Dialog>
  )
}
