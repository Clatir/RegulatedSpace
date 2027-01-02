/** A list of the quarantine that comes in pages, each as long as a message may be. */
import type { Outcome } from '@shared/api'
import type { BinContent } from '@shared/bin'
import { applied } from '@shared/binNews'
import type { HelperReply } from '@shared/protocol'
import type { QuarantineItem } from '@shared/quarantine'

/** A list that changes between two pages is read again so many times. */
const READS = 5
/** So long the list is followed by its differences alone. */
const WHOLE_MS = 10 * 60_000

export type Fail = { ok: false; error: string; code?: string }
export const said = (r: { error?: string; code?: string }, or: string): Fail => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })

const sentences = (gaps: unknown): string[] => (Array.isArray(gaps) ? gaps : []).filter((g): g is string => typeof g === 'string')
type Paged = Outcome<BinContent> & { version?: unknown }

/** All pages of one state. */
export async function allPages(ask: (offset: number) => Promise<HelperReply>): Promise<Outcome<BinContent>> {
  const { version: _, ...r } = await pages(ask)
  return r
}
/** `first`: the first page, when it has come already. */
async function pages(ask: (offset: number) => Promise<HelperReply>, first?: HelperReply): Promise<Paged> {
  for (let again = 0; again < READS; again++) {
    const items: QuarantineItem[] = []
    let version: unknown
    for (;;) {
      const r = first ?? (await ask(items.length))
      first = undefined
      if (!r.ok || !Array.isArray(r.items)) return said(r, 'Nie udało się odczytać kwarantanny.')
      if (items.length && r.version !== version) break
      version = r.version
      items.push(...(r.items as QuarantineItem[]))
      const total = r.total
      if (typeof total !== 'number') return { ok: false, error: 'Pomocnik nie powiedział, ile pozycji jest w kwarantannie.' }
      if (items.length >= total) return { ok: true, version, value: { items, gaps: sentences(r.gaps), ...(Array.isArray(r.gapsOf) && { gapsOf: r.gapsOf as BinContent['gapsOf'] }) } }
      if (!r.items.length) return { ok: false, error: `Pomocnik pokazał ${items.length} z ${total} pozycji kwarantanny.` }
    }
  }
  return { ok: false, error: 'Kwarantanna zmieniała się w trakcie odczytu.' }
}

/**
 * The list of the service, read whole once and from then on by what is different (`since`, docs/kontrakty.md 6). Whatever does not fit
 * is no reason to guess: then all of it is read once more. An older service passes over `since` and gives the first page, and so does one
 * that has forgotten that list: the reading goes on from there.
 *
 * The differences come from the log of the disk, which says nothing of what was done to it from outside (a repair, another system). So
 * whoever `looks` at the list, and does not only follow an operation, has it read from the disk when that was last done long ago.
 */
export function createKnown(ask: (args: { offset: number; since?: string }) => Promise<HelperReply>): (looks: boolean) => Promise<Outcome<BinContent>> {
  /** `at`: when it was last asked for without `since`. */
  let known: { version: string; items: QuarantineItem[]; at: number } | null = null
  const whole = async (at = Date.now(), first?: HelperReply): Promise<Outcome<BinContent>> => {
    const { version, ...r } = await pages((offset) => ask({ offset }), first)
    known = r.ok && typeof version === 'string' ? { version, items: r.value.items, at } : null
    return r
  }
  return async (looks) => {
    // The clock of the computer may go back.
    if (!known || (looks && Math.abs(Date.now() - known.at) >= WHOLE_MS)) return whole()
    const was = known
    const r = await ask({ offset: 0, since: was.version })
    if (!r.ok || Array.isArray(r.items)) return whole(was.at, r)
    const fits = r.since === was.version && typeof r.version === 'string' && typeof r.total === 'number' && Array.isArray(r.changed) && Array.isArray(r.gone)
    const items = fits ? applied(was.items, { changed: r.changed as QuarantineItem[], gone: r.gone as string[], total: r.total as number }) : null
    if (!items) return whole()
    known = { version: r.version as string, items, at: was.at }
    return { ok: true, value: { items, gaps: sentences(r.gaps) } }
  }
}
