/** A small, strict reader of RSSCAN01 (docs/kontrakty.md 2) for the tests of the parser: anything out of the contract throws. */
import { readFileSync } from 'node:fs'
import { F, SCAN_COLUMNS, SCAN_MAGIC, type AccountId, type ScanHeader } from '@shared/scanFormat'

type Columns = Record<(typeof SCAN_COLUMNS)[number][0], number[]>

export interface Scan extends Columns {
  header: ScanHeader
  n: number
  names: string[]
  /** Full paths without the drive letter, `\` for the root. */
  paths: string[]
  account(id: AccountId): number
  /** Node numbers by path; more than one only on a damaged disk. */
  byPath: Map<string, number[]>
  /** Σ alloc of the nodes + Σ of the accounts. */
  total: number
}

const pad = (at: number): number => (at + 7) & ~7

function demand(ok: boolean, what: string): asserts ok {
  if (!ok) throw new Error(`RSSCAN01: ${what}`)
}

export function readScan(file: string): Scan {
  const b = readFileSync(file)
  demand(b.toString('latin1', 0, 8) === SCAN_MAGIC, 'zły początek')
  const headerBytes = b.readUInt32LE(8)
  const n = b.readUInt32LE(12)
  const nameUnits = b.readUInt32LE(16)
  demand(b.readUInt32LE(20) === 0, 'pole zarezerwowane')
  const header = JSON.parse(b.toString('utf8', 24, 24 + headerBytes)) as ScanHeader
  let at = 24 + headerBytes
  const skipPadding = (): void => {
    for (const end = pad(at); at < end; at++) demand(b[at] === 0, `dopełnienie w ${at}`)
  }
  skipPadding()
  const columns = {} as Columns
  for (const [name, width] of SCAN_COLUMNS) {
    const values = new Array<number>(n)
    for (let i = 0; i < n; i++, at += width) {
      values[i] = width === 8 ? b.readDoubleLE(at) : width === 2 ? b.readUInt16LE(at) : width === 1 ? b.readUInt8(at)
        : name === 'parent' || name === 'primary' ? b.readInt32LE(at) : b.readUInt32LE(at)
    }
    columns[name] = values
    skipPadding()
  }
  const units = b.subarray(at, at + nameUnits * 2)
  demand(units.length === nameUnits * 2, 'ucięte nazwy')
  at += nameUnits * 2
  skipPadding()
  demand(at === b.length, `długość pliku ${b.length} zamiast ${at}`)

  const { alloc, size, parent, primary, nameAt, nameLen, flags } = columns
  const names = nameAt.map((from, i) => {
    demand(from + nameLen[i]! <= nameUnits, `nazwa ${i} poza tekstem`)
    let text = ''
    for (let u = 0; u < nameLen[i]!; u++) text += String.fromCharCode(units.readUInt16LE((from + u) * 2))
    return text
  })

  demand(n > 0 && parent[0] === -1 && names[0] === '' && (flags[0]! & F.DIR) !== 0, 'korzeń')
  const paths = new Array<string>(n)
  paths[0] = '\\'
  for (let i = 1; i < n; i++) {
    demand(nameLen[i]! > 0, `węzeł ${i} bez nazwy`)
    const chain: number[] = []
    let node = i
    while (paths[node] === undefined) {
      chain.push(node)
      demand(chain.length <= n, `pętla rodziców w ${i}`)
      const up = parent[node]!
      demand(up >= 0 && up < n && (flags[up]! & F.DIR) !== 0, `rodzic węzła ${node}`)
      node = up
    }
    for (const child of chain.reverse()) paths[child] = `${parent[child] === 0 ? '' : paths[parent[child]!]}\\${names[child]}`
  }
  for (let i = 0; i < n; i++) {
    demand(alloc[i]! >= 0 && size[i]! >= 0 && Number.isFinite(alloc[i]) && alloc[i]! % header.volume.clusterBytes === 0, `alloc węzła ${i}`)
    demand((flags[i]! & F.DIR) === 0 || size[i] === 0, `rozmiar folderu ${i}`)
    const main = primary[i]!
    const mark = flags[i]! & (F.LINK | F.MULTI)
    if (main === -1) demand(mark === 0, `flagi pliku z jedną nazwą ${i}`)
    else if (main === i) demand(mark === F.MULTI, `flagi głównej nazwy ${i}`)
    else demand(mark === F.LINK && alloc[i] === 0 && primary[main] === main && columns.record[main] === columns.record[i], `dodatkowa nazwa ${i}`)
  }

  const byPath = new Map<string, number[]>()
  paths.forEach((path, i) => byPath.set(path, [...(byPath.get(path) ?? []), i]))
  const ids: AccountId[] = ['mft', 'logfile', 'bitmap', 'badclusters', 'indexes', 'usn', 'txf', 'deleted', 'metadata', 'reserved']
  demand(header.accounts.map((a) => a.id).join() === ids.join(), 'lista kont')
  const account = (id: AccountId): number => header.accounts.find((a) => a.id === id)!.bytes
  const total = alloc.reduce((a, b) => a + b, 0) + header.accounts.reduce((a, b) => a + b.bytes, 0)
  return { ...columns, header, n, names, paths, byPath, account, total }
}

/** The only node with this path. */
export function nodeOf(scan: Scan, path: string): number {
  const found = scan.byPath.get(path) ?? []
  if (found.length !== 1) throw new Error(`${path}: ${found.length} węzłów`)
  return found[0]!
}

export interface FileView {
  alloc: number
  size: number
  flags: string[]
  record: number
  seq: number
  primary: string | null
}

/** One file as the test wants to see it: flags by name, the main name by path. */
export function view(scan: Scan, path: string): FileView {
  const i = nodeOf(scan, path)
  const flags = Object.entries(F).filter(([, bit]) => (scan.flags[i]! & bit) !== 0).map(([name]) => name)
  const main = scan.primary[i]!
  return { alloc: scan.alloc[i]!, size: scan.size[i]!, flags, record: scan.record[i]!, seq: scan.seq[i]!, primary: main < 0 ? null : scan.paths[main]! }
}
