/** The scan engine on healthy images made by mkntfs and ntfs-3g: the sum of the clusters matches the allocation map to a cluster. */
import { closeSync, linkSync, mkdirSync, openSync, statfsSync, truncateSync, unlinkSync, utimesSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { nodeOf, view, type Scan } from './czytnik'
import { zrobObraz } from './obrazy'
import { ATTR, buildCli, cli, compare, Disk, Image, linkData, makeHoles, makeWof, MIB, reparseData, setCompressed, setXattr, TAG, type ImageOptions } from './parser-obrazy'

const images: Image[] = []
const image = (options?: ImageOptions): Image => {
  const made = new Image(options)
  images.push(made)
  return made
}

beforeAll(buildCli)
afterEach(() => images.splice(0).forEach((i) => i.remove()))

/** A bit of everything, small enough for every size of a cluster. */
function fill(root: string): void {
  mkdirSync(join(root, 'Windows/WinSxS/amd64_x'), { recursive: true })
  mkdirSync(join(root, 'Windows/System32'), { recursive: true })
  writeFileSync(join(root, 'Windows/WinSxS/amd64_x/a.dll'), randomBytes(123_456))
  linkSync(join(root, 'Windows/WinSxS/amd64_x/a.dll'), join(root, 'Windows/System32/a.dll'))
  mkdirSync(join(root, 'Dokumenty'))
  for (let i = 0; i < 300; i++) writeFileSync(join(root, `Dokumenty/plik numer ${i}.txt`), randomBytes((i * 97) % 5000))
  writeFileSync(join(root, 'mały'), 'abc')
  writeFileSync(join(root, 'mały:strumień'), randomBytes(200_000))
  writeFileSync(join(root, 'rzadki'), '')
  truncateSync(join(root, 'rzadki'), 9_000_000)
}

describe('rozmiary klastrów, sektorów i rekordów', () => {
  const sizes: [string, ImageOptions][] = [
    ['klaster 512 B', { cluster: 512 }],
    ['klaster 1 KB', { cluster: 1024 }],
    ['klaster 2 KB', { cluster: 2048 }],
    ['klaster 4 KB', { cluster: 4096 }],
    ['klaster 16 KB', { cluster: 16384 }],
    ['klaster 64 KB', { cluster: 65536, bytes: 300 * MIB }],
    ['klaster 128 KB', { cluster: 131072, bytes: 600 * MIB }],
    ['klaster 2 MB', { cluster: 2 * MIB, bytes: 8192 * MIB }],
    ['sektor 4 KB, rekord 4 KB', { sector: 4096, cluster: 4096 }],
    ['sektor 4 KB, klaster 64 KB', { sector: 4096, cluster: 65536, bytes: 300 * MIB }]
  ]
  it.each(sizes)('%s', (_, options) => {
    const disk = image(options)
    disk.mounted(fill)
    const { scan, problems } = compare(disk, '--sector', String(options.sector ?? 512))
    expect(problems).toEqual([])
    expect(scan.header.volume.clusterBytes).toBe(options.cluster)
    expect(scan.header.volume.serial).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    // Every shape of the boot sector was really met: clusters above 64 KB are written as a negative exponent.
    const raw = new Disk(disk.file)
    expect(raw.read(0x0d, 1)[0]! > 128).toBe(options.cluster! / (options.sector ?? 512) > 128)
    expect(raw.recordBytes).toBe(options.sector ?? 1024)
    raw.close()
  })

  it('dysk z sektorem większym niż w systemie plików czyta wyrównanymi blokami', () => {
    const disk = image({ cluster: 512 })
    disk.mounted(fill)
    expect(compare(disk, '--sector', '4096').problems).toEqual([])
  })
})

it('pusty dysk to sam korzeń i konta', () => {
  const { scan, problems } = compare(image())
  expect(problems).toEqual([])
  expect(scan.n).toBe(1)
  expect(view(scan, '\\')).toMatchObject({ alloc: 0, size: 0, record: 5, seq: 5, primary: null })
  expect(scan.account('mft')).toBeGreaterThan(0)
  expect(scan.account('logfile')).toBeGreaterThan(0)
  expect(scan.account('bitmap')).toBe(4096)
  expect(scan.account('badclusters')).toBe(0)
  expect(scan.account('reserved')).toBe(0)
})

it('nagłówek: liczby Windowsa', () => {
  const disk = image()
  const plain = disk.scan()
  const free = plain.header.volume.totalBytes - plain.header.bitmapUsed!
  expect(plain.header.windows).toEqual({ usedBefore: plain.header.bitmapUsed, usedAfter: plain.header.bitmapUsed, freeAfter: free })
  const used = plain.header.bitmapUsed! + 5 * 4096
  const scan = disk.scan('--used', String(used), '--free', String(free - 5 * 4096), '--reserved', '0')
  expect(scan.header.windows).toEqual({ usedBefore: used, usedAfter: used, freeAfter: free - 5 * 4096 })
  expect(scan.header).toMatchObject({ format: 1, source: 'mft', lastAccessOn: null, volume: { letter: 'T', path: 'T:\\', label: 'Test', fs: 'NTFS', kind: 'internal', system: false } })
})

it('miejsce zarezerwowane, którego Windows nie podał: nic nie zgadujemy, a skan mówi dlaczego', () => {
  const disk = image()
  const { bitmapUsed, volume } = disk.scan().header
  const used = bitmapUsed! + 3 * MIB
  const scan = disk.scan('--used', String(used), '--free', String(volume.totalBytes - used))
  expect(scan.account('reserved')).toBe(0)
  expect(used - scan.total).toBe(3 * MIB)
  expect(scan.header.skipped).toEqual([{ path: 'T:\\', reason: 'damaged', detail: 'Windows nie podał, ile miejsca trzyma w rezerwie na tym dysku.' }])
})

it('miejsce zarezerwowane podane przez Windows: zmiany w trakcie skanu zostają niewyjaśnione', () => {
  const disk = image()
  disk.mounted(fill)
  const plain = disk.scan().header
  const cluster = plain.volume.clusterBytes
  const says = (reserved: number, drift: number): Scan => {
    const used = plain.bitmapUsed! + reserved + drift
    return disk.scan('--used', String(used), '--free', String(plain.volume.totalBytes - used), '--reserved', String(reserved))
  }
  // Files that came (or went) between the map and Windows' answer must not hide in the reservation.
  for (const [reserved, drift] of [[50 * cluster, 7 * cluster], [50 * cluster, -7 * cluster], [0, 9 * cluster], [50 * cluster, 0]] as const) {
    const scan = says(reserved, drift)
    expect(scan.account('reserved')).toBe(reserved)
    expect(scan.header.windows.usedAfter - scan.total).toBe(drift)
  }
})

describe('pliki z wieloma nazwami', () => {
  it('główna nazwa: spoza WinSxS, najkrótsza ścieżka, potem kolejność znaków', () => {
    const disk = image()
    disk.mounted((root) => {
      for (const d of ['Windows/WinSxS/x', 'Windows/System32', 'Inne/WinSxS', 'bb', 'B', 'a']) mkdirSync(join(root, d), { recursive: true })
      const file = (names: string[]): void => {
        writeFileSync(join(root, names[0]!), randomBytes(10_000))
        for (const name of names.slice(1)) linkSync(join(root, names[0]!), join(root, name))
      }
      file(['Windows/WinSxS/x/k', 'Windows/System32/znacznie dłuższa nazwa tego samego pliku.dll'])
      file(['bb/dwa', 'bb/trzy1', 'a/xy'])
      file(['a/rowne', 'B/rowne'])
      file(['Windows/WinSxS/x/tylko tu', 'Windows/WinSxS/x/tylko'])
      file(['Inne/WinSxS/q', 'Windows/System32/dalej'])
      file(['a/jeden', 'a/JEDEN2'])
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    const main = (path: string): string | null => view(scan, path).primary
    const cases: [string, string][] = [
      ['\\Windows\\WinSxS\\x\\k', '\\Windows\\System32\\znacznie dłuższa nazwa tego samego pliku.dll'],
      ['\\bb\\dwa', '\\a\\xy'],
      ['\\bb\\trzy1', '\\a\\xy'],
      ['\\a\\rowne', '\\B\\rowne'],
      ['\\Windows\\WinSxS\\x\\tylko tu', '\\Windows\\WinSxS\\x\\tylko'],
      ['\\Windows\\System32\\dalej', '\\Inne\\WinSxS\\q'],
      ['\\a\\JEDEN2', '\\a\\jeden']
    ]
    for (const [other, chosen] of cases) {
      expect(main(other)).toBe(chosen)
      expect(view(scan, other)).toMatchObject({ alloc: 0, size: 10_000 })
      expect(view(scan, other).flags).toContain('LINK')
      expect(view(scan, chosen)).toMatchObject({ alloc: 12_288, size: 10_000, primary: chosen })
      expect(view(scan, chosen).flags).toContain('MULTI')
    }
  })

  it('setki nazw jednego pliku mieszczą się w wielu rekordach', () => {
    const disk = image()
    disk.mounted((root) => {
      writeFileSync(join(root, 'pierwsza nazwa'), randomBytes(5000))
      for (let i = 0; i < 400; i++) linkSync(join(root, 'pierwsza nazwa'), join(root, `dodatkowa nazwa numer ${i}`))
      linkSync(join(root, 'pierwsza nazwa'), join(root, 'k'))
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(scan.n).toBe(403)
    expect(view(scan, '\\pierwsza nazwa').primary).toBe('\\k')
    const raw = new Disk(disk.file)
    expect(raw.find(raw.record(view(scan, '\\k').record), ATTR.list)).toBeTruthy()
    raw.close()
  })

  it('nazwa 8.3 nie jest osobnym plikiem', () => {
    const disk = image()
    disk.mounted((root) => {
      writeFileSync(join(root, 'Bardzo długa nazwa pliku.txt'), randomBytes(6000))
      setXattr(join(root, 'Bardzo długa nazwa pliku.txt'), 'system.ntfs_dos_name', Buffer.from('BARDZO~1.TXT'))
      mkdirSync(join(root, 'Folder z długą nazwą'))
      setXattr(join(root, 'Folder z długą nazwą'), 'system.ntfs_dos_name', Buffer.from('FOLDER~1'))
      writeFileSync(join(root, 'Folder z długą nazwą/w środku'), 'x')
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(scan.paths.slice(1).sort()).toEqual(['\\Bardzo długa nazwa pliku.txt', '\\Folder z długą nazwą', '\\Folder z długą nazwą\\w środku'])
    const raw = new Disk(disk.file)
    expect(raw.attributes(raw.record(view(scan, '\\Bardzo długa nazwa pliku.txt').record)).filter((a) => a.type === ATTR.name)).toHaveLength(2)
    raw.close()
  })
})

describe('rodzaje plików', () => {
  it('strumienie, pliki puste, małe i rzadkie', () => {
    const disk = image()
    disk.mounted((root) => {
      writeFileSync(join(root, 'pusty'), '')
      writeFileSync(join(root, 'mały'), 'abc')
      writeFileSync(join(root, 'strumień'), 'abc')
      writeFileSync(join(root, 'strumień:Zone.Identifier'), '[ZoneTransfer]')
      writeFileSync(join(root, 'strumień:duży'), randomBytes(50_000))
      mkdirSync(join(root, 'folder'))
      writeFileSync(join(root, 'folder:opis'), randomBytes(9000))
      const f = openSync(join(root, 'dziurawy'), 'w')
      for (const at of [0, 1_000_000, 5_000_000]) writeSync(f, randomBytes(8192), 0, 8192, at)
      closeSync(f)
      writeFileSync(join(root, 'dziura'), '')
      truncateSync(join(root, 'dziura'), 40_000_000)
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(view(scan, '\\pusty')).toMatchObject({ alloc: 0, size: 0, flags: ['RESIDENT'], primary: null })
    expect(view(scan, '\\mały')).toMatchObject({ alloc: 0, size: 3, flags: ['RESIDENT'] })
    expect(view(scan, '\\strumień')).toMatchObject({ alloc: 53_248, size: 3, flags: ['STREAMS', 'RESIDENT'] })
    expect(view(scan, '\\folder')).toMatchObject({ alloc: 12_288, size: 0, flags: ['DIR', 'STREAMS'] })
    expect(view(scan, '\\dziura')).toMatchObject({ alloc: 0, size: 40_000_000 })
    const holes = view(scan, '\\dziurawy')
    expect(holes).toMatchObject({ size: 5_008_192, flags: ['SPARSE'] })
    // 5 000 000 is not on the border of a cluster.
    expect(holes.alloc).toBe(8192 + 3 * 4096 + 3 * 4096)
  })

  it('kompresja NTFS', () => {
    const disk = image({ mount: 'compression' })
    disk.mounted((root) => {
      mkdirSync(join(root, 'skompresowany'))
      setCompressed(join(root, 'skompresowany'))
      writeFileSync(join(root, 'skompresowany/tekst'), 'powtarza się '.repeat(60_000))
      writeFileSync(join(root, 'skompresowany/losowy'), randomBytes(300_000))
      writeFileSync(join(root, 'zwykły'), 'powtarza się '.repeat(60_000))
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    const packed = view(scan, '\\skompresowany\\tekst')
    expect(packed.flags).toEqual(['COMPRESSED'])
    expect(packed.size).toBe(Buffer.byteLength('powtarza się ') * 60_000)
    expect(packed.alloc).toBeGreaterThan(0)
    expect(packed.alloc).toBeLessThan(packed.size / 4)
    expect(view(scan, '\\zwykły').alloc).toBe(Math.ceil(packed.size / 4096) * 4096)
    expect(view(scan, '\\skompresowany').flags).toEqual(['DIR', 'COMPRESSED'])
  })

  it('plik skompresowany przez Windows (WOF) ma długość oryginału i klastry swojego strumienia', () => {
    const disk = image()
    disk.mounted((root) => {
      makeWof(join(root, 'program.exe'), 500_000, randomBytes(120_000))
      writeFileSync(join(root, 'z notatką.exe'), '')
      writeFileSync(join(root, 'z notatką.exe:notatka'), 'x')
      makeWof(join(root, 'z notatką.exe'), 90_000, randomBytes(20_000))
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(view(scan, '\\program.exe')).toMatchObject({ alloc: 122_880, size: 500_000, flags: ['REPARSE', 'SPARSE', 'WOF'] })
    expect(view(scan, '\\z notatką.exe')).toMatchObject({ alloc: 20_480, size: 90_000, flags: ['REPARSE', 'SPARSE', 'WOF', 'STREAMS'] })
  })

  it('dowiązania i pliki z chmury', () => {
    const disk = image()
    disk.mounted((root) => {
      for (const d of ['cel', 'junction', 'symlink do folderu', 'chmura']) mkdirSync(join(root, d))
      for (const f of ['symlink', 'z WSL', 'w chmurze', 'z dużym znacznikiem']) writeFileSync(join(root, f), '')
      const reparse = (name: string, data: Buffer): void => setXattr(join(root, name), 'system.ntfs_reparse_data', data)
      reparse('junction', linkData(TAG.junction, '\\??\\C:\\cel'))
      reparse('symlink do folderu', linkData(TAG.symlink, 'cel'))
      reparse('symlink', linkData(TAG.symlink, 'cel\\plik'))
      reparse('z WSL', reparseData(TAG.wslSymlink, Buffer.from('\x02\0\0\0cel')))
      reparse('chmura', reparseData(TAG.cloud, randomBytes(200)))
      truncateSync(join(root, 'w chmurze'), 3_000_000)
      reparse('w chmurze', reparseData(TAG.cloud, randomBytes(300)))
      // Too long for the record: the mark itself has to be read from the disk.
      reparse('z dużym znacznikiem', reparseData(0x9000101a, randomBytes(15_000)))
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(view(scan, '\\junction').flags).toEqual(['DIR', 'REPARSE', 'SURROGATE'])
    expect(view(scan, '\\symlink do folderu').flags).toEqual(['DIR', 'REPARSE', 'SURROGATE'])
    expect(view(scan, '\\symlink').flags).toEqual(['REPARSE', 'RESIDENT', 'SURROGATE'])
    expect(view(scan, '\\z WSL').flags).toEqual(['REPARSE', 'RESIDENT', 'SURROGATE'])
    expect(view(scan, '\\chmura').flags).toEqual(['DIR', 'REPARSE', 'CLOUD'])
    expect(view(scan, '\\w chmurze')).toMatchObject({ alloc: 0, size: 3_000_000, flags: ['REPARSE', 'SPARSE', 'CLOUD'] })
    expect(view(scan, '\\z dużym znacznikiem')).toMatchObject({ alloc: 16_384, flags: ['REPARSE', 'CLOUD', 'RESIDENT'] })
    expect(view(scan, '\\cel').flags).toEqual(['DIR'])
  })

  it('atrybut rozszerzony, który Windows dopisuje sam, nie robi z pliku „tylko w chmurze”', () => {
    const file = zrobObraz('atrybuty')
    const scan = image().scanFile(file)
    const raw = new Disk(file)
    for (const [path, flags] of [['\\Atrybuty\\ea.bin', []], ['\\Atrybuty\\folder', ['DIR']]] as const) {
      const b = raw.record(view(scan, path).record)
      // As Windows leaves it: the attribute itself and its bit, which in a list of a folder would mean RECALL_ON_OPEN.
      expect(raw.find(b, 0xe0), path).toBeTruthy()
      expect(b.readUInt32LE(raw.value(b, raw.find(b, ATTR.info)!) + 0x20) & 0x40000, path).toBeTruthy()
      expect(view(scan, path).flags, path).toEqual(flags)
    }
    raw.close()
  })

  it('obraz „chmura”: tylko to, czego treści nie ma na dysku, jest „tylko w chmurze”', () => {
    const scan = image().scanFile(zrobObraz('chmura'))
    const flags = (name: string): string[] => view(scan, `\\Users\\Test\\OneDrive\\Folder 1\\${name}`).flags
    for (const name of ['tylko w chmurze.mp4', 'czesciowo.mp4']) expect(flags(name), name).toEqual(expect.arrayContaining(['CLOUD', 'RECALL']))
    for (const name of ['na dysku.docx', 'na zawsze.docx', 'maly.txt']) {
      expect(flags(name), name).toContain('CLOUD')
      expect(flags(name), name).not.toContain('RECALL')
    }
    expect(flags('na zawsze.docx')).toContain('PINNED')
  })

  it('plik OneDrive „tylko online” ma znaczek chmury także wtedy, gdy ma atrybut rozszerzony', () => {
    // What Windows 11 shows for such a file: 0x401620, and 0x501620 when it was „Zwolnij miejsce” that made it so.
    const cases = [0x401620, 0x501620, 0x441620, 0x541620].map((bits) => [`${bits.toString(16)}.docx`, bits] as const)
    const disk = image()
    disk.mounted((root) => {
      for (const [name] of cases) {
        writeFileSync(join(root, name), '')
        truncateSync(join(root, name), 3_000_000)
        setXattr(join(root, name), 'system.ntfs_reparse_data', reparseData(0x9000701a, randomBytes(300)))
      }
      writeFileSync(join(root, 'na dysku.docx'), randomBytes(10_000))
      setXattr(join(root, 'na dysku.docx'), 'system.ntfs_reparse_data', reparseData(0x9000701a, randomBytes(300)))
    })
    const before = disk.scan()
    const raw = new Disk(disk.file)
    for (const [name, bits] of cases) raw.change(view(before, `\\${name}`).record, (b) => b.writeUInt32LE(bits, raw.value(b, raw.find(b, ATTR.info)!) + 0x20))
    raw.close()
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    for (const [name] of cases) {
      const v = view(scan, `\\${name}`)
      expect(v, name).toMatchObject({ alloc: 0, size: 3_000_000 })
      for (const flag of ['CLOUD', 'RECALL', 'REPARSE']) expect(v.flags, name).toContain(flag)
    }
    expect(view(scan, '\\na dysku.docx').flags).toContain('CLOUD')
    expect(view(scan, '\\na dysku.docx').flags).not.toContain('RECALL')
  })

  it('atrybuty i czasy', () => {
    const disk = image()
    const bits: [string, number, string][] = [
      ['tylko do odczytu', 0x1, 'READONLY'], ['ukryty', 0x2, 'HIDDEN'], ['systemowy', 0x4, 'SYSTEM'], ['offline', 0x1000, 'RECALL'],
      ['z atrybutem rozszerzonym', 0x40000, ''], ['po odczycie', 0x400000, 'RECALL'], ['przypięty', 0x80000, 'PINNED'],
      ['odpięty', 0x100000, 'UNPINNED'], ['zaszyfrowany', 0x4000, 'ENCRYPTED'], ['archiwum', 0x20, '']
    ]
    disk.mounted((root) => {
      for (const [name] of bits) writeFileSync(join(root, name), '')
      utimesSync(join(root, 'archiwum'), 1_700_000_001, 1_600_000_002)
    })
    const before = disk.scan()
    const raw = new Disk(disk.file)
    for (const [name, bit] of bits) {
      raw.change(view(before, `\\${name}`).record, (b) => b.writeUInt32LE(bit, raw.value(b, raw.find(b, ATTR.info)!) + 0x20))
    }
    raw.change(view(before, '\\ukryty').record, (b) => {
      const at = raw.value(b, raw.find(b, ATTR.info)!)
      for (const time of [8, 24]) b.writeBigInt64LE(116_444_735_000_000_000n, at + time)
    })
    raw.change(view(before, '\\systemowy').record, (b) => {
      const at = raw.value(b, raw.find(b, ATTR.info)!)
      b.writeBigInt64LE(-1n, at)
      b.writeBigInt64LE(0x7fffffffffffffffn, at + 8)
      b.writeBigInt64LE(116_444_736_000_000_000n + 4_294_967_295n * 10_000_000n, at + 24)
    })
    raw.close()
    const scan = disk.scan()
    for (const [name, , flag] of bits) expect(view(scan, `\\${name}`).flags).toEqual([flag, 'RESIDENT'].filter(Boolean).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)))
    const times = (path: string): number[] => { const i = nodeOf(scan, path); return [scan.atime[i]!, scan.mtime[i]!] }
    expect(times('\\archiwum')).toEqual([1_700_000_001, 1_600_000_002])
    expect(times('\\ukryty')).toEqual([0, 0])
    expect(times('\\systemowy')).toEqual([4_294_967_295, 0])
    expect(scan.ctime[nodeOf(scan, '\\systemowy')]).toBe(0)
    expect(Math.abs(scan.ctime[nodeOf(scan, '\\archiwum')]! - Date.now() / 1000)).toBeLessThan(600)
  })
})
const ORDER = ['ENCRYPTED', 'SYSTEM', 'HIDDEN', 'RECALL', 'RESIDENT', 'PINNED', 'UNPINNED', 'READONLY']

describe('nazwy i ścieżki', () => {
  it('polskie znaki, emoji, połówki par i najdłuższa nazwa', () => {
    const disk = image()
    const names = ['zażółć gęślą jaźń', 'ŁÓDŹ', '😀🗂️ zdjęcia', 'x'.repeat(255), 'żó'.repeat(127), 'spacja na końcu ', 'kropka.', 'cudzysłów "', 'a\\b']
    const halves: [string, string][] = [['połówka \ud83d koniec', 'cG/FgsOzd2thIO2gvSBrb25pZWM='], ['\udc00', '7bCA']]
    disk.mounted((root) => {
      for (const name of names) writeFileSync(join(root, name), name)
      for (const [, bytes] of halves) writeFileSync(Buffer.concat([Buffer.from(`${root}/`), Buffer.from(bytes, 'base64')]), 'x')
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(scan.names.slice(1).sort()).toEqual([...names, ...halves.map(([name]) => name)].sort())
  })

  it('ścieżki dłuższe niż 260, 4000 i 20 000 znaków', () => {
    const disk = image()
    disk.mounted((root) => {
      // Longer than any system call takes: made step by step from inside.
      const code = `
import os,sys
d=os.open(sys.argv[1],os.O_RDONLY)
for i in range(100):
    name='%03d'%i+'ż'*97+'x'*100
    os.mkdir(name,dir_fd=d); n=os.open(name,os.O_RDONLY,dir_fd=d); os.close(d); d=n
    f=os.open('plik',os.O_CREAT|os.O_WRONLY,dir_fd=d); os.write(f,b'z'*(5000 if i%3==0 else 100)); os.close(f)
os.close(d)`
      execFileSync('python3', ['-I', '-c', code, root])
    })
    const raw = new Disk(disk.file)
    const used = raw.usedClusters() * raw.clusterBytes
    raw.close()
    const scan = disk.scan()
    expect(scan.header.skipped).toEqual([])
    expect(scan.total).toBe(used)
    expect(scan.n).toBe(201)
    const lengths = scan.paths.map((p) => p.length).sort((a, b) => b - a)
    expect(lengths[0]).toBe(100 * 201 + 5)
    expect(scan.alloc.filter((a) => a > 0)).toEqual(new Array(34).fill(8192))
  })

  it('foldery z tysiącami plików', () => {
    const disk = image({ bytes: 128 * MIB })
    disk.mounted((root) => {
      for (const d of ['duży', 'duży/drugi']) mkdirSync(join(root, d))
      for (let i = 0; i < 6000; i++) writeFileSync(join(root, 'duży', `plik z dość długą nazwą numer ${i}.txt`), i % 10 === 0 ? randomBytes(3000) : 'x')
      for (let i = 0; i < 2000; i++) writeFileSync(join(root, 'duży/drugi', `${i}`), '')
      for (let i = 0; i < 6000; i += 3) unlinkSync(join(root, 'duży', `plik z dość długą nazwą numer ${i}.txt`))
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(scan.n).toBe(1 + 2 + 4000 + 2000)
    expect(scan.account('indexes')).toBeGreaterThan(500_000)
    const raw = new Disk(disk.file)
    const folder = view(scan, '\\duży')
    expect(folder).toMatchObject({ alloc: raw.otherBytes(folder.record), size: 0, flags: ['DIR'] })
    raw.close()
  })
})

describe('zapełnione i pofragmentowane dyski', () => {
  it('plik w tysiącach kawałków: lista fragmentów podzielona między rekordy', () => {
    const disk = image({ cluster: 1024, bytes: 24 * MIB })
    disk.mounted((root) => {
      makeHoles(root, 1024)
      writeFileSync(join(root, 'A'), randomBytes(2_500_000))
    })
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    const raw = new Disk(disk.file)
    const { record, alloc, size } = view(scan, '\\A')
    expect(raw.find(raw.record(record), ATTR.list)).toBeTruthy()
    expect(size).toBe(2_500_000)
    expect(alloc).toBe(2_442 * 1024 + raw.otherBytes(record))
    raw.close()
  })

  it('pełny dysk', () => {
    const disk = image({ cluster: 1024, bytes: 24 * MIB })
    let free = -1
    disk.mounted((root) => {
      makeHoles(root, 1024)
      const rest = openSync(join(root, 'reszta'), 'w')
      try {
        for (;;) writeSync(rest, randomBytes(1024))
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOSPC') throw e
      }
      closeSync(rest)
      free = statfsSync(root).bfree
    })
    expect(free).toBeLessThan(10)
    expect(compare(disk).problems).toEqual([])
  })
})

describe('duże dyski i pliki', () => {
  it('plik ponad 4 GB i mapa zajętości ponad 4 MB', () => {
    const disk = image({ bytes: 200_000 * MIB })
    disk.mounted((root) => writeFileSync(join(root, 'duży'), randomBytes(5000)))
    const { record } = view(disk.scan(), '\\duży')
    const raw = new Disk(disk.file)
    const clusters = 1_300_000
    const size = clusters * 4096 - 100
    raw.change(record, (b) => {
      const { at } = raw.find(b, ATTR.data)!
      const run = Buffer.from([0x33, 0, 0, 0, 0, 0, 0, 0])
      run.writeUIntLE(clusters, 1, 3)
      run.writeUIntLE(3_000_000, 4, 3)
      run.copy(b, at + b.readUInt16LE(at + 0x20))
      b.writeBigInt64LE(BigInt(clusters - 1), at + 0x18)
      b.writeBigInt64LE(BigInt(clusters * 4096), at + 0x28)
      for (const place of [0x30, 0x38]) b.writeBigInt64LE(BigInt(size), at + place)
    })
    // The last byte of the map: the mark of clusters that nothing else would miss.
    const map = raw.record(6)
    const run = raw.runs(map, raw.find(map, ATTR.data)!).at(-1)!
    expect(raw.clusters / 8).toBeGreaterThan(4 * MIB)
    const last = Math.floor((raw.clusters - 1) / 8) - run.vcn * raw.clusterBytes
    const before = raw.usedClusters()
    raw.write(run.lcn * raw.clusterBytes + last, Buffer.from([0xff]))
    expect(raw.usedClusters()).toBeGreaterThan(before)
    const scan = disk.scan()
    expect(view(scan, '\\duży')).toMatchObject({ alloc: clusters * 4096, size })
    expect(scan.header.bitmapUsed).toBe(raw.usedClusters() * 4096)
    raw.close()
  })

  it('główny strumień, który zaczyna się w innym rekordzie niż nazwa pliku', () => {
    const disk = image()
    disk.mounted((root) => {
      writeFileSync(join(root, 'plik'), randomBytes(50_000))
      for (let i = 0; i < 8; i++) linkSync(join(root, 'plik'), join(root, `druga nazwa tego samego pliku ${i}`))
    })
    const whole = disk.scan()
    const { record, alloc, size } = view(whole, '\\plik')
    const raw = new Disk(disk.file)
    const base = raw.record(record)
    const other = raw.list(base).find((e) => e.record !== record)!.record
    moveOut(raw, record, ATTR.data, other)
    expect(raw.find(raw.record(record), ATTR.data)).toBeUndefined()
    raw.close()
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(view(scan, '\\plik')).toMatchObject({ alloc, size: 50_000 })
    expect(size).toBe(50_000)
    expect(scan.total).toBe(whole.total)
  })
})

it('wątki składające wynik ustępują temu, kto pracuje przy komputerze', () => {
  expect(cli('hand').out.trim()).toBe('BelowNormal')
})

/** Moves an attribute of a file from its first record to another one of its records, as NTFS does when it needs room. */
function moveOut(raw: Disk, record: number, type: number, to: number): void {
  const base = raw.record(record)
  const a = raw.find(base, type)!
  const moved = Buffer.from(base.subarray(a.at, a.at + a.length))
  const seq = raw.record(to).readUInt16LE(0x10)
  const instance = raw.record(to).readUInt16LE(0x28)
  moved.writeUInt16LE(instance, 14)
  raw.change(to, (b) => {
    b.writeUInt16LE(instance + 1, 0x28)
    const used = b.readUInt32LE(0x18)
    moved.copy(b, used - 8)
    b.writeUInt32LE(0xffffffff, used - 8 + moved.length)
    b.writeUInt32LE(used + moved.length, 0x18)
  })
  raw.changeList(record, (e) => {
    if (e.readUInt32LE(0) !== type) return
    e.writeUIntLE(to, 16, 6)
    e.writeUInt16LE(seq, 22)
    e.writeUInt16LE(instance, 24)
  })
  raw.change(record, (b) => {
    const used = b.readUInt32LE(0x18)
    b.copyWithin(a.at, a.at + a.length, used)
    b.writeUInt32LE(used - a.length, 0x18)
  })
}
