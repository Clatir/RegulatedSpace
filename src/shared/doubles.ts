/** `window.rs.doubles`: files with the same content, on one disk or on several (docs/kontrakty.md 6). */
import type { KindId, Outcome } from './api'
import type { ErasedTotals, Waiting } from './bin'
import type { PutResult } from './quarantine'

/** Why a file is never chosen together with others: the user's own documents and pictures, or a file next to a program. */
export type ByHand = 'wlasne' | 'obok-programu'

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
  byHand: ByHand | null
  /** It has another name elsewhere: removing this one gives no space back. */
  shared: boolean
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
  /** Files whose content was compared; without those of `unread`. */
  compared: number
  /** Not even considered, by the reason. */
  left: LeftOut
  /** Not compared, with the reason; `total` counts also those not listed. */
  unread: { path: string; error: string }[]
  unreadTotal: number
  /** „Przerwij” ended the reading: so many files have not been read whole yet, so there may be more groups. Missing = all were. */
  unfinished?: number
  /** False = where programs are installed could not be read in full, so a file of theirs may be on the list. */
  programsKnown: boolean
  scans: { id: string; path: string; finishedAt: number }[]
}

export interface LeftOut {
  /** In the bin or in the quarantine: put away already. */
  away: number
  /** Of Windows, of programs, games and code. */
  owned: number
  /** In a folder of a cloud drive. */
  cloud: number
  /** Smaller than asked for. */
  small: number
}

export interface DoublesTaken {
  results: PutResult[]
  /** Moved, but the one that was to stay is not as it was: the copy in the quarantine may be the only one now. */
  lost: { path: string; why: string }[]
  /** „Usuń trwale”: what is gone for good; null = nothing was to be, or nothing was. */
  removed: ErasedTotals | null
  /** Why nothing was removed for good, and where everything is now. */
  notRemoved: string | null
  /** Its code: `zgoda` and `przerwane` are the person's own answers, not failures. */
  code?: string
  /** The removal for good broke off: a part may be gone, the rest lies in the quarantine. */
  unsure?: true
  /** What lies in the quarantine only because nobody answered Windows: it can be asked about again. */
  waiting?: Waiting[]
}

/** Files that are still there: with one left, a group has no doubles any more. */
export const present = (g: DoubleGroup): DoubleFile[] => g.files.filter((f) => !f.away)

/** What removing one file gives back. */
export const freedBy = (f: DoubleFile): number => (f.shared ? 0 : f.alloc)

/** What the group gives back at most. Those marked „nie ruszać” stay; without them one stays: one that would give nothing, or else the largest. */
export function gainOf(g: DoubleGroup): number {
  const here = present(g)
  const free = here.filter((f) => !f.keep)
  const all = free.reduce((s, f) => s + freedBy(f), 0)
  return free.length < here.length || here.length === 0 || here.some((f) => f.shared) ? all : all - Math.max(...here.map(freedBy))
}

/** `poczatek`: the beginnings and ends of files; `tresc`: whole files; both in bytes. `sprawdzanie`: files that are sealed before that, by their number. `zostaja` is no search: before a move, the files that stay. */
export interface DoublesProgress {
  phase: 'lista' | 'poczatek' | 'sprawdzanie' | 'tresc' | 'zostaja'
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
  /**
   * To the quarantine, or with `forGood` through it and away. A group of which nothing sure would stay is left where it is, and its
   * copies come back in `results` without an `id` and with the reason; a refusal is when nothing at all could go.
   */
  take(run: number, ids: number[], forGood: boolean): Promise<Outcome<DoublesTaken>>
}
