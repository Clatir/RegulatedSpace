/** The file table itself: in many pieces, unreadable in places, changing while it is read. */
import { appendFileSync, copyFileSync, linkSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { readScan, view, type Scan } from './czytnik'
import { randomWork, seeded } from './losowe'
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
    if (value.readUInt32LE(at) >= ATTR.data || value.readUIntLE(at + 16, 6) !== 0) entries.push(value.subarray(at, at + value.readUInt16LE(at + 4)))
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
    expect(scan.header.skipped[0]!.detail).toMatch(/^Brakuje części spisu plików: wpisy od \d+ do \d+\.$/)
  })

  it('uszkodzony początek tablicy czyta z kopii', () => {
    const disk = image()
    disk.mounted((root) => writeFileSync(join(root, 'plik'), randomBytes(5000)))
    const raw = new Disk(disk.file)
    raw.write(raw.place(0), Buffer.alloc(1024))
    raw.close()
    const scan = disk.scan()
    expect(view(scan, '\\plik').alloc).toBe(8192)
    expect(scan.header.skipped).toEqual([{ path: 'T:\\$MFT', reason: 'damaged', detail: 'Wpis nr 0 w spisie plików jest uszkodzony: brakuje znacznika FILE.' }])
  })
})

describe('błędy odczytu', () => {
  it('dalszy ciąg tablicy jest czytany, gdy poprzedni jest jeszcze liczony, a wynik jest ten sam', () => {
    const disk = image({ bytes: 64 * MIB })
    // More than two of the blocks the table is read in.
    disk.mounted((root) => { for (let i = 0; i < 9000; i++) writeFileSync(join(root, `p${i}`), 'x'.repeat(i % 900)) })
    expect(compare(disk).problems).toEqual([])
    const { out } = cli('scan', disk.file, join(disk.folder, 'w'))
    expect(Number(/z wyprzedzeniem: (\d+), na darmo: 0\n/.exec(out)?.[1]), out).toBeGreaterThan(1)
  })

  it('zły sektor zabiera jeden rekord, nie cały blok', () => {
    const disk = image()
    disk.mounted((root) => { for (let i = 0; i < 500; i++) writeFileSync(join(root, `plik ${i}`), randomBytes(3000)) })
    const whole = disk.scan()
    const raw = new Disk(disk.file)
    const { record } = view(whole, '\\plik 250')
    const at = raw.place(record)
    raw.close()
    const scan = disk.scan('--fail', `${at + 512}-${at + 1024}`)
    expect(scan.header.skipped).toEqual([{ path: 'T:\\$MFT', reason: 'damaged', detail: `Wpis nr ${record} w spisie plików: dysk zwraca błąd odczytu.` }])
    expect(scan.n).toBe(whole.n - 1)
    expect(whole.total - scan.total).toBe(4096)
  })

  it('nieczytelna mapa zajętości to brak danych, a nie zero', () => {
    const disk = image()
    const raw = new Disk(disk.file)
    const b = raw.record(6)
    const at = raw.runs(b, raw.find(b, ATTR.data)!)[0]!.lcn * raw.clusterBytes
    raw.close()
    const scan = disk.scan('--fail', `${at}-${at + 512}`, '--used', '5000000', '--free', '1000', '--reserved', '0')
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
    expect(run).toMatchObject({ status: 1, err: 'NtfsException: Dysk nie oddaje danych: za dużo błędów odczytu spisu plików.\n' })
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

  it('stara nazwa w dalszym rekordzie pliku nie robi sierot', () => {
    const { disk, whole, raw } = setup()
    const { record } = view(whole, '\\wiele nazw')
    const other = raw.list(raw.record(record)).find((e) => e.type === ATTR.name && e.record !== record)!.record
    const b = raw.record(other)
    const name = raw.value(b, raw.find(b, ATTR.name)!)
    b.writeUInt16LE(b.readUInt16LE(name + 6) + 5, name + 6)
    same(disk.scan('--first', at(raw, other, 0, raw.packed(b).toString('hex'))), whole)
    raw.close()
  })

  it('gdy suma nie zgadza się z Windowsem, bo dysk się zmienił, tablica jest czytana jeszcze raz', () => {
    const { disk, raw } = setup()
    disk.mounted((root) => writeFileSync(join(root, 'skasowany w trakcie'), randomBytes(MIB)))
    const before = disk.scan()
    const { record } = view(before, '\\skasowany w trakcie')
    // The first reading still sees the file, Windows and every later reading no longer do.
    const seen = at(raw, record, 0, raw.packed(raw.record(record)).toString('hex'))
    disk.mounted((root) => unlinkSync(join(root, 'skasowany w trakcie')))
    const whole = disk.scan()
    expect(before.total - whole.total).toBeGreaterThanOrEqual(MIB)
    const windows = ['--used', String(whole.total), '--free', '0', '--reserved', '0']
    const old = disk.scan('--first', seen, ...windows)
    expect(old.total).toBeGreaterThan(whole.total)
    const again = disk.scan('--first', seen, ...windows, '--settle', '50')
    expect(again.byPath.has('\\skasowany w trakcie')).toBe(false)
    same(again, whole)
    // The change is told from the start of the scan, not from the start of the second reading.
    const counted = disk.scan('--first', seen, ...windows, '--settle', '50', '--before', String(whole.total + 5 * MIB))
    expect(counted.header.windows.usedBefore).toBe(whole.total + 5 * MIB)
    // Once more and no further: a difference that stays has to be seen.
    expect(disk.scan(...windows.with(1, String(whole.total + 64 * MIB)), '--settle', '50').total).toBe(whole.total)
    raw.close()
  })

  it('drugi odczyt samego dysku czeka, aż mapa zgodzi się z Windowsem, a nie tylko pierwsze sekundy', () => {
    const { disk, raw } = setup()
    disk.mounted((root) => writeFileSync(join(root, 'skasowany w trakcie'), randomBytes(MIB)))
    const { record } = view(disk.scan(), '\\skasowany w trakcie')
    const b = raw.record(record)
    const run = raw.runs(b, raw.find(b, ATTR.data)!)[0]!
    const bitmap = raw.record(6)
    const bits = raw.runs(bitmap, raw.find(bitmap, ATTR.data)!)[0]!.lcn * raw.clusterBytes + (run.lcn >> 3)
    const late = (place: number, bytes: Buffer): string => `700ms@${place}:${bytes.toString('hex')}`
    // Windows has already forgotten the file; the table and the map on the disk are written down only later.
    const seen = [late(raw.place(record), raw.packed(b)), late(bits, raw.read(bits, run.length >> 3))].join(',')
    disk.mounted((root) => unlinkSync(join(root, 'skasowany w trakcie')))
    const whole = disk.scan()
    const again = disk.scan('--first', seen, '--used', String(whole.total), '--free', '0', '--reserved', '0', '--settle', '200')
    expect(again.byPath.has('\\skasowany w trakcie')).toBe(false)
    same(again, whole)
    raw.close()
  })

  /** What the bar in the window goes through; nothing said for a second looks like a program that hangs. */
  const bar = (disk: Image, ...options: string[]): { phases: string; bar: string; silent: number } => {
    const { status, out, err } = cli('scan', disk.file, join(disk.folder, 'w'), ...options)
    expect({ status, err }).toEqual({ status: 0, err: '' })
    const [, phases, silent, said] = /^fazy (.*); cisza (\d+) ms; pasek: (.*)$/m.exec(out)!
    return { phases: phases!, bar: said!, silent: Number(silent) }
  }
  const settle = ['--settle', '1500']

  it('pasek nigdy nie wraca, każda faza dochodzi do końca, a czekanie na Windows ma swoją nazwę', () => {
    const { disk, whole, raw } = setup()
    expect(bar(disk)).toMatchObject({ phases: 'mft names write', bar: 'dobrze' })
    const torn = at(raw, view(whole, '\\folder').record, 0, '42414144')
    const waits = bar(disk, '--first', `1-2@${torn}`, ...settle)
    expect(waits).toMatchObject({ phases: 'mft changes names write', bar: 'dobrze' })
    // A sum that never agrees: every pause there is, and then the whole table once more.
    const twice = bar(disk, '--used', String(whole.total + 64 * MIB), '--free', '0', '--reserved', '0', ...settle)
    expect(twice).toMatchObject({ phases: 'mft names changes write', bar: 'dobrze' })
    for (const { silent } of [waits, twice]) expect(silent).toBeLessThan(1000)
    raw.close()
  })

  describe('Windows wie więcej, niż zdążył zapisać na dysku', () => {
    /** The disk stays as it was before the work; what Windows says about itself is in the second file. */
    const behind = (disk: Image, work: (root: string) => void, mount?: string): { live: string; now: Scan; ask: (...more: string[]) => Scan; count: (...more: string[]) => Asked } => {
      const live = join(disk.folder, 'teraz.img')
      copyFileSync(disk.file, live)
      disk.mounted(work, mount, live)
      const now = disk.scanFile(live)
      const options = ['--used', String(now.total), '--free', '0', '--reserved', '0', '--settle', '50', '--live', live]
      const count = (...more: string[]): Asked => {
        const { status, out, err } = cli('scan', disk.file, join(disk.folder, 'w'), ...options, ...more)
        const [reads, questions] = (/odczyty (\d+), pytania (\d+)$/m.exec(out) ?? []).slice(1).map(Number)
        return { status, err, reads: reads ?? -1, questions: questions ?? -1 }
      }
      return { live, now, ask: (...more) => disk.scan(...options, ...more), count }
    }
    interface Asked { status: number | null; err: string; reads: number; questions: number }
    const sizes = (s: Scan): string[] => s.paths.map((path, i) => `${path} ${s.alloc[i]} ${s.size[i]}`).sort()
    const change = (root: string): void => {
      unlinkSync(join(root, 'skasowany'))
      writeFileSync(join(root, 'nowy'), randomBytes(3 * MIB))
      appendFileSync(join(root, 'folder', 'plik 3'), randomBytes(2 * MIB))
      mkdirSync(join(root, 'inny'))
      renameSync(join(root, 'przeniesiony'), join(root, 'inny', 'przeniesiony'))
      renameSync(join(root, 'z zawartością'), join(root, 'inny', 'pod nową nazwą'))
      for (let i = 0; i < 300; i++) writeFileSync(join(root, 'inny', `${i}`), '')
      unlinkSync(join(root, 'dowiązanie z długą nazwą 7'))
    }
    const started = (): Image => {
      const { disk, raw } = setup()
      raw.close()
      disk.mounted((root) => {
        mkdirSync(join(root, 'z zawartością', 'głębiej'), { recursive: true })
        for (const name of ['skasowany', 'przeniesiony', 'z zawartością/głębiej/plik']) writeFileSync(join(root, name), randomBytes(MIB))
      })
      return disk
    }

    it('drugi odczyt pyta Windowsa: pliki usunięty, dodany, większy, przeniesiony i folder z zawartością są takie jak teraz', () => {
      const disk = started()
      const old = disk.scan()
      const { live, now, ask } = behind(disk, change)
      expect(Math.abs(old.total - now.total)).toBeGreaterThan(MIB)
      const asked = ask()
      expect(asked.byPath.has('\\skasowany')).toBe(false)
      expect(asked.byPath.has('\\przeniesiony')).toBe(false)
      expect(asked.byPath.has('\\inny\\pod nową nazwą\\głębiej\\plik')).toBe(true)
      expect(sizes(asked)).toEqual(sizes(now))
      expect(asked.header.windows).toMatchObject({ usedAfter: now.total })
      const seen = bar(disk, '--used', String(now.total), '--free', '0', '--reserved', '0', ...settle, '--live', live)
      expect(seen).toMatchObject({ phases: 'mft names changes write', bar: 'dobrze' })
      expect(seen.silent).toBeLessThan(1000)
      expect(asked.header.bitmapUsed).toBe(now.header.bitmapUsed)
      same(asked, now)
    })

    it('gdy Windows odmówi od razu albo w połowie, dysk jest czytany drugi raz jak dotąd', () => {
      const disk = started()
      const old = disk.scan()
      const { ask } = behind(disk, change)
      for (const answers of ['0', '100']) expect(sizes(ask('--answers', answers))).toEqual(sizes(old))
    })

    it('odmowa jest znana, zanim cała tablica zostanie na darmo przeczytana drugi raz', () => {
      const { count } = behind(started(), change)
      const [first, later] = ['0', '1'].map((answers) => count('--answers', answers).reads)
      expect(first).toBeLessThan(later!)
    })

    it('usunięty folder z tysiącami plików to kilka pytań, a nie tysiące', () => {
      const disk = started()
      disk.mounted((root) => { mkdirSync(join(root, 'dużo')); for (let i = 0; i < 3000; i++) writeFileSync(join(root, 'dużo', `${i}`), '') })
      const { now, ask, count } = behind(disk, (root) => { rmSync(join(root, 'dużo'), { recursive: true }); unlinkSync(join(root, 'skasowany')) })
      expect(sizes(ask())).toEqual(sizes(now))
      expect(count().questions).toBeLessThan(200)
    })

    it('własne pliki NTFS z folderu $Extend, których nie ma w dzienniku, też są takie jak teraz', () => {
      // Every link has its entry in $Extend\$Reparse.
      const { now, ask } = behind(started(), (root) => {
        writeFileSync(join(root, 'nowy'), randomBytes(MIB))
        for (let i = 0; i < 300; i++) symlinkSync('cel', join(root, `link ${i}`))
      }, 'streams_interface=windows,special_files=wsl')
      const asked = ask()
      expect(asked.header.accounts).toEqual(now.header.accounts)
      same(asked, now)
    })

    it('to, co zmieniło się podczas czekania na niezgodny plik, też jest w wyniku', () => {
      const disk = image({ cluster: 1024, bytes: 24 * MIB })
      disk.mounted((root) => { makeHoles(root, 1024); writeFileSync(join(root, 'A'), randomBytes(1_200_000)); writeFileSync(join(root, 'znika'), randomBytes(9000)) })
      // The list of its parts is not on the disk yet, so the scan waits and looks again.
      const { live, ask } = behind(disk, (root) => appendFileSync(join(root, 'A'), randomBytes(1_300_000)))
      const then = join(disk.folder, 'potem.img')
      copyFileSync(live, then)
      disk.mounted((root) => { unlinkSync(join(root, 'znika')); writeFileSync(join(root, 'nowy'), randomBytes(5000)) }, undefined, then)
      const asked = ask('--then', then)
      const others = (s: Scan): string[] => sizes(s).filter((line) => !line.startsWith('\\A '))
      expect(others(asked)).toEqual(others(disk.scanFile(then)))
    })

    it('dziura w tablicy z przerwanego odczytu nie zostaje w wyniku następnego', () => {
      const disk = brokenTable()
      const { count, ask } = behind(disk, (root) => unlinkSync(join(root, 'f1')))
      const raw = new Disk(disk.file)
      const part = raw.list(raw.record(0)).filter((e) => e.type === ATTR.data && e.record !== 0).map((e) => e.record)[0]!
      // The second reading cannot follow the table to its end: its map, read twice, is caught in the middle of a write.
      const gap = [4, 6].map((n) => `${n}-${n}@${at(raw, part, 510, 'aa55')}`).join(',')
      raw.close()
      const far = ['--used', String(64 * MIB)]
      expect(ask('--first', gap, ...far).header.skipped).toEqual([expect.objectContaining({ detail: expect.stringContaining('Brakuje części spisu plików') })])
      const { questions } = count('--first', gap, ...far)
      // The last question is refused, when the gap is already known.
      same(ask('--first', gap, ...far, '--answers', String(questions - 1)), disk.scan())
    })

    it('plik z nieczytelnym spisem, o którym dziennik milczy, nie znika z listy pominiętych', () => {
      const { disk, raw } = setup()
      const { record } = view(disk.scan(), '\\wiele nazw')
      for (const other of new Set(raw.list(raw.record(record)).map((e) => e.record))) {
        if (other !== record) raw.change(other, (b) => b.writeUInt16LE(b.readUInt16LE(0x16) & ~1, 0x16))
      }
      raw.change(record, (b) => { for (const place of [0x30, 0x38]) b.writeBigInt64LE(BigInt(2 * MIB), raw.find(b, ATTR.list)!.at + place) })
      raw.close()
      const live = join(disk.folder, 'teraz.img')
      copyFileSync(disk.file, live)
      const asked = disk.scan('--used', String(64 * MIB), '--free', '0', '--reserved', '0', '--settle', '50', '--live', live)
      expect(asked.header.skipped).toEqual([expect.objectContaining({ detail: expect.stringContaining('nie udało się odczytać spisu części') })])
    })

    it('„Przerwij” w trakcie pytań kończy skan, a nie tylko pytania', () => {
      const { count } = behind(started(), change)
      let last = 0
      for (let question = 0; ; question += 5) {
        const { status, err } = count('--cancel', String(question))
        if (status === 0) break
        expect({ status, err }).toEqual({ status: 4, err: 'Przerwano\n' })
        last = question
      }
      expect(last).toBeGreaterThan(20)
    })

    it('losowe zmiany (stałe ziarno): plik jest taki jak teraz albo ma miejsce i powód', () => {
      for (const seed of [177, 201]) {
        const disk = image({ cluster: 1024, bytes: 24 * MIB })
        const random = seeded(seed)
        disk.mounted((root) => { if (random() < 0.7) makeHoles(root, 1024); randomWork(root, random, 40, 'a') })
        const { now, ask } = behind(disk, (root) => randomWork(root, random, 5 + Math.floor(random() * 40), 'b'))
        const asked = ask('--used', String(now.total + 64 * MIB))
        const told = new Set(asked.header.skipped.map((s) => view(asked, s.path.slice(2)).record))
        const rest = (s: Scan): string[] => s.paths.flatMap((path, i) => told.has(s.record[i]!) ? [] : [`${path} ${s.alloc[i]} ${s.size[i]}`]).sort()
        expect(rest(asked), `ziarno ${seed}`).toEqual(rest(now))
      }
    })

    it('gdy suma się zgadza, Windows nie jest pytany', () => {
      const disk = started()
      const { count } = behind(disk, change)
      expect(count().questions).toBeGreaterThan(1)
      expect(count('--used', String(disk.scan().total)).questions).toBe(0)
    })

    describe('NTFS zapytany o uszkodzony wpis oznacza dysk do naprawy, więc skan o nic wtedy nie pyta', () => {
      const damages: [string, (raw: Disk, b: Buffer) => void][] = [
        ['bez znacznika', (_, b) => { b.write('BAAD') }],
        ['z atrybutem poza rekordem', (raw, b) => { b.writeUInt32LE(0x7ff8, raw.find(b, ATTR.data)!.at + 4) }],
        ['z niemożliwą listą fragmentów', (raw, b) => { const { at: place } = raw.find(b, ATTR.data)!; b[place + b.readUInt16LE(place + 0x20)] = 0xff }]
      ]
      it.each(damages)('wpis %s', (_, damage) => {
        const disk = started()
        const { now, count, ask } = behind(disk, change)
        const raw = new Disk(disk.file)
        const { record } = view(now, '\\folder\\plik 9')
        const b = raw.record(record)
        damage(raw, b)
        const bad = raw.packed(b)
        const place = raw.place(record)
        // Only the second reading sees it: Windows is asked about its journal, and about no record.
        const late = ['--first', `2-99@${place}:${bad.toString('hex')}`]
        expect(count(...late).questions).toBe(1)
        expect(ask(...late).header.skipped).toEqual([expect.objectContaining({ detail: expect.stringContaining(`Wpis nr ${record} `) })])
        // Caught once in the middle of a write is no damage.
        expect(count('--first', `2-2@${place}:${bad.toString('hex')}`).questions).toBeGreaterThan(20)
        raw.write(place, bad)
        raw.close()
        expect(count().questions).toBe(0)
      })
    })

    describe('pofragmentowany plik ma części w innych wpisach, a dziennik podaje tylko główny', () => {
      const broken = (bytes: number, work: (file: string) => void): { disk: Image; now: Scan; asked: Scan; parts: number[] } => {
        const disk = image({ cluster: 1024, bytes: 24 * MIB })
        disk.mounted((root) => { makeHoles(root, 1024); writeFileSync(join(root, 'A'), randomBytes(bytes)) })
        const { record } = view(disk.scan(), '\\A')
        const { live, now, ask } = behind(disk, (root) => work(join(root, 'A')))
        const parts = [disk.file, live].map((file) => {
          const raw = new Disk(file)
          const found = raw.list(raw.record(record)).filter((e) => e.record !== record).length
          raw.close()
          return found
        })
        return { disk, now, asked: ask(), parts }
      }

      it('usunięty: znikają też jego części', () => {
        const { now, asked, parts } = broken(2_500_000, unlinkSync)
        expect(parts[0]).toBeGreaterThan(2)
        expect(sizes(asked)).toEqual(sizes(now))
        same(asked, now)
      })

      it('skrócony: zostają tylko te części, które ma teraz', () => {
        const { now, asked, parts } = broken(2_500_000, (file) => truncateSync(file, 900_000))
        expect(parts[1]).toBeGreaterThan(0)
        expect(parts[1]).toBeLessThan(parts[0]!)
        expect(sizes(asked)).toEqual(sizes(now))
        same(asked, now)
      })

      it('stary spis z dysku tak samo długi jak nowy: brak nowej części ma miejsce i powód, a nie po cichu zły rozmiar', () => {
        const disk = image({ cluster: 1024, bytes: 24 * MIB })
        disk.mounted((root) => {
          makeHoles(root, 1024)
          writeFileSync(join(root, 'A'), randomBytes(300_000))
          for (let i = 0; i < 14; i++) linkSync(join(root, 'A'), join(root, `nazwa ${i}`))
        })
        const { record } = view(disk.scan(), '\\A')
        // One name less and one part more.
        const { live, now, ask } = behind(disk, (root) => { unlinkSync(join(root, 'nazwa 0')); appendFileSync(join(root, 'A'), randomBytes(300_000)) })
        const [before, after] = [disk.file, live].map((file) => {
          const raw = new Disk(file)
          const list = raw.list(raw.record(record))
          raw.close()
          return { entries: list.length, parts: new Set(list.map((e) => e.record)).size }
        })
        expect(after).toEqual({ entries: before!.entries, parts: before!.parts + 1 })
        const asked = ask()
        expect(view(asked, '\\A').alloc).toBeLessThan(view(now, '\\A').alloc)
        expect(asked.header.skipped).toEqual([expect.objectContaining({ path: 'T:\\A', reason: 'damaged', detail: expect.stringContaining('rozmiar może być błędny') })])
      })

      it('dłuższy, a spis jego części na dysku jest jeszcze stary: ma miejsce i powód, a nie po cichu zły rozmiar', () => {
        const { now, asked, parts } = broken(1_200_000, (file) => appendFileSync(file, randomBytes(1_300_000)))
        expect(parts[1]).toBeGreaterThan(parts[0]!)
        expect(asked.header.skipped).toEqual([expect.objectContaining({ path: 'T:\\A', reason: 'damaged', detail: expect.stringContaining('rozmiar może być błędny') })])
        expect(sizes(asked).filter((line) => !line.startsWith('\\A '))).toEqual(sizes(now).filter((line) => !line.startsWith('\\A ')))
      })
    })
  })

  describe('plik, którego części zmieniają miejsce', () => {
    const split = (): { disk: Image; whole: Scan; raw: Disk; record: number; parts: number[] } => {
      const disk = image({ cluster: 1024, bytes: 24 * MIB })
      disk.mounted((root) => { makeHoles(root, 1024); writeFileSync(join(root, 'A'), randomBytes(2_500_000)) })
      const whole = disk.scan()
      const raw = new Disk(disk.file)
      const { record } = view(whole, '\\A')
      const parts = [...new Set(raw.list(raw.record(record)).filter((e) => e.type === ATTR.data && e.record !== record).map((e) => e.record))]
      return { disk, whole, raw, record, parts }
    }
    const free = (raw: Disk, part: number): string => {
      const b = raw.record(part)
      b.writeUInt16LE(b.readUInt16LE(0x16) & ~1, 0x16)
      return raw.packed(b).toString('hex')
    }

    it('rekord główny sprzed podziału nie liczy pliku dwa razy', () => {
      const { disk, whole, raw, record } = split()
      const now = raw.record(record)
      // As it was before: the content in one piece and no list of attributes.
      const data = Buffer.alloc(0x50)
      const clusters = 2442
      data.writeUInt32LE(ATTR.data, 0)
      data.writeUInt32LE(0x50, 4)
      data[8] = 1
      data.writeBigInt64LE(BigInt(clusters - 1), 0x18)
      data.writeUInt16LE(0x40, 0x20)
      data.writeBigInt64LE(BigInt(clusters * 1024), 0x28)
      for (const place of [0x30, 0x38]) data.writeBigInt64LE(2_500_000n, place)
      data[0x40] = 0x22
      data.writeUInt16LE(clusters, 0x41)
      data.writeUInt16LE(1000, 0x43)
      const end = Buffer.alloc(8)
      end.writeUInt32LE(0xffffffff)
      const kept = raw.attributes(now).filter((a) => a.type === ATTR.info || a.type === ATTR.name).map((a) => now.subarray(a.at, a.at + a.length))
      const from = now.readUInt16LE(0x14)
      const attributes = Buffer.concat([...kept, data, end])
      const old = Buffer.from(now)
      attributes.copy(old, from)
      old.writeUInt32LE(from + attributes.length, 0x18)
      same(disk.scan('--first', at(raw, record, 0, raw.packed(old).toString('hex'))), whole)
      raw.close()
    })

    it('część przeczytana, zanim do pliku należała, nie znika', () => {
      const { disk, whole, raw, parts } = split()
      expect(parts.length).toBeGreaterThan(1)
      same(disk.scan('--first', parts.map((p) => at(raw, p, 0, free(raw, p))).join(',')), whole)
      raw.close()
    })

    it('zmiana, której Windows jeszcze nie zapisał na dysk: skan chwilę czeka, zanim nazwie ją uszkodzeniem', () => {
      const { disk, whole, raw, record, parts } = split()
      const late = `1-2@${at(raw, parts[0]!, 0, free(raw, parts[0]!))}`
      expect(disk.scan('--first', late).header.skipped).toEqual([expect.objectContaining({ path: 'T:\\A', detail: expect.stringContaining(`Wpis nr ${record} `) })])
      same(disk.scan('--first', late, '--settle', '50'), whole)
      raw.close()
    })

    it('wpis zajęty, zanim jego treść trafiła na dysk: skan czeka, zanim nazwie go uszkodzonym', () => {
      const { disk, whole, raw, record } = split()
      const late = `1-2@${at(raw, record, 0, '42414144')}`
      expect(disk.scan('--first', late).header.skipped).not.toEqual([])
      same(disk.scan('--first', late, '--settle', '50'), whole)
      raw.close()
    })

    it('część pliku w rekordzie dodanym do tablicy już po jej przeczytaniu dochodzi po czekaniu', () => {
      const { disk, whole, raw, parts } = split()
      const table = raw.record(0)
      const data = raw.attributes(table).find((a) => a.type === ATTR.data)!
      // The table still ends before the part of the file.
      const short = Buffer.alloc(16)
      for (const place of [0, 8]) short.writeBigInt64LE(BigInt(Math.min(...parts) * raw.recordBytes), place)
      const late = (n: number): string => `1-${n}@${at(raw, 0, data.at + 0x30, short.toString('hex'))}`
      expect(disk.scan('--first', late(3)).header.skipped).not.toEqual([])
      same(disk.scan('--first', late(3), '--settle', '50'), whole)
      raw.close()
    })
  })

  it('spis tablicy złapany w połowie zapisu przy drugim odczycie nie zastępuje dobrego', () => {
    const disk = brokenTable()
    const whole = disk.scan()
    const raw = new Disk(disk.file)
    const part = raw.list(raw.record(0)).filter((e) => e.type === ATTR.data && e.record !== 0).map((e) => e.record)[0]!
    // The first read is the map, the second the table itself, the third the map again.
    for (const reads of ['3-3', '3-99']) same(disk.scan('--first', `${reads}@${at(raw, part, 510, 'aa55')}`), whole)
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

it('brak miejsca na wynik jest znany, zanim cokolwiek zostanie zapisane', () => {
  const disk = image()
  disk.mounted((root) => { for (let i = 0; i < 200; i++) writeFileSync(join(root, `plik ${i}`), 'x') })
  disk.scan()
  const result = join(disk.folder, 'wynik.rss')
  const { size } = statSync(result)
  expect(cli('scan', disk.file, result, '--room', String(size)).status).toBe(0)
  expect(cli('scan', disk.file, result, '--room', String(size - 1))).toMatchObject({ status: 1, err: `IOException: Brakuje miejsca na wynik: ${size}\n` })
  expect(statSync(result).size).toBe(0)
})

// The columns are put together in parts of 65 536 rows by a few threads, and no image of a test is as big as two parts.
it('wynik z wielu części: każda nazwa i liczba na swoim miejscu', () => {
  const folder = mkdtempSync(join(tmpdir(), 'rs-ntfs-'))
  try {
    const result = join(folder, 'wynik.rss')
    const run = cli('bench', '--records', '230000', '--out', result)
    expect(run).toMatchObject({ status: 0, err: '' })
    const scan = readScan(result)
    expect(scan.n).toBeGreaterThan(3 * 65536)
    const wrong: string[] = []
    for (let i = 1; i < scan.n; i++) {
      const record = scan.record[i]!
      if (record < 32) continue
      const dir = record % 8 === 0
      const plain = dir ? `Folder numer ${record}` : `plik z nazwą ${(record * 7919) % 1000003}.dll`
      if (scan.names[i] !== plain && (dir || record % 10 !== 3 || scan.names[i] !== `druga nazwa pliku ${record}`)) wrong.push(`${i}: ${record} ${scan.names[i]}`)
      const second = scan.primary[i]! !== -1 && scan.primary[i] !== i
      const clusters = dir || second || record % 3 === 0 ? 0 : 2 * (1 + (record % 4))
      // A hundredth of the files go on in the next record with 3 more pieces.
      const more = !dir && !second && record % 100 === 0 ? 6 : 0
      if (!dir && scan.alloc[i] !== (clusters + more) * 4096) wrong.push(`${i}: ${record} ma ${scan.alloc[i]}`)
      if (scan.seq[i] !== 1) wrong.push(`${i}: ${record} sekwencja ${scan.seq[i]}`)
    }
    expect(wrong.slice(0, 20)).toEqual([])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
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
