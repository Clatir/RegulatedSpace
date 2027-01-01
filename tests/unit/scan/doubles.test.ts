import { describe, expect, it } from 'vitest'
import { F } from '@shared/scanFormat'
import { candidates, comparable, sameLength } from '@scan/doubles'
import { nameOf } from '@scan/scan'
import { ScanView } from '@scan/view'
import { buildScan, type TestDir } from '../../helpers/rsscan'

const MB = 1024 * 1024
const none = { folders: [], whole: true }
const open = (tree: TestDir, id = 's'): ScanView => new ScanView(id, buildScan({ tree }))
const names = (v: ScanView, min = MB, programs: { folders: string[]; whole: boolean } = none): string[] => Array.from(comparable(v, min, programs).nodes, (i) => nameOf(v.s, i)).sort()

describe('files that may have a double', () => {
  it('leaves out what goes with its owner, by the place and not by the ending', () => {
    const v = open({
      Windows: { 'a.iso': 5 * MB },
      'Program Files': { X: { 'b.dat': 5 * MB } },
      Gry: { Gra: { 'poziom.pak': 5 * MB } },
      '$Recycle.Bin': { 'c.zip': 5 * MB },
      Users: { Test: { AppData: { Local: { 'd.bin': 5 * MB } }, Projekt: { '.git': {}, 'film.mp4': 5 * MB }, Downloads: { 'setup.exe': 5 * MB, 'styl.css': 5 * MB }, Maszyna: { 'dysk.vhdx': 5 * MB } } }
    })
    expect(names(v)).toEqual(['poziom.pak', 'setup.exe', 'styl.css'])
    expect(names(v, MB, { folders: ['C:\\Gry\\Gra'], whole: true })).toEqual(['setup.exe', 'styl.css'])
  })

  it('leaves out what is only in the cloud, further names of a file, encrypted ones and small ones', () => {
    const f = (flags = 0) => ({ alloc: 2 * MB, size: 2 * MB, flags })
    const v = open({ a: { zwykly: f(), chmura: { ...f(F.RECALL), alloc: 0 }, szyfr: f(F.ENCRYPTED), systemowy: f(F.SYSTEM), maly: 1000, 'nazwa 1': { ...f(), link: 'x' }, 'nazwa 2': { ...f(), link: 'x' } } })
    expect(names(v)).toEqual(['nazwa 1', 'zwykly'])
  })

  it('what is already in the quarantine is not a double any more', () => {
    const v = open({ a: { x: 2 * MB, y: 2 * MB } })
    v.setBin([{ path: 'C:\\a\\x', movedAt: Date.now() * 2, gone: false }])
    expect(names(v)).toEqual(['y'])
  })

  it('the same after the next scan, when it lies in the folder of the quarantine; the bin is said with it and not with programs', () => {
    const film = 5 * MB
    const v = open({
      '$RegulatedSpace.Quarantine': { '{1}': { item: film, 'meta.json': 4096 }, '{2}': { item: { 'setup.iso': film, steamapps: { 'gra.pak': film }, 'dysk.vhdx': film } } },
      '$Recycle.Bin': { 'S-1': { 'stary.zip': film } },
      Users: { Test: { Videos: { 'film.mp4': film, 'drugi.mp4': film } } }
    })
    expect(names(v)).toEqual(['drugi.mp4', 'film.mp4'])
    expect(comparable(v, MB, none).left).toEqual({ away: 6, owned: 0, cloud: 0, small: 0 })
    v.setBin([
      { path: 'C:\\Users\\Test\\Videos\\drugi.mp4', movedAt: Date.now() * 2, gone: false },
      { path: 'C:\\$Recycle.Bin', movedAt: Date.now() * 2, gone: true }
    ])
    // Moved after this scan: in the quarantine as well. Removed for good: nowhere, so nothing is said about it.
    expect(names(v)).toEqual(['film.mp4'])
    expect(comparable(v, MB, none).left.away).toBe(6)
  })

  it('what waits in the quarantine of a share deeper on the disk is no copy that stays', () => {
    const v = open({ kopia: { 'a.mkv': 5 * MB }, Wspolny: { '$RegulatedSpace.Quarantine.siec': { '{1}': { item: 5 * MB, 'meta.json': 1000 } } } })
    expect(names(v)).toEqual(['a.mkv'])
    expect(comparable(v, 1, none).left.away).toBe(2)
  })

  it('counts lengths over all disks together', () => {
    const a = open({ a: { x: 2 * MB, y: 3 * MB } })
    const b = open({ b: { z: 2 * MB, w: 4 * MB } }, 't')
    const [one, two] = sameLength([comparable(a, MB, none), comparable(b, MB, none)])
    expect(one!.map((i) => nameOf(a.s, i))).toEqual(['x'])
    expect(two!.map((i) => nameOf(b.s, i))).toEqual(['z'])
  })

  it('leaves out what lies in a folder of a cloud drive, parts of programs, and says how many of each', () => {
    const v = new ScanView('s', buildScan({ tree: { OneDrive: { Praca: { 'zdjecie.jpg': 2 * MB } }, Narzedzia: { 'Qt6Core.dll': 2 * MB }, 'zdjecie.jpg': 2 * MB, 'maly.txt': 5000, Windows: { 'a.iso': 2 * MB } }, dirFlags: { OneDrive: F.CLOUD } }))
    const found = comparable(v, MB, none)
    expect(Array.from(found.nodes, (i) => v.row(i).path)).toEqual(['C:\\zdjecie.jpg'])
    expect(found.left).toEqual({ away: 0, owned: 2, cloud: 1, small: 1 })
  })

  it('leaves out the copy of a move that has no name of its own yet: it may be the only one left', () => {
    const film = 5 * MB
    const copy = '~RegulatedSpace 0123456789abcdef0123456789abcdef.tmp'
    const c = open({ Filmy: { 'film.mkv': film } })
    const d = open({ Archiwum: { [copy]: { Seriale: { 'film.mkv': film } }, 'film.mkv': film }, [copy.toUpperCase()]: film, '~RegulatedSpace notatki.tmp': film }, 'd')
    expect(names(d)).toEqual(['film.mkv', '~RegulatedSpace notatki.tmp'])
    expect(comparable(d, MB, none).left.owned).toBe(2)
    const [, there] = sameLength([comparable(c, MB, none), comparable(d, MB, none)])
    expect(candidates(d, there!).map((x) => x.row.path).sort()).toEqual(['C:\\Archiwum\\film.mkv', 'C:\\~RegulatedSpace notatki.tmp'])
  })

  it('names files that only the user may choose: documents, pictures and what lies with a program without an installer', () => {
    const v = open({ Gra: { 'gra.exe': 9 * MB, 'silnik.dll': MB, dane: { 'poziom.pak': 5 * MB } }, Album: { 'a.jpg': 5 * MB }, Teczka: { 'umowa.pdf': 3 * MB }, Filmy: { 'film.mp4': 5 * MB } })
    const nodes = Array.from(comparable(v, MB, none).nodes)
    expect(Object.fromEntries(candidates(v, nodes).map((c) => [c.row.name, c.byHand]))).toEqual({ 'gra.exe': 'obok-programu', 'poziom.pak': 'obok-programu', 'a.jpg': 'wlasne', 'umowa.pdf': 'wlasne', 'film.mp4': null })
  })

  it('a program or a library in a folder of the profile that begins with a dot belongs to the program that keeps it there, an installer in the downloads does not', () => {
    const exe = 40 * MB
    const two = { '0.4.1': { server: { 'serwer.exe': exe, 'parser.node': exe, '_ssl.PYD': exe }, 'opis.json': 9 * MB }, '0.4.2': { server: { 'serwer.exe': exe } } }
    const v = open({
      Users: { Test: { '.edytor': { rozszerzenia: two }, '.narzedzie.exe': exe, scoop: { apps: { narzedzie: { '1.0': { 'piaty.exe': exe } } } }, 'scoop kopie': { 'szosty.exe': exe }, Downloads: { 'instalator.exe': exe, 'parser.node': exe, '.ukryty': { 'drugi.exe': exe } } } },
      '.poza profilem': { 'trzeci.exe': exe },
      Kopia: { Users: { Test: { '.edytor': { 'czwarty.exe': exe } } } }
    })
    const found = candidates(v, Array.from(comparable(v, MB, none).nodes)).map((c) => [c.row.path, c.byHand])
    expect(Object.fromEntries(found)).toEqual({
      'C:\\Users\\Test\\.edytor\\rozszerzenia\\0.4.1\\server\\serwer.exe': 'obok-programu',
      'C:\\Users\\Test\\.edytor\\rozszerzenia\\0.4.2\\server\\serwer.exe': 'obok-programu',
      'C:\\Users\\Test\\scoop\\apps\\narzedzie\\1.0\\piaty.exe': 'obok-programu',
      'C:\\Users\\Test\\scoop kopie\\szosty.exe': null,
      // Libraries under other names.
      'C:\\Users\\Test\\.edytor\\rozszerzenia\\0.4.1\\server\\parser.node': 'obok-programu',
      'C:\\Users\\Test\\.edytor\\rozszerzenia\\0.4.1\\server\\_ssl.PYD': 'obok-programu',
      'C:\\Users\\Test\\Downloads\\parser.node': null,
      'C:\\Users\\Test\\.edytor\\rozszerzenia\\0.4.1\\opis.json': null,
      'C:\\Users\\Test\\.narzedzie.exe': null,
      'C:\\Users\\Test\\Downloads\\instalator.exe': null,
      'C:\\Users\\Test\\Downloads\\.ukryty\\drugi.exe': null,
      'C:\\.poza profilem\\trzeci.exe': null,
      'C:\\Kopia\\Users\\Test\\.edytor\\czwarty.exe': null
    })
  })
})
