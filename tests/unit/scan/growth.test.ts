import { describe, expect, it } from 'vitest'
import type { GrowthRow } from '@shared/api'
import { F } from '@shared/scanFormat'
import { compareScans } from '../../../src/scan/growth'
import { openScan } from '../../../src/scan/scan'
import { buildTree } from '../../../src/scan/tree'
import { buildScan, type TestDir } from '../../helpers/rsscan'

const MB = 1024 * 1024
const side = (tree: TestDir, dirFlags?: Record<string, number>) => {
  const s = openScan(buildScan({ tree, ...(dirFlags && { dirFlags }) }))
  return { s, t: buildTree(s) }
}
const compare = (older: TestDir, newer: TestDir) => {
  const r = compareScans(side(older), side(newer))
  expect(r.rows.reduce((sum, x) => sum + x.change, 0)).toBe(r.files)
  return r
}
const short = (r: GrowthRow) => [r.path, r.state, r.change / MB]

describe('compareScans', () => {
  it('names what is new, larger, smaller and gone', () => {
    const r = compare(
      { a: { 'x.bin': 10 * MB, 'y.bin': 50 * MB, stare: { z: 7 * MB } }, bez: MB },
      { a: { 'x.bin': 30 * MB, 'y.bin': 20 * MB, nowe: { w: 90 * MB, v: 5 * MB } }, bez: MB }
    )
    expect(r.rows.map(short)).toEqual([
      ['C:\\a\\nowe', 'nowe', 95],
      ['C:\\a\\y.bin', 'mniejsze', -30],
      ['C:\\a\\x.bin', 'większe', 20],
      ['C:\\a\\stare', 'usunięte', -7]
    ])
    expect(r.rows.find((x) => x.state === 'usunięte')!.id).toBeNull()
  })

  it('shows a change that a sum would hide', () => {
    const r = compare({ d: { a: 500 * MB } }, { d: { b: 500 * MB } })
    expect(r.files).toBe(0)
    expect(r.rows.map(short)).toEqual([
      ['C:\\d\\a', 'usunięte', -500],
      ['C:\\d\\b', 'nowe', 500]
    ])
  })

  it('puts many small changes on their folder', () => {
    const many = (n: number, bytes: number): TestDir => Object.fromEntries(Array.from({ length: n }, (_, i) => [`log ${i}`, bytes]))
    const r = compare({ logi: many(100, 0), film: 5 * MB }, { logi: many(100, 0.5 * MB), film: 5 * MB })
    expect(r.rows.map(short)).toEqual([['C:\\logi', 'większe', 50]])
    expect(r.rows[0]).toMatchObject({ rest: false, before: 0, after: 50 * MB })
  })

  it('keeps the small changes beside a large one in a row of their own', () => {
    const r = compare({ d: { duzy: 0, a: 0, b: 0, c: 0 } }, { d: { duzy: 100 * MB, a: 0.5 * MB, b: 0.5 * MB, c: 0.5 * MB } })
    expect(r.rows.map((x) => [x.path, x.change / MB, x.rest])).toEqual([
      ['C:\\d\\duzy', 100, false],
      ['C:\\d', 1.5, true]
    ])
  })

  it('knows a name whose letter case changed, and a folder that became a file', () => {
    expect(compare({ Film: 9 * MB }, { film: 9 * MB }).rows).toEqual([])
    expect(compare({ x: { a: 9 * MB } }, { x: 9 * MB }).rows.map(short)).toEqual([
      ['C:\\x', 'nowe', 9],
      ['C:\\x', 'usunięte', -9]
    ])
  })

  it('loses nothing on random trees, with a row limit too', () => {
    let seed = 7
    const rnd = (n: number): number => (seed = (seed * 48271) % 2147483647) % n
    const tree = (depth: number): TestDir => {
      const out: TestDir = {}
      for (let i = 0; i < 12; i++) {
        const name = `n${rnd(16)}`
        out[name] = depth > 0 && rnd(3) === 0 ? tree(depth - 1) : rnd(40) * 300_000
      }
      return out
    }
    for (let i = 0; i < 20; i++) compare(tree(4), tree(4))
    const wide = (k: number): TestDir => Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`p${i}`, ((i * k) % 97) * MB]))
    const r = compare(wide(3), wide(5))
    expect(r.rows.length).toBeLessThanOrEqual(1000)
  })

  it('says „nie wiadomo” about a folder one of the scans could not read, instead of naming its files gone', () => {
    const seen = side({ archiwum: { a: 500 * MB, b: { c: 300 * MB } }, x: 5 * MB })
    const not = side({ archiwum: {}, x: 9 * MB }, { archiwum: F.DENIED })
    const gone = compareScans(seen, not)
    expect(gone.rows.map((r) => [r.path, r.state, r.before, r.after])).toEqual([
      ['C:\\archiwum', 'nie wiadomo', 800 * MB, null],
      ['C:\\x', 'większe', 5 * MB, 9 * MB]
    ])
    expect(gone.rows.reduce((sum, r) => sum + r.change, 0)).toBe(gone.files)
    expect(compareScans(not, seen).rows.map((r) => [r.path, r.state, r.before, r.after])).toEqual([
      ['C:\\archiwum', 'nie wiadomo', null, 800 * MB],
      ['C:\\x', 'mniejsze', 9 * MB, 5 * MB]
    ])
  })

  it('pairs a name seen twice only once', () => {
    const older = side({ d: { 'dane.db': 2000 * MB, 'dane.dx': 1980 * MB, x: 10 * MB } })
    // Both names have one length, so only the text changes.
    for (let i = 0; i < older.s.n; i++) if (older.s.nameLen[i] === 7) older.s.names[older.s.nameAt[i]! + 6] = 'b'.charCodeAt(0)
    const newer = side({ d: { 'dane.db': 2000 * MB, x: 30 * MB } })
    const r = compareScans(older, newer)
    expect(r.files).toBe(-1960 * MB)
    expect(r.rows.reduce((sum, x) => sum + x.change, 0)).toBe(r.files)
    expect(r.rows.map((x) => x.state)).toContain('usunięte')
  })

  describe('a file with a further name', () => {
    const game = { alloc: 4000 * MB, record: 77 }
    const said = (older: TestDir, newer: TestDir) => compare(older, newer).rows.map((r) => [...short(r), r.counted])
    const linked = { ...game, link: 'g' }

    it('added at a shorter path is no move of 4 GB', () => {
      expect(said({ Gry: { 'dane.pak': game } }, { 'd.pak': linked, Gry: { 'dane.pak': linked } })).toEqual([
        ['C:\\Gry\\dane.pak', 'mniejsze', -4000, 'gdzie indziej'],
        ['C:\\d.pak', 'nowe', 4000, 'tutaj']
      ])
    })
    it('left alone after its shorter name went', () => {
      expect(said({ 'd.pak': linked, Gry: { 'dane.pak': linked } }, { Gry: { 'dane.pak': game } })).toEqual([
        ['C:\\Gry\\dane.pak', 'większe', 4000, 'tutaj'],
        ['C:\\d.pak', 'usunięte', -4000, 'gdzie indziej']
      ])
    })
    it('is not taken for a file that only came, went or was put in place of another', () => {
      expect(said({ x: MB }, { x: MB, 'd.pak': linked, Gry: { 'dane.pak': linked } }).map((r) => r[3])).toEqual([undefined])
      expect(said({ stary: { 'a.pak': 9 * MB } }, { stary: { 'a.pak': { ...linked, alloc: 4000 * MB } }, 'd.pak': 5 * MB }).map((r) => r[3])).toEqual([undefined, undefined])
      // The name that stayed holds another file now: the new one did not lie here before.
      expect(said({ Gry: { 'dane.pak': 100 * MB } }, { 'd.pak': linked, Gry: { 'dane.pak': linked } })).toEqual([
        ['C:\\d.pak', 'nowe', 4000, undefined],
        ['C:\\Gry\\dane.pak', 'mniejsze', -100, 'gdzie indziej']
      ])
    })
  })
})
