/**
 * Files that may have the same content: of the same length, each one the user's own. What lies with Windows, a program, a
 * game or code goes with its owner (D37), so it is left out by its place; an installer in the downloads is a file of the user.
 */
import type { KindId, NodeRow } from '@shared/api'
import { F } from '@shared/scanFormat'
import { KINDS } from './kinds'
import { findPath } from './tree'
import type { ScanView } from './view'

/** Where the installed programs and games are, also outside the places every Windows has. */
export interface ProgramFolders {
  folders: readonly string[]
  /** False = some of them could not be read. */
  whole: boolean
}

const OWNED = new Set<KindId>(['system', 'programy', 'gry', 'kod', 'kosz'])
/** Not on the disk, not a file of its own, or not to be read by another program. */
const NOT_THESE = F.DIR | F.LINK | F.SYSTEM | F.RECALL | F.SURROGATE | F.ORPHAN | F.ENCRYPTED

export interface SameLength {
  sizes: Float64Array
  nodes: Uint32Array
}

/** Every file of the scan that could have a double, with its length. */
export function comparable(v: ScanView, minBytes: number, programs: ProgramFolders): SameLength {
  const { s } = v
  const owned = KINDS.map((k) => OWNED.has(k))
  const machine = KINDS.indexOf('maszyny')
  const folders = new Set(programs.folders.map((p) => findPath(s, v.t, p)).filter((i) => i > 0))
  const sizes: number[] = []
  const nodes: number[] = []
  for (let i = 1; i < s.n; i++) {
    // A file without a place on the disk frees nothing.
    if (s.flags[i]! & NOT_THESE || s.size[i]! < Math.max(1, minBytes) || s.alloc[i]! <= 0) continue
    if (v.kinds.kind[i] === machine || owned[v.kinds.place[i]!] === true || v.under(folders, i) || v.isAway(i)) continue
    sizes.push(s.size[i]!)
    nodes.push(i)
  }
  return { sizes: Float64Array.from(sizes), nodes: Uint32Array.from(nodes) }
}

/** For each scan, the files whose length appears more than once in all of them together. */
export function sameLength(all: readonly SameLength[]): number[][] {
  const seen = new Map<number, number>()
  for (const { sizes } of all) for (const size of sizes) seen.set(size, (seen.get(size) ?? 0) + 1)
  return all.map(({ sizes, nodes }) => Array.from(nodes).filter((_, k) => seen.get(sizes[k]!)! > 1))
}

export interface DoubleCandidate {
  scanId: string
  row: NodeRow
  ctime: number
  cloud: boolean
  record: number
  seq: number
}

export function candidate(v: ScanView, i: number): DoubleCandidate {
  const { s } = v
  let cloud = false
  for (let k = i; k > 0 && !cloud; k = s.parent[k]!) cloud = (s.flags[k]! & F.CLOUD) !== 0
  return { scanId: v.id, row: v.row(i), ctime: s.ctime[i]! * 1000, cloud, record: s.record[i]!, seq: s.seq[i]! }
}
