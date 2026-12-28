import { describe, expect, it } from 'vitest'
import type { CleanCategory, Places } from '@shared/catalog/types'
import { F } from '@shared/scanFormat'
import { findCategory, segmentsOf } from '../../../src/scan/catalog'
import { ScanView } from '../../../src/scan/view'
import { buildScan, type TestScan } from '../../helpers/rsscan'

const MB = 1024 * 1024
const DAY = 24 * 60 * 60
const NOW = 1000 * DAY
const places: Places = { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local', APPDATA: 'C:\\Users\\Test\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\Test', PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows' }
const category = (o: Partial<CleanCategory>): CleanCategory => ({ id: 'x', name: '', group: 'do-przejrzenia', family: '', places: ['%LOCALAPPDATA%\\Temp\\*'], owner: [], minAgeDays: 0, effect: '', back: '', source: null, how: 'kwarantanna', undo: true, sensitive: false, ...o })
const open = (o: TestScan): ScanView => new ScanView('t', buildScan(o))
const local = (tree: TestScan['tree']): TestScan['tree'] => ({ Users: { Test: { AppData: { Local: tree } } } })
const find = (v: ScanView, c: CleanCategory) => {
  const r = findCategory(v, c, places, NOW * 1000)
  expect(r.alloc).toBe(r.items.reduce((s, i) => s + i.alloc, 0))
  return r
}
const paths = (r: { items: { path: string }[] }): string[] => r.items.map((i) => i.path.replace(`${places.LOCALAPPDATA}\\`, ''))

describe('findCategory', () => {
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

  it('code thrown into the bin does not hide the rest of it, and code in Windows.old holds it whole with the reason', () => {
    const inside = { stary: { '.git': { HEAD: MB }, x: MB }, film: 3000 * MB }
    const v = open({ tree: { '$Recycle.Bin': { 'S-1-5-21': inside }, 'Windows.old': { Users: inside } } })
    const bin = find(v, category({ places: ['%DRIVE%\\$Recycle.Bin'], how: 'recycle-bin', minAgeDays: 0 }))
    expect([bin.alloc, bin.leftCount]).toEqual([3002 * MB, 0])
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
