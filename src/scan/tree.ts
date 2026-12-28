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

/** Names that differ only in letter case may stand side by side (a folder of WSL), so the exact one goes first. */
export function childNamed(s: Scan, t: Tree, i: number, name: string): number {
  const want = fold(name)
  let near = -1
  for (const c of childrenOf(t, i)) {
    if (s.nameLen[c] !== name.length) continue
    const has = nameOf(s, c)
    if (has === name) return c
    if (near < 0 && fold(has) === want) near = c
  }
  return near
}

/** The node of a full path; −1 = not in this scan. */
export function findPath(s: Scan, t: Tree, path: string): number {
  const root = s.header.volume.path
  if (!fold(path + '\\').startsWith(fold(root))) return -1
  let at = 0
  for (const part of path.slice(root.length).split('\\')) {
    if (!part) continue
    at = childNamed(s, t, at, part)
    if (at < 0) return -1
  }
  return at
}
