import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeftBehind } from '@shared/bin'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import { gainOf } from '@shared/doubles'
import type { PutItem, PutResult, QuarantineItem } from '@shared/quarantine'
import type { DoubleCandidate } from '@scan/doubles'
import { createDoubles } from '../../src/main/doubles'
import { createBin, type Bin } from '../../src/main/quarantine'
import { createNetBooks } from '../../src/main/quarantine/netBooks'

const MB = 1024 * 1024

interface Disk {
  /** `mark`: what the disk says about the file itself, null = it does not say; none = every path is a file of its own. */
  [path: string]: { text: string; mark?: string | null; size?: number; stamp?: string; record?: number; seq?: number; error?: string; otherNames?: number }
}

interface Volume { letter: string; serial: string; kind: 'internal' | 'network'; share?: string; own?: boolean | null; ownFolder?: string | null }
/** A disk of texts; the digest of the ends sees the first letter only, the whole one everything. */
function world(disk: Disk, o: { during?: (cmd: string, args: Record<string, unknown>) => void; keep?: string[]; damaged?: boolean; refuses?: string; nowhere?: string[]; waits?: string; held?: LeftBehind[]; breaks?: string; keeps?: string; volumes?: Volume[]; together?: Bin['together']; fails?: (cmd: string, args: Record<string, unknown>) => string | null; hangs?: (cmd: string) => Promise<unknown> | null } = {}) {
  const erased: string[][] = []
  const calls: { cmd: string; args: Record<string, unknown> }[] = []
  const put: PutItem[][] = []
  let away: { path: string; movedAt: number; gone: boolean }[] = []
  let asked = 0
  const keep = o.keep ?? Object.keys(disk).filter((path) => path.includes('swiete'))
  const events = new Set<(e: HelperEvent) => void>()
  const agent = async (cmd: string, args: Record<string, unknown> = {}): Promise<Omit<HelperReply, 're'>> => {
    calls.push({ cmd, args })
    o.during?.(cmd, args)
    const later = o.hangs?.(cmd)
    if (later) return (await later) as HelperReply
    const failed = o.fails?.(cmd, args)
    if (failed) return { ok: false, code: 'polaczenie', error: failed }
    const paths = (args.paths ?? []) as string[]
    if (cmd === 'files.digest')
      return {
        ok: true,
        items: paths.map((path) => {
          const f = disk[path]
          if (!f) return { path, code: 'brak', error: 'Tego pliku już nie ma.' }
          if (f.error) return { path, code: 'blad', error: f.error }
          return { path, size: f.size ?? 5 * MB, digest: args.whole ? f.text : f.text[0], ...(f.mark !== null && { mark: f.mark ?? `plik ${path}` }) }
        })
      }
    if (cmd === 'volumes' && o.volumes?.some((v) => v.share)) return { ok: true, volumes: o.volumes.map((v) => ({ ...v, path: `${v.letter}:\\` })), silent: [] }
    if (cmd === 'files.measure')
      return { ok: true, items: paths.map((path) => (disk[path] ? { path, dir: false, record: disk[path]!.record ?? Object.keys(disk).indexOf(path) + 50, seq: disk[path]!.seq ?? 1, bytes: 5 * MB, files: 1, stamp: disk[path]!.stamp ?? 'pieczec' } : { path, code: 'brak', error: 'Tego już nie ma.' })) }
    return { ok: true }
  }
  const scanOf = (path: string): string => (o.volumes ? path[0]! : 's')
  const candidates = Object.keys(disk).map((path, node) => ({ scanId: scanOf(path), row: { id: node, path, name: path, size: disk[path]!.size ?? 5 * MB, alloc: 5 * MB, mtime: 1, kind: 'inne', keep: keep.some((k) => path.startsWith(k)), otherNames: disk[path]!.otherNames ?? 0 }, ctime: 1, byHand: null }) as unknown as DoubleCandidate)
  const doubles = createDoubles({
    link: { agent: agent as never, service: agent as never, onEvent: (cb) => (events.add(cb), () => void events.delete(cb)) },
    engine: { doubles: async () => ({ files: candidates, left: { away: 4, owned: 1, cloud: 2, small: 3 } }), list: async () => (o.volumes?.map((v) => ({ id: v.letter, volume: { ...v, path: `${v.letter}:\\` }, finishedAt: 5 })) ?? [{ id: 's', volume: { path: 'C:\\', kind: 'internal' }, finishedAt: 5 }]) as never },
    programs: async () => ({ folders: [], whole: true }),
    together: o.together ?? ((work) =>
      work({
        put: async (items) => {
          put.push(items)
          o.during?.('put', {})
          away = [...away, ...items.map((i) => ({ path: i.path, movedAt: Date.now() + 1000, gone: false }))]
          return { ok: true, value: items.map((i): PutResult => ({ path: i.path, id: `q-${i.path}` })) }
        },
        restore: async () => ({ ok: true, value: [] }),
        found: () => false,
        eraseMoved: async (moved) => {
          erased.push(moved.map((m) => m.path))
          if (o.breaks) return { ok: false, code: 'czesciowo', error: o.breaks, unsure: true }
          if (o.waits) return { ok: false, code: 'bez-odpowiedzi', error: o.waits, waiting: moved.map((m) => ({ id: m.id!, path: m.path, files: 1, bytes: 5 * MB })).filter((m) => !o.held?.some((h) => h.id === m.id)), ...(o.held && { held: o.held }) }
          if (o.keeps) return { ok: true, value: { removed: { files: moved.length - 1, bytes: (moved.length - 1) * 5 * MB, places: moved.length - 1 }, refused: moved.filter((m) => m.path === o.keeps).map((m) => ({ ...m, code: 'zostalo', error: 'Plik jest używany.' })) } }
          return o.refuses ? { ok: false, code: 'zgoda', error: o.refuses, ...(o.nowhere && { nowhere: o.nowhere }) } : { ok: true, value: { removed: { files: moved.length, bytes: moved.length * 5 * MB, places: moved.length }, refused: [] } }
        }
      })),
    noErase: () => (o.damaged ? { ok: false, code: 'odmowa', error: 'Lista może być niepełna.' } : null),
    away: () => (asked++, away),
    keep: () => keep,
    log: () => undefined
  })
  return { doubles, calls, put, erased, disk, gone: (path: string) => void (away = [...away, { path, movedAt: Date.now() + 1000, gone: false }]), asked: () => asked, emit: (e: HelperEvent) => events.forEach((cb) => cb(e)) }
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

  describe('on a network disk', () => {
    const net = (letter: string, serial = '') => ({ letter, serial, kind: 'network' as const })
    const same = { text: 'xyz', record: 0 }
    const run = async (disk: Disk, volumes: Volume[]) => {
      const w = world(Object.fromEntries(Object.entries(disk).map(([path, f]) => [path, { ...f, seq: 0 }])), { volumes })
      const r = await w.doubles.find({ scanIds: volumes.map((v) => v.letter), minBytes: MB })
      if (!r.ok) throw new Error(r.error)
      return { w, r: r.value }
    }
    it('the numbers of all files are the same there, and they are still separate files', async () => {
      const { w, r } = await run({ 'Z:\\a': same, 'Z:\\b': same, 'Z:\\c\\a': same }, [net('Z')])
      expect(r.groups.map(paths)).toEqual([['Z:\\a', 'Z:\\b', 'Z:\\c\\a']])
      const id = r.groups[0]!.files.find((f) => f.path === 'Z:\\b')!.id
      expect(await w.doubles.take(r.run, [id], false)).toMatchObject({ ok: true })
      // Both numbers are 0: the quarantine knows by it that the agent keeps the thing.
      expect(w.put).toMatchObject([[{ path: 'Z:\\b', record: 0, seq: 0, stamp: 'pieczec' }]])
    })
    const local = (letter: string) => ({ letter, serial: 'CCCC-3333', kind: 'internal' as const })
    it('a file of this computer seen also through its own share is one file, whatever the letters, the paths and the dates say', async () => {
      const { r } = await run({ 'Y:\\Zdjęcia\\a.jpg': { ...same, mark: 'm' }, 'C:\\Dane\\Zdjęcia\\a.jpg': { ...same, record: 7, mark: 'm' } }, [net('Y'), local('C')])
      expect(r).toMatchObject({ groups: [], unread: [], unreadTotal: 0 })
      // With a real double beside it the way through the ordinary disk is the one on the list.
      const { r: two } = await run({ 'Y:\\a.jpg': { ...same, mark: 'm' }, 'C:\\Dane\\a.jpg': { ...same, record: 7, mark: 'm' }, 'C:\\kopia.jpg': { ...same, record: 8, mark: 'n' } }, [net('Y'), local('C')])
      expect(two.groups.map(paths)).toEqual([['C:\\Dane\\a.jpg', 'C:\\kopia.jpg']])
    })
    it('two letters for shares that overlap show one file under two paths, and it is no double of itself', async () => {
      for (const serials of [['', ''], ['AAAA-1111', 'AAAA-1111'], ['AAAA-1111', 'BBBB-2222']] as const) {
        const { r } = await run({ 'Y:\\a': { ...same, mark: 'm' }, 'Z:\\Filmy\\a': { ...same, mark: 'm' }, 'Z:\\inny': same }, [net('Y', serials[0]), net('Z', serials[1])])
        expect(r.groups.map(paths), serials.join()).toEqual([['Y:\\a', 'Z:\\inny']])
        expect(r.unread).toEqual([])
      }
    })
    it('an ordinary copy under the same path on another disk is a double', async () => {
      const { r } = await run({ 'D:\\Zdjęcia\\a': { ...same, record: 9, mark: 'm' }, 'Z:\\Zdjęcia\\a': { ...same, mark: 'n' }, 'Y:\\Zdjęcia\\a': { ...same, mark: 'o' } }, [local('D'), net('Y'), net('Z')])
      expect(r.groups.map(paths)).toEqual([['D:\\Zdjęcia\\a', 'Y:\\Zdjęcia\\a', 'Z:\\Zdjęcia\\a']])
    })
    it('when the disk does not say which file it is, that is said and nothing is offered', async () => {
      const { r } = await run({ 'D:\\a': { ...same, record: 9 }, 'D:\\b': { ...same, record: 10 }, 'Z:\\a': { ...same, mark: null }, 'Z:\\b': { ...same, mark: null } }, [local('D'), net('Z')])
      // The two of the ordinary disk are known by their numbers.
      expect(r.groups.map(paths)).toEqual([['D:\\a', 'D:\\b']])
      expect(r.unread).toEqual(['Z:\\a', 'Z:\\b'].map((path) => ({ path, error: 'Nie wiadomo, czy to nie ten sam plik co D:\\a. Dysk nie podaje, kiedy plik ostatnio się zmienił.' })))
      const { r: none } = await run({ 'Y:\\a': { ...same, mark: null }, 'Z:\\a': same }, [net('Y'), net('Z')])
      expect(none).toMatchObject({ groups: [], unreadTotal: 1 })
    })
    /** The disk has no time of the last change of its own and gives that of the last writing (FAT, exFAT, some servers). */
    const plain = '900 100 900 5'
    const TOLD = (other: string) => `Nie wiadomo, czy to nie ten sam plik co ${other}. Mają te same daty, a ich dysk nie podaje niczego, co by je rozróżniło.`
    it('equal marks without a time of change of their own do not make one file of two copies: it is said', async () => {
      const { r } = await run({ 'Z:\\zdjęcia\\a.jpg': { ...same, mark: plain }, 'Z:\\kopia\\a.jpg': { ...same, mark: plain } }, [net('Z')])
      expect(r).toMatchObject({ groups: [], unread: [{ path: 'Z:\\kopia\\a.jpg', error: TOLD('Z:\\zdjęcia\\a.jpg') }] })
      // A real double beside them is still offered, and one with its own time of change is one file as before.
      const { r: more } = await run({ 'Z:\\1': { ...same, mark: plain }, 'Z:\\2': { ...same, mark: plain }, 'Z:\\3': { ...same, mark: '901 100 900 5' }, 'Y:\\3': { ...same, mark: '901 100 900 5' } }, [net('Z'), net('Y')])
      expect(more.groups.map(paths)).toEqual([['Z:\\1', 'Z:\\3']])
      expect(more.unread.map((u) => u.path)).toEqual(['Z:\\2'])
    })
    const of = (letter: string, share: string, own: boolean | null = false): Volume => ({ ...net(letter), share, own })
    it('one place of one share under two letters is one file, whatever its disk says', async () => {
      for (const mark of [plain, null]) {
        const { r } = await run({ 'Y:\\a': { ...same, mark }, 'Z:\\Filmy\\a': { ...same, mark } }, [of('Y', '\\\\serwer\\dane\\filmy'), of('Z', '\\\\SERWER\\dane')])
        expect(r, String(mark)).toMatchObject({ groups: [], unread: [] })
      }
    })
    it('a file on another computer is not one of this computer, also when no disk says more', async () => {
      for (const mark of [plain, null]) {
        const { w, r } = await run({ 'D:\\a': { ...same, record: 9, mark }, 'Z:\\a': { ...same, mark } }, [local('D'), of('Z', '\\\\serwer\\dane')])
        expect(r.groups.map(paths), String(mark)).toEqual([['D:\\a', 'Z:\\a']])
        expect(r.unread).toEqual([])
        expect(await w.doubles.take(r.run, [r.groups[0]!.files.find((f) => f.path === 'Z:\\a')!.id], false), String(mark)).toMatchObject({ ok: true })
        for (const own of [true, null]) expect((await run({ 'D:\\a': { ...same, record: 9, mark }, 'Z:\\b': { ...same, mark } }, [local('D'), of('Z', '\\\\ktos\\dane', own)])).r).toMatchObject({ groups: [], unreadTotal: 1 })
      }
      // The name may be another one of this computer: the same file is known by its own time of change.
      const { r } = await run({ 'D:\\a': { ...same, record: 9, mark: 'm' }, 'Z:\\a': { ...same, mark: 'm' } }, [local('D'), of('Z', '\\\\alias\\dane')])
      expect(r).toMatchObject({ groups: [], unread: [] })
    })
    it('equal dates and the same way below the shared folder are one file, so a share of this computer is no list of doubts', async () => {
      const { r } = await run({ 'D:\\Dane\\Filmy\\a': { ...same, record: 9, mark: plain }, 'Z:\\Filmy\\a': { ...same, mark: plain } }, [local('D'), of('Z', '\\\\ten\\dane', true)])
      expect(r).toMatchObject({ groups: [], unread: [] })
      // Two shares of one server may be one folder or two with the same names in them, and of two servers nothing is known either: it is said.
      const two = async (y: string) => (await run({ 'Y:\\a': { ...same, mark: plain }, 'Z:\\Filmy\\a': { ...same, mark: plain } }, [of('Y', y), of('Z', '\\\\nas\\dane')])).r.unreadTotal
      expect([await two('\\\\nas\\filmy'), await two('\\\\inny\\filmy'), await two('\\\\nas\\muzyka')]).toEqual([1, 1, 1])
      // Nor of one share: there two addresses are two files.
      const { r: one } = await run({ 'Z:\\a': { ...same, mark: plain }, 'Z:\\kopia\\a': { ...same, mark: plain } }, [of('Z', '\\\\router\\usb')])
      expect(one).toMatchObject({ groups: [], unreadTotal: 1 })
    })
    it('a share of this computer whose folder is known shows the files of that folder, and no others', async () => {
      const share: Volume = { ...of('Z', '\\\\ten\\dane', true), ownFolder: 'D:\\Zbiory' }
      for (const mark of [plain, null]) {
        const { r } = await run({ 'D:\\inny': { ...same, record: 8, mark }, 'D:\\Zbiory\\a': { ...same, record: 9, mark }, 'Z:\\a': { ...same, mark } }, [local('D'), share])
        expect(r.groups.map(paths), String(mark)).toEqual([['D:\\Zbiory\\a', 'D:\\inny']])
        expect(r.unread, String(mark)).toEqual([])
        // The end of the path alone makes no file the same: a copy beside the shared folder is not passed over in silence.
        const { r: copy } = await run({ 'D:\\Kopie\\a': { ...same, record: 9, mark }, 'Z:\\a': { ...same, mark } }, [local('D'), share])
        expect(copy, String(mark)).toMatchObject({ groups: [], unread: [{ path: 'Z:\\a' }] })
      }
    })
    it('files of a disk of this computer without numbers are still separate files', async () => {
      const { r } = await run({ 'E:\\a': same, 'E:\\b': same }, [local('E')])
      expect(r.groups.map(paths)).toEqual([['E:\\a', 'E:\\b']])
    })
    it('is asked once more just before the move: what turned out to be one file, or does not say, stays', async () => {
      const disk = (): Disk => ({ 'C:\\a': { ...same, record: 9 }, 'Z:\\a': same })
      const go = async (spoil: (d: Disk) => void) => {
        const { w, r } = await run(disk(), [local('C'), net('Z')])
        const id = r.groups[0]!.files.find((f) => f.path === 'Z:\\a')!.id
        spoil(w.disk)
        return { put: w.put, answer: await w.doubles.take(r.run, [id], false), order: w.calls.map((c) => c.cmd) }
      }
      const same2 = await go((d) => void (d['C:\\a']!.mark = d['Z:\\a']!.mark = 'jeden'))
      expect(same2.answer).toEqual({ ok: false, code: 'odmowa', error: 'Z:\\a i C:\\a to ten sam plik, widziany dwiema drogami. Nic nie zostało przeniesione. Poszukaj jeszcze raz.' })
      const dumb = await go((d) => void (d['Z:\\a']!.mark = null))
      expect(dumb.answer).toMatchObject({ ok: false, code: 'odmowa', error: 'Nie wiadomo, czy Z:\\a i C:\\a to nie ten sam plik. Nic nie zostało przeniesione. Poszukaj jeszcze raz.' })
      const vague = await go((d) => void (d['C:\\a']!.mark = d['Z:\\a']!.mark = plain))
      expect(vague.answer).toMatchObject({ ok: false, error: 'Nie wiadomo, czy Z:\\a i C:\\a to nie ten sam plik. Nic nie zostało przeniesione. Poszukaj jeszcze raz.' })
      expect([...same2.put, ...dumb.put, ...vague.put]).toEqual([])
      const fine = await go(() => undefined)
      expect(fine.answer).toMatchObject({ ok: true })
      expect(fine.order.at(-2)).toBe('files.digest')
    })
    it('one that stays and surely is another file is enough', async () => {
      const { w, r } = await run({ 'C:\\a': { ...same, record: 9 }, 'C:\\b': { ...same, record: 10 }, 'Z:\\a': same }, [local('C'), net('Z')])
      const id = r.groups[0]!.files.find((f) => f.path === 'Z:\\a')!.id
      w.disk['C:\\a']!.mark = w.disk['Z:\\a']!.mark = 'jeden'
      expect(await w.doubles.take(r.run, [id], false)).toMatchObject({ ok: true })
      // Without that one nothing says that a copy is left.
      const again = await run({ 'C:\\a': { ...same, record: 9 }, 'C:\\b': { ...same, record: 10 }, 'Z:\\a': same }, [local('C'), net('Z')])
      again.w.disk['C:\\a']!.mark = again.w.disk['Z:\\a']!.mark = 'jeden'
      delete again.w.disk['C:\\b']
      expect(await again.w.doubles.take(again.r.run, [again.r.groups[0]!.files.find((f) => f.path === 'Z:\\a')!.id], false)).toMatchObject({ ok: false })
      expect(again.w.put).toEqual([])
    })
    it('files of this computer alone are not asked about once more', async () => {
      const { w, r } = await run({ 'C:\\a': { ...same, record: 9 }, 'C:\\b': { ...same, record: 10 } }, [local('C')])
      const before = w.calls.filter((c) => c.cmd === 'files.digest').length
      expect(await w.doubles.take(r.run, [r.groups[0]!.files[0]!.id], false)).toMatchObject({ ok: true })
      expect(w.calls.filter((c) => c.cmd === 'files.digest')).toHaveLength(before)
    })
  })

  it('what could not be read is said, and does not hide the rest', async () => {
    const r = await find(world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz', error: 'Brak dostępu.' } }))
    expect(r.groups.map(paths)).toEqual([['C:\\a', 'C:\\b']])
    expect(r.unread).toEqual([{ path: 'C:\\c', error: 'Brak dostępu.' }])
  })

  it('counts as compared only what was read: nothing read is not „no duplicates”', async () => {
    const r = await find(world({ 'C:\\a': { text: 'xyz', error: 'Brak dostępu.' }, 'C:\\b': { text: 'xyz', error: 'Brak dostępu.' } }))
    expect(r).toMatchObject({ compared: 0, unreadTotal: 2, left: { away: 4, owned: 1, cloud: 2, small: 3 } })
  })

  it('a file with another name elsewhere promises no space', async () => {
    const r = await find(world({ 'C:\\a': { text: 'xyz', otherNames: 1 }, 'C:\\b': { text: 'xyz', otherNames: 1 } }))
    expect(gainOf(r.groups[0]!)).toBe(0)
    const one = await find(world({ 'C:\\a': { text: 'xyz', otherNames: 1 }, 'C:\\b': { text: 'xyz' } }))
    expect(gainOf(one.groups[0]!)).toBe(5 * MB)
  })

  it('a file marked „nie ruszać” promises nothing: it stays, and with it there is no need for another one to stay', async () => {
    const both = await find(world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' } }, { keep: ['C:\\a', 'C:\\b'] }))
    expect(gainOf(both.groups[0]!)).toBe(0)
    const two = await find(world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz' } }, { keep: ['C:\\a', 'C:\\b'] }))
    expect(gainOf(two.groups[0]!)).toBe(5 * MB)
    const one = await find(world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz' } }, { keep: ['C:\\a'] }))
    expect(gainOf(one.groups[0]!)).toBe(10 * MB)
  })

  it('what was marked or unmarked after the search counts as it is now', async () => {
    const keep: string[] = ['C:\\Inne']
    const w = world({ 'C:\\Filmy\\x': { text: 'xyz' }, 'C:\\Filmy dwa\\x': { text: 'xyz' }, 'C:\\Inne\\x': { text: 'xyz' } }, { keep })
    const r = await find(w)
    keep.splice(0, 1, 'c:\\filmy')
    const g = (await w.doubles.last())!.groups[0]!
    expect(g.files.filter((f) => f.keep).map((f) => f.path)).toEqual(['C:\\Filmy\\x'])
    const id = (path: string): number => g.files.find((f) => f.path === path)!.id
    expect(await w.doubles.take(r.run, [id('C:\\Filmy\\x')], false)).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await w.doubles.take(r.run, [id('C:\\Inne\\x')], false)).toMatchObject({ ok: true })
    keep.push('C:\\')
    expect((await w.doubles.last())!.groups[0]!.files.every((f) => f.keep)).toBe(true)
  })

  it('a copy in a folder that went to the quarantine is gone, and the list of what is gone is read once', async () => {
    const w = world({ 'C:\\Stare\\x': { text: 'xyz' }, 'C:\\Stare dwa\\x': { text: 'xyz' }, 'C:\\b\\y': { text: 'xyz' } })
    await find(w)
    w.gone('c:\\stare')
    const before = w.asked()
    const r = (await w.doubles.last())!
    expect(r.groups[0]!.files.filter((f) => f.away).map((f) => f.path)).toEqual(['C:\\Stare\\x'])
    expect(w.asked() - before).toBe(1)
  })

  it('„Przerwij” ends the search without an answer', async () => {
    const w: ReturnType<typeof world> = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' } }, { during: (cmd) => void (cmd === 'files.measure' && w.doubles.stop()) })
    expect(await w.doubles.find({ scanIds: ['s'], minBytes: MB })).toMatchObject({ ok: false, code: 'przerwane' })
    expect(w.calls.some((c) => c.args.whole)).toBe(false)
    expect(await w.doubles.last()).toBeNull()
    expect(await w.doubles.progress()).toBeNull()
  })
})

describe('„Przerwij” while the files are being checked', () => {
  it('ends the counting in the helper too, and does not wait for a disk that is silent', async () => {
    let silent: ((r: unknown) => void) | null = null
    const w: ReturnType<typeof world> = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' } }, { hangs: (cmd) => (cmd === 'files.measure' ? new Promise((r) => (silent = r)) : null) })
    const search = w.doubles.find({ scanIds: ['s'], minBytes: MB })
    await vi.waitFor(() => expect(silent).not.toBeNull())
    const asked = w.calls.find((c) => c.cmd === 'files.measure')!.args
    expect(asked.measureId).toMatch(/^[0-9a-f]{32}$/)
    await w.doubles.stop()
    expect(await search).toMatchObject({ ok: false, code: 'przerwane' })
    expect(w.calls.filter((c) => c.cmd === 'files.measureStop').map((c) => c.args)).toEqual([{ measureId: asked.measureId }])
  })
})

/** Every part takes so long from now on. */
function eachPartTakes(ms: number): void {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += ms))
}
afterEach(() => void vi.restoreAllMocks())

describe('how much is read in one command', () => {
  const large = (n: number): Disk => Object.fromEntries(Array.from({ length: n }, (_, i) => [`C:\\${String(i).padStart(2, '0')}`, { text: `t${i >> 1}`, size: 1000 * MB }]))
  const sizes = async (ms: number, o: Parameters<typeof world>[1] = {}): Promise<number[]> => {
    eachPartTakes(ms)
    const w = world(large(24), o)
    expect((await find(w)).compared).toBeGreaterThan(0)
    return w.calls.filter((c) => c.cmd === 'files.digest' && c.args.whole).map((c) => (c.args.paths as string[]).length)
  }

  it('large files go several at once to a quick disk, up to 4 GB', async () => {
    expect(await sizes(1000)).toEqual([1, 2, 4, 4, 4, 4, 4, 1])
  })

  it('a slower disk gets 1 GB at a time, so „Przerwij” loses little', async () => {
    expect(await sizes(12_000)).toEqual(Array(24).fill(1))
  })

  it('after a part that failed they are smaller again', async () => {
    let n = 0
    expect((await sizes(1000, { fails: (c, a) => (c === 'files.digest' && a.whole && ++n === 3 ? 'Nie odpowiada.' : null) })).slice(0, 4)).toEqual([1, 2, 4, 2])
  })

  /** C: reads 1 GB in a second, D: `slowMs` of every megabyte. */
  const two = async (disk: Disk, slowMs: number): Promise<string[][]> => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const w = world(disk, {
      volumes: ['C', 'D'].map((letter) => ({ letter, serial: letter, kind: 'internal' as const })),
      during: (cmd, a) => {
        if (cmd === 'files.digest') for (const p of a.paths as string[]) now += a.whole ? ((disk[p]!.size ?? 0) / MB) * (p.startsWith('C') ? 1 : slowMs) : 0
      }
    })
    expect(await w.doubles.find({ scanIds: ['C', 'D'], minBytes: MB })).toMatchObject({ ok: true })
    return w.calls.filter((c) => c.cmd === 'files.digest' && c.args.whole).map((c) => c.args.paths as string[])
  }
  const some = (letter: string, n: number, size: number, text: string): Disk => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${letter}:\\${text}${i}`, { text, size: size * MB }]))

  it('a slow disk does not get the parts a quick one has earned', async () => {
    const asked = await two({ ...some('C', 12, 1000, 'a'), ...some('D', 4, 900, 'b') }, 100)
    expect(asked.map((p) => `${p[0]![0]}${p.length}`)).toEqual(['C1', 'C2', 'C4', 'C4', 'C1', 'D1', 'D1', 'D1', 'D1'])
  })

  it('a part with files of both reads no more than the slow one may', async () => {
    const both = { ...some('C', 4, 400, 'b'), ...some('D', 4, 400, 'b') }
    const asked = await two({ ...some('C', 12, 1000, 'a'), ...Object.fromEntries(Object.keys(both).sort((x, y) => (x.slice(1) < y.slice(1) ? -1 : 1)).map((k) => [k, both[k]!])) }, 100)
    const mixed = asked.filter((p) => p.some((x) => x.startsWith('D')))
    expect(mixed.some((p) => p.some((x) => x.startsWith('C')))).toBe(true)
    expect(Math.max(...mixed.map((p) => p.length))).toBe(2)
  })

  it('a little of a slow disk in a quick part says nothing about more of it', async () => {
    const asked = await two({ ...some('C', 2, 700, 'a'), ...some('D', 4, 200, 'b'), ...some('D', 6, 90, 'c'), ...some('D', 2, 400, 'd'), ...some('D', 2, 390, 'e'), ...some('D', 2, 380, 'f') }, 20)
    for (const p of asked) expect(p.reduce((sum, x) => sum + { a: 700, b: 200, c: 90, d: 400, e: 390, f: 380 }[x[3] as 'a']!, 0)).toBeLessThanOrEqual(1024)
  })
})

describe('what has been read is not lost', () => {
  const BIG = 600 * MB
  beforeEach(() => eachPartTakes(12_000))
  /** Two groups; every file is a part of its own. The larger one gives back more. */
  const two = (): Disk => ({ 'C:\\m1': { text: 'mala', size: BIG }, 'C:\\m2': { text: 'mala', size: BIG }, 'C:\\d1': { text: 'duza', size: 2 * BIG }, 'C:\\d2': { text: 'duza', size: 2 * BIG } })
  const whole = (w: ReturnType<typeof world>): string[] => w.calls.filter((c) => c.cmd === 'files.digest' && c.args.whole).flatMap((c) => c.args.paths as string[])

  it('a second search reads whole only what changed since the first', async () => {
    const w = world(two())
    const first = await find(w)
    expect(whole(w)).toHaveLength(4)
    w.calls.length = 0
    const second = await find(w)
    expect(whole(w)).toEqual([])
    expect(second.groups.map(paths)).toEqual(first.groups.map(paths))
    expect(second.run).toBe(first.run + 1)
    Object.assign(w.disk['C:\\m2']!, { stamp: 'inna', text: 'mowa' })
    expect((await find(w)).groups.map(paths)).toEqual([['C:\\d1', 'C:\\d2']])
    expect(whole(w)).toEqual(['C:\\m2'])
    // The seal is of now: with it the quarantine finds out what changed after the search.
    const r = await find(w)
    w.disk['C:\\d1']!.stamp = w.disk['C:\\d2']!.stamp = 'nowa'
    expect(await w.doubles.take(r.run, [r.groups[0]!.files[0]!.id], false)).toMatchObject({ ok: false, code: 'zmienione' })
  })

  it('a file on a network disk, which has no number of its own, is read each time', async () => {
    const w = world({ 'Z:\\a': { text: 'xyz', record: 0, seq: 0 }, 'Z:\\b': { text: 'xyz', record: 0, seq: 0 } }, { volumes: [{ letter: 'Z', serial: '', kind: 'network' }] })
    const go = async () => (await w.doubles.find({ scanIds: ['Z'], minBytes: MB })).ok
    expect([await go(), await go()]).toEqual([true, true])
    expect(whole(w)).toHaveLength(4)
  })

  it('a part that failed takes only its own files, in every phase', async () => {
    const reason = 'Program pomocniczy nie odpowiedział na czas.'
    const one = world(two(), { fails: (c, a) => (c === 'files.digest' && a.whole && (a.paths as string[]).includes('C:\\m1') ? reason : null) })
    const some = await find(one)
    expect(some.groups.map(paths)).toEqual([['C:\\d1', 'C:\\d2']])
    expect(some.unread).toEqual([{ path: 'C:\\m1', error: reason }])
    // The helper may still be reading it, and the next one would wait behind.
    expect(one.calls.filter((c) => c.cmd === 'files.digest.stop')).toHaveLength(1)
    const many: Disk = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`C:\\${String(i).padStart(3, '0')}`, { text: `t${i % 150}` }]))
    const w = world(many, { fails: (c, a) => (c === 'files.measure' && (a.paths as string[]).includes('C:\\299') ? 'Usługa nie odpowiedziała.' : null) })
    const r = await find(w)
    expect(r).toMatchObject({ unreadTotal: 100, compared: 200 })
    expect(r.unread[0]).toMatchObject({ error: 'Usługa nie odpowiedziała.' })
    expect(r.groups).toHaveLength(50)
  })

  it('a helper that stays silent is not asked a thousand times, and nothing compared is a failure with its reason', async () => {
    const w = world(Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`C:\\${i}`, { text: 'x' }])), { fails: (c) => (c === 'files.digest' ? 'Nie odpowiada.' : null) })
    expect(await w.doubles.find({ scanIds: ['s'], minBytes: MB })).toEqual({ ok: false, error: 'Nie odpowiada.' })
    expect(w.calls.filter((c) => c.cmd === 'files.digest').length).toBeLessThanOrEqual(2)
  })

  it('„Przerwij” leaves the groups already confirmed, the largest first, and says that the rest is not known', async () => {
    let left = 3
    const w: ReturnType<typeof world> = world(two(), { during: (cmd, a) => void (cmd === 'files.digest' && a.whole && --left === 0 && w.doubles.stop()) })
    const r = await find(w)
    expect(r.groups.map(paths)).toEqual([['C:\\d1', 'C:\\d2']])
    expect(r).toMatchObject({ unfinished: 1, compared: 3, unreadTotal: 0 })
    // What was read before counts in the next one, which therefore goes on from there.
    w.calls.length = 0
    const next = await find(w)
    expect(whole(w)).toEqual(['C:\\m2'])
    expect(next.groups).toHaveLength(2)
    expect(next.unfinished).toBeUndefined()
  })

  it('part of an answer never takes the place of a whole one about the same disks', async () => {
    const w: ReturnType<typeof world> = world(two())
    const r = await find(w)
    for (const f of Object.values(w.disk)) f.stamp = 'inna'
    const at = w.calls.push
    let left = 3
    w.calls.push = (...c) => {
      if (c[0]!.cmd === 'files.digest' && c[0]!.args.whole && --left === 0) void w.doubles.stop()
      return at.apply(w.calls, c)
    }
    expect(await w.doubles.find({ scanIds: ['s'], minBytes: MB })).toMatchObject({ ok: false, code: 'przerwane' })
    expect((await w.doubles.last())!.run).toBe(r.run)
  })

  it('the checking before the whole files are read has a number of its own', async () => {
    const w = world(Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`C:\\${i}`, { text: 'x' }])))
    const said: string[] = []
    w.doubles.onProgress((p) => p && said.push(`${p.phase} ${p.phase === 'sprawdzanie' ? `${p.done}/${p.total}` : ''}`.trim()))
    await find(w)
    expect(said.filter((s) => s.startsWith('sprawdzanie'))).toEqual(['sprawdzanie 0/450', 'sprawdzanie 200/450', 'sprawdzanie 400/450', 'sprawdzanie 450/450'])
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
    expect(await w.doubles.take(r.run, ids(r, 'C:\\b', 'C:\\c'), false)).toMatchObject({ ok: true })
    expect(w.put[0]!.map((i) => [i.path, i.stamp])).toEqual([['C:\\b', 'pieczec'], ['C:\\c', 'pieczec']])
    expect((await w.doubles.last())!.groups[0]!.files.map((f) => f.away)).toEqual([false, true, true])
  })

  it('names the copies whose original went away while they were moved', async () => {
    const w: ReturnType<typeof world> = world(three(), { during: (cmd) => void (cmd === 'put' && delete w.disk['C:\\a']) })
    const r = await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\b', 'C:\\c'), false)).toMatchObject({ ok: true, value: { lost: [{ path: 'C:\\b', why: expect.stringContaining('C:\\a') }, { path: 'C:\\c' }] } })
    const calm = world(three())
    const again = await find(calm)
    expect(await calm.doubles.take(again.run, ids(again, 'C:\\b'), false)).toMatchObject({ ok: true, value: { lost: [] } })
  })

  it('one always stays: also over two clicks', async () => {
    const w = world(three())
    const r = await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\a', 'C:\\b', 'C:\\c'), false)).toMatchObject({ ok: false, code: 'odmowa' })
    expect(w.put).toEqual([])
    await w.doubles.take(r.run, ids(r, 'C:\\a', 'C:\\b'), false)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\c'), false)).toMatchObject({ ok: false, code: 'odmowa' })
    expect(w.put).toHaveLength(1)
  })

  it('nothing goes when the one that stays has changed or is gone', async () => {
    for (const spoil of [(d: Disk) => void (d['C:\\a']!.stamp = 'inna'), (d: Disk) => void delete d['C:\\a']]) {
      const w = world(three())
      const r = await find(w)
      spoil(w.disk)
      expect(await w.doubles.take(r.run, ids(r, 'C:\\b', 'C:\\c'), false)).toMatchObject({ ok: false, code: 'zmienione' })
      expect(w.put).toEqual([])
    }
  })

  it('what nobody knows the place of after a „Nie” is no longer said to have moved', async () => {
    const w = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz' } }, { refuses: 'Nie.', nowhere: ['C:\\c'] })
    const r = await find(w)
    const ids = r.groups[0]!.files.filter((f) => f.path !== 'C:\\a').map((f) => f.id)
    const got = await w.doubles.take(r.run, ids, true)
    expect(got.ok && got.value.results.map((x) => [x.path, x.id, x.code])).toEqual([['C:\\b', 'q-C:\\b', undefined], ['C:\\c', undefined, 'nie-wiadomo']])
  })
  it('an answer to an older search, an unknown number and „nie ruszać” are refused', async () => {
    const w = world({ ...three(), 'C:\\swiete': { text: 'xyz' } })
    const r = await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\swiete'), false)).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await w.doubles.take(r.run, [999], false)).toMatchObject({ ok: false })
    await find(w)
    expect(await w.doubles.take(r.run, ids(r, 'C:\\b'), false)).toMatchObject({ ok: false, code: 'zmienione' })
    expect(w.put).toEqual([])
  })
})

describe('one bad group among many', () => {
  /** Groups 0..n-1, each of an original and a copy. */
  const groups = (n: number): Disk => Object.fromEntries(Array.from({ length: n }, (_, i) => [[`C:\\${i}\\oryginal`, { text: `t${i}` }], [`C:\\${i}\\kopia`, { text: `t${i}` }]]).flat())
  const copies = (r: Awaited<ReturnType<typeof find>>): number[] => r.groups.flatMap((g) => g.files).filter((f) => f.path.endsWith('kopia')).map((f) => f.id)

  it('stays with its reason, and the others go', async () => {
    const w = world(groups(300))
    const r = await find(w)
    w.disk['C:\\7\\oryginal']!.stamp = 'inna'
    delete w.disk['C:\\9\\oryginal']
    const got = await w.doubles.take(r.run, copies(r), false)
    if (!got.ok) throw new Error(got.error)
    expect(w.put[0]).toHaveLength(298)
    expect(got.value.results.filter((x) => x.id)).toHaveLength(298)
    expect(got.value.results.filter((x) => !x.id)).toEqual([7, 9].map((k) => ({ path: `C:\\${k}\\kopia`, code: 'zmienione', error: `Plik, który miał zostać, zmienił się albo zniknął: C:\\${k}\\oryginal.` })))
    expect(got.value.lost).toEqual([])
  })

  it('a check that failed keeps only the copies it was about, and a silent helper is not asked on and on', async () => {
    const w = world(groups(1000), { fails: (c, a) => (c === 'files.measure' && armed && (a.paths as string[]).includes('C:\\0\\oryginal') ? 'Usługa nie odpowiedziała.' : null) })
    let armed = false
    const r = await find(w)
    armed = true
    const got = await w.doubles.take(r.run, copies(r), false)
    if (!got.ok) throw new Error(got.error)
    const stayed = got.value.results.filter((x) => !x.id)
    expect(stayed).toHaveLength(200)
    expect(stayed[0]).toMatchObject({ error: expect.stringMatching(/^Nie udało się sprawdzić pliku, który miał zostać: C:.*Usługa nie odpowiedziała\.$/) })
    expect(w.put[0]).toHaveLength(800)
    let silent = false
    const s = world(groups(1000), { fails: (c) => (c === 'files.measure' && silent ? 'Usługa nie odpowiedziała.' : null) })
    const again = await find(s)
    silent = true
    s.calls.length = 0
    expect(await s.doubles.take(again.run, copies(again), false)).toMatchObject({ ok: false, error: expect.stringMatching(/Usługa nie odpowiedziała\. Nic nie zostało przeniesione\./) })
    expect(s.calls.length).toBeLessThanOrEqual(2)
    expect(s.put).toEqual([])
  })

  it('„nie ruszać” holds only the file it is on', async () => {
    const keep: string[] = []
    const w = world({ ...groups(2), 'C:\\0\\kopia 2': { text: 't0' } }, { keep })
    const r = await find(w)
    keep.push('C:\\0\\kopia')
    const ids = r.groups.flatMap((g) => g.files).filter((f) => !f.path.endsWith('oryginal')).map((f) => f.id)
    const got = await w.doubles.take(r.run, ids, true)
    expect(got).toMatchObject({ ok: true, value: { removed: { files: 2 } } })
    expect(w.put[0]!.map((i) => i.path).sort()).toEqual(['C:\\0\\kopia 2', 'C:\\1\\kopia'])
    expect(got.ok && got.value.results.filter((x) => !x.id)).toEqual([{ path: 'C:\\0\\kopia', code: 'odmowa', error: 'Oznaczony „nie ruszać”.' }])
  })

  it('of a network disk that no longer says which file it is, only that one stays', async () => {
    const w = world({ 'C:\\a': { text: 'x', record: 5 }, 'Z:\\a': { text: 'x', record: 0, seq: 0 }, 'C:\\b': { text: 'y', record: 6 }, 'Z:\\b': { text: 'y', record: 0, seq: 0 } }, { volumes: [{ letter: 'C', serial: 'C', kind: 'internal' }, { letter: 'Z', serial: '', kind: 'network' }] })
    const r = await w.doubles.find({ scanIds: ['C', 'Z'], minBytes: MB })
    if (!r.ok) throw new Error(r.error)
    w.disk['Z:\\a']!.mark = null
    const got = await w.doubles.take(r.value.run, r.value.groups.flatMap((g) => g.files).filter((f) => f.path.startsWith('Z')).map((f) => f.id), false)
    expect(w.put[0]!.map((i) => i.path)).toEqual(['Z:\\b'])
    expect(got.ok && got.value.results.find((x) => !x.id)).toEqual({ path: 'Z:\\a', code: 'odmowa', error: 'Nie wiadomo, czy Z:\\a i C:\\a to nie ten sam plik.' })
  })

  it('tells how far the check before the move is, and the search is not said to be going on', async () => {
    const w = world(groups(450))
    const r = await find(w)
    const said: unknown[] = []
    w.doubles.onProgress((p) => said.push(p && `${p.phase} ${p.done}/${p.total}`))
    await w.doubles.take(r.run, copies(r), false)
    expect(said.slice(0, said.indexOf(null) + 1)).toEqual(['zostaja 0/450', 'zostaja 200/450', 'zostaja 400/450', 'zostaja 450/450', null])
  })
})

describe('duplicates when the service ends in the middle of their part', () => {
  const four = Object.fromEntries(['a', 'b', 'c', 'd'].map((n) => [`C:\\${n}`, { text: 'xyz' }]))
  let dir = ''
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  /** The quarantine of the window as it is, over a service that takes one copy and ends. */
  const over = (readable: boolean) => {
    dir = mkdtempSync(join(tmpdir(), 'rs-doubles-'))
    const lying: QuarantineItem[] = []
    const asked: unknown[] = []
    const service = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
      if (cmd === 'q.list') return readable ? { re: 1, ok: true, items: lying, total: lying.length, version: 1, gaps: [] } : { re: 1, ok: false, code: 'blad', error: 'Usługa pomocnika nie działa.' }
      if (cmd === 'q.put') {
        const { path, bytes, files } = (args.items as PutItem[])[0]!
        lying.push({ id: 'q1', path, dir: false, bytes, files, movedAt: Date.now(), expired: false, reason: '' })
        return { re: 1, ok: false, code: 'blad', error: 'Usługa pomocnika przerwała połączenie.' }
      }
      if (cmd === 'q.ticket') asked.push(args.ids)
      return { re: 1, ok: true, entries: [], total: 0 }
    }
    const bin = createBin({ link: { service, consent: async () => ({ re: 1, ok: true }), agent: async () => ({ re: 1, ok: true, items: [], total: 0, version: 1, gaps: [], volumes: [], silent: [] }) }, books: createNetBooks({ journal: join(dir, 'j.json'), bins: join(dir, 'b.json'), purges: join(dir, 'p.json'), moves: join(dir, 'm.json'), log: () => undefined }), engine: { items: async () => [], bin: async () => undefined } as never, settings: () => ({ keep: [] }), awake: (w) => w(), log: () => undefined })
    return { w: world({ ...four }, { together: bin.together }), lying, asked, bin }
  }
  const copies = (r: { groups: { files: { id: number; path: string }[] }[] }) => r.groups[0]!.files.filter((f) => f.path !== 'C:\\a').map((f) => f.id)

  it('the one that went is told as moved, and is not removed for good without the word of the service', async () => {
    for (const forGood of [false, true]) {
      const { w, lying, asked } = over(true)
      const r = await find(w)
      const got = await w.doubles.take(r.run, copies(r), forGood)
      const broke = { code: 'blad', error: 'Usługa pomocnika przerwała połączenie.' }
      expect(lying.map((q) => q.path)).toEqual(['C:\\b'])
      expect(got).toMatchObject({ ok: true, value: { results: [{ path: 'C:\\b', id: 'q1', ...(forGood && { code: 'zostalo' }) }, { path: 'C:\\c', ...broke }, { path: 'C:\\d', ...broke }], lost: [], notRemoved: null } })
      expect(got.ok && got.value.removed).toEqual(forGood ? { files: 0, bytes: 0, places: 0 } : null)
      expect(asked).toEqual([])
    }
  })
  it('without a list of the quarantine none of them is told as moved or left', async () => {
    const { w, bin } = over(false)
    const r = await find(w)
    const work = w.doubles.take(r.run, copies(r), false)
    await vi.waitFor(() => expect(bin.busy()).not.toBeNull())
    setTimeout(() => void bin.stop(), 50)
    const got = await work
    expect(got.ok && got.value.results.map((x) => [x.id, x.code])).toEqual([[undefined, 'nie-wiadomo'], [undefined, 'nie-wiadomo'], [undefined, 'nie-wiadomo']])
  })
})

describe('duplicates removed for good', () => {
  const three = { 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz' } }
  const others = (r: { groups: { files: { id: number; path: string }[] }[] }, ...want: string[]): number[] => r.groups.flatMap((g) => g.files).filter((f) => want.includes(f.path)).map((f) => f.id)

  it('go through the quarantine and away, and the one that stays is checked in between', async () => {
    const w = world({ ...three })
    const r = await find(w)
    w.calls.length = 0
    expect(await w.doubles.take(r.run, others(r, 'C:\\b', 'C:\\c'), true)).toMatchObject({ ok: true, value: { removed: { files: 2, bytes: 10 * MB }, notRemoved: null, lost: [] } })
    expect(w.erased).toEqual([['C:\\b', 'C:\\c']])
    expect(w.calls.filter((c) => c.cmd === 'files.measure')).toHaveLength(2)
  })

  it('a copy that may be the only one now is never removed for good', async () => {
    const disk: Disk = { ...three, 'C:\\p': { text: 'q' }, 'C:\\q': { text: 'q' } }
    const w = world(disk, { during: (cmd) => void (cmd === 'put' && delete disk['C:\\a']) })
    const r = await find(w)
    const got = await w.doubles.take(r.run, others(r, 'C:\\b', 'C:\\c', 'C:\\q'), true)
    expect(got).toMatchObject({ ok: true, value: { removed: { files: 1 }, lost: [{ path: 'C:\\b' }, { path: 'C:\\c' }] } })
    expect(w.erased).toEqual([['C:\\q']])
  })

  it('what nobody answered about waits in the quarantine, and what could not be removed is named', async () => {
    const w = world({ ...three }, { waits: 'Nikt nie odpowiedział.' })
    const r = await find(w)
    expect(await w.doubles.take(r.run, others(r, 'C:\\b'), true)).toMatchObject({ ok: true, value: { removed: null, notRemoved: 'Nikt nie odpowiedział.', waiting: [{ id: 'q-C:\\b', path: 'C:\\b' }] } })
    // One that Windows was not asked about says why it lies there still.
    const held = { id: 'q-C:\\c', path: 'C:\\c', error: 'Pomocnik przerwał pracę. Leży w kwarantannie.' }
    const two = world({ 'C:\\a': { text: 'xyz' }, 'C:\\b': { text: 'xyz' }, 'C:\\c': { text: 'xyz' } }, { waits: 'Nikt nie odpowiedział.', held: [held] })
    const twice = await find(two)
    const got = await two.doubles.take(twice.run, others(twice, 'C:\\b', 'C:\\c'), true)
    expect(got.ok && [got.value.waiting?.map((q) => q.id), got.value.results.map((x) => [x.id, x.code, x.error])]).toEqual([['q-C:\\b'], [['q-C:\\b', undefined, undefined], [held.id, 'zostalo', held.error]]])
    const b = world({ ...three }, { breaks: 'Część plików jest już usunięta trwale.' })
    expect(await b.doubles.take((await find(b)).run, others((await b.doubles.last())!, 'C:\\b'), true)).toMatchObject({ ok: true, value: { removed: null, code: 'czesciowo', unsure: true } })
    const k = world({ ...three }, { keeps: 'C:\\b' })
    const again = await find(k)
    expect(await k.doubles.take(again.run, others(again, 'C:\\b', 'C:\\c'), true)).toMatchObject({ ok: true, value: { removed: { files: 1 }, notRemoved: null, results: [{ path: 'C:\\b', id: 'q-C:\\b', code: 'zostalo', error: 'Plik jest używany.' }, { path: 'C:\\c', id: 'q-C:\\c' }] } })
  })

  it('without the consent it says where the files are, and a damaged list stops it before anything moves', async () => {
    const w = world({ ...three }, { refuses: 'Nie. Pliki wróciły na swoje miejsce.' })
    const r = await find(w)
    expect(await w.doubles.take(r.run, others(r, 'C:\\b'), true)).toMatchObject({ ok: true, value: { removed: null, notRemoved: 'Nie. Pliki wróciły na swoje miejsce.' } })
    const damaged = world({ ...three }, { damaged: true })
    const again = await find(damaged)
    expect(await damaged.doubles.take(again.run, others(again, 'C:\\b'), true)).toMatchObject({ ok: false, code: 'odmowa' })
    expect(damaged.put).toEqual([])
    expect(await damaged.doubles.take(again.run, others(again, 'C:\\b'), false)).toMatchObject({ ok: true, value: { removed: null, notRemoved: null } })
    expect(damaged.erased).toEqual([])
  })
})
