/** „Co zamula”: what the helper reads and what it changes (docs/kontrakty.md 5). null = nie wiadomo. */
import type { Outcome } from './api'
import type { BootRunState } from './bootRun'
import type { DelayRow, DiagnosisFacts, DiskTrend, SettingsPage, Troubles } from './diagnosis'
import type { BootEffect } from './effect'
import type { Moment } from './recording'
import type { RefreshTrial, SystemSettings, SystemWish } from './system'

/** `nie-wiadomo`: its file could not be read, so it may be security. Only its own uninstaller is offered for it, after a question. */
export type ProtectedId = 'nie-wiadomo' | 'vanguard' | 'zabezpieczenia' | 'onedrive' | 'tailscale' | 'ssh' | 'argus' | 'regulatedday'

export interface Protected {
  id: ProtectedId
  /** What stops working after the change: a full sentence. */
  warning: string
}

interface Entry {
  /** As the lists give it; the only thing a change takes. */
  id: string
  name: string
  program: string | null
  publisher: string | null
  protected: Protected | null
  /** The change RegulatedSpace made to it, still in force. */
  changeId: string | null
  /** What is wrong with that change, as `Change.trouble`; only the window's lists have it. */
  changeTrouble?: string
}

/** The rarer places, read only: once at the next logon, the policies, and what Winlogon starts besides the usual. */
export type OtherSource = 'once-user' | 'once-machine' | 'once-machine-32' | 'policy-user' | 'policy-machine' | 'logon-shell-user' | 'logon-shell' | 'logon-init'

export interface StartupEntry extends Entry {
  source: 'run-user' | 'run-machine' | 'run-machine-32' | 'folder-user' | 'folder-common' | 'store' | OtherSource
  command: string
  enabled: boolean
  /** Started later by RegulatedSpace's task. */
  delayMinutes: number | null
  /** The file it starts is not there any more; false also when nobody knows (a network, a disk that is away). */
  gone: boolean
  /** Was not on the list when the program was last open. */
  isNew?: true
}

/** `newSince`: when the program last looked at the list before this opening; null = it never did. */
export interface StartupList extends Listed<StartupEntry> {
  newSince: number | null
}

export interface TaskEntry extends Entry {
  path: string
  command: string | null
  enabled: boolean
  running: boolean
  hidden: boolean
  microsoft: boolean
  /** Starts at logon or at the start of Windows. */
  atStart: boolean
  /** ms UTC */
  lastRun: number | null
  nextRun: number | null
}

export type ServiceStart = 'auto' | 'delayed' | 'manual' | 'disabled'

export interface ServiceEntry extends Entry {
  /** The name in the register of services; `name` is the one Windows shows. */
  key: string
  description: string | null
  start: ServiceStart
  /** Windows starts it by itself when something happens. */
  triggered: boolean
  running: boolean
  pid: number | null
  windows: boolean
  /** `tak` at once, `zgoda` with Windows' consent window, `nie` never. */
  changeable: 'tak' | 'zgoda' | 'nie'
  /** For an approved service of Windows: what the change in `only` does. */
  why: string | null
  /** The one change that was checked for this service of Windows (D20); null or absent = not a service of that list. */
  only?: 'delayed' | 'manual' | null
}

export interface AddonEntry {
  id: string
  where: 'chrome' | 'edge' | 'firefox' | 'eksplorator'
  profile: string | null
  name: string
  version: string | null
  enabled: boolean | null
  program: string | null
  /** Of Explorer: `tak` = `setAddon` can switch it off. A browser's own are switched only in the browser (`openAddons`). */
  changeable: 'tak' | 'nie'
  why: string | null
  /** Only what forbids every change (`zabezpieczenia`, `nie-wiadomo`): switching off a menu takes nothing else away. */
  protected: Protected | null
  /** The change RegulatedSpace made to it, still in force. */
  changeId: string | null
  changeTrouble?: string
}

/** One process, not whatever has its number later: `born` is the time of its creation as the helper wrote it. */
export interface ProcessRef {
  pid: number
  born: string
}

export interface ProcessRow extends ProcessRef {
  name: string
  program: string | null
  publisher: string | null
  protected: Protected | null
  /** Nobody here could read its file, so it is not known whether it is security, also where `protected` is null: with `zgoda` the service reads it and decides. */
  unread: boolean
  /** How many windows it shows; without one it cannot be asked to close, only ended. */
  windows: number
  /** `tak` with the account's own rights, `zgoda` with Windows' consent window, `nie` never. */
  endable: 'tak' | 'zgoda' | 'nie'
  why: string | null
  /** The `id` in the list of services, when this is the process of one service that has a program of its own. */
  service: string | null
  /** Of the whole processor, 0–100. */
  cpuPercent: number
  memoryBytes: number
  readBytesPerSec: number
  writeBytesPerSec: number
  /** Of a host of services (svchost.exe): which ones run in it now; empty for every other program, null = nie wiadomo. */
  services: string[] | null
}

export interface ProcessSample {
  at: number
  ms: number
  cpuPercent: number
  memoryUsed: number
  memoryTotal: number
  rows: ProcessRow[]
}

export interface SensorRow {
  id: string
  kind: 'karta' | 'dysk' | 'procesor'
  name: string
  celsius: number | null
  health: 'dobry' | 'uwaga' | 'zly' | null
  /** What is known beyond the temperature, or why it is not known. */
  detail: string
}

export interface SystemFacts {
  hypervisor: boolean | null
  coreIsolation: boolean | null
  fastStartup: boolean | null
  powerPlan: string | null
  memoryTotal: number
  memoryUsed: number
  virtualBox: { running: number; memoryBytes: number } | null
}

export interface BootRow {
  at: number
  /** Until the desktop answers; null when Windows wrote no measurement of this start. */
  ms: number | null
  mainMs: number | null
  kind: 'pelny' | 'szybki' | 'hibernacja' | null
}

export interface StartupImpactRow {
  program: string
  diskBytes: number
  cpuMs: number
}

export interface Change {
  id: string
  at: number
  /** `stop`: a service stopped now, with its start as it was. */
  what: 'startup' | 'task' | 'service' | 'stop' | 'addon' | 'power' | 'hibernation' | 'wake' | 'display'
  /** The entry's id and name when it was changed. */
  target: string
  name: string
  /** One sentence: what was changed to what. */
  summary: string
  /** Started so many minutes later instead of not at all. */
  delayMinutes: number | null
  state: 'active' | 'undone' | 'changed-elsewhere'
  /** Of a service: only its start was changed, so nothing is different until the computer is restarted; the fast start is no restart. */
  atRestart?: true
  /** A sentence: the state could not be read now, or the change no longer does what it should. */
  trouble?: string
  /** Windows is still looking for what `trouble` says it does not know: the list is worth reading again in a moment. */
  reading?: true
}

/** One reading of the recording, every 250 ms. Arrays instead of names keep two minutes of it small. */
export interface RecordingSample {
  /** ms since the recording's first sample. */
  t: number
  /** How late the reading itself came: a stalled computer shows here first. */
  late: number
  /** Busy per logical processor, 0–100. */
  cpu: number[]
  /** Share of time in interrupts and deferred calls of drivers, the worst logical processor, 0–100. */
  interrupts: number
  memoryUsed: number
  /** Pages read back from the disk per second. */
  hardFaults: number
  disks: { name: string; queue: number; busy: number; msPerIo: number }[]
  gpuBusy: number | null
  gpuMemoryUsed: number | null
  /** [pid, cpu 0–100 of the whole, memory, read B/s, write B/s, hard faults/s, gpu 0–100 or −1] for those that matter. */
  top: [number, number, number, number, number, number, number][]
}

export interface Recording {
  format: 1
  startedAt: number
  /** ms since `startedAt` when the user pressed the shortcut. */
  markedAt: number
  memoryTotal: number
  cores: number
  gpu: string | null
  processes: Record<string, string>
  /** Which process each number was: when it was made and its file, unless it ended before the recording was saved. Older recordings have none. */
  origins?: Record<string, { born: string; program?: string }>
  samples: RecordingSample[]
  /** Frames of the program in front; older recordings have none, and none are kept when they are switched off. */
  frames?: RecordingFrames
}

/**
 * One frame: [ms since the first sample, pid, ms since the frame before, ms it stayed on the screen, or −1 = never shown, −2 =
 * Windows does not say here, which of the places its program draws in (absent = there was no telling)].
 */
export type RecordingFrame = [at: number, pid: number, between: number, shown: number, place?: number]
/** The spans are [from, to] in ms since the first sample. What is optional is not known when absent. */
export interface RecordingFrames {
  rows: RecordingFrame[]
  /** Why there are none or not all: full sentences; null = every frame Windows told of is here. */
  why: string | null
  /** Who was in front, one after another: [from, to when it was last seen there, pid or 0 = the desktop or this program]. */
  front?: [from: number, to: number, pid: number][]
  /** Every frame handed over by then is here. */
  until?: number
  /** When nothing was measured. */
  unmeasured?: [from: number, to: number][]
  /** When Windows lost some of what it knew about frames. */
  lost?: [from: number, to: number][]
}

/** A list and what could not be read: full sentences. */
export interface Listed<T> {
  entries: T[]
  gaps: string[]
  /** Those of `gaps` that are about the changes of a monitor: this program keeps them itself, so the helper has nothing to do with them. */
  displayGaps?: string[]
  /** Some changes are `reading`: `changes` with this number asks for the end of that very question, instead of a new one. */
  wakeReading?: number
  /** Why nobody knows which entries this program changed; absent = `changeId` can be believed. */
  changesUnknown?: string
}

/** `ack`: the warning of a protected program was shown and accepted. Without it the outcome has the code `ostrzezenie`. */
export type StartupWish = { state: 'off' } | { state: 'delay'; minutes: number }

/** A quiet moment of the computer: saved before a change and again after the next start (D17). */
export interface RestSample {
  at: number
  cpuPercent: number
  memoryUsed: number
  /** Too busy for a quiet moment, so it proves nothing: what was busy. */
  disturbed: string | null
}

export interface ChangeEffect {
  boot: BootEffect
  /** Why the starts could not be read; null = they were, and what is missing was not measured. */
  bootError: string | null
  before: RestSample | null
  after: RestSample | null
}

export interface RecorderState {
  on: boolean
  startedAt: number | null
  shortcut: string
  /** Another program holds the shortcut: the button in the window still works. */
  shortcutFree: boolean
  note: string | null
  /** Whether the frames of games are recorded now; `why` = the reason they are not, although they are switched on. */
  frames: { on: boolean; why: string | null }
}

export interface SavedRecording {
  id: string
  /** When the shortcut was pressed. */
  at: number
  moments: Moment[]
  /** How many times the game in front stuttered; null = none was seen, but not all of it was; absent = no frames, or too few to say. */
  stutters?: number | null
  /** How long it really is: at most two minutes, less right after a start or after sleep; 0 = not known. */
  seconds: number
  /** The file does not read: nothing can be said about it, only that it is there. */
  unreadable?: true
}

export interface SlowApi {
  startup(): Promise<Outcome<StartupList>>
  tasks(): Promise<Outcome<Listed<TaskEntry>>>
  services(): Promise<Outcome<Listed<ServiceEntry>>>
  /** Of the browsers and of Explorer. */
  addons(): Promise<Outcome<Listed<AddonEntry>>>
  /** Measured for `ms`; the window asks again when it has shown the last one. */
  processes(ms: number): Promise<Outcome<ProcessSample>>
  /** Temperatures and the disks' own word about their health. */
  sensors(): Promise<Outcome<SensorRow[]>>
  facts(): Promise<Outcome<SystemFacts>>
  /** Measured starts of Windows, newest first. */
  boots(): Promise<Outcome<BootRow[]>>
  /** What each program used of the last start of Windows, as Windows measured it. */
  impact(): Promise<Outcome<StartupImpactRow[]>>
  /** What Windows blamed for a slow start, end, sleep or waking, newest first. */
  delays(): Promise<Outcome<{ rows: DelayRow[]; gaps: string[] }>>
  /** What may hold the computer back, as measured now. */
  diagnosis(): Promise<Outcome<DiagnosisFacts>>
  /** What crashed or failed in the last 30 days, newest first. */
  troubles(): Promise<Outcome<Troubles>>
  /** The disks' counters now and at earlier openings of the program. */
  disks(): Promise<Outcome<DiskTrend[]>>
  openSettings(page: SettingsPage): Promise<void>
  setStartup(id: string, wish: StartupWish, ack: boolean): Promise<Outcome<Change>>
  disableTask(id: string, ack: boolean): Promise<Outcome<Change>>
  /** `stopNow`: also stops it at once; `Change.trouble` says when that did not work. */
  setService(id: string, start: 'delayed' | 'manual' | 'disabled', stopNow: boolean, ack: boolean): Promise<Outcome<Change>>
  /** Only now: it starts again as before. `changeId`: what „Cofnij” starts it again by, null when there is nothing to undo; `trouble` then says why, null = it did not run any more. */
  stopService(id: string, ack: boolean): Promise<Outcome<{ running: boolean; trouble: string | null; changeId: string | null }>>
  /** Explorer's only. */
  setAddon(id: string): Promise<Outcome<Change>>
  /** The browser in the add-on's profile, on its page of add-ons when it takes an address from outside; `page` = false: it does not, so `address` is to be pasted. */
  openAddons(id: string): Promise<Outcome<{ page: boolean; address: string }>>
  /** Asks its windows to close, as a click on × does. false = it is still there, perhaps with a question of its own. */
  closeProcess(p: ProcessRef, ack: boolean): Promise<Outcome<{ closed: boolean }>>
  /** At once, without saving anything; asks Windows for consent when the account has no right to it. Never what is protected: that can only be asked to close. */
  killProcess(p: ProcessRef): Promise<Outcome>
  /**
   * `trouble`: it was taken back, but not all is as before (a service that did not start again). `trial`: the old refresh rate of
   * a monitor is only on trial so far; the change is taken back by `keepRefresh`.
   */
  undo(changeId: string): Promise<Outcome<{ trouble: string | null; trial?: RefreshTrial }>>
  /** Newest first. */
  changes(wakeReading?: number): Promise<Outcome<Listed<Change>>>
  effect(changeId: string): Promise<Outcome<ChangeEffect>>
  /** Windows' own settings that can be changed from here. */
  system(wakeReading?: number): Promise<Outcome<SystemSettings>>
  setSystem(wish: SystemWish): Promise<Outcome<Change>>
  /** Puts the rate on trial; without `keepRefresh` the old one comes back by itself. */
  tryRefresh(display: string, hz: number): Promise<Outcome<RefreshTrial>>
  keepRefresh(): Promise<Outcome<Change>>
  dropRefresh(): Promise<Outcome>
  bootRun(): Promise<Outcome<BootRunState>>
  /** Measures the next start, once; false takes it back. */
  armBootRun(on: boolean): Promise<Outcome<BootRunState>>
  recorder(): Promise<RecorderState>
  record(on: boolean): Promise<Outcome>
  /** The same as the shortcut: keeps the last two minutes and goes on recording. */
  mark(): Promise<Outcome<SavedRecording>>
  onRecorder(cb: (s: RecorderState) => void): () => void
  /** A recording was kept by the shortcut, perhaps while the window was hidden. */
  onRecording(cb: (r: SavedRecording) => void): () => void
  recordings(): Promise<SavedRecording[]>
  recording(id: string): Promise<Outcome<Recording>>
  removeRecording(id: string): Promise<void>
}
