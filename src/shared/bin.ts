/** `window.rs.bin`: the quarantine, permanent removal and the journal (docs/kontrakty.md 6). */
import type { Outcome, Page } from './api'
import type { BinNews } from './binNews'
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
/** What a removal for good left in the quarantine, and why; `code` = `przerwane` when „Przerwij” came before its turn. */
export interface LeftBehind {
  id: string
  path: string
  error: string
  code?: string
}
/** `left`: what is still in the quarantine after a removal that went on without it. */
export interface Purged extends RemovedTotals {
  left: LeftBehind[]
}
/** `now`: what was counted, when it is not what the window said (`zmienione`); `left`: what would stay, or has stayed. */
export type Purging = { ok: true; value: Purged } | { ok: false; error: string; code?: string; now?: BinTotals; left?: LeftBehind[] }

/** `places`: the things themselves, so that an empty folder counts too. */
export interface ErasedTotals extends RemovedTotals {
  places: number
}
/** What „Usuń trwale” did: removed for good, and what stayed with the reason; one with an `id` stayed in the quarantine, the others at their place. */
export interface Erased {
  removed: ErasedTotals
  refused: PutResult[]
}
/** A thing that was moved to be removed for good and now lies in the quarantine whole. */
export type Waiting = Pick<QuarantineItem, 'id' | 'path' | 'files' | 'bytes' | 'shared'>
/**
 * `stayed`: when only a part was removed (`czesciowo`) or may have been (`unsure`), the paths that never left their place. `waiting`: nothing was removed, and
 * these lie in the quarantine: the person says whether to ask Windows once more or to put them back. `unsure`: a part may be gone, and
 * the quarantine itself says what is left.
 * `nowhere`: what nobody knows the place of (`UNKNOWN`), whatever the code; no screen offers it again with the size it had. `unasked`:
 * those of them that nobody was asked to remove, so they have not gone.
 */
export type Erasure = { ok: true; value: Erased } | { ok: false; error: string; code?: string; stayed?: string[]; nowhere?: string[]; unasked?: string[]; waiting?: Waiting[]; unsure?: true }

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
  /** In the window: which list this is, for a difference to it. */
  version?: number
}

/**
 * What is under way: `done` things of `total`. In a consent (`pozwolenie` to move, `zgoda` to remove) nothing can be counted or stopped.
 * A removal for good: `liczenie`, `zgoda`, then `kolejka` (another operation has the quarantine), `sprawdzanie` and `usuwanie`.
 */
export interface BinProgress {
  what: 'przeniesienie' | 'przywrocenie' | 'pozwolenie' | 'liczenie' | 'zgoda' | 'kolejka' | 'sprawdzanie' | 'usuwanie'
  done: number
  total: number
  /** Of a removal: one folder may hold more files than all the other things together. */
  files?: { done: number; total: number }
  /** On a network disk, where nothing can be counted or stopped either. */
  far?: true
  /** What the person should know before the answer to the consent. */
  note?: string
}

/** One consent for a move is about so many things at most, and about fewer when their folders do not fit into its text. */
export const ALLOWED = 2000
/** The code of what „Przerwij” left alone. */
export const STOPPED = 'przerwane'
/** The code of a consent that nobody answered: Windows closes its window after two minutes, and it is not a „Nie”. */
export const UNANSWERED = 'bez-odpowiedzi'
/** The code of a thing whose part got no answer while the quarantine cannot be read: it has neither moved nor stayed, nobody knows (`error`). */
export const UNKNOWN = 'nie-wiadomo'
/** Each of `nowhere` as the answer about one thing, so that every screen lists them alike; with `unsure` it may have been removed already, unless it is one of `unasked`. */
export const nowhereOf = ({ nowhere = [], unasked = [], unsure }: { nowhere?: readonly string[] | undefined; unasked?: readonly string[] | undefined; unsure?: true | undefined }): PutResult[] => {
  const safe = new Set(unasked)
  return nowhere.map((path) => ({ path, code: UNKNOWN, error: `Sprawdź na ekranie „Kwarantanna”, czy to tam leży.${unsure && !safe.has(path) ? ' Jeśli nie, mogło już zostać usunięte na stałe.' : ''}` }))
}
/** The code of a thing that a removal for good left in the quarantine, with the reason. */
export const LEFT = 'zostalo'
/** The code of a removal that has something to say before Windows asks (`error`): asked for again with it as the `note`, the removal goes on. */
export const NOTED = 'uwaga'

export interface BinApi {
  /** The content of every disk's quarantine, newest first. */
  list(): Promise<Outcome<BinContent>>
  /** With what was read after the change, or only what is different from the list the window has. */
  onChange(cb: (now: BinNews) => void): () => void
  /** Moves places of a scan; one refused does not stop the others. */
  put(scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>>
  /** Moves folders the program itself has just measured (what an uninstalled program left). */
  putMeasured(items: PutItem[], reason: string): Promise<Outcome<PutResult[]>>
  /** `expect`: the places the person was shown, in the order of the ids: a thing of a network disk that would go elsewhere by now stays (`zmienione`). null = not said. */
  restore(ids: string[], expect?: readonly (string | null)[]): Promise<Outcome<RestoreResult[]>>
  /** Removes for good, after Windows' consent; `seen` is what the window said, with the `note` of an answer `uwaga`: anything else is refused, with what is there `now`. */
  purge(ids: string[], seen: RemovedTotals): Promise<Purging>
  /** „Usuń trwale” without a stay in the quarantine. After a „Nie” everything goes back; what nobody has said „Nie” to waits in the quarantine. */
  erase(scanId: string, nodes: number[], seen: BinTotals): Promise<Erasure>
  /** The same for folders the program itself has just measured. */
  eraseMeasured(items: PutItem[], reason: string): Promise<Erasure>
  /** null = nothing is going on any more. */
  onProgress(cb: (p: BinProgress | null) => void): () => void
  /** What has been moved or removed stays so; the rest stays where it is. */
  stop(): Promise<void>
  /** `gap`: which entries are missing and why, when only one of the two journals (docs/kontrakty.md 10) could be read. */
  journal(o: { offset: number; limit: number }): Promise<Outcome<Page<JournalEntry> & { gap?: string }>>
}
