/** Installed programs, traces of their use and what they leave behind (docs/kontrakty.md 7). null = nie wiadomo. */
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
  /** Comes with Windows and can be fetched again from the Store. */
  builtIn: boolean
  /** A driver, a runtime, protection or something that works without a window: never called unused. */
  essential: 'sterownik' | 'zabezpieczenia' | 'skladnik' | 'w-tle' | null
}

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
