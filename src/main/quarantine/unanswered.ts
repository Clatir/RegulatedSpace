/**
 * A part of a move or of a return that got no answer (docs/kontrakty.md 6): some of it may be done, and nothing is ever sent a
 * second time, so each thing is looked for in the list and in the journal by its path and by the time.
 */
import { UNKNOWN } from '@shared/bin'
import type { HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, QuarantineItem } from '@shared/quarantine'
import { sameShare } from '@shared/shares'

/** An id that no thing has: a question about it waits for its turn like any other and changes nothing. */
export const NOBODY = '0'.repeat(32)
/**
 * A server may keep the time of a move in whole seconds. The clock the service reads moves in steps of 16 ms, and that of the window
 * follows it by its own count between two looks a minute apart, so it may run a little ahead while Windows slows the clock down.
 */
const ROUNDED_MS = 2000
const AHEAD_MS = 100

/** When a part was sent. Somebody may set the clock of the computer meanwhile, and the other one only goes forward. */
export interface Began { at: number; tick: number }
export const began = (): Began => ({ at: Date.now(), tick: performance.now() })
export const earliest = (b: Began, far = false): number => Math.min(b.at, Date.now() - (performance.now() - b.tick)) - (far ? ROUNDED_MS : AHEAD_MS)

/** A refusal comes before anything is touched, and what was never sent touches nothing. Without an answer, or after a failure in the middle, some of it may be done. */
export const unanswered = (r: HelperReply): boolean => r.sent !== false && (r.ok || !r.code || r.code === 'blad')
/** What nobody waits for any more may still go on, or there is nobody to ask. */
export const atWork = (r: { ok: boolean; code?: string }): boolean => !r.ok && (!r.code || r.code === 'blad' || r.code === 'zajete')

const where = 'Sprawdź to na ekranie „Kwarantanna”.'
export const putUnknown = (path: string, why: string) => ({ path, code: UNKNOWN, error: `${why} Nie wiadomo, czy ta rzecz jest już w kwarantannie, czy nadal na swoim miejscu. ${where}` })
export const backUnknown = (id: string, why: string) => ({ id, code: UNKNOWN, error: `${why} Nie wiadomo, czy ta rzecz wróciła na swoje miejsce. ${where}` })

/** What the two have to have in common, and what else has to agree. */
interface Fit<T, L> { one(x: T): string; line(x: L): string; also?: ((one: T, line: L) => boolean) | undefined }
/** Each with one of its own: what fits better is looked for first among all of them. */
function pairs<T, L>(all: readonly T[], lines: readonly L[], fits: readonly Fit<T, L>[]): Map<T, L> {
  const out = new Map<T, L>()
  let free = [...lines]
  for (const fit of fits) {
    const by = new Map<string, L[]>()
    for (const line of free) {
      const key = fit.line(line)
      const same = by.get(key)
      if (same) same.push(line)
      else by.set(key, [line])
    }
    for (const one of all) {
      const same = out.has(one) ? undefined : by.get(fit.one(one))
      const at = same?.findIndex((line) => fit.also?.(one, line) ?? true) ?? -1
      if (at >= 0) out.set(one, same!.splice(at, 1)[0]!)
    }
    free = [...by.values()].flat()
  }
  return out
}
const low = (path: string): string => path.toLowerCase()

/**
 * Which of the things of a part lie in the quarantine. `known`: what was there before, and what came since with an answer.
 * `shareAt`: of network disks, what a letter stands for; none = they are disks of this computer.
 */
export function foundThere(part: readonly PutItem[], items: readonly QuarantineItem[], known: ReadonlySet<string>, since: Began, shareAt?: (path: string) => string): Map<PutItem, QuarantineItem> {
  const from = earliest(since, !!shareAt)
  const fresh = items.filter((q) => !known.has(q.id) && !q.foreign && q.movedAt >= from).sort((a, b) => a.movedAt - b.movedAt)
  // A share may have two letters, and the list names one of them; one path may be on two shares.
  const also = shareAt && ((i: PutItem, q: QuarantineItem) => sameShare(shareAt(i.path), q.share ?? shareAt(q.path)))
  const tail = (path: string): string => low(shareAt ? path.slice(2) : path)
  return pairs(part, fresh, [{ one: (i) => i.path, line: (q) => q.path, also }, { one: (i) => tail(i.path), line: (q) => tail(q.path), also }])
}

/** Of a gap that was not there before: whether it may be about this disk. One that names no disk may be about any. */
export const aboutDisk = (gap: string, path: string): boolean => gap.includes(path.slice(0, 2)) || !/\b[A-Z]:/.test(gap)

/** „raport (przywrócone 2).txt” comes from „raport.txt” (QuarantineRules.cs, NextName). */
const MARK = / \(przywrócone(?: \d+)?\)(?=(?:\.[^.\\]*)?$)/
/**
 * Where the things of a part came back to, by the number of the thing, and from a helper that does not write it down, by its path.
 * `from`: from where each had been taken; `done`: where those of the parts before came back to.
 */
export function foundBack(part: readonly string[], lines: readonly JournalEntry[], from: (id: string) => string | undefined, since: Began, done: readonly string[]): Map<string, string> {
  const at = earliest(since)
  // The newest are first, and things of one place go back one after another.
  const back = lines.filter((e) => e.what === 'przywrocenie' && e.ok && e.path && e.at >= at).reverse()
  const own = new Map(back.flatMap((e) => (e.item ? [[e.item, e.path!] as const] : [])))
  const taken = new Set(done.map(low))
  const was = (id: string): string => low(from(id) ?? '')
  const found = pairs(
    part.filter((id) => !own.has(id)),
    back.filter((e) => !e.item && !taken.has(low(e.path!))),
    [{ one: was, line: (e) => low(e.path!) }, { one: was, line: (e) => low(e.path!.replace(MARK, '')) }]
  )
  return new Map([...part.flatMap((id) => (own.has(id) ? [[id, own.get(id)!] as const] : [])), ...[...found].map(([id, e]) => [id, e.path!] as const)])
}
