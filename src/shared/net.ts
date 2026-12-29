/**
 * The quarantine of network disks (docs/kontrakty.md 6). The service has no account on another computer, so the agent
 * keeps it with the rights of the user: `X:\$RegulatedSpace.Quarantine\<guid>\` on the share itself, nothing is copied.
 */
import type { PutItem, PutResult, RestoreResult } from './quarantine'

/** The ids of what lies on a network disk begin with this, so that everybody knows whom to ask about it. */
export const NET_ID = 'siec-'
export const onNetwork = (id: string): boolean => id.startsWith(NET_ID)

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

/** `net.weigh {ids}`: what a removal for good would take, read from the share now. */
export interface NetWeighed {
  files: number
  bytes: number
  /** What a message has room for; `morePaths` = how many are left out. */
  paths: string[]
  morePaths?: number
  /** Digest of what lies there: the consent is for exactly this and for nothing that came later. */
  proof: string
}

/** `net.ticket` of the service, for the consent of Windows. */
export interface NetTicketAsk extends NetWeighed {
  count: number
}

/** `net.purge {ticketId, ids}` after the consent. A code `czesciowo`: it was broken off, `files` and `bytes` are what went. */
export interface NetPurged {
  files: number
  bytes: number
  results: { id: string; code?: string; error?: string }[]
}

/** `net.restore {ids}` */
export interface NetRestoreReply {
  results: RestoreResult[]
}
