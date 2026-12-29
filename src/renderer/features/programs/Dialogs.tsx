/** The windows of „Programy”: the question before an uninstall, what it left behind, and „Zostaw” with its reason. */
import { useState } from 'react'
import { builtInNote } from '@shared/builtin'
import { counted, formatSize, shownName } from '@shared/format'
import { KEEP_REASONS, type KeepReason, type Leftover, type ProgramRow } from '@shared/programs'
import type { PutResult } from '@shared/quarantine'
import type { Protected } from '@shared/slow'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { ProgressBar } from '../../components/ui'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { BinProgress } from '../quarantine/BinProgress'
import { toast } from '../../store/toasts'
import { toastMoved, apartFromStopped, removedWords } from '../quarantine/store'
import { FOR_GOOD_NOTE, refusal } from '../quarantine/words'
import { keepProgram, uninstall, usePrograms } from './store'
import { ESSENTIAL_WORDS, SOURCE_LABEL } from './words'

export const BUILT_IN_WORDS = 'Jest wbudowany w Windowsa. Po odinstalowaniu można go w każdej chwili pobrać ponownie ze Sklepu Microsoft.'

/** Its file could not be read: the helper leaves it alone, and only its own uninstaller may take it away. */
export const UNREAD_WORDS = 'Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera. Jeśli tak, po odinstalowaniu wirusy mogą działać niezauważone.'

export function UninstallDialog({ program, guard, onClose }: { program: ProgramRow; guard?: Protected | null; onClose: () => void }) {
  // Only Steam is asked to do it itself; the others have an ordinary uninstaller.
  const library = program.source === 'steam'
  const warnings = program.protected ? [program.protected.warning] : [guard?.id === 'nie-wiadomo' ? UNREAD_WORDS : guard?.warning, program.essential && ESSENTIAL_WORDS[program.essential]].filter(Boolean)
  return (
    <Dialog
      title={`Odinstalować „${program.name}”?`}
      onClose={onClose}
      data-testid="uninstall-dialog"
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
              void uninstall(program)
            }}
            data-testid="uninstall-confirm"
          >
            Odinstaluj
          </button>
        </>
      }
    >
      <p className="leading-snug font-medium">Bez cofnięcia. Odinstalowanego programu nie da się przywrócić z kwarantanny.</p>
      <p className="leading-snug">
        {library
          ? `Otworzy się ${SOURCE_LABEL[program.source]} i tam dokończysz odinstalowanie. Gdy gra zniknie z listy, RegulatedSpace pokaże foldery, które po niej zostały.`
          : 'Uruchomi się własny deinstalator programu. Może zadać swoje pytania. Potem RegulatedSpace pokaże foldery, które po nim zostały.'}
      </p>
      {program.builtIn && <p className="leading-snug">{BUILT_IN_WORDS}</p>}
      {warnings.length > 0 && (
        <p className="leading-snug text-warn" data-testid="uninstall-warning">
          {warnings.join(' ')}
        </p>
      )}
      <p className="num text-muted">Rozmiar na dysku: {formatSize(program.bytes)}</p>
    </Dialog>
  )
}

/** The same question for a program pointed at on another page. */
export function UninstallAsked() {
  const asking = usePrograms((s) => s.asking)
  return asking ? <UninstallDialog {...asking} onClose={() => usePrograms.setState({ asking: null })} /> : null
}

/** The line of the uninstaller that works now. */
export function Uninstalling() {
  const running = usePrograms((s) => s.uninstalling)
  return running ? (
    <div className="shrink-0 border-b border-line bg-tint px-5 py-1.5" role="status" data-testid="uninstalling">
      <p className="mb-1">Trwa odinstalowanie „{running.name}”: dokończ w oknie deinstalatora. RegulatedSpace poczeka, aż się skończy.</p>
      <ProgressBar value={null} label={`Odinstalowanie ${running.name}`} />
    </div>
  ) : null
}

export function KeepDialog({ program, onClose }: { program: ProgramRow; onClose: () => void }) {
  const [reason, setReason] = useState<KeepReason>(program.keepReason ?? KEEP_REASONS[0])
  return (
    <Dialog
      title={`Zostawić „${program.name}”?`}
      onClose={onClose}
      data-testid="keep-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Anuluj
          </button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              onClose()
              void keepProgram(program, reason)
            }}
            data-testid="keep-confirm"
          >
            Zostaw
          </button>
        </>
      }
    >
      <p className="leading-snug">Zostawiony program nie trafia do nieużywanych. Możesz to w każdej chwili cofnąć.</p>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-muted">Dlaczego go zostawiasz</legend>
        {KEEP_REASONS.map((r, i) => (
          <label key={r} className="flex items-center gap-2">
            <input type="radio" name="keep-reason" className="accent-accent" checked={reason === r} onChange={() => setReason(r)} data-autofocus={i === 0 ? '' : undefined} />
            {r}
          </label>
        ))}
      </fieldset>
    </Dialog>
  )
}

const under = (path: string, folder: string): boolean => path.toLowerCase() === folder.toLowerCase() || path.toLowerCase().startsWith(`${folder.toLowerCase()}\\`)

export function FinishedDialog() {
  const finished = usePrograms((s) => s.finished)
  return finished ? <Finished key={`${finished.program.id} ${finished.result.gone}`} {...finished} /> : null
}

function Finished({ program, result }: NonNullable<ReturnType<typeof usePrograms.getState>['finished']>) {
  const kept = useApp((s) => s.settings?.keep ?? [])
  // Nothing is ticked: what stays behind is only a proposal to look at.
  const [ticked, setTicked] = useState<string[]>([])
  const [left, setLeft] = useState<Leftover[]>(result.leftovers)
  const [refused, setRefused] = useState<PutResult[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chosen = left.filter((l) => ticked.includes(l.path))
  const sum = chosen.reduce((a, l) => a + l.bytes, 0)
  const close = () => {
    if (!busy) usePrograms.setState({ finished: null })
  }

  const remove = async (forGood: boolean) => {
    setBusy(true)
    setError(null)
    try {
      const items = chosen.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, ...(stamp && { stamp }) }))
      const reason = `Pozostałość po programie „${program.name}”`.slice(0, 200)
      const done = (stayed: PutResult[]) => {
        const failed = apartFromStopped(stayed)
        if (!failed.length) return usePrograms.setState({ finished: null })
        const still = new Set(stayed.filter((x) => !x.id).map((x) => x.path))
        setRefused(failed)
        setLeft(left.filter((l) => still.has(l.path) || !chosen.includes(l)))
        setTicked([])
      }
      if (forGood) {
        const r = await window.rs.bin.eraseMeasured(items, reason)
        if (!r.ok) {
          setError(r.error)
          // What is not gone lies in the quarantine, apart from what never moved.
          if (r.code === 'czesciowo') {
            setLeft(left.filter((l) => !chosen.includes(l) || r.stayed?.includes(l.path)))
            setTicked([])
          }
        } else {
          if (r.value.removed.places) toast(removedWords(r.value.removed))
          done(r.value.refused)
        }
      } else {
        const r = await window.rs.bin.putMeasured(items, reason)
        if (!r.ok) setError(r.error)
        else {
          toastMoved(r.value, (path) => chosen.find((l) => l.path === path)?.bytes ?? 0)
          done(r.value.filter((x) => !x.id || x.error))
        }
      }
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  const title = result.gone ? `Odinstalowano „${program.name}”` : result.launcher ? 'Dokończ w bibliotece gier' : `„${program.name}” nadal jest zainstalowany`
  return (
    <Dialog
      title={title}
      wide
      onClose={close}
      data-testid="finished-dialog"
      actions={
        <>
          <button type="button" className="btn mr-auto" onClick={close} disabled={busy} data-autofocus="">
            Zamknij
          </button>
          {left.length > 0 && (
            <>
              <button type="button" className="btn" onClick={() => void remove(true)} disabled={busy || !chosen.length} data-testid="leftovers-erase">
                {chosen.length ? `Usuń trwale: ${formatSize(sum)}` : 'Usuń trwale'}
              </button>
              <button type="button" className="btn btn-accent" onClick={() => void remove(false)} disabled={busy || !chosen.length} data-testid="leftovers-move">
                {chosen.length ? `Przenieś do kwarantanny: ${formatSize(sum)}` : 'Przenieś do kwarantanny'}
              </button>
            </>
          )}
        </>
      }
    >
      <p className="leading-snug" data-testid="finished-words">
        {result.gone
          ? 'Programu nie ma już na liście zainstalowanych.'
          : result.launcher
            ? `Resztę zrobisz w oknie programu ${SOURCE_LABEL[program.source]}. Gdy tu wrócisz, a gra zniknie z listy, pokażą się foldery, które po niej zostały.`
            : 'Deinstalator został zamknięty, a program wciąż jest na liście Windowsa. Niczego więcej nie ruszono.'}
      </p>
      {result.gone && !result.leftovers.length && !result.gaps.length && <p className="text-muted">Nie widać folderów, które by po nim zostały.</p>}
      {left.length > 0 && (
        <>
          <p className="leading-snug">
            Zostały te foldery. Zaznacz te, które chcesz usunąć. Sprawdź najpierw, czy nie ma w nich czegoś Twojego. Miejsce wróci dopiero po opróżnieniu kwarantanny.
          </p>
          <p className="leading-snug text-muted">{FOR_GOOD_NOTE}</p>
          <ul className="max-h-[220px] shrink-0 overflow-y-auto rounded-lg border border-line" aria-label="Pozostałe foldery">
            {left.map((l) => {
              const blocked = kept.some((k) => under(l.path, k))
              return (
                <li key={l.path} className="border-b border-line last:border-b-0" data-testid="leftover">
                  <label className="flex items-start gap-2.5 px-3 py-1.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-accent"
                      disabled={blocked || busy}
                      checked={ticked.includes(l.path)}
                      onChange={(e) => setTicked(e.target.checked ? [...ticked, l.path] : ticked.filter((p) => p !== l.path))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug break-all">{shownName(l.path)}</span>
                      <span className="block text-[12px] leading-snug text-muted">{blocked ? 'Oznaczone „nie ruszać”.' : l.why}</span>
                    </span>
                    <span className="num shrink-0 text-right text-[12px] text-muted">
                      <span className="block">{formatSize(l.bytes)}</span>
                      <span className="block">{counted(l.files, 'plik', 'pliki', 'plików')}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {refused.length > 0 && <PathList label="Czego nie udało się usunąć" testId="leftovers-refused" rows={refused.map((r) => ({ path: r.path, note: refusal(r), bad: true }))} />}
      {result.gaps.length > 0 && (
        <ul className="text-[12px] leading-snug text-warn" data-testid="finished-gaps">
          {result.gaps.map((g) => (
            <li key={g} className="break-all">
              {g}
            </li>
          ))}
        </ul>
      )}
      {busy && <BinProgress or="przeniesienie" />}
      {program.builtIn && result.gone && builtInNote(program.id) && <p className="text-muted">Wrócisz do niego przez Sklep Microsoft.</p>}
      {error && (
        <p className="text-danger" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
