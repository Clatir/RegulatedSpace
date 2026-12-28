/** What came and what went between two scans of the same disk (D14, D39). Matched by path, as the user sees it. */
import type { GrowthRow } from '@shared/api'
import { F } from '@shared/scanFormat'
import { nameOf, pathOf, type Scan } from './scan'
import { childrenOf, fold, type Tree } from './tree'

export interface Side {
  s: Scan
  t: Tree
}

/** Below this a change is not worth a row of its own. */
export const ROW_FROM = 1024 * 1024
export const MAX_ROWS = 1000

export function compareScans(older: Side, newer: Side): { files: number; rows: GrowthRow[] } {
  const a = older
  const b = newer
  /** The node of the older scan at the same path, −1 = not there. */
  const was = new Int32Array(b.s.n).fill(-1)
  /** Children of an older folder that the newer one does not have, by the newer folder. */
  const gone = new Map<number, number[]>()
  /** The sum of all changes below, without + and − cancelling out. */
  const gross = new Float64Array(b.s.n)
  /** A folder that one of the scans could not read: what it says about the inside is no news about the disk. */
  const unread = (i: number): boolean => was[i]! >= 0 && ((b.s.flags[i]! | a.s.flags[was[i]!]!) & F.DENIED) !== 0
  was[0] = 0
  for (let k = 0; k < b.s.n; k++) {
    const i = b.t.order[k]!
    const w = was[i]!
    if (w < 0 || !(b.s.flags[i]! & F.DIR) || unread(i)) continue
    /** A scan of a living disk may have seen one name twice, so a name has a list. */
    const old = new Map<string, number[]>()
    for (const c of childrenOf(a.t, w)) {
      const name = nameOf(a.s, c)
      const same = old.get(name)
      if (same) same.push(c)
      else old.set(name, [c])
    }
    const pair = (name: string, c: number): boolean => {
      const same = old.get(name)
      const at = same?.findIndex((m) => sameSort(a, m, b, c)) ?? -1
      if (at < 0) return false
      was[c] = same!.splice(at, 1)[0]!
      if (!same!.length) old.delete(name)
      return true
    }
    const unmatched: number[] = []
    for (const c of childrenOf(b.t, i)) {
      if (!pair(nameOf(b.s, c), c)) unmatched.push(c)
    }
    // A rename that only changes letter case is the same file for Windows.
    if (unmatched.length && old.size) {
      const folded = new Map<string, string>()
      for (const name of old.keys()) folded.set(fold(name), name)
      for (const c of unmatched) {
        const name = folded.get(fold(nameOf(b.s, c)))
        if (name !== undefined) pair(name, c)
      }
    }
    if (old.size) gone.set(i, [...old.values()].flat())
  }
  for (let k = b.s.n - 1; k >= 0; k--) {
    const i = b.t.order[k]!
    const w = was[i]!
    if (w < 0) gross[i] = b.t.alloc[i]!
    else if (unread(i)) gross[i] = Math.abs(b.t.alloc[i]! - a.t.alloc[w]!)
    else {
      gross[i]! += Math.abs(b.s.alloc[i]! - a.s.alloc[w]!)
      for (const g of gone.get(i) ?? []) gross[i]! += a.t.alloc[g]!
    }
    if (i > 0 && was[b.s.parent[i]!]! >= 0 && !unread(b.s.parent[i]!)) gross[b.s.parent[i]!]! += gross[i]!
  }
  const files = b.t.alloc[0]! - a.t.alloc[0]!
  const change = (i: number): number => b.t.alloc[i]! - (was[i]! < 0 ? 0 : a.t.alloc[was[i]!]!)
  const newRow = (i: number, rest: number | null): GrowthRow => {
    const before = was[i]! < 0 ? 0 : a.t.alloc[was[i]!]!
    const c = rest ?? change(i)
    return { path: pathOf(b.s, i), id: i, dir: (b.s.flags[i]! & F.DIR) !== 0, before, after: b.t.alloc[i]!, change: c, state: was[i]! < 0 ? 'nowe' : c >= 0 ? 'większe' : 'mniejsze', rest: rest !== null }
  }
  const unreadRow = (i: number): GrowthRow => ({
    ...newRow(i, null),
    before: a.s.flags[was[i]!]! & F.DENIED ? null : a.t.alloc[was[i]!]!,
    after: b.s.flags[i]! & F.DENIED ? null : b.t.alloc[i]!,
    state: 'nie wiadomo'
  })
  const goneRow = (g: number): GrowthRow => ({
    path: pathOf(a.s, g),
    id: null,
    dir: (a.s.flags[g]! & F.DIR) !== 0,
    before: a.t.alloc[g]!,
    after: 0,
    change: -a.t.alloc[g]!,
    state: 'usunięte',
    rest: false
  })
  for (let from = ROW_FROM; ; from *= 4) {
    const rows: GrowthRow[] = []
    /** Rows of everything below; returns the change too small for a row, for the folder above to add to its own. */
    const left = new Float64Array(b.s.n)
    const worth = (i: number): boolean => gross[i]! >= from
    for (let k = b.s.n - 1; k >= 0; k--) {
      const i = b.t.order[k]!
      if (was[i]! < 0) continue
      if (!worth(i)) continue
      if (unread(i)) {
        rows.push(unreadRow(i))
        continue
      }
      if (!(b.s.flags[i]! & F.DIR)) {
        rows.push(newRow(i, null))
        continue
      }
      let small = b.s.alloc[i]! - a.s.alloc[was[i]!]!
      let split = false
      for (const c of childrenOf(b.t, i)) {
        if (!worth(c)) {
          small += change(c)
          continue
        }
        split = true
        if (was[c]! < 0) rows.push(newRow(c, null))
        else small += left[c]!
      }
      for (const g of gone.get(i) ?? []) {
        if (a.t.alloc[g]! < from) small -= a.t.alloc[g]!
        else {
          split = true
          rows.push(goneRow(g))
        }
      }
      if (i > 0 && Math.abs(small) < from) left[i] = small
      else if (small !== 0) rows.push(newRow(i, split ? small : null))
    }
    // Nothing worth a row at all, yet the sums differ: the disk itself is the row.
    if (rows.length === 0 && files !== 0) rows.push(newRow(0, null))
    if (rows.length <= MAX_ROWS) return { files, rows: rows.sort((x, y) => Math.abs(y.change) - Math.abs(x.change) || (x.path < y.path ? -1 : 1)) }
  }
}

/** A folder that became a file is a new thing, not a changed one. */
const sameSort = (a: Side, i: number, b: Side, k: number): boolean => ((a.s.flags[i]! ^ b.s.flags[k]!) & F.DIR) === 0
