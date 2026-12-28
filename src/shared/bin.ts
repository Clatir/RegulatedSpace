/** `window.rs.bin`: the quarantine, permanent removal and the journal (docs/kontrakty.md 6). */
import type { Outcome, Page } from './api'
import type { JournalEntry, PutResult, QuarantineItem, RestoreResult } from './quarantine'

export interface BinTotals {
  files: number
  bytes: number
}

export interface BinApi {
  /** The content of every disk's quarantine, newest first. */
  list(): Promise<Outcome<QuarantineItem[]>>
  onChange(cb: () => void): () => void
  /** Moves places of a scan; one refused does not stop the others. */
  put(scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>>
  /** Moves folders the program itself has just measured (what an uninstalled program left). */
  putMeasured(items: { path: string; record: number; seq: number; bytes: number; files: number }[], reason: string): Promise<Outcome<PutResult[]>>
  restore(ids: string[]): Promise<Outcome<RestoreResult[]>>
  /** Removes for good, after Windows' consent; `seen` is what the button said, anything else is refused. */
  purge(ids: string[], seen: BinTotals): Promise<Outcome<BinTotals>>
  /** „Usuń trwale” without a stay in the quarantine; without the consent everything goes back. */
  erase(scanId: string, nodes: number[], seen: BinTotals): Promise<Outcome<{ removed: BinTotals; refused: PutResult[] }>>
  journal(o: { offset: number; limit: number }): Promise<Outcome<Page<JournalEntry>>>
}
