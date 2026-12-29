/**
 * The disk as the oracle sees it: plain objects read from the columns of RSSCAN01 (docs/kontrakty.md 2), every answer found by
 * walking. Slow on purpose, and nothing here comes from the engine but the reader of the file format.
 */
import * as fc from 'fast-check'
import { nameOf, openScan } from '@scan/scan'
import { F, type ScanHeader } from '@shared/scanFormat'
import { buildScan, type TestDir, type TestFile } from '../../helpers/rsscan'

export const MB = 1024 * 1024
export const DAY_S = 86_400
/** Whole seconds, so that „exactly N days ago” can be written down. */
export const NOW = Date.UTC(2026, 11, 28, 12)
export const NOW_S = NOW / 1000
export const ROOT = 'C:\\'

export interface Thing {
  id: number
  name: string
  path: string
  up: Thing | null
  inside: Thing[]
  dir: boolean
  alloc: number
  size: number
  flags: number
  mtime: number
  atime: number
  ctime: number
}

export interface Disk {
  root: Thing
  all: Thing[]
  header: ScanHeader
}

export function readDisk(bytes: Uint8Array): Disk {
  const s = openScan(bytes)
  const all: Thing[] = Array.from({ length: s.n }, (_, id) => ({
    id,
    name: nameOf(s, id),
    path: '',
    up: null,
    inside: [],
    dir: (s.flags[id]! & F.DIR) !== 0,
    alloc: s.alloc[id]!,
    size: s.size[id]!,
    flags: s.flags[id]!,
    mtime: s.mtime[id]!,
    atime: s.atime[id]!,
    ctime: s.ctime[id]!
  }))
  for (const t of all.slice(1)) {
    t.up = all[s.parent[t.id]!]!
    t.up.inside.push(t)
  }
  const root = all[0]!
  root.path = s.header.volume.path
  const down = (t: Thing): void => {
    for (const c of t.inside) {
      c.path = t === root ? root.path + c.name : `${t.path}\\${c.name}`
      down(c)
    }
  }
  down(root)
  return { root, all, header: s.header }
}

export const has = (t: Thing, flag: number): boolean => (t.flags & flag) !== 0
/** The thing and everything below it. */
export const within = (t: Thing): Thing[] => [t, ...t.inside.flatMap(within)]
/** The thing and every folder above it. */
export const above = (t: Thing): Thing[] => (t.up ? [t, ...above(t.up)] : [t])
export const total = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0)
export const allocOf = (t: Thing): number => total(within(t).map((x) => x.alloc))
/** A file with many names is one file, counted at its main name (T8). */
export const isFile = (t: Thing): boolean => !t.dir && !has(t, F.LINK)
export const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

// ------------------------------------------------------------------ making a disk

export interface MadeFile extends TestFile {
  /** Without the disk: `Users\\Test\\a.txt`. */
  path: string
}
export interface MadeDir {
  path: string
  alloc?: number
  flags?: number
  mtime?: number
  ctime?: number
}
export interface Made {
  files: MadeFile[]
  /** Folders of their own or with something of their own; those the files need come by themselves. */
  dirs?: MadeDir[]
  header?: Parameters<typeof buildScan>[0]['header']
  /** The order of nodes in the file is free (docs/kontrakty.md 2), a folder may come after what it holds. 0 = as made. */
  shuffle?: number
}

/** A path met twice, also in other letters, is one place; a file never lies in a file. */
export function make(m: Made): Uint8Array {
  const tree: TestDir = {}
  const dirs = new Set<TestDir>([tree])
  const names = new Map<TestDir, Map<string, string>>()
  const spelled = (d: TestDir, name: string): string => {
    const known = names.get(d) ?? new Map<string, string>()
    names.set(d, known)
    if (!known.has(name.toLowerCase())) known.set(name.toLowerCase(), name)
    return known.get(name.toLowerCase())!
  }
  const folder = (parts: string[]): { at: TestDir; path: string } | null => {
    let at = tree
    const path: string[] = []
    for (const raw of parts) {
      const name = spelled(at, raw)
      const next = (at[name] ??= {}) as TestDir
      if (!dirs.has(next)) {
        if (Object.keys(next).length) return null
        dirs.add(next)
      }
      path.push(name)
      at = next
    }
    return { at, path: path.join('\\') }
  }
  const own = new Map<string, MadeDir>()
  for (const d of m.dirs ?? []) {
    const f = folder(d.path.split('\\'))
    if (f) own.set(f.path, d)
  }
  for (const { path, ...file } of m.files) {
    const parts = path.split('\\')
    const f = folder(parts.slice(0, -1))
    if (!f) continue
    const name = spelled(f.at, parts.at(-1)!)
    if (f.at[name] === undefined) f.at[name] = { alloc: 0, ...file }
  }
  const bytes = buildScan({ tree, header: { startedAt: NOW, finishedAt: NOW, lastAccessOn: true, ...m.header }, dirFlags: Object.fromEntries([...own].map(([p, d]) => [p, d.flags ?? 0])) })
  const s = openScan(bytes)
  for (const t of readDisk(bytes).all) {
    const d = own.get(t.path.slice(ROOT.length))
    if (!t.dir || !d) continue
    s.alloc[t.id] = d.alloc ?? 0
    s.mtime[t.id] = d.mtime ?? 0
    s.ctime[t.id] = d.ctime ?? 0
  }
  if (m.shuffle) reorder(s, m.shuffle)
  return bytes
}

function reorder(s: ReturnType<typeof openScan>, seed: number): void {
  const to = Array.from({ length: s.n }, (_, i) => i)
  let x = seed
  for (let i = s.n - 1; i > 1; i--) {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648
    const j = 1 + (x % i)
    ;[to[i], to[j]] = [to[j]!, to[i]!]
  }
  for (const c of ['alloc', 'size', 'record', 'nameAt', 'flags', 'mtime', 'atime', 'ctime', 'seq', 'nameLen', 'parent', 'primary'] as const) {
    const was = Array.from(s[c])
    was.forEach((v, i) => (s[c][to[i]!] = (c === 'parent' || c === 'primary') && v >= 0 ? to[v]! : v))
  }
}

export const shuffle = fc.integer({ min: 0, max: 1_000_000 })
/** Clusters, around and far from a megabyte. */
export const clusters = fc.oneof(fc.integer({ min: 0, max: 600 }).map((x) => x * 4096), fc.integer({ min: 0, max: 40 }).map((x) => x * MB))
export const link = fc.option(fc.constantFrom('l1', 'l2'), { nil: undefined, freq: 4 })
/** Dates around „so many days ago”: exactly, a second either way, far away, in the future, not known. */
export const around = (days: number): fc.Arbitrary<number> => {
  const edge = NOW_S - days * DAY_S
  return fc.constantFrom(0, edge - 400 * DAY_S, edge - 400 * DAY_S, edge - 1, edge, edge + 1, NOW_S, NOW_S + DAY_S)
}
