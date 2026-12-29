/** A loaded scan: the columns of RSSCAN01 as typed arrays over the file's bytes (docs/kontrakty.md 2). */
import { quarantineFolder } from '@shared/quarantine'
import { F, SCAN_COLUMNS, SCAN_MAGIC, type ScanHeader } from '@shared/scanFormat'

export interface Scan {
  header: ScanHeader
  n: number
  alloc: Float64Array
  size: Float64Array
  parent: Int32Array
  primary: Int32Array
  record: Uint32Array
  nameAt: Uint32Array
  flags: Uint32Array
  mtime: Uint32Array
  atime: Uint32Array
  ctime: Uint32Array
  seq: Uint16Array
  nameLen: Uint8Array
  names: Uint16Array
}

export class BadScan extends Error {
  constructor(what: string) {
    super(`Plik wyniku skanu jest uszkodzony (${what}).`)
    this.name = 'BadScan'
  }
}

const VIEW = {
  alloc: Float64Array,
  size: Float64Array,
  parent: Int32Array,
  primary: Int32Array,
  record: Uint32Array,
  nameAt: Uint32Array,
  flags: Uint32Array,
  mtime: Uint32Array,
  atime: Uint32Array,
  ctime: Uint32Array,
  seq: Uint16Array,
  nameLen: Uint8Array
} as const

const pad8 = (x: number): number => Math.ceil(x / 8) * 8

/** Views over the file. The bytes are copied only when they do not start on a multiple of 8 (a pooled buffer). */
export function openScan(bytes: Uint8Array): Scan {
  const b = bytes.byteOffset % 8 === 0 ? bytes : new Uint8Array(bytes)
  const at0 = b.byteOffset
  if (b.byteLength < 24 || String.fromCharCode(...b.subarray(0, 8)) !== SCAN_MAGIC) throw new BadScan('nagłówek')
  const dv = new DataView(b.buffer, at0, b.byteLength)
  const headerBytes = dv.getUint32(8, true)
  const n = dv.getUint32(12, true)
  const nameUnits = dv.getUint32(16, true)
  let at = pad8(24 + headerBytes)
  const expected = SCAN_COLUMNS.reduce((sum, [, w]) => sum + pad8(n * w), at) + nameUnits * 2
  if (n < 1 || b.byteLength < expected) throw new BadScan('długość')
  let header: ScanHeader
  try {
    header = JSON.parse(new TextDecoder().decode(b.subarray(24, 24 + headerBytes))) as ScanHeader
  } catch {
    throw new BadScan('opis')
  }
  if (header.format !== 1) throw new BadScan('nieznana wersja')
  const cols: Record<string, unknown> = {}
  for (const [name, width] of SCAN_COLUMNS) {
    cols[name] = new VIEW[name](b.buffer as ArrayBuffer, at0 + at, n)
    at += pad8(n * width)
  }
  const names = new Uint16Array(b.buffer, at0 + at, nameUnits)
  const scan = { header, n, names, ...cols } as unknown as Scan
  for (let i = 0; i < n; i++) {
    const p = scan.parent[i]!
    if (i === 0 ? p !== -1 : p < 0 || p >= n || p === i) throw new BadScan('drzewo')
    if (scan.nameAt[i]! + scan.nameLen[i]! > nameUnits) throw new BadScan('nazwy')
    const m = scan.primary[i]!
    if (m < -1 || m >= n) throw new BadScan('dowiązania')
  }
  return scan
}

/** The name exactly as on the disk: also a lone surrogate, which a decoder would replace. */
export const nameOf = (s: Scan, i: number): string => {
  const at = s.nameAt[i]!
  return String.fromCharCode.apply(null, s.names.subarray(at, at + s.nameLen[i]!) as unknown as number[])
}

export const isDir = (s: Scan, i: number): boolean => (s.flags[i]! & F.DIR) !== 0

/** The full path; the root is the volume's path (`C:\`). */
export function pathOf(s: Scan, i: number): string {
  const parts: string[] = []
  for (let k = i; k > 0; k = s.parent[k]!) parts.push(nameOf(s, k))
  return s.header.volume.path + parts.reverse().join('\\')
}

/** All the names of the file behind a node, none for a file with only one; the scan is read once, when somebody first asks. */
export function namesOf(s: Scan): (i: number) => number[] {
  let by: Map<number, number[]> | null = null
  return (i) => {
    const main = s.primary[i]!
    if (main < 0) return []
    if (!by) {
      by = new Map()
      for (let k = 0; k < s.n; k++) {
        const m = s.primary[k]!
        if (m < 0) continue
        const list = by.get(m)
        if (list) list.push(k)
        else by.set(m, [k])
      }
    }
    return by.get(main) ?? []
  }
}

const SHORTEST = '$RegulatedSpace.Quarantine'.length
/** The folder of a quarantine of this program, at any depth: that of a network disk lies in the folder which is shared. */
export const isQuarantine = (s: Scan, i: number): boolean => s.nameLen[i]! >= SHORTEST && isDir(s, i) && quarantineFolder(nameOf(s, i)) !== null
/** The outermost quarantine a node is or lies in; -1 = in none. */
export function quarantineOf(s: Scan, i: number): number {
  let found = -1
  for (let up = i; up > 0; up = s.parent[up]!) if (isQuarantine(s, up)) found = up
  return found
}
/** A thing waiting in a quarantine; an empty one holds nothing back. */
export const waitsInQuarantine = (s: Scan, i: number): boolean => isDir(s, i) && s.parent[i]! > 0 && isQuarantine(s, s.parent[i]!)
/** Every folder with a quarantine somewhere below it in which something waits. */
export function quarantineHolders(s: Scan): Set<number> {
  const out = new Set<number>()
  for (let i = 1; i < s.n; i++) if (waitsInQuarantine(s, i)) for (let up = s.parent[s.parent[i]!]!; up >= 0 && !out.has(up); up = s.parent[up]!) out.add(up)
  return out
}
