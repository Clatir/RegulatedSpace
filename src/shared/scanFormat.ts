/** The scan result file RSSCAN01 (docs/kontrakty.md 2) and the account rows of the disk's balance (docs/kontrakty.md 1). */
export const SCAN_MAGIC = 'RSSCAN01'

export const F = {
  DIR: 1,
  REPARSE: 2,
  SPARSE: 4,
  COMPRESSED: 8,
  WOF: 16,
  ENCRYPTED: 32,
  SYSTEM: 64,
  HIDDEN: 128,
  CLOUD: 256,
  RECALL: 512,
  LINK: 1024,
  MULTI: 2048,
  STREAMS: 4096,
  RESIDENT: 8192,
  ORPHAN: 16384,
  DENIED: 32768,
  PINNED: 65536,
  UNPINNED: 131072,
  SURROGATE: 262144,
  READONLY: 524288
} as const

export type AccountId = 'mft' | 'logfile' | 'bitmap' | 'badclusters' | 'indexes' | 'usn' | 'txf' | 'deleted' | 'metadata' | 'reserved'

/** `link` = what stands there really lies elsewhere on the server: not entered, so that nothing is counted twice. The scan is complete all the same. */
export type SkipReason = 'denied' | 'damaged' | 'busy' | 'changed' | 'offline' | 'too-many' | 'link'

export interface ScanAccount {
  id: AccountId
  bytes: number
  count: number
}

export interface ScanSkip {
  path: string
  reason: SkipReason
  detail: string
}

/**
 * Two scans belong to one disk by its serial number and its place: a disk copied onto a new one carries the same number, and
 * both may stand in the computer. A network folder has only its path.
 */
export const diskKey = (v: { serial: string; path: string; kind: string }): string => (v.kind === 'internal' ? `${v.serial} ` : '') + v.path.toLowerCase()

export interface ScanVolume {
  /** `C`, or null for a network folder without a letter. */
  letter: string | null
  /** `C:\` or `\\serwer\folder\`, always with the ending backslash. */
  path: string
  label: string
  fs: string
  serial: string
  clusterBytes: number
  totalBytes: number
  kind: 'internal' | 'network'
  /** The volume Windows starts from. */
  system: boolean
  /** As `serverLinks` of the header, for the pages: they get the disk and not the header. */
  serverLinks?: 'unknown'
}

export interface ScanHeader {
  format: 1
  source: 'mft' | 'walk'
  /** ms UTC */
  startedAt: number
  finishedAt: number
  volume: ScanVolume
  /** Used = size − free of GetDiskFreeSpaceEx, read just before the scan and just after it. */
  windows: { usedBefore: number; usedAfter: number; freeAfter: number }
  /** Bytes marked as used in $Bitmap at the end of the scan; null when the volume was walked. */
  bitmapUsed: number | null
  accounts: ScanAccount[]
  skipped: ScanSkip[]
  /** Windows updates the last access time on this computer; null = not known. */
  lastAccessOn: boolean | null
  /** The server of a network disk does not tell where its folders really lie, so what a shortcut of its own leads to may be counted here once more. */
  serverLinks?: 'unknown'
}

/** The columns after the header, in the file's order. */
export const SCAN_COLUMNS = [
  ['alloc', 8],
  ['size', 8],
  ['parent', 4],
  ['primary', 4],
  ['record', 4],
  ['nameAt', 4],
  ['flags', 4],
  ['mtime', 4],
  ['atime', 4],
  ['ctime', 4],
  ['seq', 2],
  ['nameLen', 1]
] as const
