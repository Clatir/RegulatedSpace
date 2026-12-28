import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ScanEngine } from '../../../src/main/scan/engine'
import { KEEP_NEWEST, KEEP_SCANS, ScanHistory, toRemove, WEEK_MS } from '../../../src/main/scan/history'
import { buildScan, type TestScan } from '../../helpers/rsscan'

const MB = 1024 * 1024
const DAY = 24 * 60 * 60_000
let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-historia-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const put = (engine: ScanEngine, n: number, o: TestScan): void => {
  const file = join(dir, 'z pomocnika.bin')
  writeFileSync(file, buildScan(o))
  engine.take(id(n), file)
}

describe('toRemove', () => {
  it('keeps the newest four and one from about a week ago, however often the user scans', () => {
    for (const perDay of [0.3, 1, 3, 24]) {
      let times: number[] = []
      let worst = 0
      for (let k = 0; k < 120 * perDay; k++) {
        const now = (k * DAY) / perDay
        times = [now, ...times]
        const gone = new Set(toRemove(times))
        const left = times.filter((_, i) => !gone.has(i))
        expect(left.slice(0, KEEP_NEWEST)).toEqual(times.slice(0, KEEP_NEWEST))
        expect(left.length).toBeLessThanOrEqual(KEEP_SCANS)
        times = left
        const old = times.find((t) => now - t >= WEEK_MS)
        if (now >= WEEK_MS) {
          expect(old).toBeDefined()
          worst = Math.max(worst, now - old!)
        }
      }
      expect(worst / DAY).toBeLessThan(perDay < 1 ? 14.5 : 15)
    }
  })
  it('touches nothing up to the limit', () => expect(toRemove([8, 7, 6, 5, 4, 3, 2, 1])).toEqual([]))
})

describe('history on the disk', () => {
  it('survives a restart and reads the same numbers', () => {
    put(new ScanEngine(dir), 1, { tree: { a: { b: 5 * MB } } })
    const again = new ScanEngine(dir)
    expect(again.list().map((s) => [s.id, s.balance.files])).toEqual([[id(1), 5 * MB]])
    expect(again.children(id(1), 0, { sort: 'alloc', desc: true, offset: 0, limit: 10 }).rows[0]).toMatchObject({ name: 'a', alloc: 5 * MB })
  })

  it('counts each disk on its own', () => {
    const e = new ScanEngine(dir)
    for (let i = 0; i < 10; i++) put(e, i, { tree: { a: MB }, header: { finishedAt: i * DAY } })
    put(e, 50, { tree: { a: MB }, header: { finishedAt: 1, volume: { letter: 'D', path: 'D:\\', serial: 'inny' } } })
    const list = e.list()
    expect(list.filter((s) => s.volume.serial === 'inny')).toHaveLength(1)
    expect(list).toHaveLength(KEEP_SCANS + 1)
    expect(list[0]!.id).toBe(id(9))
  })

  it('leaves out what is unreadable or half-written, and removes the leftovers of a write', () => {
    put(new ScanEngine(dir), 1, { tree: { a: MB } })
    writeFileSync(join(dir, `${id(2)}.json`), '{"id":')
    writeFileSync(join(dir, `${id(3)}.rss.gz.tmp`), 'x')
    writeFileSync(join(dir, `${id(4)}.rss`), 'x')
    const h = new ScanHistory(dir)
    expect(h.list().map((s) => s.id)).toEqual([id(1)])
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp') || f.endsWith('.rss'))).toEqual([])
  })

  it('takes only an id for an id', () => {
    const h = new ScanHistory(dir)
    for (const bad of ['..\\..\\x', '../x', '', 'x']) expect(() => h.remove(bad)).toThrow()
  })

  it('compares two scans; Windows’ change is the files and the accounts together', () => {
    const e = new ScanEngine(dir)
    put(e, 1, { tree: { a: 10 * MB }, header: { accounts: [{ id: 'mft', bytes: 5 * MB, count: 1 }], finishedAt: 1 } })
    put(e, 2, { tree: { a: 40 * MB }, header: { accounts: [{ id: 'mft', bytes: 7 * MB, count: 1 }], finishedAt: 2 } })
    const g = e.growth(id(2), id(1))
    expect(g).toMatchObject({ change: 32 * MB, files: 30 * MB, special: [{ id: 'mft', bytes: 2 * MB }] })
    expect(g.files + g.special.reduce((s, r) => s + r.bytes, 0)).toBe(g.change)
  })

  it('refuses a node that is not in the scan', () => {
    const e = new ScanEngine(dir)
    put(e, 1, { tree: { a: MB } })
    for (const bad of [-1, 99, 1.5, Number.NaN]) expect(() => e.trail(id(1), bad)).toThrow()
  })
})
