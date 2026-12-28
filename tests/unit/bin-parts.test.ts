/** The main process of the quarantine and of the programs page, against a stand-in service. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Settings } from '@shared/api'
import type { ProgramEntry } from '@shared/programs'
import type { HelperReply } from '@shared/protocol'
import type { QuarantineItem } from '@shared/quarantine'
import { MONTH_MS } from '@shared/usage'
import { createBin } from '../../src/main/quarantine'
import { createPrograms, foldersOf } from '../../src/main/programs'
import { createHistory } from '../../src/main/programs/history'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan } from '../helpers/rsscan'

const MB = 1024 * 1024
const S = '11111111-2222-3333-4444-555555555555'
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-bin-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o })
const no = (code: HelperReply['code'], error: string): HelperReply => ({ re: 1, ok: false, code, error })
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

function bin(o: { consent?: () => HelperReply; put?: (path: string) => { code?: string; error?: string } | null; list?: () => HelperReply | null; keep?: string[]; problem?: Settings['problem'] } = {}) {
  const file = join(dir, 'x.rss')
  writeFileSync(file, buildScan({ tree: { a: { b: 5 * MB, c: 3 * MB }, d: MB } }))
  const engine = new ScanEngine(join(dir, 'scans'))
  engine.keep(o.keep ?? [])
  engine.take(S, file)
  const calls: [string, unknown][] = []
  let lying: QuarantineItem[] = []
  let n = 0
  const service = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    calls.push([cmd, args])
    if (cmd === 'q.list') return o.list?.() ?? ok({ items: lying })
    if (cmd === 'q.put') {
      const results = (args.items as { path: string; bytes: number; files: number }[]).map((i) => {
        const bad = o.put?.(i.path)
        if (bad) return { path: i.path, ...bad }
        const id = `q${++n}`
        lying.push({ id, path: i.path, dir: false, bytes: i.bytes, files: i.files, movedAt: Date.now() + n, expired: false, reason: String(args.reason) })
        return { path: i.path, id }
      })
      return ok({ results })
    }
    if (cmd === 'q.ticket') {
      const mine = lying.filter((q) => (args.ids as string[]).includes(q.id))
      return ok({ ticketId: 't1', files: mine.reduce((a, q) => a + q.files, 0), bytes: mine.reduce((a, q) => a + q.bytes, 0), paths: mine.map((q) => q.path), summary: 'Usuń trwale' })
    }
    if (cmd === 'q.restore') {
      const ids = args.ids as string[]
      const back = lying.filter((q) => ids.includes(q.id))
      lying = lying.filter((q) => !ids.includes(q.id))
      return ok({ results: back.map((q) => ({ id: q.id, path: q.path })) })
    }
    return ok()
  }
  const consent = async (ticketId: string, summary: string): Promise<HelperReply> => {
    calls.push(['consent', { ticketId, summary }])
    const r = o.consent?.() ?? ok()
    if (r.ok) lying = []
    return r
  }
  const b = createBin({ link: { service, consent }, engine: later(engine), settings: () => ({ keep: o.keep ?? [], problem: o.problem }), log: () => undefined })
  const node = (path: string): number => engine.places([path])[0]!.node
  return { b, engine, calls, node, lying: () => lying, names: () => calls.map(([c]) => c) }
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
    expect(await t.b.purge(['q1'], { files: 2, bytes: 8 * MB - 1 })).toMatchObject({ ok: false, code: 'zmienione' })
    expect(t.names()).not.toContain('consent')
    expect(await t.b.purge(['q1'], { files: 2, bytes: 8 * MB })).toEqual({ ok: true, value: { files: 2, bytes: 8 * MB } })
    expect(t.calls.find(([c]) => c === 'consent')![1]).toEqual({ ticketId: 't1', summary: 'Usuń trwale' })
  })
  it('puts everything back when the consent is refused', async () => {
    const t = bin({ consent: () => no('zgoda', 'Okno zgody zostało odrzucone.') })
    expect(await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })).toEqual({ ok: false, code: 'zgoda', error: 'Okno zgody zostało odrzucone. Pliki wróciły na swoje miejsce.' })
    expect(t.lying()).toEqual([])
    expect(t.names().filter((c) => c === 'q.restore')).toHaveLength(1)
    expect(t.engine.row(S, t.node('C:\\d')).inBin).toBe(false)
  })
  it('erases with the numbers of the window, and says what stayed', async () => {
    const t = bin({ put: (p) => (p === 'C:\\d' ? { code: 'uzywane', error: 'Otwarty.' } : null) })
    expect(await t.b.erase(S, [t.node('C:\\d')], { files: 1, bytes: 1 })).toMatchObject({ ok: false, code: 'zmienione' })
    expect(await t.b.erase(S, [t.node('C:\\a\\b'), t.node('C:\\d')], { files: 2, bytes: 6 * MB })).toMatchObject({ ok: true, value: { removed: { files: 1, bytes: 5 * MB }, refused: [{ path: 'C:\\d', code: 'uzywane' }] } })
  })
  it('restores when the quarantine cannot be read after the move', async () => {
    let reads = 0
    const t = bin({ list: () => (++reads >= 1 ? no('blad', 'Usługa nie odpowiada.') : null) })
    const r = await t.b.erase(S, [t.node('C:\\d')], { files: 1, bytes: MB })
    expect(r).toMatchObject({ ok: false })
    expect(t.names()).not.toContain('consent')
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
  })
  it('starts anew over a damaged file and never keeps a date from the future', async () => {
    writeFileSync(join(dir, 'usage.json'), '{')
    expect((await history().take([{ source: 'bam', program: 'x', at: NOW + 1 }], [], NOW)).traces).toEqual([])
    expect(JSON.parse(readFileSync(join(dir, 'usage.json'), 'utf8'))).toEqual({ since: null, readAt: NOW, last: {} })
  })
})

describe('programs', () => {
  const NOW = Date.now()
  const entry = (o: Partial<ProgramEntry>): Partial<ProgramEntry> => ({ id: 'hklm64:A', name: 'Edytor', publisher: 'Firma', version: '1', source: 'windows', installedAt: NOW - 20 * MONTH_MS, folder: 'C:\\a', executables: ['C:\\a\\b'], claimedBytes: null, canUninstall: true, essential: null, ...o })
  function programs(o: { entries?: Partial<ProgramEntry>[]; after?: Partial<ProgramEntry>[]; agent?: (cmd: string, args: Record<string, unknown>) => HelperReply | null; service?: () => HelperReply; dataFolders?: string[] } = {}) {
    const { engine } = bin()
    let settings: Settings = { updates: { enabled: true }, keep: [], recording: { shortcut: 'Ctrl+Shift+F9' }, programs: { months: 6, keep: {} } }
    let removed = false
    const api = createPrograms({
      link: {
        agent: async (cmd, args = {}) => {
          const own = o.agent?.(cmd, args)
          if (own) return own
          if (cmd === 'programs.list') return ok({ entries: removed ? (o.after ?? []) : (o.entries ?? [entry({})]), gaps: [] })
          if (cmd === 'usage.user') return ok({ traces: [{ source: 'userassist', program: 'C:\\A\\B', at: NOW - 9 * MONTH_MS }], coverage: [], gaps: [] })
          if (cmd === 'programs.uninstall') return (removed = true), ok({ gone: true, launcher: false })
          if (cmd === 'files.measure') return ok({ items: (args.paths as string[]).map((path) => ({ path, dir: true, record: 7, seq: 1, bytes: 4096, files: 2 })) })
          return ok()
        },
        service: async () => o.service?.() ?? ok({ traces: [], coverage: [{ source: 'prefetch', since: NOW - 12 * MONTH_MS }], gaps: [] })
      },
      engine: later(engine),
      history: createHistory({ file: join(dir, 'usage.json'), log: () => undefined }),
      settings: { get: () => settings, update: async (change) => (settings = { ...settings, ...change(settings) }) },
      dataFolders: o.dataFolders ?? [],
      now: () => NOW,
      log: () => undefined
    })
    return { api, settings: () => settings }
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
  it('gives no size without a scan of that disk', async () => {
    expect(await programs({ entries: [entry({ folder: 'E:\\x' }), entry({ id: 'b', folder: null })] }).api.list()).toMatchObject({ ok: true, value: { rows: [{ bytes: null, scan: null }, { bytes: null, scan: null }] } })
  })
  it('looks for what was left only after the program is really gone', async () => {
    const stays = programs({ agent: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: true }) : null) })
    expect(await stays.api.uninstall('hklm64:A')).toEqual({ ok: true, value: { gone: false, launcher: true, leftovers: [], gaps: [] } })
    expect(await stays.api.uninstall('nie ma')).toMatchObject({ ok: false, code: 'brak' })
    const blind = programs({ agent: (cmd) => (cmd === 'files.measure' ? no('blad', 'Dysk nie odpowiada.') : null) })
    expect(await blind.api.uninstall('hklm64:A')).toMatchObject({ ok: true, value: { gone: true, leftovers: [] } })
  })
})

describe('foldersOf', () => {
  // The paths of Windows are only made with „\\”: on Linux such a name is one folder, which is enough here.
  it('gives nothing for folders that cannot be read', async () => {
    mkdirSync(join(dir, 'x'))
    expect(await foldersOf([join(dir, 'brak')], 'C:\\nie\\ma')).toEqual([])
  })
})
