/** The JSON lines between the window, rs-agent.exe and rs-service.exe (docs/kontrakty.md 3). */
import type { ScanVolume } from './scanFormat'

export type HelperCode = 'nieznane' | 'argument' | 'odmowa' | 'odmowa-test' | 'zajete' | 'brak' | 'zgoda' | 'blad' | 'ostrzezenie' | 'zmienione' | 'uzywane'

export interface HelperReply {
  re: number
  ok: boolean
  code?: HelperCode
  error?: string
  [key: string]: unknown
}

export interface HelperEvent {
  type: string
  [key: string]: unknown
}

/** A disk the program can scan; `usedBytes` as Windows counts it (size − free). */
export interface VolumeInfo extends ScanVolume {
  usedBytes: number
  freeBytes: number
  /** NTFS on an internal disk: the full scan of the file table. Anything else is walked folder by folder. */
  method: 'mft' | 'walk'
}

/** A disk Windows names but that does not answer (a locked one, a network one without its server): shown with the reason. */
export interface SilentVolume {
  path: string
  detail: string
}

export type HelperInstallState = 'missing' | 'outdated' | 'ready' | 'error'

export interface HelperInstallStatus {
  state: HelperInstallState
  installed: string | null
  bundled: string | null
  detail: string | null
}

export type ScanPhase = 'mft' | 'names' | 'walk' | 'write'

export type ScanEvent =
  | { type: 'scan.progress'; scanId: string; phase: ScanPhase; done: number; total: number }
  | { type: 'scan.done'; scanId: string; file: string }
  | { type: 'scan.failed'; scanId: string; code: HelperCode; error: string }
  | { type: 'scan.cancelled'; scanId: string }

export const SERVICE_COMMANDS_010 = ['hello', 'scan.start', 'scan.cancel', 'scan.release'] as const
