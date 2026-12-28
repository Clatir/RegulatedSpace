/** „Co zamula”: what the helper reads and what it changes (docs/kontrakty.md 5). null = nie wiadomo. */
export type ProtectedId = 'vanguard' | 'zabezpieczenia' | 'onedrive' | 'tailscale' | 'ssh' | 'argus' | 'regulatedday'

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
}

export interface StartupEntry extends Entry {
  source: 'run-user' | 'run-machine' | 'run-machine-32' | 'folder-user' | 'folder-common' | 'store'
  command: string
  enabled: boolean
  /** Started later by RegulatedSpace's task. */
  delayMinutes: number | null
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
  why: string | null
}

export interface AddonEntry {
  id: string
  where: 'chrome' | 'edge' | 'firefox' | 'eksplorator'
  profile: string | null
  name: string
  version: string | null
  enabled: boolean | null
  program: string | null
}

export interface ProcessRow {
  pid: number
  name: string
  program: string | null
  /** Of the whole processor, 0–100. */
  cpuPercent: number
  memoryBytes: number
  readBytesPerSec: number
  writeBytesPerSec: number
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
  what: 'startup' | 'task' | 'service'
  /** The entry's id and name when it was changed. */
  target: string
  name: string
  /** One sentence: what was changed to what. */
  summary: string
  state: 'active' | 'undone' | 'changed-elsewhere'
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
  samples: RecordingSample[]
}
