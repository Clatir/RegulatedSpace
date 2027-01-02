/** The main process of the quarantine and of the programs page, against a stand-in service. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/api'
import type { ProgramEntry, UsageTrace } from '@shared/programs'
import type { HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, QuarantineItem } from '@shared/quarantine'
import { MONTH_MS, usageOf } from '@shared/usage'
import { createBin } from '../../src/main/quarantine'
import { createNetBooks } from '../../src/main/quarantine/netBooks'
import { createPrograms, foldersOf } from '../../src/main/programs'
import { createHistory, createRemoved } from '../../src/main/programs/history'
import { diskAt } from '../../src/main/clean/disks'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan } from '../helpers/rsscan'

const MB = 1024 * 1024
const S = '11111111-2222-3333-4444-555555555555'
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-bin-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o })
const no = (code: HelperReply['code'], error: string, o: { lost?: true; sent?: false } = {}): HelperReply => ({ re: 1, ok: false, code, error, ...o })
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

const BROKE = 'Usługa pomocnika przerwała połączenie.'
function bin(o: { cannot?: string; warning?: string; closed?: string[]; covers?: number; allowBack?: () => HelperReply; back?: (path: string) => string; allow?: () => HelperReply; journal?: JournalEntry[]; gaps?: string[]; onPage?: (offset: number, touch: () => void) => void; consent?: () => HelperReply; put?: (path: string) => { id?: string; code?: string; error?: string } | null; list?: () => HelperReply | null; onPut?: (n: number) => void; keep?: string[]; problem?: Settings['problem']; service?: (cmd: string, args: Record<string, unknown>) => HelperReply | null | Promise<HelperReply | null>; takes?: () => Promise<void>; far?: () => Promise<HelperReply>; dies?: (cmd: 'q.put' | 'q.restore', call: number) => number | undefined; lastWord?: () => HelperReply } = {}) {
  const file = join(dir, 'x.rss')
  writeFileSync(file, buildScan({ tree: { a: { b: 5 * MB, c: 3 * MB }, d: MB } }))
  const engine = new ScanEngine(join(dir, 'scans'))
  engine.keep(o.keep ?? [])
  engine.take(S, file)
  const calls: [string, unknown][] = []
  let lying: QuarantineItem[] = []
  let version = 1
  let n = 0
  const journal = o.journal ?? []
  const note = (what: JournalEntry['what'], path: string, item?: string): void => void journal.unshift({ id: `j${journal.length}`, at: Date.now() + journal.length, what, summary: '', path, files: 1, bytes: 1, ok: true, undo: null, ...(item && { item }) })
  /** So many of the first ones go for good: rs-admin writes each down, and what it has no time to, the service before its next list. */
  const purged = (n: number): void => {
    for (const q of lying.slice(0, n)) note('usuniecie', q.path, q.id)
    lying = lying.slice(n)
  }
  let asked: { path: string; bytes: number; files: number }[] = []
  const service = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    calls.push([cmd, args])
    const end = cmd === 'q.put' || cmd === 'q.restore' ? o.dies?.(cmd, calls.filter(([c]) => c === cmd).length) : undefined
    if (end === undefined) return serve(cmd, args)
    // The service ends after so many things of this part: they are done, and its answer never comes.
    const ticket = args.ticketId !== undefined
    const all = ticket ? asked : ((cmd === 'q.put' ? args.items : args.ids) as unknown[])
    if (ticket) asked = asked.slice(0, end)
    await serve(cmd, ticket ? args : { ...args, [cmd === 'q.put' ? 'items' : 'ids']: all.slice(0, end) })
    return o.lastWord?.() ?? no('blad', BROKE)
  }
  const serve = async (cmd: string, args: Record<string, unknown>): Promise<HelperReply> => {
    const own = await o.service?.(cmd, args)
    if (own) return own
    if (cmd === 'q.list') {
      o.onPage?.(args.offset as number, () => version++)
      // Three at a time: the real service cuts a page where a message would grow too long.
      return o.list?.() ?? ok({ items: lying.slice(args.offset as number, (args.offset as number) + 3), total: lying.length, version, gaps: o.gaps ?? [] })
    }
    if (cmd === 'journal.list') return ok({ entries: journal.slice(args.offset as number, (args.offset as number) + (args.limit as number)), total: journal.length })
    if (cmd === 'q.allow') {
      asked = args.items as typeof asked
      const bad = asked.find((i) => i.path === o.cannot)
      if (bad) return no('zmienione', `${bad.path}: Zawartość jest inna niż podczas skanu.`)
      asked = asked.slice(0, o.covers ?? asked.length)
      return ok({ ticketId: 'pozwolenie', paths: asked.map((i) => i.path), summary: 'Przenieś', files: 1, bytes: 1, ...(o.warning ? { warning: o.warning } : {}) })
    }
    if (cmd === 'q.put') {
      o.onPut?.((args.items as unknown[] | undefined)?.length ?? asked.length)
      const results = (args.ticketId ? asked : (args.items as typeof asked)).map((i) => {
        const bad = args.ticketId ? null : o.put?.(i.path)
        if (bad) return { path: i.path, ...bad }
        const id = `q${++n}`
        lying.push({ id, path: i.path, dir: false, bytes: i.bytes, files: i.files, movedAt: Date.now() + n, expired: false, reason: String(args.reason) })
        note('przeniesienie', i.path)
        return { path: i.path, id }
      })
      return ok({ results })
    }
    if (cmd === 'q.ticket') {
      const mine = lying.filter((q) => (args.ids as string[]).includes(q.id))
      return ok({ ticketId: 't1', left: [], files: mine.reduce((a, q) => a + q.files, 0), bytes: mine.reduce((a, q) => a + q.bytes, 0), paths: mine.map((q) => q.path), summary: 'Usuń trwale' })
    }
    if (cmd === 'q.allowBack') {
      // Of a number that no journal knows the service cannot say that the thing is gone.
      if (!lying.some((q) => (args.ids as string[]).includes(q.id))) return no('nie-wiadomo', 'Nie wiadomo, gdzie jest ta rzecz: nie ma jej na podłączonych dyskach, a dziennik nic o niej nie mówi.')
      asked = lying.filter((q) => (args.ids as string[]).includes(q.id))
      const bad = asked.find((i) => i.path === o.cannot)
      if (bad) return no('zmienione', `${bad.path}: Ktoś zmienił tę rzecz w kwarantannie.`)
      // The real consent names every folder, so it may take fewer than were asked for.
      asked = asked.slice(0, o.covers ?? asked.length)
      return ok({ ticketId: 'powrót', ids: (asked as unknown as QuarantineItem[]).map((q) => q.id), summary: 'Przywróć', files: 1, bytes: 1 })
    }
    if (cmd === 'q.restore') {
      const all = args.ticketId ? asked.map((a) => lying.find((q) => q.path === a.path)!.id) : (args.ids as string[])
      const closed = args.ticketId ? [] : lying.filter((q) => all.includes(q.id) && o.closed?.includes(q.path))
      const ids = all.filter((id) => !closed.some((q) => q.id === id))
      if (closed.length) {
        const back = lying.filter((q) => ids.includes(q.id))
        lying = lying.filter((q) => !ids.includes(q.id))
        return ok({ results: [...back.map((q) => ({ id: q.id, path: q.path })), ...closed.map((q) => ({ id: q.id, code: 'uprawnienia', error: 'Do tego miejsca może pisać tylko administrator.' }))] })
      }
      const back = ids.flatMap((id) => lying.filter((q) => q.id === id)).map((q) => ({ id: q.id, path: o.back?.(q.path) ?? q.path }))
      lying = lying.filter((q) => !ids.includes(q.id))
      for (const r of back) note('przywrocenie', r.path)
      return ok({ results: back })
    }
    return ok()
  }
  const consent = async (ticketId: string, summary: string): Promise<HelperReply> => {
    calls.push(['consent', { ticketId, summary }])
    await o.takes?.()
    const r = (ticketId === 'pozwolenie' ? o.allow?.() : ticketId === 'powrót' ? o.allowBack?.() : o.consent?.()) ?? ok()
    if (r.ok && ticketId === 't1') {
      purged(lying.length)
    }
    return r
  }
  const b = createBin({ link: { service, consent, agent: async (cmd) => (cmd === 'volumes' ? ok({ volumes: [], silent: [] }) : ((await o.far?.()) ?? ok({ items: [], total: 0, version: 1, gaps: [] }))) }, books: createNetBooks({ journal: join(dir, 'net-journal.json'), bins: join(dir, 'net-bins.json'), purges: join(dir, 'net-purges.json'), moves: join(dir, 'net-moves.json'), log: () => undefined }), engine: later(engine), settings: () => ({ keep: o.keep ?? [], problem: o.problem }), awake: (work) => work(), log: () => undefined })
  const node = (path: string): number => engine.places([path])[0]!.node
  return { b, engine, calls, node, purged, lie: (items: QuarantineItem[]) => void (lying = items), lying: () => lying, names: () => calls.map(([c]) => c) }
}

describe('the quarantine', () => {
  it('moves what the scan knew, by record and not only by path, and marks it in the scan', async () => {
    const t = bin()
    let told = 0
    t.b.onChange(() => told++)
    expect(await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\d')])).toMatchObject({ ok: true, value: [{ path: 'C:\\a\\b', id: 'q1' }, { path: 'C:\\d', id: 'q2' }] })
    const sent = t.calls[0]![1] as { items: { record: number; bytes: number; files: number }[]; keep: string[] }
    expect(sent.items[0]).toMatchObject({ bytes: 5 * MB, files: 1 })
    expect(sent.items[0]!.record).toBeGreaterThan(0)
    expect(told).toBe(1)
    expect(t.engine.row(S, t.node('C:\\a\\b')).inBin).toBe(true)
    expect(t.engine.row(S, t.node('C:\\a')).inBin).toBe(false)
    // A second click has nothing to do.
    expect(await t.b.put(S, [t.node('C:\\d')])).toMatchObject({ ok: true, value: [{ code: 'brak' }] })
  })
  it('never sends what is marked „nie ruszać”, and one refusal does not stop the rest', async () => {
    const t = bin({ keep: ['C:\\a'], put: () => null })
    const r = await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\d')])
    expect(r).toMatchObject({ ok: true, value: [{ path: 'C:\\d', id: 'q1' }, { path: 'C:\\a\\b', code: 'odmowa' }] })
    expect(JSON.stringify(t.calls.find(([c]) => c === 'q.put'))).not.toContain('C:\\\\a\\\\b')
  })
  it('takes nothing while the list „nie ruszać” is unknown, and nothing for good while it may lack an entry', async () => {
    const lost = bin({ problem: 'unreadable' })
    expect(await lost.b.put(S, [lost.node('C:\\d')])).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await lost.b.erase(S, [lost.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: false, code: 'odmowa' })
    expect(lost.names()).toEqual([])
    const damaged = bin({ problem: 'damaged' })
    expect(await damaged.b.erase(S, [damaged.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: false, code: 'odmowa' })
    expect(damaged.names()).toEqual([])
    expect(await damaged.b.put(S, [damaged.node('C:\\d')])).toMatchObject({ ok: true, value: [{ id: 'q1' }] })
  })
  it('removes for good only what the button said, with the service’s own words in the consent', async () => {
    const t = bin()
    await t.b.put(S, [t.node('C:\\a')])
    // With what is there now, so that the window can ask about it.
    expect(await t.b.purge(['q1'], { files: 2, bytes: 8 * MB - 1 })).toMatchObject({ ok: false, code: 'zmienione', now: { files: 2, bytes: 8 * MB }, left: [] })
    expect(t.names()).not.toContain('consent')
    expect(await t.b.purge(['q1'], { files: 2, bytes: 8 * MB })).toEqual({ ok: true, value: { files: 2, bytes: 8 * MB, left: [] } })
    expect(t.calls.find(([c]) => c === 'consent')![1]).toEqual({ ticketId: 't1', summary: 'Usuń trwale' })
  })
  it('puts everything back when the consent is refused', async () => {
    const t = bin({ consent: () => no('zgoda', 'Okno zgody zostało odrzucone.') })
    expect(await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })).toEqual({ ok: false, code: 'zgoda', error: 'Okno zgody zostało odrzucone. Pliki wróciły na swoje miejsce.' })
    expect(t.lying()).toEqual([])
    expect(t.names().filter((c) => c === 'q.restore')).toHaveLength(1)
    expect(t.engine.row(S, t.node('C:\\d')).inBin).toBe(false)
  })
  it('after a removal that began and did not end, says what is gone and puts nothing back', async () => {
    let t: ReturnType<typeof bin>
    t = bin({ consent: () => (t.purged(1), no('blad', 'Części rzeczy nie udało się usunąć.')) })
    const r = await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })
    expect(r).toMatchObject({ ok: false, code: 'czesciowo' })
    expect(!r.ok && r.error).toContain('Usunięto trwale: 1\u00a0pozycja z 2. Reszta leży w kwarantannie')
    expect(t.names()).not.toContain('q.restore')
    expect(t.lying()).toHaveLength(1)
    // Half of a folder is no folder to give back.
    let h: ReturnType<typeof bin>
    h = bin({ consent: () => (h.lie(h.lying().map((q) => ({ ...q, dir: true, partial: true }))), no('blad', 'Nie wszystko.')) })
    expect(await h.b.erase(S, [h.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: false, code: 'czesciowo', error: expect.stringContaining('Część plików jest już usunięta trwale.') as string })
    expect(h.names()).not.toContain('q.restore')
    // The helper's answer was lost, but the work was done.
    let done: ReturnType<typeof bin>
    done = bin({ consent: () => (done.purged(1), no('blad', 'Program pomocniczy nie odpowiedział na czas.')) })
    expect(await done.b.erase(S, [done.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: true, value: { removed: { files: 1, bytes: MB } } })
  })
  it('says when a thing came back under another name', async () => {
    const t = bin({ consent: () => no('zgoda', 'Nie.'), back: (path) => `${path} (przywrócone)` })
    expect(await t.b.erase(S, [t.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: false, error: 'Nie. Pliki wróciły, ale nie wszystkie pod swoją nazwą, bo ktoś ją w tym czasie zajął: C:\\d (przywrócone).' })
  })
  it('marks what was removed for good in the scans made before, also after a new start', async () => {
    const t = bin()
    await t.b.erase(S, [t.node('C:\\a')], { files: 2, bytes: 8 * MB })
    expect(t.engine.row(S, t.node('C:\\a\\b'))).toMatchObject({ gone: true, inBin: false })
    expect(t.engine.row(S, t.node('C:\\d'))).toMatchObject({ gone: false })
    expect(await t.b.put(S, [t.node('C:\\a\\b')])).toMatchObject({ ok: true, value: [{ code: 'brak', error: 'Usunięte trwale po tym skanie.' }] })
    const at = Date.now()
    const entry = (id: string, ago: number, what: JournalEntry['what'], path: string, o: Partial<JournalEntry> = {}): JournalEntry => ({ id, at: at - ago, what, summary: '', path, files: 1, bytes: 1, ok: true, undo: null, ...o })
    const journal = [entry('6', 1, 'usuniecie', 'C:\\d', { ok: false }), entry('5', 2, 'przeniesienie', 'C:\\d'), entry('3', 4, 'usuniecie', 'C:\\a\\b'), entry('2', 5, 'przeniesienie', 'C:\\a\\b')]
    const again = bin({ journal })
    await again.b.list()
    expect(['C:\\a', 'C:\\a\\b', 'C:\\d'].map((p) => again.engine.row(S, again.node(p)).gone)).toEqual([false, true, false])
  })
  it('shows what the service warns of before the consent, and only then', async () => {
    const admin = { code: 'uprawnienia', error: 'To należy do administratora komputera.' }
    const said = async (warning?: string): Promise<(string | undefined)[]> => {
      const t = bin({ put: () => admin, warning })
      const notes: (string | undefined)[] = []
      t.b.onProgress((p) => p && notes.push(`${p.what}: ${p.note ?? ''}`))
      await t.b.put(S, [t.node('C:\\d')])
      return notes
    }
    expect(await said('Są tu pliki, które mają też inne nazwy.')).toEqual(['przeniesienie: ', 'pozwolenie: Są tu pliki, które mają też inne nazwy.', 'przeniesienie: '])
    expect(await said()).toEqual(['przeniesienie: ', 'pozwolenie: ', 'przeniesienie: '])
  })
  it('asks Windows once for all that belongs to the administrator, and leaves it without the consent', async () => {
    const admin = { code: 'uprawnienia', error: 'To należy do administratora komputera.' }
    const t = bin({ put: (p) => (p === 'C:\\d' ? null : admin) })
    expect(await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\a\\c'), t.node('C:\\d')])).toMatchObject({ ok: true, value: [{ path: 'C:\\a\\b', id: 'q2' }, { path: 'C:\\a\\c', id: 'q3' }, { path: 'C:\\d', id: 'q1' }] })
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
    // One thing that cannot go does not keep the others from being asked about.
    const one = bin({ put: () => admin, cannot: 'C:\\d' })
    expect(await one.b.put(S, [one.node('C:\\d'), one.node('C:\\a\\b')])).toMatchObject({ ok: true, value: [{ path: 'C:\\d', code: 'zmienione', error: 'Zawartość jest inna niż podczas skanu.' }, { path: 'C:\\a\\b', id: 'q1' }] })
    const refused = bin({ put: () => admin, allow: () => no('zgoda', 'Nie.') })
    expect(await refused.b.put(S, [refused.node('C:\\d')])).toMatchObject({ ok: true, value: [{ path: 'C:\\d', code: 'zgoda', error: 'To należy do administratora komputera, a zgody Windowsa nie było. Zostaje na swoim miejscu.' }] })
    expect(refused.lying()).toEqual([])
  })
  it('gives back to a place of the administrator only with the consent of Windows, once for all of them', async () => {
    const closed = ['C:\\a\\b', 'C:\\d']
    const t = bin({ closed })
    await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\a\\c'), t.node('C:\\d')])
    expect(await t.b.restore(['q1', 'q2', 'q3'])).toMatchObject({ ok: true, value: [{ id: 'q2', path: 'C:\\a\\c' }, { id: 'q1', path: 'C:\\a\\b' }, { id: 'q3', path: 'C:\\d' }] })
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
    expect(t.lying()).toEqual([])
    const two = bin({ closed, covers: 1 })
    await two.b.put(S, [two.node('C:\\a\\b'), two.node('C:\\d')])
    expect(await two.b.restore(['q1', 'q2'])).toMatchObject({ ok: true, value: [{ id: 'q1', path: 'C:\\a\\b' }, { id: 'q2', path: 'C:\\d' }] })
    expect(two.names().filter((c) => c === 'consent')).toHaveLength(2)
    const one = bin({ closed, cannot: 'C:\\d' })
    await one.b.put(S, [one.node('C:\\a\\b'), one.node('C:\\d')])
    expect(await one.b.restore(['q1', 'q2'])).toMatchObject({ ok: true, value: [{ id: 'q1', path: 'C:\\a\\b' }, { id: 'q2', code: 'zmienione', error: 'Ktoś zmienił tę rzecz w kwarantannie.' }] })
    const refused = bin({ closed, allowBack: () => no('zgoda', 'Nie.') })
    await refused.b.put(S, [refused.node('C:\\d')])
    const r = await refused.b.restore(['q1'])
    expect(r.ok && r.value[0]).toMatchObject({ code: 'zgoda', error: expect.stringContaining('Zostaje w kwarantannie.') })
    expect(refused.lying()).toHaveLength(1)
    // „Nie” is said about all of it, also about what the window had no room to name.
    const none = bin({ closed, covers: 1, allowBack: () => no('zgoda', 'Nie.') })
    await none.b.put(S, [none.node('C:\\a\\b'), none.node('C:\\d')])
    expect(await none.b.restore(['q1', 'q2'])).toMatchObject({ ok: true, value: [{ code: 'zgoda' }, { code: 'zgoda' }] })
    expect(none.names().filter((c) => c === 'consent')).toHaveLength(1)
  })
  it('leaves the question to whoever asks once for several moves', async () => {
    const t = bin({ put: (p) => (p === 'C:\\d' ? { code: 'uprawnienia', error: 'To należy do administratora komputera.' } : null) })
    const items = [t.node('C:\\a\\b'), t.node('C:\\d')].map((n) => t.engine.items(S, [n])[0]!).map(({ path, record, seq, bytes, files }) => ({ path, record, seq, bytes, files }))
    expect(await t.b.putMeasured(items, 'próba', false)).toMatchObject({ ok: true, value: [{ id: 'q1' }, { path: 'C:\\d', code: 'uprawnienia' }] })
    expect(t.names()).not.toContain('q.allow')
  })
  it('„Nie” in the window of Windows is an answer about everything that waits, not only about what that window named', async () => {
    const closed = ['C:\\a\\b', 'C:\\d']
    const t = bin({ closed, covers: 1, allowBack: () => no('zgoda', 'Nie.') })
    await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\d')])
    expect(await t.b.restore(['q1', 'q2'])).toMatchObject({ ok: true, value: [{ id: 'q1', code: 'zgoda' }, { id: 'q2', code: 'zgoda' }] })
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
  })
  it('a consent to move that names only some of the things is asked again for the others', async () => {
    const admin = { code: 'uprawnienia', error: 'Należy do administratora.' }
    const t = bin({ put: () => admin, covers: 1 })
    expect(await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\d')])).toMatchObject({ ok: true, value: [{ path: 'C:\\a\\b', id: 'q1' }, { path: 'C:\\d', id: 'q2' }] })
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(2)
  })
  it('asks once about two thousand things, and never sends the helper more than one message holds', async () => {
    const admin = { code: 'uprawnienia', error: 'Należy do administratora.' }
    const many = (n: number, more = ''): PutItem[] => Array.from({ length: n }, (_, i) => ({ path: `C:\\Windows\\Temp\\${more}${i}`, record: i + 1, seq: 1, bytes: 1, files: 1 }))
    const asks = async (items: PutItem[], keep: string[] = []): Promise<number[]> => {
      const t = bin({ put: () => admin, keep })
      const r = await t.b.putMeasured(items, 'Próba')
      expect(r.ok && r.value.every((x) => x.id)).toBe(true)
      const sent = t.calls.filter(([c]) => c === 'q.allow').map(([, a]) => a as { items: PutItem[] })
      expect(sent.every((a) => Buffer.byteLength(JSON.stringify(a)) < 1_000_000)).toBe(true)
      expect(t.names().filter((c) => c === 'consent')).toHaveLength(sent.length)
      return sent.map((a) => a.items.length)
    }
    expect(await asks(many(1200))).toEqual([1200])
    expect(await asks(many(2100))).toEqual([2000, 100])
    expect((await asks(many(1000, 'ż'.repeat(900)))).length).toBe(3)
    expect((await asks(many(1000, 'x'.repeat(400)), Array.from({ length: 2000 }, (_, i) => `D:\\${'y'.repeat(240)}${i}`))).length).toBeGreaterThan(1)
  })
  it('after a refused removal asks no second time: what lay in a place of the administrator waits in the quarantine', async () => {
    const t = bin({ closed: ['C:\\a\\b'], consent: () => no('zgoda', 'Nie było zgody.') })
    const r = await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })
    expect(!r.ok && r.error).toBe('Nie było zgody. Część plików została w kwarantannie: przywrócisz je z ekranu „Kwarantanna”, za zgodą Windowsa, bo leżały w miejscu administratora. W kwarantannie zostało: C:\\a\\b.')
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
    expect(t.lying().map((q) => q.path)).toEqual(['C:\\a\\b'])
  })
  it('erases with the numbers of the window, and says what stayed', async () => {
    const t = bin({ put: (p) => (p === 'C:\\d' ? { code: 'uzywane', error: 'Otwarty.' } : null) })
    expect(await t.b.erase(S, [t.node('C:\\d')], { files: 1, bytes: 1 })).toMatchObject({ ok: false, code: 'zmienione' })
    expect(await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })).toMatchObject({ ok: true, value: { removed: { files: 1, bytes: 5 * MB }, refused: [{ path: 'C:\\d', code: 'uzywane' }] } })
  })
  const old = (n: number): QuarantineItem[] => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, path: `C:\\stare\\${i}`, dir: false, bytes: 1, files: 1, movedAt: i, expired: false, reason: '' }))
  it('reads a long list page by page, and again from the start when it changed on the way', async () => {
    const t = bin({ gaps: ['Dysk D nie jest podłączony.'] })
    t.lie(old(8))
    const r = await t.b.list()
    expect(r.ok && r.value.items.map((i) => i.id)).toEqual(['s7', 's6', 's5', 's4', 's3', 's2', 's1', 's0'])
    expect(r.ok && r.value.gaps).toEqual(['Dysk D nie jest podłączony.'])
    const asked = (b: ReturnType<typeof bin>): number[] => b.calls.flatMap(([c, a]) => (c === 'q.list' ? [(a as { offset: number }).offset] : []))
    expect(asked(t)).toEqual([0, 3, 6])
    let touched = 0
    const moving = bin({ onPage: (offset, touch) => offset === 3 && touched++ < 1 && touch() })
    moving.lie(old(5))
    const again = await moving.b.list()
    expect(again.ok && again.value.items).toHaveLength(5)
    expect(asked(moving)).toEqual([0, 3, 0, 3])
    const restless = bin({ onPage: (offset, touch) => offset === 3 && touch() })
    restless.lie(old(5))
    expect(await restless.b.list()).toMatchObject({ ok: false, error: 'Kwarantanna zmieniała się w trakcie odczytu.' })
  })
  it('a service that gives fewer things than it says, or does not say how many, is not believed', async () => {
    expect(await bin({ list: () => ok({ items: [], total: 4, version: 1, gaps: [] }) }).b.list()).toMatchObject({ ok: false, error: 'Pomocnik pokazał 0 z 4 pozycji kwarantanny.' })
    expect(await bin({ list: () => ok({ items: old(1), version: 1 }) }).b.list()).toMatchObject({ ok: false })
  })
  it('does one thing at a time and says which', async () => {
    let answer: () => void = () => undefined
    const t = bin({ consent: () => ok() })
    await t.b.put(S, [t.node('C:\\d')])
    expect(t.b.busy()).toBeNull()
    const told: (string | null)[] = []
    t.b.onProgress((p) => told.push(p ? `${p.what} ${p.done}/${p.total}` : null))
    const wait = new Promise<void>((r) => (answer = r))
    t.b.onProgress((p) => p?.what === 'przywrocenie' && void (first = t.b.put(S, [t.node('C:\\a')])))
    let first: Promise<unknown> = wait
    const back = t.b.restore(['q1'])
    expect(t.b.busy()).toMatchObject({ what: 'Trwa przywracanie z kwarantanny.' })
    expect(await back).toMatchObject({ ok: true, value: [{ id: 'q1' }] })
    answer()
    expect(await first).toMatchObject({ ok: false, code: 'zajete' })
    expect(told).toEqual(['przywrocenie 0/1', null])
    expect(t.b.busy()).toBeNull()
  })
  it('takes more at a time while the parts go quickly, less when one was slow, and never more than a message or a wait may be', async () => {
    const things = (n: number, o: Partial<PutItem> & { name?: string } = {}): PutItem[] => Array.from({ length: n }, (_, i) => ({ path: `C:\\x\\${o.name ?? ''}${i}`, record: i + 1, seq: 1, bytes: 1, files: o.files ?? 1 }))
    const sizes = async (items: PutItem[], took: (n: number) => number = () => 0): Promise<number[]> => {
      const clock = vi.spyOn(performance, 'now')
      let now = 0
      clock.mockImplementation(() => now)
      try {
        const t = bin({ onPut: (n) => void (now += took(n)) })
        const r = await t.b.putMeasured(items, 'próba')
        expect(r.ok && r.value.map((x) => x.path)).toEqual(items.map((i) => i.path))
        expect(r.ok && r.value.every((x) => x.id)).toBe(true)
        return t.calls.flatMap(([c, a]) => (c === 'q.put' ? [(a as { items: PutItem[] }).items.length] : []))
      } finally {
        clock.mockRestore()
      }
    }
    expect(await sizes(things(4000))).toEqual([40, 80, 160, 320, 640, 1000, 1000, 760])
    // 20 ms for each: a part for about two seconds, so that „Przerwij” does not wait long.
    expect(await sizes(things(300), (n) => n * 20)).toEqual([40, 80, 100, 80])
    expect(await sizes(things(200), (n) => n * 500)).toEqual([40, 40, 40, 40, 40])
    // Long names, or folders with much in them: from the first one on.
    expect(await sizes(things(50, { name: 'x'.repeat(5000) }))).toEqual([19, 19, 12])
    expect(await sizes(things(7, { files: 20_000 }))).toEqual([2, 2, 2, 1])
    expect(await sizes(things(3, { files: 900_000 }))).toEqual([1, 1, 1])
  })
  it('„Przerwij” leaves the rest where it is, and before a permanent removal it takes everything back', async () => {
    const files = Array.from({ length: 200 }, (_, i) => ({ path: `C:\\x\\${i}`, record: i + 1, seq: 1, bytes: 1, files: 1 }))
    const t = bin()
    t.b.onProgress((p) => p?.done === 40 && void t.b.stop())
    const r = await t.b.putMeasured(files, 'próba')
    // The part that was under way is finished: a file is never left between two places.
    expect(r.ok && r.value.filter((x) => x.id)).toHaveLength(120)
    expect(r.ok && r.value.filter((x) => x.code === 'przerwane')).toHaveLength(80)
    // The next operation is not stopped by the old click.
    expect(await t.b.restore(t.lying().map((q) => q.id))).toMatchObject({ ok: true })
    expect(t.lying()).toEqual([])
    const gone = bin()
    gone.b.onProgress((p) => p?.what === 'przeniesienie' && p.done === 0 && void gone.b.stop())
    const both = [gone.node('C:\\a\\b'), gone.node('C:\\d')]
    // Both went in one part, so the click came too late to keep them: no consent is asked for, and they come back.
    expect(await gone.b.erase(S, both, { files: 2, bytes: 6 * MB })).toEqual({ ok: false, code: 'przerwane', error: 'Przerwano. Nic nie zostało usunięte. Pliki wróciły na swoje miejsce.' })
    expect(gone.names()).not.toContain('consent')
    expect(gone.lying()).toEqual([])
  })
  it('does not remove for good what changed on its way, though it lies in the quarantine', async () => {
    const t = bin({ put: (p) => (p === 'C:\\d' ? { id: 'q9', code: 'zmienione', error: 'Zmienił się w ostatniej chwili.' } : null) })
    const r = await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })
    expect(r).toMatchObject({ ok: true, value: { removed: { files: 1, bytes: 5 * MB }, refused: [{ path: 'C:\\d', id: 'q9' }] } })
    expect(t.calls.find(([c]) => c === 'q.ticket')![1]).toEqual({ ids: ['q1'] })
  })
  it('removes also when the list cannot be read after the move: the ticket counts it all the same', async () => {
    const t = bin({ list: () => no('blad', 'Usługa nie odpowiada.') })
    expect(await t.b.erase(S, [t.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: true, value: { removed: { files: 1, bytes: MB, places: 1 } } })
    expect(t.lying()).toEqual([])
  })
})

describe('the own history of starts', () => {
  const NOW = 1.8e12
  const DAY = 86_400_000
  const history = () => createHistory({ file: join(dir, 'usage.json'), log: () => undefined })
  it('remembers what Windows forgets, and reaches back only without a hole', async () => {
    const a = await history().take([{ source: 'prefetch', program: 'C:\\X\\A.EXE', at: NOW - 5 * DAY }], [{ source: 'prefetch', since: NOW - 60 * DAY }], NOW)
    expect(a.coverage).toEqual({ source: 'historia', since: NOW - 60 * DAY })
    // The traces of a later day overlap the last reading: the beginning stays.
    const b = await history().take([{ source: 'bam', program: 'c:\\x\\b.exe', at: NOW + 20 * DAY }], [{ source: 'prefetch', since: NOW - DAY }], NOW + 30 * DAY)
    expect(b.coverage.since).toBe(NOW - 60 * DAY)
    expect(b.traces).toEqual([
      { source: 'historia', program: 'c:\\x\\b.exe', at: NOW + 20 * DAY },
      { source: 'historia', program: 'c:\\x\\a.exe', at: NOW - 5 * DAY }
    ])
    const hole = await history().take([], [{ source: 'prefetch', since: NOW + 40 * DAY }], NOW + 50 * DAY)
    expect(hole.coverage.since).toBe(NOW + 40 * DAY)
    expect((await history().take([], [{ source: 'prefetch', since: null }], NOW + 51 * DAY)).coverage.since).toBeNull()
    // One reading that failed forgets nothing: the next whole one overlaps the last whole one.
    expect((await history().take([], [{ source: 'prefetch', since: NOW + 49 * DAY }], NOW + 52 * DAY)).coverage.since).toBe(NOW + 40 * DAY)
  })
  it('knows when Windows had stopped writing: the old files hide the hole, so everything begins after it (SysMain, D56)', async () => {
    const pf = (at: number) => ({ source: 'prefetch', program: 'C:\\X\\A.EXE', at }) as const
    const clicked = (at: number) => ({ source: 'userassist', program: 'C:\\X\\B.EXE', at }) as const
    const old = NOW - 200 * DAY
    const one = async (at: number, traces: UsageTrace[], since: number | null) => {
      const r = await history().take(traces, [{ source: 'prefetch', since }, { source: 'bam', since: at - 7 * DAY }], at)
      return [r.coverage.since, r.windows.find((c) => c.source === 'prefetch')!.since]
    }
    expect(await one(NOW, [pf(NOW - DAY)], old)).toEqual([old, old])
    // Back from two weeks away: this program was opened a moment ago, and Windows has not written its first trace yet.
    expect(await one(NOW + 14 * DAY, [pf(NOW), clicked(NOW + 14 * DAY - 30_000)], null)).toEqual([null, null])
    expect(await one(NOW + 15 * DAY, [pf(NOW + 15 * DAY)], old)).toEqual([old, old])
    // A program was opened yesterday and left no trace: Windows does not write them now.
    expect(await one(NOW + 60 * DAY, [pf(NOW + 15 * DAY), clicked(NOW + 59 * DAY)], null)).toEqual([null, null])
    const back = NOW + 90 * DAY
    expect(await one(back, [pf(back - DAY), clicked(back - DAY)], old)).toEqual([back, back])
    expect(await one(back + 30 * DAY, [pf(back + 29 * DAY)], old)).toEqual([back, back])
    // Once the files from before the hole are gone, Windows' own beginning is the later one.
    expect(await one(back + 60 * DAY, [pf(back + 59 * DAY)], back + 5 * DAY)).toEqual([back, back + 5 * DAY])
    // Opened during the hole or not, nobody knows.
    const p: ProgramEntry = { id: 'y', name: 'Y', publisher: null, version: null, source: 'windows', installedAt: NOW - 900 * DAY, folder: 'C:\\y', executables: [], claimedBytes: null, canUninstall: true, essential: null, builtIn: false }
    const now = back + 61 * DAY
    const r = await history().take([{ source: 'prefetch', program: 'C:\\Y\\Y.EXE', at: NOW - DAY }], [{ source: 'prefetch', since: old }], now)
    expect(usageOf(p, { traces: r.traces, coverage: [...r.windows, r.coverage], ambiguous: new Set(), now, months: 3 }).state).toBe('nie-wiadomo')
  })
  it('starts anew over a damaged file and never keeps a date from the future', async () => {
    writeFileSync(join(dir, 'usage.json'), '{')
    expect((await history().take([{ source: 'bam', program: 'x', at: NOW + 1 }], [], NOW)).traces).toEqual([])
    expect(JSON.parse(readFileSync(join(dir, 'usage.json'), 'utf8'))).toEqual({ since: null, readAt: 0, last: {} })
  })
})

describe('programs', () => {
  const NOW = Date.now()
  const entry = (o: Partial<ProgramEntry>): Partial<ProgramEntry> => ({ id: 'hklm64:A', name: 'Edytor', publisher: 'Firma', version: '1', source: 'windows', installedAt: NOW - 20 * MONTH_MS, folder: 'C:\\a', executables: ['C:\\a\\b'], claimedBytes: null, canUninstall: true, essential: null, ...o })
  function programs(o: { entries?: Partial<ProgramEntry>[]; after?: Partial<ProgramEntry>[]; agent?: (cmd: string, args: Record<string, unknown>) => HelperReply | null; service?: () => HelperReply; disk?: string; dataFolders?: string[] } = {}) {
    const { engine } = bin()
    let settings: Settings = { updates: { enabled: true }, keep: [], recording: { shortcut: 'Ctrl+Shift+F9' }, frames: { enabled: true }, zoom: 1, programs: { months: 6, keep: {} } }
    let removed = false
    const went: string[] = []
    const api = createPrograms({
      link: {
        agent: async (cmd, args = {}) => {
          const own = o.agent?.(cmd, args)
          if (own) return own
          if (cmd === 'volumes') return ok({ volumes: [{ letter: 'C', path: 'C:\\', serial: o.disk ?? '0011-2233', kind: 'internal' }] })
          if (cmd === 'programs.list') return ok({ entries: removed ? (o.after ?? []) : (o.entries ?? [entry({})]), gaps: [] })
          if (cmd === 'usage.user') return ok({ traces: [{ source: 'userassist', program: 'C:\\A\\B', at: NOW - 9 * MONTH_MS }], coverage: [], gaps: [] })
          if (cmd === 'programs.uninstall') return (removed = true), ok({ gone: true, launcher: false })
          if (cmd === 'files.measure') return ok({ items: (args.paths as string[]).map((path) => ({ path, dir: true, record: 7, seq: 1, bytes: 4096, files: 2 })) })
          return ok()
        },
        service: async () => o.service?.() ?? ok({ traces: [], coverage: [{ source: 'prefetch', since: NOW - 12 * MONTH_MS }], gaps: [] }),
        onEvent: () => () => undefined
      },
      engine: later(engine),
      history: createHistory({ file: join(dir, 'usage.json'), log: () => undefined }),
      settings: { get: () => settings, update: async (change) => (settings = { ...settings, ...change(settings) }) },
      dataFolders: (o.dataFolders ?? []).map((path) => ({ path, whose: 'konto' as const })),
      profile: 'C:\\Users\\Test',
      removed: async (path) => void went.push(path),
      ended: () => undefined,
      now: () => NOW,
      log: () => undefined
    })
    return { api, settings: () => settings, gone: () => removed, went }
  }
  it('joins the size of the scan, the traces and the user’s „Zostaw”', async () => {
    const t = programs()
    expect(await t.api.list()).toMatchObject({ ok: true, value: { months: 6, gaps: [], rows: [{ id: 'hklm64:A', state: 'nieuzywany', bytes: 8 * MB, builtIn: false, lastUsed: { source: 'userassist' } }] } })
    await t.api.keep('hklm64:A', 'na studia')
    expect(await t.api.list()).toMatchObject({ ok: true, value: { rows: [{ state: 'zostaw', keepReason: 'na studia', why: 'Zostawiony przez Ciebie: na studia.' }] } })
    await t.api.keep('hklm64:A', null)
    expect(t.settings().programs.keep).toEqual({})
  })
  it('says „nie wiadomo” and why when the service is missing', async () => {
    const r = await programs({ service: () => no('brak', 'Pomocnik nie jest zainstalowany.') }).api.list()
    expect(r).toMatchObject({ ok: true, value: { rows: [{ state: 'nie-wiadomo' }], gaps: ['Bez pomocnika nie widać części śladów używania programów. Pomocnik nie jest zainstalowany.'] } })
  })
  it('knows the folders of all of them, asks once, and says when some could not be read', async () => {
    let asked = 0
    const hidden = [{ name: 'Składnik', publisher: null, folder: 'D:\\Skladnik' }]
    const t = programs({ agent: (cmd) => (cmd === 'programs.list' ? (asked++, ok({ entries: [entry({ folder: 'D:\\Gry\\Kosmos' }), entry({ id: 'b', folder: null })], hidden, blind: true, gaps: [] })) : null) })
    expect(await t.api.folders()).toEqual({ folders: ['D:\\Gry\\Kosmos', 'D:\\Skladnik'], whole: false })
    await t.api.folders()
    expect(asked).toBe(1)
    expect(await programs({ agent: () => no('blad', 'Nie działa.') }).api.folders()).toEqual({ folders: [], whole: false })
    })
  it('gives no size from the scan of another disk that had this letter before', async () => {
    const size = async (o: Parameters<typeof programs>[0]) => ((await programs(o).api.list()) as { value: { rows: { bytes: number | null }[] } }).value.rows[0]!.bytes
    expect(await size({})).toBe(8 * MB)
    expect(await size({ disk: 'inny' })).toBeNull()
    expect(await size({ agent: (cmd) => (cmd === 'volumes' ? no('blad', 'nie wiadomo') : null) })).toBeNull()
  })
  it('gives no size without a scan of that disk', async () => {
    expect(await programs({ entries: [entry({ folder: 'E:\\x' }), entry({ id: 'b', folder: null })] }).api.list()).toMatchObject({ ok: true, value: { rows: [{ bytes: null, scan: null }, { bytes: null, scan: null }] } })
  })
  it('marks the folder that went with its program, and only that', async () => {
    const away = join(dir, 'nie ma takiego')
    const t = programs({ entries: [entry({ folder: away })] })
    await t.api.uninstall('hklm64:A')
    expect(t.went).toEqual([away])
    // Still there, or never a folder of its own: nothing to mark.
    for (const folder of [dir, null, 'C:\\Users\\Test\\Downloads']) {
      const other = programs({ entries: [entry({ folder })] })
      await other.api.uninstall('hklm64:A')
      expect(other.went).toEqual([])
    }
  })
  it('remembers the folders that went, for the next start too', async () => {
    const file = join(dir, 'removed.json')
    await createRemoved({ file, log: () => undefined }).add('C:\\Gra', 5)
    const again = createRemoved({ file, log: () => undefined })
    await again.add('D:\\Edytor', 9)
    expect(again.list()).toEqual([{ path: 'D:\\Edytor', movedAt: 9, gone: true }, { path: 'C:\\Gra', movedAt: 5, gone: true }])
  })
  it('marks what went only on its own disk, not on another one that had the letter before', async () => {
    const engine = new ScanEngine(join(dir, 'dwa'))
    const ids = ['STARY', 'NOWY'].map((serial, k) => {
      const id = `2222222${k}-2222-3333-4444-555555555555`
      writeFileSync(join(dir, 'd.rss'), buildScan({ tree: { Kosz: { a: MB } }, header: { startedAt: 1000 + k, finishedAt: 2000 + k, volume: { letter: 'D', path: 'D:\\', serial } } }))
      engine.take(id, join(dir, 'd.rss'))
      return id
    })
    const gone = () => ids.map((id) => engine.children(id, 0, { sort: 'name', desc: false, offset: 0, limit: 10 }).rows[0]!.gone)
    const now = { re: 1, ok: true, volumes: [{ letter: null, path: 'D:\\Zamontowany\\', serial: 'INNY', kind: 'internal', fs: 'NTFS' }, { letter: 'D', path: 'D:\\', serial: 'NOWY', kind: 'internal', fs: 'NTFS' }] }
    const file = join(dir, 'removed.json')
    const removed = createRemoved({ file, log: () => undefined })
    await removed.add('D:\\Kosz', 5000, diskAt('d:\\Kosz', now))
    engine.bin(createRemoved({ file, log: () => undefined }).list())
    expect(gone()).toEqual([false, true])
    // An entry of an older version, or one written when the helper was silent, works by its path alone.
    await removed.add('D:\\Kosz', 6000, diskAt('D:\\Kosz', { re: 1, ok: false }))
    engine.bin(removed.list())
    expect(gone()).toEqual([true, true])
  })
  it('looks for what was left only after the program is really gone', async () => {
    const stays = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: true }) : null) })
    expect(await stays.api.uninstall('hklm64:A')).toEqual({ ok: true, value: { gone: false, launcher: true, leftovers: [], gaps: [] } })
    expect(await stays.api.uninstall('nie ma')).toMatchObject({ ok: false, code: 'brak' })
    expect(await stays.api.leftovers('hklm64:A')).toMatchObject({ ok: true, value: { gone: false } })
    // The game is removed in the window of its library: what it left is looked for once it is off the list.
    let there = true
    const game = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: true }) : cmd === 'programs.list' ? ok({ entries: there ? [entry({})] : [], gaps: [] }) : null) })
    expect(await game.api.leftovers('hklm64:A')).toMatchObject({ ok: false, code: 'brak' })
    await game.api.uninstall('hklm64:A')
    there = false
    expect(await game.api.leftovers('hklm64:A')).toMatchObject({ ok: true, value: { gone: true } })
    expect(await game.api.leftovers('hklm64:A')).toMatchObject({ ok: false, code: 'brak' })
    const hole: ReturnType<typeof programs> = programs({ agent: (cmd) => (cmd === 'programs.list' ? ok({ entries: hole.gone() ? [] : [entry({})], gaps: ['Jedna z gier ma nieczytelny opis.'], blind: true }) : null) })
    expect(await hole.api.uninstall('hklm64:A')).toMatchObject({ ok: true, value: { gone: true, leftovers: [], gaps: ['Lista programów jest niepełna, więc nie wiadomo, do kogo należą pozostałe foldery. Jedna z gier ma nieczytelny opis.'] } })
    const blind = programs({ agent: (cmd) => (cmd === 'files.measure' ? no('blad', 'Dysk nie odpowiada.') : null) })
    expect(await blind.api.uninstall('hklm64:A')).toMatchObject({ ok: true, value: { gone: true, leftovers: [] } })
  })
  it('says that nobody waits for the uninstaller any more when the waiting for it is over', async () => {
    let there = true
    const t = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: false, waited: false }) : cmd === 'programs.list' ? ok({ entries: there ? [entry({})] : [], gaps: [] }) : null) })
    expect(await t.api.uninstall('hklm64:A')).toEqual({ ok: true, value: { gone: false, launcher: false, waited: false, leftovers: [], gaps: [] } })
    // It may still finish: what it left is looked for then.
    there = false
    expect(await t.api.leftovers('hklm64:A')).toMatchObject({ ok: true, value: { gone: true } })
    const last: ReturnType<typeof programs> = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: true, launcher: false, waited: false }) : null) })
    expect(await last.api.uninstall('hklm64:A')).toMatchObject({ ok: true, value: { gone: true, waited: false, gaps: [expect.stringContaining('przestał czekać na deinstalator')] } })
  })
  it('leaves out of the kept result the folders that are gone since', async () => {
    const data = join(dir, 'dane')
    // The path is made with „\\”, which on Linux is one name beside the folder that is listed; on Windows both are the same.
    const path = `${data}\\Edytor`
    mkdirSync(join(data, 'Edytor'), { recursive: true })
    mkdirSync(path, { recursive: true })
    const agent = (cmd: string): HelperReply | null => (cmd === 'programs.list' ? ok({ entries: t.gone() ? [] : [entry({ folder: 'C:\\Programy\\Edytor' })], gaps: [] }) : null)
    const t: ReturnType<typeof programs> = programs({ agent, dataFolders: [data] })
    await t.api.uninstallMany(['hklm64:A'])
    const found = async () => (await t.api.queue())[0]!.result!.leftovers.map((l) => l.path)
    expect(await found()).toEqual([path])
    rmSync(path, { recursive: true })
    expect(await found()).toEqual([])
  })
  it('says of a folder left behind what is not known about it', async () => {
    const data = join(dir, 'dane')
    const path = `${data}\\Edytor`
    for (const p of [join(data, 'Edytor'), path]) mkdirSync(p, { recursive: true })
    const t: ReturnType<typeof programs> = programs({
      dataFolders: [data],
      agent: (cmd) => (cmd === 'programs.list' ? ok({ entries: t.gone() ? [] : [entry({ folder: 'C:\\Programy\\Edytor' })], gaps: [] }) : cmd === 'files.measure' ? ok({ items: [{ path, dir: true, record: 0, seq: 0, bytes: 1, files: 1, note: 'Nie wiadomo, czy są tu skróty.' }] }) : null)
    })
    expect(await t.api.uninstall('hklm64:A')).toMatchObject({ ok: true, value: { leftovers: [{ path }], gaps: [`${path}: Nie wiadomo, czy są tu skróty.`] } })
  })
  it('tells a lost agent from an uninstaller that failed', async () => {
    const lost = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? no('blad', 'Program pomocniczy rs-agent.exe przestał działać.', { lost: true }) : null) })
    expect(await lost.api.uninstall('hklm64:A')).toMatchObject({ ok: false, code: 'agent', error: 'Program pomocniczy rs-agent.exe przestał działać. RegulatedSpace przestał czekać na deinstalator programu „Edytor”, więc nie wie, czy skończył. Jeśli jego okno jest otwarte, dokończ w nim.' })
    // Without the helper nothing was opened: neither when the command could not be sent, nor when already the list could not be read.
    const untouched = { ok: false, code: 'nie-otwarty', error: 'Program pomocniczy rs-agent.exe nie działa. Deinstalator się nie otworzył, więc z tym programem nic się nie stało.' }
    for (const dead of ['programs.uninstall', 'programs.list']) {
      const t = programs({ agent: (cmd) => (cmd === dead ? no('blad', 'Program pomocniczy rs-agent.exe nie działa.', { lost: true, sent: false }) : null) })
      expect(await t.api.uninstall('hklm64:A'), dead).toEqual(untouched)
      expect(await t.api.leftovers('hklm64:A'), dead).toMatchObject({ ok: false, code: 'brak' })
    }
    const failed = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? no('blad', 'Nie da się uruchomić pliku.') : null) })
    expect(await failed.api.uninstall('hklm64:A')).toEqual({ ok: false, code: 'blad', error: 'Nie da się uruchomić pliku.' })
  })
  it('takes the uninstaller of a game that left it listed for one that opened its library', async () => {
    const launcher = async (source: ProgramEntry['source']) => {
      const t = programs({ entries: [entry({ source })], agent: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: false, waited: true }) : null) })
      const r = await t.api.uninstall('hklm64:A')
      return [r.ok && r.value.launcher, (await t.api.leftovers('hklm64:A')).ok]
    }
    for (const source of ['ubisoft', 'riot', 'ea', 'gog'] as const) expect(await launcher(source), source).toEqual([true, true])
    // An ordinary one opens no library, but its program may still go a moment later.
    for (const source of ['windows', 'store'] as const) expect(await launcher(source), source).toEqual([false, true])
  })
})

describe('foldersOf', () => {
  // The paths of Windows are only made with „\\”: on Linux such a name is one folder, which is enough here.
  it('gives nothing for folders that cannot be read', async () => {
    mkdirSync(join(dir, 'x'))
    expect(await foldersOf([{ path: join(dir, 'brak'), whose: 'konto' }], 'C:\\nie\\ma')).toEqual([])
  })
})

describe('the root of a folder', () => {
  it('goes with what lies in it, and with an installation there as well', async () => {
    const root = { path: dir, whose: 'konto' as const }
    mkdirSync(join(dir, 'x'))
    expect(await foldersOf([root], `${dir}\\Programs\\x`)).toEqual([{ path: `${dir}\\x`, inside: [], root }])
    mkdirSync(`${dir}\\Programs\\`, { recursive: true })
    mkdirSync(join(`${dir}\\Programs\\`, 'x'))
    expect(await foldersOf([root], `${dir}\\Programs\\x`)).toContainEqual({ path: `${dir}\\Programs\\x`, inside: [], root })
  })
})

describe('„Usuń trwale” for what the program has measured itself', () => {
  const left = (path: string): PutItem => ({ path, record: 7, seq: 1, bytes: MB, files: 1 })

  it('goes through the quarantine and away, with one consent', async () => {
    const t = bin()
    expect(await t.b.eraseMeasured([left('C:\\x'), left('C:\\y')], 'Pozostałość')).toEqual({ ok: true, value: { removed: { files: 2, bytes: 2 * MB, places: 2 }, refused: [] } })
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
    expect(t.lying()).toEqual([])
  })

  it('without the consent it is back at its place; a damaged list stops it before anything moves', async () => {
    const t = bin({ consent: () => no('zgoda', 'Nie.') })
    expect(await t.b.eraseMeasured([left('C:\\x')], 'Pozostałość')).toEqual({ ok: false, code: 'zgoda', error: 'Nie. Pliki wróciły na swoje miejsce.' })
    expect(t.lying()).toEqual([])
    const damaged = bin({ problem: 'damaged' })
    expect(await damaged.b.eraseMeasured([left('C:\\x')], 'Pozostałość')).toMatchObject({ ok: false, code: 'odmowa' })
    expect(damaged.names()).not.toContain('q.put')
  })

  it('names what stayed in the quarantine when the rest came back', async () => {
    const t = bin({ consent: () => no('zgoda', 'Nie.'), put: (path) => (path === 'C:\\y' ? { id: 'q9', code: 'zmienione', error: 'Zmienił się w ostatniej chwili.' } : null) })
    expect(await t.b.eraseMeasured([left('C:\\x'), left('C:\\y')], 'Pozostałość')).toEqual({ ok: false, code: 'zgoda', error: 'Nie. Pliki wróciły na swoje miejsce. W kwarantannie leży to, co zmieniło się po drodze: C:\\y.' })
  })

  it('after a part was removed, says what never left its place', async () => {
    let t: ReturnType<typeof bin>
    t = bin({ consent: () => (t.purged(1), no('blad', 'Nie wszystko.')), put: (path) => (path === 'C:\\z' ? { code: 'uzywane', error: 'Otwarty w innym programie.' } : null) })
    const r = await t.b.eraseMeasured([left('C:\\x'), left('C:\\y'), left('C:\\z')], 'Pozostałość')
    expect(r).toMatchObject({ ok: false, code: 'czesciowo', stayed: ['C:\\z'], error: expect.stringMatching(/Usunięto trwale: 1\spozycja z 2\. .* Na swoim miejscu zostało: C:\\z\.$/) as string })
  })

  it('„Przerwij” just before the consent still means that nobody is asked', async () => {
    let t: ReturnType<typeof bin>
    t = bin({ service: (cmd) => (cmd === 'q.ticket' && void t.b.stop(), null) })
    expect(await t.b.eraseMeasured([left('C:\\x')], 'Pozostałość')).toMatchObject({ ok: false, code: 'przerwane', error: 'Przerwano. Nic nie zostało usunięte. Pliki wróciły na swoje miejsce.' })
    expect(t.names()).toContain('q.ticket')
    expect(t.names()).not.toContain('consent')
    expect(t.lying()).toEqual([])
  })

  it('more than one consent can take is refused before anything moves', async () => {
    const t = bin()
    expect(await t.b.eraseMeasured(Array.from({ length: 200_001 }, (_, i) => left(`C:\\${i}`)), 'Pozostałość')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/najwyżej 200\s000\srzeczy, a tu jest ich 200\s001/) as string })
    expect(t.names()).not.toContain('q.put')
  })
})

describe('several steps as one operation', () => {
  const thing = (path: string): PutItem => ({ path, record: 7, seq: 1, bytes: MB, files: 1 })

  it('„Przerwij” in the only part is not lost: nobody is asked and everything goes back', async () => {
    const t = bin()
    const r = await t.b.together(async (steps) => {
      const moved = await steps.put([thing('C:\\x')], 'Duplikat')
      await t.b.stop()
      return moved.ok ? steps.eraseMoved(moved.value) : moved
    })
    expect(r).toMatchObject({ ok: false, code: 'przerwane', error: 'Przerwano. Nic nie zostało usunięte. Pliki wróciły na swoje miejsce.' })
    expect(t.names()).not.toContain('consent')
    expect(t.lying()).toEqual([])
  })

  it('between the steps it is still busy, and nothing else gets in', async () => {
    const t = bin()
    const r = await t.b.together(async (steps) => {
      const moved = await steps.put([thing('C:\\x')], 'Duplikat')
      expect(t.b.busy()).not.toBeNull()
      expect(await t.b.restore(['q1'])).toMatchObject({ ok: false, code: 'zajete' })
      return moved.ok ? steps.eraseMoved(moved.value) : moved
    })
    expect(r).toMatchObject({ ok: true, value: { removed: { files: 1, places: 1 } } })
    expect(t.b.busy()).toBeNull()
  })

  it('a step back works after „Przerwij” too, and does not take it away', async () => {
    const t = bin()
    const r = await t.b.together(async (steps) => {
      await steps.put([thing('C:\\x'), thing('C:\\y')], 'Czyszczenie')
      await t.b.stop()
      expect(await steps.restore(['q1'], [], false)).toMatchObject({ ok: true, value: [{ id: 'q1', path: 'C:\\x' }] })
      return steps.eraseMoved([{ path: 'C:\\y', id: 'q2' }])
    })
    expect(r).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.lying()).toEqual([])
  })
})

describe('a removal for good that takes its time', () => {
  const thing = (path: string, o: Partial<PutItem> = {}): PutItem => ({ path, record: 7, seq: 1, bytes: MB, files: 1, ...o })
  const lies = (n: number, o: Partial<QuarantineItem> = {}): QuarantineItem[] => Array.from({ length: n }, (_, i) => ({ id: `q${i + 1}`, path: `C:\\x\\${i + 1}`, dir: false, bytes: 1, files: 1, movedAt: i + 1, expired: false, reason: '', ...o }))
  afterEach(() => void vi.useRealTimers())

  it('counts in parts under one consent, tells how far it is, and can be broken off before Windows asks', async () => {
    const asked: Record<string, unknown>[] = []
    let files = 0
    const parts = (cmd: string, a: Record<string, unknown>): HelperReply | null => {
      if (cmd !== 'q.ticket') return null
      asked.push({ n: (a.ids as string[]).length, draft: a.draft, more: a.more })
      files += (a.ids as string[]).length
      return a.more ? ok({ left: [], files, bytes: files, draft: `szkic${asked.length}` }) : ok({ left: [], files, bytes: files, ticketId: 't1', paths: [], summary: 'Usuń trwale' })
    }
    const t = bin({ service: parts })
    t.lie(lies(4500))
    const told: string[] = []
    t.b.onProgress((p) => p && told.push(`${p.what} ${p.done}/${p.total}`))
    expect(await t.b.purge(lies(4500).map((i) => i.id), { files: 4500, bytes: 4500 })).toMatchObject({ ok: true, value: { files: 4500 } })
    expect(asked).toEqual([{ n: 2000, draft: undefined, more: true }, { n: 2000, draft: 'szkic1', more: true }, { n: 500, draft: 'szkic2', more: undefined }])
    expect(told).toEqual(['liczenie 0/4500', 'liczenie 2000/4500', 'liczenie 4000/4500', 'zgoda 0/4500'])
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)

    const s = bin({ service: parts })
    s.lie(lies(4500))
    s.b.onProgress((p) => p?.what === 'liczenie' && p.done === 2000 && void s.b.stop())
    expect(await s.b.purge(lies(4500).map((i) => i.id), { files: 4500, bytes: 4500 })).toEqual({ ok: false, code: 'przerwane', error: 'Przerwano. Nic nie zostało usunięte.' })
    expect(s.names()).not.toContain('consent')
  })

  it('names what may not go before Windows asks about the rest', async () => {
    const left = [{ id: 'q2', path: 'C:\\x\\2', code: 'zmienione', error: 'W kwarantannie przybyło plików.' }]
    const t = bin({ service: (cmd, a) => (cmd === 'q.ticket' ? ok({ left: (a.ids as string[]).includes('q2') ? left : [], files: 1, bytes: 1, ticketId: 't1', paths: [], summary: 'Usuń trwale' }) : null) })
    t.lie(lies(2))
    expect(await t.b.purge(['q1', 'q2'], { files: 2, bytes: 2 })).toMatchObject({ ok: false, code: 'zmienione', now: { files: 1, bytes: 1 }, left: [{ id: 'q2', path: 'C:\\x\\2', error: 'W kwarantannie przybyło plików.' }] })
    expect(t.names()).not.toContain('consent')
    expect(await t.b.purge(['q1'], { files: 1, bytes: 1 })).toMatchObject({ ok: true })
  })

  it('shows what rs-admin says of itself, and „Przerwij” reaches it', async () => {
    vi.useFakeTimers()
    let end: () => void = () => undefined
    const states = [{ state: 'zgoda' }, { state: 'kolejka', files: 0, ofFiles: 9 }, { state: 'usuwanie', things: 1, ofThings: 2, files: 4, ofFiles: 9 }]
    let over = false
    const t = bin({
      takes: () => new Promise<void>((done) => (end = done)),
      consent: () => no('przerwane' as never, 'Przerwano. To, co nie zdążyło zniknąć, nadal leży w kwarantannie.'),
      service: (cmd) =>
        cmd === 'q.purging' ? ok(over ? { state: 'koniec', gone: 1, files: 1, bytes: 1, left: [{ id: 'q2', path: 'C:\\x\\2', error: 'usuwanie zostało przerwane' }] } : (states.length > 1 ? states.shift()! : states[0]!)) : cmd === 'q.purgeStop' ? ((over = true), end(), ok({ stopping: true })) : null
    })
    t.lie(lies(2))
    const told: unknown[] = []
    t.b.onProgress((p) => p && told.push(p))
    const r = t.b.purge(['q1', 'q2'], { files: 2, bytes: 2 })
    await vi.advanceTimersByTimeAsync(2500)
    expect(told).toEqual([
      { what: 'liczenie', done: 0, total: 2 },
      { what: 'zgoda', done: 0, total: 2 },
      { what: 'kolejka', done: 0, total: 0, files: { done: 0, total: 9 } },
      { what: 'usuwanie', done: 1, total: 2, files: { done: 4, total: 9 } }
    ])
    expect(t.b.busy()).toMatchObject({ what: 'Trwa trwałe usuwanie.', loss: expect.stringContaining('dokończy się samo') as string })
    await t.b.stop()
    // What went is gone, and what stayed is named: no failure, and no „nie wiadomo”.
    expect(await r).toEqual({ ok: true, value: { files: 1, bytes: 1, left: [{ id: 'q2', path: 'C:\\x\\2', error: 'usuwanie zostało przerwane', code: 'przerwane' }] } })
  })

  it('waits for the end also when the agent died on the way, because rs-admin did not', async () => {
    vi.useFakeTimers()
    const states: Record<string, unknown>[] = [{ state: 'usuwanie', things: 1, ofThings: 2 }, { state: 'usuwanie', things: 2, ofThings: 2 }, { state: 'koniec', gone: 2, files: 2, bytes: 2, left: [] }]
    const t = bin({ consent: () => no('blad', 'Program pomocniczy rs-agent.exe przestał działać.', { lost: true }), service: (cmd) => (cmd === 'q.purging' ? ok(states.length > 1 ? states.shift() : states[0]) : null) })
    t.lie(lies(2))
    const r = t.b.purge(['q1', 'q2'], { files: 2, bytes: 2 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await r).toEqual({ ok: true, value: { files: 2, bytes: 2, left: [] } })
  })

  it('without an answer in the window of Windows nothing goes back: it waits, and can be asked about again', async () => {
    const clock = vi.spyOn(performance, 'now')
    let now = 0
    clock.mockImplementation(() => now)
    try {
      let answers = false
      const t = bin({ consent: () => (answers ? ok() : ((now += 121_000), no('zgoda', 'Nie wyrażono zgody w oknie Windowsa.'))) })
      const r = await t.b.eraseMeasured([thing('C:\\x', { files: 3 }), thing('C:\\y')], 'Pozostałość')
      expect(r).toEqual({ ok: false, code: 'bez-odpowiedzi', error: 'Nikt nie odpowiedział w oknie zgody Windowsa, więc zamknęło się samo. Nic nie zostało usunięte. Pliki leżą teraz w kwarantannie.', waiting: [{ id: 'q1', path: 'C:\\x', files: 3, bytes: MB }, { id: 'q2', path: 'C:\\y', files: 1, bytes: MB }] })
      expect(t.names()).not.toContain('q.restore')
      answers = true
      expect(await t.b.purge(['q1', 'q2'], { files: 4, bytes: 2 * MB })).toMatchObject({ ok: true, value: { files: 4 } })
      expect(t.lying()).toEqual([])
    } finally {
      clock.mockRestore()
    }
  })

  it('a busy quarantine or a ticket that could not be made is no „Nie” either', async () => {
    const busy = bin({ consent: () => no('zajete', 'Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę.') })
    expect(await busy.b.erase(S, [busy.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: false, code: 'zajete', error: 'Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę. Pliki leżą teraz w kwarantannie.', waiting: [{ id: 'q1', path: 'C:\\d', files: 1, bytes: MB }] })
    const ticket = bin({ service: (cmd) => (cmd === 'q.ticket' ? no('blad', 'Usługa nie odpowiada.') : null) })
    expect(await ticket.b.erase(S, [ticket.node('C:\\d')], { files: 1, bytes: MB })).toMatchObject({ ok: false, error: 'Usługa nie odpowiada. Nic nie zostało usunięte. Pliki leżą teraz w kwarantannie.', waiting: [{ id: 'q1' }] })
    expect([...busy.names(), ...ticket.names()]).not.toContain('q.restore')
  })

  it('one thing that cannot be removed stays in the quarantine with its reason, and the others go', async () => {
    const t = bin({ consent: () => no('czesciowo', 'Części rzeczy nie udało się usunąć.'), service: (cmd) => (cmd === 'q.purging' ? ok({ state: 'koniec', gone: 1, files: 1, bytes: MB, left: [{ id: 'q2', path: 'C:\\y', error: 'Plik jest używany.' }] }) : null) })
    expect(await t.b.eraseMeasured([thing('C:\\x'), thing('C:\\y')], 'Pozostałość')).toEqual({ ok: true, value: { removed: { files: 1, bytes: MB, places: 1 }, refused: [{ path: 'C:\\y', id: 'q2', code: 'zostalo', error: 'Plik jest używany.' }] } })
    expect(t.names()).not.toContain('q.restore')
  })

  it('when nothing could be removed, says why of each, also of what never got to the ticket', async () => {
    const busy = [2, 3].map((n) => ({ id: `q${n}`, path: `C:\\${n}`, error: 'Plik jest używany.' }))
    const t = bin({
      consent: () => no('czesciowo', 'Części rzeczy nie udało się usunąć.'),
      service: (cmd) =>
        cmd === 'q.ticket'
          ? ok({ left: [{ id: 'q1', path: 'C:\\1', code: 'zmienione', error: 'Przybyło plików.' }], files: 2, bytes: 2 * MB, ticketId: 't1', paths: [], summary: 'Usuń trwale' })
          : cmd === 'q.purging'
            ? ok({ state: 'koniec', gone: 0, files: 0, bytes: 0, left: busy })
            : null
    })
    expect(await t.b.eraseMeasured([1, 2, 3].map((n) => thing(`C:\\${n}`)), 'Pozostałość')).toEqual({
      ok: true,
      value: { removed: { files: 0, bytes: 0, places: 0 }, refused: [{ path: 'C:\\1', id: 'q1', code: 'zostalo', error: 'Przybyło plików.' }, ...busy.map((l) => ({ ...l, code: 'zostalo' }))] }
    })
    expect(t.names()).not.toContain('q.restore')
  })

  it('a reason the service had no room for is not invented and not left out', async () => {
    const t = bin({ service: (cmd) => (cmd === 'q.ticket' ? ok({ left: [{ id: 'q2' }], files: 1, bytes: 1, ticketId: 't1', paths: [], summary: 'Usuń trwale' }) : null) })
    t.lie(lies(2))
    await t.b.list()
    expect(await t.b.purge(['q1', 'q2'], { files: 2, bytes: 2 })).toMatchObject({ ok: false, left: [{ id: 'q2', path: 'C:\\x\\2', error: 'Nie da się jej teraz usunąć. Takich rzeczy jest za dużo, żeby podać powód każdej.' }] })
  })
})

describe('the reading of the quarantine', () => {
  const lying = (id: string): QuarantineItem => ({ id, path: `C:\\${id}`, dir: false, bytes: 1, files: 1, movedAt: 1, expired: false, reason: '' })

  it('tells what was read after a change, so that nobody reads it a second time', async () => {
    const t = bin()
    const told: unknown[] = []
    t.b.onChange((now) => told.push(now.ok && now.value.items.map((i) => i.path)))
    await t.b.put(S, [t.node('C:\\d')])
    expect(told).toEqual([['C:\\d']])
    expect(t.names().filter((c) => c === 'q.list')).toHaveLength(1)
  })

  it('many questions at once are one reading under way and one after it', async () => {
    const t = bin()
    t.lie([lying('q1')])
    const all = await Promise.all(Array.from({ length: 10 }, () => t.b.list()))
    expect(all.every((r) => r.ok && r.value.items.length === 1)).toBe(true)
    expect(t.names().filter((c) => c === 'q.list').length).toBeLessThanOrEqual(2)
  })

  it('does not wait for a silent network disk: it says so, and tells the rest when it comes', async () => {
    vi.useFakeTimers()
    try {
      let answer: (r: HelperReply) => void = () => undefined
      const t = bin({ far: () => new Promise((done) => (answer = done)) })
      t.lie([lying('q1')])
      const told: unknown[] = []
      t.b.onChange((now) => told.push(now))
      const r = t.b.list()
      await vi.advanceTimersByTimeAsync(3100)
      expect(await r).toMatchObject({ ok: true, value: { items: [{ id: 'q1' }], netGaps: [expect.stringContaining('jeszcze nie odpowiedziały')] } })
      expect(told).toEqual([])
      answer(ok({ items: [], total: 0, version: 1, gaps: [] }))
      await vi.advanceTimersByTimeAsync(10)
      expect(told).toMatchObject([{ ok: true, value: { items: [{ id: 'q1' }], gaps: [] } }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('knows what was removed for good also from an entry that says itself when the thing had come', async () => {
    const at = Date.now()
    const t = bin({ journal: [{ id: '1', at, what: 'usuniecie', summary: '', path: 'C:\\a\\b', files: 1, bytes: 1, ok: true, undo: null, movedAt: at - 5 }] })
    await t.b.list()
    expect(t.b.moved()).toEqual([{ path: 'C:\\a\\b', movedAt: at - 5, gone: true }])
  })
})

describe('a part without an answer', () => {
  const things = (n: number, name = 'f'): PutItem[] => Array.from({ length: n }, (_, i) => ({ path: `C:\\Temp\\${name}${i}.tmp`, record: i + 1, seq: 1, bytes: 10, files: 1 }))
  const of = (path: string, movedAt: number, id: string): QuarantineItem => ({ id, path, dir: false, bytes: 10, files: 1, movedAt, expired: false, reason: '' })
  type Row = { id?: string; path?: string; code?: string; error?: string }
  const rows = (r: { ok: boolean; value?: unknown }): Row[] => {
    expect(r).toMatchObject({ ok: true })
    return r.value as Row[]
  }
  /** What was said of each thing, told apart as the windows do. */
  const sort = (all: Row[]) => ({ moved: all.filter((r) => r.id && !r.error).map((r) => r.id), stayed: all.filter((r) => r.error && r.code !== 'nie-wiadomo').length, unknown: all.filter((r) => r.code === 'nie-wiadomo').length })
  /** The service ends in the middle of the second part. */
  const second = (after: number, which: 'q.put' | 'q.restore' = 'q.put') => (cmd: string, call: number) => (cmd === which && call === 2 ? after : undefined)
  const sent = (t: ReturnType<typeof bin>, cmd = 'q.put') => t.calls.filter(([c]) => c === cmd).map(([, a]) => a as { items?: PutItem[]; ids?: string[] })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('is looked for in the list: what went has its number, the rest says why it stayed, and nothing is sent again', async () => {
    const t = bin({ dies: second(17) })
    const all = rows(await t.b.putMeasured(things(200), 'Próba'))
    expect(all).toHaveLength(200)
    expect(sort(all)).toEqual({ moved: t.lying().map((q) => q.id), stayed: 143, unknown: 0 })
    expect(t.lying()).toHaveLength(57)
    for (const r of all) if (r.id) expect(t.lying().find((q) => q.id === r.id)!.path).toBe(r.path)
    expect(all.find((r) => r.error)).toMatchObject({ code: 'blad', error: BROKE })
    const asked = sent(t).flatMap((a) => a.items!.map((i) => i.path))
    expect(new Set(asked).size).toBe(asked.length)
    expect(sent(t)).toHaveLength(2)
    // „Cofnij”.
    expect(rows(await t.b.restore(all.flatMap((r) => r.id ?? []))).every((r) => !r.error)).toBe(true)
    expect(t.lying()).toEqual([])
  })
  it('also when it is the first and the only one', async () => {
    const t = bin({ dies: (cmd, call) => (cmd === 'q.put' && call === 1 ? 3 : undefined) })
    expect(sort(rows(await t.b.putMeasured(things(5), 'Próba')))).toEqual({ moved: ['q1', 'q2', 'q3'], stayed: 2, unknown: 0 })
    // Where nothing went, all of it is one failure, as before.
    const none = bin({ dies: () => 0 })
    expect(await none.b.putMeasured(things(5), 'Próba')).toEqual({ ok: false, code: 'blad', error: BROKE })
  })
  it('of „Usuń…” on the page „Dysk”', async () => {
    const t = bin({ dies: () => 1 })
    expect(await t.b.put(S, [t.node('C:\\a\\b'), t.node('C:\\d')])).toMatchObject({ ok: true, value: [{ path: 'C:\\a\\b', id: 'q1' }, { path: 'C:\\d', code: 'blad', error: BROKE }] })
  })
  it('is not taken for the same path moved earlier, whether the list was read before or not', async () => {
    for (const read of [true, false]) {
      const t = bin({ dies: () => 1 })
      const [a, b] = things(2)
      t.lie([of(a!.path, Date.now() - 60_000, 'dawne1'), of(b!.path, Date.now() - 60_000, 'dawne2')])
      if (read) await t.b.list()
      expect(rows(await t.b.putMeasured([a!, b!], 'Próba'))).toEqual([{ path: a!.path, id: 'q1' }, { path: b!.path, code: 'blad', error: BROKE }])
    }
    // One that came a moment before is known from the list.
    const t = bin({ dies: () => 0 })
    t.lie([of(things(1)[0]!.path, Date.now(), 'dawne')])
    await t.b.list()
    expect(await t.b.putMeasured(things(1), 'Próba')).toMatchObject({ ok: false, error: BROKE })
  })
  it('a name that differs only by the size of its letters is the same thing, unless the other one is there too', async () => {
    const t = bin({ service: (cmd) => (cmd === 'q.put' ? (t.lie([of('C:\\TEMP\\Raport.TXT', Date.now(), 'q1')]), no('blad', BROKE)) : null) })
    const one = { ...things(1)[0]!, path: 'C:\\Temp\\raport.txt' }
    expect(rows(await t.b.putMeasured([one], 'Próba'))).toEqual([{ path: one.path, id: 'q1' }])
    const two = bin({ dies: () => 1 })
    expect(rows(await two.b.putMeasured([{ ...one, path: 'C:\\Temp\\RAPORT.txt' }, one], 'Próba'))).toEqual([{ path: 'C:\\Temp\\RAPORT.txt', id: 'q1' }, { path: one.path, code: 'blad', error: BROKE }])
  })
  it('is found also when the clock was set back on the way', async () => {
    const real = Date.now
    let back = 0
    vi.spyOn(Date, 'now').mockImplementation(() => real.call(Date) - back)
    const t = bin({ dies: () => ((back = 3_600_000), 1) })
    expect(sort(rows(await t.b.putMeasured(things(2), 'Próba')))).toEqual({ moved: ['q1'], stayed: 1, unknown: 0 })
  })
  it('without a list nobody knows: neither moved nor left, with a word where to look', async () => {
    vi.useFakeTimers()
    const t = bin({ dies: second(17), list: () => no('blad', 'Usługa pomocnika nie działa.') })
    const work = t.b.putMeasured(things(200), 'Próba')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    const all = rows(await work)
    const part = sent(t)[1]!.items!.length
    expect(sort(all)).toMatchObject({ unknown: part, stayed: 160 - part })
    expect(all.filter((r) => r.id)).toHaveLength(40)
    expect(all.find((r) => r.code === 'nie-wiadomo')!.error).toBe(`${BROKE} Nie wiadomo, czy ta rzecz jest już w kwarantannie, czy nadal na swoim miejscu. Sprawdź to na ekranie „Kwarantanna”.`)
    expect(sent(t)).toHaveLength(2)
  })
  it('waits for a service that comes back after a while', async () => {
    vi.useFakeTimers()
    let silent = 20
    const t = bin({ dies: () => 2, list: () => (silent-- > 0 ? no('blad', 'Usługa pomocnika nie działa.') : null) })
    const work = t.b.putMeasured(things(5), 'Próba')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sort(rows(await work))).toEqual({ moved: ['q1', 'q2'], stayed: 3, unknown: 0 })
  })
  /** How long it took by the clock of the computer, and what came of it. */
  const timed = async <T>(work: Promise<T>): Promise<{ r: T; took: number }> => {
    const since = performance.now()
    const end = work.then((r) => ({ r, took: performance.now() - since }))
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    return end
  }
  it('a command that was never sent did nothing: its own error at once, and no question after it', async () => {
    vi.useFakeTimers()
    const WHY = 'Usługa pomocnika nie była gotowa na czas. Nic się nie zmieniło, spróbuj jeszcze raz.'
    for (const o of [{ sent: false as const }, { sent: false as const, lost: true as const }]) {
      const t = bin({ service: (cmd) => (cmd === 'q.list' ? null : no('blad', WHY, o)) })
      const { r, took } = await timed(t.b.putMeasured(things(3), 'Próba'))
      expect([r, took < 1000]).toEqual([{ ok: false, code: 'blad', error: WHY }, true])
      expect(t.names().filter((c) => !c.endsWith('.list'))).toEqual(['q.put'])
      t.lie([of('C:\\Temp\\f0.tmp', 1, 's0')])
      const back = await timed(t.b.restore(['s0']))
      expect([back.r, back.took < 1000]).toEqual([{ ok: false, code: 'blad', error: WHY }, true])
    }
    // With a service that is off for good what has moved already says so, and the rest stays with the same words.
    const t = bin({ service: (cmd) => (cmd === 'q.put' && sent(t).length > 1 ? no('blad', WHY, { sent: false }) : null) })
    const { r, took } = await timed(t.b.putMeasured(things(50), 'Próba'))
    expect(sort(rows(r))).toMatchObject({ stayed: 10, unknown: 0 })
    expect([...new Set(rows(r).flatMap((x) => x.error ?? []))]).toEqual([WHY])
    expect(took).toBeLessThan(1000)
  })
  it('a question that was never sent does not end the search for the part before it', async () => {
    vi.useFakeTimers()
    let asks = 0
    const t = bin({ dies: () => 2, service: (cmd) => (cmd === 'q.allowBack' && ++asks < 5 ? no('blad', 'Usługa pomocnika nie wystartowała na czas.', { sent: false }) : null) })
    const { r } = await timed(t.b.putMeasured(things(5), 'Próba'))
    expect(sort(rows(r))).toEqual({ moved: ['q1', 'q2'], stayed: 3, unknown: 0 })
  })
  it('two minutes are enough for a question that nobody ever answers', async () => {
    vi.useFakeTimers()
    const t = bin({ dies: () => 1, service: (cmd) => (cmd === 'q.allowBack' ? new Promise<HelperReply>(() => undefined) : null) })
    const { r, took } = await timed(t.b.putMeasured(things(3), 'Próba'))
    expect(sort(rows(r))).toEqual({ moved: [], stayed: 0, unknown: 3 })
    expect(took).toBeLessThanOrEqual(125_000)
    expect(t.b.busy()).toBeNull()
    expect(t.names().filter((c) => c === 'q.allowBack')).toHaveLength(1)
  })
  it('the steps of one operation wait two minutes together, and after that nothing more is sent', async () => {
    vi.useFakeTimers()
    const t = bin({ dies: () => 1, service: (cmd) => (cmd === 'q.allowBack' ? no('blad', BROKE) : null) })
    const { r, took } = await timed(t.b.together(async (steps) => ({ ok: true as const, value: [await steps.put(things(3), 'Jeden'), await steps.put(things(2, 'g'), 'Dwa'), await steps.put(things(2, 'h'), 'Trzy')] })))
    expect(took).toBeGreaterThanOrEqual(119_000)
    expect(took).toBeLessThanOrEqual(125_000)
    expect(sent(t)).toHaveLength(1)
    expect(r.ok && r.value.map((s) => (s.ok ? s.value.map((x) => x.code) : s.error))).toEqual([['nie-wiadomo', 'nie-wiadomo', 'nie-wiadomo'], 'Pomocnik nie odpowiada. Spróbuj ponownie za chwilę.', 'Pomocnik nie odpowiada. Spróbuj ponownie za chwilę.'])
    // The next operation has two minutes of its own.
    const next = bin({ dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? 1 : undefined) })
    expect(rows(await next.b.putMeasured(things(1), 'x'))).toHaveLength(1)
    expect(sort(rows(await next.b.putMeasured(things(3, 'g'), 'x')))).toEqual({ moved: ['q2'], stayed: 2, unknown: 0 })
  })
  it('what the window reads in the middle of a part is not what was there before it', async () => {
    const gaps: string[] = []
    let cut = (): void => undefined
    const t: ReturnType<typeof bin> = bin({
      gaps,
      service: (cmd, args) => {
        if (cmd !== 'q.put') return null
        t.lie([of((args.items as PutItem[])[0]!.path, Date.now(), 'q1')])
        gaps.push('Dysk C: nie dał się odczytać.')
        return new Promise((done) => (cut = () => done(no('blad', BROKE))))
      }
    })
    await t.b.list()
    const work = t.b.putMeasured(things(3), 'Próba')
    await new Promise((r) => setTimeout(r, 20))
    await t.b.list()
    cut()
    expect(sort(rows(await work))).toEqual({ moved: ['q1'], stayed: 0, unknown: 2 })
  })
  it('„Przerwij” ends that waiting, also when the list is silent', async () => {
    for (const list of [() => no('blad', 'Usługa pomocnika nie działa.'), () => new Promise<HelperReply>(() => undefined)]) {
      vi.useFakeTimers()
      const t = bin({ dies: () => 2, service: (cmd) => (cmd === 'q.list' ? list() : null) })
      const work = t.b.putMeasured(things(5), 'Próba')
      await vi.advanceTimersByTimeAsync(5000)
      expect(t.b.busy()).not.toBeNull()
      await t.b.stop()
      await vi.advanceTimersByTimeAsync(3000)
      expect(t.b.busy()).toBeNull()
      expect(sort(rows(await work))).toEqual({ moved: [], stayed: 0, unknown: 5 })
      vi.useRealTimers()
    }
  })
  it('a refusal to show the list is not waited out', async () => {
    const t = bin({ dies: () => 2, list: () => no('odmowa', 'To konto nie ma dostępu do pomocnika.') })
    expect(sort(rows(await t.b.putMeasured(things(5), 'Próba')))).toEqual({ moved: [], stayed: 0, unknown: 5 })
  })
  it('but one click from before the break does not take the answer away', async () => {
    const t = bin({ dies: () => (void t.b.stop(), 2) })
    expect(sort(rows(await t.b.putMeasured(things(5), 'Próba')))).toEqual({ moved: ['q1', 'q2'], stayed: 3, unknown: 0 })
  })
  it('after the end of the agent the service may still be at it: the list is read when it is done', async () => {
    vi.useFakeTimers()
    let asks = 0
    const t = bin({
      dies: () => 2,
      lastWord: () => no('blad', 'Program pomocniczy rs-agent.exe przestał działać.', { lost: true }),
      service: (cmd) => {
        if (cmd !== 'q.allowBack') return null
        asks++
        if (asks < 4) return no('blad', 'Program pomocniczy rs-agent.exe nie działa.', { lost: true })
        if (asks < 7) return no('zajete', 'Trwa inna operacja na kwarantannie. Poczekaj, aż się skończy.')
        // The last of them came without anybody waiting for it.
        if (asks === 7) t.lie([...t.lying(), of(things(3)[2]!.path, Date.now(), 'q3')])
        return null
      }
    })
    const work = t.b.putMeasured(things(5), 'Próba')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sort(rows(await work))).toEqual({ moved: ['q1', 'q2', 'q3'], stayed: 2, unknown: 0 })
    expect(sent(t)).toHaveLength(1)
  })
  it('also after a cut connection: whoever is still at work has to be done first', async () => {
    vi.useFakeTimers()
    let asks = 0
    const t = bin({
      dies: () => 2,
      service: (cmd) => {
        if (cmd !== 'q.allowBack') return null
        if (++asks < 4) return no('zajete', 'Trwa inna operacja na kwarantannie. Poczekaj, aż się skończy.')
        if (asks === 4) t.lie([...t.lying(), of(things(3)[2]!.path, Date.now(), 'q3')])
        return null
      }
    })
    const work = t.b.putMeasured(things(5), 'Próba')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sort(rows(await work))).toEqual({ moved: ['q1', 'q2', 'q3'], stayed: 2, unknown: 0 })
  })
  it('a disk that the list could not read says nothing about what is not there', async () => {
    const gone = async (before: string[], after: string[]) => {
      const gaps = [...before]
      const t = bin({ gaps, dies: () => (gaps.splice(0, gaps.length, ...after), 1) })
      await t.b.list()
      return sort(rows(await t.b.putMeasured(things(3), 'Próba')))
    }
    const [c, d, more] = ['Dysk C: nie dał się odczytać.', 'Dysk D: nie dał się odczytać.', 'I jeszcze 3 innych rzeczy, których nie da się odczytać. Nadal leżą w kwarantannie.']
    expect(await gone([], [c])).toEqual({ moved: ['q1'], stayed: 0, unknown: 2 })
    expect(await gone([], [more])).toEqual({ moved: ['q1'], stayed: 0, unknown: 2 })
    expect(await gone([], [d])).toEqual({ moved: ['q1'], stayed: 2, unknown: 0 })
    // What could not be read before the part is not about it.
    expect(await gone([c], [c])).toEqual({ moved: ['q1'], stayed: 2, unknown: 0 })
  })
  it('a refusal is an answer: nobody asks the list what became of it', async () => {
    const t = bin({ dies: second(0), lastWord: () => no('zajete', 'Trwa inna operacja na kwarantannie.') })
    const all = rows(await t.b.putMeasured(things(100), 'Próba'))
    expect(all.filter((r) => r.code === 'zajete')).toHaveLength(60)
    // 40 things, three on a page, once after everything.
    expect(t.names().filter((c) => c === 'q.list')).toHaveLength(14)
  })
  it('of what Windows has agreed to', async () => {
    const admin = { code: 'uprawnienia', error: 'To należy do administratora komputera.' }
    const t = bin({ put: () => admin, dies: second(3) })
    expect(sort(rows(await t.b.putMeasured(things(5), 'Próba')))).toEqual({ moved: ['q1', 'q2', 'q3'], stayed: 2, unknown: 0 })
    expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
    expect(sent(t)).toHaveLength(2)
  })

  describe('on the way back', () => {
    const lying = (n: number): QuarantineItem[] => things(n).map((i, k) => of(i.path, k + 1, `s${k}`))
    const ids = (n: number): string[] => lying(n).map((q) => q.id)
    it('is looked for in the list and in the journal: what came back says where, the rest lies in the quarantine', async () => {
      const t = bin({ dies: second(17, 'q.restore'), back: (path) => (path.endsWith('f45.tmp') ? 'C:\\Temp\\f45 (przywrócone).tmp' : path.endsWith('f46.tmp') ? 'C:\\Temp\\f46 (przywrócone 12).tmp' : path) })
      t.lie(lying(200))
      await t.b.list()
      const all = rows(await t.b.restore(ids(200)))
      expect(all.filter((r) => !r.error)).toHaveLength(57)
      expect(all.filter((r) => r.error).map((r) => r.id)).toEqual(t.lying().map((q) => q.id))
      expect(all.find((r) => r.error)).toMatchObject({ code: 'blad', error: BROKE })
      expect(['s0', 's44', 's45', 's46'].map((id) => all.find((r) => r.id === id)!.path)).toEqual(['C:\\Temp\\f0.tmp', 'C:\\Temp\\f44.tmp', 'C:\\Temp\\f45 (przywrócone).tmp', 'C:\\Temp\\f46 (przywrócone 12).tmp'])
      const asked = sent(t, 'q.restore').flatMap((a) => a.ids!)
      expect(new Set(asked).size).toBe(asked.length)
      expect(sent(t, 'q.restore')).toHaveLength(2)
    })
    it('two things from one place each have their own name', async () => {
      const names = ['C:\\Temp\\a.b', 'C:\\Temp\\a (przywrócone).b']
      const t = bin({ dies: () => 2, back: () => names.shift()! })
      t.lie([of('C:\\Temp\\a.b', 1, 's1'), of('C:\\Temp\\a.b', 2, 's2'), of('C:\\Temp\\a.b', 3, 's3')])
      await t.b.list()
      expect(rows(await t.b.restore(['s1', 's2', 's3']))).toEqual([{ id: 's1', path: 'C:\\Temp\\a.b' }, { id: 's2', path: 'C:\\Temp\\a (przywrócone).b' }, { id: 's3', code: 'blad', error: BROKE }])
    })
    it('the second thing from one place, in a later part, has the name it got', async () => {
      const names = new Map([['C:\\Temp\\f0.tmp', ['C:\\Temp\\f0.tmp', 'C:\\Temp\\f0 (przywrócone).tmp']]])
      const t = bin({ dies: second(1, 'q.restore'), back: (path) => names.get(path)?.shift() ?? path })
      t.lie([...lying(40), of('C:\\Temp\\f0.tmp', 99, 'drugi')])
      await t.b.list()
      const all = rows(await t.b.restore([...ids(40), 'drugi']))
      expect([all[0], all.at(-1)]).toEqual([{ id: 's0', path: 'C:\\Temp\\f0.tmp' }, { id: 'drugi', path: 'C:\\Temp\\f0 (przywrócone).tmp' }])
    })
    it('a line that names the thing is about that thing, whatever its path', async () => {
      const line = (item: string, path: string): JournalEntry => ({ id: `j-${item}`, at: Date.now() + 5, what: 'przywrocenie', summary: '', path, files: 1, bytes: 1, ok: true, undo: null, item })
      const journal: JournalEntry[] = []
      const t: ReturnType<typeof bin> = bin({
        journal,
        service: (cmd) => {
          if (cmd !== 'q.restore') return null
          // Both from one place; the newest line is first.
          journal.unshift(line('s2', 'C:\\Temp\\a.b'), line('s1', 'D:\\Inne\\a (przywrócone).b'))
          t.lie([])
          return no('blad', BROKE)
        }
      })
      t.lie([of('C:\\Temp\\a.b', 1, 's1'), of('C:\\Temp\\a.b', 2, 's2'), of('C:\\Temp\\a.b', 3, 's3')])
      await t.b.list()
      expect(rows(await t.b.restore(['s1', 's2', 's3'])).map((r) => [r.id, r.path ?? r.code])).toEqual([['s1', 'D:\\Inne\\a (przywrócone).b'], ['s2', 'C:\\Temp\\a.b'], ['s3', 'nie-wiadomo']])
    })
    it('an older line of the journal is not about it, and without the journal nobody knows', async () => {
      const line: JournalEntry = { id: 'j', at: Date.now() - 60_000, what: 'przywrocenie', summary: '', path: 'C:\\Temp\\f0.tmp', files: 1, bytes: 1, ok: true, undo: null }
      const went = async (o: Parameters<typeof bin>[0]) => {
        // The thing is gone from the list, and no line of this return is there.
        const t = bin({ ...o, service: (cmd) => (cmd === 'q.restore' ? (t.lie(t.lying().slice(1)), no('blad', BROKE)) : (o!.service?.(cmd, {}) ?? null)) })
        t.lie(lying(2))
        await t.b.list()
        return rows(await t.b.restore(['s0', 's1']))
      }
      const answer = [{ id: 's0', code: 'nie-wiadomo', error: `${BROKE} Nie wiadomo, czy ta rzecz wróciła na swoje miejsce. Sprawdź to na ekranie „Kwarantanna”.` }, { id: 's1', code: 'blad', error: BROKE }]
      expect(await went({ journal: [line] })).toEqual(answer)
      expect(await went({ service: (cmd) => (cmd === 'journal.list' ? no('blad', 'Nie da się odczytać.') : null) })).toEqual(answer)
    })
    it('of what Windows has agreed to', async () => {
      const t = bin({ closed: things(5).map((i) => i.path), dies: second(3, 'q.restore') })
      t.lie(lying(5))
      await t.b.list()
      const all = rows(await t.b.restore(ids(5)))
      expect(all.map((r) => r.path ?? r.code)).toEqual(['C:\\Temp\\f0.tmp', 'C:\\Temp\\f1.tmp', 'C:\\Temp\\f2.tmp', 'blad', 'blad'])
      expect(t.names().filter((c) => c === 'consent')).toHaveLength(1)
    })
    it('without a list nobody knows', async () => {
      vi.useFakeTimers()
      let silent = false
      const t = bin({ dies: () => ((silent = true), 3), list: () => (silent ? no('blad', 'Usługa pomocnika nie działa.') : null) })
      t.lie(lying(5))
      await t.b.list()
      const work = t.b.restore(ids(5))
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      expect(rows(await work).map((r) => r.code)).toEqual(Array.from({ length: 5 }, () => 'nie-wiadomo'))
    })
  })

  describe('and „Usuń trwale”', () => {
    const LIES = 'Pomocnik przerwał pracę w trakcie przenoszenia, więc ta rzecz nie została usunięta. Leży w kwarantannie.'
    it('removes only what the service itself said it had moved', async () => {
      const t = bin({ dies: second(2) })
      const r = await t.b.eraseMeasured(things(50), 'Próba')
      const asked = (t.calls.find(([c]) => c === 'q.ticket')![1] as { ids: string[] }).ids
      expect(asked).toEqual(Array.from({ length: 40 }, (_, i) => `q${i + 1}`))
      expect(r).toMatchObject({ ok: true, value: { removed: { places: 40 } } })
      const refused = r.ok ? r.value.refused : []
      expect(refused.filter((x) => x.id)).toEqual(['q41', 'q42'].map((id, k) => ({ id, path: `C:\\Temp\\f${40 + k}.tmp`, code: 'zostalo', error: LIES })))
      expect(refused.filter((x) => !x.id).map((x) => x.code)).toEqual(Array.from({ length: 8 }, () => 'blad'))
    })
    it('does not ask about what it may not remove', async () => {
      const t = bin({ dies: () => 2 })
      expect(await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })).toEqual({ ok: true, value: { removed: { files: 0, bytes: 0, places: 0 }, refused: [{ path: 'C:\\a\\b', id: 'q1', code: 'zostalo', error: LIES }, { path: 'C:\\d', id: 'q2', code: 'zostalo', error: LIES }] } })
      expect(t.names()).not.toContain('consent')
      expect(t.lying()).toHaveLength(2)
    })
    it('after „Nie” brings back all of it, and without an answer waits what the question was about', async () => {
      const t = bin({ dies: second(2), consent: () => no('zgoda', 'Nie.') })
      expect(await t.b.eraseMeasured(things(50), 'Próba')).toEqual({ ok: false, code: 'zgoda', error: 'Nie. Pliki wróciły na swoje miejsce.' })
      expect(t.lying()).toEqual([])
      const wait = bin({ dies: second(2), consent: () => no('zajete', 'Trwa inna operacja.') })
      const r = await wait.b.eraseMeasured(things(50), 'Próba')
      if (r.ok) throw new Error('Nikt nie odpowiedział.')
      expect(r.waiting!.map((w) => w.id)).toEqual(Array.from({ length: 40 }, (_, i) => `q${i + 1}`))
      expect(r.stayed).toHaveLength(8)
      expect(r.error).toContain(' W kwarantannie leży też to, przy czym pomocnik przerwał pracę: C:\\Temp\\f40.tmp, C:\\Temp\\f41.tmp.')
      expect(r.nowhere).toBeUndefined()
      // „Spróbuj ponownie” is about those, so what nobody has asked about is still there after it.
      let said = false
      const t2: ReturnType<typeof bin> = bin({ dies: second(2), consent: () => (said ? (t2.lie(t2.lying().slice(40)), no('zajete', 'Trwa inna operacja.')) : ((said = true), no('zajete', 'Trwa inna operacja.'))) })
      const w = await t2.b.eraseMeasured(things(50), 'Próba').then((x) => (x.ok ? [] : x.waiting!))
      await t2.b.purge(w.map((x) => x.id), { files: 40, bytes: 400 })
      const asked = t2.calls.filter(([c]) => c === 'q.ticket').map(([, a]) => (a as { ids: string[] }).ids)
      expect(asked.map((ids) => ids.length)).toEqual([40, 40])
      expect(asked.flat().filter((id) => id === 'q41' || id === 'q42')).toEqual([])
    })
    it('after „Przerwij” in the waiting nothing more is waited for, and nothing is promised', async () => {
      vi.useFakeTimers()
      let dead = false
      const t = bin({ dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? 3 : undefined), lastWord: () => ((dead = true), no('blad', BROKE)), service: () => (dead ? no('blad', BROKE) : null) })
      const since = performance.now()
      let took = 0
      const work = t.b.eraseMeasured(things(60), 'Próba').finally(() => (took = performance.now() - since))
      await vi.advanceTimersByTimeAsync(5000)
      await t.b.stop()
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      const r = await work
      expect(took).toBeLessThan(7000)
      const lost = things(60).slice(40).map((i) => i.path)
      expect(r).toMatchObject({ ok: false, code: 'przerwane', nowhere: lost })
      expect(!r.ok && r.error).toMatch(/w kwarantannie/)
      expect(!r.ok && r.error).not.toMatch(/Pliki wróciły/)
      expect(t.names()).not.toContain('q.restore')
      expect(t.names()).not.toContain('q.ticket')
    })
    it('every failure has the list of what nobody knows the place of', async () => {
      vi.useFakeTimers()
      // The way back breaks off and the list stays silent.
      let list = true
      const back = bin({ dies: (cmd) => (cmd === 'q.restore' ? ((list = false), 1) : undefined), list: () => (list ? null : no('blad', BROKE)), consent: () => no('zgoda', 'Nie.') })
      const { r } = await timed(back.b.eraseMeasured(things(2), 'Próba'))
      expect(r).toMatchObject({ ok: false, code: 'zgoda', nowhere: ['C:\\Temp\\f0.tmp', 'C:\\Temp\\f1.tmp'] })
      // The service itself says so of one thing.
      const one = bin({ consent: () => no('zgoda', 'Nie.'), service: (cmd, args) => (cmd === 'q.restore' ? ok({ results: (args.ids as string[]).map((id, k) => (k ? { id, code: 'nie-wiadomo', error: 'Nie wiadomo, gdzie jest ta rzecz.' } : { id, path: 'C:\\Temp\\f0.tmp' })) }) : null) })
      expect((await timed(one.b.eraseMeasured(things(2), 'Próba'))).r).toMatchObject({ ok: false, code: 'zgoda', nowhere: ['C:\\Temp\\f1.tmp'], error: 'Nie. Nie wiadomo, czy wszystkie pliki wróciły. Sprawdź to na ekranie „Kwarantanna”.' })
      // A part on the way there, whatever came of the rest.
      for (const end of ['zgoda', 'zajete'] as const) {
        let silent = false
        const t = bin({ dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? ((silent = true), 1) : undefined), list: () => (silent ? no('odmowa', 'To konto nie ma dostępu do pomocnika.') : null), consent: () => no(end, 'Nic.') })
        const { r: e } = await timed(t.b.eraseMeasured(things(41), 'Próba'))
        expect(e, end).toMatchObject({ ok: false, code: end, nowhere: ['C:\\Temp\\f40.tmp'] })
      }
    })
    it('a removal whose end nobody saw: the list says what is gone, and without one it may be gone as well', async () => {
      vi.useFakeTimers()
      const GONE = 'Program pomocniczy nie odpowiedział na czas.'
      // It answers after a while.
      let silent = 0
      const some: ReturnType<typeof bin> = bin({ consent: () => ((silent = 10), some.purged(3), no('blad', GONE)), list: () => (silent-- > 0 ? no('blad', BROKE) : null) })
      const half = await timed(some.b.eraseMeasured(things(5), 'Próba'))
      expect(half.r).toMatchObject({ ok: false, code: 'czesciowo', error: 'Nie wszystko dało się usunąć. Usunięto trwale: 3\u00a0pozycje z 5. Reszta leży w kwarantannie: stamtąd możesz ją usunąć jeszcze raz albo przywrócić. W kwarantannie zostało: C:\\Temp\\f3.tmp, C:\\Temp\\f4.tmp.' })
      expect(half.r.ok || half.r.nowhere).toBeUndefined()
      let off = false
      const none = bin({ consent: () => ((off = true), no('blad', GONE)), list: () => (off ? no('blad', BROKE) : null) })
      const dark = await timed(none.b.eraseMeasured(things(2), 'Próba'))
      expect(dark.r).toMatchObject({ ok: false, unsure: true, nowhere: ['C:\\Temp\\f0.tmp', 'C:\\Temp\\f1.tmp'] })
      expect(dark.took).toBeLessThanOrEqual(125_000)
      expect(none.names()).not.toContain('q.restore')
    })
    it.each([
      [false, 'Usuwanie nie doszło do skutku. Ta rzecz leży w kwarantannie.'],
      [true, 'Usuwanie zostało przerwane, więc część tej rzeczy mogła już zniknąć. Reszta leży w kwarantannie.']
    ])('at which rs-admin was ended: only a folder can have lost a part of it (folder: %s)', async (dir, why) => {
      const t: ReturnType<typeof bin> = bin({ consent: () => (t.purged(1), t.lie(t.lying().map((q, k) => (k ? q : { ...q, dir, partial: true as const }))), no('blad', 'Program rs-admin zakończył się kodem 1.')) })
      const r = await t.b.together(async (steps) => {
        const moved = await steps.put(things(3), 'Próba')
        return { ok: true, value: await steps.eraseMoved(moved.ok ? moved.value : []) }
      })
      expect(r.ok && !r.value.ok && r.value.held).toEqual([
        { id: 'q2', path: 'C:\\Temp\\f1.tmp', error: why },
        { id: 'q3', path: 'C:\\Temp\\f2.tmp', error: 'Usuwanie nie doszło do skutku. Ta rzecz leży w kwarantannie.' }
      ])
    })
    it('a file with the mark of a removal is no proof that anything is gone', async () => {
      const t: ReturnType<typeof bin> = bin({ consent: () => (t.lie(t.lying().map((q) => ({ ...q, partial: true as const }))), no('blad', 'Program rs-admin zakończył się kodem 1.')) })
      const r = await t.b.eraseMeasured(things(2), 'Próba')
      expect(r).toMatchObject({ ok: false, code: 'blad', waiting: [{ id: 'q1' }, { id: 'q2' }], error: 'Program rs-admin zakończył się kodem 1. Nic nie zostało usunięte. Pliki leżą teraz w kwarantannie.' })
    })
    it('with the end unknown it names also what never left its place', async () => {
      let after = false
      const t: ReturnType<typeof bin> = bin({
        put: (path) => (path.endsWith('f3.tmp') ? { code: 'uzywane', error: 'Inny program ma to otwarte.' } : null),
        consent: () => ((after = true), t.purged(1), no('blad', 'Program rs-admin zakończył się kodem 1.')),
        list: () => (after ? ok({ items: t.lying().slice(1), total: 1, version: 9, gaps: [] }) : null)
      })
      const r = await t.b.eraseMeasured(things(4), 'Próba')
      expect(r).toMatchObject({ ok: false, code: 'blad', unsure: true, nowhere: ['C:\\Temp\\f1.tmp'], stayed: ['C:\\Temp\\f3.tmp'], error: expect.stringMatching(/W kwarantannie zostało: C:\\Temp\\f2\.tmp\. Na swoim miejscu zostało: C:\\Temp\\f3\.tmp\.$/) as string })
    })
    describe('what somebody else has taken out of the quarantine meanwhile does not lie there', () => {
      const OTHER = 'Nie ma tej rzeczy w kwarantannie.'
      const without = (t: ReturnType<typeof bin>, n: number) => t.lie(t.lying().slice(n))
      it('when the whole ticket is refused for it', async () => {
        const t: ReturnType<typeof bin> = bin({ service: (cmd) => (cmd === 'q.ticket' ? (without(t, 2), no('brak', OTHER)) : null) })
        const r = await t.b.eraseMeasured(things(2), 'Próba')
        expect(r).toEqual({ ok: false, code: 'brak', unsure: true, nowhere: ['C:\\Temp\\f0.tmp', 'C:\\Temp\\f1.tmp'], error: `${OTHER} Nie wiadomo, czy coś zostało usunięte. Sprawdź to na ekranie „Kwarantanna”.` })
      })
      it('when the ticket is about the rest', async () => {
        const t: ReturnType<typeof bin> = bin({ service: (cmd) => (cmd === 'q.ticket' ? (without(t, 1), ok({ ticketId: 't', summary: 'Usuń', files: 1, bytes: 10, left: [{ id: 'q1', code: 'brak', error: OTHER }] })) : null), consent: () => (t.purged(1), ok()) })
        expect(await t.b.eraseMeasured(things(2), 'Próba')).toMatchObject({ ok: false, unsure: true, nowhere: ['C:\\Temp\\f0.tmp'], error: expect.stringContaining('Usunięto trwale: 1\u00a0pozycja z 2.') as string })
      })
      it('when rs-admin does not find it', async () => {
        let end = false
        const t: ReturnType<typeof bin> = bin({
          service: (cmd) => (cmd === 'q.purging' && end ? ok({ state: 'koniec', gone: 0, files: 0, bytes: 0, left: [{ id: 'q1', path: null, error: 'nie ma tego w kwarantannie' }, { id: 'q2', path: null, error: 'Plik jest otwarty.' }] }) : null),
          consent: () => ((end = true), without(t, 1), no('blad', 'Nie wszystko.'))
        })
        const r = await t.b.eraseMeasured(things(2), 'Próba')
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ['C:\\Temp\\f0.tmp'], error: expect.stringMatching(/W kwarantannie zostało: C:\\Temp\\f1\.tmp\.$/) as string })
      })
      it('when it was to go back after a „Nie”', async () => {
        const t: ReturnType<typeof bin> = bin({ consent: () => no('zgoda', 'Nie.'), service: (cmd, a) => (cmd === 'q.restore' ? ok({ results: (a.ids as string[]).map((id) => ({ id, code: 'brak', error: OTHER })) }) : null) })
        expect(await t.b.eraseMeasured(things(1), 'Próba')).toEqual({ ok: false, code: 'zgoda', nowhere: ['C:\\Temp\\f0.tmp'], error: 'Nie. Nie wiadomo, czy wszystkie pliki wróciły. Sprawdź to na ekranie „Kwarantanna”.' })
      })
    })
    it('from the screen of the quarantine: each keeps the path it had before, though the list does not show it any more', async () => {
      let away = false
      const t: ReturnType<typeof bin> = bin({
        service: (cmd) => (cmd === 'q.purging' && away ? ok({ state: 'koniec', gone: 1, files: 1, bytes: 10, left: [{ id: 'q2', path: null, error: 'na dysku D: nie ma teraz tej kwarantanny' }], moreLeft: 1 }) : null),
        consent: () => ((away = true), t.purged(1), t.lie([]), no('czesciowo', 'Nie wszystko.'))
      })
      t.lie([of('C:\\a', 3, 'q1'), of('D:\\b', 2, 'q2'), of('D:\\c', 1, 'q3')])
      await t.b.list()
      const r = await t.b.purge(['q1', 'q2', 'q3'], { files: 3, bytes: 30 })
      expect(r.ok && r.value.left.map((l) => [l.path, l.code])).toEqual([['D:\\b', undefined], ['D:\\c', 'nie-wiadomo']])
    })
    describe('what the list does not show is not gone for that', () => {
      const BOTH: PutItem[] = [...things(2), ...things(2, 'g').map((i) => ({ ...i, path: i.path.replace('C:', 'D:') }))]
      const ON_D = ['D:\\Temp\\g0.tmp', 'D:\\Temp\\g1.tmp']
      const DIED = 'Program rs-admin zakończył się kodem 1.'
      const AWAY: [string, string[]][] = [
        ['away', []],
        ['unreadable', ['Dysk D: folderu kwarantanny nie udało się odczytać (Urządzenie nie jest gotowe). To, co w nim jest, nadal tam leży.']]
      ]
      /** rs-admin ends without a result after so many things, and D: is not there for the list any more. */
      const without = (gone: number, gaps: string[] = []) => {
        let after = false
        const t: ReturnType<typeof bin> = bin({
          consent: () => ((after = true), t.purged(gone), no('blad', DIED)),
          list: () => {
            const seen = t.lying().filter((q) => q.path.startsWith('C:'))
            return after ? ok({ items: seen, total: seen.length, version: 9, gaps }) : null
          }
        })
        return t
      }
      it.each(AWAY)('the disk is %s: nobody knows of what lay on it, and the rest is counted', async (_, gaps) => {
        const r = await without(1, gaps).b.eraseMeasured(BOTH, 'Próba')
        expect(r).toEqual({
          ok: false,
          code: 'blad',
          unsure: true,
          nowhere: ON_D,
          error: `${DIED} Usunięto trwale: 1\u00a0pozycja z 4. Nie wiadomo, czy coś jeszcze zostało usunięte. Sprawdź to na ekranie „Kwarantanna”. W kwarantannie zostało: C:\\Temp\\f1.tmp.`
        })
      })
      it.each(AWAY)('the disk is %s and nothing else is left: it is no removal of everything', async (_, gaps) => {
        const r = await without(2, gaps).b.eraseMeasured(BOTH, 'Próba')
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ON_D, error: expect.stringContaining('Usunięto trwale: 2\u00a0pozycje z 4.') as string })
      })
      it('one entry that cannot be read is not counted as removed', async () => {
        let after = false
        const t: ReturnType<typeof bin> = bin({
          consent: () => ((after = true), no('blad', DIED)),
          list: () => (after ? ok({ items: t.lying().slice(1), total: 3, version: 9, gaps: ['Program nie przywróci ani nie usunie rzeczy z „C:\\kwarantanna\\q1\\item”, bo jej opis jest nieczytelny.'] }) : null)
        })
        const r = await t.b.eraseMeasured(things(4), 'Próba')
        expect(r).toMatchObject({ ok: false, code: 'blad', unsure: true, nowhere: ['C:\\Temp\\f0.tmp'] })
        expect(!r.ok && r.error).not.toContain('Usunięto trwale')
      })
      it('nor when the reasons of rs-admin did not all fit in its answer', async () => {
        const some = () => {
          let after = false
          const t: ReturnType<typeof bin> = bin({
            service: (cmd) => (cmd === 'q.purging' ? ok({ state: 'koniec', gone: 1, files: 1, bytes: 10, left: [{ id: 'q2', path: 'C:\\Temp\\f1.tmp', error: 'Otwarty w innym programie.' }], moreLeft: 2 }) : null),
            consent: () => ((after = true), t.purged(1), no('czesciowo', 'Części nie udało się usunąć.')),
            list: () => (after ? ok({ items: t.lying().filter((q) => q.path.startsWith('C:')), total: 1, version: 9, gaps: [] }) : null)
          })
          return t
        }
        const r = await some().b.eraseMeasured(BOTH, 'Próba')
        expect(r).toMatchObject({ ok: false, unsure: true, nowhere: ON_D, error: expect.stringMatching(/Usunięto trwale: 1\spozycja z 4\. .* W kwarantannie zostało: C:\\Temp\\f1\.tmp\.$/) as string })
        // From the screen of the quarantine each is named with what is known of it.
        const own = some()
        const ids = ['q1', 'q2', 'q3', 'q4']
        own.lie(BOTH.map((i, k) => of(i.path, k + 1, ids[k]!)))
        const p = await own.b.purge(ids, { files: 4, bytes: 40 })
        expect(p.ok && p.value.left.map((l) => [l.id, l.code, l.error])).toEqual([
          ['q2', undefined, 'Otwarty w innym programie.'],
          ['q3', 'nie-wiadomo', 'Nie wiadomo, czy ta rzecz została już usunięta. Sprawdź to na ekranie „Kwarantanna”.'],
          ['q4', 'nie-wiadomo', 'Nie wiadomo, czy ta rzecz została już usunięta. Sprawdź to na ekranie „Kwarantanna”.']
        ])
      })
      it('what never got to the removal is not told as perhaps removed', async () => {
        vi.useFakeTimers()
        let silent = false
        const t: ReturnType<typeof bin> = bin({ dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? ((silent = true), 1) : undefined), list: () => (silent ? no('odmowa', 'To konto nie ma dostępu do pomocnika.') : null), consent: () => (t.purged(40), no('blad', DIED)) })
        const { r } = await timed(t.b.eraseMeasured(things(41), 'Próba'))
        expect(r).toMatchObject({ ok: false, unsure: true, unasked: ['C:\\Temp\\f40.tmp'] })
        expect(!r.ok && r.nowhere).toHaveLength(41)
      })
    })
    it('when the end of the removal is unknown, the list tells it from what was never asked about', async () => {
      const t: ReturnType<typeof bin> = bin({ dies: second(2), consent: () => (t.purged(40), no('blad', 'Program pomocniczy nie odpowiedział na czas.')) })
      const r = await t.b.eraseMeasured(things(50), 'Próba')
      expect(r).toMatchObject({ ok: true, value: { removed: { files: 40, places: 40 } } })
      expect(r.ok && r.value.refused.filter((x) => x.id).map((x) => x.id)).toEqual(['q41', 'q42'])
    })
    it('names what nobody knows of apart from what stayed', async () => {
      vi.useFakeTimers()
      let silent = true
      const t = bin({ dies: second(1), list: () => (silent ? no('blad', 'Usługa pomocnika nie działa.') : null), consent: () => ((silent = false), no('zajete', 'Trwa inna operacja.')) })
      const many = things(41)
      const work = t.b.eraseMeasured(many, 'Próba')
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      const r = await work
      expect(!r.ok && r.error).toContain('Nie wiadomo, czy w kwarantannie, czy na swoim miejscu jest: C:\\Temp\\f40.tmp.')
      expect(!r.ok && r.error).not.toContain('Na swoim miejscu zostało')
      expect(!r.ok && r.stayed).toBeUndefined()
      // When the way back breaks off too, the sentence does not promise that everything is at its place.
      const back = bin({ dies: (cmd) => (cmd === 'q.restore' ? 1 : undefined), consent: () => no('zgoda', 'Nie.') })
      const half = await back.b.eraseMeasured(things(2), 'Próba')
      expect(!half.ok && half.error).toBe('Nie. Część plików została w kwarantannie: przywrócisz je z ekranu „Kwarantanna”. W kwarantannie zostało: C:\\Temp\\f1.tmp.')
      let list = true
      const blind = bin({ dies: (cmd) => (cmd === 'q.restore' ? ((list = false), 1) : undefined), list: () => (list ? null : no('blad', 'Usługa pomocnika nie działa.')), consent: () => no('zgoda', 'Nie.') })
      const dark = blind.b.eraseMeasured(things(2), 'Próba')
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      const end = await dark
      expect(!end.ok && end.error).toBe('Nie. Nie wiadomo, czy wszystkie pliki wróciły. Sprawdź to na ekranie „Kwarantanna”.')
    })
  })
  it('within one operation of several steps: the next step sees what was found', async () => {
    const t = bin({ dies: (cmd, call) => (cmd === 'q.put' && call === 1 ? 2 : undefined) })
    const r = await t.b.together(async (steps) => {
      const first = await steps.put(things(3), 'Jeden')
      const next = await steps.put(things(2, 'g'), 'Dwa')
      const moved = [...(first.ok ? first.value : []), ...(next.ok ? next.value : [])]
      expect(moved.map((m) => m.id)).toEqual(['q1', 'q2', undefined, 'q3', 'q4'])
      expect(moved.flatMap((m) => m.id ?? []).map((id) => steps.found(id))).toEqual([true, true, false, false])
      return steps.eraseMoved(moved).then((e) => ({ ok: true as const, value: e }))
    })
    expect(r).toMatchObject({ ok: true, value: { ok: true, value: { removed: { places: 2 }, refused: [{ code: 'blad' }, { id: 'q1', code: 'zostalo' }, { id: 'q2', code: 'zostalo' }] } } })
  })
})
