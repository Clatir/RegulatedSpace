import { describe, expect, it } from 'vitest'
import { F } from '@shared/scanFormat'
import { oldFiles } from '../../../src/scan/old'
import { ScanView } from '../../../src/scan/view'
import { buildScan, type TestScan } from '../../helpers/rsscan'

const MB = 1024 * 1024
const DAY = 24 * 60 * 60
const NOW = 1000 * DAY
const ask = (v: ScanView, o: Partial<Parameters<typeof oldFiles>[1]> = {}) => oldFiles(v, { minBytes: 100 * MB, days: 180, offset: 0, limit: 100, now: NOW * 1000, programs: { folders: [], whole: true }, ...o })
const open = (tree: TestScan['tree'], lastAccessOn: boolean | null = null): ScanView => new ScanView('t', buildScan({ tree, header: { lastAccessOn } }))
const home = (tree: TestScan['tree']): TestScan['tree'] => ({ Users: { Test: { Videos: tree } } })
const names = (r: { rows: { name: string }[] }): string[] => r.rows.map((x) => x.name)
const old = 10 * DAY

describe('large files not opened for long', () => {
  it('takes large and old ones, the largest first, with their sum', () => {
    const v = open(home({ 'a.mkv': { alloc: 200 * MB, mtime: old }, 'b.mkv': { alloc: 900 * MB, mtime: old }, 'mały.mkv': { alloc: 5 * MB, mtime: old }, 'nowy.mkv': { alloc: 700 * MB, mtime: NOW - DAY } }))
    const r = ask(v)
    expect(names(r)).toEqual(['b.mkv', 'a.mkv'])
    expect(r).toMatchObject({ total: 2, alloc: 1100 * MB })
    expect(ask(v, { offset: 1, limit: 1 })).toMatchObject({ total: 2, alloc: 1100 * MB, rows: [{ name: 'a.mkv' }] })
  })

  it('uses the date of opening only when Windows writes it down', () => {
    const tree = home({ 'film.mkv': { alloc: 200 * MB, mtime: old, atime: NOW - DAY } })
    expect(ask(open(tree, true))).toMatchObject({ date: 'otwarcie', total: 0 })
    expect(ask(open(tree, false))).toMatchObject({ date: 'zmiana', total: 1 })
    expect(ask(open(tree, null))).toMatchObject({ date: 'zmiana', total: 1 })
  })

  it('does not call a file old that came to this disk lately, or one without any date', () => {
    const v = open(home({ 'skopiowany.mkv': { alloc: 200 * MB, mtime: old, ctime: NOW - DAY }, 'bez daty.mkv': { alloc: 200 * MB } }))
    expect(ask(v).total).toBe(0)
  })

  it('leaves out what belongs to Windows, a program or a game, further names of a file, the cloud and „nie ruszać”', () => {
    const f = { alloc: 500 * MB, mtime: old }
    const v = open({
      Windows: { 'duzy.bin': f },
      'Program Files': { Edytor: { 'dane.bin': f } },
      SteamLibrary: { steamapps: { common: { Gra: { 'swiat.pak': f } } } },
      'hiberfil.sys': { ...f, flags: F.SYSTEM },
      Users: { Test: { Videos: { 'raz.mkv': { ...f, link: 'x' }, 'dwa.mkv': { ...f, link: 'x' }, 'w chmurze.mkv': { alloc: 0, size: 500 * MB, mtime: old, flags: F.CLOUD | F.RECALL }, Zostaw: { 'c.mkv': f } } } }
    })
    v.setKeep(['C:\\Users\\Test\\Videos\\Zostaw'])
    expect(names(ask(v))).toEqual(['raz.mkv'])
  })

  it('knows a file of a program by its place, not by its extension', () => {
    const f = { alloc: 500 * MB, mtime: old }
    const v = open({ Users: { Test: { Downloads: { 'sterownik.exe': f, 'eksport.json': f, projekt: { '.git': {}, 'dane.json': f } } } } })
    expect(names(ask(v)).sort()).toEqual(['eksport.json', 'sterownik.exe'])
  })

  it('shows a virtual machine wherever its program keeps it', () => {
    const v = open({ Users: { Test: { AppData: { Local: { Docker: { 'ext4.vhdx': { alloc: 500 * MB, mtime: old }, 'dane.bin': { alloc: 500 * MB, mtime: old } } } } } } })
    expect(names(ask(v))).toEqual(['ext4.vhdx'])
  })

  it('leaves out the folders of installed programs and games wherever they are, and says when it does not know them all', () => {
    const f = { alloc: 500 * MB, mtime: old }
    const v = open({ Gry: { Kosmos: { 'swiat.pak': f }, 'Kosmos – nagrania': { 'film.mkv': f } } })
    expect(ask(v)).toMatchObject({ total: 2, programsKnown: true })
    const r = ask(v, { programs: { folders: ['c:\\gry\\kosmos', 'D:\\Nie ma'], whole: false } })
    expect(names(r)).toEqual(['film.mkv'])
    expect(r).toMatchObject({ total: 1, alloc: 500 * MB, programsKnown: false })
  })

  it('counts all of them, however many there are', () => {
    const tree: TestScan['tree'] = {}
    for (let i = 0; i < 6000; i++) tree[`${i}.mkv`] = { alloc: (1 + (i % 3)) * MB, mtime: old }
    const r = ask(open(home(tree)), { minBytes: MB, offset: 5999, limit: 10 })
    expect(r).toMatchObject({ total: 6000, alloc: 12_000 * MB })
    expect(names(r)).toHaveLength(1)
  })

  it('leaves out what already lies in the quarantine: it waits there for its own answer', () => {
    const v = open({ '$RegulatedSpace.Quarantine': { '{1}': { item: { alloc: 5000 * MB, mtime: old } } }, ...home({ 'a.mkv': { alloc: 1000 * MB, mtime: old } }) })
    expect(ask(v)).toMatchObject({ total: 1, alloc: 1000 * MB })
    const share = open(home({ '$RegulatedSpace.Quarantine.siec': { '{1}': { item: { alloc: 5000 * MB, mtime: old } } }, 'a.mkv': { alloc: 1000 * MB, mtime: old } }))
    expect(ask(share)).toMatchObject({ total: 1, alloc: 1000 * MB })
  })

  it('leaves out the copy of a move that has no name of its own yet, whatever is in it', () => {
    const f = { alloc: 500 * MB, mtime: old }
    const copy = '~RegulatedSpace 0123456789abcdef0123456789abcdef.tmp'
    const v = open({ Archiwum: { [copy]: { 'film.mkv': f, Maszyna: { 'dysk.vhdx': f } }, 'inny.mkv': f }, Drugi: { [copy]: f } })
    expect(ask(v)).toMatchObject({ total: 1, alloc: 500 * MB, rows: [{ name: 'inny.mkv' }] })
  })
})
