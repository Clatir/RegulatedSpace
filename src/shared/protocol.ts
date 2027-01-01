/** The JSON lines between the window, rs-agent.exe and rs-service.exe (docs/kontrakty.md 3). */
import type { ScanVolume } from './scanFormat'

export type HelperCode = 'nieznane' | 'argument' | 'odmowa' | 'odmowa-test' | 'zajete' | 'brak' | 'pelny' | 'zgoda' | 'blad' | 'ostrzezenie' | 'zmienione' | 'uzywane' | 'uprawnienia' | 'czesciowo' | 'trwa' | 'nie-wiadomo'

export interface HelperReply {
  re: number
  ok: boolean
  code?: HelperCode
  error?: string
  /** Nobody answered: made by the window when the agent is not there, has crashed or keeps silent. What it was doing may still go on. */
  lost?: true
  /** The command has certainly not reached the one who was to do it, so nothing has changed: said by the agent about the service, and by the window about the agent. */
  sent?: false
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
  /** The numbers of the drives it lies on; empty = a network one, or Windows does not say. */
  drives: number[]
  /** Of a network disk: `\\serwer\folder` its letter is connected to; null or missing = Windows does not say. */
  share?: string | null
  /** The server of that share is this very computer, so the same files are on an ordinary disk as well; null or missing = not known. */
  own?: boolean | null
  /** Of a share of this computer: the folder its letter shows, `D:\Filmy`; null or missing = another computer's, or not known. */
  ownFolder?: string | null
}

/** What a command takes. `id` and `cmd` are the protocol's own names: an argument called so would be lost on the way. */
export type CommandArgs = Record<string, unknown> & { id?: never; cmd?: never }

/** A disk Windows names but that does not answer (a locked one, a network one without its server): shown with the reason. */
export interface SilentVolume {
  path: string
  detail: string
  share?: string | null
  own?: boolean | null
}

/** `newer` = another account has a newer helper than this program brings: this one can neither use nor replace it. */
export type HelperInstallState = 'missing' | 'outdated' | 'ready' | 'newer' | 'error'

export interface HelperInstallStatus {
  state: HelperInstallState
  installed: string | null
  bundled: string | null
  detail: string | null
}

/** `waiting` = for the scan of another disk. `changes` = what has changed on the disk while its list of files was being read. */
export type ScanPhase = 'waiting' | 'mft' | 'changes' | 'names' | 'walk' | 'write'

export type ScanEvent =
  | { type: 'scan.progress'; scanId: string; phase: ScanPhase; done: number; total: number }
  | { type: 'scan.done'; scanId: string; file: string }
  | { type: 'scan.failed'; scanId: string; code: HelperCode; error: string }
  | { type: 'scan.cancelled'; scanId: string }

export const SERVICE_COMMANDS_010 = ['hello', 'scan.start', 'scan.cancel', 'scan.release'] as const
