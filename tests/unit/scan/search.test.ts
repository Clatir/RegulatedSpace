import { describe, expect, it } from 'vitest'
import { ScanView } from '@scan/view'
import { buildScan, type TestDir } from '../../helpers/rsscan'
import type { SearchQuery } from '@shared/api'

const MB = 1024 * 1024
const DAY = 86_400
const NOW = 1_700_000_000
const f = (mb: number, days = 0, extra = {}) => ({ alloc: mb * MB, size: mb * MB, mtime: NOW - days * DAY, ...extra })
const tree: TestDir = {
  Users: {
    Test: {
      Pictures: { 'Zażółć gęślą.JPG': f(8, 900), 'żółw.png': f(3, 10), 'Łódź 2024': { 'lodz_01.jpg': f(5, 400), 'lodz_02.jpg': f(6, 401) } },
      Documents: { 'umowa 2024.pdf': f(1, 5), 'umowa.docx': f(2, 700), 'raport[1].txt': f(0.5, 1) }
    }
  },
  Gra: { 'dane.pak': f(4000, 30), 'dane2.pak': { ...f(4000, 30), link: 'a' } },
  Kopia: { 'inna nazwa.pak': { ...f(4000, 30), link: 'a' } }
}
const view = new ScanView('s', buildScan({ tree }))
const search = (text: string, o: Partial<SearchQuery> = {}) => view.search({ text, offset: 0, limit: 100, ...o })
const names = (text: string, o: Partial<SearchQuery> = {}): string[] => search(text, o).rows.map((r) => r.name)

describe('looking for things in a scan', () => {
  it('any letter case, with or without Polish letters, the largest first', () => {
    expect(names('ŻÓŁ')).toEqual(['Zażółć gęślą.JPG', 'żółw.png'])
    expect(names('zolw')).toEqual(['żółw.png'])
    expect(names('lodz')).toEqual(['Łódź 2024', 'lodz_02.jpg', 'lodz_01.jpg'])
  })

  it('every word has to be there; quotes keep a space', () => {
    expect(names('2024 umowa')).toEqual(['umowa 2024.pdf'])
    expect(names('"umowa 2024"')).toEqual(['umowa 2024.pdf'])
    expect(names('"2024 umowa"')).toEqual([])
  })

  it('* and ? stand for the whole name; other signs are only signs', () => {
    expect(names('*.jpg')).toEqual(['Zażółć gęślą.JPG', 'lodz_02.jpg', 'lodz_01.jpg'])
    expect(names('lodz_0?.jpg')).toEqual(['lodz_02.jpg', 'lodz_01.jpg'])
    expect(names('*.jp')).toEqual([])
    expect(names('raport[1]')).toEqual(['raport[1].txt'])
  })

  it('a word with „\\” is looked for in the whole path', () => {
    expect(names('documents\\umowa')).toEqual(['umowa.docx', 'umowa 2024.pdf'])
    expect(names('c:\\gra\\*.pak')).toEqual(['dane.pak', 'dane2.pak'])
  })

  it('kind, size and date narrow it down, also without a word', () => {
    expect(names('', { kind: 'zdjecia', what: 'files' })).toEqual(['Zażółć gęślą.JPG', 'lodz_02.jpg', 'lodz_01.jpg', 'żółw.png'])
    expect(names('', { minBytes: 6 * MB, what: 'files', kind: 'zdjecia' })).toEqual(['Zażółć gęślą.JPG', 'lodz_02.jpg'])
    expect(names('', { before: (NOW - 600 * DAY) * 1000, what: 'files' })).toEqual(['Zażółć gęślą.JPG', 'umowa.docx'])
    expect(names('', { after: (NOW - 6 * DAY) * 1000, what: 'files' })).toEqual(['umowa 2024.pdf', 'raport[1].txt'])
    expect(names('lodz', { what: 'folders' })).toEqual(['Łódź 2024'])
  })

  it('the sum counts each thing once: what lies in a found folder, and a file with two names', () => {
    expect(search('lodz')).toMatchObject({ found: 3, total: 3, bytes: 11 * MB })
    expect(search('*.pak')).toMatchObject({ found: 3, links: 1, bytes: 8000 * MB })
    expect(search('inna')).toMatchObject({ found: 1, bytes: 0 })
  })

  it('nothing asked is nothing found, and the disk itself is no result', () => {
    expect(search('')).toMatchObject({ found: 0, rows: [] })
    expect(search('   ')).toMatchObject({ found: 0 })
    expect(names('C:')).toEqual([])
  })

  it('pages do not overlap', () => {
    const all = names('', { what: 'files', minBytes: 1 })
    const paged = [0, 3, 6, 9].flatMap((offset) => view.search({ text: '', what: 'files', minBytes: 1, offset, limit: 3 }).rows.map((r) => r.name))
    expect(paged).toEqual(all)
  })

  it('a kind has the same sum here as in „Rodzaje”: a folder of many kinds does not bring what is not asked for', () => {
    const v = new ScanView('s', buildScan({
      tree: {
        'Program Files': { Edytor: { 'edytor.exe': f(3) }, Steam: { steamapps: { common: { Gra: { 'dane.pak': f(140) } } } } },
        Users: { Test: { AppData: { Local: { Docker: { 'dysk.vhdx': f(90) } } }, Rozne: { 'a.jpg': f(4), 'plik.xyz': f(1), 'Kopia nr 1. styczen': f(2) } } }
      }
    }))
    for (const r of v.kindRows()) {
      expect([r.kind, v.search({ text: '', kind: r.kind, offset: 0, limit: 9 }).bytes]).toEqual([r.kind, r.alloc])
      for (const e of r.exts) if (e.ext) expect([e.ext, v.search({ text: `"*.${e.ext}"`, kind: r.kind, what: 'files', offset: 0, limit: 9 }).found]).toEqual([e.ext, e.files])
    }
  })
})
