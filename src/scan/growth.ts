/** What came and what went between two scans of the same disk (D14, D39). Matched by path, as the user sees it. */
import type { GrowthRow } from '@shared/api'
import { F } from '@shared/scanFormat'
import { nameOf, namesOf, pathOf, type Scan } from './scan'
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
  /** The node of the newer scan by the older one; made only when a file with several names asks for it. */
  let now: Int32Array | null = null
  const nowAt = (g: number): number => {
    if (!now) {
      now = new Int32Array(a.s.n).fill(-1)
      for (let i = 0; i < b.s.n; i++) if (was[i]! >= 0) now[was[i]!] = i
    }
    return now[g]!
  }
  const link = (x: Side, i: number): boolean => (x.s.flags[i]! & F.LINK) !== 0
  const main = (x: Side, i: number): number => (x.s.primary[i]! < 0 ? i : x.s.primary[i]!)
  /** A name can pass to another file, so the files themselves are compared. A walk of folders has no `seq`, and its numbers are only parts. */
  const sameFile = (g: number, i: number): boolean => {
    const [o, m] = [main(a, g), main(b, i)]
    const size = a.s.size[o] === b.s.size[m]
    if (a.s.header.source !== b.s.header.source) return size
    return a.s.record[o] === b.s.record[m] && a.s.seq[o] === b.s.seq[m] && (size || b.s.seq[m] !== 0)
  }
  const namesA = namesOf(a.s)
  const namesB = namesOf(b.s)
  const countedAt = (i: number): Pick<GrowthRow, 'counted'> => {
    const w = was[i]!
    if (b.s.flags[i]! & F.DIR) return {}
    if (w >= 0) return link(a, w) === link(b, i) ? {} : { counted: link(b, i) ? 'gdzie indziej' : 'tutaj' }
    return namesB(i).some((k) => was[k]! >= 0 && sameFile(was[k]!, i)) ? { counted: 'tutaj' } : {}
  }
  const countedGone = (g: number): Pick<GrowthRow, 'counted'> => (namesA(g).some((k) => nowAt(k) >= 0 && sameFile(g, nowAt(k))) ? { counted: 'gdzie indziej' } : {})
  const files = b.t.alloc[0]! - a.t.alloc[0]!
  const change = (i: number): number => b.t.alloc[i]! - (was[i]! < 0 ? 0 : a.t.alloc[was[i]!]!)
  const newRow = (i: number, rest: number | null): GrowthRow => {
    const before = was[i]! < 0 ? 0 : a.t.alloc[was[i]!]!
    const c = rest ?? change(i)
    return { path: pathOf(b.s, i), id: i, dir: (b.s.flags[i]! & F.DIR) !== 0, before, after: b.t.alloc[i]!, change: c, state: was[i]! < 0 ? 'nowe' : c >= 0 ? 'większe' : 'mniejsze', rest: rest !== null, ...countedAt(i) }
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
    rest: false,
    ...countedGone(g)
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
