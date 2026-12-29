/** Installed programs, traces of their use and what they leave behind (docs/kontrakty.md 7). null = nie wiadomo. */
import type { Outcome } from './api'
import type { Protected } from './slow'

export interface ProgramEntry {
  id: string
  name: string
  publisher: string | null
  version: string | null
  source: 'windows' | 'store' | 'steam' | 'epic' | 'gog' | 'ubisoft' | 'ea' | 'riot' | 'xbox'
  /** ms UTC */
  installedAt: number | null
  folder: string | null
  /** The programs in it that a trace of use may name. */
  executables: string[]
  /** What the uninstaller's entry says; shown only when the scan does not know the folder. */
  claimedBytes: number | null
  canUninstall: boolean
  /** Its uninstaller may remove it without a question of its own. */
  quiet?: boolean
  /** Comes with Windows and can be fetched again from the Store. */
  builtIn: boolean
  /** A driver, a runtime, protection or something that works without a window: never called unused. */
  essential: 'sterownik' | 'zabezpieczenia' | 'skladnik' | 'w-tle' | null
  /** What stops working without it (D22), said before its uninstaller starts. */
  protected?: Protected | null
}

/** Installed, but without a row on Windows' own list. */
export type InstalledPart = Pick<ProgramEntry, 'name' | 'publisher' | 'folder'>

export type UsageSource = 'userassist' | 'prefetch' | 'bam' | 'srum' | 'launcher' | 'historia'

export interface UsageTrace {
  source: UsageSource
  /** A full path, or only a file name when the trace keeps no more. */
  program: string
  /** ms UTC of the last use it knows. */
  at: number
}

export interface UsageCoverage {
  source: UsageSource
  /** From when on every start would have left a trace here; null = the source could not be read. */
  since: number | null
}

/** The user's own „Zostaw” (D31), kept in the settings by the program's id. */
export const KEEP_REASONS = ['raz w roku', 'na studia', 'inny powód'] as const
export type KeepReason = (typeof KEEP_REASONS)[number]

/** A program with what the page „Programy” says about it. */
export interface ProgramRow extends ProgramEntry {
  lastUsed: { at: number; source: UsageSource } | null
  state: 'uzywany' | 'nieuzywany' | 'nie-wiadomo' | 'zostaw'
  /** Why there is no answer or why it is never called unused: a full sentence. */
  why: string | null
  /** The size of its folder in the newest scan of that disk; null = the folder or the scan is missing. */
  bytes: number | null
  scan: { id: string; node: number; at: number } | null
  keepReason: KeepReason | null
}

export interface ProgramsList {
  rows: ProgramRow[]
  /** What could not be read: full sentences. */
  gaps: string[]
  months: number
  /** From when on RegulatedSpace has its own history of starts. */
  historySince: number | null
  /** The folder of the account the list was read for; null = nie wiadomo. */
  profile: string | null
}

/** A folder a program left behind: a proposal to look at, never taken by itself. */
export interface Leftover {
  path: string
  /** Why the program thinks so. */
  why: string
  bytes: number
  files: number
  record: number
  seq: number
  stamp?: string
}

export interface UninstallResult {
  /** The program is no longer on Windows' list. */
  gone: boolean
  /** The rest happens in the window of a library of games. */
  launcher: boolean
  leftovers: Leftover[]
  /** Folders that could not be measured. */
  gaps: string[]
}

/** One program of the queue; they go one after another, in the order they were chosen. */
export interface QueueRow {
  id: string
  name: string
  /** `zostal` = its uninstaller ended and the program is still there; `pominiety` = the queue was stopped before it. */
  state: 'czeka' | 'trwa' | 'odinstalowany' | 'zostal' | 'biblioteka' | 'blad' | 'pominiety'
  error?: string
  /** What it left, once it is gone. */
  result?: UninstallResult
}

export interface ProgramsApi {
  list(): Promise<Outcome<ProgramsList>>
  /** null takes the mark off. */
  keep(id: string, reason: KeepReason | null): Promise<Outcome>
  /** Resolves when the uninstaller and everything it opened have ended. */
  uninstall(id: string): Promise<Outcome<UninstallResult>>
  /** What a game left whose removal was finished in the window of its library: asked once it is off the list. */
  leftovers(id: string): Promise<Outcome<UninstallResult>>
  /** Their own uninstallers, one after another; resolves when the last one has ended. One that fails or is given up does not stop the rest. */
  uninstallMany(ids: string[]): Promise<Outcome<QueueRow[]>>
  /** The one that works now is left to the person; the rest stays. */
  stopQueue(): Promise<void>
  /** Empty = no queue. */
  queue(): Promise<QueueRow[]>
  onQueue(cb: (rows: QueueRow[]) => void): () => void
}
