/** Quarantine, tickets and the journal (docs/kontrakty.md 6). */
export const QUARANTINE_DAYS = 14

export interface QuarantineItem {
  id: string
  /** Where it came from and where it goes back to. */
  path: string
  dir: boolean
  bytes: number
  files: number
  movedAt: number
  /** 14 days have passed: ready to be removed, and waiting for the user. */
  expired: boolean
  reason: string
}

export interface PutResult {
  path: string
  id?: string
  code?: string
  error?: string
  /** The program that has it open. */
  detail?: string
}

export interface RestoreResult {
  id: string
  path?: string
  code?: string
  error?: string
}

export interface PurgeTicket {
  ticketId: string
  files: number
  bytes: number
  paths: string[]
}

export interface JournalEntry {
  id: string
  at: number
  what: 'przeniesienie' | 'przywrocenie' | 'usuniecie' | 'zmiana' | 'cofniecie' | 'odinstalowanie' | 'czyszczenie'
  /** One sentence. */
  summary: string
  path: string | null
  files: number
  bytes: number
  ok: boolean
  undo: { kind: 'kwarantanna' | 'zmiana'; id: string } | null
}
