import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { diskKey } from '@shared/scanFormat'
import { buildScan, type TestScan } from '../../helpers/rsscan'

/** What the disk refuses in a test: every write of a new file, some renames, or the removal of files with this ending. */
const broken = vi.hoisted(() => ({ write: '', renames: 0, reads: 0, held: '' }))
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const no = (code: string): never => {
    throw Object.assign(new Error(`${code}: no`), { code })
  }
  return {
    ...fs,
    writeFileSync: (p: string, data: string) => (broken.write && p.endsWith('.tmp') ? no(broken.write) : fs.writeFileSync(p, data)),
    readFileSync: ((p: string, o: never) => (broken.reads-- > 0 ? no('EBUSY') : fs.readFileSync(p, o))) as typeof fs.readFileSync,
    renameSync: (a: string, b: string) => (broken.renames-- > 0 ? no('EPERM') : fs.renameSync(a, b)),
    rmSync: (p: string, o: object) => (broken.held && p.endsWith(broken.held) ? no('EBUSY') : fs.rmSync(p, o))
  }
})

const { ScanEngine } = await import('../../../src/main/scan/engine')
const { KEEP_NEWEST, KEEP_SCANS, ScanHistory, toRemove, WEEK_MS } = await import('../../../src/main/scan/history')

const MB = 1024 * 1024
const DAY = 24 * 60 * 60_000
let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-historia-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const put = (engine: InstanceType<typeof ScanEngine>, n: number, o: TestScan): void => {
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

describe('several disks at once', () => {
  it('each kind on each disk adds up to its files, and the largest files come from all of them', () => {
    const e = new ScanEngine(dir)
    const on = (letter: string) => ({ volume: { letter, path: `${letter}:\\`, serial: letter } })
    put(e, 1, { tree: { 'a.mp4': 5 * MB, 'b.zip': 2 * MB }, header: on('C') })
    put(e, 2, { tree: { 'c.mp4': 9 * MB }, header: on('D') })
    put(e, 3, { tree: { 'd.pdf': MB }, header: on('E') })
    const r = e.across([id(1), id(2), id(3)])
    expect(r.kinds.map((k) => [k.kind, k.alloc])).toEqual([
      ['filmy', [5 * MB, 9 * MB, 0]],
      ['archiwa', [2 * MB, 0, 0]],
      ['dokumenty', [0, 0, MB]]
    ])
    r.scans.forEach((s, k) => expect(r.kinds.reduce((sum, x) => sum + x.alloc[k]!, 0)).toBe(s.balance.files))
    expect(r.largest.map((x) => [x.scanId, x.row.path])).toEqual([
      [id(2), 'D:\\c.mp4'],
      [id(1), 'C:\\a.mp4'],
      [id(1), 'C:\\b.zip'],
      [id(3), 'E:\\d.pdf']
    ])
  })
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
    writeFileSync(join(dir, `${id(2)}.rss.gz`), 'dane')
    writeFileSync(join(dir, `${id(5)}.json`), '{}')
    writeFileSync(join(dir, `${id(3)}.rss.gz.tmp`), 'x')
    writeFileSync(join(dir, `${id(4)}.rss`), 'x')
    const h = new ScanHistory(dir)
    expect(h.list().map((s) => s.id)).toEqual([id(1)])
    // Not passed over in silence: it takes space and can be removed.
    expect(h.damaged()).toEqual([{ id: id(2), bytes: 4, held: false }])
    h.removeDamaged()
    expect(h.damaged()).toEqual([])
    expect(readdirSync(dir).filter((f) => f.startsWith('0')).sort()).toEqual([`${id(1)}.json`, `${id(1)}.rss.gz`])
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp') || f.endsWith('.rss'))).toEqual([])
  })

  it('waits for a summary another program holds for a moment', () => {
    put(new ScanEngine(dir), 1, { tree: { a: MB } })
    const h = new ScanHistory(dir)
    broken.reads = 2
    expect([h.list().length, h.damaged().length]).toEqual([1, 0])
    // Held for longer: not on the list, but nobody calls it damaged and nothing removes it.
    broken.reads = 8
    expect(h.list()).toEqual([])
    expect(h.damaged()).toMatchObject([{ id: id(1), held: true }])
    broken.reads = 0
    h.removeDamaged()
    expect(h.list()).toHaveLength(1)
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

  it('a disk copied onto a new one, with the same serial number, has its own history', () => {
    const e = new ScanEngine(dir)
    put(e, 1, { tree: { a: MB }, header: { finishedAt: 1 } })
    for (let i = 2; i < 14; i++) put(e, i, { tree: { b: MB }, header: { finishedAt: i * DAY, volume: { letter: 'D', path: 'D:\\' } } })
    expect(e.list().filter((s) => s.volume.path === 'C:\\')).toHaveLength(1)
  })

  it('a thread that starts again leaves the file a scan is being written to', () => {
    const out = join(dir, `${id(1)}.rss`)
    writeFileSync(out, buildScan({ tree: { a: MB } }))
    expect(new ScanEngine(dir, false).take(id(1), out).files).toBe(1)
    writeFileSync(out, 'x')
    writeFileSync(join(dir, `${id(7)}.rss.gz`), 'bez podsumowania')
    new ScanEngine(dir)
    expect(readdirSync(dir).filter((f) => f.endsWith('.rss') || f.startsWith(id(7)))).toEqual([])
  })
})

describe('a disk that does not take the result', () => {
  it('shows it from memory with the reason, and saves it once it can', () => {
    const e = new ScanEngine(dir)
    put(e, 1, { tree: { a: 2 * MB }, header: { finishedAt: 1 } })
    broken.write = 'ENOSPC'
    put(e, 2, { tree: { a: 5 * MB }, header: { finishedAt: 2 } })
    expect(e.list().map((s) => [s.id, s.unsaved])).toEqual([
      [id(2), 'Na dysku zabrakło na niego miejsca.'],
      [id(1), undefined]
    ])
    expect(e.overview(id(2))).toMatchObject({ unsaved: 'Na dysku zabrakło na niego miejsca.', balance: { files: 5 * MB } })
    expect(e.growth(id(2), id(1)).files).toBe(3 * MB)
    // Nothing half-written stays, and looking at other scans does not lose this one.
    expect(readdirSync(dir).filter((f) => f.startsWith(id(2)) || f.endsWith('.tmp'))).toEqual([])
    e.overview(id(1))
    broken.write = ''
    expect(e.save(id(2)).unsaved).toBeUndefined()
    expect(new ScanEngine(dir).list().map((s) => s.id)).toEqual([id(2), id(1)])
  })

  it('„Programy” take the size from the same scan as „Dysk”, also from one that could not be saved', () => {
    const e = new ScanEngine(dir)
    put(e, 1, { tree: { Gry: { Gra: { a: 10 * MB } } }, header: { finishedAt: 1 } })
    broken.write = 'ENOSPC'
    put(e, 2, { tree: { Gry: { Gra: { a: 30 * MB } } }, header: { finishedAt: 2 } })
    broken.write = ''
    expect(e.places(['C:\\Gry\\Gra'])).toMatchObject([{ scanId: id(2), bytes: 30 * MB }])
  })

  it('a program on a disk now under the letter of another has no size: that scan is about the other disk', () => {
    const e = new ScanEngine(dir)
    const disk = (serial: string) => ({ letter: 'D', path: 'D:\\', serial })
    put(e, 1, { tree: { Gry: { Szlak: 80 * MB } }, header: { finishedAt: 1, volume: disk('stary') } })
    const now = [diskKey({ ...disk('nowy'), kind: 'internal' })]
    expect(e.places(['D:\\Gry\\Szlak'], now)).toEqual([null])
    expect(e.places(['D:\\Gry\\Szlak'], [])).toEqual([null])
    put(e, 2, { tree: { Gry: { Szlak: 3 * MB } }, header: { finishedAt: 2, volume: disk('nowy') } })
    // The old disk is put back: its own scan counts again, although the other one is newer.
    expect(e.places(['D:\\Gry\\Szlak'], now)).toMatchObject([{ scanId: id(2), bytes: 3 * MB }])
    expect(e.places(['D:\\Gry\\Szlak'], [diskKey({ ...disk('stary'), kind: 'internal' })])).toMatchObject([{ scanId: id(1), bytes: 80 * MB }])
  })

  it('a removed unsaved scan is gone', () => {
    const e = new ScanEngine(dir)
    broken.write = 'ENOSPC'
    put(e, 2, { tree: { a: MB } })
    broken.write = ''
    e.remove(id(2))
    expect(e.list()).toEqual([])
    expect(() => e.overview(id(2))).toThrow()
  })

  it('waits for an antivirus that holds the new file for a moment', () => {
    const e = new ScanEngine(dir)
    broken.renames = 2
    put(e, 1, { tree: { a: MB } })
    expect(e.list().map((s) => s.unsaved)).toEqual([undefined])
  })

  it('an old scan that cannot be removed stays whole, and the new one is saved all the same', () => {
    const e = new ScanEngine(dir)
    for (let i = 1; i <= KEEP_SCANS; i++) put(e, i, { tree: { a: MB }, header: { finishedAt: i * DAY } })
    broken.held = '.rss.gz'
    put(e, 20, { tree: { a: MB }, header: { finishedAt: 20 * DAY } })
    broken.held = ''
    expect(e.list()).toHaveLength(KEEP_SCANS + 1)
    expect(e.list()[0]).toMatchObject({ id: id(20) })
    expect(e.list()[0]!.unsaved).toBeUndefined()
    put(e, 21, { tree: { a: MB }, header: { finishedAt: 21 * DAY } })
    expect(e.list()).toHaveLength(KEEP_SCANS)
  })
})
