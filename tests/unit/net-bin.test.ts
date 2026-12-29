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
import { buildScan } from '../helpers/rsscan'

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
}
/** A row of `volumes` for a network letter. */
const letter = (l: string, share: string | null = SHARE, own: boolean | null = false) => ({ letter: l, path: `${l}:\\`, label: share ?? '', kind: 'network', share, own })

function computer(o: Options = {}) {
  const engine = new ScanEngine(join(dir, 'scans'))
  const scan = (id: string, bytes: Uint8Array): void => {
    const file = join(dir, `${id}.rss`)
    writeFileSync(file, bytes)
    engine.take(id, file)
  }
  scan(LOCAL, buildScan({ tree: { d: MB } }))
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
  const files = { journal: join(dir, 'net-journal.json'), bins: join(dir, 'net-bins.json'), purges: join(dir, 'net-purges.json') }
  const make = () => createBin({ link: { service, agent, consent }, books: createNetBooks({ ...files, log: () => undefined }), engine: later(engine), settings: () => ({ keep: o.keep ?? [], problem: undefined }), awake: (work) => work(), log: () => undefined })
  const node = (path: string): number => engine.places([path])[0]!.node
  const b = make()
  return {
    b,
    again: make,
    moved: () => b.moved(),
    far: () => far,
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
})

describe('removal for good', () => {
  it('of things on a network disk: weighed, consented to, and only then removed', async () => {
    const t = computer()
    t.lie(both())
    await t.b.list()
    expect(await t.b.purge(['siec-1'], { files: 1, bytes: 5 * MB })).toEqual({ ok: true, value: { files: 1, bytes: 5 * MB } })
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
    expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })).toEqual({ ok: true, value: { files: 2, bytes: 6 * MB } })
    // The consent for the network only writes an answer down, so a „Nie” to either question leaves everything.
    expect(t.acts()).toEqual(['q.ticket', 'net.weigh', 'net.ticket', 'zgoda sieć', 'zgoda usługa', 'net.purge'])
    expect(told[0]).toContain('zapyta dwa razy')
    expect(t.lying()).toEqual([])
  })
  it('takes nothing when the numbers are not those of the button', async () => {
    const t = computer()
    t.lie(both())
    expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB - 1 })).toMatchObject({ ok: false, code: 'zmienione' })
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
  it('gets an entry for a move whose end it did not see', async () => {
    const t = computer()
    t.lie([item('siec-9', 'Z:\\stare.iso', 5)])
    await t.b.list()
    await t.b.list()
    expect((await rows(t)).rows).toMatchObject([{ what: 'przeniesienie', path: 'Z:\\stare.iso', at: 5, undo: { kind: 'kwarantanna', id: 'siec-9' } }])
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
      { share: SHARE, letter: 'Z', count: 2 },
      { share: '\\\\nas\\foto', letter: 'Y', count: 1 }
    ])
    // One disk on a line: the uninstaller reads lines.
    expect(readFileSync(t.files.bins, 'utf8').trim().split('\n')).toHaveLength(4)
    t.lie([])
    const y = computer()
    void y
    await t.b.list()
    expect(t.bins()).toEqual([{ share: '\\\\nas\\foto', letter: 'Y', count: 1 }])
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

describe('a share of this very computer', () => {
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
    const t = computer()
    const things = Array.from({ length: 20_000 }, (_, k) => item(`siec-${k}`, `Z:\\film\\klatka ${k}.png`, 1_700_000_000_000 + k))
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
    expect(await seen({ volumes: [letter('Z', NAS)] })).toEqual({ gaps: [text(SHARE)], bins: [{ letter: 'Z', share: SHARE, count: 1 }] })
  })
  it('the share under another letter does', async () => {
    expect(await seen({ volumes: [letter('Q'), letter('Z', NAS)] })).toEqual({ gaps: [], bins: [] })
  })
  it('a gap of another share does not keep it, one of its own does', async () => {
    const gap = (share: string) => [{ share, text: 'Części nie da się odczytać.' }]
    expect(await seen({ volumes: [letter('Z'), letter('Y', NAS)], gapsOf: gap(NAS) })).toMatchObject({ bins: [] })
    expect(await seen({ volumes: [letter('Z'), letter('Y', NAS)], gapsOf: gap(SHARE.toUpperCase()) })).toEqual({ gaps: ['Części nie da się odczytać.'], bins: [{ letter: 'Z', share: SHARE, count: 1 }] })
  })
  it('a silent disk is there and says nothing', async () => {
    expect(await seen({ volumes: [], silent: [{ path: 'Z:\\', detail: 'Dysk sieciowy nie odpowiada.', share: SHARE, own: false }] })).toMatchObject({ gaps: [], bins: [{ count: 1 }] })
  })
  it('is written down with the move itself, also when the list then fails', async () => {
    const t = computer({ says: { 'net.list': () => no('blad', 'Program pomocniczy nie odpowiedział na czas.') } })
    await t.b.put(FAR, [t.node('Z:\\film\\a.mkv')])
    await t.b.put(FAR, [t.node('Z:\\film\\b.mkv')])
    expect(t.bins()).toEqual([{ letter: 'Z', share: SHARE, count: 2 }])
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
    expect(await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })).toEqual({ ok: true, value: { files: 2, bytes: 6 * MB } })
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
  it('one that is still good is not asked for again', async () => {
    const t = computer()
    t.lie(both())
    await t.b.purge(['q1', 'siec-1'], { files: 2, bytes: 6 * MB })
    expect(t.acts().filter((c) => c === 'zgoda sieć')).toHaveLength(1)
  })
})
