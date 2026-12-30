/** A list of the quarantine that comes in pages, each as long as a message may be. */
import type { Outcome } from '@shared/api'
import type { BinContent } from '@shared/bin'
import type { HelperReply } from '@shared/protocol'
import type { QuarantineItem } from '@shared/quarantine'

/** A list that changes between two pages is read again so many times. */
const READS = 5

export type Fail = { ok: false; error: string; code?: string }
export const said = (r: { error?: string; code?: string }, or: string): Fail => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })

/** All pages of one state. */
export async function allPages(ask: (offset: number) => Promise<HelperReply>): Promise<Outcome<BinContent>> {
  for (let again = 0; again < READS; again++) {
    const items: QuarantineItem[] = []
    let version: unknown
    for (;;) {
      const r = await ask(items.length)
      if (!r.ok || !Array.isArray(r.items)) return said(r, 'Nie udało się odczytać kwarantanny.')
      if (items.length && r.version !== version) break
      version = r.version
      items.push(...(r.items as QuarantineItem[]))
      const total = r.total
      if (typeof total !== 'number') return { ok: false, error: 'Pomocnik nie powiedział, ile pozycji jest w kwarantannie.' }
      if (items.length >= total) return { ok: true, value: { items, gaps: (Array.isArray(r.gaps) ? r.gaps : []).filter((g): g is string => typeof g === 'string'), ...(Array.isArray(r.gapsOf) && { gapsOf: r.gapsOf as BinContent['gapsOf'] }) } }
      if (!r.items.length) return { ok: false, error: `Pomocnik pokazał ${items.length} z ${total} pozycji kwarantanny.` }
    }
  }
  return { ok: false, error: 'Kwarantanna zmieniała się w trakcie odczytu.' }
}
