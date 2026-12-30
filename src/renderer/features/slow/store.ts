/**
 * The state of „Co zamula”: the tab, what was last read (kept on view while it is read again), the chosen rows and the
 * one change under way. Changes go through here, so that every list sees them.
 */
import { create } from 'zustand'
import type { Outcome } from '@shared/api'
import type { DelayRow, DiagnosisFacts, DiskTrend, Troubles } from '@shared/diagnosis'
import type { AddonEntry, BootRow, Change, Listed, ProcessRow, RecorderState, SavedRecording, SensorRow, ServiceEntry, StartupEntry, StartupImpactRow, StartupList, SystemFacts, TaskEntry } from '@shared/slow'
import type { BootRunState } from '@shared/bootRun'
import { errorText } from '../../lib/errors'
import type { Starter } from '@shared/starters'
import { displayTarget, type RefreshTrial, type SystemSettings, type SystemWish } from '@shared/system'
import type { Order } from '../../lib/lists'
import { isOrder, oneOf, remember } from '../../lib/remember'
import { go, useNav } from '../../store/nav'
import { toast, toastError, toastUndo } from '../../store/toasts'
import { copyPath } from '../scan/store'
import { CAUSE, spanWords, untouchable } from './words'

export type TabId = 'startup' | 'tasks' | 'services' | 'addons' | 'live' | 'diagnosis' | 'sensors' | 'recording' | 'changes'

export interface Loaded<T> {
  data: T | null
  /** When `data` was read. */
  readAt?: number
  /** Why the last reading failed: `data` is then from the one before it, and the page says from when. */
  error: string | null
  /** The code of the refusal, `brak` = no helper. */
  code?: string
}

interface Readings {
  startup: StartupList
  tasks: Listed<TaskEntry>
  services: Listed<ServiceEntry>
  addons: Listed<AddonEntry>
  boots: BootRow[]
  impact: StartupImpactRow[]
  facts: SystemFacts
  sensors: SensorRow[]
  delays: { rows: DelayRow[]; gaps: string[] }
  diagnosis: DiagnosisFacts
  troubles: Troubles
  disks: DiskTrend[]
  changes: Listed<Change>
  bootRun: BootRunState
  system: SystemSettings
}
export type ReadingId = keyof Readings

/** An entry that can be changed, as far as the change needs to know it. */
export interface Target {
  name: string
  protected: { warning: string } | null
}

/** The question before something is done to a protected program. */
export interface Warn {
  title: string
  warning: string
  /** What of it can be taken back, and where. */
  note: string | null
  yes: string
  no: string
  go: () => void
}
type Asking = Pick<Warn, 'title' | 'note' | 'yes' | 'no'>

/** A process that did not close when it was asked, or cannot be asked: only by force, and only after a yes. */
export interface Forced {
  row: ProcessRow
  /** `prawa`: Windows did not pass the request on, so the program never got it; `nieczytelny`: it is not asked, because nobody here knows what it is. */
  why: 'dziala' | 'bez-okien' | 'prawa' | 'nieczytelny'
  /** Windows has to be asked. */
  consent: boolean
}

/** What starts a program, as it was when the question was opened: the list does not move under the person's hand. */
export interface StartersAsked {
  name: string
  starters: readonly Starter[]
  /** Every list was read without a gap, so nothing else is known to be missing. */
  whole: boolean
}

export interface Filters {
  services: 'programs' | 'windows' | 'all'
  tasksAtStart: boolean
  tasksOfWindows: boolean
}
const FIRST: Filters = { services: 'programs', tasksAtStart: false, tasksOfWindows: false }
const ALL: Partial<Record<TabId, Partial<Filters>>> = { services: { services: 'all' }, tasks: { tasksAtStart: false, tasksOfWindows: true } }

export interface SlowState {
  tab: TabId
  read: { [K in ReadingId]: Loaded<Readings[K]> }
  selected: Partial<Record<TabId, string>>
  /** Forgotten with the program, unlike the filters and the order. */
  search: Partial<Record<TabId, string>>
  scroll: Partial<Record<TabId, number>>
  filters: Filters
  order: Partial<Record<TabId, Order>>
  /** A new value: the chosen row is to be brought into view (a jump from another page). */
  jump?: number
  /** A change is under way, or its list is read after it: the buttons wait, also while Windows asks for consent. */
  busy: boolean
  /** What the buttons wait for; null while nothing is changed. */
  changing: Changing | null
  /** The warning of a protected program, shown before the change (D22). */
  warn: Warn | null
  /** The process chosen in „Na żywo” as it was last seen; the program may end while it is on view. */
  process: ProcessRow | null
  /** The process that was asked to close and has not answered yet. */
  closing: ProcessRow | null
  forced: Forced | null
  starters: StartersAsked | null
  /** Grows when a process was ended here. */
  ended: number
  recorder: RecorderState | null
  recordings: SavedRecording[] | null
  recordingsError: string | null
  recording: string | null
  /** The recording that is asked about before it is removed. */
  removing: SavedRecording | null
  /** Grows with every change made or undone: what was asked about changes is asked again. */
  rev: number
  /** A refresh rate on trial: the window with „Zostaw” and „Przywróć” is open, and the agent counts too. */
  trial: Trial | null
}
/** `done`: Windows has answered, and the list is being read. `name`: null = of a change that is on no list here. */
export interface Changing {
  name: string | null
  done: boolean
}
/** `name`: the monitor's. */
export type Trial = RefreshTrial & { name: string }

const unread = { data: null, error: null }

export const useSlow = create<SlowState>(() => ({
  tab: 'startup',
  read: { startup: unread, tasks: unread, services: unread, addons: unread, boots: unread, impact: unread, facts: unread, sensors: unread, delays: unread, diagnosis: unread, troubles: unread, disks: unread, changes: unread, system: unread, bootRun: unread },
  selected: {},
  search: {},
  scroll: {},
  filters: FIRST,
  order: {},
  busy: false,
  changing: null,
  warn: null,
  process: null,
  closing: null,
  forced: null,
  starters: null,
  ended: 0,
  recorder: null,
  recordings: null,
  recordingsError: null,
  recording: null,
  removing: null,
  rev: 0,
  trial: null
}))

const set = useSlow.setState

const TABS: readonly TabId[] = ['startup', 'tasks', 'services', 'addons', 'live', 'diagnosis', 'sensors', 'recording', 'changes']
const ORDERS: Partial<Record<TabId, string[]>> = {
  startup: ['name', 'state', 'impact'],
  tasks: ['name', 'state', 'last', 'next'],
  services: ['name', 'running', 'start', 'change'],
  addons: ['name', 'version', 'state'],
  live: ['name', 'cpu', 'memory', 'disk']
}
remember(useSlow, 'slow', {
  tab: oneOf(...TABS),
  filters: (v) => {
    const f = v as Partial<Filters> | null
    return !!f && ['programs', 'windows', 'all'].includes(f.services!) && typeof f.tasksAtStart === 'boolean' && typeof f.tasksOfWindows === 'boolean'
  },
  order: (v) => typeof v === 'object' && v !== null && Object.entries(v).every(([tab, o]) => isOrder(...(ORDERS[tab as TabId] ?? []))(o))
})

/** The whole list again: no search and no filter. */
export const showAll = (tab: TabId): void => set((s) => ({ search: { ...s.search, [tab]: '' }, filters: { ...s.filters, ...ALL[tab] } }))

const ASK: { [K in ReadingId]: () => Promise<Outcome<Readings[K]>> } = {
  startup: () => window.rs.slow.startup(),
  tasks: () => window.rs.slow.tasks(),
  services: () => window.rs.slow.services(),
  addons: () => window.rs.slow.addons(),
  boots: () => window.rs.slow.boots(),
  impact: () => window.rs.slow.impact(),
  facts: () => window.rs.slow.facts(),
  sensors: () => window.rs.slow.sensors(),
  delays: () => window.rs.slow.delays(),
  diagnosis: () => window.rs.slow.diagnosis(),
  troubles: () => window.rs.slow.troubles(),
  disks: () => window.rs.slow.disks(),
  changes: () => window.rs.slow.changes(),
  system: () => window.rs.slow.system(),
  bootRun: () => window.rs.slow.bootRun()
}

const put = (id: ReadingId, value: Loaded<unknown>): void => set((s) => ({ read: { ...s.read, [id]: value } }))

/** The number of the newest question of each reading: an older answer that comes late is dropped. */
const asked: Partial<Record<ReadingId, number>> = {}

/** When the readings under way began: a tab that is opened in the middle of one says how long it has been. */
const since: Partial<Record<ReadingId, number>> = {}
export const readingSince = (id: ReadingId): number | null => since[id] ?? null

const AGAIN_MS = 2000
/** The readings on view, each with how many parts of the window show it. */
const viewers: Partial<Record<ReadingId, number>> = {}

/** While these are on view, what Windows was still looking for is asked for again; a tab that is left asks no more. For useEffect. */
export function watched(...ids: ReadingId[]): () => void {
  for (const id of ids) viewers[id] = (viewers[id] ?? 0) + 1
  return () => ids.forEach((id) => viewers[id]!--)
}

/** What Windows was still looking for: nobody waits for it, and it comes by itself unless the same was asked anew since. */
function later(id: ReadingId, mine: number, value: Readings[ReadingId]): void {
  if (id === 'system' && viewers.system && (value as SystemSettings).wakeReading) void devices(mine, value as SystemSettings)
  const { wakeReading } = value as Listed<Change>
  if (id === 'changes' && wakeReading) setTimeout(() => asked.changes === mine && viewers.changes && void read('changes', () => window.rs.slow.changes(wakeReading)), AGAIN_MS)
}

async function devices(mine: number, seen: SystemSettings): Promise<void> {
  const r = await window.rs.slow.system(seen.wakeReading!).catch((e: unknown) => ({ ok: false as const, error: errorText(e) }))
  if (asked.system !== mine) return
  // The rest was read and stays on view.
  const data = r.ok ? r.value : { ...seen, wakeReading: null, gaps: [...seen.gaps, `Nie udało się odczytać, które urządzenia mogą obudzić komputer. ${r.error}`] }
  put('system', { ...useSlow.getState().read.system, data, error: null })
  later('system', mine, data)
}

async function read(id: ReadingId, question: () => Promise<Outcome<Readings[ReadingId]>> = ASK[id]): Promise<void> {
  const mine = (asked[id] = (asked[id] ?? 0) + 1)
  since[id] ??= Date.now()
  let r: Outcome<Readings[ReadingId]>
  try {
    r = await question()
  } catch (e) {
    r = { ok: false, error: errorText(e) }
  }
  if (asked[id] !== mine) return
  delete since[id]
  if (r.ok) {
    put(id, { data: r.value, readAt: Date.now(), error: null })
    later(id, mine, r.value)
  } else {
    // What was read before is still the best that is known.
    const { data, readAt } = useSlow.getState().read[id]
    put(id, { data, readAt, error: r.error, code: r.code })
  }
}

export async function load(...ids: ReadingId[]): Promise<void> {
  await Promise.all(ids.map((id) => read(id)))
}

/** „Na żywo” with only the processes of this name. */
export const openLive = (search: string): void => set((s) => ({ tab: 'live', search: { ...s.search, live: search } }))

/** A refused consent window is your choice, not a failure. */
const said = (r: { error: string; code?: string }): void => void (r.code === 'zgoda' ? toast(r.error) : toastError(r.error))

/** The list each change is seen on. */
const LIST: Record<Change['what'], ReadingId> = { startup: 'startup', task: 'tasks', service: 'services', stop: 'services', addon: 'addons', power: 'system', hibernation: 'system', wake: 'system', display: 'system' }
const LISTS = ['startup', 'tasks', 'services', 'addons', 'system'] as const satisfies readonly ReadingId[]
/** Lists a change may have touched beside its own (a delayed start is a task): read once the buttons are back. */
const behind = new Set<ReadingId>()

/** The buttons wait for the list that was changed and for the way back. */
async function afterChange(of: readonly ReadingId[]): Promise<void> {
  set((s) => ({ rev: s.rev + 1 }))
  // Only what somebody has looked at. The last two tell of the power and the monitor.
  for (const id of [...LISTS, ...(of.includes('system') ? (['diagnosis', 'facts'] as const) : [])]) if (asked[id]) behind.add(id)
  for (const id of of) behind.delete(id)
  await load('changes', ...of)
}

let turn: Promise<void> = Promise.resolve()
let waiting = 0

/**
 * One change after another. „Cofnij” in a message is gone once pressed, so it waits for its turn and is never dropped.
 * `of`: the lists it is seen on, null = nothing is changed yet.
 */
async function inTurn(name: string | null, of: readonly ReadingId[] | null, work: () => Promise<void>): Promise<void> {
  waiting++
  set({ busy: true })
  const mine = turn
    .then(() => {
      set({ changing: { name, done: false } })
      return work()
    })
    .catch((e: unknown) => void toastError(e))
  turn = mine
  await mine
  if (of) {
    set((s) => ({ changing: s.changing && { ...s.changing, done: true } }))
    await afterChange(of)
  }
  if (--waiting > 0) return
  set({ busy: false, changing: null })
  const rest = [...behind]
  behind.clear()
  void load(...rest)
}

/**
 * Null when it was not taken back; `trouble` = it was, but not all is as before. A monitor's old rate is first on trial.
 * `made`: from a message, which may be quicker than the list of changes.
 */
export async function undoChange(changeId: string, made?: Pick<Change, 'name' | 'what'>): Promise<{ trouble: string | null } | null> {
  let done: { trouble: string | null } | null = null
  const change = made ?? useSlow.getState().read.changes.data?.entries.find((c) => c.id === changeId)
  await inTurn(change?.name ?? null, change ? [LIST[change.what]] : LISTS.filter((id) => asked[id]), async () => {
    const r = await window.rs.slow.undo(changeId)
    done = r.ok ? r.value : null
    if (r.ok && r.value.trial) {
      onTrial(r.value.trial)
      // The message with „Cofnij” may have been pressed on any page, and the question is on this one.
      if (useNav.getState().page !== 'slow') go('slow')
    } else if (r.ok) toast(['Cofnięto zmianę.', r.value.trouble].filter(Boolean).join(' '))
    else said(r)
  })
  return done
}

const CHANGE = (name: string): Asking => ({ title: `Zmienić „${name}”?`, note: 'Zmianę można potem cofnąć w zakładce „Zmiany”.', yes: 'Mimo to zmień', no: 'Zostaw bez zmian' })

/**
 * Does something to an entry. A protected program is warned about first and touched only after the answer (`ack`); the
 * helper checks the same list again and may ask for that answer itself.
 */
function acked<T>(target: Target, asking: Asking, run: (ack: boolean) => Promise<Outcome<T>>, done: (value: T) => void, turn: (work: () => Promise<void>) => Promise<void>): void {
  const attempt = (ack: boolean): void => {
    set({ warn: null })
    void turn(async () => {
      const r = await run(ack)
      if (r.ok) done(r.value)
      else if (r.code === 'ostrzezenie' && !ack) set({ warn: { ...asking, warning: r.error, go: () => attempt(true) } })
      else said(r)
    })
  }
  if (target.protected) set({ warn: { ...asking, warning: target.protected.warning, go: () => attempt(true) } })
  else attempt(false)
}

/** Makes a change that „Cofnij” takes back. `of`: the list it is seen on. */
export function change(target: Target, of: ReadingId, run: (ack: boolean) => Promise<Outcome<Change>>): void {
  if (useSlow.getState().busy) return
  acked(target, CHANGE(target.name), run, madeOf, (work) => inTurn(target.name, [of], work))
}

/** What was there before the program was chosen again: that is „Cofnij” itself, and the answer is the change it took back. */
const madeOf = (c: Change): void => void (c.state === 'undone' ? toast('Cofnięto zmianę.') : toastUndo([c.summary, c.trouble].filter(Boolean).join(' '), () => undoChange(c.id, c)))

/** Stops a service now; how it starts stays as it was. */
export function stopService(s: ServiceEntry): void {
  if (useSlow.getState().busy) return
  acked(
    s,
    { title: `Zatrzymać usługę „${s.name}”?`, note: 'To działa tylko teraz: usługa ruszy znowu tak jak dotąd.', yes: 'Mimo to zatrzymaj', no: 'Zostaw bez zmian' },
    (ack) => window.rs.slow.stopService(s.id, ack),
    ({ running, trouble, changeId }) => {
      if (running) return toastError(trouble ?? `Usługa „${s.name}” nadal działa.`)
      if (changeId === null) toast(trouble ?? `Usługa „${s.name}” już nie działała.`)
      else toastUndo([`Zatrzymano usługę „${s.name}”. Jej start się nie zmienił.`, trouble].filter(Boolean).join(' '), () => undoChange(changeId, { name: s.name, what: 'stop' }))
    },
    (work) => inTurn(s.name, ['services'], work)
  )
}

/** `name`: the browser's. */
export async function openAddons(id: string, name: string): Promise<void> {
  try {
    const r = await window.rs.slow.openAddons(id)
    if (!r.ok) return said(r)
    const { page, address } = r.value
    if (!page) toast(`${name} jest otwarty. Wklej w pasku adresu: ${address}`, { action: { label: 'Kopiuj', run: () => copyPath(address, 'Skopiowano adres.') } })
  } catch (e) {
    toastError(e)
  }
}

/** Whether this very process is still there, null when that could not be read. */
async function stillThere(row: ProcessRow): Promise<boolean | null> {
  const r = await window.rs.slow.processes(500)
  return r.ok ? r.value.rows.some((p) => p.pid === row.pid && p.born === row.born) : null
}

const ended = (text: string): void => {
  toast(text)
  set((s) => ({ ended: s.ended + 1 }))
}

/** Protected programs too can be asked to close, but never the computer's protection. */
export const canAsk = (row: ProcessRow): boolean => row.windows > 0 && !row.unread && (row.endable !== 'nie' || (row.protected !== null && !untouchable(row)))

/** Asks the program to close, as a click on its × does. Force is a question of its own, and never comes for a protected one. */
export function endProcess(row: ProcessRow): void {
  if (useSlow.getState().closing) return
  const force = (why: Forced['why'], consent = row.endable === 'zgoda'): void => {
    if (!row.protected) set({ forced: { row, why, consent } })
    else toastError(`„${row.name}” nadal działa. To program chroniony, więc RegulatedSpace nie kończy go siłą: zamknij go w jego własnym oknie.`)
  }
  if (!canAsk(row)) {
    if (row.endable !== 'nie' && !row.protected) force(row.unread ? 'nieczytelny' : 'bez-okien')
    return
  }
  acked(
    row,
    { title: `Zakończyć „${row.name}”?`, note: null, yes: 'Mimo to zakończ', no: 'Zostaw bez zmian' },
    async (ack) => {
      const r = await window.rs.slow.closeProcess({ pid: row.pid, born: row.born }, ack)
      if (!r.ok && r.code === 'uprawnienia') return { ok: true, value: 'uprawnienia' as const }
      if (r.ok) return { ok: true, value: r.value.closed ? ('koniec' as const) : ('dziala' as const) }
      if (r.code !== 'brak') return r
      // It ended by itself, or closed its last window a moment ago: only the first leaves nothing to do.
      const there = await stillThere(row)
      return there === null ? r : { ok: true, value: there ? ('bez-okien' as const) : ('koniec' as const) }
    },
    (now) => (now === 'koniec' ? ended(`Zakończono „${row.name}”.`) : now === 'uprawnienia' ? force('prawa', true) : force(now)),
    async (work) => {
      set({ closing: row })
      await work().catch((e: unknown) => void toastError(e))
      set({ closing: null })
    }
  )
}

/** After a yes in its own window; asks Windows for consent when the account has no right to it. */
export async function forceProcess(row: ProcessRow): Promise<void> {
  if (useSlow.getState().closing) return
  set({ forced: null, closing: row })
  try {
    const r = await window.rs.slow.killProcess({ pid: row.pid, born: row.born })
    if (r.ok) ended(`Zakończono siłą „${row.name}”.`)
    // It ended by itself meanwhile. The same code also means that there is no helper to ask, hence the look.
    else if (r.code === 'brak' && (await stillThere(row)) === false) ended(`Zakończono „${row.name}”.`)
    else said(r)
  } catch (e) {
    toastError(e)
  }
  set({ closing: null })
}

export interface Switched {
  changeId: string | null
  /** What happened, or why nothing did. */
  text: string
  /** The answer in Windows' own window was no: your choice, not a failure. */
  declined?: boolean
}

const STARTER_LIST = { startup: 'startup', task: 'tasks', service: 'services' } as const satisfies Record<Starter['kind'], ReadingId>

const switchOff = ({ kind, entry }: Starter): Promise<Outcome<Change>> => {
  // The warning of a protected one stands beside it in the window with the list.
  const ack = entry.protected !== null
  if (kind === 'startup') return window.rs.slow.setStartup(entry.id, { state: 'off' }, ack)
  if (kind === 'task') return window.rs.slow.disableTask(entry.id, ack)
  return window.rs.slow.setService(entry.id, 'disabled', true, ack)
}

/** One after another: a refusal of one does not stop the rest. */
export const switchOffAll = (starters: readonly Starter[], told: (id: string, r: Switched) => void): Promise<void> =>
  inTurn(null, [...new Set(starters.map((s) => STARTER_LIST[s.kind]))], async () => {
    for (const s of starters) {
      set({ changing: { name: s.entry.name, done: false } })
      try {
        const r = await switchOff(s)
        told(s.entry.id, r.ok ? { changeId: r.value.id, text: [r.value.summary, r.value.trouble].filter(Boolean).join(' ') } : { changeId: null, text: r.error, ...(r.code === 'zgoda' && { declined: true }) })
      } catch (e) {
        told(s.entry.id, { changeId: null, text: errorText(e) })
      }
    }
  })

export async function loadRecordings(): Promise<void> {
  try {
    set({ recordings: await window.rs.slow.recordings(), recordingsError: null })
  } catch (e) {
    set({ recordings: null, recordingsError: errorText(e) })
  }
}

export async function toggleRecording(on: boolean): Promise<void> {
  try {
    const r = await window.rs.slow.record(on)
    if (!r.ok) said(r)
  } catch (e) {
    toastError(e)
  }
}

export async function keepRecording(): Promise<void> {
  try {
    const r = await window.rs.slow.mark()
    if (!r.ok) said(r)
  } catch (e) {
    toastError(e)
  }
}

export async function removeRecording(id: string): Promise<void> {
  try {
    await window.rs.slow.removeRecording(id)
    set((s) => ({ recording: s.recording === id ? null : s.recording }))
    await loadRecordings()
  } catch (e) {
    toastError(e)
  }
}

let jumps = 0

export function openSlow(to: { tab?: string; entry?: string } | undefined): void {
  const tab = (to?.tab ?? 'startup') as TabId
  if (to?.entry) showAll(tab)
  set((s) => (to?.entry ? { tab, selected: { ...s.selected, [tab]: to.entry }, jump: ++jumps } : { tab }))
  go('slow')
}

let watching = false

/** Once for the whole window: a recording kept by the shortcut is told about on whatever page is open. */
export function watchRecorder(): void {
  if (watching) return
  watching = true
  let told = false
  window.rs.slow.onRecorder((recorder) => {
    told = true
    set({ recorder })
  })
  void window.rs.slow
    .recorder()
    .then((recorder) => !told && set({ recorder }))
    .catch(toastError)
  window.rs.slow.onRecording((saved) => {
    void loadRecordings()
    set({ recording: saved.id })
    // On its own tab the recording is already on view, and the message would cover its buttons.
    if (useNav.getState().page === 'slow' && useSlow.getState().tab === 'recording') return
    const first = saved.moments[0]
    const stutters = saved.stutters ? `Zacięć gry: ${saved.stutters}. ` : saved.stutters === null ? 'Czy gra się zacięła, nie wiadomo. ' : ''
    const found = first ? `U granicy: ${CAUSE[first.cause]}${first.culprits[0] ? `, najwięcej brał ${first.culprits[0].name}` : ''}` : 'Nic nie było u granicy'
    toast(`Zachowano ${spanWords(saved.seconds)}. ${stutters}${found}.`, { action: { label: 'Pokaż', run: () => openSlow({ tab: 'recording' }) } })
  })
}

/** One of Windows' own settings; the service reads by itself what is there before it. */
export const setSystem = (name: string, wish: SystemWish): void => change({ name, protected: null }, 'system', () => window.rs.slow.setSystem(wish))

const onTrial = (trial: RefreshTrial): void =>
  set((s) => ({ trial: { ...trial, name: s.read.system.data?.displays?.find((d) => d.id === trial.display)?.name ?? s.read.changes.data?.entries.find((c) => c.target === displayTarget(trial.display))?.name ?? 'Monitor' } }))

/** Nothing is changed yet, so no list is read again: the fifteen seconds belong to the question. */
export async function tryRefresh(display: string, hz: number): Promise<void> {
  if (useSlow.getState().busy) return
  await inTurn('Odświeżanie monitora', null, async () => {
    const r = await window.rs.slow.tryRefresh(display, hz)
    if (r.ok) onTrial(r.value)
    else said(r)
  })
}

/** „Zostaw”, or everything else: „Przywróć”, Esc and no answer in time. */
export async function endTrial(keep: boolean): Promise<void> {
  const { trial } = useSlow.getState()
  if (!trial) return
  await inTurn('Odświeżanie monitora', ['system'], async () => {
    try {
      const r = await (keep ? window.rs.slow.keepRefresh() : window.rs.slow.dropRefresh())
      // Somebody else has changed the picture meanwhile: nothing went wrong, and nothing has come back.
      if (!r.ok) void (r.code === 'zmienione' ? toast(r.error) : said(r))
      else if (r.value) madeOf(r.value)
      else toast(`Wróciło poprzednie odświeżanie: ${trial.before}\u00a0Hz.`)
    } finally {
      set({ trial: null })
    }
  })
}
