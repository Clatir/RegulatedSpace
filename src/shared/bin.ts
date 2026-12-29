/** `window.rs.bin`: the quarantine, permanent removal and the journal (docs/kontrakty.md 6). */
import type { Outcome, Page } from './api'
import type { JournalEntry, PutItem, PutResult, QuarantineItem, RestoreResult } from './quarantine'

/** A place that is no longer where the scans made before `movedAt` saw it. */
export interface AwayPlace {
  path: string
  movedAt: number
  /** Removed for good; otherwise it lies in the quarantine. */
  gone: boolean
  /** Its disk (`diskKey`): a letter may stand for another one later. None = not known, so the path alone decides. */
  disk?: string
}

export interface BinTotals {
  files: number
  bytes: number
}

/** `note`: what is to be known of a removal from a network disk, whose server may keep a copy in a bin of its own. */
export interface RemovedTotals extends BinTotals {
  note?: string
}
/** `places`: the things themselves, so that an empty folder counts too. */
export interface ErasedTotals extends RemovedTotals {
  places: number
}
/** What „Usuń trwale” did: removed for good, and what stayed with the reason. */
export interface Erased {
  removed: ErasedTotals
  refused: PutResult[]
}
/** `stayed`: when only a part was removed (`czesciowo`), the paths that never left their place. */
export type Erasure = { ok: true; value: Erased } | { ok: false; error: string; code?: string; stayed?: string[] }

export interface BinContent {
  items: QuarantineItem[]
  /** What lies there and cannot be shown, one sentence each. */
  gaps: string[]
  /** Those of `gaps` that are about network disks: the helper has nothing to do with them. */
  netGaps?: string[]
  /** Those of `netGaps` whose disk is known: the others may be about any. */
  gapsOf?: { share: string; text: string; others?: true }[]
  /** Why nothing of the disks of this computer could be read; `gaps` says so as well. */
  unread?: string
}

/** What is under way: `done` things of `total`; in a consent (`pozwolenie` to move, `zgoda` to remove) and in a removal from a network disk (`usuwanie`) nothing can be counted or stopped. */
export interface BinProgress {
  what: 'przeniesienie' | 'przywrocenie' | 'pozwolenie' | 'zgoda' | 'usuwanie'
  done: number
  total: number
  /** What the person should know before the answer to the consent. */
  note?: string
}

/** The code of what „Przerwij” left alone. */
export const STOPPED = 'przerwane'
/** The code of a removal that has something to say before Windows asks (`error`): asked for again with it as the `note`, the removal goes on. */
export const NOTED = 'uwaga'

export interface BinApi {
  /** The content of every disk's quarantine, newest first. */
  list(): Promise<Outcome<BinContent>>
  onChange(cb: () => void): () => void
  /** Moves places of a scan; one refused does not stop the others. */
  put(scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>>
  /** Moves folders the program itself has just measured (what an uninstalled program left). */
  putMeasured(items: PutItem[], reason: string): Promise<Outcome<PutResult[]>>
  /** `expect`: the places the person was shown, in the order of the ids: a thing of a network disk that would go elsewhere by now stays (`zmienione`). null = not said. */
  restore(ids: string[], expect?: readonly (string | null)[]): Promise<Outcome<RestoreResult[]>>
  /** Removes for good, after Windows' consent; `seen` is what the window said, with the `note` of an answer `uwaga`: anything else is refused. */
  purge(ids: string[], seen: RemovedTotals): Promise<Outcome<RemovedTotals>>
  /** „Usuń trwale” without a stay in the quarantine; without the consent everything goes back. */
  erase(scanId: string, nodes: number[], seen: BinTotals): Promise<Erasure>
  /** The same for folders the program itself has just measured. */
  eraseMeasured(items: PutItem[], reason: string): Promise<Erasure>
  /** null = nothing is going on any more. */
  onProgress(cb: (p: BinProgress | null) => void): () => void
  /** What has been moved stays moved; the rest stays where it is. */
  stop(): Promise<void>
  /** `gap`: which entries are missing and why, when only one of the two journals (docs/kontrakty.md 10) could be read. */
  journal(o: { offset: number; limit: number }): Promise<Outcome<Page<JournalEntry> & { gap?: string }>>
}
