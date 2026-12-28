/** Damaged disks: what is lost has a place and a reason, the rest is counted, and nothing on a disk can break the engine. */
import { linkSync, mkdirSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { nodeOf, view, type Scan } from './czytnik'
import { ATTR, buildCli, cli, Disk, Image, linkData, makeHoles, makeWof, MIB, reparseData, setCompressed, setXattr, TAG, type ImageOptions } from './parser-obrazy'

const images: Image[] = []
const image = (options?: ImageOptions): Image => {
  const made = new Image(options)
  images.push(made)
  return made
}

beforeAll(buildCli)
afterEach(() => images.splice(0).forEach((i) => i.remove()))

/** Folders and files by path; every file has 5000 bytes, two clusters. */
function build(folders: string[], files: string[]): { disk: Image; whole: Scan; raw: Disk; record: (path: string) => number } {
  const disk = image()
  disk.mounted((root) => {
    for (const d of folders) mkdirSync(join(root, d), { recursive: true })
    for (const f of files) writeFileSync(join(root, f), randomBytes(5000))
  })
  const whole = disk.scan()
  return { disk, whole, raw: new Disk(disk.file), record: (path) => view(whole, path).record }
}

/** Where the first name of a record points: the number of the parent and its sequence. */
function setParent(raw: Disk, record: number, parent: number, sequence?: number): void {
  const seq = sequence ?? raw.record(parent).readUInt16LE(0x10)
  raw.change(record, (b) => {
    const at = raw.value(b, raw.find(b, ATTR.name)!)
    b.writeUIntLE(parent, at, 6)
    b.writeUInt16LE(seq, at + 6)
  })
}

describe('sieroty i pętle', () => {
  it('plik i folder bez istniejącego rodzica trafiają do „(bez folderu)”, a suma się nie zmienia', () => {
    const { disk, whole, raw, record } = build(['a/b', 'c'], ['a/b/pod folderem', 'c/zła sekwencja', 'c/rodzic to plik', 'c/rodzic spoza tablicy', 'zwykły'])
    setParent(raw, record('\\c\\zła sekwencja'), record('\\c'), 77)
    setParent(raw, record('\\c\\rodzic to plik'), record('\\zwykły'))
    setParent(raw, record('\\c\\rodzic spoza tablicy'), 0xffff_ffff_ff, 1)
    setParent(raw, record('\\a\\b'), record('\\a'), 78)
    raw.close()
    const scan = disk.scan()
    expect(scan.total).toBe(whole.total)
    expect(scan.header.skipped).toEqual([])
    expect(view(scan, '\\(bez folderu)')).toMatchObject({ alloc: 0, size: 0, record: 0, seq: 0, flags: ['DIR', 'ORPHAN'] })
    for (const name of ['zła sekwencja', 'rodzic to plik', 'rodzic spoza tablicy']) expect(view(scan, `\\(bez folderu)\\${name}`)).toMatchObject({ alloc: 8192, size: 5000, flags: ['ORPHAN'] })
    expect(view(scan, '\\(bez folderu)\\b').flags).toEqual(['DIR', 'ORPHAN'])
    expect(view(scan, '\\(bez folderu)\\b\\pod folderem')).toMatchObject({ alloc: 8192, flags: [] })
    expect(scan.n).toBe(whole.n + 1)
  })

  it('usunięty folder zostawia zawartość bez folderu', () => {
    const { disk, whole, raw, record } = build(['a'], ['a/jeden', 'a/dwa'])
    raw.change(record('\\a'), (b) => b.writeUInt16LE(2, 0x16))
    raw.close()
    const scan = disk.scan()
    expect(scan.paths.slice(1).sort()).toEqual(['\\(bez folderu)', '\\(bez folderu)\\dwa', '\\(bez folderu)\\jeden'])
    expect(scan.total).toBe(whole.total)
  })

  it('pętla folderów jest przecięta w jednym miejscu', () => {
    const { disk, whole, raw, record } = build(['a/b/c/d', 'x'], ['a/b/plik', 'a/b/c/d/głęboko', 'x/obok'])
    setParent(raw, record('\\a'), record('\\a\\b\\c'))
    setParent(raw, record('\\x'), record('\\x'))
    raw.close()
    const scan = disk.scan()
    expect(scan.total).toBe(whole.total)
    // The folder with the lowest number in the circle is the one that hangs without a parent.
    expect(scan.paths.slice(1).sort()).toEqual([
      '\\(bez folderu)', '\\(bez folderu)\\a', '\\(bez folderu)\\a\\b', '\\(bez folderu)\\a\\b\\c', '\\(bez folderu)\\a\\b\\c\\d',
      '\\(bez folderu)\\a\\b\\c\\d\\głęboko', '\\(bez folderu)\\a\\b\\plik', '\\(bez folderu)\\x', '\\(bez folderu)\\x\\obok'
    ])
  })

  it('plik bez nazwy też ma wiersz', () => {
    const { disk, whole, raw, record } = build([], ['bez nazwy'])
    const number = record('\\bez nazwy')
    raw.change(number, (b) => b.writeUInt32LE(0x100, raw.find(b, ATTR.name)!.at))
    raw.close()
    const scan = disk.scan()
    expect(view(scan, `\\(bez folderu)\\(plik bez nazwy ${number})`)).toMatchObject({ alloc: 8192, size: 5000, flags: ['ORPHAN'] })
    expect(scan.total).toBe(whole.total)
  })

  it('fragment pliku, którego rekord główny należy już do kogoś innego, nie znika z sumy', () => {
    const disk = image({ cluster: 1024, bytes: 24 * MIB })
    disk.mounted((root) => {
      makeHoles(root, 1024)
      writeFileSync(join(root, 'A'), randomBytes(2_500_000))
    })
    const whole = disk.scan()
    const raw = new Disk(disk.file)
    const { record: main, alloc } = view(whole, '\\A')
    const parts = [...new Set(raw.list(raw.record(main)).map((e) => e.record))].filter((r) => r !== main)
    const heavy = parts.filter((part) => raw.attributes(raw.record(part)).some((a) => !a.resident))
    expect(heavy.length).toBeGreaterThan(1)
    // Only the parts with fragments: ntfs-3g moved the file's name out too, and that part stays.
    for (const part of heavy) raw.change(part, (b) => b.writeUInt16LE(500, 0x26))
    raw.close()
    const scan = disk.scan()
    const loose = heavy.map((part) => view(scan, `\\(bez folderu)\\(fragment pliku ${part})`))
    expect(loose.every((f) => f.alloc > 0 && f.flags.includes('ORPHAN'))).toBe(true)
    expect(loose.reduce((sum, f) => sum + f.alloc, view(scan, '\\A').alloc)).toBe(alloc)
    expect(scan.total).toBe(whole.total)
  })
})

it('dziennik zmian, transakcje i usunięte pliki mają swoje konta', () => {
  const { disk, whole, raw, record } = build(['$RmMetadata/$TxfLog', '$Deleted', 'zwykły'], ['$UsnJrnl', '$RmMetadata/$Repair', '$RmMetadata/$TxfLog/$Tops', '$Deleted/0001', '$Deleted/0002', '$Inny', 'zwykły/$UsnJrnl'])
  for (const name of ['$UsnJrnl', '$RmMetadata', '$Deleted', '$Inny']) setParent(raw, record(`\\${name}`), 11)
  raw.close()
  const scan = disk.scan()
  expect(scan.total).toBe(whole.total)
  expect(scan.paths.slice(1).sort()).toEqual(['\\zwykły', '\\zwykły\\$UsnJrnl'])
  expect(scan.account('usn')).toBe(8192)
  expect(scan.account('txf')).toBe(2 * 8192)
  expect(scan.account('deleted')).toBe(2 * 8192)
  expect(scan.account('metadata')).toBe(whole.account('metadata') + 8192)
  expect(scan.header.accounts.find((a) => a.id === 'deleted')!.count).toBe(3)
})

describe('uszkodzone rekordy', () => {
  const lost = (scan: Scan): [string, string][] => scan.header.skipped.map((s) => [s.path, s.detail])

  it('każde uszkodzenie ma miejsce i powód, a zgubione klastry są policzone jako brak', () => {
    const { disk, whole, raw, record } = build(['folder'], ['folder/znacznik', 'folder/zapis', 'folder/nagłówek', 'folder/atrybut', 'folder/fragmenty', 'folder/dobry'])
    const at = (name: string): number => raw.place(record(`\\folder\\${name}`))
    raw.write(at('znacznik'), Buffer.from('BAAD'))
    raw.write(at('zapis') + 1022, Buffer.from([0xff, 0xff]))
    raw.change(record('\\folder\\nagłówek'), (b) => b.writeUInt32LE(5000, 0x18))
    raw.change(record('\\folder\\atrybut'), (b) => b.writeUInt32LE(12, raw.find(b, ATTR.data)!.at + 4))
    raw.change(record('\\folder\\fragmenty'), (b) => { const a = raw.find(b, ATTR.data)!; Buffer.from([0x41, 2, 0xff, 0xff, 0xff, 0x7f, 0]).copy(b, a.at + b.readUInt16LE(a.at + 0x20)) })
    raw.close()
    const scan = disk.scan()
    const entry = (name: string): string => `Wpis nr ${record(`\\folder\\${name}`)} w tablicy plików`
    expect(lost(scan)).toEqual([
      ['T:\\$MFT', `${entry('znacznik')} jest uszkodzony: brakuje znacznika FILE.`],
      ['T:\\folder\\zapis', `${entry('zapis')} jest uszkodzony: zapis nie został dokończony.`],
      ['T:\\$MFT', `${entry('nagłówek')} jest uszkodzony: błędny nagłówek.`],
      ['T:\\folder\\atrybut', `${entry('atrybut')} jest częściowo nieczytelny, rozmiar może być zaniżony.`],
      ['T:\\folder\\fragmenty', `${entry('fragmenty')} ma uszkodzoną listę fragmentów, rozmiar może być zaniżony.`]
    ].sort((a, b) => Number(/nr (\d+)/.exec(a[1]!)![1]) - Number(/nr (\d+)/.exec(b[1]!)![1])))
    expect(scan.header.skipped.every((s) => s.reason === 'damaged')).toBe(true)
    expect(scan.header.bitmapUsed).toBe(whole.total)
    expect(whole.total - scan.total).toBe(5 * 8192)
    expect(scan.paths.filter((p) => p.startsWith('\\folder\\')).sort()).toEqual(['\\folder\\atrybut', '\\folder\\dobry', '\\folder\\fragmenty'])
  })

  describe('plik w wielu rekordach', () => {
    /** A file in so many pieces that its list of fragments is divided between records. ntfs-3g keeps the list of the parts outside the
     * record; Windows only when it is long, so here it can be put inside, in the place of the file's rights. */
    function split(inside: boolean): { disk: Image; whole: Scan; raw: Disk; main: number; part: number } {
      const disk = image({ cluster: 1024, bytes: 24 * MIB })
      disk.mounted((root) => {
        makeHoles(root, 1024)
        mkdirSync(join(root, 'folder'))
        writeFileSync(join(root, 'folder', 'baza.db'), randomBytes(inside ? 1_200_000 : 2_500_000))
      })
      const raw = new Disk(disk.file)
      const main = view(disk.scan(), '\\folder\\baza.db').record
      if (inside) {
        const b = raw.record(main)
        const entries: Buffer[] = []
        raw.changeList(main, (e) => { if (e.readUIntLE(16, 6) !== main) entries.push(Buffer.from(e)) })
        const list = Buffer.concat([Buffer.alloc(24), ...entries])
        list.writeUInt32LE(ATTR.list, 0)
        list.writeUInt32LE(list.length, 4)
        list.writeUInt32LE(list.length - 24, 0x10)
        list.writeUInt16LE(24, 0x14)
        const piece = (type: number): Buffer => { const a = raw.find(b, type)!; return Buffer.from(b.subarray(a.at, a.at + a.length)) }
        const attributes = Buffer.concat([piece(ATTR.info), list, piece(ATTR.data), Buffer.from('ffffffff00000000', 'hex')])
        const from = b.readUInt16LE(0x14)
        expect(from + attributes.length).toBeLessThanOrEqual(raw.recordBytes)
        attributes.copy(b, from)
        b.writeUInt32LE(from + attributes.length, 0x18)
        raw.saveRecord(main, b)
      }
      expect(raw.find(raw.record(main), ATTR.list)!.resident).toBe(inside)
      const whole = disk.scan()
      expect(whole.header.skipped).toEqual([])
      const part = raw.list(raw.record(main)).filter((e) => e.type === ATTR.data && e.record !== main).at(-1)!.record
      return { disk, whole, raw, main, part }
    }
    const place = (main: number): [string, string] => ['T:\\folder\\baza.db', `Wpis nr ${main} w tablicy plików: części tego pliku nie zgadzają się z ich spisem, rozmiar może być błędny.`]

    it.each([['w rekordzie', true], ['poza rekordem', false]])('zgubiona część, spis %s', (_, inside) => {
      const { disk, whole, raw, main, part } = split(inside)
      raw.change(part, (b) => b.writeUInt16LE(b.readUInt16LE(0x16) & ~1, 0x16))
      raw.close()
      const scan = disk.scan()
      expect(view(scan, '\\folder\\baza.db').alloc).toBeLessThan(view(whole, '\\folder\\baza.db').alloc)
      expect(lost(scan)).toEqual([place(main)])
    })

    it.each([true, false])('część, o której spis pliku nie mówi, i numer użyty drugi raz (spis w rekordzie: %s)', (inside) => {
      const { disk, whole, raw, main, part } = split(inside)
      const b = raw.record(part)
      const number = b.readUInt16LE(0x10)
      const lowest = b.readUIntLE(raw.find(b, ATTR.data)!.at + 0x10, 6)
      raw.changeList(main, (e) => { if (e.readUIntLE(16, 6) === part) e.writeUIntLE(main, 16, 6) })
      const scan = disk.scan()
      expect(lost(scan)).toEqual([place(main)])
      expect(scan.total).toBe(whole.total)
      raw.changeList(main, (e) => { if (e.readUInt32LE(0) === ATTR.data && e.readUIntLE(8, 6) === lowest) { e.writeUIntLE(part, 16, 6); e.writeUInt16LE(number + 1, 22) } })
      raw.close()
      expect(lost(disk.scan())).toEqual([place(main)])
    })

    it('nieczytelna część: jeden wpis, ze ścieżką pliku', () => {
      const { disk, raw, part } = split(true)
      raw.write(raw.place(part) + 1022, Buffer.from([0xff, 0xff]))
      raw.close()
      expect(lost(disk.scan())).toEqual([['T:\\folder\\baza.db', `Wpis nr ${part} w tablicy plików jest uszkodzony: zapis nie został dokończony.`]])
    })

    it('nieczytelny spis części', () => {
      const { disk, whole, raw, main } = split(false)
      const b = raw.record(main)
      const at = raw.runs(b, raw.find(b, ATTR.list)!)[0]!.lcn * raw.clusterBytes
      raw.close()
      const scan = disk.scan('--fail', `${at}-${at + 512}`)
      expect(lost(scan)).toEqual([['T:\\folder\\baza.db', `Wpis nr ${main} w tablicy plików: nie udało się odczytać spisu części tego pliku, rozmiar może być błędny.`]])
      expect(scan.total).toBe(whole.total)
    })
  })

  it('znacznik poza rekordem, którego nie da się odczytać', () => {
    const disk = image()
    disk.mounted((root) => {
      writeFileSync(join(root, 'w chmurze'), '')
      setXattr(join(root, 'w chmurze'), 'system.ntfs_reparse_data', reparseData(TAG.cloud, randomBytes(15_000)))
    })
    const { record } = view(disk.scan(), '\\w chmurze')
    const raw = new Disk(disk.file)
    const b = raw.record(record)
    const at = raw.runs(b, raw.find(b, ATTR.reparse)!)[0]!.lcn * raw.clusterBytes
    raw.close()
    const scan = disk.scan('--fail', `${at}-${at + 512}`)
    expect(lost(scan)).toEqual([['T:\\w chmurze', `Wpis nr ${record} w tablicy plików: nie udało się odczytać znacznika dowiązania albo pliku z chmury.`]])
    expect(view(scan, '\\w chmurze').flags).toEqual(['REPARSE', 'RESIDENT'])
  })

  it('nieczytelny korzeń i $Extend nie gubią drzewa', () => {
    const { disk, whole, raw } = build(['folder'], ['folder/plik', 'w korzeniu'])
    raw.write(raw.place(5), Buffer.from('BAAD'))
    raw.write(raw.place(11), Buffer.from('BAAD'))
    raw.close()
    const scan = disk.scan()
    expect(scan.paths.sort()).toEqual(whole.paths.sort())
    expect(lost(scan).map(([path]) => path)).toEqual(['T:\\', 'T:\\$Extend'])
  })

  it('ponad 5000 uszkodzonych rekordów: lista jest ucięta i mówi o ile', () => {
    const disk = image()
    disk.mounted((root) => { for (let i = 0; i < 6000; i++) writeFileSync(join(root, `${i}`), '') })
    const raw = new Disk(disk.file)
    for (const record of disk.scan().record.slice(1, 5124)) raw.write(raw.place(record), Buffer.alloc(4))
    raw.close()
    const { skipped } = disk.scan().header
    expect(skipped).toHaveLength(5001)
    expect(skipped[5000]).toEqual({ path: 'T:\\', reason: 'too-many', detail: '123' })
  })

  it('folder z dwiema nazwami ma jedną zawartość', () => {
    const { disk, whole, raw, record } = build(['jeden', 'dwa'], ['jeden/plik'])
    raw.change(record('\\jeden'), (b) => {
      const name = raw.find(b, ATTR.name)!
      const copy = Buffer.from(b.subarray(name.at, name.at + name.length))
      copy.write('DRUGI', raw.value(b, name) - name.at + 0x42, 'utf16le')
      const used = b.readUInt32LE(0x18)
      const rest = Buffer.from(b.subarray(name.at + name.length, used))
      copy.copy(b, name.at + name.length)
      rest.copy(b, name.at + name.length + copy.length)
      b.writeUInt32LE(used + copy.length, 0x18)
    })
    raw.close()
    const scan = disk.scan()
    expect(scan.paths.slice(1).sort()).toEqual(['\\DRUGI', '\\dwa', '\\jeden', '\\jeden\\plik'])
    expect(scan.primary[nodeOf(scan, '\\DRUGI')]).toBe(nodeOf(scan, '\\jeden'))
    expect(scan.total).toBe(whole.total)
  })
})

it('milion rekordów z folderami jeden w drugim nie zawiesza ani nie przepełnia stosu', () => {
  const run = cli('bench', '--records', '1000000', '--chain', '1')
  expect(run.err).toBe('')
  expect(run.status).toBe(0)
  expect(Number(/razem (\d+) ms/.exec(run.out)![1])).toBeLessThan(60_000)
})

describe('losowe uszkodzenia', () => {
  /** Everything the engine has a branch for, on one small disk. */
  function rich(cluster: number): Image {
    const disk = image({ cluster, bytes: 24 * MIB, mount: 'compression' })
    disk.mounted((root) => {
      for (const d of ['Windows/WinSxS/x', 'Windows/System32', 'a/b/c/d/e/f', 'skompresowany', 'junction']) mkdirSync(join(root, d), { recursive: true })
      setCompressed(join(root, 'skompresowany'))
      writeFileSync(join(root, 'skompresowany/tekst'), 'powtarza się '.repeat(20_000))
      for (let i = 0; i < 40; i++) {
        writeFileSync(join(root, `Windows/WinSxS/x/${i}.dll`), randomBytes(i * 300))
        linkSync(join(root, `Windows/WinSxS/x/${i}.dll`), join(root, `Windows/System32/${i}.dll`))
        writeFileSync(join(root, `a/b/c/d/${i}`), randomBytes(i * 100))
      }
      writeFileSync(join(root, 'wiele'), randomBytes(5000))
      writeFileSync(join(root, 'wiele:strumień'), randomBytes(5000))
      for (let i = 0; i < 60; i++) linkSync(join(root, 'wiele'), join(root, `dowiązanie z długą nazwą ${i}`))
      writeFileSync(join(root, 'rzadki'), '')
      truncateSync(join(root, 'rzadki'), 5_000_000)
      makeWof(join(root, 'wof.exe'), 50_000, randomBytes(9000))
      setXattr(join(root, 'junction'), 'system.ntfs_reparse_data', linkData(TAG.junction, '\\??\\C:\\a'))
    })
    return disk
  }

  it.each([[512, 1], [4096, 2], [65536, 3]])('klaster %i B', (cluster, seed) => {
    const run = cli('fuzz', rich(cluster).file, '--seed', String(seed), '--rounds', '6000')
    expect(run.out + run.err).toMatch(/^rundy 6000, .* błędy 0, /)
    expect(run.status).toBe(0)
  })

  it('tablica w wielu kawałkach', () => {
    const disk = image({ cluster: 1024, bytes: 24 * MIB })
    disk.mounted((root) => {
      const files = makeHoles(root, 1024)
      for (let i = 0; i < files * 0.6; i++) writeFileSync(join(root, `g${i}`), '')
    })
    const run = cli('fuzz', disk.file, '--seed', '4', '--rounds', '2000')
    expect(run.out + run.err).toMatch(/^rundy 2000, .* błędy 0, /)
  })
})
