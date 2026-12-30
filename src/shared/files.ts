/** Moving to another disk and „only in the cloud”: what rs-agent answers and says meanwhile (docs/kontrakty.md 9). */

import type { Outcome } from './api'
import type { PutItem } from './quarantine'

/** Codes the agent adds to those of every command (src/shared/protocol.ts). */
export const MOVE_CODES = {
  /** The original changed: since the scan, or during the copying. */
  changed: 'zmienione',
  /** Another program has the file open. */
  inUse: 'uzywane'
} as const

/** Why programs, games and virtual machines do not move: their own program knows them by the old path. */
export const PROGRAM_WHY = 'To część programu albo gry. Po przeniesieniu przestałyby działać.'
export const MACHINE_WHY = 'To plik maszyny wirtualnej. Przenieś ją w programie, w którym działa: po zwykłym przeniesieniu pliku się nie uruchomi.'

/**
 * The name a copy bears until it is compared with its original (`Mover.cs`). As long as it does, it may be the only one that is
 * left, so nothing offers it, or what lies in it, for removal.
 */
export const isMovingCopy = (name: string): boolean => /^~RegulatedSpace [0-9a-f]{32}\.tmp$/i.test(name)
export const MOVING_LENGTH = 52
export const inMovingCopy = (path: string): boolean => path.split('\\').some(isMovingCopy)
export const MOVING_NOTE = 'To kopia z przenoszenia na inny dysk, które się nie skończyło. Zanim ją usuniesz, sprawdź, czy oryginał jest na swoim miejscu: ta kopia może być jedyna.'

/** `to` is the whole new path with the name; its folder has to exist, the name has to be free. */
export interface MoveStart {
  path: string
  to: string
}
export interface MoveStarted {
  moveId: string
}

export type MovePhase = 'check' | 'copy' | 'compare'
export interface MoveProgress {
  type: 'move.progress'
  moveId: string
  phase: MovePhase
  /** Bytes; `total` counts each twice, once copied and once compared, and is 0 until the check is over. */
  done: number
  total: number
}
export interface MoveDone {
  type: 'move.done'
  moveId: string
  /** Both as Windows writes them. The original is still at `path`: `q.put` of the service takes it from there. */
  path: string
  to: string
  /** The original in the file table: the number of its record and how many times that was used. */
  record: number
  seq: number
  bytes: number
  files: number
  /** A file in it has another name elsewhere on the disk, so its space does not come back. */
  shared: boolean
  /**
   * The answer of `files.measure` for the original after its last change on the way: a file written to meanwhile was copied again, so
   * the numbers from before the move are not those of what has a copy.
   */
  fresh?: PutItem
}
export interface MoveFailed {
  type: 'move.failed'
  moveId: string
  code: string
  /** For the window; says too where the original is. */
  error: string
}
export interface MoveCancelled {
  type: 'move.cancelled'
  moveId: string
  /** For the window, when a part of the copy stayed: where. */
  error?: string
}
export type MoveEvent = MoveProgress | MoveDone | MoveFailed | MoveCancelled

/** The cloud was asked to keep these only at its place; its own program frees the space, in its own time. */
export interface CloudFreed {
  freed: number
  /** Were only in the cloud before. */
  already: number
  skipped: number
  /** Files and folders that lost „Zawsze zachowuj na tym urządzeniu”. */
  unpinned: number
  /** What the freed ones take on this disk now. */
  bytes: number
  reasons: { reason: string; count: number; example: string }[]
}

// ------------------------------------------------------------------ the window (`window.rs.files`)

/** How far the move is, for the window. */
export interface Relocation {
  /** The name of what is on its way. */
  name: string
  phase: MovePhase | 'quarantine'
  done: number
  total: number
}

/** The copy is ready and compared. */
export interface Relocated {
  path: string
  to: string
  bytes: number
  files: number
  /** The space does not come back even after the quarantine is emptied: a file has another name elsewhere. */
  shared: boolean
  /** Where the original is: in the quarantine, at its place, in the quarantine with a change the copy does not have, or nobody knows. */
  original: 'bin' | 'place' | 'changed' | 'unknown'
  /** Why it is not simply in the quarantine. */
  why: string | null
}

/** A copy without its name, left by a sudden end, or because it could not be removed or its original is gone. Only a click sends it away. */
export interface LeftCopy {
  id: string
  path: string
  /** Where the original was; null = not known. */
  from: string | null
  /** null = not known. */
  bytes: number | null
  files: number | null
}

export interface FilesApi {
  /** Windows' own window for choosing a folder; null = closed without a choice. */
  pickFolder(): Promise<string | null>
  /** What to know before moving there, in sentences for the window; or why it cannot be moved there. */
  check(scanId: string, node: number, folder: string): Promise<Outcome<string[]>>
  /** A place of a scan to a folder that was picked before, under its own name. Nothing is ever overwritten. */
  move(scanId: string, node: number, folder: string): Promise<Outcome<Relocated>>
  stop(): Promise<void>
  left(): Promise<Outcome<LeftCopy[]>>
  /** To the quarantine. */
  putLeft(id: string): Promise<Outcome<void>>
  /** The move under way; null = none. */
  onProgress(cb: (p: Relocation | null) => void): () => void
  /** Leaves the content of a place only in the cloud. */
  free(scanId: string, node: number): Promise<Outcome<CloudFreed>>
}
