/** Builds RSSCAN01 files for tests from a tree written by hand. */
import { F, SCAN_COLUMNS, SCAN_MAGIC, type ScanHeader } from '../../src/shared/scanFormat'

export interface TestFile {
  alloc?: number
  size?: number
  flags?: number
  mtime?: number
  atime?: number
  ctime?: number
  /** Files with the same `link` are one file; the first in the tree order given here is its main name. */
  link?: string
  /** The number of the file in the file table; otherwise its place in this tree. */
  record?: number
}
export interface TestDir {
  [name: string]: TestDir | TestFile | number
}

const isFile = (v: TestDir | TestFile | number): v is TestFile | number =>
  typeof v === 'number' || Object.keys(v).some((k) => ['alloc', 'size', 'flags', 'link', 'mtime', 'atime', 'ctime', 'record'].includes(k) && typeof (v as Record<string, unknown>)[k] !== 'object')

export interface TestScan {
  tree: TestDir
  header?: Partial<Omit<ScanHeader, 'volume' | 'windows'>> & { volume?: Partial<ScanHeader['volume']>; windows?: Partial<ScanHeader['windows']> }
  /** Flags of folders, by path without the disk (`Users\\ja\\OneDrive`). */
  dirFlags?: Record<string, number>
  /** A folder gets the date of the newest thing in it, as a real disk would have one; otherwise it has none. */
  dirTimes?: boolean
}

export function buildScan(o: TestScan): Uint8Array {
  const rows: { name: string; parent: number; primary: number; alloc: number; size: number; flags: number; mtime: number; atime: number; ctime: number; record?: number }[] = []
  const links = new Map<string, number>()
  rows.push({ name: '', parent: -1, primary: -1, alloc: 0, size: 0, flags: F.DIR, mtime: 0, atime: 0, ctime: 0 })
  const walk = (dir: TestDir, parent: number, path: string): void => {
    for (const [name, v] of Object.entries(dir)) {
      const id = rows.length
      const p = path ? `${path}\\${name}` : name
      if (isFile(v)) {
        const f = typeof v === 'number' ? { alloc: v } : v
        const alloc = f.alloc ?? 0
        const row = { name, parent, primary: -1, alloc, size: f.size ?? alloc, flags: f.flags ?? 0, mtime: f.mtime ?? 0, atime: f.atime ?? 0, ctime: f.ctime ?? 0, ...(f.record !== undefined && { record: f.record }) }
        if (f.link !== undefined) {
          const main = links.get(f.link)
          if (main === undefined) {
            links.set(f.link, id)
            row.primary = id
            row.flags |= F.MULTI
          } else {
            row.primary = main
            row.alloc = 0
            row.flags |= F.LINK
          }
        }
        rows.push(row)
      } else {
        rows.push({ name, parent, primary: -1, alloc: 0, size: 0, flags: F.DIR | (o.dirFlags?.[p] ?? 0), mtime: 0, atime: 0, ctime: 0 })
        walk(v, id, p)
      }
    }
  }
  walk(o.tree, 0, '')
  if (o.dirTimes) for (let i = rows.length - 1; i > 0; i--) rows[rows[i]!.parent]!.mtime = Math.max(rows[rows[i]!.parent]!.mtime, rows[i]!.mtime)
  const files = rows.reduce((sum, r) => sum + r.alloc, 0)
  const accounts = o.header?.accounts ?? []
  const used = files + accounts.reduce((sum, a) => sum + a.bytes, 0)
  const header: ScanHeader = {
    format: 1,
    source: 'mft',
    startedAt: 1_000_000,
    finishedAt: 1_060_000,
    bitmapUsed: null,
    accounts,
    skipped: [],
    lastAccessOn: null,
    ...o.header,
    volume: { letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: '0011-2233', clusterBytes: 4096, totalBytes: used * 2, kind: 'internal', system: true, ...o.header?.volume },
    windows: { usedBefore: used, usedAfter: used, freeAfter: used, ...o.header?.windows }
  }
  const json = new TextEncoder().encode(JSON.stringify(header))
  const pad = (x: number): number => Math.ceil(x / 8) * 8
  const n = rows.length
  const units = rows.reduce((sum, r) => sum + r.name.length, 0)
  const total = SCAN_COLUMNS.reduce((sum, [, w]) => sum + pad(n * w), pad(24 + json.length)) + units * 2
  const bytes = new Uint8Array(pad(total))
  const dv = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode(SCAN_MAGIC))
  dv.setUint32(8, json.length, true)
  dv.setUint32(12, n, true)
  dv.setUint32(16, units, true)
  bytes.set(json, 24)
  let at = pad(24 + json.length)
  let nameAt = 0
  const starts = rows.map((r) => (nameAt += r.name.length) - r.name.length)
  for (const [col, width] of SCAN_COLUMNS) {
    rows.forEach((r, i) => {
      const p = at + i * width
      if (col === 'alloc' || col === 'size') dv.setFloat64(p, r[col], true)
      else if (col === 'parent' || col === 'primary') dv.setInt32(p, r[col], true)
      else if (col === 'nameLen') dv.setUint8(p, r.name.length)
      else if (col === 'seq') dv.setUint16(p, 1, true)
      else dv.setUint32(p, col === 'nameAt' ? starts[i]! : col === 'record' ? (r.record ?? i) : r[col], true)
    })
    at += pad(n * width)
  }
  for (const r of rows) for (let k = 0; k < r.name.length; k++, at += 2) dv.setUint16(at, r.name.charCodeAt(k), true)
  return bytes
}
