/** One quarantine over two kinds of disks (docs/kontrakty.md 10): the service keeps this computer's, the agent the network ones. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, QuarantineItem } from '@shared/quarantine'
import { onNetwork } from '@shared/net'
import { createBin } from '../../src/main/quarantine'
import { createNetBooks } from '../../src/main/quarantine/netBooks'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan, type TestDir } from '../helpers/rsscan'

const MB = 1024 * 1024
const LOCAL = '11111111-2222-3333-4444-555555555555'
const FAR = '66666666-7777-8888-9999-000000000000'
const SHARE = '\\\\serwer\\dane'
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-net-'))))
afterEach(() => {
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})
const real = setTimeout
/** What waits for minutes, without waiting for them. The files are written in their own time, so each second leaves them a moment. */
const late = async <T>(work: Promise<T>, step = (): number => 1000): Promise<T> => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  let over = false
  const end = work.finally(() => (over = true))
  while (!over) {
    await vi.advanceTimersByTimeAsync(step())
    await new Promise((done) => real(done, 5))
  }
  vi.useRealTimers()
  return end
}
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o })
const no = (code: string, error: string, o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: false, code, error, ...o }) as HelperReply
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

interface Options {
  /** What a command answers in place of the ordinary reply. */
  says?: Partial<Record<string, (args: Record<string, unknown>) => HelperReply | null>>
  consent?: (ticketId: string) => HelperReply | null | Promise<HelperReply | null>
  journal?: JournalEntry[]
  volumes?: unknown[]
  silent?: unknown[]
  /** „Nie ruszać”. */
  keep?: string[]
  /** What lies on C:. */
  tree?: TestDir
}
const journalOf = async (b: ReturnType<typeof computer>['b']) => {
  const r = await b.journal({ offset: 0, limit: 10 })
  return r.ok ? r.value.rows.map((e) => [e.what, e.path, e.ok]) : []
}
/** A row of `volumes` for a network letter. */
const letter = (l: string, share: string | null = SHARE, own: boolean | null = false, ownFolder: string | null = null) => ({ letter: l, path: `${l}:\\`, label: share ?? '', kind: 'network', share, own, ownFolder })

function computer(o: Options = {}) {
  const engine = new ScanEngine(join(dir, 'scans'))
  const scan = (id: string, bytes: Uint8Array): void => {
    const file = join(dir, `${id}.rss`)
    writeFileSync(file, bytes)
    engine.take(id, file)
  }
  scan(LOCAL, buildScan({ tree: o.tree ?? { d: MB } }))
  scan(FAR, buildScan({ tree: { film: { 'a.mkv': { alloc: 5 * MB, mtime: 1_700_000_000 }, 'b.mkv': 3 * MB } }, header: { source: 'walk', volume: { letter: 'Z', path: 'Z:\\', label: SHARE, fs: 'EXT4', serial: '', kind: 'network', system: false } } }))
  const calls: [string, Record<string, unknown>][] = []
  let near: QuarantineItem[] = []
  let far: QuarantineItem[] = []
  let n = 0
  const journal = o.journal ?? []
  const sum = (items: QuarantineItem[]) => ({ files: items.reduce((a, q) => a + q.files, 0), bytes: items.reduce((a, q) => a + q.bytes, 0), paths: items.map((q) => q.path) })
  const take = (into: QuarantineItem[], prefix: string, args: Record<string, unknown>): HelperReply =>
    ok({
      results: (args.items as PutItem[]).map((i) => {
        const id = `${prefix}${++n}`
        into.push({ id, path: i.path, dir: false, bytes: i.bytes, files: i.files, movedAt: Date.now() + n, expired: false, reason: String(args.reason), ...(prefix === 'siec-' && { share: SHARE }) })
        return { path: i.path, id }
      })
    })
  let long = 2
  const page = (all: QuarantineItem[], args: Record<string, unknown>): HelperReply => ok({ items: all.slice(args.offset as number, (args.offset as number) + long), total: all.length, version: 1, gaps: [] })
  const service = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    calls.push([cmd, args])
    const own = o.says?.[cmd]?.(args)
    if (own) return own
    if (cmd === 'q.list') return page(near, args)
    if (cmd === 'journal.list') return ok({ entries: journal.slice(args.offset as number, (args.offset as number) + (args.limit as number)), total: journal.length })
    if (cmd === 'q.put') return take(near, 'q', args)
    if (cmd === 'q.restore') {
      const back = near.filter((q) => (args.ids as string[]).includes(q.id))
      near = near.filter((q) => !back.includes(q))
      return ok({ results: back.map((q) => ({ id: q.id, path: q.path })) })
    }
    if (cmd === 'q.ticket') return ok({ ticketId: 'usługa', summary: 'Usunięcie na stałe z tego komputera', ...sum(near.filter((q) => (args.ids as string[]).includes(q.id))) })
    if (cmd === 'net.ticket') return ok({ ticketId: 'sieć', summary: 'Usunięcie na stałe z dysku sieciowego' })
    return no('nieznane', cmd)
  }
  const agent = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    calls.push([cmd, args])
    const own = o.says?.[cmd]?.(args)
    if (own) return own
    if (cmd === 'net.list') return page(far, args)
    if (cmd === 'net.put') return take(far, 'siec-', args)
    if (cmd === 'net.restore') {
      const back = far.filter((q) => (args.ids as string[]).includes(q.id))
      far = far.filter((q) => !back.includes(q))
      return ok({ results: back.map((q) => ({ id: q.id, path: q.path })) })
    }
    if (cmd === 'net.weigh') return ((ids) => ok({ ...sum(far.filter((q) => ids.has(q.id))), proof: 'skrót' }))(new Set(args.ids as string[]))
    if (cmd === 'net.purge') {
      const ids = new Set(args.ids as string[])
      const mine = far.filter((q) => ids.has(q.id))
      far = far.filter((q) => !ids.has(q.id))
      const { files, bytes } = sum(mine)
      return ok({ files, bytes, results: mine.map((q) => ({ id: q.id })) })
    }
    if (cmd === 'volumes') return ok({ volumes: o.volumes ?? [letter('Z')], silent: o.silent ?? [] })
    return no('nieznane', cmd)
  }
  const consent = async (ticketId: string): Promise<HelperReply> => {
    calls.push([`zgoda ${ticketId}`, {}])
    const own = await o.consent?.(ticketId)
    if (own) return own
    if (ticketId === 'usługa') near = []
    return ok()
  }
  const files = { journal: join(dir, 'net-journal.json'), bins: join(dir, 'net-bins.json'), purges: join(dir, 'net-purges.json'), moves: join(dir, 'net-moves.json') }
  const make = () => createBin({ link: { service, agent, consent }, books: createNetBooks({ ...files, log: () => undefined }), engine: later(engine), settings: () => ({ keep: o.keep ?? [], problem: undefined }), awake: (work) => work(), log: () => undefined })
  const node = (path: string): number => engine.places([path])[0]!.node
  const b = make()
  return {
    b,
    again: make,
    moved: () => b.moved(),
    far: () => far,
    near: () => near,
    /** So many of the first ones on this computer go for good: rs-admin writes each down, and what it has no time to, the service before its next list. */
    purged: (n: number) => {
      journal.unshift(...near.slice(0, n).map((q): JournalEntry => ({ id: `u-${q.id}`, at: Date.now(), what: 'usuniecie', summary: '', path: q.path, files: q.files, bytes: q.bytes, ok: true, undo: null, item: q.id })))
      near = near.slice(n)
    },
    /** How many things one answer about the list holds. */
    pages: (n: number) => void (long = n),
    /** Every write of the journal leaves another file in its place. */
    countWrites: () => {
      const seen = new Set<number>()
      const timer = setInterval(() => existsSync(files.journal) && seen.add(statSync(files.journal).ino), 1)
      return () => (clearInterval(timer), seen.size)
    },
    engine,
    calls,
    node,
    files,
    lying: () => [...near, ...far].map((q) => q.path),
    ids: () => [...near, ...far].map((q) => q.id),
    lie: (items: QuarantineItem[]) => {
      near = items.filter((i) => !onNetwork(i.id))
      far = items.filter((i) => onNetwork(i.id))
    },
    names: () => calls.map(([c]) => c),
    /** Commands that change something. */
    acts: () => calls.map(([c]) => c).filter((c) => /put|restore|purge|zgoda|ticket|weigh/.test(c)),
    /** What the first such command was given. */
    given: (cmd: string) => calls.find(([c]) => c === cmd)?.[1] ?? {},
    bins: () => JSON.parse(readFileSync(files.bins, 'utf8')) as unknown
  }
}
const item = (id: string, path: string, movedAt: number, o: Partial<QuarantineItem> = {}): QuarantineItem => ({ id, path, dir: false, bytes: MB, files: 1, movedAt, expired: false, reason: '', ...(onNetwork(id) && { share: SHARE }), ...o })
const both = () => [item('q1', 'C:\\d', 10), item('siec-1', 'Z:\\film\\a.mkv', 20, { bytes: 5 * MB })]

describe('where a thing goes', () => {
  it('from a network disk to the agent, without the numbers of records and with the date of a single file', async () => {
    const t = computer()
    expect(await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])).toMatchObject({ ok: true, value: [{ path: 'Z:\\film\\a.mkv', id: 'siec-1' }] })
    expect(t.acts()).toEqual(['net.put'])
    expect(t.given('net.put')).toEqual({ items: [{ path: 'Z:\\film\\a.mkv', record: 0, seq: 0, bytes: 5 * MB, files: 1, mtime: 1_700_000_000_000 }], reason: 'Usunięte z ekranu „Dysk”', keep: [] })
    expect(t.engine.row(FAR, t.node('Z:\\film\\a.mkv')).inBin).toBe(true)
    // A folder has no date to be known by: whoever writes into it changes it.
    const f = computer()
    await f.b.put(FAR, [f.node('Z:\\film')])
    expect((f.given('net.put').items as PutItem[])[0]).toEqual({ path: 'Z:\\film', record: 0, seq: 0, bytes: 8 * MB, files: 2 })
  })
  it('from a disk of this computer still to the service', async () => {
    const t = computer()
    await t.b.put(LOCAL, [t.node('C:\\d')])
    expect(t.acts()).toEqual(['q.put'])
    expect((t.calls[0]![1].items as PutItem[])[0]).toEqual({ path: 'C:\\d', record: 1, seq: 1, bytes: MB, files: 1 })
  })
  it('measured things of both kinds in one go, and one side that does not answer does not stop the other', async () => {
    const items: PutItem[] = [
      { path: 'Z:\\film\\a.mkv', record: 0, seq: 0, bytes: 1, files: 1, stamp: 's' },
      { path: 'C:\\d', record: 5, seq: 1, bytes: 1, files: 1, stamp: 's' }
    ]
    const t = computer()
    expect(await t.b.putMeasured(items, 'Duplikat')).toMatchObject({ ok: true, value: [{ path: 'C:\\d', id: 'q1' }, { path: 'Z:\\film\\a.mkv', id: 'siec-2' }] })
    const down = computer({ says: { 'q.put': () => no('brak', 'Pomocnik nie jest zainstalowany.') } })
    expect(await down.b.putMeasured(items, 'Duplikat')).toMatchObject({ ok: true, value: [{ path: 'C:\\d', code: 'brak', error: 'Pomocnik nie jest zainstalowany.' }, { path: 'Z:\\film\\a.mkv', id: 'siec-1' }] })
    const alone = computer({ says: { 'q.put': () => no('brak', 'Pomocnik nie jest zainstalowany.') } })
    expect(await alone.b.putMeasured(items.slice(1), 'Duplikat')).toMatchObject({ ok: false, code: 'brak' })
  })
  it('a scan older than the thing: a plain sentence and nothing moved', async () => {
    const t = computer({ says: { 'net.put': (a) => ok({ results: (a.items as PutItem[]).map((i) => ({ path: i.path, code: 'zmienione', error: 'mtime' })) }) } })
    expect(await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])).toMatchObject({ ok: true, value: [{ code: 'zmienione', error: 'Od skanu coś się tu zmieniło, więc zostaje na swoim miejscu. Zeskanuj ten dysk jeszcze raz.' }] })
  })
})

describe('one list', () => {
  it('has the things of both, the newest first, read page by page', async () => {
    const t = computer()
    t.lie([item('q1', 'C:\\1', 10), item('q2', 'C:\\2', 30), item('q3', 'C:\\3', 50), item('siec-1', 'Z:\\1', 20), item('siec-2', 'Z:\\2', 40), item('siec-3', 'Z:\\3', 60)])
    const r = await t.b.list()
    expect(r.ok && r.value.items.map((i) => i.id)).toEqual(['siec-3', 'q3', 'siec-2', 'q2', 'siec-1', 'q1'])
    expect(r.ok && r.value.gaps).toEqual([])
  })
  it('without the helper shows what lies on network disks and says that the rest is not known', async () => {
    const t = computer({ says: { 'q.list': () => no('brak', 'Pomocnik nie jest zainstalowany.') } })
    t.lie(both())
    const r = await t.b.list()
    expect(r.ok && r.value.items.map((i) => i.id)).toEqual(['siec-1'])
    expect(r.ok && r.value.gaps).toEqual(['Nie wiadomo, co leży w kwarantannie na dyskach tego komputera. Pomocnik nie jest zainstalowany.'])
    // With nothing else to show it stays an error, as it always was.
    t.lie([])
    expect(await t.b.list()).toMatchObject({ ok: false, code: 'brak', error: 'Pomocnik nie jest zainstalowany.' })
  })
  it('when network disks cannot be read shows this computer’s and says so', async () => {
    const t = computer({ says: { 'net.list': () => no('blad', 'Program pomocniczy nie odpowiedział na czas.') } })
    t.lie(both())
    const r = await t.b.list()
    expect(r.ok && r.value.items.map((i) => i.id)).toEqual(['q1'])
    expect(r.ok && r.value.gaps).toEqual(['Nie wiadomo, co leży w kwarantannie na dyskach sieciowych. Program pomocniczy nie odpowiedział na czas.'])
  })
  it('moving on one side does not wait for the other to be read', async () => {
    const t = computer()
    await t.b.list()
    t.calls.length = 0
    await t.b.put(LOCAL, [t.node('C:\\d')])
    expect(t.names()).toEqual(['q.put', 'q.list', 'journal.list'])
  })
})

describe('back to its place', () => {
  it('asks each side about its own', async () => {
    const t = computer()
    t.lie(both())
    await t.b.list()
    expect(await t.b.restore(['q1', 'siec-1'])).toMatchObject({ ok: true, value: [{ id: 'q1' }, { id: 'siec-1', path: 'Z:\\film\\a.mkv' }] })
    expect(t.calls.filter(([c]) => /restore/.test(c))).toEqual([['q.restore', { ids: ['q1'] }], ['net.restore', { ids: ['siec-1'] }]])
    expect(t.lying()).toEqual([])
  })
  it('a thing of a network disk goes only where the person was told', async () => {
    const t = computer()
    t.lie([...both(), item('siec-2', 'Z:\\film\\b.mkv', 30)])
    await t.b.restore(['siec-2', 'q1', 'siec-1'], ['Z:\\film\\b.mkv', null, null])
    expect(t.given('net.restore')).toEqual({ ids: ['siec-2', 'siec-1'], expect: ['Z:\\film\\b.mkv', null] })
    // What comes back by itself comes back to where it was taken from.
    const no2 = computer({ consent: () => no('zgoda', 'Nie wyrażono zgody.') })
    await no2.b.erase(FAR, [no2.node('Z:\\film\\a.mkv')], { files: 1, bytes: 5 * MB })
    expect(no2.given('net.restore')).toEqual({ ids: ['siec-1'], expect: ['Z:\\film\\a.mkv'] })
  })
})

describe('removal for good', () => {
  it('of things on a network disk: weighed, consented to, and only then removed', async () => {
    const t = computer()
    t.lie(both())
    await t.b.list()
    expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })).toEqual({ ok: true, value: { files: 1, bytes: 5 * MB, left: [] } })
    expect(t.acts()).toEqual(['net.weigh', 'net.ticket', 'zgoda sieć', 'net.purge'])
    expect(t.calls.find(([c]) => c === 'net.ticket')![1]).toEqual({ count: 1, files: 1, bytes: 5 * MB, paths: ['Z:\\film\\a.mkv'], proof: 'skrót' })
    expect(t.calls.find(([c]) => c === 'net.purge')![1]).toEqual({ ticketId: 'sieć', ids: ['siec-1'] })
    expect(t.lying()).toEqual(['C:\\d'])
  })
  it('of both kinds is one operation with two questions, and tells so before the first', async () => {
    const t = computer()
    t.lie(both())
    await t.b.list()
    const told: (string | undefined)[] = []
    t.b.onProgress((p) => p?.what === 'zgoda' && told.push(p.note))
    expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })).toEqual({ ok: true, value: { files: 2, bytes: 6 * MB, left: [] } })
    // The consent for the network only writes an answer down, so a „Nie” to either question leaves everything.
    expect(t.acts()).toEqual(['q.ticket', 'net.weigh', 'net.ticket', 'zgoda sieć', 'zgoda usługa', 'net.purge'])
    expect(told[0]).toContain('zapyta dwa razy')
    expect(t.lying()).toEqual([])
  })
  it('takes nothing when the numbers are not those of the button', async () => {
    const t = computer()
    t.lie(both())
    // The agent weighs what lies on the disk, whatever the list said of it, so the refusal tells what there is now.
    expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB - 1 })).toEqual({ ok: false, code: 'zmienione', error: 'Na dysku jest teraz co innego, niż pokazywała lista: 2\u00a0pliki, 6,0\u00a0MB. Nic nie zostało usunięte.', now: { files: 2, bytes: 6 * MB }, left: [] })
    expect(t.acts()).toEqual(['q.ticket', 'net.weigh'])
  })
  it('takes nothing after a „Nie” to the first or to the second question', async () => {
    for (const which of ['sieć', 'usługa']) {
      const t = computer({ consent: (id) => (id === which ? no('zgoda', 'Nie wyrażono zgody w oknie Windowsa, więc nic nie zostało usunięte.') : null) })
      t.lie(both())
      expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })).toMatchObject({ ok: false, code: 'zgoda' })
      expect(t.names()).not.toContain('net.purge')
      expect(t.lying()).toHaveLength(2)
    }
  })
  it('says what went when the network broke off after this computer’s part', async () => {
    const t = computer({ says: { 'net.purge': () => no('blad', 'Serwer przestał odpowiadać.', { files: 0, bytes: 0, results: [{ id: 'siec-1', code: 'blad', error: 'Serwer przestał odpowiadać.' }] }) } })
    t.lie(both())
    await t.b.list()
    const r = await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })
    expect(r).toMatchObject({ ok: false, code: 'czesciowo' })
    expect(!r.ok && r.error).toBe('Z dysków tego komputera usunięto trwale: 1\u00a0plik, 1,0\u00a0MB. Z dysku sieciowego nic nie zniknęło. Serwer przestał odpowiadać.')
    // The agent itself did not answer: nobody knows, and nobody guesses.
    const lost = computer({ says: { 'net.purge': () => no('blad', 'Program pomocniczy nie odpowiedział na czas.') } })
    lost.lie(both())
    const l = await lost.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect(!l.ok && l.error).toBe('Nie wiadomo, ile zniknęło z dysku sieciowego. Sprawdź to na ekranie „Kwarantanna”. Program pomocniczy nie odpowiedział na czas.')
  })
  it('„Usuń trwale” from a scan brings the thing back when the consent is refused', async () => {
    const t = computer({ consent: () => no('zgoda', 'Nie wyrażono zgody.') })
    expect(await t.b.erase(FAR, [t.node('Z:\\film\\a.mkv')], { files: 1, bytes: 5 * MB })).toEqual({ ok: false, code: 'zgoda', error: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.' })
    expect(t.acts()).toEqual(['net.put', 'net.weigh', 'net.ticket', 'zgoda sieć', 'net.restore'])
    expect(t.lying()).toEqual([])
    expect(t.engine.row(FAR, t.node('Z:\\film\\a.mkv'))).toMatchObject({ inBin: false, gone: false })
  })
  it('never calls removed what a silent disk only does not show', async () => {
    let silent = false
    const t = computer({
      says: {
        'net.purge': () => ((silent = true), no('blad', 'Program pomocniczy nie odpowiedział na czas.')),
        'net.list': () => (silent ? ok({ items: [], total: 0, version: 2, gaps: ['Dysk Z: (\\\\serwer\\dane) nie odpowiada.'] }) : null)
      }
    })
    const r = await t.b.erase(FAR, [t.node('Z:\\film\\a.mkv')], { files: 1, bytes: 5 * MB })
    expect(r).toMatchObject({ ok: false })
    expect(!r.ok && r.error).toContain('Nie wiadomo, czy coś zostało usunięte.')
    expect(t.names()).not.toContain('net.restore')
  })
  it('„Przerwij” before the questions leaves everything', async () => {
    const t = computer({ says: { 'net.weigh': () => (void t.b.stop(), null) } })
    t.lie(both())
    expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.names().some((c) => c.startsWith('zgoda'))).toBe(false)
  })
})

describe('the journal of network disks', () => {
  const entry = (id: string, at: number): JournalEntry => ({ id, at, what: 'przywrocenie', summary: id, path: null, files: 1, bytes: 1, ok: true, undo: null })
  const rows = async (t: ReturnType<typeof computer>, offset = 0, limit = 100) => {
    const r = await t.b.journal({ offset, limit })
    if (!r.ok) throw new Error(r.error)
    return r.value
  }
  it('says that nobody knows how much came back when nothing tells of the thing, and not 0 (K1)', async () => {
    const t = computer({ says: { 'net.restore': (a) => ok({ results: (a.ids as string[]).map((id) => ({ id, path: `Z:\\film\\${id}.mkv` })) }) } })
    await t.b.restore(['siec-9'])
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await t.b.restore(['siec-1'])
    const back = (await rows(t)).rows.filter((e) => e.what === 'przywrocenie')
    expect(new Map(back.map((e) => [e.path, [e.bytes, e.unsized]]))).toEqual(new Map([['Z:\\film\\siec-9.mkv', [0, true]], ['Z:\\film\\siec-1.mkv', [5 * MB, undefined]]]))
  })
  it('writes down each move, return and removal, and keeps it after a new start', async () => {
    const t = computer()
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await t.b.restore(['siec-1'])
    await t.b.put(FAR, [t.node('Z:\\film\\b.mkv')])
    await t.b.purge(['siec-2'], { files: 1, bytes: 3 * MB })
    const all = (await rows(t)).rows
    expect(all.map((e) => [e.what, e.path, e.bytes, e.undo?.id])).toEqual([
      ['usuniecie', 'Z:\\film\\b.mkv', 3 * MB, undefined],
      ['przeniesienie', 'Z:\\film\\b.mkv', 3 * MB, 'siec-2'],
      ['przywrocenie', 'Z:\\film\\a.mkv', 5 * MB, undefined],
      ['przeniesienie', 'Z:\\film\\a.mkv', 5 * MB, 'siec-1']
    ])
    expect(all[1]!.summary).toBe('Przeniesiono do kwarantanny: b.mkv')
    expect((await t.again().journal({ offset: 0, limit: 100 }))).toMatchObject({ ok: true, value: { total: 4 } })
    // Removed for good: a scan from before says so, also after a new start.
    expect(t.engine.row(FAR, t.node('Z:\\film\\b.mkv'))).toMatchObject({ gone: true, inBin: false })
    t.engine.bin([])
    await t.again().list()
    expect(t.engine.row(FAR, t.node('Z:\\film\\b.mkv')).gone).toBe(true)
  })
  it('makes one journal with that of the service, in pages that neither repeat nor lose an entry', async () => {
    const now = Date.now()
    const t = computer({ journal: Array.from({ length: 30 }, (_, k) => entry(`u${k}`, now + 100_000 - k * 1000)) })
    writeFileSync(t.files.journal, JSON.stringify(Array.from({ length: 13 }, (_, k) => entry(`s${k}`, now + 99_500 - k * 2500))))
    const b = t.again()
    const all: JournalEntry[] = []
    for (let at = 0; ; at += 7) {
      const r = await b.journal({ offset: at, limit: 7 })
      if (!r.ok) throw new Error(r.error)
      expect(r.value.total).toBe(43)
      all.push(...r.value.rows)
      if (at + 7 >= r.value.total) break
    }
    expect(all).toHaveLength(43)
    expect(new Set(all.map((e) => e.id)).size).toBe(43)
    expect(all.map((e) => e.at)).toEqual([...all].map((e) => e.at).sort((a, z) => z - a))
  })
  it('without the helper shows its own part and says that it is a part', async () => {
    const t = computer({ says: { 'journal.list': () => no('brak', 'Pomocnik nie jest zainstalowany.') } })
    expect(await t.b.journal({ offset: 0, limit: 10 })).toMatchObject({ ok: false, error: 'Pomocnik nie jest zainstalowany.' })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    expect(await rows(t)).toMatchObject({ total: 1, gap: 'Brakuje wpisów o dyskach tego komputera i o zmianach w systemie. Pomocnik nie jest zainstalowany.' })
  })
  /** The agent takes the thing, and the program ends before its answer. */
  const cut = (o: Options = {}) => {
    const t: ReturnType<typeof computer> = computer({ ...o, says: { 'net.put': (a) => (t.lie((a.items as PutItem[]).map((i) => item('siec-9', i.path, Date.now(), { bytes: i.bytes }))), no('blad', 'Program pomocniczy nie odpowiedział na czas.')), ...o.says } })
    return t
  }
  it('gets an entry for a move of its own whose end it did not see', async () => {
    const t = cut({ says: { 'q.list': () => null } })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    const again = t.again()
    const r = await again.list()
    expect(r.ok && r.value.items).toMatchObject([{ id: 'siec-9' }])
    expect(r.ok && r.value.items[0]).not.toHaveProperty('foreign')
    expect((await rows({ ...t, b: again })).rows).toMatchObject([{ what: 'przeniesienie', path: 'Z:\\film\\a.mkv', undo: { kind: 'kwarantanna', id: 'siec-9' } }])
    expect(JSON.parse(readFileSync(t.files.moves, 'utf8'))).toEqual([])
  })
  const foreign = async (t: ReturnType<typeof computer>, b = t.b) => {
    const r = await b.list()
    return r.ok ? r.value.items.map((i) => i.foreign ?? 'własna') : r.error
  }
  const intents = (t: ReturnType<typeof computer>) => (JSON.parse(readFileSync(t.files.moves, 'utf8')) as { path: string }[]).map((m) => m.path)
  it('gets one also for a thing of which the agent itself could not say whether it is there already', async () => {
    const doubt = { path: 'Z:\\film\\a.mkv', code: 'nie-wiadomo', error: 'Serwer przestał odpowiadać. Nie wiadomo, czy ta rzecz jest już w kwarantannie.' }
    let silent = true
    const t = computer({
      says: {
        'net.put': (a) => ok({ results: (a.items as PutItem[]).map((i) => (i.path === doubt.path ? doubt : { path: i.path, code: 'zmienione', error: 'Zmieniło się.' })) }),
        'net.list': () => (silent ? ok({ items: [], total: 0, version: 2, gaps: ['Dysk Z: (\\\\serwer\\dane) nie odpowiada.'] }) : null)
      }
    })
    await t.b.putMeasured(['a', 'b'].map((n) => ({ path: `Z:\\film\\${n}.mkv`, record: 0, seq: 0, bytes: MB, files: 1 })), 'Test')
    // Of the other one it is known that it stayed.
    expect(intents(t)).toEqual([doubt.path])
    silent = false
    t.lie([item('siec-9', doubt.path, Date.now())])
    expect(await foreign(t)).toEqual(['własna'])
    expect((await rows(t)).rows).toMatchObject([{ what: 'przeniesienie', path: doubt.path, undo: { id: 'siec-9' } }])
    expect(intents(t)).toEqual([])
  })
  it('forgets that it asked only when the journal has the move', async () => {
    const t = computer()
    // Nobody can write the journal now.
    mkdirSync(t.files.journal)
    const b = t.again()
    await b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await b.list()
    expect(intents(t)).toEqual(['Z:\\film\\a.mkv'])
    rmSync(t.files.journal, { recursive: true })
    // The program ended before it was written down: the next start still knows whose the thing is.
    const next = t.again()
    expect(await foreign(t, next)).toEqual(['własna'])
    expect((await rows({ ...t, b: next })).rows).toMatchObject([{ what: 'przeniesienie', undo: { id: 'siec-1' } }])
    expect(intents(t)).toEqual([])
  })
  it('nor when the program stopped waiting and the agent is still at it: the thing that comes later is its own', async () => {
    const t = computer({ says: { 'net.put': (a) => ((a.reason as string) === 'Drugie' ? null : no('blad', 'Program pomocniczy nie odpowiedział na czas.', { lost: true })), 'net.weigh': () => no('zajete', 'Trwa inna operacja na kwarantannie. Poczekaj, aż się skończy.') } })
    const of = (n: string): PutItem => ({ path: `Z:\\film\\${n}.mkv`, record: 0, seq: 0, bytes: MB, files: 1 })
    expect(await late(t.b.putMeasured([of('a')], 'Pierwsze'))).toMatchObject({ ok: true, value: [{ path: 'Z:\\film\\a.mkv', code: 'nie-wiadomo' }] })
    expect(await foreign(t)).toEqual([])
    expect(intents(t)).toEqual(['Z:\\film\\a.mkv'])
    t.lie([item('siec-9', 'Z:\\film\\a.mkv', Date.now())])
    expect(await foreign(t)).toEqual(['własna'])
    expect(intents(t)).toEqual([])
    // The agent answers about the next change, so the one before is over, and the list is right about what is not there.
    t.lie([])
    await late(t.b.putMeasured([of('a')], 'Pierwsze'))
    await t.b.putMeasured([of('b')], 'Drugie')
    await t.b.list()
    expect(intents(t)).toEqual([])
  })
  describe('a part without an answer', () => {
    const films = (...names: string[]): PutItem[] => names.map((n) => ({ path: `Z:\\film\\${n}.mkv`, record: 0, seq: 0, bytes: MB, files: 1 }))
    const LATE = 'Program pomocniczy nie odpowiedział na czas.'
    const put = async (lie: (items: PutItem[]) => QuarantineItem[], o: Options = {}) => {
      const t: ReturnType<typeof computer> = computer({ ...o, says: { 'net.put': (a) => (t.lie(lie(a.items as PutItem[])), no('blad', LATE, { lost: true })), 'net.weigh': () => no('brak', 'Nie ma tej rzeczy w kwarantannie.'), ...o.says } })
      const r = await late(t.b.putMeasured(films('a', 'b'), 'Próba'))
      return { t, said: r.ok ? r.value.map((x) => x.id ?? x.code) : r.error }
    }
    it('is looked for in the list of the disk, also under its other letter', async () => {
      for (const l of ['Z', 'Y']) {
        const { t, said } = await put(([a]) => [item('siec-9', a!.path.replace('Z:', `${l}:`), Date.now())], { volumes: [letter('Z'), letter('Y')] })
        expect(said).toEqual(['siec-9', 'blad'])
        expect(t.calls.filter(([c]) => c === 'net.put')).toHaveLength(1)
        expect(intents(t)).toEqual([])
        expect(await t.b.restore(['siec-9'])).toMatchObject({ ok: true, value: [{ id: 'siec-9' }] })
      }
      expect((await put(() => [])).said).toBe(LATE)
    })
    it('a thing of somebody else with that path is not it', async () => {
      expect((await put(([a]) => [item('siec-9', a!.path, Date.now(), { share: '\\\\inny\\dane' })])).said).toBe(LATE)
      expect((await put(([a]) => [item('siec-9', a!.path, Date.now() - 60_000)])).said).toBe(LATE)
      // Two shares with the same folders: the letters alone do not tell them apart.
      const two = { volumes: [letter('Z'), letter('W', '\\\\drugi\\dane')] }
      const said = async (share: string) => {
        const t: ReturnType<typeof computer> = computer({ ...two, says: { 'net.put': () => (t.lie([item('siec-9', 'P:\\film\\a.mkv', Date.now(), { share })]), no('blad', LATE, { lost: true })), 'net.weigh': () => no('brak', 'Nie ma tej rzeczy w kwarantannie.') } })
        const r = await late(t.b.putMeasured(['W', 'Z'].map((l) => ({ ...films('a')[0]!, path: `${l}:\\film\\a.mkv` })), 'Próba'))
        return r.ok && r.value.map((x) => [x.path, x.id ?? x.code])
      }
      expect(await said(SHARE)).toEqual([['W:\\film\\a.mkv', 'blad'], ['Z:\\film\\a.mkv', 'siec-9']])
      expect(await said('\\\\drugi\\dane')).toEqual([['W:\\film\\a.mkv', 'siec-9'], ['Z:\\film\\a.mkv', 'blad']])
    })
    it('is found also when the window read the list while it was on its way', async () => {
      for (const look of [false, true]) {
        let end = (): void => undefined
        const t: ReturnType<typeof computer> = computer({ says: { 'net.put': (a) => (t.lie([item('siec-9', (a.items as PutItem[])[0]!.path, Date.now())]), new Promise((done) => (end = () => done(no('blad', LATE, { lost: true })))) as never), 'net.weigh': () => no('brak', 'Nie ma tej rzeczy w kwarantannie.') } })
        await t.b.list()
        const work = t.b.putMeasured(films('a', 'b'), 'Próba')
        await vi.waitFor(() => expect(t.names()).toContain('net.put'))
        if (look) expect(await t.b.list()).toMatchObject({ ok: true, value: { items: [{ id: 'siec-9' }] } })
        end()
        const r = await late(work)
        expect(r.ok && r.value.map((x) => x.id ?? x.code), String(look)).toEqual(['siec-9', 'blad'])
      }
    })
    it('another silent disk does not keep the list of this one waiting', async () => {
      const W = 'Nie wiadomo, gdzie leży ta rzecz, bo nie odpowiada dysk sieciowy: W: (\\\\drugi\\dane). Podłącz go i spróbuj jeszcze raz.'
      const { t, said } = await put(([a]) => [item('siec-9', a!.path, Date.now())], { volumes: [letter('Z'), letter('W', '\\\\drugi\\dane')], says: { 'net.weigh': () => no('blad', W) } })
      expect(said).toEqual(['siec-9', 'blad'])
      expect(t.names().filter((c) => c === 'net.weigh')).toHaveLength(1)
      // The agent that is busy, or gone, does.
      for (const busy of [no('zajete', 'Trwa inna operacja na kwarantannie.'), no('blad', LATE, { lost: true }), no('blad', LATE, { lost: true, sent: false })]) {
        let asks = 0
        const next = await put(([a]) => [item('siec-9', a!.path, Date.now())], { says: { 'net.weigh': () => (++asks < 4 ? busy : no('brak', 'Nie ma tej rzeczy w kwarantannie.')) } })
        expect([next.said, asks]).toEqual([['siec-9', 'blad'], 4])
      }
    })
    it('a silent disk says nothing of it', async () => {
      let silent = false
      const { said } = await put(() => ((silent = true), []), { says: { 'net.list': () => (silent ? ok({ items: [], total: 0, version: 2, gaps: ['Dysk sieciowy Z: nie odpowiada.'], gapsOf: [{ share: SHARE, text: 'Dysk sieciowy Z: nie odpowiada.' }] }) : null) } })
      expect(said).toEqual(['nie-wiadomo', 'nie-wiadomo'])
    })
    it('on the way back says what lies there still; of the rest nobody knows under which name it is', async () => {
      const t: ReturnType<typeof computer> = computer({ says: { 'net.restore': () => (t.lie(t.far().slice(1)), no('blad', LATE)) } })
      t.lie(films('a', 'b').map((i, k) => item(`siec-${k}`, i.path, k + 1)))
      await t.b.list()
      expect(await t.b.restore(['siec-0', 'siec-1'])).toMatchObject({ ok: true, value: [{ id: 'siec-0', code: 'nie-wiadomo' }, { id: 'siec-1', code: 'blad', error: LATE }] })
    })
    it('what the agent itself does not know is neither moved nor left, and an ordinary failure is left', async () => {
      const [a, b] = films('a', 'b')
      const doubt = 'Dysk sieciowy przestał odpowiadać w trakcie przenoszenia. Nie wiadomo, czy ta rzecz jest już w kwarantannie.'
      const t = computer({
        says: {
          'net.put': () => ok({ results: [{ path: a!.path, code: 'nie-wiadomo', error: doubt }, { path: b!.path, code: 'blad', error: 'Serwer odmówił.' }] }),
          'net.restore': () => ok({ results: [{ id: 'siec-1', code: 'nie-wiadomo', error: doubt.replace('jest już w kwarantannie', 'wróciła na swoje miejsce') }] })
        }
      })
      expect(await t.b.putMeasured([a!, b!], 'Próba')).toEqual({ ok: true, value: [{ path: a!.path, code: 'nie-wiadomo', error: doubt }, { path: b!.path, code: 'blad', error: 'Serwer odmówił.' }] })
      expect(await t.b.restore(['siec-1'])).toMatchObject({ ok: true, value: [{ id: 'siec-1', code: 'nie-wiadomo' }] })
    })
    it('of a removal: what the one side says is said, and only of the silent one nobody knows', async () => {
      let silent = false
      const t: ReturnType<typeof computer> = computer({
        says: { 'net.list': () => (silent ? no('blad', LATE, { lost: true }) : null) },
        // The service removed the first one of its own and then broke off.
        consent: (id) => (id === 'sieć' ? null : ((silent = true), t.purged(1), no('blad', LATE)))
      })
      const near: PutItem[] = ['x', 'y'].map((n, k) => ({ path: `C:\\Temp\\${n}`, record: k + 1, seq: 1, bytes: 1, files: 1 }))
      const r = await late(t.b.eraseMeasured([...near, ...films('a')], 'Próba'))
      expect(t.near().map((i) => i.path)).toEqual(['C:\\Temp\\y'])
      expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ['Z:\\film\\a.mkv'], unasked: ['Z:\\film\\a.mkv'], error: expect.stringMatching(/Usunięto trwale: 1\spozycja z 3\. .* W kwarantannie zostało: C:\\Temp\\y\.$/) as string })
    })
    describe('of a removal for good', () => {
      const local = (...names: string[]): PutItem[] => names.map((n, k) => ({ path: `C:\\Temp\\${n}`, record: k + 1, seq: 1, bytes: MB, files: 1 }))
      const OFF = () => no('blad', 'Program pomocniczy rs-agent.exe nie działa.', { lost: true, sent: false })
      const NO_SERVICE = () => no('blad', 'Usługa pomocnika nie odpowiada.', { sent: false })
      it.each([false, true])('what the agent said is gone is gone, though nobody answers afterwards („Przerwij”: %s)', async (stop) => {
        let off = false
        let asked = 0
        const silent = () => {
          if (!off) return null
          // In the middle of the asking: a press before the removal has another answer, and it would be true as well.
          if (++asked === 5 && stop) void t.b.stop()
          return OFF()
        }
        const t: ReturnType<typeof computer> = computer({
          says: {
            'net.purge': () => {
              const [a, b] = t.far()
              t.lie([b!])
              off = true
              return ok({ files: 1, bytes: MB, results: [{ id: a!.id }, { id: b!.id, code: 'czesciowo', error: 'Dysk sieciowy przestał odpowiadać.' }] })
            },
            'net.list': silent,
            'net.weigh': silent,
            volumes: silent
          }
        })
        const r = await late(t.b.eraseMeasured(films('a', 'b'), 'Próba'))
        expect(asked).toBeGreaterThanOrEqual(5)
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ['Z:\\film\\b.mkv'], error: expect.stringContaining('Usunięto trwale: 1\u00a0pozycja z 2. Nie wiadomo, czy coś jeszcze zostało usunięte.') as string })
        expect(!r.ok && r.error).not.toContain('a.mkv')
      })
      /** rs-admin and the service are gone for good after the consent, so nobody asks the network to remove anything. */
      const fallen = (far: () => HelperReply | null) => {
        let off = false
        const t = computer({ consent: (id) => (id === 'usługa' ? ((off = true), no('blad', LATE, { lost: true })) : null), says: { 'q.list': () => (off ? NO_SERVICE() : null), 'q.allowBack': NO_SERVICE, 'q.purging': NO_SERVICE, 'net.list': () => (off ? far() : null) } })
        return t
      }
      it('the time that ran out for one side is not taken from a look at the other', async () => {
        const t = fallen(() => null)
        const r = await late(t.b.eraseMeasured([...local('x'), ...films('a', 'b')], 'Próba'))
        expect(t.names()).not.toContain('net.purge')
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ['C:\\Temp\\x'], error: expect.stringMatching(/W kwarantannie zostało: Z:\\film\\a\.mkv, Z:\\film\\b\.mkv\.$/) as string })
        expect(!r.ok && r.unasked).toBeUndefined()
      })
      it('the word of rs-admin that a folder was left is no proof that nothing of it has gone', async () => {
        let off = false
        const t: ReturnType<typeof computer> = computer({
          consent: (id) => (id === 'usługa' ? no('blad', 'Program rs-admin zakończył się kodem 7.') : null),
          says: {
            'q.purging': () => ((off = true), ok({ state: 'koniec', gone: 0, files: 0, bytes: 0, left: [{ id: 'q1', path: 'C:\\Temp\\folder', error: 'Plik jest otwarty w innym programie: C:\\Temp\\folder\\d.bin' }] })),
            'q.list': () => (off ? NO_SERVICE() : null),
            'q.allowBack': NO_SERVICE,
            'net.list': () => (off ? OFF() : null)
          }
        })
        const r = await late(t.b.eraseMeasured([{ ...local('folder')[0]!, files: 4 }, ...films('a')], 'Próba'))
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ['Z:\\film\\a.mkv'], unasked: ['Z:\\film\\a.mkv'], error: expect.stringMatching(/Nie wiadomo, czy coś zostało usunięte\. .* W kwarantannie zostało: C:\\Temp\\folder\.$/) as string })
        expect(!r.ok && r.error).not.toContain('Nic nie zostało usunięte')
      })
      it('and when that look shows nothing, the network has still not been asked to remove', async () => {
        const r = await late(fallen(OFF).b.eraseMeasured([...local('x'), ...films('a', 'b')], 'Próba'))
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ['C:\\Temp\\x', 'Z:\\film\\a.mkv', 'Z:\\film\\b.mkv'], unasked: ['Z:\\film\\a.mkv', 'Z:\\film\\b.mkv'] })
      })
    })
    it('the network has its look also when this computer has used up all the time', async () => {
      let dead = false
      const gone = () => no('blad', LATE, { sent: false })
      const t: ReturnType<typeof computer> = computer({
        says: {
          'q.put': () => ((dead = true), no('blad', LATE, { lost: true })),
          'q.list': () => (dead ? gone() : null),
          'q.allowBack': gone,
          'net.put': (a) => (t.lie([item('siec-9', (a.items as PutItem[])[0]!.path, Date.now())]), no('blad', LATE, { lost: true })),
          'net.weigh': () => no('brak', 'Nie ma tej rzeczy.')
        }
      })
      // The look has 10 s, and the disk of this test is a real one: the clock must not run away from it.
      const r = await late(t.b.putMeasured([{ path: 'C:\\Temp\\x', record: 1, seq: 1, bytes: 1, files: 1 }, ...films('a', 'b')], 'Próba'), () => (t.calls.some(([c]) => c === 'net.put') ? 50 : 1000))
      expect(r).toMatchObject({ ok: true, value: [{ code: 'nie-wiadomo' }, { path: 'Z:\\film\\a.mkv', id: 'siec-9' }, { path: 'Z:\\film\\b.mkv', code: 'blad' }] })
    })
    it('of this computer does not stop the network, nor the other way round', async () => {
      const near: PutItem[] = ['x', 'y'].map((n, k) => ({ path: `C:\\Temp\\${n}`, record: k + 1, seq: 1, bytes: 1, files: 1 }))
      const t: ReturnType<typeof computer> = computer({ says: { 'q.put': (a) => (t.lie([{ ...item('q9', (a.items as PutItem[])[0]!.path, Date.now()), share: undefined }]), no('blad', 'Usługa pomocnika przerwała połączenie.')) } })
      const r = await t.b.putMeasured([...near, ...films('a')], 'Próba')
      expect(r.ok && r.value.map((x) => x.id ?? x.code)).toEqual(['q9', 'blad', 'siec-1'])
    })
  })
  it('but never for a thing nobody asked for here: it is another’s, and stays so', async () => {
    const t = computer()
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    const own = t.far()[0]!
    // A new thing with a path chosen by whoever wrote it, and an own one whose path was changed on the disk.
    t.lie([{ ...own, path: 'Z:\\Wspólne\\start.exe' }, item('siec-77', 'Z:\\film\\a.mkv', Date.now() + 5)])
    for (let again = 0; again < 2; again++) {
      const r = await t.b.list()
      expect(r.ok && r.value.items.map((i) => [i.id, i.foreign])).toEqual([['siec-77', 'obca'], ['siec-1', 'obca']])
    }
    expect((await rows(t)).rows).toHaveLength(1)
    // Under another letter of the same share it is still the same thing.
    t.lie([{ ...own, path: 'Y:\\film\\a.mkv' }])
    const r = await t.b.list()
    expect(r.ok && r.value.items[0]).not.toHaveProperty('foreign')
  })
  it('an intent speaks for one thing, for its own share, and no longer than until its disk answers', async () => {
    const went = async (lie: QuarantineItem[]) => {
      const t = cut({ says: { 'net.list': () => null } })
      const now = Date.now()
      await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
      const b = t.again()
      t.lie(lie.map((i) => ({ ...i, movedAt: now + i.movedAt })))
      const r = await b.list()
      return r.ok ? r.value.items.map((i) => i.foreign ?? 'własna') : r.error
    }
    // The first list after the lost answer is that of the move itself.
    expect(await went([])).toEqual([])
    const t = computer({ says: { 'net.put': () => no('blad', 'Program pomocniczy nie odpowiedział na czas.') } })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    expect(JSON.parse(readFileSync(t.files.moves, 'utf8'))).toEqual([])
    t.lie([item('siec-5', 'Z:\\film\\a.mkv', Date.now())])
    const r = await t.b.list()
    expect(r.ok && r.value.items[0]!.foreign).toBe('obca')
  })
  it('of a removal from a scan has the word of the server in its result', async () => {
    const t = computer({ says: { 'net.weigh': () => ok({ files: 1, bytes: 5 * MB, paths: [], proof: 'skrót', note: 'Kosz serwera.' }) } })
    expect(await t.b.erase(FAR, [t.node('Z:\\film\\a.mkv')], { files: 1, bytes: 5 * MB })).toMatchObject({ ok: true, value: { removed: { files: 1, note: 'Kosz serwera.' } } })
  })
  it('that cannot be read now, or does not reach so far back, does not call a thing another’s', async () => {
    const t = computer()
    mkdirSync(t.files.journal)
    const held = t.again()
    t.lie([item('siec-1', 'Z:\\1', 5)])
    expect(await foreign(t, held)).toEqual(['nie wiadomo'])
  })
  it('that is new, damaged or younger than the thing cannot tell whose it is', async () => {
    const t = computer()
    const now = Date.now()
    t.lie([item('siec-1', 'Z:\\1', now)])
    expect(await foreign(t)).toEqual(['nie wiadomo'])
    writeFileSync(t.files.journal, '{"zepsuty')
    expect(await foreign(t, t.again())).toEqual(['nie wiadomo'])
    writeFileSync(t.files.journal, JSON.stringify([entry('s', now + 1000)]))
    expect(await foreign(t, t.again())).toEqual(['nie wiadomo'])
    writeFileSync(t.files.journal, JSON.stringify([entry('s', now - 1000)]))
    expect(await foreign(t, t.again())).toEqual(['obca'])
  })
  it('of a server with a bin of its own says so before the consent, in the result and beside the entry, and promises no space', async () => {
    const NOTE = 'Ten serwer ma własny Kosz, więc miejsce może się nie zwolnić.'
    const weighed = (o: Partial<Options['says']> = {}): Options => ({ says: { 'net.weigh': () => ({ ...ok({ files: 1, bytes: 5 * MB, paths: [], proof: 'skrót', note: NOTE }) }), ...o } })
    const t = computer(weighed())
    t.lie(both().slice(1))
    await t.b.list()
    const told: (string | undefined)[] = []
    t.b.onProgress((p) => p?.what === 'zgoda' && told.push(p.note))
    // Said before any question, each time the window is opened anew, and only a window that has said it goes on.
    for (let opened = 0; opened < 2; opened++) expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })).toEqual({ ok: false, code: 'uwaga', error: NOTE })
    expect(t.acts()).toEqual(['net.weigh', 'net.weigh'])
    expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB, note: NOTE })).toEqual({ ok: true, value: { files: 1, bytes: 5 * MB, left: [], note: NOTE } })
    expect(told).toEqual([NOTE])
    // The service signs numbers and paths, and takes nothing else.
    expect(t.given('net.ticket')).not.toHaveProperty('note')
    expect((await rows(t)).rows).toMatchObject([{ what: 'usuniecie', summary: 'Usunięto z kwarantanny: a.mkv', mayStay: true }])
    // The same when only the next list tells that it went.
    const lost: ReturnType<typeof computer> = computer(weighed({ 'net.purge': () => (lost.lie([]), no('blad', 'Program pomocniczy nie odpowiedział na czas.')) }))
    lost.lie(both().slice(1))
    await lost.b.list()
    await lost.b.purge(['siec-1'], { files: 1, bytes: 5 * MB, note: NOTE })
    expect((await rows(lost)).rows).toMatchObject([{ what: 'usuniecie', ok: true, mayStay: true }])
  })
})

describe('where on network disks something lies', () => {
  it('is written down for whoever removes the helper or the program', async () => {
    const t = computer()
    await t.b.list()
    expect(existsSync(t.files.bins)).toBe(false)
    t.lie([item('siec-1', 'Z:\\1', 1), item('siec-2', 'Z:\\2', 2), item('siec-3', 'Y:\\3', 3, { share: '\\\\nas\\foto' })])
    await t.b.list()
    expect(t.bins()).toEqual([
      { share: SHARE, letter: 'Z', count: 2, things: ['siec-1', 'siec-2'] },
      { share: '\\\\nas\\foto', letter: 'Y', count: 1, things: ['siec-3'] }
    ])
    // One disk on a line: the uninstaller reads lines.
    expect(readFileSync(t.files.bins, 'utf8').trim().split('\n')).toHaveLength(4)
    t.lie([])
    const y = computer()
    void y
    await t.b.list()
    expect(t.bins()).toEqual([{ share: '\\\\nas\\foto', letter: 'Y', count: 1, things: ['siec-3'] }])
  })
  it('is remembered of a disk that is not there now, and the list says so', async () => {
    let volumes: unknown[] = [letter('Z')]
    const t = computer({ says: { volumes: () => ok({ volumes, silent: [] }) } })
    t.lie([item('siec-1', 'Z:\\1', 1)])
    await t.b.list()
    t.lie([])
    volumes = []
    const r = await t.b.list()
    expect(r.ok && r.value.gaps).toEqual(['Dysk sieciowy Z: (\\\\serwer\\dane) nie jest teraz podłączony, a w jego kwarantannie leżała ostatnio 1\u00a0pozycja.'])
    expect(t.bins()).toHaveLength(1)
    volumes = [letter('Z')]
    expect(await t.b.list()).toMatchObject({ ok: true, value: { gaps: [] } })
    expect(t.bins()).toEqual([])
  })
})

describe('which side keeps a thing', () => {
  it('is told by the kind of its disk: a disk of this computer without numbers of files goes to the service', async () => {
    const volumes = [{ letter: 'E', path: 'E:\\', label: '', fs: 'exFAT', kind: 'internal' }, letter('Z')]
    const items: PutItem[] = ['E:\\a', 'Z:\\a'].map((path) => ({ path, record: 0, seq: 0, bytes: 1, files: 1, stamp: 's' }))
    const t = computer({ volumes })
    await t.b.putMeasured(items, 'Duplikat')
    expect([t.given('q.put').items, t.given('net.put').items]).toEqual([[items[0]], [items[1]]])
  })
  it('and when nobody can say it, nothing moves', async () => {
    const t = computer({ says: { volumes: () => no('blad', 'Program pomocniczy nie odpowiedział na czas.') } })
    const items: PutItem[] = [{ path: 'Z:\\a', record: 0, seq: 0, bytes: 1, files: 1 }]
    expect(await t.b.putMeasured(items, 'Duplikat')).toMatchObject({ ok: false, code: 'blad' })
    expect(await t.b.putMeasured([...items, { path: 'C:\\d', record: 5, seq: 1, bytes: 1, files: 1 }], 'Duplikat')).toMatchObject({ ok: true, value: [{ path: 'C:\\d', id: 'q1' }, { path: 'Z:\\a', code: 'blad' }] })
    expect(t.acts()).toEqual(['q.put'])
  })
})

describe('a folder with a quarantine in it', () => {
  it('stays where it is, and so does what lies in that quarantine', async () => {
    const t = computer({ tree: { Wspolny: { a: MB, '$RegulatedSpace.Quarantine.siec': { '{1}': { item: MB } } }, d: MB } })
    const holds = 'W środku leży kwarantanna tego programu. Najpierw opróżnij ją na ekranie „Kwarantanna”, także na komputerach, które używają tego folderu, a potem zeskanuj dysk jeszcze raz.'
    expect(await t.b.put(LOCAL, ['C:\\Wspolny', 'C:\\Wspolny\\$RegulatedSpace.Quarantine.siec\\{1}\\item', 'C:\\Wspolny\\a'].map(t.node))).toEqual({
      ok: true,
      value: [
        { path: 'C:\\Wspolny\\a', id: 'q1' },
        { path: 'C:\\Wspolny', code: 'odmowa', error: holds },
        { path: 'C:\\Wspolny\\$RegulatedSpace.Quarantine.siec\\{1}\\item', code: 'odmowa', error: 'To część kwarantanny tego programu. Zajmiesz się nią na ekranie „Kwarantanna”.' }
      ]
    })
  })
})

describe('a share of this very computer', () => {
  it('what is marked under its letter stays also when it goes through the ordinary disk', async () => {
    const go = async (own: boolean | null, keep: string[], volumes?: HelperReply) => {
      const t = computer({ keep, volumes: [letter('Z', '\\\\komputer\\d', own)], ...(volumes && { says: { volumes: () => volumes } }) })
      const r = await t.b.put(LOCAL, [t.node('C:\\d')])
      return { put: t.acts(), asked: t.names().filter((c) => c === 'volumes').length, answer: r.ok ? r.value[0] : r }
    }
    expect(await go(true, ['Z:\\'])).toMatchObject({ put: [], answer: { path: 'C:\\d', code: 'odmowa', error: 'To może być to samo miejsce, które oznaczono „nie ruszać”: Z:\\. Zostaje na swoim miejscu.' } })
    expect(await go(true, ['Z:\\d'])).toMatchObject({ put: [], answer: { code: 'odmowa' } })
    expect(await go(false, ['Z:\\d'])).toMatchObject({ put: ['q.put'] })
    // Marks of the same disk need no question about the others.
    expect(await go(true, ['C:\\inne'])).toMatchObject({ put: ['q.put'], asked: 0 })
  })
  it('a list of disks that did not come stops only what may be the marked place', async () => {
    const t = computer({ keep: ['Z:\\d', 'Y:\\Zdjęcia'], tree: { d: MB, inne: MB }, says: { volumes: () => no('blad', 'Brak odpowiedzi.') } })
    expect(await t.b.put(LOCAL, ['C:\\inne', 'C:\\d'].map(t.node))).toMatchObject({ ok: true, value: [{ path: 'C:\\inne', id: 'q1' }, { path: 'C:\\d', code: 'odmowa', error: expect.stringContaining('Z:\\d') }] })
    // What was known of the letters a moment ago still counts.
    let silent = false
    const was = computer({ keep: ['Z:\\d'], tree: { d: MB, inne: MB }, says: { volumes: () => (silent ? no('blad', 'Brak odpowiedzi.') : null) } })
    await was.b.put(LOCAL, [was.node('C:\\inne')])
    silent = true
    expect(await was.b.put(LOCAL, [was.node('C:\\d')])).toMatchObject({ ok: true, value: [{ id: 'q2' }] })
  })
  it('is known by its folder when Windows says it, whatever the names are', async () => {
    const go = async (scan: string, path: string, keep: string, folder: string) => {
      const t = computer({ keep: [keep], tree: { d: { film: { 'a.mkv': MB } }, film: { 'a.mkv': MB } }, volumes: [letter('Z', '\\\\komputer\\dane', true, folder)] })
      const r = await t.b.put(scan, [t.node(path)])
      return r.ok ? (r.value[0]!.id ? 'poszło' : r.value[0]!.code) : r.code
    }
    // Through the share: the folder above it, the shared one, the thing, what lies in it; and what only has the same name.
    for (const keep of ['C:\\', 'C:\\d', 'c:\\D\\film', 'C:\\d\\film\\a.mkv']) expect(await go(FAR, 'Z:\\film', keep, 'C:\\d'), keep).toBe('odmowa')
    for (const keep of ['C:\\film', 'D:\\d\\film', 'C:\\d\\inne']) expect(await go(FAR, 'Z:\\film', keep, 'C:\\d'), keep).toBe('poszło')
    // Through the ordinary disk.
    for (const keep of ['Z:\\', 'Z:\\film', 'Z:\\film\\a.mkv']) expect(await go(LOCAL, 'C:\\d', keep, 'C:\\d'), keep).toBe('odmowa')
    for (const keep of ['Z:\\', 'Z:\\film']) expect(await go(LOCAL, 'C:\\film', keep, 'C:\\d'), keep).toBe('poszło')
  })
  const OWN = '\\\\komputer\\dane'
  const film = async (share: string | null, own: boolean | null, keep: string[]) => {
    const t = computer({ volumes: [letter('Z', share, own)], keep })
    const r = await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    if (!r.ok) throw new Error(r.error)
    return { put: t.acts(), ...r.value[0]! }
  }
  it('gives nothing that „nie ruszać” protects on the ordinary disk behind it', async () => {
    const cases: [string, string][] = [
      // The thing itself, the folder it lies in, the shared folder with everything in it, and the whole disk.
      [OWN, 'C:\\Dane\\film\\a.mkv'],
      [OWN, 'c:\\dane\\FILM'],
      [OWN, 'D:\\Wspólne\\film'],
      [OWN, 'C:\\Dane'],
      [OWN, 'C:\\'],
      // A letter for a folder deeper in the share, and the hidden share of a whole disk.
      [`${OWN}\\rok`, 'C:\\Dane\\rok'],
      [`${OWN}\\rok`, 'D:\\X\\rok\\film'],
      ['\\\\komputer\\C$', 'C:\\film'],
      ['\\\\komputer\\C$\\Users', 'C:\\Users']
    ]
    for (const [share, keep] of cases) {
      const r = await film(share, true, [keep])
      expect(r, `${share} ${keep}`).toEqual({ put: [], path: 'Z:\\film\\a.mkv', code: 'odmowa', error: `To może być to samo miejsce, które oznaczono „nie ruszać”: ${keep}. Zostaje na swoim miejscu.` })
    }
  })
  it('a folder with something protected inside stays too', async () => {
    const t = computer({ volumes: [letter('Z', OWN, true)], keep: ['C:\\Dane\\film\\a.mkv'] })
    expect(await t.b.put(FAR, [t.node('Z:\\film')])).toMatchObject({ ok: true, value: [{ code: 'odmowa' }] })
    expect(t.acts()).toEqual([])
  })
  it('gives the rest, and a disk of another computer is not compared by names', async () => {
    for (const [share, own, keep] of [[OWN, true, 'C:\\Dane\\inne'], [OWN, true, 'C:\\film2'], ['\\\\komputer\\C$', true, 'D:\\film'], [SHARE, false, 'C:\\film']] as const) expect((await film(share, own, [keep])).put, `${share} ${keep}`).toEqual(['net.put'])
  })
  it('is feared to be one when Windows does not say whose it is', async () => {
    expect(await film(null, null, ['C:\\film'])).toMatchObject({ put: [], code: 'odmowa' })
  })
})

describe('one share under two letters', () => {
  /** The list names Y:, whatever letter the thing was taken from. */
  const twice = (o: Options = {}) => {
    const t: ReturnType<typeof computer> = computer({
      volumes: [letter('Y'), letter('Z')],
      ...o,
      says: { 'net.list': (a) => ({ ...ok({ total: 0, version: 1, gaps: [] }), items: [], ...(t.lying().length && a.offset === 0 && { items: t.far().map((q) => ({ ...q, path: `Y${q.path.slice(1)}` })), total: t.far().length }) }), ...o.says }
    })
    return t
  }
  it('what was removed for good is marked in the scan of the letter it was taken from', async () => {
    const t = twice()
    const node = t.node('Z:\\film\\a.mkv')
    await t.b.put(FAR, [node])
    expect(t.engine.row(FAR, node).inBin).toBe(true)
    expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })).toMatchObject({ ok: true })
    expect(t.engine.row(FAR, node)).toMatchObject({ inBin: false, gone: true })
    const r = await t.b.journal({ offset: 0, limit: 10 })
    expect(r.ok && r.value.rows.map((e) => [e.what, e.path])).toEqual([['usuniecie', 'Z:\\film\\a.mkv'], ['przeniesienie', 'Z:\\film\\a.mkv']])
    expect(t.moved()).toEqual(expect.arrayContaining(['Y', 'Z'].map((l) => expect.objectContaining({ path: `${l}:\\film\\a.mkv`, gone: true }))))
  })
  it('a return under the other letter is no other name', async () => {
    const back = (more: object) => twice({ consent: () => no('zgoda', 'Nie wyrażono zgody.'), says: { 'net.restore': (a) => ok({ results: (a.ids as string[]).map((id) => ({ id, path: 'Y:\\film\\a.mkv', ...more })) }) } })
    const same = back({})
    expect(await same.b.erase(FAR, [same.node('Z:\\film\\a.mkv')], { files: 1, bytes: 5 * MB })).toMatchObject({ error: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.' })
    const other = back({ path: 'Y:\\film\\a (1).mkv', renamed: true })
    expect(await other.b.erase(FAR, [other.node('Z:\\film\\a.mkv')], { files: 1, bytes: 5 * MB })).toMatchObject({ error: 'Nie wyrażono zgody. Pliki wróciły, ale nie wszystkie pod swoją nazwą, bo ktoś ją w tym czasie zajął: Y:\\film\\a (1).mkv.' })
  })
})

describe('the answer to a removal that got lost', () => {
  const lose = (removed: boolean, list?: () => HelperReply | null) => {
    const t: ReturnType<typeof computer> = computer({ says: { 'net.purge': () => ((removed ? t.lie([]) : undefined), no('blad', 'Program pomocniczy nie odpowiedział na czas.')), 'net.list': () => list?.() ?? null } })
    return t
  }
  const journal = async (b: ReturnType<typeof computer>['b']) => {
    const r = await b.journal({ offset: 0, limit: 10 })
    return r.ok ? r.value.rows.map((e) => [e.what, e.path, e.ok]) : r.error
  }
  it('is found out from the next list: what is not there was removed, what is there was not', async () => {
    const t = lose(true)
    const node = t.node('Z:\\film\\a.mkv')
    await t.b.put(FAR, [node])
    expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })).toMatchObject({ ok: false, error: expect.stringContaining('Nie wiadomo, ile zniknęło') })
    expect(await journal(t.b)).toEqual([['usuniecie', 'Z:\\film\\a.mkv', true], ['przeniesienie', 'Z:\\film\\a.mkv', true]])
    expect(t.engine.row(FAR, node)).toMatchObject({ inBin: false, gone: true })
  })
  it('and what the list still has was not removed', async () => {
    const kept = lose(false)
    await kept.b.put(FAR, [kept.node('Z:\\film\\a.mkv')])
    await kept.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect(await journal(kept.b)).toEqual([['przeniesienie', 'Z:\\film\\a.mkv', true]])
    expect(JSON.parse(readFileSync(kept.files.purges, 'utf8'))).toEqual([])
  })
  it('a list read while Windows asks settles nothing yet', async () => {
    const t: ReturnType<typeof computer> = computer({
      consent: async () => (await t.b.list(), null),
      says: { 'net.purge': () => (t.lie([]), no('blad', 'Program pomocniczy nie odpowiedział na czas.')) }
    })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect((await journal(t.b)).length).toBe(2)
  })
  it('waits for a list without a gap of that share, also over a new start of the program', async () => {
    let gapsOf: { share: string; text: string }[] = []
    const t = lose(true, () => (gapsOf.length ? ok({ items: [], total: 0, version: 2, gaps: gapsOf.map((g) => g.text), gapsOf }) : null))
    const node = t.node('Z:\\film\\a.mkv')
    await t.b.put(FAR, [node])
    gapsOf = [{ share: SHARE, text: 'Dysk Z: nie odpowiada.' }]
    await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect(await journal(t.b)).toHaveLength(1)
    const later = t.again()
    await later.list()
    expect(await journal(later)).toHaveLength(1)
    // Another disk that does not answer has nothing to do with it.
    gapsOf = [{ share: '\\\\nas\\foto', text: 'Dysk Y: nie odpowiada.' }]
    await later.list()
    expect(await journal(later)).toEqual([['usuniecie', 'Z:\\film\\a.mkv', true], ['przeniesienie', 'Z:\\film\\a.mkv', true]])
    expect(t.engine.row(FAR, node).gone).toBe(true)
  })
  it('a disk that is not connected says nothing about it', async () => {
    let volumes: unknown[] = [letter('Z')]
    const t = computer({ says: { volumes: () => ok({ volumes, silent: [] }), 'net.purge': () => ((volumes = []), t.lie([]), no('blad', 'Program pomocniczy nie odpowiedział na czas.')) } })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect(await journal(t.b)).toHaveLength(1)
    volumes = [letter('X')]
    await t.b.list()
    expect(await journal(t.b)).toHaveLength(2)
  })
  it('a disk that came back only after the list was made was not asked, so it says nothing', async () => {
    let phase: 'jest' | 'zerwany' | 'wraca' | 'znowu' = 'jest'
    let back = false
    const t: ReturnType<typeof computer> = computer({
      says: {
        'net.purge': () => ((phase = 'zerwany'), no('blad', 'Program pomocniczy nie odpowiedział na czas.')),
        'net.list': () => ((back = phase === 'wraca'), phase === 'zerwany' || phase === 'wraca' ? ok({ items: [], total: 0, version: 5, gaps: [], gapsOf: [] }) : null),
        // Connected in the very middle: not before the list, but right after it.
        volumes: () => ok({ volumes: phase === 'zerwany' || (phase === 'wraca' && !back) ? [] : [letter('Z')], silent: [] })
      }
    })
    const node = t.node('Z:\\film\\a.mkv')
    await t.b.put(FAR, [node])
    await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    phase = 'wraca'
    await t.b.list()
    expect(await journal(t.b)).toEqual([['przeniesienie', 'Z:\\film\\a.mkv', true]])
    expect(t.bins()).toMatchObject([{ letter: 'Z', count: 1 }])
    phase = 'znowu'
    expect(await t.b.list()).toMatchObject({ ok: true, value: { items: [{ id: 'siec-1' }] } })
    expect(await journal(t.b)).toHaveLength(1)
    expect(t.engine.row(FAR, node)).toMatchObject({ inBin: true, gone: false })
  })
  it.each([
    ['nic', { rows: [['usuniecie', 'Z:\\film\\a.mkv', true]], gone: true, open: [] }],
    ['część', { rows: [['usuniecie', 'Z:\\film\\a.mkv', false]], gone: false, open: [] }],
    ['całość', { rows: [], gone: false, open: [] }]
  ] as const)('what went of a thing whose disk fell silent in the middle of it is told by the disk: it left „%s”', async (left, end) => {
    const half = async () => {
      const t: ReturnType<typeof computer> = computer({
        says: {
          'net.purge': (a) => {
            t.lie(left === 'nic' ? [] : t.far().map((q) => ({ ...q, ...(left === 'część' && { partial: true as const }) })))
            return ok({ files: 0, bytes: 0, results: (a.ids as string[]).map((id) => ({ id, code: 'czesciowo', error: 'Dysk przestał odpowiadać.' })) })
          }
        }
      })
      const node = t.node('Z:\\film\\a.mkv')
      await t.b.put(FAR, [node])
      const r = await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
      expect(r).toEqual({ ok: false, code: 'czesciowo', error: 'Nie wiadomo, ile zniknęło z dysku sieciowego. Sprawdź to na ekranie „Kwarantanna”. Dysk przestał odpowiadać.' })
      return { rows: (await journal(t.b)).slice(0, -1), gone: t.engine.row(FAR, node).gone, open: JSON.parse(readFileSync(t.files.purges, 'utf8')) as unknown[] }
    }
    expect(await half()).toEqual(end)
  })
  it('a thing seen there again was not removed, whatever was concluded from a list in which it was missing', async () => {
    let missing = false
    const t: ReturnType<typeof computer> = computer({ says: { 'net.purge': () => ((missing = true), no('blad', 'Program pomocniczy nie odpowiedział na czas.')), 'net.list': () => (missing ? ok({ items: [], total: 0, version: 5, gaps: [], gapsOf: [] }) : null) } })
    const node = t.node('Z:\\film\\a.mkv')
    await t.b.put(FAR, [node])
    await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect(t.engine.row(FAR, node)).toMatchObject({ gone: true })
    missing = false
    await t.b.list()
    expect(t.engine.row(FAR, node)).toMatchObject({ inBin: true, gone: false })
  })
  it('of many things what surely went is said and written down at once, the rest waits for the disk', async () => {
    let silent = false
    const t: ReturnType<typeof computer> = computer({
      says: {
        'net.purge': () => ((silent = true), ok({ files: 1, bytes: MB, results: [{ id: 'siec-1' }, { id: 'siec-2', code: 'czesciowo', error: 'Dysk przestał odpowiadać.' }, { id: 'siec-3', code: 'blad', error: 'Dysk przestał odpowiadać.' }] })),
        'net.list': () => (silent ? ok({ items: [], total: 0, version: 3, gaps: ['Dysk Z: nie odpowiada.'], gapsOf: [{ share: SHARE, text: 'Dysk Z: nie odpowiada.' }] }) : null)
      }
    })
    t.lie([1, 2, 3].map((n) => item(`siec-${n}`, `Z:\\${n}`, n)))
    await t.b.list()
    const r = await t.b.purge(['siec-1', 'siec-2', 'siec-3'], { files: 3, bytes: 3 * MB })
    expect(!r.ok && r.error).toBe('Z dysku sieciowego usunięto trwale: 1\u00a0plik, 1,0\u00a0MB. Z reszty mogła zniknąć część: sprawdź to na ekranie „Kwarantanna”. Dysk przestał odpowiadać.')
    expect((await journal(t.b)).slice(0, 1)).toEqual([['usuniecie', 'Z:\\1', true]])
    expect((JSON.parse(readFileSync(t.files.purges, 'utf8')) as { id: string }[]).map((p) => p.id)).toEqual(['siec-2'])
  })
  it('nothing is removed when the intent cannot be written down, and nobody is asked', async () => {
    const t = computer()
    t.lie(both())
    await t.b.list()
    mkdirSync(t.files.purges)
    expect(await t.again().purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })).toMatchObject({ ok: false, error: expect.stringContaining('Nic nie zostało usunięte.') })
    expect(t.names().some((c) => /^zgoda|net\.purge/.test(c))).toBe(false)
  })
})

describe('twenty thousand things at once', () => {
  it('are removed with a full journal, marked in the scans, and written down in few goes', async () => {
    const things = Array.from({ length: 20_000 }, (_, k) => item(`siec-${k}`, `Z:\\film\\klatka ${k}.png`, 1_700_000_000_000 + k))
    const line = (i: QuarantineItem): JournalEntry => ({ id: `w-${i.id}`, at: i.movedAt, what: 'przeniesienie', summary: '', path: i.path, files: 1, bytes: MB, ok: true, undo: { kind: 'kwarantanna', id: i.id } })
    writeFileSync(join(dir, 'net-journal.json'), JSON.stringify(things.map(line).reverse()))
    const t = computer()
    t.lie(things)
    t.pages(5000)
    await t.b.list()
    const from = Date.now()
    expect(await t.b.purge(things.map((i) => i.id), { files: 20_000, bytes: 20_000 * MB })).toMatchObject({ ok: true })
    expect(Date.now() - from).toBeLessThan(5000)
    expect(await t.b.journal({ offset: 0, limit: 1 })).toMatchObject({ ok: true, value: { total: 40_000 } })
    expect(t.moved().filter((p) => p.gone)).toHaveLength(20_000)
    await t.b.list()
    expect(t.moved()).toHaveLength(20_000)
  }, 30_000)
  it('the move of many writes the journal every few seconds and at the end, not with every part', async () => {
    const t = computer({ volumes: [letter('Z')] })
    t.pages(5000)
    const items = Array.from({ length: 2000 }, (_, k): PutItem => ({ path: `Z:\\film\\klatka ${k}.png`, record: 0, seq: 0, bytes: 1, files: 1, stamp: 's' }))
    const writes = t.countWrites()
    expect(await t.b.putMeasured(items, 'Duplikat')).toMatchObject({ ok: true })
    expect(writes()).toBeLessThan(10)
    expect(await t.again().journal({ offset: 0, limit: 1 })).toMatchObject({ ok: true, value: { total: 2000 } })
  }, 30_000)
})

describe('where something lies, by the address and not by the letter', () => {
  const NAS = '\\\\nas\\foto'
  const text = (what: string) => `Dysk sieciowy ${what} nie jest teraz podłączony, a w jego kwarantannie leżała ostatnio 1\u00a0pozycja.`
  const seen = async (then: { volumes: unknown[]; silent?: unknown[]; gapsOf?: { share: string; text: string }[] }) => {
    let now: typeof then | null = null
    const t = computer({ says: { volumes: () => (now ? ok({ volumes: now.volumes, silent: now.silent ?? [] }) : null), 'net.list': () => (now?.gapsOf ? ok({ items: [], total: 0, version: 9, gaps: now.gapsOf.map((g) => g.text), gapsOf: now.gapsOf }) : null) } })
    t.lie([item('siec-1', 'Z:\\1', 1)])
    await t.b.list()
    t.lie([])
    now = then
    const r = await t.b.list()
    return { gaps: r.ok ? r.value.gaps : r.error, bins: t.bins() }
  }
  it('a letter connected to another share says nothing about the old one', async () => {
    expect(await seen({ volumes: [letter('Z', NAS)] })).toEqual({ gaps: [text(SHARE)], bins: [{ letter: 'Z', share: SHARE, count: 1, things: ['siec-1'] }] })
  })
  it('the share under another letter does', async () => {
    expect(await seen({ volumes: [letter('Q'), letter('Z', NAS)] })).toEqual({ gaps: [], bins: [] })
  })
  it('a gap of another share does not keep it, one of its own does', async () => {
    const gap = (share: string) => [{ share, text: 'Części nie da się odczytać.' }]
    expect(await seen({ volumes: [letter('Z'), letter('Y', NAS)], gapsOf: gap(NAS) })).toMatchObject({ bins: [] })
    expect(await seen({ volumes: [letter('Z'), letter('Y', NAS)], gapsOf: gap(SHARE.toUpperCase()) })).toEqual({ gaps: ['Części nie da się odczytać.'], bins: [{ letter: 'Z', share: SHARE, count: 1, things: ['siec-1'] }] })
  })
  it('one server under two names is known by what lies there: nothing is missing', async () => {
    const IP = '\\\\192.168.1.5\\dane'
    let volumes: unknown[] = [letter('Z'), letter('Y', IP)]
    const t = computer({ says: { volumes: () => ok({ volumes, silent: [] }) } })
    t.lie([item('siec-1', 'Z:\\1', 1), item('siec-2', 'Z:\\2', 2)])
    await t.b.list()
    volumes = [letter('Y', IP)]
    t.lie([item('siec-2', 'Y:\\2', 2, { share: IP })])
    const r = await t.again().list()
    expect(r.ok && [r.value.items.map((i) => i.path), r.value.gaps]).toEqual([['Y:\\2'], []])
    expect(t.bins()).toEqual([{ letter: 'Y', share: IP, count: 1, things: ['siec-2'] }])
  })
  it('a removal asked for under one name is settled under the other', async () => {
    const IP = '\\\\192.168.1.5\\dane'
    let volumes: unknown[] = [letter('Z')]
    const t: ReturnType<typeof computer> = computer({ says: { volumes: () => ok({ volumes, silent: [] }), 'net.purge': () => ((volumes = [letter('Y', IP)]), t.lie([item('siec-2', 'Y:\\2', 2, { share: IP })]), no('blad', 'Program pomocniczy nie odpowiedział na czas.')) } })
    t.lie([item('siec-1', 'Z:\\1', 1), item('siec-2', 'Z:\\2', 2)])
    await t.b.list()
    await t.b.purge(['siec-1'], { files: 1, bytes: MB })
    await t.b.list()
    expect((await journalOf(t.b))[0]).toEqual(['usuniecie', 'Z:\\1', true])
    expect(JSON.parse(readFileSync(t.files.purges, 'utf8'))).toEqual([])
  })
  it('a silent disk is there and says nothing', async () => {
    expect(await seen({ volumes: [], silent: [{ path: 'Z:\\', detail: 'Dysk sieciowy nie odpowiada.', share: SHARE, own: false }] })).toMatchObject({ gaps: [], bins: [{ count: 1 }] })
  })
  it('is written down with the move itself, also when the list then fails', async () => {
    const t = computer({ says: { 'net.list': () => no('blad', 'Program pomocniczy nie odpowiedział na czas.') } })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await t.b.put(FAR, [t.node('Z:\\film\\b.mkv')])
    expect(t.bins()).toEqual([{ letter: 'Z', share: SHARE, count: 2, things: ['siec-1', 'siec-2'] }])
  })
})

describe('what is said', () => {
  it('a failure of the helper does not hide that a network disk is silent', async () => {
    const t = computer({ says: { 'q.list': () => no('brak', 'Pomocnik nie jest zainstalowany.'), 'net.list': () => ok({ items: [], total: 0, version: 1, gaps: ['Dysk Z: nie odpowiada.'] }) } })
    expect(await t.b.list()).toEqual({ ok: false, code: 'brak', error: 'Pomocnik nie jest zainstalowany. Dysk Z: nie odpowiada.' })
    const none = computer({ says: { 'q.list': () => no('brak', 'Pomocnik nie jest zainstalowany.'), 'net.list': () => no('blad', 'Program pomocniczy nie działa.') } })
    expect(await none.b.list()).toMatchObject({ error: 'Pomocnik nie jest zainstalowany. Nie wiadomo też, co leży w kwarantannie na dyskach sieciowych. Program pomocniczy nie działa.' })
  })
  it('the list tells that the part of this computer was not read at all', async () => {
    const t = computer({ says: { 'q.list': () => no('brak', 'Pomocnik nie jest zainstalowany.') } })
    t.lie(both())
    expect(await t.b.list()).toMatchObject({ ok: true, value: { unread: 'Pomocnik nie jest zainstalowany.' } })
    const fine = computer()
    fine.lie(both())
    const r = await fine.b.list()
    expect(r.ok && r.value).not.toHaveProperty('unread')
  })
  it('what closing the program does while Windows asks', async () => {
    const said: Record<string, string | undefined> = {}
    const t: ReturnType<typeof computer> = computer({ consent: (id) => ((said[id] = t.b.busy()?.loss), null) })
    t.lie(both())
    await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })
    expect(said['sieć']).toBe('Okno zgody Windowsa zostanie otwarte, ale nic nie zniknie, cokolwiek w nim wybierzesz.')
    t.lie(both())
    await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })
    expect(said['sieć']).toBe('Okno zgody Windowsa zostanie otwarte, ale nic nie zniknie, cokolwiek w nim wybierzesz.')
    expect(said['usługa']).toBe('Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki z dysków tego komputera znikną, ale program nie pokaże wyniku. Z dysku sieciowego nic nie zniknie.')
  })
})

describe('a consent for the network that ran out while this computer’s part was being removed', () => {
  const slow = (o: Options & { second?: 'nie' | 'zmiana' } = {}) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    let asked = 0
    const t: ReturnType<typeof computer> = computer({
      ...o,
      consent: (id) => {
        if (id === 'usługa') vi.setSystemTime(Date.now() + 11 * 60_000)
        if (id === 'sieć' && ++asked === 2 && o.second === 'nie') return no('zgoda', 'Nie wyrażono zgody.')
        return null
      },
      says: { 'net.weigh': () => (asked === 1 && o.second === 'zmiana' ? ok({ files: 3, bytes: 3, paths: [], proof: 'inny' }) : null) }
    })
    t.lie(both())
    return t
  }
  it('is asked for once more, with a word why', async () => {
    const t = slow()
    const told: (string | undefined)[] = []
    t.b.onProgress((p) => p?.what === 'zgoda' && told.push(p.note))
    expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })).toEqual({ ok: true, value: { files: 2, bytes: 6 * MB, left: [] } })
    expect(t.acts()).toEqual(['q.ticket', 'net.weigh', 'net.ticket', 'zgoda sieć', 'zgoda usługa', 'net.weigh', 'net.ticket', 'zgoda sieć', 'net.purge'])
    expect(told.at(-1)).toBe('Usuwanie z dysków tego komputera trwało tak długo, że zgoda na dysk sieciowy wygasła. Windows pyta o nią jeszcze raz. „Nie” zostawia wszystko, co jest na dysku sieciowym.')
  })
  it('a „Nie”, or something else lying there by now, leaves all of the network and says what went', async () => {
    for (const second of ['nie', 'zmiana'] as const) {
      const t = slow({ second })
      const r = await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })
      expect(r).toMatchObject({ ok: false, code: 'czesciowo' })
      expect(!r.ok && r.error).toBe(`Z dysków tego komputera usunięto trwale: 1\u00a0plik, 1,0\u00a0MB. Z dysku sieciowego nic nie zniknęło. ${second === 'nie' ? 'Nie wyrażono zgody.' : 'Jego kwarantanna zmieniła się w tym czasie.'}`)
      expect(t.names()).not.toContain('net.purge')
      expect(t.lying()).toEqual(['Z:\\film\\a.mkv'])
      expect(JSON.parse(readFileSync(t.files.purges, 'utf8'))).toEqual([])
      vi.useRealTimers()
    }
  })
  it('the time the agent needs to weigh it all again counts too, so that it does not run out on the way', async () => {
    const go = async (weighing: number, removing: number) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const pass = (min: number): null => (vi.setSystemTime(Date.now() + min * 60_000), null)
      let weighed = 0
      const t = computer({ consent: (id) => (id === 'usługa' ? pass(removing) : null), says: { 'net.weigh': () => (++weighed === 1 ? pass(weighing) : null) } })
      t.lie(both())
      await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })
      vi.useRealTimers()
      return t.acts().filter((c) => c === 'zgoda sieć').length
    }
    expect(await go(3, 7)).toBe(2)
    expect(await go(1, 7)).toBe(1)
  })
  it('one that is still good is not asked for again', async () => {
    const t = computer()
    t.lie(both())
    await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })
    expect(t.acts().filter((c) => c === 'zgoda sieć')).toHaveLength(1)
  })
})
