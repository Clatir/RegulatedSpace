/** `window.rs.clean`: what may be cleaned, how much of it there is and what stands in the way (docs/kontrakty.md 8). */
import type { Outcome } from './api'
import type { BinTotals } from './bin'
import type { CleanCategory } from './catalog/types'
import type { PutResult } from './quarantine'

export interface RunningApp {
  pid: number
  /** When the process was born, as the helper wrote it: its number may belong to another program by the time of the click. */
  born: string
  name: string
  /** The title of its window; null = it has none, so a polite request to close cannot reach it. */
  title: string | null
  /** A request to close reaches every one of them. */
  windows: number
  /** On the list of protected programs: never closed from here. */
  guarded: boolean
}

/** Why a place of a category is left alone. */
export type LeftWhy = 'nie ruszać' | 'chmura' | 'kod' | 'nieodczytane' | 'dowiązanie'

export interface CleanLeft {
  path: string
  why: LeftWhy
}

export interface CleanRow {
  category: CleanCategory
  /** What the newest scans found; null = nie wiadomo, and `why` says why. */
  bytes: number | null
  files: number
  /** Places the category would move, each one by itself. */
  places: number
  /** Left out as changed too lately. */
  tooNew: number
  /** Places left alone for another reason: the first ones, and how many there are. */
  left: CleanLeft[]
  leftCount: number
  why: string | null
  /** The owners open right now; null = could not be checked. While any is open the category is skipped. */
  running: RunningApp[] | null
}

export interface CleanList {
  rows: CleanRow[]
  /** The oldest of the scans the numbers come from; null = no scan yet. */
  scannedAt: number | null
  gaps: string[]
}

/** What the button said about a category when it was pressed. */
export interface CleanSeen extends BinTotals {
  id: string
}

export interface CleanPlace {
  scanId: string
  node: number
  path: string
  dir: boolean
  bytes: number
  files: number
}

export interface CleanDone {
  id: string
  /** Moved to the quarantine; for the tools of Windows zero. */
  moved: BinTotals
  /** What „Cofnij” puts back. */
  ids: string[]
  refused: PutResult[]
  /** Why the category was left alone or stopped half-way: a full sentence. */
  skipped: string | null
  /** Free space won by a tool of Windows, measured before and after; null = nie wiadomo or nothing of the kind. */
  freed: number | null
}

export interface CleanApi {
  list(): Promise<Outcome<CleanList>>
  places(id: string): Promise<Outcome<CleanPlace[]>>
  /** Nothing moves when any number is no longer what the button said. */
  run(seen: CleanSeen[]): Promise<Outcome<CleanDone[]>>
  /** Asks an owner of a category to close; `force` ends it and what it had not saved is lost. */
  close(app: Pick<RunningApp, 'pid' | 'born'>, force: boolean): Promise<Outcome>
}
