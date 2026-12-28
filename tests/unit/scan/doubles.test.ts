import { describe, expect, it } from 'vitest'
import { F } from '@shared/scanFormat'
import { candidate, comparable, sameLength } from '@scan/doubles'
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

  it('counts lengths over all disks together', () => {
    const a = open({ a: { x: 2 * MB, y: 3 * MB } })
    const b = open({ b: { z: 2 * MB, w: 4 * MB } }, 't')
    const [one, two] = sameLength([comparable(a, MB, none), comparable(b, MB, none)])
    expect(one!.map((i) => nameOf(a.s, i))).toEqual(['x'])
    expect(two!.map((i) => nameOf(b.s, i))).toEqual(['z'])
  })

  it('says that a file lies in the cloud folder', () => {
    const v = new ScanView('s', buildScan({ tree: { OneDrive: { 'zdjecie.jpg': 2 * MB }, 'zdjecie.jpg': 2 * MB }, dirFlags: { OneDrive: F.CLOUD } }))
    const found = Array.from(comparable(v, MB, none).nodes, (i) => candidate(v, i))
    expect(found.map((c) => [c.row.path, c.cloud]).sort()).toEqual([
      ['C:\\OneDrive\\zdjecie.jpg', true],
      ['C:\\zdjecie.jpg', false]
    ])
  })
})
