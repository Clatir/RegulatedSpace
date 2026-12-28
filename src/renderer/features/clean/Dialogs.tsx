/** The windows of „Czyszczenie”: the question before it, what came of it, and ending a program that did not close. */
import { useState } from 'react'
import type { CleanRow } from '@shared/clean'
import { counted, formatSize } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { go } from '../../store/nav'
import { BinProgress } from '../quarantine/BinProgress'
import { restore } from '../quarantine/store'
import { closeApp, runClean, useClean } from './store'
import { amountWords, chosenOf, doneWords, runningWords } from './words'

export function ConfirmDialog({ rows, onClose }: { rows: CleanRow[]; onClose: () => void }) {
  // As asked: the numbers of the button are the ones the cleaning is held to.
  const [asked] = useState(() => ({ rows, sum: chosenOf(rows) }))
  const [error, setError] = useState<string | null>(null)
  const running = useClean((s) => s.running)
  const { sum } = asked
  const byWindows = asked.rows.filter((r) => r.category.how !== 'kwarantanna')
  const close = () => {
    if (!running) onClose()
  }
  const run = async () => {
    const failed = await runClean(asked.rows.map((r) => ({ id: r.category.id, files: r.files, bytes: r.bytes ?? 0 })))
    if (failed) setError(failed)
    else onClose()
  }
  return (
    <Dialog
      title={`Wyczyścić ${counted(sum.count, 'kategorię', 'kategorie', 'kategorii')}?`}
      wide
      onClose={close}
      data-testid="clean-confirm"
      actions={
        error ? (
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zamknij
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={close} disabled={running} data-autofocus="">
              Anuluj
            </button>
            <button type="button" className="btn btn-accent" onClick={() => void run()} disabled={running} data-testid="clean-confirm-go">
              Wyczyść: {amountWords(sum)}
            </button>
          </>
        )
      }
    >
      <PathList
        label="Co zostanie wyczyszczone"
        testId="clean-confirm-rows"
        rows={asked.rows.map((r) => ({ path: r.category.name, amount: r.bytes === null ? 'nie wiadomo' : formatSize(r.bytes), note: runningWords(r) ?? r.category.effect, bad: runningWords(r) !== null }))}
      />
      {sum.back.files > 0 && (
        <p className="leading-snug" data-testid="clean-confirm-back">
          Do kwarantanny trafi {counted(sum.back.files, 'plik', 'pliki', 'plików')}, {formatSize(sum.back.bytes)}. Wszystko da się stamtąd przywrócić, a miejsce wróci dopiero po jej opróżnieniu.
        </p>
      )}
      {byWindows.length > 0 && (
        <p className="leading-snug text-warn" data-testid="clean-confirm-gone">
          Bez cofnięcia: {byWindows.map((r) => r.category.name).join(', ')}. Usuwa to Windows i przedtem zapyta o zgodę.
        </p>
      )}
      {running && <BinProgress or={sum.back.files > 0 ? 'przeniesienie' : 'zgoda'} />}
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
  const names = useClean((s) => s.data)
  if (!done) return null
  const close = () => useClean.setState({ finished: null })
  const ids = done.flatMap((d) => d.ids)
  const moved = done.reduce((a, d) => ({ files: a.files + d.moved.files, bytes: a.bytes + d.moved.bytes }), { files: 0, bytes: 0 })
  const refused = done.flatMap((d) => d.refused)
  const nameOf = (id: string): string => names?.rows.find((r) => r.category.id === id)?.category.name ?? id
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
      <PathList label="Co się stało" testId="clean-done-rows" rows={done.map((d) => ({ path: nameOf(d.id), note: doneWords(d), bad: d.skipped !== null }))} />
      {moved.files > 0 && <p className="leading-snug">Miejsce wróci dopiero po opróżnieniu kwarantanny.</p>}
      {refused.length > 0 && (
        <>
          <p className="leading-snug">Zostało na swoim miejscu:</p>
          <PathList label="Co zostało" testId="clean-done-refused" rows={refused.map((r) => ({ path: r.path, note: r.error, bad: true }))} />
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
  const name = app.title ? `„${app.title}”` : app.name
  return (
    <Dialog
      title={`Zakończyć ${app.name}?`}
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
        {app.title ? `Program ${name} nie zamknął się po prośbie. Może czekać na odpowiedź w swoim oknie, na przykład o zapisanie pliku.` : `Program ${name} działa bez okna, więc nie da się go zwyczajnie poprosić o zamknięcie.`}
      </p>
      <p className="leading-snug text-warn">Wymuszone zamknięcie traci wszystko, co nie jest w nim zapisane. Tego nie da się cofnąć.</p>
    </Dialog>
  )
}
