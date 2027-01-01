/** The windows of „Czyszczenie”: the question before it, what came of it, and ending a program that did not close. */
import { useEffect, useState } from 'react'
import { categoryOf, programName } from '@shared/catalog'
import { ALLOWED } from '@shared/bin'
import type { CleanReady } from '@shared/clean'
import { counted, formatDuration, formatNumber, formatSize, plural } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { ForceQuestion } from '../../components/ForceQuestion'
import { PathList } from '../../components/PathList'
import { cx, ProgressBar } from '../../components/ui'
import { go } from '../../store/nav'
import { askAgain } from '../quarantine/purge'
import { listenToBin, restore, useBin } from '../quarantine/store'
import { apartFromLost, forGoodNote, goneWord, linksWords, lookingWords, lostWords, progressWords, refusal } from '../quarantine/words'
import { askClean, closeApp, closeQuestion, hideQuestion, leftToAsk, ownChoice, runClean, showQuestion, stopQuestion, useClean, type Question } from './store'
import { amountWords, apart, chosenOf, doneWords, goneWords, insideWords, readyWords, specialWords, type Taken } from './words'

const LONG_MS = 10_000
const ADMIN_NOTE = ` Jeśli coś z tego należy do administratora komputera, Windows zapyta o zgodę na końcu, o wszystkie kategorie razem. Jedno pytanie wymienia wszystkie swoje foldery i obejmuje najwyżej ${formatNumber(ALLOWED)} rzeczy, więc może być ich kilka.`

const takenFrom = (ready: readonly CleanReady[]): Taken[] =>
  ready.filter((r) => !r.skipped).map((r) => ({ id: r.id, how: categoryOf(r.id)!.how, unknown: r.bytes === null, files: r.files, bytes: r.bytes ?? 0 }))

function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Before the question: how many of the things have been counted. One huge folder is one thing, so the time is told as well. */
function Measuring() {
  const step = useClean((s) => (s.step?.what === 'sprawdzanie' ? s.step : null))
  const now = useNow()
  const total = step?.total ?? 0
  const done = step?.done ?? 0
  const long = step ? now - step.since : 0
  return (
    <div role="status" data-testid="clean-measuring">
      <ProgressBar value={total > 1 && done > 0 ? (100 * done) / total : null} label="Sprawdzanie na dysku" />
      <p className="num mt-1 text-[12px] text-muted">
        Sprawdzam na dysku, ile tego jest teraz{total > 1 ? `: ${formatNumber(done)} z ${formatNumber(total)}.` : '…'}
        {long >= LONG_MS && ` Trwa to ${formatDuration(long)}.`}
      </p>
    </div>
  )
}

/** What it is at and for how long: a tool of Windows says nothing itself and may take many minutes. */
function CleanProgress() {
  const step = useClean((s) => s.step)
  const moving = useBin((s) => s.progress)
  const looking = lookingWords(moving)
  const now = useNow()
  useEffect(listenToBin, [])
  const name = step && categoryOf(step.id)!.name
  const counts = step && step.what !== 'windows' && moving?.what === 'przeniesienie' && moving.total > 1 ? moving : null
  /** The removal itself, of all the categories: before and after the question of Windows. */
  const removal = step?.what === 'zgoda' && moving && moving.what !== 'zgoda' && moving.what !== 'przywrocenie' ? progressWords(moving) : null
  const text = !step
    ? 'Zaczynam…'
    : moving?.what === 'przywrocenie'
      ? 'Przywracam pliki na swoje miejsce…'
      : removal
        ? `${removal.text}, ze wszystkich kategorii razem.`
      : step.what === 'windows'
        ? `${name}: Windows pyta o zgodę, a potem sprząta sam i nie podaje, ile zostało. Trwa to ${formatDuration(Math.max(0, now - step.since))}.`
        : step.what === 'zgoda'
          ? `Windows pyta o zgodę na trwałe usunięcie, ze wszystkich kategorii razem. Po „Nie” pliki wrócą na swoje miejsce.${moving?.note ? ` ${moving.note}` : ''}`
          : step.what === 'pozwolenie' && moving?.what === 'pozwolenie'
            ? `Windows pyta o zgodę na przeniesienie tego, co należy do administratora komputera, ze wszystkich kategorii razem${step.total ? `: ${counted(step.total, 'rzecz', 'rzeczy', 'rzeczy')}` : ''}.${(step.total ?? 0) > ALLOWED ? ` Zapyta co najmniej ${counted(Math.ceil(step.total! / ALLOWED), 'raz', 'razy', 'razy')}, bo jedno pytanie obejmuje najwyżej ${formatNumber(ALLOWED)} rzeczy.` : ''}`
            : `${step.what === 'pozwolenie' ? 'Miejsca administratora' : name}: przenoszę do kwarantanny${counts ? `, ${formatNumber(counts.done)} z ${formatNumber(counts.total)}` : '…'}`
  return (
    <div role="status" data-testid="clean-progress">
      <ProgressBar value={counts ? (100 * counts.done) / counts.total : (removal?.share ?? null)} label="Czyszczenie" />
      <p className="num mt-1 text-[12px] leading-snug text-muted">{text}</p>
      {looking && <p className="mt-1 text-[12px]">{looking}</p>}
    </div>
  )
}

export function ConfirmDialog() {
  const question = useClean((s) => s.question)
  return question && !question.hidden ? <Confirm question={question} /> : null
}

function Confirm({ question: { asks, ready, error, stopping, unasked } }: { question: Question }) {
  const running = useClean((s) => s.running)
  const step = useClean((s) => s.step)
  const removable = useBin((s) => s.progress !== null && progressWords(s.progress).stops)
  const taken = takenFrom(ready ?? [])
  const sum = chosenOf(taken)
  const going = (ready ?? []).filter((r) => !r.skipped)
  const byWindows = going.filter((r) => categoryOf(r.id)!.how !== 'kwarantanna')
  const items = going.flatMap((r) => r.items)
  const dropped = (ready ?? []).flatMap((r) => r.dropped)
  const droppedCount = (ready ?? []).reduce((a, r) => a + r.droppedCount, 0)
  const net = going.reduce((a, r) => a + (r.net ?? 0), 0)
  const near = going.some((r) => categoryOf(r.id)!.how === 'kwarantanna' && r.places > (r.net ?? 0))
  const note = going.find((r) => r.note)?.note
  const special = specialWords(going.reduce((a, r) => a + r.special, 0))
  /** Windows does not stop its own tool half-way, but the ones after it need not begin. */
  const later = step?.what === 'windows' && byWindows.findIndex((r) => r.id === step.id) < byWindows.length - 1
  const looking = useBin((s) => lookingWords(s.progress) !== null)
  const stops = looking || step === null || step.what === 'przeniesienie' || (step.what === 'zgoda' && removable)
  const places = going.filter((r) => categoryOf(r.id)!.how === 'kwarantanna' && !r.items.length)
  const noErase = going.find((r) => r.noErase)?.noErase
  const run = (forGood: boolean): void => void runClean(taken.map(({ id, files, bytes }) => ({ id, files, bytes })), forGood)
  return (
    <Dialog
      title={running ? 'Trwa czyszczenie' : ready && !taken.length ? 'Nie ma teraz nic do wyczyszczenia' : `Wyczyścić ${counted(ready ? sum.count : asks.length, 'kategorię', 'kategorie', 'kategorii')}?`}
      wide
      unasked={unasked}
      onClose={closeQuestion}
      data-testid="clean-confirm"
      actions={
        running ? (
          <>
            {/* While Windows asks, only its own window can say no. */}
            <button type="button" className="btn mr-auto" onClick={stopQuestion} disabled={stopping || !(stops || later)} data-testid="clean-stop">
              {later ? (stopping ? 'Następne się nie zaczną' : 'Nie zaczynaj następnych') : stopping ? 'Kończę bieżącą część…' : 'Przerwij'}
            </button>
            <button type="button" className="btn" onClick={hideQuestion} data-autofocus="" data-testid="clean-hide">
              Schowaj okno
            </button>
          </>
        ) : error || (ready && !taken.length) ? (
          <button type="button" className="btn" onClick={closeQuestion} data-autofocus="">
            Zamknij
          </button>
        ) : (
          <>
            {!ready && (
              <button type="button" className="btn mr-auto" onClick={hideQuestion} data-testid="clean-hide">
                Schowaj okno
              </button>
            )}
            <button type="button" className="btn" onClick={closeQuestion} data-autofocus="">
              Anuluj
            </button>
            {going.length > byWindows.length && (
              <button type="button" className="btn" onClick={() => run(true)} disabled={!!noErase} data-testid="clean-confirm-erase">
                Usuń trwale: {amountWords(sum)}
              </button>
            )}
            <button type="button" className="btn btn-accent" onClick={() => run(false)} disabled={!ready} data-testid="clean-confirm-go">
              {!ready ? 'Wyczyść' : `${going.length > byWindows.length ? 'Wyczyść' : 'Usuń trwale'}: ${amountWords(sum)}`}
            </button>
          </>
        )
      }
    >
      {!ready && !error && !running && <Measuring />}
      {ready && (
        <PathList
          label="Co zostanie wyczyszczone"
          testId="clean-confirm-rows"
          rows={ready.map((r) => ({ path: categoryOf(r.id)!.name, amount: r.skipped ? 'pominięte' : r.bytes === null ? 'nie wiadomo' : formatSize(r.bytes), note: readyWords(r) ?? categoryOf(r.id)!.effect, bad: readyWords(r) !== null }))}
        />
      )}
      {places.length > 0 && (
        <>
          <p className="leading-snug">Miejsca, z których to zniknie:</p>
          <PathList label="Miejsca" testId="clean-confirm-where" rows={places.flatMap((r) => r.where.map((w) => ({ path: w.path, amount: formatSize(w.bytes), note: insideWords(w) ?? undefined })))} />
        </>
      )}
      {items.length > 0 && (
        <>
          <p className="leading-snug">Twoje pliki, które znikną ze swojego miejsca:</p>
          <PathList label="Twoje pliki" testId="clean-confirm-items" rows={items.map((i) => ({ path: i.path, amount: formatSize(i.bytes), ...(i.along && { note: `Idzie razem z plikiem „${i.along}”, bo to jedna baza danych.` }) }))} />
        </>
      )}
      {droppedCount > 0 && (
        <>
          <p className="leading-snug">Zostaje po sprawdzeniu na dysku: {counted(droppedCount, 'miejsce', 'miejsca', 'miejsc')}.</p>
          <PathList label="Co zostaje" testId="clean-confirm-dropped" rows={dropped.map((x) => ({ path: x.path, note: x.why }))} />
        </>
      )}
      {sum.back.files > 0 && (
        <p className="leading-snug" data-testid="clean-confirm-back">
          Do kwarantanny {plural(sum.back.files, 'trafi', 'trafią', 'trafi')} {counted(sum.back.files, 'plik', 'pliki', 'plików')}, {formatSize(sum.back.bytes)}. Wszystko da się stamtąd przywrócić, a miejsce wróci dopiero po jej opróżnieniu.{near && ADMIN_NOTE}
        </p>
      )}
      {ready && !running && going.length > byWindows.length && (
        <p className={cx('leading-snug', noErase ? 'text-warn' : 'text-muted')} data-testid="clean-confirm-for-good">
          {noErase ? `„Usuń trwale” jest teraz niedostępne. ${noErase}` : forGoodNote(near, net > 0)}
        </p>
      )}
      {note && (
        <p className="leading-snug text-warn" data-testid="clean-confirm-note">
          Miejsca na dysku sieciowym: {note[0]!.toLowerCase()}
          {linksWords(note).slice(1)}
        </p>
      )}
      {byWindows.length > 0 && (
        <p className="leading-snug text-warn" data-testid="clean-confirm-gone">
          Bez cofnięcia: {byWindows.map((r) => goneWords({ ...r, name: categoryOf(r.id)!.name, where: r.where.map((w) => w.path) })).join('; ')}. Usuwa to Windows i przedtem zapyta o zgodę{byWindows.length > 1 && ', o każdą z tych rzeczy osobno'}.{special && ` ${special}`}
        </p>
      )}
      {running && <CleanProgress />}
      {error && (
        <p className="leading-snug text-danger" role="alert" data-testid="clean-confirm-error">
          {error}
        </p>
      )}
    </Dialog>
  )
}

export function DoneDialog() {
  const done = useClean((s) => s.finished)
  const asked = useClean((s) => s.asked)
  const away = useClean((s) => s.away)
  if (!done) return null
  const close = () => useClean.setState({ finished: null })
  const again = leftToAsk(done, asked)
  const unsure = done.some((d) => d.unsure)
  const nothing = done.every((d) => !d.moved.files && !d.removed.places && !d.removed.files && !d.ids.length && !d.going && (d.why || categoryOf(d.id)!.how === 'kwarantanna'))
  const ids = done.flatMap((d) => d.ids)
  const waiting = done.flatMap((d) => d.waiting ?? [])
  const moved = done.reduce((a, d) => ({ files: a.files + d.moved.files, bytes: a.bytes + d.moved.bytes }), { files: 0, bytes: 0 })
  const removed = done.reduce((a, d) => a + d.removed.bytes, 0)
  const note = done.find((d) => d.removed.note)?.removed.note
  const [lying, rest] = apart(done.flatMap((d) => d.refused))
  const [refused, lost] = apartFromLost(rest)
  return (
    <Dialog
      title={unsure ? 'Sprawdź, co zostało usunięte' : moved.files ? `Do kwarantanny trafiło ${formatSize(moved.bytes)}` : removed ? `${goneWord(note)} ${formatSize(removed)}` : nothing && !lost.length ? 'Nic nie zostało usunięte' : 'Czyszczenie skończone'}
      wide
      unasked={away}
      onClose={close}
      data-testid="clean-done"
      actions={
        <>
          {ids.length > 0 && (
            <button
              type="button"
              className="btn mr-auto"
              onClick={() => {
                close()
                void restore(ids)
              }}
              data-testid="clean-undo"
            >
              Cofnij
            </button>
          )}
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
          {again.length > 0 && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                close()
                void askClean(again)
              }}
              data-testid="clean-again"
            >
              Spróbuj jeszcze raz…
            </button>
          )}
          {waiting.length > 0 && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                close()
                askAgain(waiting, 'Pliki leżą w kwarantannie. Nic nie zostało jeszcze usunięte trwale.')
              }}
              data-testid="clean-ask-again"
            >
              Usuń trwale: {formatSize(waiting.reduce((a, w) => a + w.bytes, 0))}…
            </button>
          )}
          {(ids.length > 0 || unsure || lost.length > 0) && (
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                close()
                go('quarantine')
              }}
              data-testid="clean-to-bin"
            >
              Przejdź do Kwarantanny
            </button>
          )}
        </>
      }
    >
      <PathList label="Co się stało" testId="clean-done-rows" rows={done.map((d) => ({ path: categoryOf(d.id)!.name, note: doneWords(d), bad: d.skipped !== null && !ownChoice(d.why) }))} />
      {moved.files > 0 && (
        <p className="leading-snug" data-testid="clean-done-space">
          Miejsce wróci dopiero po opróżnieniu kwarantanny.{done.some((d) => d.shared) && ' Miejsce po części plików nie wróci, bo mają jeszcze inne nazwy.'}
        </p>
      )}
      {removed > 0 && done.some((d) => d.shared) && <p className="leading-snug">Miejsce po części plików nie wróci, bo mają jeszcze inne nazwy.</p>}
      {note && (
        <p className="leading-snug" data-testid="clean-done-note">
          {note}
        </p>
      )}
      {lying.length > 0 && (
        <>
          <p className="leading-snug">Leży w kwarantannie, ale sprawdź:</p>
          <PathList label="Do sprawdzenia w kwarantannie" testId="clean-done-lying" rows={lying.map((r) => ({ path: r.path, note: r.error, bad: true }))} />
        </>
      )}
      {lost.length > 0 && (
        <>
          <p className="leading-snug" data-testid="clean-done-lost">
            {lostWords(lost.length)}
          </p>
          <PathList label="O czym nie wiadomo, gdzie leży" testId="clean-done-unsure" rows={lost.map((r) => ({ path: r.path, note: refusal(r), bad: true }))} />
        </>
      )}
      {refused.length > 0 && (
        <>
          <p className="leading-snug">Zostało na swoim miejscu:</p>
          <PathList label="Co zostało" testId="clean-done-refused" rows={refused.map((r) => ({ path: r.path, note: refusal(r), bad: !ownChoice(r.code) }))} />
        </>
      )}
    </Dialog>
  )
}

/** On the page while its window is hidden: what goes on, and the way back to the window. */
export function CleanStrip() {
  const hidden = useClean((s) => s.question?.hidden ?? false)
  const running = useClean((s) => s.running)
  if (!hidden) return null
  return (
    <div className="flex shrink-0 items-end gap-3 border-b border-line px-5 py-1.5" data-testid="clean-strip">
      <div className="min-w-0 flex-1">{running ? <CleanProgress /> : <Measuring />}</div>
      <button type="button" className="btn shrink-0" onClick={showQuestion} data-testid="clean-show">
        Pokaż okno
      </button>
    </div>
  )
}

/** Only after a polite request that did not help (D35). */
export function ForceDialog() {
  const app = useClean((s) => s.force)
  if (!app) return null
  const close = () => useClean.setState({ force: null })
  const name = programName(app.name)
  return (
    <ForceQuestion
      name={name}
      why={app.windows > 0 ? `Program ${name} nie zamknął się po prośbie. Może czekać na odpowiedź w swoim oknie, na przykład o zapisanie pliku.` : `Program ${name} działa bez okna, więc nie da się go zwyczajnie poprosić o zamknięcie.`}
      onForce={() => {
        close()
        void closeApp(app, true)
      }}
      onClose={close}
      testId="clean-force"
      goTestId="clean-force-go"
    />
  )
}
