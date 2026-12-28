/** `window.rs.doubles`: files with the same content, on one disk or on several (docs/kontrakty.md 6). */
import type { KindId, Outcome } from './api'
import type { PutResult } from './quarantine'

export interface DoubleFile {
  /** Its place in the answer; „take” names files by it. */
  id: number
  scanId: string
  node: number
  path: string
  /** On the disk. */
  alloc: number
  mtime: number
  ctime: number
  kind: KindId
  keep: boolean
  /** Lies in a folder of a cloud drive: removing it there removes it from the cloud and other computers too. */
  cloud: boolean
  /** Already in the quarantine or gone. */
  away: boolean
}

/** Files whose every byte is the same; two names of one file are one file here. */
export interface DoubleGroup {
  id: number
  size: number
  files: DoubleFile[]
}

export interface DoublesFound {
  /** Grows with every search: what is chosen belongs to one answer. */
  run: number
  groups: DoubleGroup[]
  /** Files read to compare. */
  compared: number
  /** Not compared, with the reason; `total` counts also those not listed. */
  unread: { path: string; error: string }[]
  unreadTotal: number
  /** False = where programs are installed could not be read in full, so a file of theirs may be on the list. */
  programsKnown: boolean
  scans: { id: string; path: string; finishedAt: number }[]
}

/** `poczatek`: the beginnings and ends of files; `tresc`: whole files. Both in bytes. */
export interface DoublesProgress {
  phase: 'lista' | 'poczatek' | 'tresc'
  done: number
  total: number
}

export interface DoublesApi {
  find(o: { scanIds: string[]; minBytes: number }): Promise<Outcome<DoublesFound>>
  stop(): Promise<void>
  /** Under way now, for a window that has just opened. */
  progress(): Promise<DoublesProgress | null>
  onProgress(cb: (p: DoublesProgress | null) => void): () => void
  /** The last answer, while the program runs. */
  last(): Promise<DoublesFound | null>
  /** To the quarantine; refuses when not a single file of a group would stay. */
  take(run: number, ids: number[]): Promise<Outcome<PutResult[]>>
}
