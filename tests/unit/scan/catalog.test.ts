import { describe, expect, it } from 'vitest'
import type { CleanCategory, Places } from '@shared/catalog/types'
import { F } from '@shared/scanFormat'
import { categoriesOf, findCategory, segmentsOf } from '../../../src/scan/catalog'
import { findPath } from '../../../src/scan/tree'
import { ScanView } from '../../../src/scan/view'
import { buildScan, type TestScan } from '../../helpers/rsscan'

const MB = 1024 * 1024
const DAY = 24 * 60 * 60
const NOW = 1000 * DAY
const places: Places = { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local', APPDATA: 'C:\\Users\\Test\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\Test', PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows' }
const category = (o: Partial<CleanCategory>): CleanCategory => ({ id: 'x', name: '', group: 'do-przejrzenia', family: '', places: ['%LOCALAPPDATA%\\Temp\\*'], owner: [], pick: false, minAgeDays: 0, effect: '', back: '', sources: [], how: 'kwarantanna', undo: true, sensitive: false, ...o })
const open = (o: TestScan): ScanView => new ScanView('t', buildScan(o))
const local = (tree: TestScan['tree']): TestScan['tree'] => ({ Users: { Test: { AppData: { Local: tree } } } })
const find = (v: ScanView, c: CleanCategory, days?: number) => {
  const r = findCategory(v, c, places, NOW * 1000, days)
  expect(r.alloc).toBe(r.items.reduce((s, i) => s + i.alloc, 0))
  return r
}
const paths = (r: { items: { path: string }[] }): string[] => r.items.map((i) => i.path.replace(`${places.LOCALAPPDATA}\\`, ''))

describe('categoriesOf', () => {
  const temp = category({ id: 'temp', places: ['%LOCALAPPDATA%\\Temp\\*'] })
  const cache = category({ id: 'cache', places: ['%LOCALAPPDATA%\\Chrome\\*\\Cache'] })
  const v = open({ tree: local({ Temp: { paczka: { a: MB, b: MB } }, Chrome: { Profil: { Cache: { x: 3 * MB }, Historia: { y: 2 * MB } } }, Inne: { z: MB } }) })
  const of = (paths: string[], all = [temp, cache]) => categoriesOf(v, paths.map((p) => findPath(v.s, v.t, `${places.LOCALAPPDATA}\\${p}`)), all, places, NOW * 1000)
  it('names the category that takes the folder whole, from inside it or together with what is above it', () => {
    expect(of(['Temp', 'Temp\\paczka', 'Chrome\\Profil\\Cache', 'Chrome\\Profil', 'Inne'])).toEqual(['temp', 'temp', 'cache', 'cache', null])
  })
  it('says nothing when it would leave more than half, or when things are only taken one by one', () => {
    const small = category({ id: 'mala', places: ['%LOCALAPPDATA%\\Chrome\\Profil\\Historia'] })
    expect(of(['Chrome\\Profil', 'Chrome\\Profil\\Historia'], [small])).toEqual([null, 'mala'])
    expect(of(['Temp'], [{ ...temp, pick: true }])).toEqual([null])
  })
  it('says nothing where nobody knows how much will go, and where one thing that stays keeps all of it', () => {
    const w = open({ tree: { Windows: { WinSxS: { a: MB } }, 'Windows.old': { x: MB }, '$Recycle.Bin': { S: { $R1: { b: MB }, $R2: { c: MB } } } } })
    const store = category({ id: 'store', places: ['%WINDIR%\\WinSxS'], how: 'component-cleanup' })
    const old = category({ id: 'old', places: ['%SYSTEMDRIVE%\\Windows.old'], how: 'windows-old' })
    const thrown = category({ id: 'bin', places: ['%BIN%\\*'], how: 'recycle-bin' })
    const all = ['C:\\Windows\\WinSxS', 'C:\\Windows.old', 'C:\\$Recycle.Bin\\S\\$R1']
    const now = () => categoriesOf(w, all.map((p) => findPath(w.s, w.t, p)), [store, old, thrown], { ...places, sid: 'S' }, NOW * 1000)
    expect(now()).toEqual([null, 'old', 'bin'])
    w.setKeep(['C:\\Windows.old\\x', 'C:\\$Recycle.Bin\\S\\$R2'])
    expect(now()).toEqual([null, null, null])
  })
})

describe('findCategory', () => {
  it('on a network disk finds the places of any disk, and never a bin: Windows has none there', () => {
    const v = open({ tree: { SteamLibrary: { a: MB }, '$Recycle.Bin': { S: { $R1: MB } } }, header: { volume: { kind: 'network', letter: 'Z', path: 'Z:\\', fs: 'ext4' } } })
    const sid = { ...places, sid: 'S' }
    expect(paths(findCategory(v, category({ places: ['%DRIVE%\\SteamLibrary\\*'] }), sid, NOW * 1000))).toEqual(['Z:\\SteamLibrary\\a'])
    expect(findCategory(v, category({ places: ['%BIN%\\*'], how: 'recycle-bin' }), sid, NOW * 1000)).toMatchObject({ items: [], left: [], unread: 0 })
  })

  it('takes what lies in a folder, not the folder, and shows the scan’s own numbers', () => {
    const v = open({ tree: local({ Temp: { a: MB, b: { c: 2 * MB, d: MB } }, Inne: { x: 9 * MB } }) })
    const r = find(v, category({}))
    expect(paths(r)).toEqual(['Temp\\b', 'Temp\\a'])
    expect(r).toMatchObject({ alloc: 4 * MB, files: 3 })
    expect(r.items[0]!.alloc).toBe(v.row(r.items[0]!.node).alloc)
  })

  it('knows a star in the middle, a part of a name and any letter case', () => {
    const v = open({ tree: local({ Przegladarka: { 'Profil 1': { Cache: { x: MB } }, 'Profil 2': { cache: { y: MB }, Historia: MB }, luzem: MB } }) })
    expect(paths(find(v, category({ places: ['%LOCALAPPDATA%\\Przegladarka\\Profil *\\Cache'] }))).sort()).toEqual(['Przegladarka\\Profil 1\\Cache', 'Przegladarka\\Profil 2\\cache'])
  })

  it('counts a place named by two patterns once', () => {
    const v = open({ tree: local({ Temp: { a: { b: MB } } }) })
    expect(find(v, category({ places: ['%LOCALAPPDATA%\\Temp\\a\\b', '%LOCALAPPDATA%\\Temp\\*', '%LOCALAPPDATA%\\Temp\\a'] })).alloc).toBe(MB)
  })

  it('leaves what changed lately, also deep inside, and what has no date', () => {
    const old = { alloc: MB, mtime: NOW - 30 * DAY }
    const v = open({ tree: local({ Temp: { stary: old, nowy: { alloc: MB, mtime: NOW - DAY }, folder: { a: old, b: { c: { alloc: MB, mtime: NOW - DAY } } }, 'bez daty': MB } }) })
    const r = find(v, category({ minAgeDays: 7 }))
    expect(paths(r)).toEqual(['Temp\\stary'])
    expect(r.tooNew).toBe(3)
  })

  it('counts the age of a folder like the helper does: from its own date too, but not from that of the folder it lies in', () => {
    const old = { alloc: MB, mtime: NOW - 30 * DAY }
    const v = open({ tree: local({ Temp: { ubylo: { a: old }, glebiej: { b: { c: old } }, stary: { d: old }, plik: old } }) })
    const at = (path: string): number => findPath(v.s, v.t, `${places.LOCALAPPDATA}\\Temp${path}`)
    for (const [path, days] of [['\\ubylo', 0], ['\\glebiej\\b', 1], ['\\stary', 20], ['', 0]] as const) v.s.mtime[at(path)] = NOW - days * DAY - 3600
    const r = find(v, category({ minAgeDays: 7 }))
    expect([paths(r).sort(), r.tooNew]).toEqual([['Temp\\plik', 'Temp\\stary'], 2])
    expect(r.items.find((i) => i.dir)!.used).toBe(NOW - 20 * DAY - 3600)
    // Looking into a folder is an opening of the folder, not of what is in it.
    const looked = open({ tree: local({ Temp: { x: { a: old } } }), header: { lastAccessOn: true } })
    looked.s.mtime[findPath(looked.s, looked.t, `${places.LOCALAPPDATA}\\Temp\\x`)] = NOW - 20 * DAY
    looked.s.atime[findPath(looked.s, looked.t, `${places.LOCALAPPDATA}\\Temp\\x`)] = NOW - 60
    expect(findCategory(looked, category({ pick: true, minAgeDays: 7 }), places, NOW * 1000)).toMatchObject({ date: 'otwarcie', count: 1 })
  })

  it('never touches „nie ruszać”, the cloud, code or a link', () => {
    const v = open({
      tree: local({ Temp: { repo: { '.git': { HEAD: MB }, x: MB }, chmura: { p: { alloc: 0, size: MB, flags: F.CLOUD | F.RECALL } }, zachowaj: { gleboko: { y: MB } }, link: {}, zwykly: MB } }),
      dirFlags: { 'Users\\Test\\AppData\\Local\\Temp\\link': F.SURROGATE | F.REPARSE }
    })
    v.setKeep([`${places.LOCALAPPDATA}\\Temp\\zachowaj\\gleboko`])
    const r = find(v, category({}))
    expect(paths(r)).toEqual(['Temp\\zwykly'])
    expect(r.leftCount).toBe(4)
    expect(Object.fromEntries(r.left.map((l) => [l.path.split('\\').at(-1), l.why]))).toEqual({ repo: 'kod', chmura: 'chmura', zachowaj: 'nie ruszać', link: 'dowiązanie' })
    v.setKeep(['C:\\Users\\Test'])
    expect(find(v, category({})).items).toEqual([])
  })

  it('knows code by the same marks as „Rodzaje”, on the place itself, in it and above it', () => {
    const f = { alloc: MB, mtime: NOW - 400 * DAY }
    const inside = (tree: TestScan['tree']) => open({ tree: { Users: { Test: { Downloads: tree } } } })
    const c = category({ places: ['%USERPROFILE%\\Downloads\\*'], minAgeDays: 90 })
    const marks: TestScan['tree'][] = [{ '.git': { HEAD: f } }, { '.git': f }, { '.hg': { x: f } }, { '.svn': { x: f } }, { node_modules: { a: f } }, { '.venv': { a: f } }, { __pycache__: { a: f } }]
    for (const mark of marks) {
      const v = inside({ strona: { ...mark, x: f }, film: f })
      expect(find(v, c), JSON.stringify(mark)).toMatchObject({ count: 1, left: [{ path: 'C:\\Users\\Test\\Downloads\\strona', why: 'kod' }] })
      expect(v.row(findPath(v.s, v.t, 'C:\\Users\\Test\\Downloads\\strona')).kind).toBe('kod')
      // The repository lies right in the folder: neither it nor what is beside it is offered.
      const right = find(inside({ ...mark, 'program.cs': f, zdjecia: { a: f } }), c)
      expect(right.items).toEqual([])
      expect(right.left.map((l) => l.why)).toEqual(['kod', 'kod', 'kod'])
    }
    // Names alone: a file called like a folder of packages is no project.
    expect(find(inside({ x: { node_modules: f } }), c).count).toBe(1)
    // Packages in the folder of the user, as „Rodzaje” sees it, do not reach into the data of programs; a repository does.
    const home = (mark: string) => open({ tree: { Users: { Test: { [mark]: { a: f }, Downloads: { a: f }, AppData: { Local: { Temp: { b: f } } } } } } })
    expect([find(home('node_modules'), c).count, find(home('node_modules'), category({})).count]).toEqual([0, 1])
    expect([find(home('.git'), c).count, find(home('.git'), category({})).count]).toEqual([0, 0])
  })

  it('in Pobrane also a project without a repository stays, and nothing of what Windows itself keeps there is offered', () => {
    const f = { alloc: MB, mtime: NOW - 400 * DAY }
    const tree = Object.fromEntries(['package.json', 'Gra.sln', 'app.csproj', 'pyproject.toml', 'Cargo.toml'].map((name, i) => [`p${i}`, { src: { [name]: f } }]))
    const v = open({ tree: { Users: { Test: { Downloads: { ...tree, 'desktop.ini': f, 'ukryty.dat': { ...f, flags: F.HIDDEN | F.SYSTEM }, 'schowany.txt': { ...f, flags: F.HIDDEN }, film: f } } } } })
    const c = category({ places: ['%USERPROFILE%\\Downloads\\*'], minAgeDays: 90 })
    const r = find(v, { ...c, pick: true })
    expect(r.items.map((i) => i.path.split('\\').at(-1)).sort()).toEqual(['film', 'schowany.txt'])
    expect([r.leftCount, r.left.every((l) => l.why === 'kod'), r.tooNew]).toEqual([5, true, 0])
    // Elsewhere such files say nothing: programs have them too.
    expect(find(v, c).count).toBe(9)
  })

  it('never offers the copy of a move that has no name of its own yet, nor a folder with one', () => {
    const f = { alloc: MB, mtime: NOW - 400 * DAY }
    const copy = '~RegulatedSpace 0123456789abcdef0123456789abcdef.tmp'
    const v = open({ tree: { Users: { Test: { Downloads: { [copy]: { film: f }, Archiwum: { a: f, [copy]: f }, stary: f } } } } })
    const r = find(v, category({ pick: true, places: ['%USERPROFILE%\\Downloads\\*'], minAgeDays: 90 }))
    expect(r.items.map((i) => i.path.split('\\').at(-1))).toEqual(['stary'])
    expect(r.left).toEqual(['Archiwum', copy].map((name) => ({ path: `C:\\Users\\Test\\Downloads\\${name}`, why: 'przenoszenie' })))
    // Below it too, when the place of the category lies in the copy.
    expect(find(v, category({ places: [`%USERPROFILE%\\Downloads\\${copy}\\*`] }))).toMatchObject({ count: 0, left: [{ why: 'przenoszenie' }] })
  })

  it('never offers a folder that holds the quarantine of a share, nor what lies in it', () => {
    const f = { alloc: MB, mtime: NOW - 400 * DAY }
    const v = open({ tree: { Users: { Test: { Downloads: { Wspolny: { a: f, '$RegulatedSpace.Quarantine.siec': { '{1}': { item: f } } }, stary: f } } } } })
    const r = find(v, category({ pick: true, places: ['%USERPROFILE%\\Downloads\\*'], minAgeDays: 90 }))
    expect(r.items.map((i) => i.path.split('\\').at(-1))).toEqual(['stary'])
    expect(r.left).toEqual([{ path: 'C:\\Users\\Test\\Downloads\\Wspolny', why: 'kwarantanna' }])
    expect(find(v, category({ places: ['%USERPROFILE%\\Downloads\\Wspolny\\*\\*'] }))).toMatchObject({ count: 0, left: [{ why: 'kwarantanna' }] })
    // An empty one holds nothing back: otherwise the folder could never go.
    const empty = open({ tree: { Users: { Test: { Downloads: { Wspolny: { a: f, '$RegulatedSpace.Quarantine.siec': {} } } } } } })
    expect(find(empty, category({ pick: true, places: ['%USERPROFILE%\\Downloads\\*'], minAgeDays: 90 }))).toMatchObject({ count: 1, left: [] })
  })

  it('counts the age from the last opening only where Windows writes it down, and from the days that were chosen', () => {
    const c = category({ pick: true, places: ['%USERPROFILE%\\Downloads\\*'], minAgeDays: 90 })
    const tree = { Users: { Test: { Downloads: { czytany: { alloc: MB, mtime: NOW - 400 * DAY, atime: NOW - 40 * DAY } } } } }
    const [on, off] = [open({ tree, header: { lastAccessOn: true } }), open({ tree, header: { lastAccessOn: false } })]
    expect(find(on, c)).toMatchObject({ date: 'otwarcie', count: 0, tooNew: 1 })
    expect(find(on, c, 30)).toMatchObject({ date: 'otwarcie', items: [{ used: NOW - 40 * DAY }], tooNew: 0 })
    expect(find(off, c)).toMatchObject({ date: 'zmiana', items: [{ used: NOW - 400 * DAY }] })
  })

  it('a file without any date makes the place too new, also beside an old one', () => {
    const v = open({ tree: local({ Temp: { x: { a: { alloc: MB, mtime: NOW - 400 * DAY }, b: MB }, y: { a: { alloc: MB, mtime: NOW - 400 * DAY } } } }) })
    const r = find(v, category({ minAgeDays: 7 }))
    expect([paths(r), r.tooNew]).toEqual([['Temp\\y'], 1])
    expect(find(v, category({})).count).toBe(2)
  })

  it('a folder on the way that was not read is told, not taken for an empty one', () => {
    const v = open({ tree: { Windows: { Temp: {} }, Users: { Test: { AppData: { Local: { Temp: { a: MB } } } } } }, dirFlags: { 'Windows\\Temp': F.DENIED } })
    const r = find(v, category({ places: ['%LOCALAPPDATA%\\Temp\\*', '%WINDIR%\\Temp\\*'] }))
    expect(r).toMatchObject({ alloc: MB, unread: 1, left: [{ path: 'C:\\Windows\\Temp', why: 'nieodczytane' }] })
  })

  it('keeps the numbers of every pattern apart', () => {
    const v = open({ tree: local({ A: { x: MB }, B: { y: 2 * MB, z: MB } }) })
    expect(find(v, category({ places: ['%LOCALAPPDATA%\\A\\*', '%LOCALAPPDATA%\\B\\*'] })).by).toEqual([{ alloc: MB, files: 1, count: 1 }, { alloc: 3 * MB, files: 2, count: 2 }])
  })

  it('takes the previous Windows from the disk of Windows only', () => {
    const c = category({ places: ['%SYSTEMDRIVE%\\Windows.old'], how: 'windows-old' })
    expect(find(open({ tree: { 'Windows.old': { x: MB } } }), c).count).toBe(1)
    expect(find(open({ tree: { 'Windows.old': { x: MB } }, header: { volume: { path: 'D:\\', letter: 'D' } } }), c).count).toBe(0)
  })

  it('packages that came with a program of the previous Windows are not somebody’s code', () => {
    const c = category({ places: ['%SYSTEMDRIVE%\\Windows.old'], how: 'windows-old' })
    expect(find(open({ tree: { 'Windows.old': { 'Program Files': { Edytor: { node_modules: { a: MB } } } } } }), c).count).toBe(1)
    expect(find(open({ tree: { 'Windows.old': { Users: { Test: { strona: { node_modules: { a: MB } } } } } } }), c)).toMatchObject({ count: 0, left: [{ why: 'kod' }] })
  })

  it('code and the cloud thrown into the bin do not hide the rest of it, but it is said how many there are; code in Windows.old holds it whole with the reason', () => {
    const inside = { stary: { '.git': { HEAD: MB }, x: MB }, film: 3000 * MB }
    const v = open({ tree: { '$Recycle.Bin': { 'S-1-5-21': inside }, 'Windows.old': { Users: inside } } })
    const bin = find(v, category({ places: ['%DRIVE%\\$Recycle.Bin'], how: 'recycle-bin', minAgeDays: 0 }))
    expect([bin.alloc, bin.leftCount, bin.special]).toEqual([3002 * MB, 0, 1])
    const each = find(open({ tree: { '$Recycle.Bin': { 'S-1-5-21': { $R1: { '.git': { HEAD: MB } }, $R2: { a: { alloc: MB, flags: F.CLOUD } }, $R3: MB } } } }), category({ places: ['%DRIVE%\\$Recycle.Bin\\*\\$R*'], how: 'recycle-bin' }))
    expect([each.count, each.special]).toEqual([3, 2])
    const old = find(v, category({ places: ['%DRIVE%\\Windows.old'], how: 'windows-old', minAgeDays: 0 }))
    expect([old.alloc, old.left]).toEqual([0, [{ path: 'C:\\Windows.old', why: 'kod' }]])
  })

  it('does not follow a link on the way', () => {
    const v = open({ tree: local({ Temp: { a: MB } }), dirFlags: { 'Users\\Test\\AppData\\Local\\Temp': F.SURROGATE | F.REPARSE } })
    expect(find(v, category({})).items).toEqual([])
  })

  it('looks only at the disk that was scanned', () => {
    const d = open({ tree: { Temp: { a: MB } }, header: { volume: { path: 'D:\\', letter: 'D' } } })
    expect(find(d, category({})).items).toEqual([])
    expect(find(d, category({ places: ['%DRIVE%\\Temp\\*'] })).items.map((i) => i.path)).toEqual(['D:\\Temp\\a'])
  })
})

describe('segmentsOf', () => {
  it.each(['%DRIVE%', '%DRIVE%\\*', '%COS%\\x', 'C:\\x', ''])('refuses „%s”', (pattern) => expect(() => segmentsOf(pattern, places, 'C:\\')).toThrow())
})
