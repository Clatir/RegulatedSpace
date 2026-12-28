/** What must hold for every disk, not only for the ones thought of: made-up trees against a sum counted the plain way. */
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareScans } from '@scan/growth'
import { largestOf } from '@scan/top'
import { ScanView } from '@scan/view'
import { formatExactBytes, formatSize } from '@shared/format'
import { F } from '@shared/scanFormat'
import { buildScan, type TestDir } from '../../helpers/rsscan'
import { KEEP_NEWEST, KEEP_SCANS, toRemove } from '../../../src/main/scan/history'

const MB = 1024 * 1024
const NAMES = ['a', 'b', 'c', 'D', 'd', 'gra.pak', 'film.mp4', 'Users', 'node_modules', 'Windows']
/** Also below what gets a row of its own in a comparison. */
const size = fc.oneof(
  fc.integer({ min: 0, max: 50 }).map((x) => x * MB),
  fc.integer({ min: 0, max: 400 }).map((x) => x * 4096)
)
const file = fc.record({ alloc: size, link: fc.option(fc.constantFrom('l1', 'l2', 'l3'), { nil: undefined }) })
const { tree } = fc.letrec<{ tree: TestDir }>((tie) => ({
  tree: fc.dictionary(fc.constantFrom(...NAMES), fc.oneof({ depthSize: 'small', maxDepth: 5 }, file, tie('tree')), { maxKeys: 6 }) as fc.Arbitrary<TestDir>
}))

describe('every disk', () => {
  it('a folder is the sum of what lies in it, and the kinds are the sum of the disk', async () => {
    await fc.assert(
      fc.property(tree, (made) => {
        const v = new ScanView('x', buildScan({ tree: made }))
        const plain = new Float64Array(v.s.n)
        // A file is counted at its main name and in every folder above it, each time by climbing.
        for (let i = 0; i < v.s.n; i++) for (let k = i; k >= 0; k = v.s.parent[k]!) plain[k]! += v.s.alloc[i]!
        expect([...v.t.alloc]).toEqual([...plain])
        expect(v.kindRows().reduce((sum, r) => sum + r.alloc, 0)).toBe(plain[0])
        const largest = v.largest({ offset: 0, limit: 500 }).rows
        expect(largest.map((r) => r.alloc)).toEqual([...largest.map((r) => r.alloc)].sort((a, b) => b - a))
        expect(new Set(largest.map((r) => r.id)).size).toBe(largest.length)
      }),
      { numRuns: 300 }
    )
  })

  it('the rows of a comparison add up to the difference of the files', async () => {
    await fc.assert(
      fc.property(tree, tree, (before, after) => {
        const [a, b] = [before, after].map((t) => new ScanView('x', buildScan({ tree: t }))) as [ScanView, ScanView]
        const { files, rows } = compareScans(a, b)
        expect(files).toBe(b.t.alloc[0]! - a.t.alloc[0]!)
        expect(rows.reduce((sum, r) => sum + r.change, 0)).toBe(files)
      }),
      { numRuns: 300 }
    )
  })

  it('the largest are the first of a full sort', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 20 }), { maxLength: 80 }), fc.integer({ min: 0, max: 100 }), (values, limit) => {
        const want = values.map((v, i) => ({ v, i })).filter((x) => x.i % 3 !== 0).sort((a, b) => b.v - a.v || a.i - b.i)
        expect(largestOf(Float64Array.from(values), (i) => i % 3 !== 0, limit)).toEqual(want.slice(0, limit).map((x) => x.i))
      })
    )
  })
})

describe('every history and every number', () => {
  it('thinning keeps the newest four, leaves at most eight and never takes one twice', async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 2 ** 40 }), { maxLength: 40 }), (times) => {
        const sorted = times.sort((a, b) => b - a)
        const gone = toRemove(sorted)
        expect(new Set(gone).size).toBe(gone.length)
        expect(gone.every((i) => i >= KEEP_NEWEST && i < sorted.length)).toBe(true)
        expect(sorted.length - gone.length).toBe(Math.min(sorted.length, KEEP_SCANS))
      })
    )
  })

  it('a written size is within half of its last digit, and the exact one is exact', async () => {
    const UNIT = ['B', 'KB', 'MB', 'GB', 'TB']
    await fc.assert(
      fc.property(fc.maxSafeNat(), (bytes) => {
        const [number, unit] = formatSize(bytes).split(/\u00a0(?=[KMGT]?B$)/) as [string, string]
        const scale = 1024 ** UNIT.indexOf(unit)
        const step = number.includes(',') ? 0.1 : 1
        const value = Number(number.replace(/\u00a0/g, '').replace(',', '.'))
        expect(Math.abs(value - bytes / scale)).toBeLessThanOrEqual(step / 2 + 1e-9)
        expect(Number(formatExactBytes(bytes).replace(/\D/g, ''))).toBe(bytes)
      })
    )
  })
})

it('a further name of a file takes no place of its own', async () => {
  await fc.assert(
    fc.property(tree, (made) => {
      const { s } = new ScanView('x', buildScan({ tree: made }))
      for (let i = 0; i < s.n; i++) if (s.flags[i]! & F.LINK) expect(s.alloc[i]).toBe(0)
    })
  )
})
