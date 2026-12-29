/**
 * The quarantine of network disks (docs/kontrakty.md 6). The service has no account on another computer, so the agent
 * keeps it with the rights of the user: `X:\$RegulatedSpace.Quarantine.siec\<guid>\` on the share itself, nothing is copied.
 */
import type { PutItem, PutResult, QuarantineItem, RestoreResult } from './quarantine'

/** The ids of what lies on a network disk begin with this, so that everybody knows whom to ask about it. */
export const NET_ID = 'siec-'
export const onNetwork = (id: string): boolean => id.startsWith(NET_ID)

/** Bins of Windows, Synology, QNAP, Samba and macOS, then snapshots, thumbnails and notes. The same list as in helper/src/Common/NetRules.cs, which refuses them. */
export const SERVER_BINS = ['$recycle.bin', '#recycle', '@recycle', '.recycle', '.trashes', 'network trash folder']
export const SERVER_DATA = ['system volume information', '#snapshot', '.snapshot', '.snapshots', '~snapshot', '@recently-snapshot', '.zfs', '@eadir', '@tmp', '@sharebin', 'lost+found', 'temporary items']
const OF_SERVER = new Map<string, 'kosz' | 'dane'>([...SERVER_BINS.map((n) => [n, 'kosz'] as const), ...SERVER_DATA.map((n) => [n, 'dane'] as const)])

/** What the server of a network disk keeps for itself, in the root or in any folder: its bin, or its copies and notes. The agent refuses it. */
export const serverFolder = (name: string): 'kosz' | 'dane' | null => {
  const low = name.toLowerCase()
  // The number of the user follows.
  return OF_SERVER.get(low) ?? (low.startsWith('.trash-') ? 'kosz' : null)
}
/** The same of a whole path, in words. */
export function serverWords(path: string): string | null {
  const what = path.split('\\').map(serverFolder).find(Boolean)
  if (!what) return null
  return what === 'kosz' ? 'To Kosz serwera, który udostępnia ten dysk. Opróżnia się go na tamtym komputerze.' : 'To kopie albo dane serwera, który udostępnia ten dysk. Zarządza nimi on sam.'
}

/** `net.list {offset}` */
export interface NetListReply {
  items: QuarantineItem[]
  total: number
  version: string
  gaps: string[]
  /** Which disk each of `gaps` is about; `others` = it only says that somebody else has things there, so all of this account's are on the list. */
  gapsOf: { share: string; text: string; others?: true }[]
}

/** `net.put` */
export interface NetPut {
  items: PutItem[]
  reason: string
  /** Paths of „nie ruszać”. */
  keep: string[]
}
export interface NetPutReply {
  results: PutResult[]
}

/** The word of the agent about such a server (`UnsureNote` in NetPurge.cs), also where a scan has found it out. */
export const LINKS_UNKNOWN = 'Nie wiadomo, czy są tu skróty serwera do innych miejsc.'
/** Of a place on a network disk in `files.measure`: said when its server does not tell where its folders really lie. */
export interface NetMeasured {
  note?: string
}

/** `net.weigh {ids}`: what a removal for good would take, read from the share now. */
export interface NetWeighed {
  files: number
  bytes: number
  /** What a message has room for; `morePaths` = how many are left out. */
  paths: string[]
  morePaths?: number
  /** Digest of what lies there: the consent is for exactly this and for nothing that came later. */
  proof: string
  /** What the person should know before the answer: the server has a bin of its own, so the space may not come back. */
  note?: string
}

/** `net.ticket` of the service, for the consent of Windows. */
export interface NetTicketAsk extends Omit<NetWeighed, 'note'> {
  count: number
}

/** `net.purge {ticketId, ids}` after the consent. A code `czesciowo`: it was broken off, `files` and `bytes` are what went. */
export interface NetPurged {
  files: number
  bytes: number
  results: { id: string; code?: string; error?: string }[]
  /** As in `NetWeighed`, of what did go. */
  note?: string
}

/** `net.restore`. `expect`: where the person was told each of `ids` goes, compared below the letter of the disk; null = not compared. Another place by now: `zmienione`, and the thing stays. */
export interface NetRestore {
  ids: string[]
  expect?: (string | null)[]
}
export interface NetRestoreReply {
  results: RestoreResult[]
}
