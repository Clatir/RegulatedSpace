/** One quarantine over two kinds of disks (docs/kontrakty.md 10): the service keeps this computer's, the agent the network ones. */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o })
const no = (code: string, error: string, o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: false, code, error, ...o }) as HelperReply
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

interface Options {
  /** What a command answers in place of the ordinary reply. */
  says?: Partial<Record<string, (args: Record<string, unknown>) => HelperReply | null>>
  consent?: (ticketId: string) => HelperReply | null
  journal?: JournalEntry[]
  volumes?: unknown[]
  silent?: unknown[]
}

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
  const page = (all: QuarantineItem[], args: Record<string, unknown>): HelperReply => ok({ items: all.slice(args.offset as number, (args.offset as number) + 2), total: all.length, version: 1, gaps: [] })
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
    if (cmd === 'net.weigh') return ok({ ...sum(far.filter((q) => (args.ids as string[]).includes(q.id))), proof: 'skrót' })
    if (cmd === 'net.purge') {
      const mine = far.filter((q) => (args.ids as string[]).includes(q.id))
      far = far.filter((q) => !mine.includes(q))
      const { files, bytes } = sum(mine)
      return ok({ files, bytes, results: mine.map((q) => ({ id: q.id })) })
    }
    if (cmd === 'volumes') return ok({ volumes: o.volumes ?? [{ letter: 'Z', path: 'Z:\\', label: SHARE, kind: 'network' }], silent: o.silent ?? [] })
    return no('nieznane', cmd)
  }
  const consent = async (ticketId: string): Promise<HelperReply> => {
    calls.push([`zgoda ${ticketId}`, {}])
    const own = o.consent?.(ticketId)
    if (own) return own
    if (ticketId === 'usługa') near = []
    return ok()
  }
  const files = { journal: join(dir, 'net-journal.json'), bins: join(dir, 'net-bins.json') }
  const make = () => createBin({ link: { service, agent, consent }, books: createNetBooks({ ...files, log: () => undefined }), engine: later(engine), settings: () => ({ keep: [], problem: undefined }), awake: (work) => work(), log: () => undefined })
  const node = (path: string): number => engine.places([path])[0]!.node
  return {
    b: make(),
    again: make,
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
    expect(t.calls[0]![1]).toEqual({ items: [{ path: 'Z:\\film\\a.mkv', record: 0, seq: 0, bytes: 5 * MB, files: 1, mtime: 1_700_000_000_000 }], reason: 'Usunięte z ekranu „Dysk”', keep: [] })
    expect(t.engine.row(FAR, t.node('Z:\\film\\a.mkv')).inBin).toBe(true)
    // A folder has no date to be known by: whoever writes into it changes it.
    const f = computer()
    await f.b.put(FAR, [f.node('Z:\\film')])
    expect((f.calls[0]![1].items as PutItem[])[0]).toEqual({ path: 'Z:\\film', record: 0, seq: 0, bytes: 8 * MB, files: 2 })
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
    let volumes: unknown[] = [{ letter: 'Z', path: 'Z:\\', label: SHARE, kind: 'network' }]
    const t = computer({ says: { volumes: () => ok({ volumes, silent: [] }) } })
    t.lie([item('siec-1', 'Z:\\1', 1)])
    await t.b.list()
    t.lie([])
    volumes = []
    const r = await t.b.list()
    expect(r.ok && r.value.gaps).toEqual(['Dysk sieciowy Z: (\\\\serwer\\dane) nie jest teraz podłączony, a w jego kwarantannie leżała ostatnio 1\u00a0pozycja.'])
    expect(t.bins()).toHaveLength(1)
    volumes = [{ letter: 'Z', path: 'Z:\\', label: SHARE, kind: 'network' }]
    expect(await t.b.list()).toMatchObject({ ok: true, value: { gaps: [] } })
    expect(t.bins()).toEqual([])
  })
})
