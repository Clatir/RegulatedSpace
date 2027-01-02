/**
 * The difference between two lists of the quarantine: with thousands of things in it, a change of one would otherwise carry all of them
 * from the service to the program and from there to the window (T760).
 */
import type { Outcome } from './api'
import type { BinContent } from './bin'
import type { QuarantineItem } from './quarantine'

/** `changed`: what is new or not as it was; `total`: how many there are now, by which whoever applies it can tell that the two lists do not fit. */
export interface Difference {
  changed: QuarantineItem[]
  gone: string[]
  total: number
}

/** What `window.rs.bin.onChange` brings: all of it, or the difference to the list with the number `since`, and `rest` as it is now. */
export type BinNews = Outcome<BinContent> | (Difference & { since: number; version: number; rest: Omit<BinContent, 'items' | 'version'> })

/** One order for every list, also for things of one moment: the one of the service (QuarantineListing.cs). */
export const newestFirst = (a: QuarantineItem, b: QuarantineItem): number => b.movedAt - a.movedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** By everything either of them has, so that nobody has to remember this place when a thing gets one more property. */
function same(a: QuarantineItem, b: QuarantineItem): boolean {
  if (a === b) return true
  const keys = Object.keys(a) as (keyof QuarantineItem)[]
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
}

export function differenceOf(was: readonly QuarantineItem[], now: readonly QuarantineItem[]): Difference {
  const left = new Map(was.map((i) => [i.id, i]))
  const changed: QuarantineItem[] = []
  for (const i of now) {
    const before = left.get(i.id)
    if (!before || !same(before, i)) changed.push(i)
    left.delete(i.id)
  }
  return { changed, gone: [...left.keys()], total: now.length }
}

/** null = it is not about this list, and only reading all of it helps. */
export function applied(was: QuarantineItem[], { changed, gone, total }: Difference): QuarantineItem[] | null {
  const now = new Map(was.map((i) => [i.id, i]))
  for (const id of gone) if (!now.delete(id)) return null
  for (const i of changed) now.set(i.id, i)
  if (now.size !== total) return null
  return changed.length || gone.length ? [...now.values()].sort(newestFirst) : was
}

/**
 * For the main process: the window is told what is different from what it was sent last, and the number says what that was, so a window
 * that does not have it reads the list. `last` null = it may have nothing to compare with.
 */
export function createNews(): { whole(now: Outcome<BinContent>): Outcome<BinContent>; news(now: Outcome<BinContent>): BinNews } {
  let version = 0
  let last: BinContent | null = null
  const whole = (now: Outcome<BinContent>): Outcome<BinContent> => {
    last = now.ok ? now.value : null
    return now.ok ? { ok: true, value: { ...now.value, version: ++version } } : now
  }
  const news = (now: Outcome<BinContent>): BinNews => {
    if (!last || !now.ok) return whole(now)
    const { items, ...rest } = now.value
    const d = differenceOf(last.items, items)
    if (2 * d.changed.length > items.length) return whole(now)
    last = now.value
    return { since: version, version: ++version, ...d, rest }
  }
  return { whole, news }
}
