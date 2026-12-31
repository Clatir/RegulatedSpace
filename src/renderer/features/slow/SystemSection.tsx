/**
 * Windows' own settings that can be changed from „Diagnoza” (D54): what is there now, what can be chosen, and in one sentence what
 * the choice does. Each change is taken back with „Cofnij” here, in the message after it and on „Zmiany”. A new refresh rate is
 * on trial first: the picture may be gone with it, so no answer means the old one.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { formatSize, shownName } from '@shared/format'
import type { Change } from '@shared/slow'
import { displayTarget, HIBERNATION_TARGET, modeTarget, PLAN_TARGET, wakeTarget, type RefreshDisplay, type SystemSettings } from '@shared/system'
import { Dialog } from '../../components/Dialog'
import { cx, Section } from '../../components/ui'
import { Reading, useChangeBlock, useChanging, useHelperBlock } from './parts'
import { endTrial, load, setSystem, tryRefresh, undoChange, useSlow } from './store'
import { hibernationLoss, MODE, MODE_EFFECT, namedDevices, noModeWords, otherModeWords, planEffect, refreshEffect, staleWords } from './words'

const Note = ({ children }: { children: ReactNode }) => <p className="text-[12px] leading-snug text-muted">{children}</p>

/** The change of this very thing that is in force, null = none is known. */
const useMade = (target: string): Change | null => useSlow((s) => s.read.changes.data?.entries.find((c) => c.state === 'active' && c.target === target) ?? null)

function Undo({ change, block }: { change: Change; block: string | null }) {
  return (
    <button type="button" className="btn" disabled={block !== null} title={block ?? undefined} onClick={() => void undoChange(change.id)} aria-label={`Cofnij: ${change.summary}`} data-testid="system-undo">
      Cofnij
    </button>
  )
}

function Row({ id, title, now, children }: { id: string; title: string; now: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-1.5 py-2.5 leading-snug" id={`system-${id}`} data-testid={`system-${id}`}>
      <div>
        <h3 className="text-[13px] font-medium break-words">{title}</h3>
        <p className="num" data-testid={`now-${id}`}>
          {now}
        </p>
      </div>
      {children}
    </li>
  )
}

/** A choice from the list Windows gave; nothing happens until the button is pressed. */
function Choice<T extends string | number>(p: { id: string; label: string; now: T | null; options: { value: T; label: string }[]; effect: (value: T) => string; verb: string; block: string | null; made: Change | null; run: (value: T) => void }) {
  const [picked, pick] = useState<T | null>(null)
  const value = p.options.some((o) => o.value === picked) ? picked : p.now
  const other = value !== null && value !== p.now
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto max-w-full" aria-label={p.label} value={p.options.some((o) => o.value === value) ? value! : ''} onChange={(e) => pick(p.options.find((o) => String(o.value) === e.target.value)?.value ?? null)} data-testid={`choose-${p.id}`}>
          {!p.options.some((o) => o.value === p.now) && <option value="">nie wiadomo</option>}
          {p.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button type="button" className="btn" disabled={!other || p.block !== null} title={p.block ?? undefined} onClick={() => other && p.run(value)} data-testid={`set-${p.id}`}>
          {p.verb}
        </button>
        {p.made && <Undo change={p.made} block={p.block} />}
      </div>
      {other && (
        <p className="text-[12px]" data-testid={`effect-${p.id}`}>
          {p.effect(value)}
        </p>
      )}
    </>
  )
}

function Plan({ plans, block }: { plans: SystemSettings['plans']; block: string | null }) {
  const made = useMade(PLAN_TARGET)
  if (!plans) return <Row id="plan" title="Plan zasilania" now="nie wiadomo" />
  const now = plans.find((p) => p.active) ?? null
  return (
    <Row id="plan" title="Plan zasilania" now={now ? `Teraz: ${shownName(now.name)}` : 'nie wiadomo'}>
      {plans.length < 2 ? (
        <>
          <Note>Ten komputer ma tylko jeden plan, więc nie ma z czego wybierać. Szybkość i zużycie prądu zmienia tryb zasilania.</Note>
          {made && <Undo change={made} block={block} />}
        </>
      ) : (
        <Choice id="plan" label="Plan zasilania" now={now?.id ?? null} options={plans.map((p) => ({ value: p.id, label: shownName(p.name) }))} effect={planEffect} verb="Zmień" block={block} made={made} run={(plan) => setSystem('Plan zasilania', { what: 'plan', plan })} />
      )}
    </Row>
  )
}

function Mode({ of, block }: { of: SystemSettings; block: string | null }) {
  const { mode } = of
  const made = useMade(modeTarget(mode?.source ?? null))
  if (!mode) return <Row id="mode" title="Tryb zasilania" now="nie wiadomo" />
  const other = otherModeWords(mode)
  return (
    <Row id="mode" title="Tryb zasilania" now={mode.now ? `Teraz: ${MODE[mode.now].toLowerCase()}` : mode.choices.length ? 'nie wiadomo' : 'Nie działa'}>
      {mode.choices.length === 0 ? (
        <>
          <Note>{noModeWords(of)}</Note>
          {made && <Undo change={made} block={block} />}
        </>
      ) : (
        <>
          <Choice id="mode" label="Tryb zasilania" now={mode.now} options={mode.choices.map((value) => ({ value, label: MODE[value] }))} effect={(m) => MODE_EFFECT[m]} verb="Zmień" block={block} made={made} run={(m) => setSystem('Tryb zasilania', { what: 'mode', mode: m, source: mode.source })} />
          {other && <Note>{other}</Note>}
        </>
      )}
    </Row>
  )
}

function Refresh({ of: d, title, at }: { of: RefreshDisplay; title: string; at: number }) {
  const made = useMade(displayTarget(d.id))
  // The agent changes a monitor by itself, without the helper that has to be installed.
  const block = useChanging()
  const { hz } = d
  const why = d.dynamic
    ? 'Windows sam dobiera odświeżanie tego monitora. Wyłączysz to w zaawansowanych ustawieniach ekranu.'
    : hz === null
      ? 'Windows nie podał, jak często odświeża się teraz obraz, więc nie byłoby do czego wrócić.'
      : d.choices.length < 2
        ? 'Przy tej rozdzielczości Windows nie ma dla tego monitora innego odświeżania.'
        : null
  return (
    <Row id={`display-${at}`} title={title} now={`${hz === null ? 'Odświeżanie: nie wiadomo' : `Teraz: ${hz}\u00a0Hz`} przy ${d.width} × ${d.height}`}>
      {why || hz === null ? (
        <>
          <Note>{why}</Note>
          {made && <Undo change={made} block={block} />}
        </>
      ) : (
        <Choice
          id={`display-${at}`}
          label={title}
          now={hz}
          // Windows may name the present rate one off from its own list (59 and 60).
          options={[...new Set([...d.choices, hz])].sort((a, b) => b - a).map((value) => ({ value, label: `${value}\u00a0Hz` }))}
          effect={(to) => `${refreshEffect(hz, to)} Po „Wypróbuj” masz 15 sekund, żeby zostawić nowe odświeżanie. Bez odpowiedzi wróci obecne.`}
          verb="Wypróbuj"
          block={block}
          made={made}
          run={(to) => void tryRefresh(d.id, to)}
        />
      )}
    </Row>
  )
}

function Displays({ displays }: { displays: SystemSettings['displays'] }) {
  if (!displays) return <Row id="display-0" title="Odświeżanie monitora" now="nie wiadomo" />
  const names = displays.map((d) => (d.name ? shownName(d.name) : null))
  return displays.map((d, i) => {
    const plain = names[i] ? `Odświeżanie monitora „${names[i]}”` : 'Odświeżanie monitora'
    return <Refresh key={d.id} of={d} at={i} title={names.filter((n) => n === names[i]).length > 1 ? `${plain}, ${names.slice(0, i + 1).filter((n) => n === names[i]).length} z ${names.filter((n) => n === names[i]).length}` : plain} />
  })
}

function Hibernation({ of: h, block }: { of: SystemSettings['hibernation']; block: string | null }) {
  const made = useMade(HIBERNATION_TARGET)
  if (!h) return <Row id="hibernation" title="Hibernacja" now="nie wiadomo" />
  const off = (): void => {
    const close = (): void => useSlow.setState({ warn: null })
    useSlow.setState({
      warn: {
        title: 'Wyłączyć hibernację?',
        warning: hibernationLoss(h),
        note: '„Cofnij” włączy ją z powrotem, z takim samym plikiem. Znajdziesz je tutaj i w zakładce „Zmiany”.',
        yes: 'Wyłącz hibernację',
        no: 'Zostaw włączoną',
        go: () => {
          close()
          setSystem('Hibernacja', { what: 'hibernation', on: false })
        }
      }
    })
  }
  return (
    <Row id="hibernation" title="Hibernacja" now={h.on ? `Włączona${h.file === 'maly' ? ' tylko do szybkiego uruchamiania' : ''}. ${h.fileBytes === null ? 'Ile zajmuje jej plik hiberfil.sys, nie wiadomo.' : `Jej plik hiberfil.sys zajmuje ${formatSize(h.fileBytes)}.`}` : 'Wyłączona.'}>
      {made ? (
        <div>
          <Undo change={made} block={block} />
        </div>
      ) : h.on ? (
        <div>
          <button type="button" className="btn" disabled={block !== null} title={block ?? undefined} onClick={off} data-testid="set-hibernation">
            Wyłącz…
          </button>
        </div>
      ) : h.possible ? (
        <>
          <div>
            <button type="button" className="btn" disabled={block !== null} title={block ?? undefined} onClick={() => setSystem('Hibernacja', { what: 'hibernation', on: true })} data-testid="set-hibernation">
              Włącz
            </button>
          </div>
          <Note>Hibernacja wyłącza komputer z otwartymi programami i potem do nich wraca. Windows utworzy na dysku plik hiberfil.sys, zwykle na kilka gigabajtów.</Note>
        </>
      ) : (
        <Note>Ten komputer nie obsługuje hibernacji, więc nie da się jej włączyć. Zależy to od płyty głównej i jej BIOS-u.</Note>
      )}
    </Row>
  )
}

function Waking({ devices, reading, block }: { devices: SystemSettings['wake']; reading: boolean; block: string | null }) {
  const changes = useSlow((s) => s.read.changes.data?.entries)
  const title = 'Urządzenia, które mogą obudzić komputer'
  if (reading) return <Row id="wake" title={title} now={<span className="text-muted">Odczytuję… Zaraz po włączeniu komputera Windows szuka ich dłużej.</span>} />
  if (!devices) return <Row id="wake" title={title} now="nie wiadomo" />
  const all = namedDevices(devices).map((d) => ({ ...d, made: changes?.find((c) => c.state === 'active' && c.target === wakeTarget(d.id)) ?? null }))
  const armed = all.filter((d) => d.armed)
  const still = all.filter((d) => !d.armed && !d.made)
  return (
    <Row id="wake" title={title} now={armed.length ? `Teraz: ${armed.length} z ${all.length}` : 'Teraz żadne.'}>
      {all.length > still.length && (
        <ul className="flex flex-col gap-1.5">
          {all
            .filter((d) => d.armed || d.made)
            .map((d) => (
              <li key={d.id} className="flex items-start gap-3" data-testid="wake-device">
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{d.label}</span>
                  {d.twin && <span className="block text-[12px] break-all text-muted">{d.id}</span>}
                  {!d.armed && <span className="block text-[12px] text-muted">nie budzi komputera</span>}
                </span>
                {d.made ? (
                  <Undo change={d.made} block={block} />
                ) : (
                  <button type="button" className="btn shrink-0" disabled={block !== null} title={block ?? undefined} onClick={() => setSystem(d.name, { what: 'wake', device: d.id, on: false })} aria-label={`Nie budź: ${d.label}`} data-testid="wake-off">
                    Nie budź
                  </button>
                )}
              </li>
            ))}
        </ul>
      )}
      {armed.length > 0 && <Note>Urządzenie z wyłączonym budzeniem nie obudzi komputera z uśpienia. Przycisk zasilania budzi go nadal.</Note>}
      {still.length > 0 && <Note>Mogłyby budzić, ale mają to wyłączone: {still.map((d) => d.label).join('; ')}.</Note>}
    </Row>
  )
}

export function SystemSection() {
  const read = useSlow((s) => s.read.system)
  const lost = useSlow((s) => s.read.changes.error)
  const block = useChangeBlock()
  const told = useHelperBlock()
  const of = read.data
  const gaps = of ? [...of.gaps, ...(!told && lost ? [`Nie wiadomo, co z tego zmienił RegulatedSpace. ${lost}`] : [])] : []
  return (
    <Section title="Ustawienia Windowsa, które zmienisz tutaj" data-testid="diagnosis-system">
      {!of && !read.error && (
        <p className="text-muted">
          <Reading id="system" />
        </p>
      )}
      {read.error && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className={of ? 'text-warn' : 'text-danger'}>{staleWords(read) ?? read.error}</p>
          <button type="button" className="btn" onClick={() => void load('system')}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      {of && (
        <>
          {gaps.map((g) => (
            <p key={g} className="text-[12px] leading-snug text-warn">
              {g}
            </p>
          ))}
          {told && <Note>{told} Bez niego zmienisz tylko odświeżanie monitora.</Note>}
          <ul className={cx('-mb-3 flex flex-col divide-y divide-line', !gaps.length && !told && !read.error && '-mt-3')}>
            <Plan plans={of.plans} block={block} />
            <Mode of={of} block={block} />
            <Displays displays={of.displays} />
            <Hibernation of={of.hibernation} block={block} />
            <Waking devices={of.wake} reading={!!of.wakeReading} block={block} />
          </ul>
        </>
      )}
    </Section>
  )
}

/** From a finding above: the row comes into view and its first control takes the keyboard. */
export function showSetting(id: string): void {
  const row = document.getElementById(`system-${id}`) ?? document.querySelector('[data-testid="diagnosis-system"]')
  row?.scrollIntoView({ block: 'center' })
  row?.querySelector<HTMLElement>('select, button:not([disabled])')?.focus({ preventScroll: true })
}

export function TrialDialog() {
  const trial = useSlow((s) => s.trial)
  const [now, setNow] = useState(Date.now)
  const [answered, setAnswered] = useState(false)
  const until = trial?.until ?? 0
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(clock)
  }, [])
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  const answer = (keep: boolean): void => {
    if (answered) return
    setAnswered(true)
    void endTrial(keep)
  }
  // The agent has put the old one back by itself; this only closes the question and says so.
  useEffect(() => {
    if (left === 0) answer(false)
  })
  if (!trial) return null
  return (
    <Dialog
      title={`Zostawić ${trial.hz}\u00a0Hz?`}
      onClose={() => answer(false)}
      data-testid="trial-dialog"
      actions={
        <>
          <button type="button" className="btn" disabled={answered} onClick={() => answer(false)} data-autofocus="" data-testid="trial-back">
            Przywróć
          </button>
          <button type="button" className="btn btn-accent" disabled={answered} onClick={() => answer(true)} data-testid="trial-keep">
            Zostaw
          </button>
        </>
      }
    >
      <p className="leading-snug">
        {trial.name === 'Monitor' ? 'Monitor' : `Monitor „${shownName(trial.name)}”`} odświeża się teraz {trial.hz}&nbsp;razy na sekundę. Jeśli obraz jest w porządku, wybierz „Zostaw”.
      </p>
      <p className="num leading-snug text-muted" role="timer" data-testid="trial-left">
        Bez odpowiedzi poprzednie {trial.before}&nbsp;Hz wróci samo za {left}&nbsp;s.
      </p>
    </Dialog>
  )
}
