/**
 * „Pomiar następnego startu” (D51): asked for with one click, measured once at the next sign-in, and here afterwards: when
 * the computer calmed down, what kept it busy, and what can be done with it.
 */
import { useEffect, useState } from 'react'
import type { BootRun, BootRunState } from '@shared/bootRun'
import { bootGroups, calmWords, groupWords, previousWords, sawWords, signInWords, type BootGroup } from '@shared/bootRunView'
import { secondsWords } from '@shared/diagnosis'
import { formatDateTime, formatDuration, formatNumber, formatSize, shortPath, shownName } from '@shared/format'
import type { ProcessRow } from '@shared/slow'
import { ContextMenu, menuBind, menuPoint, type Point } from '../../components/ContextMenu'
import { Section, Segmented } from '../../components/ui'
import { toastError } from '../../store/toasts'
import { useAsked } from '../scan/useAsked'
import { BootRunChart } from './BootRunChart'
import { Why, useNow } from './parts'
import { subjectOf, useProcessMenu, useStarterLists, type Subject } from './ProcessCard'
import { load, useSlow } from './store'
import { belowProcess, staleWords } from './words'

/** While it measures the end is looked for this often. */
const LOOK_MS = 3000
const FEW = 8

export function BootRunSection() {
  const read = useSlow((s) => s.read.bootRun)
  const running = read.data?.running ?? false
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void load('bootRun'), LOOK_MS)
    return () => clearInterval(timer)
  }, [running])
  return (
    <Section title="Pomiar następnego startu" data-testid="diagnosis-boot-run">
      {read.data ? (
        <>
          {read.error && <p className="text-[12px] leading-snug text-warn">{staleWords(read)}</p>}
          <Order state={read.data} />
          {read.data.last && <Result key={read.data.last.savedAt} run={read.data.last} previous={read.data.previous} />}
        </>
      ) : read.error ? (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-danger">{read.error}</p>
          <button type="button" className="btn" onClick={() => void load('bootRun')}>
            Spróbuj ponownie
          </button>
        </div>
      ) : (
        <p className="text-muted">Czytam…</p>
      )}
    </Section>
  )
}

/** What waits, what goes on, and the one button that fits. */
function Order({ state }: { state: BootRunState }) {
  const { block } = useNow()
  const [sending, setSending] = useState(false)
  const arm = async (on: boolean) => {
    setSending(true)
    try {
      const r = await window.rs.slow.armBootRun(on)
      if (!r.ok) toastError(r.error)
      await load('bootRun')
    } catch (e) {
      toastError(e)
    } finally {
      setSending(false)
    }
  }
  const off = block !== null || sending
  if (state.unread) return <p className="text-[12px] leading-snug text-muted">{block ? 'Start mierzy pomocnik, a nie jest gotowy.' : `Nie wiadomo, czy pomiar jest zamówiony. ${state.unread}`}</p>
  if (state.running)
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="status" data-testid="boot-run-running">
        <p className="min-w-0 flex-1 leading-snug">Pomiar trwa. Skończy się, gdy komputer się uspokoi, najpóźniej po 5 minutach.</p>
        <button type="button" className="btn" disabled={off} onClick={() => void arm(false)} data-testid="boot-run-cancel">
          Przerwij
        </button>
      </div>
    )
  if (state.armed)
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="status" data-testid="boot-run-armed">
        <div className="min-w-0 flex-1 leading-snug">
          <p className="font-medium">Zmierzę przy następnym zalogowaniu.</p>
          <p className="text-[12px] text-muted">Uruchom komputer ponownie, kiedy Ci pasuje. Wynik będzie tutaj kilka minut po zalogowaniu.{state.armedAt !== null && ` Zamówiono ${formatDateTime(state.armedAt)}, ważne 30\u00a0dni.`}</p>
        </div>
        <button type="button" className="btn" disabled={off} onClick={() => void arm(false)} data-testid="boot-run-cancel">
          Anuluj
        </button>
      </div>
    )
  return (
    <>
      {state.trouble && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="alert">
          <p className="min-w-0 flex-1 leading-snug text-warn" data-testid="boot-run-trouble">
            {state.trouble}
          </p>
          <button type="button" className="btn" disabled={off} onClick={() => void arm(false)} data-testid="boot-run-close">
            {state.left ? 'Spróbuj usunąć' : 'Zamknij'}
          </button>
        </div>
      )}
      {!state.left && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-[320px] text-[12px] leading-snug text-muted">
            Program zmierzy jeden start: co po zalogowaniu zajmuje procesor i dysk, aż komputer się uspokoi, najdłużej 5&nbsp;minut. Potem pomiar sam się usunie i nic nie zostanie w tle.
          </p>
          <button type="button" className={state.last ? 'btn' : 'btn btn-accent'} disabled={off} onClick={() => void arm(true)} data-testid="boot-run-arm">
            {state.last ? 'Zmierz następny start jeszcze raz' : 'Zmierz następny start'}
          </button>
          {block && <Why>{block}</Why>}
        </div>
      )}
    </>
  )
}

function Result({ run, previous }: { run: BootRun; previous: BootRun | null }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3" data-testid="boot-run-result">
      <div className="leading-snug">
        <p className="text-[15px] font-medium" data-testid="boot-run-calm">
          {calmWords(run)}
        </p>
        <p className="text-[12px] text-muted">{signInWords(run)}</p>
        {previous && (
          <p className="text-[12px] text-muted" data-testid="boot-run-previous">
            {previousWords(previous, run)}
          </p>
        )}
        <p className="text-[12px] text-muted">Spokój to 30&nbsp;sekund, w których procesor i dyski są zajęte średnio w mniej niż 10%. Programów, które ruszają dopiero po nim, także opóźnionych przez RegulatedSpace, pomiar nie widzi.</p>
      </div>
      {run.gaps.map((g) => (
        <p key={g} className="text-[12px] leading-snug text-warn">
          {g}
        </p>
      ))}
      {run.points.length > 1 && <BootRunChart run={run} />}
      <Programs run={run} />
    </div>
  )
}

const cpuWords = (ms: number): string => (ms < 60_000 ? secondsWords(ms) : formatDuration(ms))
/** What runs is asked about anew on every visit. */
let visits = 0

function Programs({ run }: { run: BootRun }) {
  useStarterLists()
  const ended = useSlow((s) => s.ended)
  const [visit] = useState(() => ++visits)
  const asked = useAsked(`boot-run ${run.savedAt} ${visit}`, ended, () => window.rs.slow.processes(500))
  const [by, setBy] = useState<'cpu' | 'disk'>('cpu')
  const [all, setAll] = useState(false)
  const [menu, setMenu] = useState<{ group: BootGroup; at: Point } | null>(null)
  const groups = bootGroups(run.rows)
  if (by === 'disk') groups.sort((a, b) => b.readBytes - a.readBytes)
  const r = asked.data
  const failed = asked.error ?? (r && !r.ok ? r.error : null)
  const unknown = failed ? `Nie wiadomo, czy jeszcze działa. ${failed}` : r ? null : 'Sprawdzam, czy jeszcze działa…'
  if (!groups.length) return <p className="text-muted">Pomiar nie zapisał żadnego programu.</p>
  return (
    <section aria-label="Co zajmowało komputer po zalogowaniu">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-1.5">
        <h3 className="mr-auto font-medium">Co zajmowało komputer po zalogowaniu</h3>
        <Segmented
          aria-label="Kolejność programów"
          value={by}
          options={[
            { value: 'cpu', label: 'Najwięcej procesora' },
            { value: 'disk', label: 'Najwięcej odczytów' }
          ]}
          onChange={setBy}
          data-testid="boot-run-order"
        />
      </div>
      <div className="flex gap-4 border-b border-line pb-1 text-[12px] text-muted" aria-hidden="true">
        <span className="min-w-0 flex-1">Program</span>
        <span className="w-[96px] text-right">Czas procesora</span>
        <span className="w-[88px] text-right">Odczyty</span>
        <span className="w-[68px]" />
      </div>
      <ul className="divide-y divide-line" data-testid="boot-run-programs">
        {(all ? groups : groups.slice(0, FEW)).map((g) => (
          <li key={g.key} className="flex items-center gap-4 py-1.5 leading-snug" data-testid="boot-run-program" {...menuBind((at) => setMenu({ group: g, at }))}>
            <span className="min-w-0 flex-1">
              <span className="block break-words">{shownName(g.name)}</span>
              <span className="block text-[12px] break-all text-muted">{shortPath(belowProcess(g))}</span>
              <span className="block text-[12px] text-muted">{groupWords(g, run)}</span>
            </span>
            <span className="num w-[96px] shrink-0 text-right">
              <span className="sr-only">Czas procesora: </span>
              {cpuWords(g.cpuMs)}
            </span>
            <span className="num w-[88px] shrink-0 text-right">
              <span className="sr-only">Odczyty: </span>
              {formatSize(g.readBytes)}
            </span>
            <button type="button" className="btn w-[68px] shrink-0" aria-haspopup="menu" aria-label={`Więcej: ${g.name}`} onClick={(e) => setMenu({ group: g, at: menuPoint(null, e.currentTarget) })} data-testid="boot-run-more">
              Więcej
            </button>
          </li>
        ))}
      </ul>
      {groups.length > FEW && (
        <button type="button" className="btn mt-2" onClick={() => setAll(!all)} aria-expanded={all} data-testid="boot-run-all">
          {all ? 'Pokaż tylko pierwsze' : `Pokaż wszystkie (${formatNumber(groups.length)})`}
        </button>
      )}
      <p className="pt-2 text-[12px] leading-snug text-muted" data-testid="boot-run-saw">
        {sawWords(run)} Programu, który działał krócej niż sekundę, też może nie być. Czas procesora sumuje wszystkie rdzenie, więc bywa dłuższy niż sam pomiar. Odczyty to zwykłe odczyty plików, także z pamięci podręcznej Windowsa, bez wczytywania samych programów do pamięci.
      </p>
      {menu && <GroupMenu group={menu.group} rows={r?.ok ? r.value.rows : []} unknown={unknown} at={menu.at} onClose={() => setMenu(null)} />}
    </section>
  )
}

/** The same menu as in „Na żywo”. Only a process of the measurement itself counts as running: a number is given to another one later. */
function GroupMenu({ group, rows, unknown, at, onClose }: { group: BootGroup; rows: readonly ProcessRow[]; unknown: string | null; at: Point; onClose: () => void }) {
  const alive = rows.filter((r) => group.seen.some((s) => s.pid === r.pid && s.born === r.born))
  // The one with a window is the one that can be asked to close.
  const now = alive.find((r) => r.windows > 0) ?? alive[0]
  const of: Subject = now ? subjectOf(now, true) : { name: group.name, program: group.program, publisher: null, service: null, guarded: null, running: null, gone: unknown ?? 'Ten program teraz nie działa.' }
  return <ContextMenu label={group.name} heading at={at} items={useProcessMenu(of)} onClose={onClose} />
}
