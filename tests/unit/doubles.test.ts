import { describe, expect, it } from 'vitest'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import type { PutItem, PutResult } from '@shared/quarantine'
import type { DoubleCandidate } from '@scan/doubles'
import { createDoubles } from '../../src/main/doubles'

const MB = 1024 * 1024

interface Disk {
  [path: string]: { text: string; size?: number; stamp?: string; record?: number; error?: string }
}

/** A disk of texts; the digest of the ends sees the first letter only, the whole one everything. */
function world(disk: Disk, o: { during?: (cmd: string, args: Record<string, unknown>) => void } = {}) {
  const calls: { cmd: string; args: Record<string, unknown> }[] = []
  const put: PutItem[][] = []
  let away: { path: string; movedAt: number; gone: boolean }[] = []
  const events = new Set<(e: HelperEvent) => void>()
  const agent = async (cmd: string, args: Record<string, unknown> = {}): Promise<Omit<HelperReply, 're'>> => {
    calls.push({ cmd, args })
    o.during?.(cmd, args)
    const paths = (args.paths ?? []) as string[]
    if (cmd === 'files.digest')
      return {
        ok: true,
        items: paths.map((path) => {
          const f = disk[path]
          if (!f) return { path, code: 'brak', error: 'Tego pliku już nie ma.' }
          if (f.error) return { path, code: 'blad', error: f.error }
          return { path, size: f.size ?? 5 * MB, digest: args.whole ? f.text : f.text[0] }
        })
      }
    if (cmd === 'files.measure')
      return { ok: true, items: paths.map((path) => (disk[path] ? { path, dir: false, record: disk[path]!.record ?? Object.keys(disk).indexOf(path) + 50, seq: 1, bytes: 5 * MB, files: 1, stamp: disk[path]!.stamp ?? 'pieczec' } : { path, code: 'brak', error: 'Tego już nie ma.' })) }
    return { ok: true }
  }
  const candidates = Object.keys(disk).map((path, node) => ({ scanId: 's', row: { id: node, path, name: path, size: disk[path]!.size ?? 5 * MB, alloc: 5 * MB, mtime: 1, kind: 'inne', keep: path.includes('swiete') }, ctime: 1, cloud: false }) as unknown as DoubleCandidate)
  const doubles = createDoubles({
    link: { agent: agent as never, onEvent: (cb) => (events.add(cb), () => void events.delete(cb)) },
    engine: { doubles: async () => candidates, list: async () => [{ id: 's', volume: { path: 'C:\\' }, finishedAt: 5 }] as never },
    programs: async () => ({ folders: [], whole: true }),
    put: async (items) => {
      put.push(items)
      away = [...away, ...items.map((i) => ({ path: i.path, movedAt: Date.now() + 1000, gone: false }))]
      return { ok: true, value: items.map((i): PutResult => ({ path: i.path, id: `q-${i.path}` })) }
    },
    away: () => away,
    log: () => undefined
  })
  return { doubles, calls, put, disk, emit: (e: HelperEvent) => events.forEach((cb) => cb(e)) }
}

const find = async (w: ReturnType<typeof world>) => {
  const r = await w.doubles.find({ scanIds: ['s'], minBytes: MB })
  if (!r.ok) throw new Error(r.error)
  return r.value
}
const paths = (g: { files: { path: string }[] }): string[] => g.files.map((f) => f.path).sort()

describe('duplicates by content', () => {
  it('only files the same to the last byte; whole files are read only when their ends agree', async () => {
    const w = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xQz' }, 'C:\\d': { text: 'inny' } })
    const r = await find(w)
    expect(r.groups.map(paths)).toEqual([['C:\\a', 'C:\\b']])
    const whole = w.calls.filter((c) => c.cmd === 'files.digest' && c.args.whole).flatMap((c) => c.args.paths as string[])
    expect(whole.sort()).toEqual(['C:\\a', 'C:\\b', 'C:\\c'])
    // The seal is taken before the reading: what changes after it is refused by the service.
    const order = w.calls.map((c) => `${c.cmd}${c.args.whole ? ' whole' : ''}`)
    expect(order.indexOf('files.measure')).toBeLessThan(order.indexOf('files.digest whole'))
  })

  it('a file that changed its length since the scan is not compared by the old one', async () => {
    const w = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' } })
    const old = w.disk['C:\\b']!
    const r = await createWith(w, () => (old.size = 7 * MB))
    expect(r.groups).toEqual([])
  })

  it('two names of one file are one file', async () => {
    const r = await find(world({ 'C:\\a': { text: 'xyz', record: 9 }, 'C:\\b': { text: 'xyz', record: 9 }, 'C:\\c': { text: 'xyz', record: 10 } }))
    expect(r.groups).toHaveLength(1)
    expect(r.groups[0]!.files).toHaveLength(2)
  })

  it('what could not be read is said, and does not hide the rest', async () => {
    const r = await find(world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz', error: 'Brak dostępu.' } }))
    expect(r.groups.map(paths)).toEqual([['C:\\a', 'C:\\b']])
    expect(r.unread).toEqual([{ path: 'C:\\c', error: 'Brak dostępu.' }])
  })

  it('„Przerwij” ends the search without an answer', async () => {
    const w: ReturnType<typeof world> = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' } }, { during: (cmd) => void (cmd === 'files.measure' && w.doubles.stop()) })
    expect(await w.doubles.find({ scanIds: ['s'], minBytes: MB })).toMatchObject({ ok: false, code: 'przerwane' })
    expect(w.calls.some((c) => c.args.whole)).toBe(false)
    expect(await w.doubles.last()).toBeNull()
    expect(await w.doubles.progress()).toBeNull()
  })
})

const createWith = async (w: ReturnType<typeof world>, change: () => void) => {
  change()
  return find(w)
}

describe('taking duplicates', () => {
  const three = (): Disk => ({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz' } })
  const ids = (r: Awaited<ReturnType<typeof find>>, ...p: string[]): number[] => r.groups.flatMap((g) => g.files).filter((f) => p.includes(f.path)).map((f) => f.id)

  it('goes to the quarantine with the seal from before the reading', async () => {
    const w = world(three())
    const r = await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\b', 'C:\\c'))).toMatchObject({ ok: true })
    expect(w.put[0]!.map((i) => [i.path, i.stamp])).toEqual([['C:\\b', 'pieczec'], ['C:\\c', 'pieczec']])
    expect((await w.doubles.last())!.groups[0]!.files.map((f) => f.away)).toEqual([false, true, true])
  })

  it('one always stays: also over two clicks', async () => {
    const w = world(three())
    const r = await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\a', 'C:\\b', 'C:\\c'))).toMatchObject({ ok: false, code: 'odmowa' })
    expect(w.put).toEqual([])
    await w.doubles.take(r.run, ids(r, 'C:\\a', 'C:\\b'))
    expect(await w.doubles.take(r.run, ids(r, 'C:\\c'))).toMatchObject({ ok: false, code: 'odmowa' })
    expect(w.put).toHaveLength(1)
  })

  it('nothing goes when the one that stays has changed or is gone', async () => {
    for (const spoil of [(d: Disk) => void (d['C:\\a']!.stamp = 'inna'), (d: Disk) => void delete d['C:\\a']]) {
      const w = world(three())
      const r = await find(w)
      spoil(w.disk)
      expect(await w.doubles.take(r.run, ids(r, 'C:\\b', 'C:\\c'))).toMatchObject({ ok: false, code: 'zmienione' })
      expect(w.put).toEqual([])
    }
  })

  it('an answer to an older search, an unknown number and „nie ruszać” are refused', async () => {
    const w = world({ ...three(), 'C:\\swiete': { text: 'xyz' } })
    const r = await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\swiete'))).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await w.doubles.take(r.run, [999])).toMatchObject({ ok: false })
    await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\b'))).toMatchObject({ ok: false, code: 'zmienione' })
    expect(w.put).toEqual([])
  })
})
