/** „Diagnoza”: what may hold the computer back, what delayed it, what crashed and how its disks change. Only read, but for SystemSection. */
import { useEffect, type ReactNode } from 'react'
import {
  batteryWords,
  crashGroups,
  crashWords,
  delayGroups,
  diskEvents,
  diskGrowth,
  diskLines,
  findings,
  BACKUP,
  noHistoryWords,
  partialWords,
  PHASES,
  quietWords,
  secondsWords,
  sinceWords,
  troubleLines,
  type DelayRow,
  type DiagnosisFacts,
  type DiskTrend,
  type Finding,
  type SettingsPage,
  type TroubleLine
} from '@shared/diagnosis'
import { counted, formatDate, formatNumber, plural, shortPath, shownName } from '@shared/format'
import type { SystemFacts } from '@shared/slow'
import { cx, Section } from '../../components/ui'
import { toastError } from '../../store/toasts'
import { BootRunSection } from './BootRunSection'
import { Again, Reading } from './parts'
import { load, useSlow, watched, type Loaded, type ReadingId } from './store'
import { showSetting, SystemSection } from './SystemSection'
import { factWords, staleWords, unknownFacts } from './words'

const READS = ['diagnosis', 'facts', 'delays', 'troubles', 'disks', 'system', 'changes', 'bootRun'] as const satisfies readonly ReadingId[]

const STATE = { uwaga: ['do sprawdzenia', 'text-warn'], norma: ['w normie', 'text-accent'], fakt: ['informacja', 'text-muted'], nieznane: ['nie wiadomo', 'text-muted'] } as const

const openSettings = (page: SettingsPage): void => void window.rs.slow.openSettings(page).catch(toastError)

/** A part of the page whose reading is on its way or failed says so by itself: the others are worth showing without it. */
function Read<T>({ of, id, children }: { of: Loaded<T>; id: ReadingId; children: (data: T) => ReactNode }) {
  const failed = of.error !== null && (
    <div className={cx('flex flex-col items-start gap-2', of.data !== null && 'border-b border-line pb-3')} role="alert">
      <p className={of.data ? 'text-warn' : 'text-danger'}>{staleWords(of) ?? of.error}</p>
      <button type="button" className="btn" onClick={() => void load(id)}>
        Spróbuj ponownie
      </button>
    </div>
  )
  if (of.data)
    return (
      <>
        {failed}
        {children(of.data)}
      </>
    )
  return (
    failed || (
      <p className="text-muted">
        <Reading id={id} />
      </p>
    )
  )
}

const Missing = ({ gaps }: { gaps: readonly string[] }) =>
  gaps.map((g) => (
    <p key={g} className="text-[12px] leading-snug text-warn">
      {g}
    </p>
  ))

const Rows = ({ children, ...rest }: { children: ReactNode; 'data-testid'?: string }) => (
  <ul className="-my-3 flex flex-col divide-y divide-line" data-testid={rest['data-testid']}>
    {children}
  </ul>
)

/** The row of SystemSection that changes what this finding is about, null = none does. */
function useHere(f: Finding): string | null {
  const plan = useSlow((s) => s.read.diagnosis.data?.savingPlan)
  // The rows are named by their place on the list of that section, which knows each monitor by more than the number of today.
  const display = useSlow((s) => s.read.system.data?.displays?.findIndex((d) => f.id === `ekran-${d.device}`) ?? -1)
  if (f.state !== 'uwaga') return null
  if (f.id === 'zasilanie') return plan ? 'plan' : 'mode'
  return display < 0 ? null : `display-${display}`
}

function FindingRow({ f }: { f: Finding }) {
  const [word, color] = STATE[f.state]
  const here = useHere(f)
  return (
    <li className="flex items-start gap-4 py-2.5" data-testid={`finding-${f.id}`} data-state={f.state}>
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-medium break-words">{f.title}</p>
        <p className="text-[12px] text-muted">{f.meaning}</p>
        {f.change && <p className="text-[12px]">{f.change}</p>}
        {(f.settings || here) && (
          <div className="mt-1.5 flex flex-wrap gap-2">
            {here && (
              <button type="button" className="btn" onClick={() => showSetting(here)} data-testid={`here-${f.id}`}>
                Zmień tutaj
              </button>
            )}
            {f.settings && (
              <button type="button" className="btn" onClick={() => openSettings(f.settings!)} data-testid={`settings-${f.id}`}>
                Otwórz ustawienia Windowsa
              </button>
            )}
          </div>
        )}
      </div>
      <span className={cx('w-[96px] shrink-0 text-right text-[12px]', color)}>{word}</span>
    </li>
  )
}

function Brakes({ facts }: { facts: DiagnosisFacts }) {
  const boots = useSlow((s) => s.read.boots)
  // Until the starts are read, their absence is not an answer.
  if (!boots.data && !boots.error) return <p className="text-muted">Czytam…</p>
  const all = findings(facts, { rows: boots.data, error: boots.error }, Date.now())
  const count = (state: Finding['state']) => all.filter((f) => f.state === state).length
  const [check, fine, unknown] = [count('uwaga'), count('norma'), count('nieznane')]
  const summary = [check ? `${formatNumber(check)} do sprawdzenia` : 'Nic do sprawdzenia', `${formatNumber(fine)} w normie`, ...(unknown ? [`${formatNumber(unknown)} nie wiadomo`] : [])]
  return (
    <>
      <p className="num" data-testid="brakes-summary">
        {summary.join(' · ')}
      </p>
      <Missing gaps={facts.gaps} />
      <div className="border-t border-line pt-3">
        <Rows>
          {all.map((f) => (
            <FindingRow key={f.id} f={f} />
          ))}
        </Rows>
      </div>
    </>
  )
}

/** What runs under Windows or beside it and may slow down games, virtual machines or a start. */
function State({ facts }: { facts: SystemFacts }) {
  const told = factWords(facts)
  const unknown = unknownFacts(facts)
  return (
    <>
      {told.map((t) => (
        <p key={t} className="num leading-snug">
          {t}
        </p>
      ))}
      {!told.length && <p className="text-muted">W tym, co Windows podał, nic nie tłumaczy wolniejszego działania.</p>}
      {unknown && <p className="text-[12px] leading-snug text-muted">{unknown}</p>}
    </>
  )
}

const PHASE: Record<DelayRow['phase'], string> = { start: 'Start Windowsa', zamykanie: 'Zamykanie', wybudzanie: 'Wybudzanie', usypianie: 'Usypianie' }
const CULPRIT: Record<DelayRow['kind'], string> = { program: 'program', sterownik: 'sterownik', usluga: 'usługa', urzadzenie: 'urządzenie', inne: 'część Windowsa' }
/** A longer list says nothing more; the rest of it is counted. */
const MOST = 6

function Delays({ rows, gaps }: { rows: DelayRow[]; gaps: string[] }) {
  const phases = PHASES.flatMap((phase) => {
    const groups = delayGroups(rows, phase)
    return groups.length ? [{ phase, groups }] : []
  })
  return (
    <>
      <Missing gaps={gaps} />
      {!phases.length && !gaps.length && <p className="text-muted">Windows nie zapisał, żeby coś opóźniało start, zamykanie albo wybudzanie.</p>}
      {phases.map(({ phase, groups }) => (
        <div key={phase} data-testid={`delays-${phase}`}>
          <h3 className="text-[12px] font-medium text-muted">{PHASE[phase]}</h3>
          <ul className="divide-y divide-line">
            {groups.slice(0, MOST).map((g) => (
              <li key={g.key} className="flex items-start gap-4 py-1.5 leading-snug">
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{shownName(g.name)}</span>
                  <span className="block text-[12px] break-all text-muted">
                    {CULPRIT[g.kind]}
                    {g.path && ` · ${shortPath(g.path)}`}
                  </span>
                </span>
                <span className="num shrink-0 text-right">
                  {g.mostMs === null ? 'nie wiadomo, o ile' : `${g.count > 1 ? 'do ' : ''}${secondsWords(g.mostMs)} dłużej`}
                  <span className="block text-[12px] text-muted">{g.count > 1 ? `${formatNumber(g.count)}\u00a0razy, ostatnio ${formatDate(g.last)}` : formatDate(g.last)}</span>
                </span>
              </li>
            ))}
          </ul>
          {groups.length > MOST && <p className="text-[12px] text-muted">I jeszcze {counted(groups.length - MOST, 'pozycja', 'pozycje', 'pozycji')} z krótszym opóźnieniem.</p>}
        </div>
      ))}
      {phases.length > 0 && <p className="text-[12px] leading-snug text-muted">Windows zapisuje to tylko wtedy, gdy coś trwało dłużej niż zwykle. Dłużej o tyle nie znaczy, że bez tego programu start skróci się o tyle samo.</p>}
    </>
  )
}

const Line = ({ line, prefix }: { line: TroubleLine; prefix: string }) => (
  <li className="py-2.5 leading-snug" data-testid={`${prefix}-${line.id}`}>
    <p className={cx('font-medium break-words', line.serious && 'text-warn')}>{line.title}</p>
    <p className="text-[12px] break-words text-muted">{line.detail}</p>
  </li>
)

function Crashes() {
  const read = useSlow((s) => s.read.troubles)
  return (
    <Section title="Awarie" tag={read.data ? sinceWords(read.data.since, Date.now()) : undefined} data-testid="diagnosis-crashes">
      <Read of={read} id="troubles">
        {(t) => {
          const lines = troubleLines(t.rows, t.partial)
          const quiet = quietWords(t)
          const programs = crashGroups(t.rows)
          return (
            <>
              <Missing gaps={[...t.gaps, ...partialWords(t.partial)]} />
              {quiet && <p className="text-muted">{quiet}</p>}
              {lines.length + programs.length > 0 && (
                <Rows>
                  {lines.map((l) => (
                    <Line key={l.id} line={l} prefix="trouble" />
                  ))}
                  {programs.slice(0, MOST).map((g) => (
                    <li key={g.key} className="py-2.5 leading-snug" data-testid={`crash-${g.program}`}>
                      <p className="font-medium break-words">{shownName(g.program)}</p>
                      <p className="text-[12px]">
                        {crashWords(g)} Ostatnio {formatDate(g.last)}.
                      </p>
                      {g.path && <p className="text-[12px] break-all text-muted">{shortPath(g.path)}</p>}
                    </li>
                  ))}
                </Rows>
              )}
              {programs.length > MOST && <p className="text-[12px] text-muted">I jeszcze {counted(programs.length - MOST, 'program', 'programy', 'programów')}, rzadziej.</p>}
              {programs.some((g) => g.modules.length) && <p className="text-[12px] leading-snug text-muted">Plik, w którym był błąd, to miejsce, a nie wyrok: przyczyna bywa gdzie indziej.</p>}
            </>
          )
        }}
      </Read>
    </Section>
  )
}

const HEALTH = { dobry: ['dobry', 'text-accent'], uwaga: ['wymaga uwagi', 'text-warn'], zly: ['zły', 'text-danger'] } as const

function DiskCard({ disk }: { disk: DiskTrend }) {
  const now = Date.now()
  const lines = diskLines(disk, now)
  const grew = diskGrowth(disk, now)
  const health = disk.health ? HEALTH[disk.health] : null
  return (
    <li className="py-2.5 leading-snug" data-testid={`disk-${disk.id}`}>
      <p className="font-medium break-words">
        {shownName(disk.name)} <span className={cx('text-[12px] font-normal', health?.[1] ?? 'text-muted')}>stan: {health?.[0] ?? 'nie wiadomo'}</span>
      </p>
      {grew && <p className="text-danger">Od poprzednich odczytów {grew}. {BACKUP}</p>}
      {lines.length === 0 ? (
        <p className="text-[12px] text-muted">{disk.detail || 'Dysk nie podaje swoich liczników.'}</p>
      ) : (
        <table className="mt-1 w-full max-w-[640px] text-[12px]">
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="pr-3 font-normal">
                Licznik dysku
              </th>
              <th scope="col" className="w-[120px] pr-3 text-right font-normal">
                Dziś
              </th>
              <th scope="col" className="w-[190px] text-right font-normal">
                Wcześniej
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className={cx('align-top', l.worse && 'text-warn')}>
                <td className="pr-3">{l.name}</td>
                <td className="num pr-3 text-right">{l.now}</td>
                <td className={cx('num text-right', !l.worse && 'text-muted')}>{l.earlier ? `${l.earlier.value} (${formatDate(l.earlier.at)})` : 'jeszcze nie ma'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {disk.noHistory && <p className="text-[12px] text-muted">{noHistoryWords(disk.noHistory)}</p>}
    </li>
  )
}

function Disks() {
  const read = useSlow((s) => s.read.disks)
  const troubles = useSlow((s) => s.read.troubles.data)
  const events = diskEvents(troubles?.rows ?? [], new Map((read.data ?? []).map((d) => [d.id, d.name])), troubles?.partial)
  return (
    <Section title="Dyski w czasie" data-testid="diagnosis-disks">
      {events.length > 0 && (
        <Rows>
          {events.map((l) => (
            <Line key={l.id} line={l} prefix="disk-event" />
          ))}
        </Rows>
      )}
      <Read of={read} id="disks">
        {(disks) =>
          disks.length ? (
            <>
              <div className={cx(events.length > 0 && 'border-t border-line pt-3')}>
                <Rows>
                  {disks.map((d) => (
                    <DiskCard key={d.id} disk={d} />
                  ))}
                </Rows>
              </div>
              <p className="border-t border-line pt-3 text-[12px] leading-snug text-muted">Program zapisuje te liczby najwyżej raz dziennie, gdy jest otwarty. O pogorszeniu mówi, gdy błędów przybyło od ostatniego odczytu sprzed ponad 30&nbsp;dni, a gdy takiego nie ma, od najstarszego. Nie da się z nich przewidzieć, kiedy dysk się zepsuje.</p>
            </>
          ) : (
            <p className="text-muted">Żaden dysk nie podał swojego stanu.</p>
          )
        }
      </Read>
    </Section>
  )
}

export function DiagnosisTab() {
  const facts = useSlow((s) => s.read.diagnosis)
  const system = useSlow((s) => s.read.facts)
  const delays = useSlow((s) => s.read.delays)
  // The page itself has already asked for the starts.
  useEffect(() => {
    void load(...READS)
    return watched('system', 'changes')
  }, [])
  const batteries = facts.data?.batteries ?? []
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-20">
      <div className="flex max-w-[860px] flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Again ids={['boots', ...READS]} data-testid="diagnosis-again" />
          <p className="min-w-0 flex-1 text-[12px] text-muted">Program czyta, co zmierzył Windows i sam sprzęt. Zmieniasz coś tylko w części „Ustawienia Windowsa”, a każdą zmianę cofniesz. Następny start zmierzy dopiero po Twoim kliknięciu.</p>
        </div>
        <Section title="Hamulce" data-testid="diagnosis-brakes">
          <Read of={facts} id="diagnosis">
            {(f) => <Brakes facts={f} />}
          </Read>
        </Section>
        <Section title="Stan systemu" data-testid="diagnosis-facts">
          <Read of={system} id="facts">
            {(f) => <State facts={f} />}
          </Read>
        </Section>
        <SystemSection />
        <BootRunSection />
        <Section title="Start i zamykanie" data-testid="diagnosis-delays">
          <Read of={delays} id="delays">
            {(d) => <Delays {...d} />}
          </Read>
        </Section>
        <Crashes />
        <Disks />
        {batteries.length > 0 && (
          <Section title={plural(batteries.length, 'Bateria', 'Baterie', 'Baterie')} data-testid="diagnosis-battery">
            {batteries.map((b, i) => {
              const { title, lines } = batteryWords(b)
              return (
                <div key={i} className="leading-snug">
                  <p className="font-medium break-words">{title}</p>
                  {lines.map((l) => (
                    <p key={l} className="num">
                      {l}
                    </p>
                  ))}
                </div>
              )
            })}
          </Section>
        )}
      </div>
    </div>
  )
}
