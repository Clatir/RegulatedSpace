/** The sums of a scan: every number a screen shows is taken from here (docs/kontrakty.md 4, RS-3). */
import { F } from '@shared/scanFormat'
import { BadScan, nameOf, type Scan } from './scan'

export interface Tree {
  /** The children of node i: childIds[childStart[i] … childStart[i + 1]). */
  childStart: Uint32Array
  childIds: Uint32Array
  /** Every node, a folder always before what it holds. */
  order: Uint32Array
  /** Size on disk of the whole subtree. */
  alloc: Float64Array
  /** Length of the files of the subtree; a file with more than one name once. */
  size: Float64Array
  /** Files of the subtree; a file with more than one name once. */
  files: Uint32Array
  folders: Uint32Array
}

export function buildTree(s: Scan): Tree {
  const { n, parent, flags } = s
  const childStart = new Uint32Array(n + 1)
  for (let i = 1; i < n; i++) childStart[parent[i]! + 1]!++
  for (let i = 0; i < n; i++) childStart[i + 1]! += childStart[i]!
  const fill = childStart.slice(0, n)
  const childIds = new Uint32Array(Math.max(0, n - 1))
  for (let i = 1; i < n; i++) childIds[fill[parent[i]!]!++] = i
  const order = new Uint32Array(n)
  let end = 1
  for (let k = 0; k < end; k++) {
    const i = order[k]!
    for (let c = childStart[i]!; c < childStart[i + 1]!; c++) order[end++] = childIds[c]!
  }
  // A loop of parents is reached from nowhere: its files would silently be missing from the sum.
  if (end !== n) throw new BadScan('drzewo ma pętlę')
  const alloc = Float64Array.from(s.alloc)
  const size = new Float64Array(n)
  const files = new Uint32Array(n)
  const folders = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    const f = flags[i]!
    if (f & F.LINK) continue
    size[i] = s.size[i]!
    if (f & F.DIR) folders[i] = i === 0 ? 0 : 1
    else files[i] = 1
  }
  for (let k = n - 1; k > 0; k--) {
    const i = order[k]!
    const p = parent[i]!
    alloc[p]! += alloc[i]!
    size[p]! += size[i]!
    files[p]! += files[i]!
    folders[p]! += folders[i]!
  }
  return { childStart, childIds, order, alloc, size, files, folders }
}

export const childrenOf = (t: Tree, i: number): Uint32Array => t.childIds.subarray(t.childStart[i]!, t.childStart[i + 1]!)

/** Windows compares names without letter case; a plain lower case is enough to look one up. */
export const fold = (name: string): string => name.toLowerCase()

/**
 * The children of a folder with these names, in the order asked; −1 = none. One pass over the folder whatever their number.
 * Names that differ only in letter case may stand side by side (a folder of WSL), so the exact one goes first.
 */
export function childrenNamed(s: Scan, t: Tree, i: number, names: readonly string[]): number[] {
  const exact = new Map<string, number>()
  const near = new Map<string, number>()
  const lengths = new Set<number>()
  // Lower case may be longer than the name („İ”), and only a name of the same length is the same name.
  const loose = (name: string): string => `${name.length} ${fold(name)}`
  for (const name of names) {
    lengths.add(name.length)
    exact.set(name, -1)
    near.set(loose(name), -1)
  }
  for (const c of childrenOf(t, i)) {
    if (!lengths.has(s.nameLen[c]!)) continue
    const has = nameOf(s, c)
    if (exact.get(has) === -1) exact.set(has, c)
    const key = loose(has)
    if (near.get(key) === -1) near.set(key, c)
  }
  return names.map((name) => {
    const c = exact.get(name)!
    return c >= 0 ? c : near.get(loose(name))!
  })
}

export const childNamed = (s: Scan, t: Tree, i: number, name: string): number => childrenNamed(s, t, i, [name])[0]!

interface Asked {
  /** Which of the paths end here. */
  here: number[]
  below: Map<string, Asked>
}

/** The nodes of full paths, in the order asked; −1 = not in this scan. Every folder on the way is read once for all of them. */
export function findPaths(s: Scan, t: Tree, paths: readonly string[]): number[] {
  const root = s.header.volume.path
  const out = paths.map(() => -1)
  const top: Asked = { here: [], below: new Map() }
  paths.forEach((path, k) => {
    if (!fold(path + '\\').startsWith(fold(root))) return
    let at = top
    for (const part of path.slice(root.length).split('\\')) {
      if (!part) continue
      let next = at.below.get(part)
      if (!next) at.below.set(part, (next = { here: [], below: new Map() }))
      at = next
    }
    at.here.push(k)
  })
  const open: [number, Asked][] = [[0, top]]
  for (let next = open.pop(); next; next = open.pop()) {
    const [node, asked] = next
    for (const k of asked.here) out[k] = node
    if (!asked.below.size) continue
    const names = [...asked.below.keys()]
    childrenNamed(s, t, node, names).forEach((c, k) => c >= 0 && open.push([c, asked.below.get(names[k]!)!]))
  }
  return out
}

/** The node of a full path; −1 = not in this scan. */
export const findPath = (s: Scan, t: Tree, path: string): number => findPaths(s, t, [path])[0]!
