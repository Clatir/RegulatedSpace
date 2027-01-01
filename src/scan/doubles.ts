/**
 * Files that may have the same content: of the same length, each one the user's own (`owned.ts`).
 */
import type { KindId, NodeRow } from '@shared/api'
import type { ByHand, LeftOut } from '@shared/doubles'
import { F } from '@shared/scanFormat'
import { extOf, KINDS } from './kinds'
import { ownedPlaces, type ProgramFolders } from './owned'
import { nameOf } from './scan'
import { childNamed, childrenOf } from './tree'
import type { ScanView } from './view'

const AWAY = new Set<KindId>(['kosz', 'kwarantanna'])
/** Not on the disk, not a file of its own, or not to be read by another program. */
const NOT_THESE = F.DIR | F.LINK | F.SYSTEM | F.RECALL | F.SURROGATE | F.ORPHAN | F.ENCRYPTED

/** Parts of programs, wherever they lie: one missing stops its program. */
const PARTS = new Set(['dll', 'sys', 'ocx'])
/** Programs, and libraries under the names that Node and Python give them. */
const WORKS = new Set(['exe', 'node', 'pyd'])

export interface SameLength {
  sizes: Float64Array
  nodes: Uint32Array
  left: LeftOut
}

/** Every file of the scan that could have a double, with its length. */
export function comparable(v: ScanView, minBytes: number, programs: ProgramFolders): SameLength {
  const { s } = v
  const owned = ownedPlaces(v, programs)
  const away = KINDS.map((k) => AWAY.has(k))
  const machine = KINDS.indexOf('maszyny')
  const sizes: number[] = []
  const nodes: number[] = []
  const left: LeftOut = { away: 0, owned: 0, cloud: 0, small: 0 }
  // The quarantine refuses what lies in a folder of a cloud drive: gone there, it is gone on every computer.
  const cloud = new Uint8Array(s.n)
  for (let k = 0; k < s.n; k++) {
    const i = v.t.order[k]!
    cloud[i] = s.flags[i]! & F.CLOUD || (i > 0 && cloud[s.parent[i]!]) ? 1 : 0
  }
  for (let i = 1; i < s.n; i++) {
    const flags = s.flags[i]!
    const binned = v.isInBin(i)
    if (flags & (F.DIR | F.LINK | F.ORPHAN) || (!binned && v.isAway(i))) continue
    // Moved after this scan or before it: the same quarantine, so the same count.
    if (binned || away[v.kinds.place[i]!] === true) left.away++
    else if (cloud[i] || flags & F.RECALL) left.cloud++
    else if (flags & NOT_THESE || owned(i) || v.kinds.kind[i] === machine || PARTS.has(extOf(s, i))) left.owned++
    // A file without a place on the disk frees nothing.
    else if (s.size[i]! < Math.max(1, minBytes) || s.alloc[i]! <= 0) left.small++
    else {
      sizes.push(s.size[i]!)
      nodes.push(i)
    }
  }
  return { sizes: Float64Array.from(sizes), nodes: Uint32Array.from(nodes), left }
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
  byHand: ByHand | null
  record: number
  seq: number
}

const OWN = new Set<KindId>(['dokumenty', 'zdjecia'])

/** The files of these nodes with what the choice needs to know about each. */
export function candidates(v: ScanView, nodes: readonly number[]): DoubleCandidate[] {
  const { s, t } = v
  const programs = new Map<number, boolean>()
  /** A program without an installer: its own files next to it, and folders with more of them below. */
  const nextToProgram = (dir: number): boolean => {
    if (dir <= 0) return false
    let known = programs.get(dir)
    if (known === undefined) {
      const inside = new Set(Array.from(childrenOf(t, dir), (c) => (s.flags[c]! & F.DIR ? '' : extOf(s, c))))
      known = (inside.has('exe') && inside.has('dll')) || nextToProgram(s.parent[dir]!)
      programs.set(dir, known)
    }
    return known
  }
  const users = childNamed(s, t, 0, 'Users')
  /** `.vscode`, `.cargo`, `.dotnet`, `scoop`: an editor and its like keep programs of their own right in the profile, in a folder with such a name. */
  const keptInProfile = (i: number): boolean => {
    if (users <= 0 || !WORKS.has(extOf(s, i))) return false
    let top = s.parent[i]!
    while (top > 0 && s.parent[s.parent[top]!] !== users) top = s.parent[top]!
    return top > 0 && /^(?:\.|scoop$)/i.test(nameOf(s, top))
  }
  return nodes.map((i) => {
    const row = v.row(i)
    const byHand = nextToProgram(s.parent[i]!) || keptInProfile(i) ? 'obok-programu' : OWN.has(row.kind) ? 'wlasne' : null
    return { scanId: v.id, row, ctime: s.ctime[i]! * 1000, byHand, record: s.record[i]!, seq: s.seq[i]! }
  })
}
