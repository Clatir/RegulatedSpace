/** The file table itself: in many pieces, unreadable in places, changing while it is read. */
import { linkSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { view, type Scan } from './czytnik'
import { ATTR, buildCli, cli, compare, Disk, Image, makeHoles, MIB, type ImageOptions } from './parser-obrazy'

const images: Image[] = []
const image = (options?: ImageOptions): Image => {
  const made = new Image(options)
  images.push(made)
  return made
}

beforeAll(buildCli)
afterEach(() => images.splice(0).forEach((i) => i.remove()))

/** Holes of one cluster are all the table finds when it grows, so its list of fragments no longer fits in record 0. */
function brokenTable(): Image {
  const disk = image({ cluster: 1024, bytes: 24 * MIB })
  disk.mounted((root) => {
    const files = makeHoles(root, 1024)
    for (let i = 0; i < files * 0.6; i++) writeFileSync(join(root, `g${i}`), '')
  })
  return disk
}

/** Puts the list of attributes of record 0 inside the record, in the place of its times, and gives its clusters back. */
function moveListIn(raw: Disk): void {
  const b = raw.record(0)
  const list = raw.find(b, ATTR.list)!
  const run = raw.runs(b, list)[0]!
  const entries: Buffer[] = []
  const value = raw.read(run.lcn * raw.clusterBytes, Number(b.readBigUInt64LE(list.at + 0x30)))
  for (let at = 0; at < value.length; at += value.readUInt16LE(at + 4)) {
    if (value.readUInt32LE(at) >= ATTR.data) entries.push(value.subarray(at, at + value.readUInt16LE(at + 4)))
  }
  const head = Buffer.alloc(24)
  const content = Buffer.concat(entries)
  head.writeUInt32LE(ATTR.list, 0)
  head.writeUInt32LE(24 + content.length, 4)
  head.writeUInt32LE(content.length, 0x10)
  head.writeUInt16LE(24, 0x14)
  const from = b.readUInt16LE(0x14)
  const rest = b.subarray(list.at + list.length, b.readUInt32LE(0x18))
  const attributes = Buffer.concat([head, content, rest])
  if (from + attributes.length > raw.recordBytes) throw new Error(`lista ma ${content.length} B i się nie mieści`)
  raw.change(0, (record) => {
    attributes.copy(record, from)
    record.writeUInt32LE(from + attributes.length, 0x18)
  })
  const bitmap = raw.record(6)
  const map = raw.runs(bitmap, raw.find(bitmap, ATTR.data)!)[0]!.lcn * raw.clusterBytes + (run.lcn >> 3)
  const byte = raw.read(map, 1)
  byte[0]! &= ~(1 << (run.lcn & 7))
  raw.write(map, byte)
}

describe('tablica w wielu kawałkach', () => {
  it('lista atrybutów rekordu 0 poza rekordem i w nim', () => {
    const disk = brokenTable()
    const first = compare(disk)
    expect(first.problems).toEqual([])
    const raw = new Disk(disk.file)
    const pieces = (): number => raw.list(raw.record(0)).filter((e) => e.type === ATTR.data && e.record !== 0).length
    expect(raw.find(raw.record(0), ATTR.list)!.resident).toBe(false)
    expect(pieces()).toBeGreaterThan(0)
    expect(raw.mft.length).toBeGreaterThan(200)
    moveListIn(raw)
    expect(raw.find(raw.record(0), ATTR.list)!.resident).toBe(true)
    expect(pieces()).toBeGreaterThan(0)
    const used = raw.usedClusters() * raw.clusterBytes
    raw.close()
    const scan = disk.scan()
    expect(scan.header.skipped).toEqual([])
    expect(scan.total).toBe(used)
    expect(scan.n).toBe(first.scan.n)
    expect(scan.account('mft')).toBe(first.scan.account('mft') - 1024)
  })

  it('brakujący kawałek listy: reszta jest policzona, a brak ma miejsce i powód', () => {
    const disk = brokenTable()
    const whole = disk.scan()
    const raw = new Disk(disk.file)
    const lost = raw.list(raw.record(0)).filter((e) => e.type === ATTR.data && e.record !== 0).map((e) => e.record)[0]!
    raw.change(lost, (b) => b.writeUInt16LE(0, 0x16))
    raw.close()
    const scan = disk.scan()
    expect(scan.n).toBeGreaterThan(100)
    expect(scan.n).toBeLessThan(whole.n)
    expect(scan.header.skipped.length).toBeGreaterThan(0)
    expect(scan.header.skipped[0]).toMatchObject({ path: 'T:\\$MFT', reason: 'damaged' })
    expect(scan.header.skipped[0]!.detail).toMatch(/^Brakuje części tablicy plików: wpisy od \d+ do \d+\.$/)
  })

  it('uszkodzony początek tablicy czyta z kopii', () => {
    const disk = image()
    disk.mounted((root) => writeFileSync(join(root, 'plik'), randomBytes(5000)))
    const raw = new Disk(disk.file)
    raw.write(raw.place(0), Buffer.alloc(1024))
    raw.close()
    const scan = disk.scan()
    expect(view(scan, '\\plik').alloc).toBe(8192)
    expect(scan.header.skipped).toEqual([{ path: 'T:\\$MFT', reason: 'damaged', detail: 'Wpis nr 0 w tablicy plików jest uszkodzony: brakuje znacznika FILE.' }])
  })
})

describe('błędy odczytu', () => {
  it('zły sektor zabiera jeden rekord, nie cały blok', () => {
    const disk = image()
    disk.mounted((root) => { for (let i = 0; i < 500; i++) writeFileSync(join(root, `plik ${i}`), randomBytes(3000)) })
    const whole = disk.scan()
    const raw = new Disk(disk.file)
    const { record } = view(whole, '\\plik 250')
    const at = raw.place(record)
    raw.close()
    const scan = disk.scan('--fail', `${at + 512}-${at + 1024}`)
    expect(scan.header.skipped).toEqual([{ path: 'T:\\$MFT', reason: 'damaged', detail: `Wpis nr ${record} w tablicy plików: dysk zwraca błąd odczytu.` }])
    expect(scan.n).toBe(whole.n - 1)
    expect(whole.total - scan.total).toBe(4096)
  })

  it('nieczytelna mapa zajętości to brak danych, a nie zero', () => {
    const disk = image()
    const raw = new Disk(disk.file)
    const b = raw.record(6)
    const at = raw.runs(b, raw.find(b, ATTR.data)!)[0]!.lcn * raw.clusterBytes
    raw.close()
    const scan = disk.scan('--fail', `${at}-${at + 512}`, '--used', '5000000', '--free', '1000')
    expect(scan.header.bitmapUsed).toBeNull()
    expect(scan.account('reserved')).toBe(0)
    expect(scan.header.skipped).toEqual([{ path: 'T:\\$Bitmap', reason: 'damaged', detail: 'Mapa zajętości dysku jest nieczytelna.' }])
    expect(disk.scan('--fail', `${at}-${at + 512}`, '--used', '5000000', '--free', '1000', '--reserved', '4096').account('reserved')).toBe(4096)
  })

  it('dysk, który przestał odpowiadać, kończy skan opisanym błędem', () => {
    const disk = image({ bytes: 64 * MIB })
    disk.mounted((root) => { for (let i = 0; i < 12_000; i++) writeFileSync(join(root, `${i}`), '') })
    const raw = new Disk(disk.file)
    const from = raw.place(64)
    raw.close()
    const run = cli('scan', disk.file, join(disk.folder, 'w'), '--fail', `${from}-${64 * MIB}`)
    expect(run).toMatchObject({ status: 1, err: 'NtfsException: Dysk nie oddaje danych: za dużo błędów odczytu tablicy plików.\n' })
  })

  it('co innego niż NTFS', () => {
    const disk = image()
    const raw = new Disk(disk.file)
    raw.write(3, Buffer.from('MSDOS5.0'))
    raw.close()
    expect(cli('scan', disk.file, join(disk.folder, 'w'))).toMatchObject({ status: 1, err: 'NtfsException: To nie jest dysk NTFS albo jego pierwszy sektor jest uszkodzony.\n' })
  })
})

describe('dysk zmienia się w trakcie skanu', () => {
  const setup = (): { disk: Image; whole: Scan; raw: Disk } => {
    const disk = image()
    disk.mounted((root) => {
      mkdirSync(join(root, 'folder'))
      for (let i = 0; i < 20; i++) writeFileSync(join(root, 'folder', `plik ${i}`), randomBytes(5000))
      writeFileSync(join(root, 'wiele nazw'), randomBytes(5000))
      for (let i = 0; i < 30; i++) linkSync(join(root, 'wiele nazw'), join(root, `dowiązanie z długą nazwą ${i}`))
    })
    return { disk, whole: disk.scan(), raw: new Disk(disk.file) }
  }
  const same = (a: Scan, b: Scan): void => {
    expect(a.header.skipped).toEqual([])
    expect(a.total).toBe(b.total)
    expect([...a.byPath.keys()].sort()).toEqual([...b.byPath.keys()].sort())
  }
  /** What the first read of a record shows; the second one shows the truth. */
  const at = (raw: Disk, record: number, offset: number, hex: string): string => `${raw.place(record) + offset}:${hex}`

  it('rekord w połowie zapisu: drugi odczyt jest dobry', () => {
    const { disk, whole, raw } = setup()
    const record = view(whole, '\\folder\\plik 7').record
    same(disk.scan('--first', [at(raw, record, 510, 'ffff'), at(raw, view(whole, '\\folder').record, 0, '42414144')].join(',')), whole)
    raw.close()
  })

  it('folder widoczny dopiero przy drugim odczycie nie robi sierot', () => {
    const { disk, whole, raw } = setup()
    const { record } = view(whole, '\\folder')
    same(disk.scan('--first', at(raw, record, 0x16, '0000')), whole)
    same(disk.scan('--first', at(raw, record, 0x10, '7700')), whole)
    raw.close()
  })

  it('rekord główny widoczny dopiero przy drugim odczycie nie gubi rozszerzeń', () => {
    const { disk, whole, raw } = setup()
    const { record } = view(whole, '\\wiele nazw')
    expect(raw.find(raw.record(record), ATTR.list)).toBeTruthy()
    same(disk.scan('--first', at(raw, record, 0x16, '0000')), whole)
    raw.close()
  })

  it('tablica dłuższa niż na początku skanu', () => {
    const { disk, whole, raw } = setup()
    const b = raw.record(0)
    const data = raw.find(b, ATTR.data)!
    const short = Buffer.alloc(16)
    for (const place of [0, 8]) short.writeBigInt64LE(66n * 1024n, place)
    same(disk.scan('--first', `${raw.place(0) + data.at + 0x30}:${short.toString('hex')}`), whole)
    raw.close()
  })
})

it('przerwanie w dowolnym momencie', () => {
  const disk = image()
  disk.mounted((root) => { for (let i = 0; i < 200; i++) writeFileSync(join(root, `plik ${i}`), 'x') })
  let last = 0
  for (const question of [0, 1, 2, 3, 4, 5, 8, 12, 16]) {
    const run = cli('scan', disk.file, join(disk.folder, 'w'), '--cancel', String(question))
    expect(run).toMatchObject({ status: 4, err: 'Przerwano\n' })
    last = question
  }
  expect(last).toBe(16)
  expect(cli('scan', disk.file, join(disk.folder, 'w'), '--cancel', '100000').status).toBe(0)
})
