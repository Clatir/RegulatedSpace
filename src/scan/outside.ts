/**
 * What does not come back when a folder goes: files that keep another name outside it. A file counts in every folder around
 * its main name, up to the first one that holds all its names.
 */
import type { Scan } from './scan'

/** Bytes of such files by folder; a folder without them is left out. */
export function outsideOf(s: Scan): Map<number, number> {
  const { parent, primary, alloc } = s
  const depth = (i: number): number => {
    let d = 0
    for (let k = i; k > 0; k = parent[k]!) d++
    return d
  }
  const meet = (a: number, b: number): number => {
    for (let da = depth(a), db = depth(b); a !== b; ) {
      if (da >= db) (a = parent[a]!), da--
      else (b = parent[b]!), db--
    }
    return a
  }
  const around = new Map<number, number>()
  for (let i = 0; i < s.n; i++) {
    const main = primary[i]!
    if (main >= 0 && main !== i && alloc[main]! > 0) around.set(main, meet(around.get(main) ?? parent[main]!, parent[i]!))
  }
  const out = new Map<number, number>()
  for (const [main, all] of around) for (let k = parent[main]!; k !== all; k = parent[k]!) out.set(k, (out.get(k) ?? 0) + alloc[main]!)
  return out
}
