/** The windows of „Programy”: the question before an uninstall or a queue of them, what they left behind, and „Zostaw” with its reason. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { nowhereOf } from '@shared/bin'
import { builtInNote } from '@shared/builtin'
import { counted, formatSize, shownName, UNKNOWN } from '@shared/format'
import { isGame, KEEP_REASONS, queueOrder, type KeepReason, type Leftover, type ProgramRow, type QueueRow, type UninstallStep, type Unmeasured } from '@shared/programs'
import type { PutResult } from '@shared/quarantine'
import type { Protected } from '@shared/slow'
import { programsTotal } from '@shared/todo'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { cx, ProgressBar } from '../../components/ui'
import { errorText } from '../../lib/errors'
import { keepFocus } from '../../lib/focus'
import { useApp } from '../../store/app'
import { BinProgress } from '../quarantine/BinProgress'
import { NotMoved } from '../quarantine/NotMoved'
import { apartFromLeft, askAgain } from '../quarantine/purge'
import { toastMoved, apartFromStopped, removedWords } from '../quarantine/store'
import { apartFromLost, FOR_GOOD_NOTE } from '../quarantine/words'
import { checkFolders, closeResult, forgetLeftovers, keepProgram, skipInQueue, stopChecking, stopQueue, stopWaiting, uninstall, uninstallMany, usePrograms } from './store'
import { BROWSER_WORDS, ESSENTIAL_WORDS, libraryWindow, nothingFound, queueWords, SOURCE_LABEL, SURE_FOLDERS, totalWords } from './words'

export const BUILT_IN_WORDS = 'Jest wbudowany w Windowsa. Po odinstalowaniu można go w każdej chwili pobrać ponownie ze Sklepu Microsoft.'

/** Its file could not be read: the helper leaves it alone, and only its own uninstaller may take it away. */
export const UNREAD_WORDS = 'Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera. Jeśli tak, po odinstalowaniu wirusy mogą działać niezauważone.'

/** What else may stop working without it, said before its uninstaller starts. */
const warningsOf = (program: ProgramRow, guard?: Protected | null): string =>
  (program.protected ? [program.protected.warning] : [guard?.id === 'nie-wiadomo' ? UNREAD_WORDS : guard?.warning, program.essential && ESSENTIAL_WORDS[program.essential]]).filter(Boolean).join(' ')

export function UninstallDialog({ program, guard, onClose }: { program: ProgramRow; guard?: Protected | null; onClose: () => void }) {
  // Only Steam is asked to do it itself; the others have an ordinary uninstaller.
  const library = program.source === 'steam'
  const warnings = warningsOf(program, guard)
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
          ? `Otworzy się ${SOURCE_LABEL[program.source]} i tam dokończysz odinstalowanie. Gdy gra zniknie z listy, RegulatedSpace pokaże ${SURE_FOLDERS} po niej.`
          : `Uruchomi się własny deinstalator programu. Może zadać swoje pytania. Potem RegulatedSpace pokaże ${SURE_FOLDERS} po nim.`}
      </p>
      {program.builtIn && <p className="leading-snug">{BUILT_IN_WORDS}</p>}
      {warnings && (
        <p className="leading-snug text-warn" data-testid="uninstall-warning">
          {warnings}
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

const programs = (n: number): string => counted(n, 'program', 'programy', 'programów')

/** The question before a queue: everything that is about to go, with what each of them is worth and may cost. */
export function QueueDialog({ rows: chosen, onClose }: { rows: readonly ProgramRow[]; onClose: () => void }) {
  const rows = queueOrder(chosen)
  return (
    <Dialog
      title={`Odinstalować po kolei: ${programs(rows.length)}?`}
      wide
      onClose={onClose}
      data-testid="queue-dialog"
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
              void uninstallMany(rows)
            }}
            data-testid="queue-confirm"
          >
            Odinstaluj po kolei
          </button>
        </>
      }
    >
      <p className="leading-snug font-medium">Bez cofnięcia. Odinstalowanego programu nie da się przywrócić z kwarantanny.</p>
      <p className="leading-snug">
        Deinstalatory uruchomią się jeden po drugim. Każdy może zadać swoje pytania albo od razu usunąć program. Błąd albo rezygnacja przy jednym nie zatrzymuje reszty. Na końcu zobaczysz, co się stało z każdym, i {SURE_FOLDERS} po
        nich.
      </p>
      {rows.some(isGame) && (
        <p className="leading-snug">Gry z bibliotek są na końcu, po jednej, bo ich odinstalowanie dokończysz w oknie biblioteki. Kolejka poczeka, aż gra zniknie z listy. Jeśli nie chcesz czekać, klikniesz „Dalej”.</p>
      )}
      <ol className="max-h-[260px] low:max-h-none shrink-0 overflow-y-auto rounded-lg border border-line" aria-label="Programy do odinstalowania" data-testid="queue-list">
        {rows.map((r, i) => {
          const warning = warningsOf(r)
          return (
            <li key={r.id} className="flex items-start gap-2.5 border-b border-line px-3 py-1.5 last:border-b-0" data-testid="queue-item">
              <span className="num w-[20px] shrink-0 text-right text-muted">{i + 1}.</span>
              <span className="min-w-0 flex-1">
                <span className="block leading-snug [overflow-wrap:anywhere]">{shownName(r.name)}</span>
                {isGame(r) && (
                  <span className="block text-[12px] leading-snug text-muted">
                    {r.source === 'steam' ? 'Otworzy' : 'Może otworzyć'} okno {libraryWindow(r.source)}.
                  </span>
                )}
                {warning && <span className="block text-[12px] leading-snug text-warn">{warning}</span>}
              </span>
              <span className="num shrink-0 text-[12px] text-muted">{formatSize(r.bytes)}</span>
            </li>
          )
        })}
      </ol>
      <p className="num text-muted" data-testid="queue-sum">
        Razem na dysku: {totalWords(programsTotal(rows))}.
      </p>
      {rows.some((r) => r.builtIn) && <p className="leading-snug text-muted">Aplikacje wbudowane w Windowsa można potem pobrać ponownie ze Sklepu Microsoft.</p>}
    </Dialog>
  )
}

/** How far the uninstaller of this program is; null = not known, so its window may well be open. */
const stepOf = (id: string, step: UninstallStep | null): UninstallStep['at'] | null => (step?.id === id ? step.at : null)

const PREPARING = 'Przygotowuję deinstalator. Windows może zapytać o zgodę.'
const LOOKING = 'Program jest odinstalowany. Sprawdzam foldery, które po nim zostały.'

/** It has to be there also when nothing seems to go on: a page of farewell in a browser would hold the rest for an hour. */
function StopWaiting({ at, queued }: { at: UninstallStep['at'] | null; queued?: boolean }) {
  if (at === 'przygotowanie') return null
  return (
    <button
      type="button"
      className="btn"
      title={at === 'foldery' ? 'Foldery zostaną pokazane bez rozmiarów.' : `Kończy tylko czekanie. Okno deinstalatora zostaje otwarte${queued ? ', a reszta kolejki się nie zacznie' : ''}.`}
      onClick={(e) => {
        keepFocus(e.currentTarget)
        stopWaiting()
      }}
      data-testid="stop-waiting"
    >
      Nie czekaj dalej
    </button>
  )
}

function QueueStrip() {
  const queue = usePrograms((s) => s.queue)
  const step = usePrograms((s) => s.step)
  const at = queue.findIndex((r) => r.state === 'trwa')
  const now = queue[at]!
  const waiting = queue.filter((r) => r.state === 'czeka').length
  const skipped = queue.filter((r) => r.state === 'pominiety').length
  const going = stepOf(now.id, step)
  const ownWindow = `Dokończ w oknie deinstalatora${isGame({ source: now.source ?? 'windows' }) ? ', a jeśli otworzyło się okno biblioteki, zamknij je na końcu' : ''}.`
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-tint px-5 py-1.5" data-testid="queue-strip">
      <div className="min-w-[200px] flex-1">
        <p className="mb-1" role="status" data-testid="uninstalling">
          Odinstalowanie po kolei, {at + 1} z {queue.length}: <b className="font-medium [overflow-wrap:anywhere]">{shownName(now.name)}</b>.{' '}
          {now.inLibrary ? `Dokończ w oknie ${libraryWindow(now.source)}. Kolejka czeka, aż gra zniknie z listy.` : going === 'przygotowanie' ? PREPARING : going === 'foldery' ? LOOKING : ownWindow}
          {skipped > 0 && ` Potem kolejka się zatrzyma. Pominięte: ${programs(skipped)}.`}
        </p>
        <ProgressBar value={(at / queue.length) * 100} label={`Odinstalowanie po kolei: ${at + 1} z ${queue.length}`} />
      </div>
      {(now.inLibrary || waiting > 0 || going !== 'przygotowanie') && (
        <div className="flex gap-2">
          {!now.inLibrary && <StopWaiting at={going} queued={waiting > 0} />}
          {now.inLibrary && (
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                keepFocus(e.currentTarget)
                skipInQueue()
              }}
              data-testid="queue-next"
            >
              Dalej
            </button>
          )}
          {waiting > 0 && (
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                keepFocus(e.currentTarget)
                stopQueue()
              }}
              data-testid="queue-stop"
            >
              {now.inLibrary ? 'Zatrzymaj kolejkę' : 'Zatrzymaj po tym programie'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** The line of the uninstaller that works now. */
export function Uninstalling() {
  const running = usePrograms((s) => s.uninstalling)
  const step = usePrograms((s) => s.step)
  const queued = usePrograms((s) => s.queue.length > 0)
  if (queued) return <QueueStrip />
  if (!running) return null
  const at = stepOf(running.id, step)
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-tint px-5 py-1.5">
      <div className="min-w-[200px] flex-1" role="status" data-testid="uninstalling">
        <p className="mb-1">
          {at === 'przygotowanie' || at === 'foldery'
            ? `„${running.name}”: ${at === 'foldery' ? LOOKING : PREPARING}`
            : `Trwa odinstalowanie „${running.name}”: dokończ w oknie deinstalatora. RegulatedSpace poczeka, aż się skończy.`}
        </p>
        <ProgressBar value={null} label={`Odinstalowanie ${running.name}`} />
      </div>
      <StopWaiting at={at} />
    </div>
  )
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

/** A folder that stayed, with the program it is of. */
type LeftOf = Leftover & { program: string }
type UnmeasuredOf = Unmeasured & { program: string }
/** A program whose folders can be asked for again. */
interface Recheck {
  id: string
  name: string
  /** They are known, only their sizes are not. */
  found: boolean
}

/** Measured again it is another folder: what was ticked before was of another size. */
const leftKey = (l: Leftover): string => `${l.path} ${l.bytes} ${l.files} ${l.stamp ?? ''}`

export function FinishedDialog() {
  const finished = usePrograms((s) => s.finished)
  const queue = usePrograms((s) => s.queueResult)
  if (queue) return <QueueFinished rows={queue} />
  return finished ? <Finished key={`${finished.program.id} ${finished.result.gone}`} {...finished} /> : null
}

function QueueFinished({ rows }: { rows: readonly QueueRow[] }) {
  const all = [...new Map(rows.flatMap((r) => (r.result?.leftovers ?? []).map((l) => [l.path.toLowerCase(), { ...l, program: r.name }] as const))).values()]
  // Named by two of them it is there once, as measured last, and one inside another goes with the outer.
  const leftovers = all.filter((l) => !all.some((o) => o !== l && under(l.path, o.path)))
  const gone = rows.filter((r) => r.state === 'odinstalowany').length
  return (
    <Result
      title={`Odinstalowano ${gone} z ${counted(rows.length, 'programu', 'programów', 'programów')}`}
      leftovers={leftovers}
      unmeasured={rows.flatMap((r) => (r.result?.unmeasured ?? []).map((l) => ({ ...l, program: r.name })))}
      recheck={rows.flatMap((r) => (r.result?.recheck ? [{ id: r.id, name: r.name, found: !!r.result.unmeasured }] : []))}
      gaps={[...new Set(rows.flatMap((r) => r.result?.gaps ?? []))]}
      several
      onClose={closeResult}
    >
      <ul className="max-h-[220px] low:max-h-none shrink-0 overflow-y-auto rounded-lg border border-line" aria-label="Co się stało z każdym programem" data-testid="queue-result">
        {rows.map((r) => {
          const words = queueWords(r)
          return (
            <li key={r.id} className="flex items-start gap-3 border-b border-line px-3 py-1.5 last:border-b-0" data-testid="queue-row">
              <span className="min-w-0 flex-1">
                <span className="block leading-snug [overflow-wrap:anywhere]">{shownName(r.name)}</span>
                {words.note && <span className="block text-[12px] leading-snug text-muted">{words.note}</span>}
              </span>
              <span className={cx('shrink-0 text-[12px] leading-snug', words.bad ? 'text-danger' : r.state === 'odinstalowany' ? 'text-accent' : 'text-muted')}>{words.state}</span>
            </li>
          )
        })}
      </ul>
      {gone > 0 && !leftovers.length && !rows.some((r) => r.result?.gaps.length || r.result?.recheck) && <p className="text-muted">{nothingFound(true)}</p>}
    </Result>
  )
}

function Finished({ program, result }: NonNullable<ReturnType<typeof usePrograms.getState>['finished']>) {
  const open = result.waited === false
  return (
    <Result
      title={result.gone ? `Odinstalowano „${program.name}”` : open ? `Nie wiadomo, czy deinstalator programu „${program.name}” skończył` : result.launcher ? 'Dokończ w bibliotece gier' : `„${program.name}” nadal jest zainstalowany`}
      leftovers={result.leftovers.map((l) => ({ ...l, program: program.name }))}
      unmeasured={(result.unmeasured ?? []).map((l) => ({ ...l, program: program.name }))}
      recheck={result.recheck ? [{ id: program.id, name: program.name, found: !!result.unmeasured }] : []}
      gaps={result.gaps}
      note={program.builtIn && result.gone && builtInNote(program.id) ? 'Wrócisz do niego przez Sklep Microsoft.' : undefined}
      onClose={closeResult}
    >
      <p className="leading-snug" data-testid="finished-words">
        {result.gone
          ? 'Programu nie ma już na liście zainstalowanych.'
          : open
            ? 'RegulatedSpace przestał na niego czekać. Program jest wciąż na liście Windowsa. Jeśli okno deinstalatora jest otwarte, dokończ w nim. Gdy tu wrócisz, a program zniknie z listy, będzie tu można sprawdzić foldery, które po nim zostały.'
            : result.launcher
            ? `${program.source === 'steam' ? 'Resztę zrobisz' : 'Gra jest wciąż na liście. Jeśli otworzyło się okno jej biblioteki, dokończ'} w oknie ${libraryWindow(program.source)}. Gdy tu wrócisz, a gra zniknie z listy, pokażą się ${SURE_FOLDERS} po niej.`
            : 'Deinstalator został zamknięty, a program wciąż jest na liście Windowsa. Niczego więcej nie ruszono.'}
      </p>
      {result.gone && !result.leftovers.length && !result.gaps.length && !result.recheck && <p className="text-muted">{nothingFound(false)}</p>}
    </Result>
  )
}

/**
 * What became of one program or of a queue of them, and the folders that stayed, to be moved, removed or left. Folders of a program
 * that goes a moment later come while the window is open, also in the middle of moving others: what is ticked and under way stays.
 */
function Result({ title, leftovers, unmeasured, recheck, gaps, several, note, onClose, children }: { title: string; leftovers: LeftOf[]; unmeasured: UnmeasuredOf[]; recheck: Recheck[]; gaps: readonly string[]; several?: boolean; note?: string; onClose: () => void; children: ReactNode }) {
  const kept = useApp((s) => s.settings?.keep ?? [])
  const checking = usePrograms((s) => s.checking)
  /** The sizes on view are being read again; those of another program are not in the way. */
  const measuring = checking !== null && recheck.some((p) => p.id === checking.id)
  // Nothing is ticked: what stays behind is only a proposal to look at. Both by `leftKey`.
  const [ticked, setTicked] = useState<string[]>([])
  const [dealtWith, setDealtWith] = useState<string[]>([])
  const left = leftovers.filter((l) => !dealtWith.includes(leftKey(l)))
  const now = useRef(leftovers)
  useEffect(() => {
    now.current = leftovers
  }, [leftovers])
  const [refused, setRefused] = useState<PutResult[]>([])
  const [busy, setBusy] = useState(false)
  const [erasing, setErasing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const chosen = left.filter((l) => ticked.includes(leftKey(l)))
  const sum = chosen.reduce((a, l) => a + l.bytes, 0)
  const blockedNow = busy || !chosen.length || chosen.some((l) => l.program === checking?.name)
  const close = () => {
    if (!busy) onClose()
  }

  const drop = (gone: readonly LeftOf[]) => {
    const keys = gone.map(leftKey)
    forgetLeftovers(gone.map((l) => l.path))
    setDealtWith((all) => [...all, ...keys])
    setTicked((all) => all.filter((k) => !keys.includes(k)))
  }
  const forget = (stayed: readonly string[]) => {
    drop(chosen.filter((l) => !stayed.includes(l.path)))
    setTicked([])
  }
  const profiles = chosen.filter((l) => l.personal)
  const remove = async (forGood: boolean) => {
    setBusy(true)
    setErasing(forGood)
    setError(null)
    try {
      const items = chosen.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, ...(stamp && { stamp }) }))
      const of = new Set(chosen.map((l) => l.program))
      const reason = (of.size > 1 ? `Pozostałość po programach: ${[...of].join(', ')}` : `Pozostałość po programie „${chosen[0]!.program}”`).slice(0, 200)
      const done = (stayed: PutResult[]) => {
        const failed = apartFromStopped(stayed)
        // What nobody knows the place of is no longer offered with the size it had.
        forget(apartFromLost(stayed)[0].filter((x) => !x.id).map((x) => x.path))
        // Folders that came meanwhile nobody has seen yet.
        if (!failed.length && now.current.every((l) => leftovers.some((was) => leftKey(was) === leftKey(l)))) return onClose()
        setRefused(failed)
      }
      if (forGood) {
        const r = await window.rs.bin.eraseMeasured(items, reason)
        if (!r.ok) {
          if (r.waiting) askAgain(r.waiting, r.error)
          else setError(r.error)
          const lost = new Set(r.nowhere)
          setRefused(nowhereOf(r.nowhere, r.unsure))
          // What is not gone lies in the quarantine, apart from what never moved.
          if (r.code === 'czesciowo' || r.waiting) forget(r.stayed ?? [])
          // The others lie where they lay, still chosen.
          else if (lost.size) drop(chosen.filter((l) => lost.has(l.path)))
        } else done(apartFromLeft(r.value.refused, r.value.removed.places ? removedWords(r.value.removed) : null))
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

  return (
    <Dialog
      title={title}
      wide
      unasked
      onClose={close}
      data-testid="finished-dialog"
      actions={
        <>
          <button type="button" className="btn mr-auto" onClick={close} disabled={busy}>
            Zamknij
          </button>
          {left.length > 0 && (
            <>
              <button type="button" className="btn" onClick={() => (profiles.length ? setAsking(true) : void remove(true))} disabled={blockedNow} data-testid="leftovers-erase">
                {chosen.length ? `Usuń trwale: ${formatSize(sum)}` : 'Usuń trwale'}
              </button>
              <button type="button" className="btn btn-accent" onClick={() => void remove(false)} disabled={blockedNow} data-testid="leftovers-move">
                {chosen.length ? `Przenieś do kwarantanny: ${formatSize(sum)}` : 'Przenieś do kwarantanny'}
              </button>
            </>
          )}
        </>
      }
    >
      {children}
      {left.length > 0 && (
        <>
          <p className="leading-snug">
            Zostały te foldery. Zaznacz te, które chcesz usunąć. Sprawdź najpierw, czy nie ma w nich czegoś Twojego. Miejsce wróci dopiero po opróżnieniu kwarantanny.
          </p>
          <p className="leading-snug text-muted">{FOR_GOOD_NOTE}</p>
          <ul className="max-h-[220px] low:max-h-none shrink-0 overflow-y-auto rounded-lg border border-line" aria-label="Pozostałe foldery">
            {left.map((l) => {
              const blocked = kept.some((k) => under(l.path, k))
              return (
                <li key={l.path} className="border-b border-line last:border-b-0" data-testid="leftover">
                  <label className="flex items-start gap-2.5 px-3 py-1.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-accent"
                      disabled={blocked || busy}
                      checked={ticked.includes(leftKey(l))}
                      onChange={(e) => setTicked(e.target.checked ? [...ticked, leftKey(l)] : ticked.filter((k) => k !== leftKey(l)))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug break-all">{shownName(l.path)}</span>
                      <span className="block text-[12px] leading-snug text-muted">
                        {several && `„${shownName(l.program)}”: `}
                        {blocked ? 'Oznaczone „nie ruszać”.' : l.why}
                      </span>
                      {l.personal && <BrowserNote />}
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
      {unmeasured.length > 0 && (
        <>
          <p className="leading-snug">{left.length > 0 ? 'Tych folderów nie zmierzono, więc nie można ich stąd usunąć:' : 'Zostały foldery, których nie zmierzono, więc nie można ich stąd usunąć:'}</p>
          <ul className="max-h-[160px] low:max-h-none shrink-0 overflow-y-auto rounded-lg border border-line" aria-label="Foldery bez pomiaru">
            {unmeasured.map((l) => (
              <li key={l.path} className="flex items-start gap-2.5 border-b border-line px-3 py-1.5 last:border-b-0" data-testid="leftover-unmeasured">
                <span className="min-w-0 flex-1">
                  <span className="selectable block leading-snug break-all">{shownName(l.path)}</span>
                  <span className="block text-[12px] leading-snug text-muted">
                    {several && `„${shownName(l.program)}”: `}
                    {l.why} {l.error}
                  </span>
                  {l.personal && <BrowserNote />}
                </span>
                <span className="shrink-0 text-[12px] text-muted">{UNKNOWN}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <NotMoved rows={refused} testId="leftovers-refused" />
      {gaps.length > 0 && (
        <ul className="text-[12px] leading-snug text-warn" data-testid="finished-gaps">
          {gaps.map((g) => (
            <li key={g} className="[overflow-wrap:anywhere]">
              {g}
            </li>
          ))}
        </ul>
      )}
      {recheck.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn" disabled={busy || checking !== null} aria-busy={checking?.id === p.id} onClick={() => void checkFolders(p.id, p.name)} data-testid="leftovers-recheck">
            {p.found ? 'Zmierz jeszcze raz' : 'Sprawdź foldery'}
            {several && `: „${shownName(p.name)}”`}
          </button>
        </div>
      ))}
      {checking && recheck.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[12px] text-muted" role="status">
            {measuring ? 'Sprawdzam foldery. Przy bardzo wielu plikach potrwa to kilka minut.' : `Trwa sprawdzanie folderów po „${shownName(checking.name)}”. Następne ruszy, gdy to się skończy.`}
          </span>
          <button
            type="button"
            className="btn"
            onClick={(e) => {
              keepFocus(e.currentTarget)
              stopChecking()
            }}
            data-testid="recheck-stop"
          >
            Przerwij
          </button>
        </div>
      )}
      {busy && <BinProgress or="przeniesienie" steps={erasing} />}
      {note && <p className="text-muted">{note}</p>}
      {error && (
        <p className="text-danger" role="alert">
          {error}
        </p>
      )}
      {asking && (
        <BrowserQuestion
          folders={profiles}
          sum={sum}
          others={chosen.length - profiles.length}
          onClose={() => setAsking(false)}
          onYes={() => {
            setAsking(false)
            void remove(true)
          }}
        />
      )}
    </Dialog>
  )
}

const BrowserNote = () => (
  <span className="block text-[12px] leading-snug text-warn" data-testid="leftover-browser">
    {BROWSER_WORDS}
  </span>
)

/** Passwords and history go with these folders, so before „Usuń trwale” a tick beside them is not enough (D59). */
function BrowserQuestion({ folders, sum, others, onClose, onYes }: { folders: readonly Leftover[]; sum: number; others: number; onClose: () => void; onYes: () => void }) {
  return (
    <Dialog
      title="Usunąć trwale dane przeglądarki?"
      onClose={onClose}
      data-testid="browser-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus="">
            Anuluj
          </button>
          <button type="button" className="btn btn-accent" onClick={onYes} data-testid="browser-confirm">
            Usuń trwale: {formatSize(sum)}
          </button>
        </>
      }
    >
      <p className="leading-snug font-medium">W tych folderach mogą być zapisane hasła, historia i zakładki:</p>
      <PathList label="Foldery przeglądarki" testId="browser-folders" rows={folders.map((l) => ({ path: l.path, amount: formatSize(l.bytes) }))} />
      {others > 0 && <p className="leading-snug">Razem z nimi: {counted(others, 'inny zaznaczony folder', 'inne zaznaczone foldery', 'innych zaznaczonych folderów')}.</p>}
      <p className="leading-snug">Tego nie da się cofnąć. Haseł, których nie masz zapisanych gdzie indziej, nie odzyskasz. Windows zapyta o zgodę.</p>
    </Dialog>
  )
}
