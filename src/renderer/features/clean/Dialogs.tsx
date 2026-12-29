/** The windows of „Czyszczenie”: the question before it, what came of it, and ending a program that did not close. */
import { useEffect, useState } from 'react'
import { categoryOf, programName } from '@shared/catalog'
import type { CleanAsk, CleanReady } from '@shared/clean'
import { counted, formatDuration, formatNumber, formatSize } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { ProgressBar } from '../../components/ui'
import { go } from '../../store/nav'
import { listenToBin, restore, useBin } from '../quarantine/store'
import { closeApp, measureClean, runClean, useClean } from './store'
import { amountWords, apart, chosenOf, doneWords, goneWords, readyWords, specialWords, type Taken } from './words'

const takenFrom = (ready: readonly CleanReady[]): Taken[] =>
  ready.filter((r) => !r.skipped).map((r) => ({ id: r.id, how: categoryOf(r.id)!.how, unknown: r.bytes === null, files: r.files, bytes: r.bytes ?? 0 }))

/** What it is at and for how long: a tool of Windows says nothing itself and may take many minutes. */
function CleanProgress() {
  const step = useClean((s) => s.step)
  const moving = useBin((s) => s.progress)
  const [now, setNow] = useState(() => Date.now())
  useEffect(listenToBin, [])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const name = step && categoryOf(step.id)!.name
  const counts = step && step.what !== 'windows' && moving?.what === 'przeniesienie' && moving.total > 1 ? moving : null
  const text = !step
    ? 'Zaczynam…'
    : step.what === 'windows'
      ? `${name}: Windows pyta o zgodę, a potem sprząta sam i nie podaje, ile zostało. Trwa to ${formatDuration(Math.max(0, now - step.since))}.`
      : step.what === 'pozwolenie' && moving?.what === 'pozwolenie'
        ? 'Windows pyta o zgodę na przeniesienie tego, co należy do administratora komputera, ze wszystkich kategorii razem.'
        : `${step.what === 'pozwolenie' ? 'Miejsca administratora' : name}: przenoszę do kwarantanny${counts ? `, ${formatNumber(counts.done)} z ${formatNumber(counts.total)}` : '…'}`
  return (
    <div role="status" data-testid="clean-progress">
      <ProgressBar value={counts ? (100 * counts.done) / counts.total : null} label="Czyszczenie" />
      <p className="num mt-1 text-[12px] leading-snug text-muted">{text}</p>
    </div>
  )
}

/** Asked again of the disk when it opens: the button says what is there now, and the cleaning is held to that. */
export function ConfirmDialog({ asks, onClose }: { asks: CleanAsk[]; onClose: () => void }) {
  const [ready, setReady] = useState<CleanReady[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stopping, setStopping] = useState(false)
  const running = useClean((s) => s.running)
  const step = useClean((s) => s.step)
  useEffect(() => {
    let gone = false
    void measureClean(asks).then((r) => {
      if (gone) return
      if (typeof r === 'string') setError(r)
      else setReady(r)
    })
    return () => void (gone = true)
  }, [])
  const taken = takenFrom(ready ?? [])
  const sum = chosenOf(taken)
  const going = (ready ?? []).filter((r) => !r.skipped)
  const byWindows = going.filter((r) => categoryOf(r.id)!.how !== 'kwarantanna')
  const items = going.flatMap((r) => r.items)
  const dropped = (ready ?? []).flatMap((r) => r.dropped)
  const droppedCount = (ready ?? []).reduce((a, r) => a + r.droppedCount, 0)
  const special = specialWords(going.reduce((a, r) => a + r.special, 0))
  const close = () => {
    if (running) return
    void measureClean([])
    onClose()
  }
  const stop = () => {
    setStopping(true)
    void window.rs.bin.stop()
  }
  const run = async () => {
    const failed = await runClean(taken.map(({ id, files, bytes }) => ({ id, files, bytes })))
    if (failed) setError(failed)
    else onClose()
  }
  return (
    <Dialog
      title={ready && !taken.length ? 'Nie ma teraz nic do wyczyszczenia' : `Wyczyścić ${counted(ready ? sum.count : asks.length, 'kategorię', 'kategorie', 'kategorii')}?`}
      wide
      onClose={close}
      data-testid="clean-confirm"
      actions={
        error || (ready && !taken.length) ? (
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
        ) : (
          <>
            {running ? (
              // Once Windows has been asked, only its own window can say no.
              <button type="button" className="btn" onClick={stop} disabled={stopping || (step !== null && step.what !== 'przeniesienie')} data-testid="clean-stop">
                {stopping ? 'Kończę bieżącą część…' : 'Przerwij'}
              </button>
            ) : (
              <button type="button" className="btn" onClick={close} data-autofocus="">
                Anuluj
              </button>
            )}
            <button type="button" className="btn btn-accent" onClick={() => void run()} disabled={running || !ready} data-testid="clean-confirm-go">
              {ready ? `Wyczyść: ${amountWords(sum)}` : 'Wyczyść'}
            </button>
          </>
        )
      }
    >
      {!ready && !error && (
        <div role="status" data-testid="clean-measuring">
          <ProgressBar value={null} label="Sprawdzanie na dysku" />
          <p className="mt-1 text-[12px] text-muted">Sprawdzam na dysku, ile tego jest teraz…</p>
        </div>
      )}
      {ready && (
        <PathList
          label="Co zostanie wyczyszczone"
          testId="clean-confirm-rows"
          rows={ready.map((r) => ({ path: categoryOf(r.id)!.name, amount: r.skipped ? 'pominięte' : r.bytes === null ? 'nie wiadomo' : formatSize(r.bytes), note: readyWords(r) ?? categoryOf(r.id)!.effect, bad: readyWords(r) !== null }))}
        />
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
          Do kwarantanny trafi {counted(sum.back.files, 'plik', 'pliki', 'plików')}, {formatSize(sum.back.bytes)}. Wszystko da się stamtąd przywrócić, a miejsce wróci dopiero po jej opróżnieniu. Jeśli coś z tego należy do administratora komputera, Windows zapyta o zgodę na końcu, o wszystkie kategorie razem.
        </p>
      )}
      {byWindows.length > 0 && (
        <p className="leading-snug text-warn" data-testid="clean-confirm-gone">
          Bez cofnięcia: {byWindows.map((r) => goneWords({ name: categoryOf(r.id)!.name, disks: r.disks })).join(', ')}. Usuwa to Windows i przedtem zapyta o zgodę.{special && ` ${special}`}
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
  if (!done) return null
  const close = () => useClean.setState({ finished: null })
  const ids = done.flatMap((d) => d.ids)
  const moved = done.reduce((a, d) => ({ files: a.files + d.moved.files, bytes: a.bytes + d.moved.bytes }), { files: 0, bytes: 0 })
  const [lying, refused] = apart(done.flatMap((d) => d.refused))
  return (
    <Dialog
      title={moved.files ? `Do kwarantanny trafiło ${formatSize(moved.bytes)}` : 'Czyszczenie skończone'}
      wide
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
          {ids.length > 0 && (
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
      <PathList label="Co się stało" testId="clean-done-rows" rows={done.map((d) => ({ path: categoryOf(d.id)!.name, note: doneWords(d), bad: d.skipped !== null }))} />
      {moved.files > 0 && (
        <p className="leading-snug" data-testid="clean-done-space">
          Miejsce wróci dopiero po opróżnieniu kwarantanny.{done.some((d) => d.shared) && ' Miejsce po części plików nie wróci, bo mają jeszcze inne nazwy.'}
        </p>
      )}
      {lying.length > 0 && (
        <>
          <p className="leading-snug">Leży w kwarantannie, ale sprawdź:</p>
          <PathList label="Do sprawdzenia w kwarantannie" testId="clean-done-lying" rows={lying.map((r) => ({ path: r.path, note: r.error, bad: true }))} />
        </>
      )}
      {refused.length > 0 && (
        <>
          <p className="leading-snug">Zostało na swoim miejscu:</p>
          <PathList label="Co zostało" testId="clean-done-refused" rows={refused.map((r) => ({ path: r.path, note: r.error, bad: r.code !== 'zgoda' }))} />
        </>
      )}
    </Dialog>
  )
}

/** Only after a polite request that did not help (D35). */
export function ForceDialog() {
  const app = useClean((s) => s.force)
  if (!app) return null
  const close = () => useClean.setState({ force: null })
  const name = programName(app.name)
  return (
    <Dialog
      title={`Zakończyć ${name}?`}
      onClose={close}
      data-testid="clean-force"
      actions={
        <>
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zostaw otwarty
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              close()
              void closeApp(app, true)
            }}
            data-testid="clean-force-go"
          >
            Wymuś zamknięcie
          </button>
        </>
      }
    >
      <p className="leading-snug">
        {app.windows > 0 ? `Program ${name} nie zamknął się po prośbie. Może czekać na odpowiedź w swoim oknie, na przykład o zapisanie pliku.` : `Program ${name} działa bez okna, więc nie da się go zwyczajnie poprosić o zamknięcie.`}
      </p>
      <p className="leading-snug text-warn">Wymuszone zamknięcie traci wszystko, co nie jest w nim zapisane. Tego nie da się cofnąć.</p>
    </Dialog>
  )
}
