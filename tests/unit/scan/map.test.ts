import { describe, expect, it } from 'vitest'
import { squarify } from '../../../src/scan/map'
import { largestOf } from '../../../src/scan/top'
import { ScanView } from '../../../src/scan/view'
import { buildScan } from '../../helpers/rsscan'

const area = (r: { w: number; h: number }): number => r.w * r.h
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

describe('squarify', () => {
  it.each([
    [[6, 6, 4, 3, 2, 2, 1], 600, 400],
    [[1], 10, 500],
    [[1000, 1, 1, 1], 300, 300],
    [Array.from({ length: 80 }, (_, i) => 1000 / (i + 1)), 1280, 640]
  ])('fills the rectangle, in proportion and without overlaps', (values, w, h) => {
    const rects = squarify(values, { x: 5, y: 7, w, h })
    const total = values.reduce((a, b) => a + b, 0)
    rects.forEach((r, i) => {
      expect(area(r)).toBeCloseTo((values[i]! / total) * w * h, 3)
      expect(r.x).toBeGreaterThanOrEqual(5 - 1e-6)
      expect(r.y).toBeGreaterThanOrEqual(7 - 1e-6)
      expect(r.x + r.w).toBeLessThanOrEqual(5 + w + 1e-6)
      expect(r.y + r.h).toBeLessThanOrEqual(7 + h + 1e-6)
      for (let k = 0; k < i; k++) expect(overlap(r, rects[k]!)).toBeLessThan(1e-3)
    })
  })
  it('gives nothing a place when there is nothing', () => expect(squarify([0, 0], { x: 0, y: 0, w: 10, h: 10 }).every((r) => area(r) === 0)).toBe(true))
})

describe('map of a scan', () => {
  it('puts what is too small together, so that no byte is missing', () => {
    const small = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`m${i}`, 4096]))
    const v = new ScanView('t', buildScan({ tree: { 'duży.bin': 1024 ** 3, drobne: small } }))
    const tiles = v.map(0, 800, 500)
    const dir = tiles.find((r) => r.name === 'drobne')!
    expect(tiles.filter((r) => r.depth === 0).reduce((s, r) => s + r.alloc, 0)).toBe(v.row(0).alloc)
    expect(dir.alloc).toBe(5000 * 4096)
    const inside = v.map(v.children(0, { sort: 'name', desc: false, offset: 0, limit: 9 }).rows[0]!.id, 300, 200)
    expect(inside).toHaveLength(1)
    expect(inside[0]).toMatchObject({ id: -1, alloc: 5000 * 4096 })
  })
})

describe('largestOf', () => {
  it('agrees with a full sort', () => {
    const values = Float64Array.from({ length: 3000 }, (_, i) => (i * 7919) % 1013)
    const want = [...values.keys()].filter((i) => i % 3 !== 0).sort((a, b) => values[b]! - values[a]! || a - b)
    expect(largestOf(values, (i) => i % 3 !== 0, 200)).toEqual(want.slice(0, 200))
    expect(largestOf(values, () => true, 0)).toEqual([])
    expect(largestOf(new Float64Array(0), () => true, 5)).toEqual([])
  })
})
