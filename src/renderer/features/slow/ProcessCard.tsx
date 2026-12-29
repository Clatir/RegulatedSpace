/** One process: what it is, what starts it, and what can be done with it; the same in „Na żywo” and beside a recording. */
import { useEffect, useMemo, useState } from 'react'
import { counted } from '@shared/format'
import type { ProcessRow, Protected } from '@shared/slow'
import { startersOf, type Starter } from '@shared/starters'
import { Dialog } from '../../components/Dialog'
import type { MenuEntry } from '../../components/ContextMenu'
import { ownerIn } from '../programs/owners'
import { usePrograms } from '../programs/store'
import { processOffer, startersAction, type Offer } from './offers'
import { EntryBar, rowMenu, useNow } from './parts'
import { forceProcess, load, switchOffAll, undoChange, useSlow, type Forced, type StartersAsked, type Switched } from './store'
import { guardOf, starterKind, startersWords, switchBlock, unreadWords } from './words'

/** Reads the lists of what starts by itself, unless they were just read by their own tabs. */
export function useStarterLists(): void {
  useEffect(() => {
    void load('startup', 'tasks', 'services')
  }, [])
}

function useStarters(program: string | null, service: string | null): { starters: Starter[]; words: string; whole: boolean } {
  const { startup, tasks, services } = useSlow((s) => s.read)
  const programs = usePrograms((s) => s.data)
  const starters = useMemo(() => {
    const owner = (path: string): string | null => {
      const o = ownerIn(programs, path)
      return o?.how === 'czesc' && o.programs.length === 1 ? o.programs[0]!.id : null
    }
    return startersOf({ program, service }, { startup: startup.data?.entries ?? [], tasks: tasks.data?.entries ?? [], services: services.data?.entries ?? [] }, owner)
  }, [program, service, startup.data, tasks.data, services.data, programs])
  const lists = [startup, tasks, services]
  if (lists.some((l) => !l.data && !l.error)) return { starters: [], words: 'Sprawdzam, co go uruchamia…', whole: false }
  const unread = unreadWords(lists)
  return { starters, words: startersWords(program, starters, unread), whole: unread === null }
}

export interface Subject {
  name: string
  /** Null = nobody knows which file it is. */
  program: string | null
  publisher: string | null
  service: string | null
  /** Of the file, so known also after it ended. */
  guarded: Protected | null
  /** Null = it is not there, or nobody knows whether it is. */
  running: ProcessRow | null
  /** Why `running` is null, when that is not simply because it ended. */
  gone?: string
  /** Only the name fits: it can be asked to close, but its program is neither uninstalled nor kept from starting. */
  guess?: boolean
}

export const subjectOf = (row: ProcessRow, running: boolean): Subject => ({ name: row.name, program: row.program, publisher: row.publisher, service: row.service, guarded: guardOf(row), running: running ? row : null })

/** What can be done with a process, for its bar and for its menu. */
export function useProcessOffer(of: Subject): { offer: Offer; words: string } {
  const now = useNow()
  const closing = useSlow((s) => s.closing)
  const { starters, words, whole } = useStarters(of.program, of.service)
  const offer = processOffer(of, closing, of.gone)
  // The process of a service is switched off as that service, on its own tab; what may be security is left as it is.
  const start = of.service || of.guess || of.guarded?.id === 'nie-wiadomo' ? null : startersAction(starters, now, () => useSlow.setState({ starters: { name: of.name, starters, whole } }))
  return { offer: { ...offer, actions: [...offer.actions, ...(start ? [start] : [])] }, words }
}

export function useProcessMenu(of: Subject): MenuEntry[] {
  return rowMenu(useProcessOffer(of).offer, of.program, of.guarded)
}

export function ProcessCard({ of }: { of: Subject }) {
  const { offer, words } = useProcessOffer(of)
  const services = useSlow((s) => s.read.services.data)
  const service = services?.entries.find((s) => s.id === of.service)
  const facts = [of.publisher ?? 'wydawca nieznany', service && `usługa „${service.name}”`, of.running && (of.running.windows ? counted(of.running.windows, 'okno', 'okna', 'okien') : 'bez okien')]
  return (
    <EntryBar offer={offer} program={of.guess ? null : of.program} guarded={of.guarded}>
      <p className="selectable font-medium break-all" data-testid="slow-name">
        {of.name}
      </p>
      <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
        {of.program ?? 'Nie wiadomo, z którego pliku działa.'}
      </p>
      <p className="text-[12px] text-muted">{facts.filter(Boolean).join(' · ')}</p>
      {!of.guess && (
        <p className="text-[12px] leading-snug text-muted" data-testid="starters">
          {words}
        </p>
      )}
    </EntryBar>
  )
}

const FORCE_WHY: Record<Forced['why'], string> = {
  dziala: 'Program nie zamknął się po zwykłej prośbie. Może czeka z pytaniem w swoim oknie, na przykład o zapisanie pracy: wtedy lepiej odpowiedzieć tam.',
  'bez-okien': 'Ten proces nie ma okna, więc nie da się go zwyczajnie zamknąć.',
  nieczytelny: 'Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera. Pomocnik sprawdzi to, zanim go zakończy. Jeśli program ma okno, lepiej zamknąć go tam.',
  prawa: 'Najpierw zamknij jego okno samodzielnie. Program działa z prawami administratora, więc Windows nie przekazał mu prośby o zamknięcie.'
}

/** The question before force: it comes only after a plain request, or where there is no window to ask. */
export function ForceDialog() {
  const forced = useSlow((s) => s.forced)
  const { block } = useNow()
  if (!forced) return null
  const { row, why, consent } = forced
  const close = () => useSlow.setState({ forced: null })
  const cannot = consent ? block : null
  return (
    <Dialog
      title={`Zakończyć siłą „${row.name}”?`}
      onClose={close}
      data-testid="force-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Zostaw go
          </button>
          <button type="button" className="btn btn-accent" disabled={cannot !== null} onClick={() => void forceProcess(row)} data-testid="force-confirm">
            Zakończ siłą
          </button>
        </>
      }
    >
      <p className="leading-snug">
        {FORCE_WHY[why]}
      </p>
      <p className="leading-snug font-medium text-warn">Zakończenie siłą niczego nie zapisuje. To, czego program nie zapisał, przepadnie.</p>
      <p className="leading-snug text-muted">
        Skończy się tylko ten jeden proces: <span className="selectable break-all">{row.program ?? row.name}</span>
      </p>
      {consent && <p className="leading-snug">{cannot ? `Do tego potrzebna jest zgoda Windowsa, o którą pyta pomocnik. ${cannot}` : 'Windows zapyta o zgodę.'}</p>}
    </Dialog>
  )
}

const HOW: Record<Starter['how'], string | null> = {
  plik: null,
  wspolny: 'Ten sam plik uruchamia różne rzeczy, więc nie wiadomo, czy to akurat ta.',
  program: 'Inny plik tego samego programu.'
}

/** The list of what starts a program: the same file is ticked; another file of the same program and a protected one (D22) only shown. */
export function StartersDialog() {
  const asked = useSlow((s) => s.starters)
  return asked ? <Starters {...asked} /> : null
}

function Starters({ name, starters, whole }: StartersAsked) {
  const { block } = useNow()
  const [ticked, setTicked] = useState(() => starters.filter((s) => s.how === 'plik' && !s.entry.protected && !switchBlock(s)).map((s) => s.entry.id))
  const [stage, setStage] = useState<'wybor' | 'trwa' | 'koniec'>('wybor')
  const [results, setResults] = useState<Record<string, Switched & { undone?: boolean }>>({})
  const chosen = starters.filter((s) => ticked.includes(s.entry.id))
  const shown = stage === 'wybor' ? starters : chosen
  const close = () => {
    if (stage !== 'trwa') useSlow.setState({ starters: null })
  }
  const run = async () => {
    setStage('trwa')
    await switchOffAll(chosen, (id, r) => setResults((all) => ({ ...all, [id]: r })))
    setStage('koniec')
  }
  const undo = async (id: string, changeId: string) => {
    const r = await undoChange(changeId)
    if (r) setResults((all) => ({ ...all, [id]: { changeId: null, text: `Cofnięto. ${r.trouble ?? 'Działa jak przedtem.'}`, undone: true } }))
  }
  const count = Object.values(results)
  const done = count.filter((r) => r.changeId || r.undone).length
  return (
    <Dialog
      title={stage === 'koniec' ? `Co się udało: ${done} z ${chosen.length}` : `Wyłączyć to, co uruchamia „${name}”?`}
      wide
      onClose={close}
      data-testid="starters-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={close} disabled={stage === 'trwa'} data-autofocus="">
            {stage === 'wybor' ? 'Anuluj' : 'Zamknij'}
          </button>
          {stage !== 'koniec' && (
            <button type="button" className="btn btn-accent" onClick={() => void run()} disabled={stage === 'trwa' || !chosen.length || block !== null} data-testid="starters-confirm">
              {stage === 'trwa' ? 'Wyłączam…' : `Wyłącz zaznaczone (${chosen.length})`}
            </button>
          )}
        </>
      }
    >
      <p className="leading-snug text-muted">
        {stage === 'koniec'
          ? 'Każdą zmianę cofniesz tutaj albo potem w zakładce „Zmiany”.'
          : `${whole && chosen.length === starters.length ? 'Program nie będzie przez to ruszał sam.' : 'Zaznaczone nie będą go już uruchamiać.'} To, co działa teraz, działa dalej${starters.some((s) => s.kind === 'service') ? ', tylko usługi zatrzymają się od razu' : ''}. Każdą zmianę da się cofnąć.`}
      </p>
      <ul className="shrink-0 rounded-lg border border-line" aria-label="Co go uruchamia">
        {shown.map((s) => {
          const { entry, kind } = s
          const why = switchBlock(s)
          const r = results[entry.id]
          const consent = s.kind === 'service' && s.entry.changeable === 'zgoda' && !why
          return (
            <li key={entry.id} className="flex items-start gap-3 border-b border-line px-3 py-2 last:border-b-0" data-testid="starter">
              <label className="flex min-w-0 flex-1 items-start gap-2.5">
                {stage === 'wybor' && (
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-accent"
                    disabled={why !== null}
                    checked={ticked.includes(entry.id)}
                    onChange={(e) => setTicked(e.target.checked ? [...ticked, entry.id] : ticked.filter((id) => id !== entry.id))}
                  />
                )}
                <span className="min-w-0">
                  <span className="block leading-snug break-words">
                    {starterKind(kind)}: <b>{entry.name}</b>
                  </span>
                  <span className="block text-[12px] leading-snug break-all text-muted">{s.kind === 'startup' ? s.entry.command : s.kind === 'task' ? s.entry.path : (entry.program ?? s.entry.key)}</span>
                  {stage === 'wybor' && [HOW[s.how], why, consent && 'Windows zapyta o zgodę.'].filter(Boolean).map((t) => <span key={String(t)} className="block text-[12px] leading-snug text-muted">{t}</span>)}
                  {stage === 'wybor' && entry.protected && !why && <span className="block text-[12px] leading-snug text-warn">{entry.protected.warning}</span>}
                  {stage !== 'wybor' && (
                    <span className={r && !r.changeId && !r.undone && !r.declined ? 'block text-[12px] leading-snug text-danger' : 'block text-[12px] leading-snug'} role="status" data-testid="starter-result">
                      {r ? r.text : 'Czeka na swoją kolej…'}
                    </span>
                  )}
                </span>
              </label>
              {stage === 'koniec' && r?.changeId && (
                <button type="button" className="btn" disabled={block !== null} onClick={() => void undo(entry.id, r.changeId!)} aria-label={`Cofnij: ${entry.name}`} data-testid="starter-undo">
                  Cofnij
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {stage === 'wybor' && block && <p className="text-[12px] leading-snug text-muted">{block}</p>}
    </Dialog>
  )
}
