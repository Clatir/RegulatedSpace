import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { diskKey } from '@shared/scanFormat'
import * as growth from '@scan/growth'
import { ScanView } from '@scan/view'
import { buildScan, type TestScan } from '../../helpers/rsscan'

/** What the disk refuses in a test: every write of a new file, some renames, or the removal of files with this ending. */
const broken = vi.hoisted(() => ({ write: '', renames: 0, reads: 0, held: '', slow: undefined as Promise<void> | undefined }))
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const no = (code: string): never => {
    throw Object.assign(new Error(`${code}: no`), { code })
  }
  return {
    ...fs,
    writeFileSync: (p: string, data: string) => (broken.write && p.endsWith('.tmp') ? no(broken.write) : fs.writeFileSync(p, data)),
    promises: { ...fs.promises, writeFile: async (p: string, data: Uint8Array) => (await broken.slow, broken.write && p.endsWith('.tmp') ? no(broken.write) : fs.promises.writeFile(p, data)) },
    readFileSync: ((p: string, o: never) => (broken.reads-- > 0 ? no('EBUSY') : fs.readFileSync(p, o))) as typeof fs.readFileSync,
    renameSync: (a: string, b: string) => (broken.renames-- > 0 ? no('EPERM') : fs.renameSync(a, b)),
    rmSync: (p: string, o: object) => (broken.held && p.endsWith(broken.held) ? no('EBUSY') : fs.rmSync(p, o))
  }
})

vi.mock('@scan/growth', { spy: true })

const { ScanEngine } = await import('../../../src/main/scan/engine')
const { KEEP_NEWEST, KEEP_SCANS, ScanHistory, toRemove, WEEK_MS } = await import('../../../src/main/scan/history')

const MB = 1024 * 1024
const DAY = 24 * 60 * 60_000
let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-historia-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const take = (engine: InstanceType<typeof ScanEngine>, n: number, o: TestScan): void => {
  const file = join(dir, 'z pomocnika.bin')
  writeFileSync(file, buildScan(o))
  engine.take(id(n), file)
}
const put = async (engine: InstanceType<typeof ScanEngine>, n: number, o: TestScan): Promise<void> => {
  take(engine, n, o)
  await engine.save(id(n))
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
  it('each kind on each disk adds up to its files, and the largest files come from all of them', async () => {
    const e = new ScanEngine(dir)
    const on = (letter: string) => ({ volume: { letter, path: `${letter}:\\`, serial: letter } })
    await put(e, 1, { tree: { 'a.mp4': 5 * MB, 'b.zip': 2 * MB }, header: on('C') })
    await put(e, 2, { tree: { 'c.mp4': 9 * MB }, header: on('D') })
    await put(e, 3, { tree: { 'd.pdf': MB }, header: on('E') })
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

describe('scans kept open', () => {
  const on = (letter: string, tree: TestScan['tree'] = { a: { b: MB } }): TestScan => ({ tree, header: { finishedAt: letter.charCodeAt(0), volume: { letter, path: `${letter}:\\`, serial: letter } } })
  const o = { minBytes: 1, days: 1, offset: 0, limit: 1, now: 5_000_000_000_000, programs: { folders: [], whole: true } }
  afterEach(() => void vi.restoreAllMocks())

  it('going from one disk to another marks nothing anew, and a change reaches both', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, on('C'))
    await put(e, 2, on('D'))
    const [bin, keep] = [vi.spyOn(ScanView.prototype, 'setBin'), vi.spyOn(ScanView.prototype, 'setKeep')]
    for (const k of [1, 2, 1, 2]) e.overview(id(k))
    expect([bin, keep].map((f) => f.mock.calls.length)).toEqual([0, 0])
    e.bin([{ path: 'C:\\a', movedAt: 2_000_000, gone: false }, { path: 'D:\\a\\b', movedAt: 2_000_000, gone: true }])
    e.keep(['C:\\a\\b', 'D:\\a'])
    expect([bin, keep].map((f) => f.mock.calls.length)).toEqual([2, 2])
    const marks = (k: number) => e.trail(id(k), 2).map((r) => [r.inBin, r.gone, r.keep])
    expect(marks(1)).toEqual([[false, false, false], [true, false, false], [true, false, true]])
    expect(marks(2)).toEqual([[false, false, false], [false, false, true], [false, true, true]])
    // One opened only now has them as well.
    const again = new ScanEngine(dir)
    again.keep(['D:\\a'])
    expect(again.trail(id(2), 1).at(-1)!.keep).toBe(true)
  })

  it('three disks asked in turn are read from the disk once each', async () => {
    const first = new ScanEngine(dir)
    for (const [k, letter] of ['C', 'D', 'E'].entries()) await put(first, k + 1, on(letter))
    const e = new ScanEngine(dir)
    const read = vi.spyOn(ScanHistory.prototype, 'read')
    for (let round = 0; round < 2; round++) for (const ask of [(k: number) => e.overview(id(k)), (k: number) => e.old(id(k), o)]) for (const k of [1, 2, 3]) ask(k)
    expect(read.mock.calls.map(([k]) => k)).toEqual([id(1), id(2), id(3)])
  })

  it('no more of them than the memory given, but always the two of a comparison', async () => {
    const first = new ScanEngine(dir)
    for (const [k, letter] of ['C', 'D', 'E', 'F'].entries()) await put(first, k + 1, on(letter))
    const one = new ScanView('x', buildScan(on('C'))).bytes
    const read = vi.spyOn(ScanHistory.prototype, 'read')
    const asked = (e: InstanceType<typeof ScanEngine>, order: number[]): number => {
      read.mockClear()
      for (const k of order) e.overview(id(k))
      return read.mock.calls.length
    }
    expect(asked(new ScanEngine(dir, true, 3.5 * one), [1, 2, 3, 1, 2, 3])).toBe(3)
    // The fourth takes the place of the one asked about longest ago.
    expect(asked(new ScanEngine(dir, true, 3.5 * one), [1, 2, 3, 1, 4, 1, 3, 2])).toBe(5)
    expect(asked(new ScanEngine(dir, true, 1), [1, 2, 1, 2])).toBe(2)
    expect(asked(new ScanEngine(dir, true, 1), [1, 2, 3, 1])).toBe(4)
  })

  it('two scans are compared once, whatever else is asked meanwhile', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, { tree: { a: 10 * MB }, header: { finishedAt: 1 } })
    await put(e, 2, { tree: { a: 40 * MB }, header: { finishedAt: 2 } })
    const compare = vi.spyOn(growth, 'compareScans')
    const said = e.growth(id(2), id(1))
    e.bin([{ path: 'C:\\a', movedAt: 2_000_000, gone: false }])
    e.overview(id(1))
    expect(e.growth(id(2), id(1))).toEqual(said)
    expect(compare).toHaveBeenCalledTimes(1)
    expect(e.growth(id(1), id(2)).files).toBe(-30 * MB)
    e.growth(id(2), id(1))
    e.remove(id(1))
    expect(() => e.growth(id(2), id(1))).toThrow()
  })
})

describe('a scan that is being written down', () => {
  afterEach(() => void (broken.slow = undefined))
  const slowly = () => {
    let done = (): void => undefined
    broken.slow = new Promise<void>((r) => (done = r))
    return () => done()
  }
  it('is on the list and answers before it lies on the disk, once', async () => {
    const e = new ScanEngine(dir)
    const written = slowly()
    take(e, 1, { tree: { a: 5 * MB } })
    const saved = e.save(id(1))
    await new Promise((r) => setTimeout(r, 30))
    expect(new ScanHistory(dir, false).list()).toEqual([])
    expect(e.list().map((s) => [s.id, s.unsaved])).toEqual([[id(1), undefined]])
    expect(e.overview(id(1)).balance.files).toBe(5 * MB)
    written()
    expect((await saved)!.id).toBe(id(1))
    expect(e.list().map((s) => s.id)).toEqual([id(1)])
    expect(new ScanEngine(dir).overview(id(1)).balance.files).toBe(5 * MB)
  })
  it('removed meanwhile it does not come back', async () => {
    const e = new ScanEngine(dir)
    const written = slowly()
    take(e, 1, { tree: { a: 5 * MB } })
    const saved = e.save(id(1))
    e.remove(id(1))
    written()
    expect(await saved).toBeNull()
    expect(e.list()).toEqual([])
    expect(readdirSync(dir).filter((f) => f.startsWith(id(1)))).toEqual([])
    // Between two tries to write it: there is nothing to try again.
    expect(await e.save(id(1))).toBeNull()
  })
  it('removed meanwhile, but held by another program, it is on the list again, which has to be said', async () => {
    const e = new ScanEngine(dir)
    const written = slowly()
    take(e, 1, { tree: { a: 5 * MB } })
    const saved = e.save(id(1))
    e.remove(id(1))
    vi.spyOn(ScanHistory.prototype, 'remove').mockImplementationOnce(() => {
      throw new Error('EBUSY')
    })
    written()
    await expect(saved).rejects.toThrow('EBUSY')
    expect(e.list().map((s) => s.id)).toEqual([id(1)])
  })
})

describe('history on the disk', () => {
  it('survives a restart and reads the same numbers', async () => {
    await put(new ScanEngine(dir), 1, { tree: { a: { b: 5 * MB } } })
    const again = new ScanEngine(dir)
    expect(again.list().map((s) => [s.id, s.balance.files])).toEqual([[id(1), 5 * MB]])
    expect(again.children(id(1), 0, { sort: 'alloc', desc: true, offset: 0, limit: 10 }).rows[0]).toMatchObject({ name: 'a', alloc: 5 * MB })
  })

  it('counts each disk on its own', async () => {
    const e = new ScanEngine(dir)
    for (let i = 0; i < 10; i++) await put(e, i, { tree: { a: MB }, header: { finishedAt: i * DAY } })
    await put(e, 50, { tree: { a: MB }, header: { finishedAt: 1, volume: { letter: 'D', path: 'D:\\', serial: 'inny' } } })
    const list = e.list()
    expect(list.filter((s) => s.volume.serial === 'inny')).toHaveLength(1)
    expect(list).toHaveLength(KEEP_SCANS + 1)
    expect(list[0]!.id).toBe(id(9))
  })

  it('leaves out what is unreadable or half-written, and removes the leftovers of a write', async () => {
    await put(new ScanEngine(dir), 1, { tree: { a: MB } })
    writeFileSync(join(dir, `${id(2)}.json`), '{"id":')
    writeFileSync(join(dir, `${id(2)}.rss.gz`), 'dane')
    writeFileSync(join(dir, `${id(5)}.json`), '{}')
    writeFileSync(join(dir, `${id(3)}.rss.gz.tmp`), 'x')
    writeFileSync(join(dir, `${id(3)}.rss.zst.tmp`), 'x')
    writeFileSync(join(dir, `${id(6)}.rss.zst`), 'bez podsumowania')
    writeFileSync(join(dir, `${id(4)}.rss`), 'x')
    const h = new ScanHistory(dir)
    expect(h.list().map((s) => s.id)).toEqual([id(1)])
    // Not passed over in silence: it takes space and can be removed.
    expect(h.damaged()).toEqual([{ id: id(2), bytes: 4, held: false }])
    h.removeDamaged()
    expect(h.damaged()).toEqual([])
    expect(readdirSync(dir).filter((f) => f.startsWith('0')).sort()).toEqual([`${id(1)}.json`, `${id(1)}.rss.zst`])
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp') || f.endsWith('.rss'))).toEqual([])
  })

  it('a scan of an older version, packed as gzip, opens, is counted and goes like the others', async () => {
    await put(new ScanEngine(dir), 1, { tree: { a: { b: 5 * MB } } })
    rmSync(join(dir, `${id(1)}.rss.zst`))
    writeFileSync(join(dir, `${id(1)}.rss.gz`), gzipSync(buildScan({ tree: { a: { b: 5 * MB } } })))
    const e = new ScanEngine(dir)
    expect(e.list().map((s) => s.id)).toEqual([id(1)])
    expect(e.children(id(1), 0, { sort: 'alloc', desc: true, offset: 0, limit: 10 }).rows[0]).toMatchObject({ name: 'a', alloc: 5 * MB })
    await put(e, 2, { tree: { a: MB } })
    expect(new ScanEngine(dir).list()).toHaveLength(2)
    e.remove(id(1))
    expect(readdirSync(dir).filter((f) => f.startsWith(id(1)))).toEqual([])
  })

  it('a cut or changed file is not taken for a scan', async () => {
    await put(new ScanEngine(dir), 1, { tree: { a: { b: 5 * MB }, c: MB } })
    const file = join(dir, `${id(1)}.rss.zst`)
    const good = readFileSync(file)
    const changed = Buffer.from(good)
    changed[good.length >> 1]! ^= 4
    for (const bad of [good.subarray(0, 0), good.subarray(0, good.length >> 1), good.subarray(0, 40), changed]) {
      writeFileSync(file, bad)
      expect(() => new ScanEngine(dir).overview(id(1))).toThrow()
    }
    writeFileSync(file, good)
    expect(new ScanEngine(dir).overview(id(1)).balance.files).toBe(6 * MB)
  })

  it('waits for a summary another program holds for a moment', async () => {
    await put(new ScanEngine(dir), 1, { tree: { a: MB } })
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

  it('compares two scans; Windows’ change is the files and the accounts together', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, { tree: { a: 10 * MB }, header: { accounts: [{ id: 'mft', bytes: 5 * MB, count: 1 }], finishedAt: 1 } })
    await put(e, 2, { tree: { a: 40 * MB }, header: { accounts: [{ id: 'mft', bytes: 7 * MB, count: 1 }], finishedAt: 2 } })
    const g = e.growth(id(2), id(1))
    expect(g).toMatchObject({ change: 32 * MB, files: 30 * MB, special: [{ id: 'mft', bytes: 2 * MB }] })
    expect(g.files + g.special.reduce((s, r) => s + r.bytes, 0)).toBe(g.change)
  })

  it('refuses a node that is not in the scan', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, { tree: { a: MB } })
    for (const bad of [-1, 99, 1.5, Number.NaN]) expect(() => e.trail(id(1), bad)).toThrow()
  })

  it('a disk copied onto a new one, with the same serial number, has its own history', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, { tree: { a: MB }, header: { finishedAt: 1 } })
    for (let i = 2; i < 14; i++) await put(e, i, { tree: { b: MB }, header: { finishedAt: i * DAY, volume: { letter: 'D', path: 'D:\\' } } })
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
  it('shows it from memory with the reason, and saves it once it can', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, { tree: { a: 2 * MB }, header: { finishedAt: 1 } })
    broken.write = 'ENOSPC'
    await put(e, 2, { tree: { a: 5 * MB }, header: { finishedAt: 2 } })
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
    expect((await e.save(id(2)))!.unsaved).toBeUndefined()
    expect(new ScanEngine(dir).list().map((s) => s.id)).toEqual([id(2), id(1)])
  })

  it('„Programy” take the size from the same scan as „Dysk”, also from one that could not be saved', async () => {
    const e = new ScanEngine(dir)
    await put(e, 1, { tree: { Gry: { Gra: { a: 10 * MB } } }, header: { finishedAt: 1 } })
    broken.write = 'ENOSPC'
    await put(e, 2, { tree: { Gry: { Gra: { a: 30 * MB } } }, header: { finishedAt: 2 } })
    broken.write = ''
    expect(e.places(['C:\\Gry\\Gra'])).toMatchObject([{ scanId: id(2), bytes: 30 * MB }])
  })

  it('a program on a disk now under the letter of another has no size: that scan is about the other disk', async () => {
    const e = new ScanEngine(dir)
    const disk = (serial: string) => ({ letter: 'D', path: 'D:\\', serial })
    await put(e, 1, { tree: { Gry: { Szlak: 80 * MB } }, header: { finishedAt: 1, volume: disk('stary') } })
    const now = [diskKey({ ...disk('nowy'), kind: 'internal' })]
    expect(e.places(['D:\\Gry\\Szlak'], now)).toEqual([null])
    expect(e.places(['D:\\Gry\\Szlak'], [])).toEqual([null])
    await put(e, 2, { tree: { Gry: { Szlak: 3 * MB } }, header: { finishedAt: 2, volume: disk('nowy') } })
    // The old disk is put back: its own scan counts again, although the other one is newer.
    expect(e.places(['D:\\Gry\\Szlak'], now)).toMatchObject([{ scanId: id(2), bytes: 3 * MB }])
    expect(e.places(['D:\\Gry\\Szlak'], [diskKey({ ...disk('stary'), kind: 'internal' })])).toMatchObject([{ scanId: id(1), bytes: 80 * MB }])
  })

  it('a removed unsaved scan is gone', async () => {
    const e = new ScanEngine(dir)
    broken.write = 'ENOSPC'
    await put(e, 2, { tree: { a: MB } })
    broken.write = ''
    e.remove(id(2))
    expect(e.list()).toEqual([])
    expect(() => e.overview(id(2))).toThrow()
  })

  it('waits for an antivirus that holds the new file for a moment', async () => {
    const e = new ScanEngine(dir)
    broken.renames = 2
    await put(e, 1, { tree: { a: MB } })
    expect(e.list().map((s) => s.unsaved)).toEqual([undefined])
  })

  it('an old scan that cannot be removed stays whole, and the new one is saved all the same', async () => {
    const e = new ScanEngine(dir)
    for (let i = 1; i <= KEEP_SCANS; i++) await put(e, i, { tree: { a: MB }, header: { finishedAt: i * DAY } })
    broken.held = '.rss.zst'
    await put(e, 20, { tree: { a: MB }, header: { finishedAt: 20 * DAY } })
    broken.held = ''
    expect(e.list()).toHaveLength(KEEP_SCANS + 1)
    expect(e.list()[0]).toMatchObject({ id: id(20) })
    expect(e.list()[0]!.unsaved).toBeUndefined()
    await put(e, 21, { tree: { a: MB }, header: { finishedAt: 21 * DAY } })
    expect(e.list()).toHaveLength(KEEP_SCANS)
  })
})
