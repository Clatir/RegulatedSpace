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
  was[0] = 0
  for (let k = 0; k < b.s.n; k++) {
    const i = b.t.order[k]!
    const w = was[i]!
    if (w < 0 || !(b.s.flags[i]! & F.DIR)) continue
    const old = new Map<string, number>()
    for (const c of childrenOf(a.t, w)) old.set(nameOf(a.s, c), c)
    const unmatched: number[] = []
    for (const c of childrenOf(b.t, i)) {
      const name = nameOf(b.s, c)
      const m = old.get(name)
      if (m === undefined) unmatched.push(c)
      else if (sameSort(a, m, b, c)) {
        was[c] = m
        old.delete(name)
      }
    }
    // A rename that only changes letter case is the same file for Windows.
    if (unmatched.length && old.size) {
      const folded = new Map<string, string>()
      for (const name of old.keys()) folded.set(fold(name), name)
      for (const c of unmatched) {
        const name = folded.get(fold(nameOf(b.s, c)))
        const m = name === undefined ? undefined : old.get(name)
        if (m !== undefined && sameSort(a, m, b, c)) {
          was[c] = m
          old.delete(name!)
        }
      }
    }
    if (old.size) gone.set(i, [...old.values()])
  }
  for (let k = b.s.n - 1; k >= 0; k--) {
    const i = b.t.order[k]!
    const w = was[i]!
    if (w < 0) gross[i] = b.t.alloc[i]!
    else {
      gross[i]! += Math.abs(b.s.alloc[i]! - a.s.alloc[w]!)
      for (const g of gone.get(i) ?? []) gross[i]! += a.t.alloc[g]!
    }
    if (i > 0 && was[b.s.parent[i]!]! >= 0) gross[b.s.parent[i]!]! += gross[i]!
  }
  const files = b.t.alloc[0]! - a.t.alloc[0]!
  const change = (i: number): number => b.t.alloc[i]! - (was[i]! < 0 ? 0 : a.t.alloc[was[i]!]!)
  const newRow = (i: number, rest: number | null): GrowthRow => {
    const before = was[i]! < 0 ? 0 : a.t.alloc[was[i]!]!
    const c = rest ?? change(i)
    return { path: pathOf(b.s, i), id: i, dir: (b.s.flags[i]! & F.DIR) !== 0, before, after: b.t.alloc[i]!, change: c, state: was[i]! < 0 ? 'nowe' : c >= 0 ? 'większe' : 'mniejsze', rest: rest !== null }
  }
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
