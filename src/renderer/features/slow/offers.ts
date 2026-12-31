/**
 * What can be done with a chosen thing of „Co zamula”, the same for its bar and for the menu of the right button: the
 * actions and the sentence beside them. The words are the same on every tab: „Wyłącz”, „Zakończ”, „Odinstaluj program”.
 */
import type { AddonEntry, ProcessRow, ServiceEntry, StartupEntry, TaskEntry } from '@shared/slow'
import { isOther } from '@shared/slowTodo'
import type { Starter } from '@shared/starters'
import type { MenuEntry } from '../../components/ContextMenu'
import type { UninstallChoice } from '../programs/owners'
import { canAsk, change, endProcess, openAddons, openSlow, stopService, undoChange } from './store'
import { ADDON_PAGE, ADDON_WHEN, otherWords, switchBlock, unknownWho, untouchable, whereToEnable } from './words'

export interface Action {
  testId: string
  label: string
  /** The one the bar shows in full colour. */
  main?: boolean
  /** Why it cannot be pressed now, null = it can. */
  off: string | null
  /** What it does, where the label does not say all: under it in the menu, as a hint on the button. */
  note?: string
  run: () => void
}

export interface Offer {
  actions: Action[]
  why: string | null
}

export interface Now {
  /** Why nothing can be changed now: on the buttons, and as a sentence beside them. */
  block: string | null
}

const undo = (changeId: string, now: Now): Action => ({ testId: 'slow-undo', label: 'Cofnij', main: true, off: now.block, run: () => void undoChange(changeId) })

export function startupOffer(e: StartupEntry, now: Now, minutes: number, unknown?: string): Offer {
  if (isOther(e)) return { actions: [], why: otherWords(e.source) }
  if (e.changeId) return { actions: [undo(e.changeId, now)], why: now.block ?? e.changeTrouble ?? null }
  if (!e.enabled) return { actions: [], why: unknown ? unknownWho(unknown) : whereToEnable('startup', e.source) }
  const never = untouchable(e)
  if (never) return { actions: [], why: never }
  return {
    actions: [
      { testId: 'startup-off', label: 'Wyłącz', main: !e.protected, off: now.block, run: () => change(e, 'startup', (ack) => window.rs.slow.setStartup(e.id, { state: 'off' }, ack)) },
      { testId: 'startup-delay', label: `Opóźnij o ${minutes}\u00a0min`, off: now.block, run: () => change(e, 'startup', (ack) => window.rs.slow.setStartup(e.id, { state: 'delay', minutes }, ack)) }
    ],
    why: now.block
  }
}

export function taskOffer(t: TaskEntry, now: Now, unknown?: string): Offer {
  if (t.changeId) return { actions: [undo(t.changeId, now)], why: now.block ?? t.changeTrouble ?? null }
  if (!t.enabled) return { actions: [], why: unknown && !t.microsoft ? unknownWho(unknown) : whereToEnable('task') }
  const never = untouchable(t)
  if (never) return { actions: [], why: never }
  const why = switchBlock({ kind: 'task', entry: t })
  return { actions: [{ testId: 'task-off', label: 'Wyłącz', main: !t.protected, off: why ?? now.block, run: () => change(t, 'tasks', (ack) => window.rs.slow.disableTask(t.id, ack)) }], why: why ?? now.block }
}

/** The same words for the services of programs and of Windows. */
const SERVICE_START = { manual: 'Tylko na żądanie', delayed: 'Uruchamiaj z opóźnieniem' } as const

/** With the fast start „Zamknij” only puts Windows to sleep, and its services with it. */
const RESTART = 'Zmiana działa po „Uruchom ponownie”. Samo „Zamknij” może nie wystarczyć.'

/** A service of the short list that starts already as its change would have it. */
export const nothingToChange = (s: ServiceEntry): boolean => !!s.only && !s.changeId && (s.start === 'manual' || s.start === s.only)

/** A service of Windows: the one change that was checked (D20), with what it does. */
function windowsServiceOffer(s: ServiceEntry, only: 'delayed' | 'manual', now: Now): Offer {
  const already = s.start === 'manual' ? 'Ta usługa i tak rusza tylko na żądanie.' : s.start === only ? 'Ta usługa już rusza z opóźnieniem.' : null
  const run = () => change(s, 'services', (ack) => window.rs.slow.setService(s.id, only, false, ack))
  return {
    actions: [{ testId: `service-${only}`, label: SERVICE_START[only], main: true, off: already ?? now.block, ...(s.why && { note: s.why }), run }],
    why: already ?? now.block ?? ([s.why, RESTART, 'Windows zapyta o zgodę.'].filter(Boolean).join(' '))
  }
}

/** One sentence that tells the four buttons apart. */
export const SERVICE_WAYS = '„Wyłącz” zatrzymuje usługę i nie pozwala jej ruszyć, „Zatrzymaj teraz” niczego nie zmienia na później, a dwa ostatnie zmieniają tylko to, kiedy rusza po „Uruchom ponownie”.'

export function serviceOffer(s: ServiceEntry, now: Now, unknown?: string): Offer {
  const no = s.changeable === 'nie' ? (s.why ?? 'Tej usługi program nie zmienia.') : null
  const consent = s.changeable === 'zgoda' ? 'Windows zapyta o zgodę.' : null
  const stop: Action = { testId: 'service-stop', label: 'Zatrzymaj teraz', off: no ?? (s.running ? now.block : 'Ta usługa teraz nie działa.'), note: 'Tylko teraz: ruszy znowu tak jak dotąd.', run: () => stopService(s) }
  const say = (...parts: (string | null | undefined)[]): string | null => parts.filter(Boolean).join(' ') || null
  if (s.changeId) {
    const still = s.start === 'disabled' && s.running ? 'Usługa jest wyłączona, ale jeszcze działa.' : null
    return { actions: [undo(s.changeId, now), ...(s.running && !no && !s.only ? [stop] : [])], why: now.block ?? say(s.changeTrouble ?? still, s.only && s.why, consent) }
  }
  if (s.start === 'disabled' && !no) {
    const elsewhere = unknown ? unknownWho(unknown) : `Ta usługa jest wyłączona poza programem. ${whereToEnable('service')}`
    return { actions: s.running && !s.only ? [stop] : [], why: now.block && s.running && !s.only ? now.block : elsewhere }
  }
  if (s.only && !no) return windowsServiceOffer(s, s.only, now)
  const later = s.start === 'manual' ? 'Ta usługa i tak rusza tylko na żądanie.' : null
  const set = (start: 'delayed' | 'manual' | 'disabled', stopNow: boolean) => () => change(s, 'services', (ack) => window.rs.slow.setService(s.id, start, stopNow, ack))
  return {
    actions: [
      { testId: 'service-off', label: 'Wyłącz', main: !s.protected, off: no ?? now.block, note: 'Zatrzyma ją teraz i nie pozwoli jej ruszyć.', run: set('disabled', true) },
      stop,
      { testId: 'service-manual', label: SERVICE_START.manual, off: no ?? later ?? now.block, note: 'Po „Uruchom ponownie” ruszy dopiero, gdy coś ją uruchomi.', run: set('manual', false) },
      { testId: 'service-delayed', label: SERVICE_START.delayed, off: no ?? later ?? (s.start === 'delayed' ? 'Ta usługa już rusza z opóźnieniem.' : now.block), note: 'Po „Uruchom ponownie” ruszy kilka minut później.', run: set('delayed', false) }
    ],
    why: no ?? now.block ?? say(SERVICE_WAYS, later, consent)
  }
}

export function addonOffer(a: AddonEntry, now: Now, unknown?: string): Offer {
  if (a.where !== 'eksplorator') {
    const { where } = a
    return { actions: [{ testId: 'addon-open', label: `Otwórz dodatki w ${ADDON_PAGE[where].in}`, main: true, off: null, run: () => void openAddons(a.id, ADDON_PAGE[where].name) }], why: a.why }
  }
  if (a.changeId) return { actions: [undo(a.changeId, now)], why: now.block ?? a.changeTrouble ?? ADDON_WHEN }
  if (a.enabled === false) return { actions: [], why: unknown ? unknownWho(unknown) : whereToEnable('addon') }
  if (a.changeable === 'nie') return { actions: [], why: a.why ?? 'Tego dodatku program nie wyłącza.' }
  return { actions: [{ testId: 'addon-off', label: 'Wyłącz', main: true, off: now.block, run: () => change({ name: a.name, protected: null }, 'addons', () => window.rs.slow.setAddon(a.id)) }], why: now.block ?? ADDON_WHEN }
}

export const GONE = 'Ten proces już nie działa.'

const showService = (service: string | null): Action[] =>
  service ? [{ testId: 'process-service', label: 'Pokaż usługę', off: null, note: 'W zakładce „Usługi” zobaczysz, czy da się ją zatrzymać albo wyłączyć.', run: () => openSlow({ tab: 'services', entry: service }) }] : []

/**
 * `running` = null: it is not there, or nobody knows whether it is; `gone` says which. „Zakończ” then stays in its place,
 * off: the next click must not land on what stood beside it.
 */
export function processOffer({ running, service }: { running: ProcessRow | null; service: string | null }, closing: ProcessRow | null, gone = GONE): Offer {
  if (!running) return { actions: [{ testId: 'process-end', label: 'Zakończ', off: gone, run: () => undefined }, ...showService(service)], why: gone }
  const waits = closing ? (closing.pid === running.pid && closing.born === running.born ? 'Czekam, aż program się zamknie.' : `Czekam, aż zamknie się „${closing.name}”.`) : null
  const no = canAsk(running) || (running.endable !== 'nie' && !running.protected) ? null : untouchable(running) ? (running.why ?? untouchable(running)) : running.protected ? 'Nie ma okna, więc nie da się go poprosić o zamknięcie, a programu chronionego RegulatedSpace nie kończy siłą.' : (running.why ?? 'Tego procesu program nie kończy.')
  const how = running.protected ? (running.why ?? 'To program chroniony: można go tylko poprosić o zamknięcie.') : running.endable !== 'zgoda' ? null : canAsk(running) ? 'Jeśli nie zamknie się sam, Windows zapyta o zgodę.' : 'Windows zapyta o zgodę.'
  return {
    actions: [
      { testId: 'process-end', label: 'Zakończ', main: !running.protected, off: no ?? waits, note: 'Tylko teraz.', run: () => endProcess(running) },
      ...showService(service)
    ],
    why: no ?? waits ?? how
  }
}

/** „Wyłącz to, co go uruchamia”, null when nothing known starts it. */
export function startersAction(starters: readonly Starter[], now: Now, open: () => void): Action | null {
  if (!starters.length) return null
  const blocks = starters.map(switchBlock)
  return { testId: 'starters-open', label: 'Wyłącz to, co go uruchamia', off: blocks.includes(null) ? now.block : blocks[0]!, note: 'Najpierw pokaże listę do wyboru.', run: open }
}

export const uninstallActions = (choices: readonly UninstallChoice[], uninstall: (program: UninstallChoice['program']) => void): Action[] =>
  choices.map(({ program, why }, i) => ({
    testId: choices.length > 1 ? `slow-uninstall-${i}` : 'slow-uninstall',
    // Several programs in one folder have to be told apart.
    label: choices.length > 1 ? `Odinstaluj program „${program.name}”` : 'Odinstaluj program',
    off: why,
    note: `Uruchomi deinstalator programu „${program.name}”.`,
    run: () => uninstall(program)
  }))

/** The same offer as the bar's; with nothing to do the menu says why. */
export const offerMenu = ({ actions, why }: Offer): MenuEntry[] =>
  actions.length ? actions.map((a) => ({ label: a.label, ...(a.off ? { disabled: a.off } : { note: a.note }), onPick: a.run, testId: `menu-${a.testId}` })) : [{ label: 'Wyłącz', disabled: why ?? 'Tego program nie zmienia.', onPick: () => undefined }]
