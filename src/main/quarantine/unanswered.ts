/**
 * A part of a move or of a return that got no answer (docs/kontrakty.md 6): some of it may be done, and nothing is ever sent a
 * second time, so each thing is looked for in the list and in the journal by its path and by the time.
 */
import { UNKNOWN } from '@shared/bin'
import type { HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, QuarantineItem } from '@shared/quarantine'

/** An id that no thing has: a question about it waits for its turn like any other and changes nothing. */
export const NOBODY = '0'.repeat(32)
/** A server may keep the time of a move in whole seconds. */
const ROUNDED_MS = 2000

/** When a part was sent. Somebody may set the clock of the computer meanwhile, and the other one only goes forward. */
export interface Began { at: number; tick: number }
export const began = (): Began => ({ at: Date.now(), tick: performance.now() })
export const earliest = (b: Began): number => Math.min(b.at, Date.now() - (performance.now() - b.tick)) - ROUNDED_MS

/** A refusal comes before anything is touched. Without an answer, or after a failure in the middle, some of it may be done. */
export const unanswered = (r: HelperReply): boolean => r.ok || !r.code || r.code === 'blad'
/** What nobody waits for any more may still go on, or there is nobody to ask. */
export const atWork = (r: { ok: boolean; code?: string }): boolean => !r.ok && (!r.code || r.code === 'blad' || r.code === 'zajete')

const where = 'Sprawdź to na ekranie „Kwarantanna”.'
export const putUnknown = (path: string, why: string) => ({ path, code: UNKNOWN, error: `${why} Nie wiadomo, czy ta rzecz jest już w kwarantannie, czy nadal na swoim miejscu. ${where}` })
export const backUnknown = (id: string, why: string) => ({ id, code: UNKNOWN, error: `${why} Nie wiadomo, czy ta rzecz wróciła na swoje miejsce. ${where}` })

/** Each with one of its own: what fits better is looked for first among all of them. */
function pairs<T, L>(all: readonly T[], lines: readonly L[], fits: readonly ((one: T, line: L) => boolean)[]): Map<T, L> {
  const out = new Map<T, L>()
  const free = new Set(lines)
  for (const fit of fits)
    for (const one of all) {
      if (!free.size) return out
      if (out.has(one)) continue
      for (const line of free) {
        if (!fit(one, line)) continue
        out.set(one, line)
        free.delete(line)
        break
      }
    }
  return out
}
const low = (path: string): string => path.toLowerCase()

/** Which of the things of a part lie in the quarantine. `known`: what was there before, and what came since with an answer. */
export function foundThere(part: readonly PutItem[], items: readonly QuarantineItem[], known: ReadonlySet<string>, since: Began, far: boolean): Map<PutItem, QuarantineItem> {
  const from = earliest(since)
  const fresh = items.filter((q) => !known.has(q.id) && !q.foreign && q.movedAt >= from).sort((a, b) => a.movedAt - b.movedAt)
  // A share may have two letters, and the list names one of them.
  const same = far ? (i: PutItem, q: QuarantineItem) => low(i.path.slice(2)) === low(q.path.slice(2)) : (i: PutItem, q: QuarantineItem) => low(i.path) === low(q.path)
  return pairs(part, fresh, [(i, q) => i.path === q.path, same])
}

/** Of a gap that was not there before: whether it may be about this disk. One that names no disk may be about any. */
export const aboutDisk = (gap: string, path: string): boolean => gap.includes(path.slice(0, 2)) || !/\b[A-Z]:/.test(gap)

/** „raport (przywrócone 2).txt” comes from „raport.txt” (QuarantineRules.cs, NextName). */
const MARK = / \(przywrócone(?: \d+)?\)(?=(?:\.[^.\\]*)?$)/
/** Where the things of a part came back to. `from`: from where each had been taken. */
export function foundBack(part: readonly string[], lines: readonly JournalEntry[], from: (id: string) => string | undefined, since: Began): Map<string, string> {
  const at = earliest(since)
  // The newest are first, and things of one place go back one after another.
  const back = lines.filter((e) => e.what === 'przywrocenie' && e.ok && e.path && e.at >= at).reverse()
  const was = (id: string): string => low(from(id) ?? '')
  const found = pairs(part, back, [(id, e) => was(id) === low(e.path!), (id, e) => was(id) === low(e.path!.replace(MARK, ''))])
  return new Map([...found].map(([id, e]) => [id, e.path!]))
}
