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

/** The key of RegulatedSpace's own entry on Windows' list: `nsis.guid` of electron-builder.cjs. */
export const OWN_KEY = '6E75BA91-33EF-4354-9C84-99104F99902B'
/** This very program: its uninstaller closes it, and a queue with it. */
export const isOwn = (id: string): boolean => /^hk(?:cu|lm\d\d):(.*)$/i.exec(id)?.[1]!.toUpperCase() === OWN_KEY

/** From a library of games. A game installed on its own is on Windows' list like any program, and nothing there says it is one. */
export const isGame = (p: Pick<ProgramEntry, 'source'>): boolean => p.source !== 'windows' && p.source !== 'store'
/** The order of a queue: as chosen, but the games last, since each may wait for the person in the window of its library. */
export const queueOrder = <T extends Pick<ProgramEntry, 'source'>>(rows: readonly T[]): T[] => [...rows.filter((r) => !isGame(r)), ...rows.filter(isGame)]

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
  /** The helper gave no traces of use: worth reading again once it is there. */
  withoutHelper?: true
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
  /** The profile of a browser: passwords, history and bookmarks are inside (D59). */
  personal?: 'przegladarka'
}

/** A folder left behind that is not measured. Only shown: what is moved or removed has to be the very thing that was measured. */
export interface Unmeasured extends Pick<Leftover, 'path' | 'why' | 'personal'> {
  /** Why, when it is about this folder alone: a full sentence. */
  error?: string
}

/** What goes on from the click to the answer: `przygotowanie` = the window of the uninstaller is not open yet, `foldery` = it has ended and what it left is looked for. */
export interface UninstallStep {
  id: string
  at: 'przygotowanie' | 'deinstalator' | 'foldery'
}

export interface UninstallResult {
  /** The program is no longer on Windows' list. */
  gone: boolean
  /** The rest happens in the window of a library of games. */
  launcher: boolean
  /** false = nobody knows whether the uninstaller has ended: only the waiting for it is over. */
  waited?: boolean
  leftovers: Leftover[]
  unmeasured?: Unmeasured[]
  /** What is not known about the folders: full sentences. */
  gaps: string[]
  /** The folders were not looked for or not measured, and `leftovers` can be asked for them again. */
  recheck?: true
  /** The person gave the looking up, so what was known before is worth more than this. */
  stopped?: true
}

/** One program of the queue; they go one after another, in the order of `queueOrder`. */
export interface QueueRow {
  id: string
  name: string
  /** Missing for a program that is not on the list. */
  source?: ProgramEntry['source']
  /** `zostal` = the program is still there after its uninstaller; `biblioteka` = nobody waited for its library to the end; `pominiety` = the queue was stopped before it. */
  state: 'czeka' | 'trwa' | 'odinstalowany' | 'zostal' | 'biblioteka' | 'blad' | 'pominiety'
  /** `trwa`: the window of its library is open, and the queue waits for the game to leave the list or for `skipInQueue`. */
  inLibrary?: true
  /** A full sentence: what went wrong, or why it was passed over. */
  error?: string
  /** `agent`: the helper was lost while its uninstaller worked, so the program may still go. */
  code?: 'agent'
  /** What it left, once it is gone. */
  result?: UninstallResult
}

export interface ProgramsApi {
  list(): Promise<Outcome<ProgramsList>>
  /** The rows of the last reading with the settings of now: after `keep` or another number of months nothing has to be read again. */
  recount(): Promise<Outcome<ProgramsList>>
  /** null takes the mark off. */
  keep(id: string, reason: KeepReason | null): Promise<Outcome>
  /** Resolves when the uninstaller and everything it opened have ended. */
  uninstall(id: string): Promise<Outcome<UninstallResult>>
  /** Ends only the waiting for the uninstaller of this program, or for what it left, also when `leftovers` asked. It closes nobody's window. */
  stopWaiting(id: string): Promise<void>
  onStep(cb: (step: UninstallStep) => void): () => void
  /** What a program left that was still listed after its uninstaller, or whose folders could not be measured. `gone`: false = it is still listed, which is cheap to ask. */
  leftovers(id: string): Promise<Outcome<UninstallResult>>
  /** Their own uninstallers, one after another; resolves when the last one has ended. One that fails or is given up does not stop the rest; one that may still be working does. */
  uninstallMany(ids: string[]): Promise<Outcome<QueueRow[]>>
  /** The one that works now is left to the person; the rest stays. */
  stopQueue(): Promise<void>
  /** On to the next one without waiting for the library of games; nothing while an uninstaller works. */
  skipInQueue(): Promise<void>
  /** Also the last one that ended, until the next begins. Empty = there was none. */
  queue(): Promise<QueueRow[]>
  onQueue(cb: (rows: QueueRow[]) => void): () => void
}
