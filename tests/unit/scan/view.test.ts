import { describe, expect, it } from 'vitest'
import { F } from '@shared/scanFormat'
import { BadScan, nameOf, openScan } from '../../../src/scan/scan'
import { findPath, findPaths, fold } from '../../../src/scan/tree'
import { ScanView } from '../../../src/scan/view'
import { buildScan, type TestDir, type TestScan } from '../../helpers/rsscan'

const MB = 1024 * 1024
const open = (o: TestScan): ScanView => new ScanView('t', buildScan(o))
const at = (v: ScanView, path: string): number => {
  let i = 0
  for (const part of path.split('\\')) i = v.children(i, { sort: 'name', desc: false, offset: 0, limit: 500 }).rows.find((r) => r.name === part)?.id ?? Number.NaN
  return i
}
const all = { sort: 'alloc', desc: true, offset: 0, limit: 500 } as const

const disk: TestScan = {
  tree: {
    Windows: { WinSxS: { 'a.dll': { alloc: 8 * MB, link: 'a' } }, System32: { 'a.dll': { link: 'a', alloc: 8 * MB } } },
    Users: {
      Test: {
        Filmy: { 'wakacje.mp4': 300 * MB, 'urodziny.mkv': 100 * MB },
        Projekt: { '.git': { HEAD: 4096 }, 'index.ts': 4096, 'film.mp4': MB },
        AppData: { Local: { App: { 'dane.bin': 5 * MB }, Docker: { 'dysk.vhdx': 50 * MB } } },
        OneDrive: { 'a.docx': 2 * MB, 'b.docx': { alloc: 0, size: 700 * MB, flags: F.RECALL | F.CLOUD } }
      }
    },
    'Program Files': { Edytor: { 'edytor.exe': 20 * MB }, Steam: { steamapps: { common: { Gra: { 'gra.pak': 900 * MB } } } } },
    'pagefile.sys': 64 * MB
  },
  dirFlags: { 'Users\\Test\\OneDrive': F.CLOUD }
}

describe('„Trzyma Windows”', () => {
  it('names what Windows keeps with the numbers of „Foldery” and of the accounts, and nothing that is not there', () => {
    const v = open({ ...disk, header: { accounts: [{ id: 'reserved', bytes: 7 * MB, count: 1 }, { id: 'mft', bytes: MB, count: 1 }] } })
    expect(v.overview().held.map((h) => [h.name, h.bytes, h.node])).toEqual([
      ['Pamięć zapasowa', 64 * MB, at(v, 'pagefile.sys')],
      ['Składniki Windowsa (WinSxS)', v.row(at(v, 'Windows\\WinSxS')).alloc, at(v, 'Windows\\WinSxS')],
      ['Zarezerwowane na aktualizacje', 7 * MB, null]
    ])
  })
  it('a disk without Windows keeps nothing', () => expect(open({ tree: { a: MB } }).overview().held).toEqual([]))
})

describe('sums', () => {
  it('counts a file with two names once, on its main name', () => {
    const v = open(disk)
    expect(v.row(at(v, 'Windows')).alloc).toBe(8 * MB)
    expect(v.row(at(v, 'Windows')).files).toBe(1)
    const other = v.row(at(v, 'Windows\\System32\\a.dll'))
    expect(other).toMatchObject({ alloc: 0, size: 8 * MB, otherNames: 1 })
    expect(v.otherNames(other.id)).toEqual(['C:\\Windows\\WinSxS\\a.dll'])
  })

  it('gives the same number for the same thing on every view', () => {
    const v = open(disk)
    const total = v.summary().balance.files
    const id = at(v, 'Users\\Test\\Filmy\\wakacje.mp4')
    const everywhere = [
      v.children(at(v, 'Users\\Test\\Filmy'), all).rows.find((r) => r.id === id)!.alloc,
      v.largest({ offset: 0, limit: 100 }).rows.find((r) => r.id === id)!.alloc,
      v.map(0, 1600, 900).find((r) => r.id === id)!.alloc,
      v.trail(id).at(-1)!.alloc
    ]
    expect(new Set(everywhere)).toEqual(new Set([300 * MB]))
    expect(v.children(0, all).rows.reduce((s, r) => s + r.alloc, 0)).toBe(total)
    expect(v.kindRows().reduce((s, r) => s + r.alloc, 0)).toBe(total)
    expect(v.map(0, 1600, 900).filter((r) => r.depth === 0).reduce((s, r) => s + r.alloc, 0)).toBe(total)
    expect(v.row(0).alloc).toBe(total)
  })

  it('pages do not overlap and count every child', () => {
    const v = open({ tree: { d: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`plik ${i}.txt`, 4096])) } })
    const d = at(v, 'd')
    const pages = [0, 10, 20].flatMap((offset) => v.children(d, { sort: 'alloc', desc: true, offset, limit: 10 }).rows.map((r) => r.id))
    expect(new Set(pages).size).toBe(25)
    expect(v.children(d, { sort: 'name', desc: false, offset: 0, limit: 3 }).rows.map((r) => r.name)).toEqual(['plik 0.txt', 'plik 1.txt', 'plik 2.txt'])
  })
})

describe('a folder whose files have names outside it too', () => {
  const film = { alloc: 500 * MB, link: 'film' }
  const v = open({
    tree: {
      F: { Seriale: { 'odcinek.mkv': { ...film }, 'inny.mkv': 10 * MB } },
      'Biblioteka na filmy': { 'odcinek.mkv': { ...film } },
      Pakiety: { magazyn: { a: { alloc: 3 * MB, link: 'a' } }, projekt: { a: { alloc: 3 * MB, link: 'a' } } }
    }
  })
  const outside = (path: string): number | undefined => v.row(at(v, path)).outside

  it('says how much of its size would not come back', () => {
    expect(outside('F\\Seriale')).toBe(500 * MB)
    expect(outside('F')).toBe(500 * MB)
    expect(outside('Pakiety\\magazyn')).toBe(3 * MB)
  })
  it('is silent when every name lies inside, and where the file is not counted', () => {
    expect(outside('Pakiety')).toBeUndefined()
    expect(outside('Biblioteka na filmy')).toBeUndefined()
    expect(outside('Pakiety\\projekt')).toBeUndefined()
    expect(v.row(0).outside).toBeUndefined()
  })
  it('knows a third name that lies far from the other two', () => {
    const three = open({ tree: { A: { B: { x: { alloc: MB, link: 'x' }, y: { link: 'x' } } }, C: { D: { z: { link: 'x' } } } } })
    expect([three.row(at(three, 'A\\B')).outside, three.row(at(three, 'A')).outside, three.row(0).outside]).toEqual([MB, MB, undefined])
  })
})

describe('the program’s own quarantine', () => {
  const v = open({
    tree: {
      '$RegulatedSpace.Quarantine': { '{1}': { item: 5000 * MB, 'meta.json': 4096 }, '{2}': { item: { 'film.mkv': 700 * MB, steamapps: { 'gra.pak': 200 * MB }, 'dysk.vhdx': 90 * MB, src: { '.git': { HEAD: 4096 }, 'a.ts': 4096 } } } },
      '$RegulatedSpace.Quarantine.obcy-1': { 'film.mkv': 3 * MB },
      '$Recycle.Bin': { 'S-1': { 'stary.mkv': 300 * MB, steamapps: { 'b.pak': MB } } },
      Users: { Test: { 'film.mkv': 100 * MB } }
    }
  })
  it('is a kind of its own: neither the bin nor the films nor the games hold it', () => {
    expect(v.kindRows().map((r) => [r.name, Math.round(r.alloc / MB)])).toEqual([
      ['Kwarantanna', 5993],
      ['Kosz', 301],
      ['Filmy i nagrania', 100]
    ])
    expect(v.kindRows()[0]!.top.map((r) => r.path)).toEqual(['C:\\$RegulatedSpace.Quarantine', 'C:\\$RegulatedSpace.Quarantine.obcy-1'])
  })
  it('is known at any depth: that of a share lies in the folder which is shared', () => {
    const deep = open({ tree: { Wspolny: { '$RegulatedSpace.Quarantine.siec': { '{1}': { item: 5 * MB, 'meta.json': 4096 }, '{2}': { item: { 'film.mkv': 7 * MB, steamapps: { 'gra.pak': 2 * MB } } } }, 'film.mkv': MB } } })
    expect(deep.kindRows().map((r) => [r.name, Math.round(r.alloc / MB)])).toEqual([
      ['Kwarantanna', 14],
      ['Filmy i nagrania', 1]
    ])
    expect(deep.kindRows()[0]!.top.map((r) => r.path)).toEqual(['C:\\Wspolny\\$RegulatedSpace.Quarantine.siec'])
    const note = (path: string): string | null => deep.row(at(deep, path)).note
    expect(note('Wspolny\\$RegulatedSpace.Quarantine.siec')).toContain('Kwarantanna tego programu')
    expect(note('Wspolny\\$RegulatedSpace.Quarantine.siec\\{2}\\item\\film.mkv')).toContain('Część kwarantanny')
    expect(note('Wspolny\\film.mkv')).toBeNull()
  })
  it('says what a thing with a name like „item” is', () => {
    const [first] = v.largest({ offset: 0, limit: 1 }).rows
    expect(first).toMatchObject({ name: 'item', kind: 'kwarantanna' })
    expect(first!.note).toContain('na ekranie „Kwarantanna”')
    expect(v.row(at(v, '$RegulatedSpace.Quarantine')).note).toContain('Kwarantanna')
    // Nothing there can be put back from the page, so it does not say so.
    expect(v.row(at(v, '$RegulatedSpace.Quarantine.obcy-1\\film.mkv')).note).toContain('nie używa')
  })
})

describe('a network disk', () => {
  it('says to every page when its server does not tell where its folders lie', () => {
    const header = (o: object) => open({ tree: { a: MB }, header: { source: 'walk', volume: { kind: 'network', letter: 'Z', path: 'Z:\\' }, ...o } })
    const v = header({ serverLinks: 'unknown' })
    expect([v.summary().volume.serverLinks, v.overview().volume.serverLinks]).toEqual(['unknown', 'unknown'])
    expect(header({}).summary().volume).not.toHaveProperty('serverLinks')
  })
  const net = (tree: TestDir) => open({ tree, header: { source: 'walk', volume: { kind: 'network', letter: 'Z', path: 'Z:\\', serial: '', fs: 'ext4' } } })
  const kinds = (v: ScanView, paths: string[]) => paths.map((p) => v.row(at(v, p)).kind)
  it('has the quarantine of the program, and the bin and the copies of its server, wherever they lie', () => {
    const v = net({ '$RegulatedSpace.Quarantine': { '{1}': { item: 5 * MB } }, '#recycle': { 'a.mkv': MB }, Filmy: { '@eaDir': { 'b.jpg': MB }, '.snapshot': { 'c.mkv': MB }, 'd.mkv': MB }, 'System Volume Information': { x: MB } })
    expect(kinds(v, ['$RegulatedSpace.Quarantine\\{1}\\item', '#recycle\\a.mkv', 'Filmy\\@eaDir\\b.jpg', 'Filmy\\.snapshot\\c.mkv', 'System Volume Information\\x', 'Filmy\\d.mkv'])).toEqual(['kwarantanna', 'kosz', 'system', 'system', 'system', 'filmy'])
    expect(v.row(at(v, '$RegulatedSpace.Quarantine\\{1}\\item')).note).toContain('na ekranie „Kwarantanna”')
    expect(v.row(at(v, '#recycle')).note).toContain('Kosz serwera')
  })
  it('names of folders of Windows mean nothing there, unless it is the disk of a Windows', () => {
    const tree = { Boot: { 'a.iso': MB }, Windows: { 'b.iso': MB }, 'Program Files': { 'c.pdf': MB } }
    expect(kinds(net(tree), ['Boot\\a.iso', 'Windows\\b.iso', 'Program Files\\c.pdf'])).toEqual(['archiwa', 'archiwa', 'dokumenty'])
    expect(kinds(net({ ...tree, Windows: { System32: { 'x.dll': MB }, 'b.iso': MB } }), ['Boot\\a.iso', 'Windows\\b.iso', 'Program Files\\c.pdf'])).toEqual(['system', 'system', 'programy'])
  })
  it('has no bin of Windows and nothing that this Windows keeps, so nothing of it stands on a list', () => {
    const v = net({ '$Recycle.Bin': { 'S-1': { a: 900 * MB } }, 'Windows.old': { b: 900 * MB }, 'pagefile.sys': 900 * MB })
    expect(v.overview()).toMatchObject({ held: [], places: [] })
    expect(v.row(at(v, '$Recycle.Bin')).note).toContain('Kosz serwera')
    expect(v.row(at(v, 'pagefile.sys')).note).toBeNull()
  })
})

describe('the copy of a move that has no name of its own yet', () => {
  it('says what it is, with everything in it, wherever it is listed', () => {
    const copy = '~RegulatedSpace 0123456789abcdef0123456789abcdef.tmp'
    const v = open({ tree: { Archiwum: { [copy]: { Seriale: { 'film.mkv': 700 * MB } }, 'inny.mkv': MB } } })
    for (const path of [copy, `${copy}\\Seriale`, `${copy}\\Seriale\\film.mkv`]) expect(v.row(at(v, `Archiwum\\${path}`)).note).toContain('czy oryginał jest na swoim miejscu')
    expect([v.row(at(v, 'Archiwum')).note, v.row(at(v, 'Archiwum\\inny.mkv')).note]).toEqual([null, null])
    expect(v.largest({ offset: 0, limit: 1 }).rows[0]!.note).toContain('czy oryginał jest na swoim miejscu')
  })
})

describe('balance', () => {
  it('is complete within 0,1 % and says so', () => {
    const v = open({ tree: { a: 1000 * MB }, header: { accounts: [{ id: 'mft', bytes: 100 * MB, count: 1 }], windows: { usedAfter: 1101 * MB, usedBefore: 1100 * MB } } })
    expect(v.summary().balance).toMatchObject({ files: 1000 * MB, accounts: 100 * MB, unexplained: MB, changedDuring: MB, complete: true, reasons: [] })
    expect(v.overview().special.map((r) => [r.id, r.bytes])).toEqual([
      ['mft', 100 * MB],
      ['unexplained', MB]
    ])
  })

  it('is incomplete above 0,1 %, both ways', () => {
    for (const usedAfter of [1002 * MB, 998 * MB]) {
      const b = open({ tree: { a: 1000 * MB }, header: { windows: { usedAfter } } }).summary().balance
      expect(b.complete).toBe(false)
      expect(b.reasons).toHaveLength(1)
    }
  })

  it('on ReFS more than Windows says is no change during the scan: files may share their place', () => {
    const v = open({ tree: { a: 20_000 * MB }, header: { source: 'walk', volume: { fs: 'ReFS' }, windows: { usedAfter: 10_000 * MB } } })
    const said = [...v.summary().balance.reasons, v.overview().special.at(-1)!.note]
    expect(said).toHaveLength(2)
    for (const s of said) {
      expect(s).toContain('mogą mieć wspólne miejsce')
      expect(s).not.toContain('w trakcie')
    }
  })

  it('is incomplete when a place was skipped, although the sum agrees', () => {
    const b = open({ tree: { a: MB }, header: { skipped: [{ path: 'C:\\b', reason: 'denied', detail: '' }, { path: 'C:\\c', reason: 'denied', detail: '' }] } }).summary().balance
    expect(b).toMatchObject({ complete: false, reasons: ['2\u00a0foldery bez prawa odczytu.'] })
  })

  it('a shortcut of the server is told, and the scan is complete all the same', () => {
    const v = open({ tree: { a: MB }, header: { skipped: [{ path: 'N:\\zdjecia', reason: 'link', detail: 'zdanie' }] } })
    expect(v.summary().balance).toMatchObject({ complete: true, reasons: [] })
    expect(v.overview().skipped).toHaveLength(1)
  })

  it.each([
    ['damaged', '1', '2\u00a0nieczytelne miejsca na dysku.'],
    ['changed', '1', '2\u00a0elementy zniknęły w trakcie skanu.'],
    ['busy', '1', '2\u00a0miejsca zajęte przez inny program.'],
    ['offline', '1', 'Dysk sieciowy przestał odpowiadać.'],
    ['too-many', '123', 'Pominiętych miejsc jest więcej, niż mieści lista.']
  ] as const)('no place is left out without a word: %s', (reason, detail, sentence) => {
    const b = open({ tree: { a: MB }, header: { skipped: [{ path: 'C:\\b', reason, detail }, { path: 'C:\\c', reason, detail }] } }).summary().balance
    expect(b).toMatchObject({ complete: false, reasons: [sentence] })
  })

  it('does not hold a network folder to the sum of the whole disk', () => {
    const v = open({ tree: { a: MB }, header: { volume: { kind: 'network', letter: 'N', path: 'N:\\' }, windows: { usedAfter: 900 * MB } } })
    expect(v.summary().balance.complete).toBe(true)
    expect(v.overview().special).toEqual([])
  })
})

describe('kinds', () => {
  const kindOf = (path: string): string => {
    const v = open(disk)
    return v.row(at(v, path)).kind
  }
  it.each([
    ['Windows\\WinSxS\\a.dll', 'system'],
    ['pagefile.sys', 'system'],
    ['Users\\Test\\Filmy\\wakacje.mp4', 'filmy'],
    ['Users\\Test\\Filmy', 'filmy'],
    ['Users\\Test\\Projekt\\film.mp4', 'kod'],
    ['Users\\Test\\AppData\\Local\\App\\dane.bin', 'programy'],
    ['Users\\Test\\AppData\\Local\\Docker\\dysk.vhdx', 'maszyny'],
    ['Program Files\\Edytor\\edytor.exe', 'programy'],
    ['Program Files\\Steam\\steamapps\\common\\Gra\\gra.pak', 'gry'],
    ['Users\\Test', 'inne']
  ])('%s is %s', (path, kind) => expect(kindOf(path)).toBe(kind))

  it('lists only places that hold nothing else', () => {
    const rows = open(disk).kindRows()
    const games = rows.find((r) => r.kind === 'gry')!
    expect(games.top.map((r) => r.path)).toEqual(['C:\\Program Files\\Steam\\steamapps'])
    const programs = rows.find((r) => r.kind === 'programy')!
    expect(programs.top.map((r) => r.path)).toEqual(['C:\\Program Files\\Edytor', 'C:\\Users\\Test\\AppData\\Local\\App'])
    for (const r of rows) expect(r.top.reduce((s, x) => s + x.alloc, 0)).toBeLessThanOrEqual(r.alloc)
  })
})

describe('endings of names within a kind', () => {
  it('the largest first, any letter case together, files without one apart; a second name of a file does not count twice', () => {
    const v = open({ tree: { a: { 'x.PSD': 5 * MB, 'y.psd': 2 * MB, 'z.jpg': 3 * MB }, b: { 'k.jpg': { alloc: MB, size: MB, link: 'l' }, 'm.jpg': { alloc: MB, size: MB, link: 'l' } } } })
    const row = v.kindRows().find((r) => r.kind === 'zdjecia')!
    expect(row.exts).toEqual([
      { ext: 'psd', alloc: 7 * MB, files: 2 },
      { ext: 'jpg', alloc: 4 * MB, files: 2 }
    ])
    const other = open({ tree: { README: MB, '.profile': MB, 'dane.': MB, 'a.bardzo-dlugie-zakonczenie': MB, 'plik.qqq': 2 * MB } }).kindRows().find((r) => r.kind === 'inne')!
    expect(other.exts).toEqual([
      { ext: '', alloc: 3 * MB, files: 3 },
      { ext: 'qqq', alloc: 2 * MB, files: 1 },
      { ext: 'profile', alloc: MB, files: 1 }
    ])
  })
  it('what it says is what „Szukaj” finds for it', () => {
    const v = open(disk)
    for (const r of v.kindRows()) for (const e of r.exts) if (e.ext) expect(v.search({ text: `*.${e.ext}`, what: 'files', kind: r.kind, offset: 0, limit: 1 }).bytes).toBe(e.alloc)
  })
})

describe('cloud', () => {
  it('tells what lies on the disk from what lies only in the cloud', () => {
    expect(open(disk).cloud()).toEqual([{ id: expect.any(Number), path: 'C:\\Users\\Test\\OneDrive', onDisk: 2 * MB, onlyInCloud: 700 * MB, filesOnDisk: 1, filesInCloud: 1 }])
  })
})

describe('keep', () => {
  it('covers the whole subtree, whatever the letter case, and nothing beside it', () => {
    const v = open(disk)
    v.setKeep(['c:\\users\\test\\FILMY', 'D:\\inny dysk', 'C:\\nie ma'])
    expect(v.row(at(v, 'Users\\Test\\Filmy\\wakacje.mp4')).keep).toBe(true)
    expect(v.row(at(v, 'Users\\Test\\Filmy')).keep).toBe(true)
    expect(v.row(at(v, 'Users\\Test')).keep).toBe(false)
    expect(v.row(at(v, 'Users\\Test\\Projekt')).keep).toBe(false)
  })
  it('of two names that differ only in letter case it covers the one that was marked', () => {
    const v = open({ tree: { Data: { a: MB }, data: { b: MB } } })
    v.setKeep(['C:\\data'])
    const kept = v.children(0, { sort: 'name', desc: false, offset: 0, limit: 9 }).rows.filter((r) => r.keep)
    expect(kept.map((r) => r.name)).toEqual(['data'])
  })
})

describe('asked again', () => {
  /** How many names were read from the scan meanwhile: what is remembered reads only those of the rows it gives. */
  const reads = (v: ScanView) => {
    const { names } = v.s
    let n = 0
    Object.defineProperty(v.s, 'names', { get: () => (n++, names) })
    return (ask: () => unknown): number => {
      const before = n
      ask()
      return n - before
    }
  }
  const files = (k: number, name: string): TestDir => Object.fromEntries(Array.from({ length: k }, (_, i) => [`${name} ${i}.mp4`, 4096 * (i + 1)]))

  it('the kinds count the disk once, and the marks on their places are of now', () => {
    const v = open({ tree: { Filmy: files(600, 'film'), 'a.zip': 4096 } })
    const during = reads(v)
    const first = v.kindRows()
    v.setBin([{ path: 'C:\\Filmy', movedAt: 2_000_000, gone: false }])
    v.setKeep(['C:\\Filmy'])
    let again = first
    expect(during(() => (again = v.kindRows()))).toBeLessThan(20)
    expect(again.map((r) => [r.alloc, r.files, r.exts])).toEqual(first.map((r) => [r.alloc, r.files, r.exts]))
    expect([first, again].map((k) => k[0]!.top.map((r) => [r.path, r.inBin, r.keep]))).toEqual([[['C:\\Filmy', false, false]], [['C:\\Filmy', true, true]]])
    v.setBin([])
    v.setKeep([])
    expect(v.kindRows()).toEqual(first)
  })

  it('the clouds are looked for once', () => {
    const v = open(disk)
    expect(v.cloud()).toHaveLength(1)
    expect(v.cloud()).toBe(v.cloud())
  })

  it('the pages of several large folders in turn sort each of them once', () => {
    const v = open({ tree: { a: files(400, 'a'), b: files(400, 'b') } })
    const [a, b] = [at(v, 'a'), at(v, 'b')]
    const during = reads(v)
    const page = (node: number, offset: number) => v.children(node, { sort: 'name', desc: false, offset, limit: 10 }).rows.map((r) => r.name)
    const wanted = [0, 100, 200].map((offset) => [page(a, offset), page(b, offset)])
    expect(during(() => expect([0, 100, 200].map((offset) => [page(a, offset), page(b, offset)])).toEqual(wanted))).toBeLessThan(400)
    expect(wanted[1]![1]![0]).toBe('b 100.mp4')
  })

  it('orders of many folders do not pile up', () => {
    const v = open({ tree: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`d${i}`, files(3, 'x')])) })
    for (const r of v.children(0, all).rows) v.children(r.id, all)
    expect((v as unknown as { sorted: Map<string, unknown> }).sorted.size).toBeLessThanOrEqual(16)
  })
})

describe('many paths at once', () => {
  /** What one path meant before they were looked for together: every child of every folder on the way. */
  const plainly = (v: ScanView, path: string): number => {
    const root = v.s.header.volume.path
    if (!fold(`${path}\\`).startsWith(fold(root))) return -1
    let i = 0
    for (const part of path.slice(root.length).split('\\').filter(Boolean)) {
      const children = [...v.t.childIds.subarray(v.t.childStart[i]!, v.t.childStart[i + 1]!)].filter((c) => v.s.nameLen[c] === part.length)
      const next = children.find((c) => nameOf(v.s, c) === part) ?? children.find((c) => fold(nameOf(v.s, c)) === fold(part))
      if (next === undefined) return -1
      i = next
    }
    return i
  }

  it('finds the same places as one by one: letter case, half of a character, what is not there and the disk itself', () => {
    const v = open({
      tree: {
        Data: { A: 1, a: 2, 'x\ud83d': 3, 'x\ude00': 4, Źródło: { 'ŁĄKA.txt': 5 } },
        data: { b: 6, 'łąka.txt': 7 },
        DATA: { b: 8 },
        // Lower case of this letter is longer than the letter.
        İ: { 'i\u0307': 9, 'ΟΔΟΣ': 10 }
      }
    })
    const tops = ['Data', 'data', 'DATA', 'dAtA', 'İ', 'i\u0307', 'nie ma', '']
    const below = ['', 'A', 'a', 'b', 'B', 'x\ud83d', 'X\ud83d', 'x\ude00', 'x\ufffd', 'źródło\\łąka.TXT', 'ŹRÓDŁO', 'ŁĄKA.TXT', 'łąka.txt', 'i\u0307', 'İ', 'οδος', 'οδοσ', 'b\\c', '\\b\\']
    const paths = ['C:', 'C:\\', 'c:\\DATA\\B', 'D:\\Data', '', 'C:Data', ...tops.flatMap((t) => below.map((b) => `C:\\${t}\\${b}`))]
    const want = paths.map((p) => plainly(v, p))
    expect(new Set(want).size).toBeGreaterThan(12)
    expect(findPaths(v.s, v.t, paths)).toEqual(want)
    expect(paths.map((p) => findPath(v.s, v.t, p))).toEqual(want)
  })

  it('thousands from one folder cost one look at the folder, not one for each', () => {
    const n = 4000
    const files = Object.fromEntries(Array.from({ length: n }, (_, i) => [`tmp${String(i).padStart(6, '0')}.tmp`, 4096]))
    const v = open({ tree: { Users: { Test: { Temp: files } } } })
    const names = v.s.names
    let read = 0
    Object.defineProperty(v.s, 'names', { get: () => (read++, names) })
    const paths = Object.keys(files).map((f) => `C:\\Users\\Test\\Temp\\${f}`)
    v.setBin(paths.map((path) => ({ path, movedAt: 2_000_000, gone: false })))
    expect(read).toBeLessThan(2 * n)
    read = 0
    v.setKeep(paths)
    expect(read).toBeLessThan(2 * n)
    expect([v.isInBin(v.s.n - 1), v.isKept(v.s.n - 1), v.isInBin(1)]).toEqual([true, true, false])
  })
})

it('sorts by the length it shows: a further name of a long file goes before a short one', () => {
  const v = open({ tree: { A: { film: { alloc: 900 * MB, link: 'k' } }, B: { film: { link: 'k' }, y: MB } } })
  const rows = v.children(at(v, 'B'), { sort: 'size', desc: true, offset: 0, limit: 9 }).rows
  expect(rows.map((r) => [r.name, r.size])).toEqual([
    ['film', 900 * MB],
    ['y', MB]
  ])
})

describe('a damaged file is refused, not shown with wrong sums', () => {
  const good = (): Uint8Array => buildScan({ tree: { a: { b: { c: 1 } } } })
  const column = (bytes: Uint8Array, name: 'parent' | 'nameAt'): number => {
    const s = openScan(bytes)
    return s[name].byteOffset
  }
  it('cut short', () => expect(() => openScan(good().subarray(0, good().length - 16))).toThrow(BadScan))
  it('another file', () => expect(() => openScan(new Uint8Array(64))).toThrow(BadScan))
  it('a loop of folders', () => {
    const bytes = good()
    // a (1) under b (2), b under a
    new DataView(bytes.buffer).setInt32(column(bytes, 'parent') + 4, 2, true)
    expect(() => new ScanView('t', bytes)).toThrow(BadScan)
  })
  it('a parent outside the file', () => {
    const bytes = good()
    new DataView(bytes.buffer).setInt32(column(bytes, 'parent') + 8, 99, true)
    expect(() => openScan(bytes)).toThrow(BadScan)
  })
  it('a name outside the file', () => {
    const bytes = good()
    new DataView(bytes.buffer).setUint32(column(bytes, 'nameAt') + 8, 9999, true)
    expect(() => openScan(bytes)).toThrow(BadScan)
  })
  it('reads a file that starts at an odd place of a buffer', () => {
    const g = good()
    const shifted = new Uint8Array(g.length + 3)
    shifted.set(g, 3)
    expect(openScan(shifted.subarray(3)).n).toBe(openScan(g).n)
  })
})
