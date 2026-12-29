/** The measurement of the next start of Windows: once, on a click, and it removes itself (docs/kontrakty.md 5, D51). null = nie wiadomo. */

export interface BootRunRow {
  pid: number
  /** As `ProcessRow.born`. */
  born: string
  name: string
  program: string | null
  /** From its start to the end of the measurement. */
  cpuMs: number
  readBytes: number
  writtenBytes: number
  /** The most memory it held at a reading. */
  memory: number
  /**
   * ms after the sign-in; null = it ran before the sign-in (when nobody knows when that was: at the first reading), so it is
   * counted from the first reading only.
   */
  startedMs: number | null
  ended: boolean
  /** As `ProcessRow.services`. */
  services: string[] | null
}

export interface BootRunPoint {
  t: number
  /** 0–100 of the whole processor. */
  cpu: number
  /** The busiest disk, 0–100. */
  disk: number | null
}

/** Every time without a date is counted from the sign-in, or from the first reading when nobody knows when the sign-in was (`at`). */
export interface BootRun {
  format: 1
  /** When the result was written, ms UTC: the clock may have been set since the sign-in, so the results are in this order. */
  savedAt: number
  /** The sign-in, ms UTC; null = Windows did not say, or its clock was set while it measured. */
  at: number | null
  /** The start of Windows itself; with fast startup the time Windows woke its core. */
  startedAt: number | null
  /** As in `BootRow`. */
  startKind: 'pelny' | 'szybki' | null
  /** How long after the sign-in the first reading came; null as `at`. */
  firstMs: number | null
  /** When the computer had nothing more to do: the processor and the disks quiet for 30 s; null = not within the measurement. */
  calmMs: number | null
  lengthMs: number
  cores: number
  points: BootRunPoint[]
  /** What took the most, the first ones first. */
  rows: BootRunRow[]
  gaps: string[]
}

export interface BootRunState {
  /** The next start will be measured. */
  armed: boolean
  armedAt: number | null
  /** The measurement goes on right now. */
  running: boolean
  last: BootRun | null
  /** The one before the last, to compare with. */
  previous: BootRun | null
  /** Why there is no result although a start was to be measured, or the task could not be removed: a full sentence. */
  trouble: string | null
  /** Why the helper did not say whether a measurement waits: `armed` and `running` mean nothing then. */
  unread: string | null
  /** A measurement is over and Windows did not let go of its task: `trouble` says so, and another one cannot be asked for yet. */
  left: boolean
}

/** The measurement ends when the computer is calm, and after this long at the latest. */
export const BOOT_RUN_MAX_MS = 5 * 60_000
