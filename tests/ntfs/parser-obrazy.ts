/** Real NTFS images for the tests of the parser: mkntfs and ntfs-3g make them, `Image` changes them byte by byte. */
import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readSync, readdirSync, rmSync, statfsSync, truncateSync, unlinkSync, writeFileSync, writeSync, type BigIntStats } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { F } from '@shared/scanFormat'
import { readScan, type Scan } from './czytnik'

const project = fileURLToPath(new URL('../../helper/tests/ntfs-cli/ntfs-cli.csproj', import.meta.url))
const program = join(project, '../bin/Release/net10.0/ntfs-cli.dll')
const quiet = { ...process.env, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_CLI_UI_LANGUAGE: 'en' }

export function buildCli(): void {
  const run = spawnSync('dotnet', ['build', project, '-c', 'Release', '-v', 'quiet'], { encoding: 'utf8', env: quiet })
  if (run.status !== 0) throw new Error(`ntfs-cli się nie kompiluje:\n${run.stdout}${run.stderr}`)
}

export interface CliResult {
  status: number | null
  out: string
  err: string
}

export function cli(...args: string[]): CliResult {
  const run = spawnSync('dotnet', [program, ...args], { encoding: 'utf8', env: quiet, maxBuffer: 1 << 26 })
  return { status: run.status, out: run.stdout, err: run.stderr }
}

export const MIB = 1 << 20

export interface ImageOptions {
  bytes?: number
  cluster?: number
  sector?: number
  mount?: string
}

const openMounts = new Set<string>()

/** One image in a temporary folder of its own. */
export class Image {
  readonly folder = mkdtempSync(join(tmpdir(), 'rs-ntfs-'))
  readonly file = join(this.folder, 'dysk.img')
  readonly root = join(this.folder, 'm')
  private readonly mountOptions: string

  constructor(options: ImageOptions = {}) {
    mkdirSync(this.root)
    writeFileSync(this.file, '')
    truncateSync(this.file, options.bytes ?? 64 * MIB)
    execFileSync('mkntfs', ['-F', '-Q', '-s', String(options.sector ?? 512), '-c', String(options.cluster ?? 4096), '-L', 'Test', this.file], { stdio: 'pipe' })
    this.mountOptions = ['streams_interface=windows', options.mount].filter(Boolean).join(',')
  }

  mounted<T>(work: (root: string) => T, options = this.mountOptions, file = this.file): T {
    execFileSync('ntfs-3g', ['-o', options, file, this.root], { stdio: 'pipe' })
    openMounts.add(this.root)
    try {
      return work(this.root)
    } finally {
      execFileSync('umount', [this.root])
      openMounts.delete(this.root)
    }
  }

  scan(...args: string[]): Scan {
    return this.scanFile(this.file, ...args)
  }

  scanFile(file: string, ...args: string[]): Scan {
    const result = join(this.folder, 'wynik.rss')
    const run = cli('scan', file, result, ...args)
    if (run.status !== 0) throw new Error(`ntfs-cli scan: ${run.status}\n${run.err}`)
    return readScan(result)
  }

  remove(): void {
    if (openMounts.has(this.root)) spawnSync('umount', ['-l', this.root])
    rmSync(this.folder, { recursive: true, force: true })
  }
}

/** Extended attributes: Node cannot write them. */
export function setXattr(path: string | Buffer, name: string, value: Buffer): void {
  const code = 'import os,sys; os.setxattr(bytes.fromhex(sys.argv[1]), sys.argv[2], bytes.fromhex(sys.argv[3]), 0, follow_symlinks=False)'
  execFileSync('python3', ['-I', '-c', code, Buffer.from(path).toString('hex'), name, value.toString('hex')], { stdio: 'pipe' })
}

export function reparseData(tag: number, data: Buffer): Buffer {
  const head = Buffer.alloc(8)
  head.writeUInt32LE(tag >>> 0, 0)
  head.writeUInt16LE(data.length, 4)
  return Buffer.concat([head, data])
}

/** Marks a new, empty folder or file as compressed: what ntfs-3g writes into it later is compressed. */
export function setCompressed(path: string): void {
  setXattr(path, 'system.ntfs_attrib_be', Buffer.from('00000800', 'hex'))
}

export const TAG = { wof: 0x80000017, junction: 0xa0000003, symlink: 0xa000000c, wslSymlink: 0xa000001d, cloud: 0x9000601a } as const

/** The data of a junction or a symbolic link: the target twice, as Windows stores it. */
export function linkData(tag: number, target: string): Buffer {
  const name = Buffer.from(target, 'utf16le')
  const symlink = tag === TAG.symlink
  const head = Buffer.alloc(symlink ? 12 : 8)
  const zero = symlink ? 0 : 2
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(name.length, 2)
  head.writeUInt16LE(name.length + zero, 4)
  head.writeUInt16LE(name.length, 6)
  return reparseData(tag, Buffer.concat([head, name, Buffer.alloc(zero), name, Buffer.alloc(zero)]))
}

/** Compression by Windows (WOF): the content sits in its own stream, the main one is an empty hole of the original length. */
export function makeWof(path: string, length: number, packed: Buffer): void {
  writeFileSync(path, '')
  truncateSync(path, length)
  writeFileSync(`${path}:WofCompressedData`, packed)
  const info = Buffer.alloc(16)
  info.writeUInt32LE(1, 0)
  info.writeUInt32LE(2, 4)
  info.writeUInt32LE(1, 8)
  setXattr(path, 'system.ntfs_reparse_data', reparseData(TAG.wof, info))
}

/** Fills the disk with files of one cluster and deletes every second one: all that is left are holes of one cluster. */
export function makeHoles(root: string, cluster: number): number {
  const data = Buffer.alloc(cluster, 'x')
  let files = 0
  try {
    for (;; files++) writeFileSync(join(root, `f${files}`), data)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOSPC') throw e
  }
  for (let i = 0; i < files; i += 2) unlinkSync(join(root, `f${i}`))
  return files
}

// ---- what ntfs-3g says about the same image

/** UTF-8 as ntfs-3g writes it, with halves of surrogate pairs as three bytes each. */
export function decodeName(b: Buffer): string {
  let text = ''
  for (let i = 0; i < b.length;) {
    const c = b[i]!
    const length = c < 0x80 ? 1 : c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4
    let point = length === 1 ? c : c & (0xff >> (length + 1))
    for (let k = 1; k < length; k++) point = (point << 6) | (b[i + k]! & 0x3f)
    text += point > 0xffff ? String.fromCodePoint(point) : String.fromCharCode(point)
    i += length
  }
  return text
}

/** Every path of the mounted disk with its data from `lstat`; the inode number is the number of the record. */
export function walk(root: string): Map<string, BigIntStats> {
  const found = new Map<string, BigIntStats>()
  const visit = (folder: Buffer, path: string): void => {
    for (const name of readdirSync(folder, { encoding: 'buffer' }) as unknown as Buffer[]) {
      const full = Buffer.concat([folder, Buffer.from('/'), name])
      const stat = lstatSync(full, { bigint: true })
      const inside = `${path}\\${decodeName(name)}`
      found.set(inside, stat)
      if (stat.isDirectory()) visit(full, inside)
    }
  }
  visit(Buffer.from(root), '')
  return found
}

/** Used bytes as ntfs-3g counts them. */
export function usedBytes(root: string): number {
  const s = statfsSync(root)
  return (s.blocks - s.bfree) * s.bsize
}

/**
 * The scan against two independent witnesses: the allocation map counted here from the image, and ntfs-3g: the same paths,
 * records and lengths, the same clusters of every file that has only its main stream, and the same indexes of folders.
 */
export function compare(image: Image, ...args: string[]): { scan: Scan; problems: string[] } {
  const scan = image.scan(...args)
  const problems: string[] = []
  const say = (text: string): void => { if (problems.length < 20) problems.push(text) }
  const disk = new Disk(image.file)
  const used = disk.usedClusters() * disk.clusterBytes
  if (scan.header.bitmapUsed !== used) say(`mapa zajętości: ${scan.header.bitmapUsed} zamiast ${used}`)
  if (scan.total !== used) say(`suma ${scan.total}, zajęte ${used}, różnica ${(scan.total - used) / disk.clusterBytes} klastrów`)
  for (const s of scan.header.skipped) say(`pominięte: ${s.path} ${s.detail}`)
  image.mounted((root) => {
    const bytes = usedBytes(root)
    if (bytes !== used) say(`ntfs-3g: zajęte ${bytes} zamiast ${used}`)
    const seen = walk(root)
    let indexes = Number(lstatSync(root).blocks) * 512
    for (const [path, stat] of seen) {
      if (!scan.byPath.has(path)) say(`brak w skanie: ${path}`)
      if (stat.isDirectory()) indexes += Number(stat.blocks) * 512
    }
    if (scan.account('indexes') !== indexes) say(`indeksy: ${scan.account('indexes')} zamiast ${indexes}`)
    for (const [path, nodes] of scan.byPath) {
      if (path === '\\') continue
      const stat = seen.get(path)
      if (!stat || nodes.length !== 1) { say(`w skanie, a nie na dysku albo dwa razy: ${path}`); continue }
      const i = nodes[0]!
      const flags = scan.flags[i]!
      if (Number(stat.ino) !== scan.record[i]) say(`${path}: rekord ${scan.record[i]} zamiast ${stat.ino}`)
      if (Number(stat.mtimeNs / 1_000_000_000n) !== scan.mtime[i]) say(`${path}: czas zmiany ${scan.mtime[i]} zamiast ${stat.mtimeNs}`)
      if (flags & F.REPARSE) continue
      if (stat.isDirectory() !== ((flags & F.DIR) !== 0)) say(`${path}: folder czy plik`)
      if (!stat.isFile()) continue
      if (Number(stat.size) !== scan.size[i]) say(`${path}: długość ${scan.size[i]} zamiast ${stat.size}`)
      if ((Number(stat.nlink) - disk.namespaces(scan.record[i]!).filter((n) => n === 2).length > 1) !== ((flags & (F.LINK | F.MULTI)) !== 0)) say(`${path}: liczba nazw ${stat.nlink}`)
      if (flags & (F.LINK | F.STREAMS)) continue
      const clusters = flags & F.RESIDENT ? 0 : Number(stat.blocks) * 512
      if (clusters !== scan.alloc[i] && clusters + disk.otherBytes(scan.record[i]!) !== scan.alloc[i]) say(`${path}: na dysku ${scan.alloc[i]} zamiast ${clusters}`)
    }
  }, 'ro,streams_interface=windows')
  disk.close()
  return { scan, problems }
}

// ---- the image byte by byte

interface Run {
  vcn: number
  lcn: number
  length: number
}

export interface Attribute {
  type: number
  /** Offset in the record. */
  at: number
  length: number
  resident: boolean
  name: string
}

export const ATTR = { info: 0x10, list: 0x20, name: 0x30, data: 0x80, index: 0xa0, bitmap: 0xb0, reparse: 0xc0 } as const

/** Reads and changes the metadata of an image that is not mounted. Written apart from the engine, for small healthy images. */
export class Disk {
  private readonly fd: number
  readonly sectorBytes: number
  readonly clusterBytes: number
  readonly clusters: number
  readonly recordBytes: number
  readonly mft: Run[]

  constructor(file: string) {
    this.fd = openSync(file, 'r+')
    const boot = this.read(0, 512)
    this.sectorBytes = boot.readUInt16LE(0x0b)
    const code = boot[0x0d]!
    this.clusterBytes = this.sectorBytes * (code > 128 ? 2 ** (256 - code) : code)
    this.clusters = Math.floor((Number(boot.readBigUInt64LE(0x28)) * this.sectorBytes) / this.clusterBytes)
    const record = boot.readInt8(0x40)
    this.recordBytes = record > 0 ? record * this.clusterBytes : 2 ** -record
    const first = this.unfix(this.read(Number(boot.readBigUInt64LE(0x30)) * this.clusterBytes, this.recordBytes))
    this.mft = this.runs(first, this.find(first, ATTR.data)!)
    // A table in many pieces: the rest of its list lies in other records, each in a part that is known by then.
    for (const { type, record: other } of this.list(first)) {
      if (type !== ATTR.data || other === 0) continue
      const b = this.record(other)
      for (const a of this.attributes(b)) if (a.type === ATTR.data) this.mft.push(...this.runs(b, a))
    }
  }

  /** The entries of a record's list of attributes, with the record each one points to. */
  list(b: Buffer): { type: number; record: number }[] {
    const a = this.find(b, ATTR.list)
    if (!a) return []
    const value = a.resident
      ? b.subarray(this.value(b, a), this.value(b, a) + b.readUInt32LE(a.at + 0x10))
      : Buffer.concat(this.runs(b, a).map((run) => this.read(run.lcn * this.clusterBytes, run.length * this.clusterBytes))).subarray(0, Number(b.readBigUInt64LE(a.at + 0x30)))
    const found: { type: number; record: number }[] = []
    for (let at = 0; at < value.length; at += value.readUInt16LE(at + 4)) found.push({ type: value.readUInt32LE(at), record: value.readUIntLE(at + 16, 6) })
    return found
  }

  /** Changes the entries of a file's list of attributes one by one, wherever the list lies. */
  changeList(record: number, work: (entry: Buffer) => void): void {
    const each = (value: Buffer): void => { for (let at = 0; at < value.length; at += value.readUInt16LE(at + 4)) work(value.subarray(at, at + value.readUInt16LE(at + 4))) }
    this.change(record, (b) => {
      const a = this.find(b, ATTR.list)!
      if (a.resident) return each(b.subarray(this.value(b, a), this.value(b, a) + b.readUInt32LE(a.at + 0x10)))
      const run = this.runs(b, a)[0]!
      const value = this.read(run.lcn * this.clusterBytes, Number(b.readBigUInt64LE(a.at + 0x30)))
      each(value)
      this.write(run.lcn * this.clusterBytes, value)
    })
  }

  /** A record as it lies on the disk, with fresh marks at the ends of its sectors. */
  packed(b: Buffer): Buffer {
    const copy = Buffer.from(b)
    const from = copy.readUInt16LE(4)
    for (let i = 1; i < copy.readUInt16LE(6); i++) {
      copy.copyWithin(from + i * 2, i * 512 - 2, i * 512)
      copy.copyWithin(i * 512 - 2, from, from + 2)
    }
    return copy
  }

  close(): void {
    closeSync(this.fd)
  }

  read(at: number, bytes: number): Buffer {
    const b = Buffer.alloc(bytes)
    readSync(this.fd, b, 0, bytes, at)
    return b
  }

  write(at: number, b: Buffer): void {
    writeSync(this.fd, b, 0, b.length, at)
  }

  /** Where a record lies on the disk. */
  place(record: number): number {
    const offset = record * this.recordBytes
    const vcn = Math.floor(offset / this.clusterBytes)
    const run = this.mft.find((r) => vcn >= r.vcn && vcn < r.vcn + r.length)
    if (!run) throw new Error(`rekord ${record} poza tablicą`)
    return (run.lcn + vcn - run.vcn) * this.clusterBytes + (offset % this.clusterBytes)
  }

  private unfix(b: Buffer): Buffer {
    const from = b.readUInt16LE(4)
    for (let i = 1; i < b.readUInt16LE(6); i++) b.copyWithin(i * 512 - 2, from + i * 2, from + i * 2 + 2)
    return b
  }

  record(number: number): Buffer {
    return this.unfix(this.read(this.place(number), this.recordBytes))
  }

  saveRecord(number: number, b: Buffer): void {
    this.write(this.place(number), this.packed(b))
  }

  change(number: number, work: (b: Buffer) => void): void {
    const b = this.record(number)
    work(b)
    this.saveRecord(number, b)
  }

  attributes(b: Buffer): Attribute[] {
    const found: Attribute[] = []
    for (let at = b.readUInt16LE(0x14); b.readUInt32LE(at) !== 0xffffffff; at += b.readUInt32LE(at + 4)) {
      const nameAt = at + b.readUInt16LE(at + 10)
      found.push({ type: b.readUInt32LE(at), at, length: b.readUInt32LE(at + 4), resident: b[at + 8] === 0, name: b.toString('utf16le', nameAt, nameAt + b[at + 9]! * 2) })
    }
    return found
  }

  find(b: Buffer, type: number, name = ''): Attribute | undefined {
    return this.attributes(b).find((a) => a.type === type && a.name === name)
  }

  /** Where the value of a resident attribute starts in the record. */
  value(b: Buffer, a: Attribute): number {
    return a.at + b.readUInt16LE(a.at + 0x14)
  }

  runs(b: Buffer, a: Attribute): Run[] {
    const runs: Run[] = []
    let at = a.at + b.readUInt16LE(a.at + 0x20)
    let vcn = Number(b.readBigInt64LE(a.at + 0x10))
    let lcn = 0
    while (b[at] !== 0) {
      const lengthBytes = b[at]! & 15
      const offsetBytes = b[at]! >> 4
      const length = b.readIntLE(at + 1, lengthBytes)
      if (offsetBytes > 0) {
        lcn += b.readIntLE(at + 1 + lengthBytes, offsetBytes)
        runs.push({ vcn, lcn, length })
      }
      vcn += length
      at += 1 + lengthBytes + offsetBytes
    }
    return runs
  }

  /** What a file takes besides its main stream, and a folder besides its index, in its first record: `lstat` leaves it out. */
  otherBytes(record: number): number {
    const b = this.record(record)
    return this.attributes(b)
      .filter((a) => !a.resident && !(a.type === ATTR.data && a.name === '') && a.name !== '$I30')
      .reduce((sum, a) => sum + this.runs(b, a).reduce((clusters, run) => clusters + run.length, 0) * this.clusterBytes, 0)
  }

  /** Names of a file as its first record has them, by namespace; 2 is the short name (8.3). */
  namespaces(record: number): number[] {
    const b = this.record(record)
    return this.attributes(b).filter((a) => a.type === ATTR.name).map((a) => b[this.value(b, a) + 0x41]!)
  }

  /** Clusters marked in $Bitmap, up to the last one of the volume. */
  usedClusters(): number {
    const b = this.record(6)
    let used = 0
    for (const run of this.runs(b, this.find(b, ATTR.data)!)) {
      const piece = this.read(run.lcn * this.clusterBytes, run.length * this.clusterBytes)
      const from = run.vcn * this.clusterBytes * 8
      const bits = Math.min(piece.length * 8, this.clusters - from)
      for (let i = 0; i < bits; i++) if (piece[i >> 3]! & (1 << (i & 7))) used++
    }
    return used
  }
}
