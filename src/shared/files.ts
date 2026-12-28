/** Moving to another disk and „only in the cloud”: what rs-agent answers and says meanwhile (docs/kontrakty.md 9). */

import type { Outcome } from './api'

/** Codes the agent adds to those of every command (src/shared/protocol.ts). */
export const MOVE_CODES = {
  /** The original changed during the copying; the copy is gone. */
  changed: 'zmienione',
  /** Another program has the file open. */
  inUse: 'uzywane'
} as const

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
}
export type MoveEvent = MoveProgress | MoveDone | MoveFailed | MoveCancelled

/** The cloud was asked to keep these only at its place; its own program frees the space, in its own time. */
export interface CloudFreed {
  freed: number
  /** Were only in the cloud before. */
  already: number
  skipped: number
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

/** The copy is ready and compared. The original lies in the quarantine, or stayed where it was and `stayed` says why. */
export interface Relocated {
  path: string
  to: string
  bytes: number
  files: number
  /** The space does not come back even after the quarantine is emptied: a file has another name elsewhere. */
  shared: boolean
  stayed: string | null
}

export interface FilesApi {
  /** Windows' own window for choosing a folder; null = closed without a choice. */
  pickFolder(): Promise<string | null>
  /** A place of a scan to a folder that was picked before, under its own name. Nothing is ever overwritten. */
  move(scanId: string, node: number, folder: string): Promise<Outcome<Relocated>>
  stop(): Promise<void>
  /** The move under way; null = none. */
  onProgress(cb: (p: Relocation | null) => void): () => void
  /** Leaves the content of a place only in the cloud. */
  free(scanId: string, node: number): Promise<Outcome<CloudFreed>>
}
