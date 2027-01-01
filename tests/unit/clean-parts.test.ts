/** The main process of cleaning: the numbers of the button, the programs that are open and the tools of Windows (D32–D36). */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG } from '@shared/catalog'
import type { CleanAsk, CleanDone, CleanReady, CleanRow, CleanStep, RunningApp } from '@shared/clean'
import type { HelperReply } from '@shared/protocol'
import type { Erasure } from '@shared/bin'
import type { JournalEntry, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import { F } from '@shared/scanFormat'
import { createClean, type CleanDeps } from '../../src/main/clean'
import { createBin } from '../../src/main/quarantine'
import { createNetBooks } from '../../src/main/quarantine/netBooks'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan, type TestDir } from '../helpers/rsscan'

const MB = 1024 * 1024
const DAY = 86_400
const SID = 'S-1-5-21-1-2-3-1001'
const NOW = Date.now()
const OLD = Math.floor(NOW / 1000) - 400 * DAY
const HOME = 'C:\\Users\\Test'
const LOCAL = `${HOME}\\AppData\\Local`
const places = { USERPROFILE: HOME, LOCALAPPDATA: LOCAL, APPDATA: `${HOME}\\AppData\\Roaming`, PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows' }
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-clean-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o })
const no = (code: HelperReply['code'], error: string): HelperReply => ({ re: 1, ok: false, code, error })
const file = (mb: number, more: Record<string, number> = {}) => ({ alloc: mb * MB, mtime: OLD, ...more })
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

interface Disk { letter: string; tree: TestDir; dirFlags?: Record<string, number>; serial?: string; at?: number; network?: boolean }
const local = (tree: TestDir, more: TestDir = {}): TestDir => ({ Users: { Test: { AppData: { Local: tree }, ...more } } })
const cache = (mb: number): TestDir => ({ 'User Data': { Default: { Cache: { Cache_Data: { x: file(mb) } }, 'Code Cache': { js: { y: file(1) } }, History: file(2), 'History-journal': file(1) } } })
const usual: Disk = {
  letter: 'C',
  tree: {
    ...local({ Temp: { a: file(3), b: file(2) }, Google: { Chrome: cache(7) }, Microsoft: { Edge: cache(5) } }),
    Windows: { WinSxS: { y: file(50) } },
    '$Recycle.Bin': { [SID]: { $RAAAAAA: file(4), $IAAAAAA: file(0), $RBBBBBB: { z: file(6) }, $IBBBBBB: file(0) }, 'S-1-5-21-9': { $RCCCCCC: file(100) } }
  }
}

const FOX = `${HOME}\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\a.default`
const profile = (o: TestDir): Disk[] => [{ letter: 'C', tree: { Users: { Test: { AppData: { Roaming: { Mozilla: { Firefox: { Profiles: { 'a.default': o } } } } } } } } }]
const fox = profile({ 'cookies.sqlite': file(3), 'cookies.sqlite-wal': file(1), 'cookies.sqlite-shm': file(1) })

interface Now { record?: number; seq?: number; dir?: boolean; bytes?: number; files?: number; newest?: number; error?: string }
interface Options {
  disks?: Disk[]
  /** What the removal for good answers, instead of the quarantine itself. */
  erases?: Erasure
  /** What is in the computer now; by default the scanned disks. */
  volumes?: { letter: string; serial?: string; fs?: string; kind?: string }[] | null
  silent?: { path: string; detail: string }[]
  apps?: () => RunningApp[] | null
  /** What the disk says of a path now; by default what the scan did, and one the scan did not see is there when it has a size. */
  disk?: (path: string) => Now | undefined
  put?: (path: string, allowed: boolean) => Partial<PutResult> | undefined
  /** What the quarantine says when a thing is to come back; by default it comes. */
  back?: (path: string) => Partial<RestoreResult> | undefined
  settings?: () => { keep: string[]; problem?: 'damaged' | 'unreadable' }
  removedFails?: boolean
  noErase?: CleanDeps['noErase']
  onPut?: (n: number, stop: () => void) => void
  consent?: () => HelperReply
  /** How rs-admin ended, of the things on its ticket. */
  purging?: (all: QuarantineItem[]) => HelperReply
  freed?: HelperReply
  account?: string | null
  bin?: HelperReply
  /** How long `bin.check` takes; without a time of its own a question waits half a minute (client.ts). */
  binMs?: number
  /** The answer to the n-th `files.measure` in place of what the disk says. */
  part?: (n: number, args: { paths: string[]; beside?: string[] }) => HelperReply | undefined | Promise<HelperReply | undefined>
  /** Why the names in this folder cannot be read. */
  unlisted?: (folder: string) => string | undefined
  /** A helper from before `beside`. */
  old?: boolean
  /** After how many things of this part the service ends, without an answer; the number of the part is that of its command. */
  dies?: (cmd: 'q.put' | 'q.restore', call: number) => number | undefined
  /** The list of the quarantine cannot be read. */
  unread?: () => boolean
}

const SIDES = ['-wal', '-shm', '-journal']

/** The engine, the quarantine of the window and the cleaning as they are; the helper alone is made up. */
function setup(o: Options = {}) {
  const engine = new ScanEngine(join(dir, 'scans'))
  const disks = o.disks ?? [usual]
  disks.forEach((x, k) => {
    const at = x.at ?? NOW - 60_000
    writeFileSync(join(dir, 'x.rss'), buildScan({ tree: x.tree, dirFlags: x.dirFlags, header: { startedAt: at, finishedAt: at + 1000, volume: { letter: x.letter, path: `${x.letter}:\\`, serial: x.serial ?? `S-${x.letter}`, ...(x.network && { kind: 'network' as const, fs: 'ext4' }) } } }))
    engine.take(`1111111${k}-2222-3333-4444-555555555555`, join(dir, 'x.rss'))
  })
  const calls: string[] = []
  const measures: { paths: string[]; beside?: string[]; measureId?: string }[] = []
  /** The names in a folder that end as the files beside a database: of the scan, and those `disk` has a size for. */
  const beside = (path: string): Record<string, unknown> => {
    const folder = path.slice(0, path.lastIndexOf('\\'))
    const why = o.unlisted?.(folder)
    if (why) return { path, code: 'blad', error: why }
    const [drive, ...parts] = folder.split('\\')
    const names = Object.keys(parts.reduce<TestDir>((at, p) => (at[p] as TestDir | undefined) ?? {}, disks.find((x) => `${x.letter}:` === drive)?.tree ?? {}))
    const born = names.flatMap((n) => SIDES.map((s) => n + s)).filter((n) => !names.includes(n) && (({ bytes, error }: Now) => bytes !== undefined || error)(o.disk?.(`${folder}\\${n}`) ?? {}))
    return { path, names: [...names.filter((n) => SIDES.some((s) => n.endsWith(s))), ...born] }
  }
  const puts: PutItem[][] = []
  /** What the consent window is about. */
  let asked: Record<string, unknown> = {}
  const lying: QuarantineItem[] = []
  const back: JournalEntry[] = []
  let moves = 0
  let leaving: QuarantineItem[] = []
  const parts = { 'q.put': 0, 'q.restore': 0 }
  const service = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    const end = cmd === 'q.put' || cmd === 'q.restore' ? o.dies?.(cmd, ++parts[cmd]) : undefined
    if (end === undefined) return serve(cmd, args)
    if (args.ticketId) asked = { ...asked, items: (asked.items as PutItem[]).slice(0, end) }
    await serve(cmd, { ...args, ...(args.items ? { items: (args.items as PutItem[]).slice(0, end) } : {}), ...(args.ids ? { ids: (args.ids as string[]).slice(0, end) } : {}) })
    return no('blad', 'Usługa pomocnika przerwała połączenie.')
  }
  const serve = async (cmd: string, args: Record<string, unknown>): Promise<HelperReply> => {
    if (cmd === 'journal.list') return ok({ entries: back.slice(args.offset as number), total: back.length })
    if (cmd === 'q.list' && o.unread?.()) return no('blad', 'Usługa pomocnika nie działa.')
    if (cmd === 'q.list') return ok({ items: lying, total: lying.length, version: 1, gaps: [] })
    if (cmd === 'q.allow') {
      asked = args
      calls.push(`q.allow ${(args.items as PutItem[]).length} ${args.reason as string}`)
      return ok({ ticketId: 'a', summary: 'Przeniesienie' })
    }
    if (cmd === 'q.restore') {
      const results = (args.ids as string[]).map((id): RestoreResult => {
        const at = lying.findIndex((q) => q.id === id)
        const r = { id, path: lying[at]!.path, ...o.back?.(lying[at]!.path) }
        if (!r.error) lying.splice(at, 1)
        if (!r.error) back.unshift({ id: `j${back.length}`, at: Date.now(), what: 'przywrocenie', summary: '', path: r.path, files: 1, bytes: 1, ok: true, undo: null })
        return r.error ? { id, code: r.code, error: r.error } : r
      })
      calls.push(`q.restore ${results.length}`)
      return ok({ results })
    }
    if (cmd === 'q.purging') return o.purging?.(leaving) ?? ok()
    if (cmd === 'q.ticket') {
      const mine = lying.filter((q) => (args.ids as string[]).includes(q.id))
      calls.push(`q.ticket ${mine.length}`)
      leaving = mine
      return ok({ ticketId: 'k', summary: 'Usuń trwale', files: mine.reduce((a, q) => a + q.files, 0), bytes: mine.reduce((a, q) => a + q.bytes, 0), paths: mine.map((q) => q.path) })
    }
    if (cmd !== 'q.put') {
      calls.push(`${cmd} ${JSON.stringify(args)}`)
      return cmd === 'clean.result' ? (o.freed ?? ok({ freed: 9 * MB })) : ok({ ticketId: 't', summary: 'Sprzątanie' })
    }
    const allowed = args.ticketId === 'a'
    const items = (allowed ? asked.items : args.items) as PutItem[]
    puts.push(items)
    calls.push(allowed ? 'q.put za zgodą' : String(args.reason))
    o.onPut?.(puts.length, () => void bin.stop())
    const results = items.map((i): PutResult => {
      const r = { path: i.path, id: `q${++moves}`, ...o.put?.(i.path, allowed) }
      if (r.code && r.code !== 'zmienione') return { path: r.path, code: r.code, error: r.error }
      lying.push({ id: r.id, path: i.path, dir: false, bytes: i.bytes, files: i.files, movedAt: Date.now(), expired: false, reason: '' })
      return r
    })
    return ok({ results })
  }
  /** These go for good: rs-admin writes each down, and what it has no time to, the service before its next list. */
  const purged = (some: QuarantineItem[]): void => {
    for (const q of some) {
      lying.splice(lying.indexOf(q), 1)
      back.unshift({ id: `u-${q.id}`, at: Date.now(), what: 'usuniecie', summary: '', path: q.path, files: q.files, bytes: q.bytes, ok: true, undo: null, item: q.id })
    }
  }
  const consent = async (ticketId: string): Promise<HelperReply> => {
    calls.push('ZGODA')
    const r = o.consent?.() ?? ok()
    if (r.ok && ticketId === 'k') purged(leaving)
    return r
  }
  const agent = async (cmd: string, args: Record<string, unknown> = {}, ms = 30_000): Promise<HelperReply> => {
    if (cmd === 'volumes') return o.volumes === null ? no('blad', 'Agent nie działa.') : ok({ silent: o.silent ?? [], volumes: (o.volumes ?? disks).map((v) => ({ fs: 'NTFS', kind: 'internal', path: `${v.letter}:\\`, serial: `S-${v.letter}`, ...v })) })
    if (cmd === 'bin.check') return calls.push(`${cmd} ${JSON.stringify(args)}`), (o.binMs ?? 0) > ms ? no('blad', 'Program pomocniczy nie odpowiedział na czas.') : (o.bin ?? ok())
    if (cmd === 'app.list') {
      const apps = o.apps ? o.apps() : []
      return apps ? ok({ apps: apps.filter((a) => (args.names as string[]).includes(a.name)), account: o.account === undefined ? SID : o.account }) : no('blad', 'Agent nie działa.')
    }
    if (cmd !== 'files.measure') return calls.push(`${cmd} ${JSON.stringify(args)}`), ok()
    const paths = args.paths as string[]
    calls.push(`files.measure ${paths.length}`)
    measures.push(args as never)
    const said = await o.part?.(measures.length, args as never)
    if (said) return said
    return ok({
      ...(args.beside && !o.old ? { beside: (args.beside as string[]).map(beside) } : {}),
      items: engine.places(paths).map((p, i) => {
        const now = o.disk?.(paths[i]!)
        if (now?.error) return { path: paths[i], code: 'blad', error: now.error }
        if (!p && now?.bytes === undefined) return { path: paths[i], code: 'brak', error: 'Nie ma takiego pliku ani folderu.' }
        return { path: paths[i], dir: false, record: p?.node ?? 900 + i, seq: 1, bytes: p?.bytes ?? 0, files: p?.files ?? 1, stamp: `z${i}`, newest: OLD * 1000, ...now }
      })
    })
  }
  const settings = o.settings ?? (() => ({ keep: [] }))
  const bin = createBin({ link: { service, consent, agent: async () => ok({ items: [], total: 0, version: 1, gaps: [] }) }, books: createNetBooks({ journal: join(dir, 'net-journal.json'), bins: join(dir, 'net-bins.json'), purges: join(dir, 'net-purges.json'), moves: join(dir, 'net-moves.json'), log: () => undefined }), engine: later(engine), settings, awake: (w) => w(), log: () => undefined })
  const removed: string[] = []
  const clean = createClean({ link: { agent, service, consent }, engine: later(engine), together: o.erases ? (work) => bin.together((steps) => work({ ...steps, eraseMoved: async () => o.erases! })) : bin.together, noErase: o.noErase ?? bin.noErase, settings, onStop: bin.onStop, removed: async (paths) => (o.removedFails ? Promise.reject(new Error('Wątek skanu nie odpowiada.')) : void removed.push(...paths)), places, now: () => NOW, wait: async () => undefined, awake: (w) => w(), log: () => undefined })
  const list = async (days = 90) => {
    const r = await clean.list(days)
    if (!r.ok) throw new Error(r.error)
    return r.value
  }
  const row = async (id: string): Promise<CleanRow> => (await list()).rows.find((r) => r.category.id === id)!
  const measure = async (...asks: (string | CleanAsk)[]): Promise<CleanReady[]> => {
    await list()
    const r = await clean.measure(asks.map((a) => (typeof a === 'string' ? { id: a } : a)), 90)
    if (!r.ok) throw new Error(r.error)
    calls.length = 0
    return r.value
  }
  const seenOf = (ready: CleanReady[]) => ready.filter((r) => !r.skipped).map((r) => ({ id: r.id, files: r.files, bytes: r.bytes ?? 0 }))
  /** The question and „Wyczyść”. */
  const go = async (...asks: (string | CleanAsk)[]): Promise<CleanDone[]> => does(false, asks)
  const forGood = async (...asks: (string | CleanAsk)[]): Promise<CleanDone[]> => does(true, asks)
  const does = async (good: boolean, asks: (string | CleanAsk)[]): Promise<CleanDone[]> => {
    const r = await clean.run(seenOf(await measure(...asks)), good)
    if (!r.ok) throw new Error(r.error)
    return r.value
  }
  return { engine, clean, bin, calls, measures, removed, puts, lying, purged, list, row, measure, seenOf, go, forGood }
}
const app = (o: Partial<RunningApp> = {}): RunningApp => ({ pid: 100, born: '1', name: 'chrome', title: 'Strona', windows: 1, guarded: false, ...o })
const names = (items: PutItem[]): string[] => items.map((i) => i.path.split('\\').at(-1)!).sort()

describe('the list', () => {
  it('shows the numbers of the scan, and no number where only Windows knows it', async () => {
    const t = setup()
    expect((await t.list()).rows).toHaveLength(CATALOG.length)
    expect(await t.row('temp')).toMatchObject({ bytes: 5 * MB, files: 2, places: 2, why: null, running: [], disks: ['C:'], partial: null })
    expect(await t.row('chrome-cache')).toMatchObject({ bytes: 7 * MB, held: { bytes: 0, files: 0, places: 0 } })
    expect(await t.row('component-store')).toMatchObject({ bytes: null, why: expect.stringContaining('dopiero po sprzątaniu') })
  })

  it('says „nie wiadomo” and which scan is missing, never zero', async () => {
    const none = await setup({ disks: [], volumes: [{ letter: 'C' }] }).list()
    expect(none.scannedAt).toEqual([])
    expect(none.rows.every((r) => r.bytes === null && r.why === 'Potrzebny jest skan dysku C:.')).toBe(true)
    // Only the other disk was scanned: nothing is known about the places of Windows and of the user.
    const t = setup({ disks: [{ letter: 'D', tree: { Gry: { a: file(1) } } }], volumes: [{ letter: 'C' }, { letter: 'D' }] })
    for (const id of ['temp', 'chrome-cache', 'downloads', 'windows-old', 'recycle-bin']) expect(await t.row(id), id).toMatchObject({ bytes: null, why: 'Potrzebny jest skan dysku C:.' })
  })

  it('names the disks a number leaves out', async () => {
    const t = setup({ volumes: [{ letter: 'C' }, { letter: 'D' }, { letter: 'E' }, { letter: 'F', fs: 'exFAT' }, { letter: 'N', kind: 'network' }] })
    expect(await t.row('recycle-bin')).toMatchObject({ bytes: 10 * MB, disks: ['C:'], partial: 'Bez dysków D: i E:, bo nie ma ich skanów. Bez dysku sieciowego N:, bo Windows nie ma na nim Kosza.' })
    // Nothing on the scanned one is not nothing at all.
    expect(await t.row('driver-installers')).toMatchObject({ bytes: null, why: 'Potrzebny jest skan dysków D:, E: i N:.' })
    expect(await t.row('temp')).toMatchObject({ bytes: 5 * MB, partial: null })
  })

  it('counts a network disk with the places of any disk, whatever system of files its server has', async () => {
    const net: Disk = { letter: 'N', network: true, tree: { SteamLibrary: { steamapps: { shadercache: { 440: file(6) } } }, '$Recycle.Bin': { [SID]: { $RAAAAAA: file(100), $IAAAAAA: file(0) } } } }
    const unscanned = setup({ volumes: [{ letter: 'C' }, { letter: 'N', kind: 'network' }] })
    expect(await unscanned.row('shaders-steam')).toMatchObject({ bytes: null, why: 'Potrzebny jest skan dysku N:.' })
    expect(await unscanned.row('temp')).toMatchObject({ bytes: 5 * MB, partial: null })
    const t = setup({ disks: [usual, net], volumes: [{ letter: 'C' }, { letter: 'N', kind: 'network', fs: 'ext4' }], disk: (path) => (path.startsWith('N:') ? { record: 0, seq: 0 } : undefined) })
    expect(await t.row('shaders-steam')).toMatchObject({ bytes: 6 * MB, disks: ['C:', 'N:'], partial: null })
    // Windows has no bin there, and the number of the bin says so.
    expect(await t.row('recycle-bin')).toMatchObject({ bytes: 10 * MB, disks: ['C:'], partial: 'Bez dysku sieciowego N:, bo Windows nie ma na nim Kosza.' })
    expect(await t.measure('shaders-steam')).toMatchObject([{ bytes: 6 * MB, net: 1, disks: ['N:'] }])
    expect(await t.measure('temp')).toMatchObject([{ bytes: 5 * MB }])
    expect((await t.measure('temp'))[0]).not.toHaveProperty('net')
    // What the agent says of a place there is told once, however many of them it says it of.
    const said = setup({ disks: [usual, net], volumes: [{ letter: 'C' }, { letter: 'N', kind: 'network', fs: 'ext4' }], disk: (path) => (path.startsWith('N:') ? { record: 0, seq: 0, note: 'Nie wiadomo, czy są tu skróty.' } : undefined) })
    expect((await said.measure('shaders-steam', 'temp')).map((r) => r.note)).toEqual(['Nie wiadomo, czy są tu skróty.', undefined])
  })

  describe('one place seen under several letters', () => {
    const shaders = (letter: string, mb: number): Disk => ({ letter, network: true, tree: { SteamLibrary: { steamapps: { shadercache: { 440: file(mb) } } } } })
    const net = (letter: string, share: string, own = false) => ({ letter, kind: 'network' as const, fs: 'ext4', share, own })
    const see = async (disks: Disk[], volumes: Options['volumes']) => {
      const t = setup({ disks: [usual, ...disks], volumes: [{ letter: 'C' }, ...volumes!] })
      const [row, { gaps }] = [await t.row('shaders-steam'), await t.list()]
      return { bytes: (row.bytes ?? 0) / MB, disks: row.disks, partial: row.partial, gaps, crowds: t }
    }
    it('one share under two letters is counted once', async () => {
      expect(await see([shaders('Y', 6), shaders('Z', 6)], [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\dane')])).toMatchObject({ bytes: 6, disks: ['C:', 'Y:'], partial: null, gaps: ['Dysk Z: pokazuje te same pliki co dysk Y:, więc jego skan nie jest tu liczony drugi raz.'] })
      // Also when only one of the letters was scanned: the other needs no scan.
      expect(await see([shaders('Z', 6)], [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\dane')])).toMatchObject({ bytes: 6, disks: ['C:', 'Z:'], partial: null })
    })
    it('two shares of one server are both counted, with a word that they may overlap', async () => {
      expect(await see([shaders('Y', 6), shaders('Z', 7)], [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\foto')])).toMatchObject({ bytes: 13, gaps: ['Dyski sieciowe Y: i Z: mogą częściowo pokazywać te same pliki. Takie pliki są tu wtedy policzone więcej niż raz.'] })
      expect(await see([shaders('Y', 6), shaders('Z', 7)], [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\nas\\foto')])).toMatchObject({ bytes: 13, gaps: [] })
    })
    it('a share of this computer is left out: its files are on an ordinary disk', async () => {
      const r = await see([shaders('Z', 6)], [net('Z', '\\\\komputer\\dane', true)])
      expect(r).toMatchObject({ bytes: 0, disks: ['C:'], partial: null, gaps: ['Dysk Z: to folder tego komputera, więc jego skan nie jest tu liczony. Jeśli dysk, na którym ten folder leży, nie ma skanu, te pliki nie są policzone.'] })
      expect(await r.crowds.row('recycle-bin')).toMatchObject({ partial: null })
      expect(await r.crowds.clean.crowds('11111111-2222-3333-4444-555555555555')).toEqual([])
      // Not scanned is no gap either.
      expect(await see([], [net('Z', '\\\\komputer\\dane', true)])).toMatchObject({ disks: ['C:'], partial: null })
      // Of the hidden share of a whole disk Windows says which one that is.
      const hidden = async (share: string) => (await see([shaders('Z', 6)], [{ letter: 'D' }, net('Z', share, true)])).gaps
      expect(await hidden('\\\\komputer\\C$')).toEqual(['Dysk Z: to folder tego komputera, więc jego skan nie jest tu liczony. Te same pliki są policzone na jego zwykłym dysku.'])
      expect(await hidden('\\\\komputer\\D$\\Filmy')).toEqual(['Dysk Z: to folder tego komputera, więc jego skan nie jest tu liczony. Dysk, na którym ten folder leży, nie ma skanu, więc te pliki nie są policzone.'])
    })
    it('of two letters of one share the newer scan is counted', async () => {
      const at = (d: Disk, days: number): Disk => ({ ...d, at: NOW - days * DAY * 1000 })
      const volumes = [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\dane')]
      expect(await see([at(shaders('Y', 6), 90), at(shaders('Z', 8), 2)], volumes)).toMatchObject({ bytes: 8, disks: ['C:', 'Z:'] })
      expect(await see([at(shaders('Y', 6), 2), at(shaders('Z', 8), 90)], volumes)).toMatchObject({ bytes: 6, disks: ['C:', 'Y:'] })
    })
  })

  it('counts by the kind of the disk which things lie on a network one', async () => {
    const t = setup({ disk: () => ({ record: 0, seq: 0 }) })
    expect((await t.measure('temp'))[0]).not.toHaveProperty('net')
  })

  it('a network disk that is not connected now is said by its own words', async () => {
    const net: Disk = { letter: 'N', network: true, tree: { a: file(1) } }
    expect((await setup({ disks: [usual, net], volumes: [{ letter: 'C' }] }).list()).gaps).toEqual(['Dysk sieciowy N: nie jest teraz podłączony, więc jego skan nie jest tu liczony.'])
  })

  it('a folder the scan could not read is not an empty one', async () => {
    const t = setup({ disks: [{ letter: 'C', tree: { ...local({ Temp: {} }, { Downloads: {} }), Windows: { Temp: {} } }, dirFlags: { 'Windows\\Temp': F.DENIED, 'Users\\Test\\Downloads': F.DENIED } }] })
    expect(await t.row('temp')).toMatchObject({ bytes: null, why: 'Skan nie odczytał tego miejsca: C:\\Windows\\Temp', leftCount: 1 })
    expect(await t.row('downloads')).toMatchObject({ bytes: null, why: `Skan nie odczytał tego miejsca: ${HOME}\\Downloads` })
    expect(await t.row('shaders-windows')).toMatchObject({ bytes: 0, why: null })
  })

  it('counts only the disks that are here now, by their serial numbers, and says what became of the others', async () => {
    const thrown = (mb: number): TestDir => ({ '$Recycle.Bin': { [SID]: { $RAAAAAA: file(mb) } } })
    const disks: Disk[] = [{ letter: 'C', tree: thrown(1) }, { letter: 'E', tree: thrown(10), at: NOW - 200 * DAY * 1000 }, { letter: 'F', tree: thrown(100) }, { letter: 'G', tree: thrown(1000) }]
    const t = setup({ disks, volumes: [{ letter: 'C' }, { letter: 'F', serial: 'inny' }], silent: [{ path: 'G:\\', detail: 'Jest zablokowany.' }] })
    const list = await t.list()
    expect(list.gaps).toEqual(expect.arrayContaining(['Dysku E: nie ma teraz w komputerze, więc jego skan nie jest tu liczony.', 'Pod literą F: jest teraz inny dysk niż podczas skanu, więc tamten skan nie jest tu liczony.', 'Dysk G: teraz nie odpowiada, więc jego skan nie jest tu liczony. Jest zablokowany.']))
    expect(list.scannedAt).toEqual([NOW - 59_000])
    expect(await t.row('recycle-bin')).toMatchObject({ bytes: MB, disks: ['C:'], partial: 'Bez dysku F:, bo nie ma jego skanu.' })
    await t.go('recycle-bin')
    expect(t.calls.find((c) => c.startsWith('clean.ticket'))).toBe(`clean.ticket {"what":"recycle-bin","bins":[{"letter":"C","seenAt":${NOW - 60_000}}]}`)
    expect((await setup({ volumes: null }).row('temp'))).toMatchObject({ bytes: null, why: 'Nie udało się sprawdzić, które dyski są teraz w komputerze.' })
  })

  it('says when every disk was scanned that a row with a number names, also one it found nothing on', async () => {
    const volumes = ['C', 'D', 'E'].map((letter) => ({ letter }))
    const thrown: TestDir = { '$Recycle.Bin': { [SID]: { $RAAAAAA: file(1) } } }
    const other = (letter: string, tree: TestDir, days: number): Disk => ({ letter, tree, at: NOW - days * DAY * 1000 })
    const dates = async (...disks: Disk[]) => (await setup({ disks, volumes }).list()).scannedAt.map((at) => Math.round((NOW - at) / (DAY * 1000))).sort((a, b) => a - b)
    // The bin of D: was empty forty days ago, and the row of the bin says „dyski C:, D:”.
    expect(await dates(usual, other('D', { Filmy: { a: file(9) } }, 40))).toEqual([0, 40])
    expect(await dates(usual, other('D', thrown, 40), other('E', { Filmy: {} }, 90))).toEqual([0, 40, 90])
    // The zeros are from somewhere too.
    const empty = [other('C', { Filmy: {} }, 7), other('D', { Filmy: {} }, 40)]
    expect(await dates(...empty, other('E', { Filmy: {} }, 90))).toEqual([7, 40, 90])
    // Without a scan of E: the row of the bin has no number, and no other row names D:.
    expect(await dates(...empty)).toEqual([7])
  })

  it('an open program holds only its own places', async () => {
    let apps: RunningApp[] | null = [app({ name: 'msedge' })]
    const t = setup({ apps: () => apps })
    expect(await t.row('browser-code-cache')).toMatchObject({ bytes: 2 * MB, held: { bytes: MB, files: 1, places: 1 }, running: [{ name: 'msedge' }] })
    expect(await t.row('chrome-cache')).toMatchObject({ held: { places: 0 }, running: [] })
    apps = null
    expect(await t.row('browser-code-cache')).toMatchObject({ held: { bytes: 2 * MB, places: 2 }, running: null })
  })

  it('does not guess whose bin it is', async () => {
    const t = setup({ account: null })
    expect(await t.row('recycle-bin')).toMatchObject({ bytes: null, why: expect.stringContaining('który Kosz') })
    expect(await t.measure('recycle-bin')).toMatchObject([{ skipped: expect.stringContaining('nic tu nie było') }])
  })
})

describe('before the question', () => {
  it('measures the places anew and says what the disk says, not what the scan did', async () => {
    const t = setup({ disk: (path) => (path.endsWith('Cache_Data') ? { bytes: 8 * MB, files: 3 } : undefined) })
    expect(await t.measure('chrome-cache')).toMatchObject([{ id: 'chrome-cache', bytes: 8 * MB, files: 3, places: 1, disks: ['C:'], dropped: [], skipped: null }])
    expect(await t.go('chrome-cache')).toMatchObject([{ moved: { files: 3, bytes: 8 * MB } }])
    // With the stamp of the measurement: one file changed since is enough for the service to refuse.
    expect(t.puts[0]).toEqual([{ path: `${LOCAL}\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data`, record: expect.any(Number), seq: 1, bytes: 8 * MB, files: 3, stamp: 'z0' }])
  })

  it('leaves what changed after an old scan, and says why', async () => {
    const t = setup({ disk: (path) => (path.endsWith('\\a') ? { newest: NOW - 3 * DAY * 1000 } : path.endsWith('\\b') ? { newest: NOW - 8 * DAY * 1000 } : undefined) })
    expect(await t.measure('temp')).toMatchObject([{ bytes: 2 * MB, files: 1, places: 1, droppedCount: 1, dropped: [{ path: `${LOCAL}\\Temp\\a`, why: expect.stringMatching(/^Zmienione w ostatnich 7.dniach\.$/) }] }])
    await t.go('temp')
    expect(names(t.puts[0]!)).toEqual(['b'])
    const undated = setup({ disk: () => ({ newest: 0 }) })
    expect(await undated.measure('temp', 'chrome-cache')).toMatchObject([{ droppedCount: 2, skipped: 'Nie ma tu już nic do wyczyszczenia.' }, { droppedCount: 0, skipped: null }])
  })

  it('says what could not be measured, and nothing goes when the helper is silent', async () => {
    const t = setup({ disk: (path) => (path.endsWith('\\a') ? { error: 'Odmowa dostępu.' } : undefined) })
    expect(await t.measure('temp')).toMatchObject([{ places: 1, dropped: [{ why: 'Odmowa dostępu.' }] }])
  })

  it('what is no longer there is not told as something that stays', async () => {
    const t = setup()
    t.engine.places = ((was) => (paths: string[]) => was.call(t.engine, paths).map((p, i) => (paths[i]!.endsWith('\\a') ? null : p)))(t.engine.places)
    expect(await t.measure('temp')).toMatchObject([{ places: 1, dropped: [], droppedCount: 0 }])
  })

  it('takes of Pobrane only what was ticked, never the whole', async () => {
    const downloads = { 'stary.zip': file(5), 'umowa.pdf': file(1), wesele: { 'a.jpg': file(3) }, 'swiezy.zip': file(1, { mtime: Math.floor(NOW / 1000) }) }
    const t = setup({ disks: [{ letter: 'C', tree: local({}, { Downloads: downloads }) }], disk: (path) => (path.endsWith('umowa.pdf') ? { newest: NOW - 1000 } : undefined) })
    expect(await t.row('downloads')).toMatchObject({ bytes: 9 * MB, places: 3, tooNew: 1, date: 'zmiana' })
    const at = (name: string): string => `${HOME}\\Downloads\\${name}`
    const shown = await t.clean.places('downloads', 90)
    expect(shown).toMatchObject({ ok: true, value: [{ path: at('stary.zip'), used: OLD * 1000 }, { path: at('wesele') }, { path: at('umowa.pdf') }] })
    expect(await t.clean.measure([{ id: 'downloads' }], 90)).toMatchObject({ ok: false, code: 'argument' })
    expect(await t.clean.measure([{ id: 'temp', only: [at('stary.zip')] }], 90)).toMatchObject({ ok: false, code: 'argument' })
    const ready = await t.measure({ id: 'downloads', only: [at('stary.zip'), at('umowa.pdf'), at('nie ma.txt')] })
    expect(ready).toMatchObject([{ bytes: 5 * MB, items: [{ path: at('stary.zip'), bytes: 5 * MB, files: 1 }], droppedCount: 2 }])
    expect(await t.clean.run(t.seenOf(ready), false)).toMatchObject({ ok: true })
    expect(names(t.puts.flat())).toEqual(['stary.zip'])
  })

  it('shows of Pobrane what is older than the age that was chosen', async () => {
    const ago = (days: number): number => Math.floor(NOW / 1000) - days * DAY
    const t = setup({ disks: [{ letter: 'C', tree: local({}, { Downloads: { a: file(4, { mtime: ago(40) }), b: file(2, { mtime: ago(100) }), c: file(1) } }) }] })
    const shown = async (days: number) => {
      const [r, l] = [await t.clean.places('downloads', days), await t.list(days)]
      return [r.ok && r.value.map((p) => p.path.at(-1)), l.rows.find((x) => x.category.id === 'downloads')!.places]
    }
    expect([await shown(30), await shown(90), await shown(365)]).toEqual([[['a', 'b', 'c'], 3], [['b', 'c'], 2], [['c'], 1]])
  })

  it('leaves out what an open program holds now', async () => {
    const t = setup({ apps: () => [app({ name: 'msedge' })] })
    expect(await t.measure('browser-code-cache', 'edge-cache')).toMatchObject([{ bytes: MB, places: 1, waiting: 'otwarty jest program: Edge.', skipped: null }, { skipped: 'Pominięte teraz: otwarty jest program: Edge.' }])
  })

  it('forgets the measurement when the question is closed', async () => {
    const t = setup()
    const seen = t.seenOf(await t.measure('temp'))
    expect(await t.clean.measure([], 90)).toEqual({ ok: true, value: [] })
    expect(await t.clean.run(seen, false)).toMatchObject({ ok: false, code: 'zmienione' })
    expect(t.puts).toEqual([])
  })
})

describe('measuring many things', () => {
  const temp = (count: number, more: TestDir = {}): Disk[] => [{ letter: 'C', tree: local({ Temp: { ...Object.fromEntries(Array.from({ length: count }, (_, i) => [`t${String(i).padStart(4, '0')}.tmp`, file(1)])), ...more } }) }]
  const steps = (t: ReturnType<typeof setup>): CleanStep[] => {
    const all: CleanStep[] = []
    t.clean.onStep((s) => s && all.push(s))
    return all
  }

  it('asks about each file once and about its folder once, and says how far it is', async () => {
    const t = setup({ disks: temp(2000) })
    const told = steps(t)
    expect(await t.measure('temp')).toMatchObject([{ places: 2000, droppedCount: 0, skipped: null }])
    expect(t.measures.length).toBeLessThanOrEqual(10)
    expect(t.measures.reduce((a, m) => a + m.paths.length, 0)).toBe(2000)
    expect(t.measures.flatMap((m) => m.beside ?? [])).toHaveLength(1)
    const checks = told.filter((s) => s.what === 'sprawdzanie')
    expect(checks.length).toBeGreaterThanOrEqual(2)
    expect(checks.every((s) => s.total === 2000)).toBe(true)
    expect(checks.map((s) => s.done!)).toEqual([...checks.map((s) => s.done!)].sort((a, b) => a - b))
    expect(checks[0]!.done).toBe(0)
    expect(checks.at(-1)!.done).toBe(2000)
  })

  it('counts all the chosen categories as one', async () => {
    const t = setup({ disks: [{ letter: 'C', tree: { ...temp(300)[0]!.tree, Windows: { Temp: { x: file(1), y: file(1) } } } }, { letter: 'D', tree: {} }] })
    const told = steps(t)
    await t.measure('temp', 'shaders-windows')
    expect(told.map((s) => s.total)).toEqual(told.map(() => 302))
  })

  it('a part of a database born after the scan is seen by the list of the folder, also of a folder already gone through', async () => {
    const t = setup({ disks: temp(450, { 'zz.db': file(3) }), disk: (path) => (path.endsWith('zz.db-wal') ? { bytes: MB, files: 1 } : undefined) })
    expect(await t.measure('temp')).toMatchObject([{ places: 452, bytes: 454 * MB }])
    expect(t.measures.reduce((a, m) => a + m.paths.length, 0)).toBe(452)
  })

  it('a folder whose names cannot be read is „nie wiadomo”: its files stay, those of the others go', async () => {
    const disks: Disk[] = [{ letter: 'C', tree: { ...local({ Temp: { a: file(1), folder: { x: file(1) } } }), Windows: { Temp: { b: file(2) } } } }]
    const t = setup({ disks, unlisted: (folder) => (folder === 'C:\\Windows\\Temp' ? 'Odmowa dostępu.' : undefined) })
    expect(await t.measure('temp')).toMatchObject([{ places: 2, bytes: 2 * MB, droppedCount: 1, dropped: [{ path: 'C:\\Windows\\Temp\\b', why: 'Nie udało się sprawdzić, czy obok nie leży reszta tej samej bazy danych. Odmowa dostępu.' }], skipped: null }])
  })

  it('a helper that cannot list a folder yet is asked about each name, as before', async () => {
    const t = setup({ old: true, disks: fox, disk: () => undefined })
    expect(await t.measure('firefox-cookies')).toMatchObject([{ places: 3, droppedCount: 0 }])
    expect(t.measures.flatMap((m) => m.paths).sort()).toEqual(['', '-journal', '-shm', '-wal'].map((s) => `${FOX}\\cookies.sqlite${s}`))
  })

  it('one failed part takes only its own files away, and is not asked again', async () => {
    const t = setup({ disks: temp(600), part: (n) => (n === 2 ? no('blad', 'Program pomocniczy nie odpowiedział na czas.') : undefined) })
    const [ready] = await t.measure('temp')
    expect(ready).toMatchObject({ skipped: null, dropped: expect.arrayContaining([{ path: expect.any(String), why: 'Program pomocniczy nie odpowiedział na czas.' }]) })
    expect(ready!.droppedCount).toBe(t.measures[1]!.paths.length)
    expect(ready!.places).toBe(600 - ready!.droppedCount)
    const asked = t.measures.flatMap((m) => m.paths)
    expect(new Set(asked).size).toBe(asked.length)
    expect(await t.clean.run(t.seenOf([ready!]), false)).toMatchObject({ ok: true, value: [{ moved: { files: ready!.places } }] })
  })

  it('a helper that does not answer at all is not asked about every part', async () => {
    const t = setup({ disks: temp(2000), part: () => no('blad', 'Program pomocniczy nie działa.') })
    expect(await t.measure('temp', 'shaders-windows')).toMatchObject([{ places: 0, skipped: 'Nie udało się zmierzyć tych miejsc na dysku. Program pomocniczy nie działa.' }, {}])
    expect(t.measures.length).toBeLessThanOrEqual(3)
  })

  it('when the question is closed the helper stops counting, and nothing more is told', async () => {
    let answer = (_: HelperReply | undefined): void => undefined
    const t = setup({ disks: temp(600), part: (n) => (n === 2 ? new Promise((r) => (answer = r)) : undefined) })
    const told = steps(t)
    await t.list()
    const first = t.clean.measure([{ id: 'temp' }], 90)
    while (t.measures.length < 2) await new Promise((r) => setTimeout(r, 1))
    await t.clean.measure([], 90)
    expect(t.calls.at(-1)).toBe(`files.measureStop ${JSON.stringify({ measureId: t.measures[1]!.measureId })}`)
    const before = told.length
    answer(undefined)
    expect(await first).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.measures).toHaveLength(2)
    expect(told).toHaveLength(before)
  })
})

describe('the cleaning', () => {
  it('moves the chosen categories and nothing else, and says what it is at', async () => {
    const t = setup()
    const steps: (CleanStep | null)[] = []
    t.clean.onStep((s) => steps.push(s))
    expect(await t.go('temp')).toEqual([{ id: 'temp', moved: { files: 2, bytes: 5 * MB }, removed: { files: 0, bytes: 0, places: 0 }, ids: [expect.stringMatching(/^q/), expect.stringMatching(/^q/)], refused: [], skipped: null, going: null, freed: null, shared: false }])
    expect(t.calls).toEqual(['Czyszczenie: Pliki tymczasowe'])
    expect(steps.filter((s) => s?.what !== 'sprawdzanie')).toEqual([null, { id: 'temp', what: 'przeniesienie', since: NOW }, null])
  })

  it('„Przerwij” in the last or the only part stops all that is left, also the consent of Windows', async () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`f${i}`, file(1)]))
    const disks: Disk[] = [{ letter: 'C', tree: { ...local({ Temp: many, D3DSCache: { a: file(1) } }), 'Windows.old': { x: file(1) } } }]
    const t = setup({ disks, onPut: (n, stop) => void (n === 1 && stop()) })
    const rest = 'Przerwano, zanim przyszła na to kolej.'
    expect(await t.go('temp', 'shaders-windows', 'windows-old')).toMatchObject([{ id: 'temp', moved: { files: 30 }, skipped: null }, { id: 'shaders-windows', moved: { files: 0 }, skipped: rest }, { id: 'windows-old', skipped: rest }])
    expect(t.calls).toEqual(['Czyszczenie: Pliki tymczasowe'])
    // The next cleaning starts afresh.
    expect(await t.go('shaders-windows')).toMatchObject([{ skipped: null, moved: { files: 1 } }])
  })

  it('cleans once at a time, and says so to whoever wants to close the program', async () => {
    const t = setup()
    const seen = t.seenOf(await t.measure('temp'))
    expect(t.clean.busy()).toBeNull()
    const first = t.clean.run(seen, false)
    expect(t.clean.busy()).toMatchObject({ what: 'Trwa czyszczenie.' })
    expect(await t.clean.run(seen, false)).toMatchObject({ ok: false, code: 'zajete' })
    expect(await t.clean.measure([{ id: 'temp' }], 90)).toMatchObject({ ok: false, code: 'zajete' })
    expect(await first).toMatchObject({ ok: true })
    expect(t.clean.busy()).toBeNull()
  })

  it('moves nothing at all when one number is not what the button said', async () => {
    const t = setup()
    const seen = t.seenOf(await t.measure('temp', 'chrome-cache'))
    seen[1]!.bytes++
    expect(await t.clean.run(seen, false)).toMatchObject({ ok: false, code: 'zmienione' })
    for (const wrong of [[{ id: 'nie-ma', files: 0, bytes: 0 }], [], [seen[0]!, seen[0]!]]) {
      await t.measure('temp', 'chrome-cache')
      expect(await t.clean.run(wrong, false)).toMatchObject({ ok: false, code: 'zmienione' })
    }
    expect(t.puts).toEqual([])
  })

  it('leaves the files of an open program alone, also when it was opened after the question', async () => {
    let apps: RunningApp[] | null = []
    const t = setup({ apps: () => apps })
    let ready = await t.measure('temp', 'chrome-cache', 'browser-code-cache')
    apps = [app(), app({ pid: 101 })]
    const r = await t.clean.run(t.seenOf(ready), false)
    expect(r).toMatchObject({ ok: true, value: [{ id: 'temp', skipped: null }, { id: 'chrome-cache', moved: { files: 0, bytes: 0 }, skipped: 'Pominięte, bo otwarty jest program: Chrome.' }, { id: 'browser-code-cache', moved: { files: 1, bytes: MB }, skipped: 'Pominięte, bo otwarty jest program: Chrome.' }] })
    apps = []
    ready = await t.measure('chrome-cache')
    // Not knowing is not „closed”.
    apps = null
    expect(await t.clean.run(t.seenOf(ready), false)).toMatchObject({ ok: true, value: [{ moved: { files: 0 }, skipped: expect.stringContaining('nie udało się sprawdzić') }] })
  })

  it('tells what stayed, counts only what went, and remembers files with other names', async () => {
    const t = setup({ put: (path) => (path.endsWith('\\a') ? { code: 'uzywane', error: 'Otwarty w innym programie.' } : { shared: true }) })
    expect(await t.go('temp')).toMatchObject([{ moved: { files: 1, bytes: 2 * MB }, refused: [{ code: 'uzywane' }], shared: true }])
  })

  it('a folder with something of „nie ruszać” inside stays, also when it was marked after the scan', async () => {
    let keep: string[] = []
    const t = setup({ disks: [{ letter: 'C', tree: local({ Temp: { gra: { zapis: file(1) }, inny: file(2) } }) }], settings: () => ({ keep }) })
    keep = [`${LOCAL}\\Temp\\gra\\zapis`]
    expect(await t.measure('temp')).toMatchObject([{ places: 1, dropped: [{ path: `${LOCAL}\\Temp\\gra`, why: 'Oznaczone „nie ruszać”.' }] }])
  })

  it('asks again only when there is more than one question holds', async () => {
    const many = Object.fromEntries(Array.from({ length: 2100 }, (_, i) => [`f${i}`, file(1)]))
    const t = setup({ disks: [{ letter: 'C', tree: local({ Temp: many }) }], put: (_, allowed) => (allowed ? undefined : { code: 'uprawnienia', error: 'Wymaga zgody.' }) })
    expect(await t.go('temp')).toMatchObject([{ moved: { files: 2100 }, refused: [] }])
    expect(t.calls.filter((c) => c === 'ZGODA')).toHaveLength(2)
  })

  it('asks Windows once for all the categories, and after „Nie” about none of the rest', async () => {
    const own = ['temp', 'shaders-windows', 'memory-dumps', 'windows-logs', 'windows-update', 'error-reports']
    const disks: Disk[] = [{ letter: 'C', tree: { ...local({ Temp: { 'stary.tmp': file(1), admin: file(1) }, D3DSCache: { admin: file(1) } }), Windows: { Minidump: { admin: file(1) }, Logs: { CBS: { admin: file(1) } }, SoftwareDistribution: { Download: { admin: file(1) } } }, ProgramData: { Microsoft: { Windows: { WER: { ReportArchive: { admin: file(1) } } } } } } }]
    const theirs = { put: (path: string, allowed: boolean) => (path.endsWith('admin') && !allowed ? { code: 'uprawnienia', error: 'Przeniesienie wymaga zgody Windowsa.' } : undefined) }
    const t = setup({ disks, ...theirs })
    const steps: string[] = []
    t.clean.onStep((s) => s && s.what !== 'sprawdzanie' && steps.push([s.what, s.total].filter(Boolean).join(' ')))
    const done = await t.go(...own)
    expect(done.map((d) => [d.id, d.moved.files, d.refused.length]).sort()).toEqual(own.map((id) => [id, id === 'temp' ? 2 : 1, 0]).sort())
    expect(t.calls.filter((c) => c === 'ZGODA')).toHaveLength(1)
    expect(t.calls.filter((c) => c.startsWith('q.allow'))).toEqual([expect.stringMatching(/^q\.allow 6 Czyszczenie: .*Pliki tymczasowe/)])
    expect(steps).toEqual([...own.map(() => 'przeniesienie'), 'pozwolenie 6'])

    const refused = setup({ disks, ...theirs, consent: () => no('zgoda', 'Nie.') })
    const left = await refused.go(...own)
    expect(refused.calls.filter((c) => c === 'ZGODA')).toHaveLength(1)
    expect(left.flatMap((d) => d.refused)).toHaveLength(6)
    expect(left.flatMap((d) => d.refused).every((r) => r.code === 'zgoda' && r.error!.includes('zgody Windowsa nie było'))).toBe(true)
    expect(left.find((d) => d.id === 'temp')).toMatchObject({ moved: { files: 1 } })
  })

  it('does not ask about the files of a program that was opened meanwhile, nor after „Przerwij”', async () => {
    let apps: RunningApp[] = []
    const theirs = { put: (_: string, allowed: boolean) => (allowed ? undefined : { code: 'uprawnienia', error: 'Przeniesienie wymaga zgody Windowsa.' }) }
    const t = setup({ ...theirs, apps: () => apps, onPut: (n) => void (n === 1 && (apps = [app()])) })
    expect(await t.go('chrome-cache')).toMatchObject([{ moved: { files: 0 }, refused: [{ error: 'Pominięte, bo otwarty jest program: Chrome.' }] }])
    expect(t.calls).not.toContain('ZGODA')
    const stopped = setup({ ...theirs, onPut: (n, stop) => void (n === 1 && stop()) })
    expect(await stopped.go('chrome-cache')).toMatchObject([{ moved: { files: 0 }, refused: [{ error: 'Przerwano, zanim przyszła na to kolej.' }] }])
    expect(stopped.calls).not.toContain('ZGODA')
  })

  it('says to whoever closes the program what Windows is at', async () => {
    let said = ''
    const t = setup({ consent: () => ((said = t.clean.busy()!.loss), ok()) })
    await t.go('windows-old', 'recycle-bin')
    expect(said).toContain('Windows sprząta do końca sam')
    expect(said).not.toContain('na swoim miejscu')
  })
})

describe('a part without an answer', () => {
  const temp = (n: number): Disk[] => [{ letter: 'C', tree: local({ Temp: Object.fromEntries(Array.from({ length: n }, (_, i) => [`stary-${i}.tmp`, file(1)])) }) }]
  const second = (after: number) => (cmd: string, call: number) => (cmd === 'q.put' && call === 2 ? after : undefined)
  const unknown = (d: CleanDone) => d.refused.filter((r) => r.code === 'nie-wiadomo').map((r) => r.path.split('\\').at(-1))
  afterEach(() => void vi.useRealTimers())
  /** What waits for two minutes, without waiting for them. */
  const late = async <T>(work: Promise<T>): Promise<T> => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    vi.useRealTimers()
    return work
  }

  it('the number is that of the quarantine, and „Cofnij” brings all of it back', async () => {
    const t = setup({ disks: temp(300), dies: second(23) })
    const [done] = await t.go('temp')
    expect(t.lying).toHaveLength(63)
    expect(done).toMatchObject({ moved: { files: 63, bytes: 63 * MB }, skipped: null })
    expect(done!.ids).toEqual(t.lying.map((q) => q.id))
    expect(done!.refused).toHaveLength(237)
    expect(done!.refused.every((r) => !r.id && r.code === 'blad' && r.error === 'Usługa pomocnika przerwała połączenie.')).toBe(true)
    const sent = t.puts.flat().map((i) => i.path)
    expect(new Set(sent).size).toBe(sent.length)
    expect(await t.bin.restore(done!.ids)).toMatchObject({ ok: true })
    expect(t.lying).toEqual([])
  })

  it('the next categories go on, each with its own numbers', async () => {
    const t = setup({ dies: (cmd, call) => (cmd === 'q.put' && call === 1 ? 1 : undefined) })
    expect(await t.go('temp', 'chrome-cache')).toMatchObject([{ moved: { files: 1 }, ids: ['q1'], refused: [{ code: 'blad' }] }, { moved: { files: 1, bytes: 7 * MB }, ids: ['q2'], refused: [] }])
  })

  it('after the consent of Windows as well', async () => {
    const t = setup({ disks: temp(5), put: (_, allowed) => (allowed ? undefined : { code: 'uprawnienia', error: 'Wymaga zgody.' }), dies: (cmd, call) => (cmd === 'q.put' && call === 3 ? 2 : undefined) })
    const [done] = await t.go('temp')
    expect(done).toMatchObject({ moved: { files: 2 } })
    expect(done!.ids).toEqual(t.lying.map((q) => q.id))
    expect(done!.refused.map((r) => r.code)).toEqual(['blad', 'blad', 'blad'])
  })

  it('without a list: neither moved nor left behind', async () => {
    let dark = false
    const t = setup({ disks: temp(50), unread: () => dark, dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? ((dark = true), 3) : undefined) })
    const ready = await t.measure('temp')
    const r = await late(t.clean.run(t.seenOf(ready), false))
    expect(r.ok && r.value[0]).toMatchObject({ moved: { files: 40 }, skipped: null })
    expect(r.ok && unknown(r.value[0]!)).toHaveLength(10)
    expect(r.ok && r.value[0]!.refused).toHaveLength(10)
    expect(r.ok && r.value[0]!.ids).toHaveLength(40)
  })

  it('„Usuń trwale” takes only what the service itself said it had moved', async () => {
    const t = setup({ disks: temp(50), dies: second(3) })
    const [done] = await t.forGood('temp')
    expect(t.calls.filter((c) => c.startsWith('q.ticket'))).toEqual(['q.ticket 40'])
    expect(done).toMatchObject({ removed: { files: 40, bytes: 40 * MB, places: 40 }, moved: { files: 0, bytes: 0 } })
    expect(done!.ids).toEqual(t.lying.map((q) => q.id))
    expect(done!.ids).toHaveLength(3)
    expect(done!.refused.map((r) => r.code).sort()).toEqual([...Array.from({ length: 7 }, () => 'blad'), 'zostalo', 'zostalo', 'zostalo'])
  })

  it('all the categories together wait two minutes, and not each of them', async () => {
    let gone = false
    const t = setup({ dies: () => (gone ? 0 : undefined), unread: () => gone })
    const ready = await t.measure('temp', 'chrome-cache', 'edge-cache')
    expect(ready.every((r) => !r.skipped)).toBe(true)
    gone = true
    vi.useFakeTimers()
    const since = Date.now()
    const work = t.clean.run(t.seenOf(ready), false).then((r) => ({ r, took: Date.now() - since }))
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    vi.useRealTimers()
    const { r, took } = await work
    expect(took).toBeGreaterThanOrEqual(119_000)
    expect(took).toBeLessThanOrEqual(125_000)
    // Nothing of a category that was never sent could have moved.
    expect(t.puts).toHaveLength(1)
    expect(r.ok && r.value.map((d) => [unknown(d).length, d.skipped])).toEqual([[2, null], [0, 'Pomocnik nie odpowiada. Spróbuj ponownie za chwilę.'], [0, 'Pomocnik nie odpowiada. Spróbuj ponownie za chwilę.']])
  })

  describe('with a database in it', () => {
    const first = (after: number) => (cmd: string, call: number) => (cmd === 'q.put' && call === 1 ? after : undefined)
    it('the part that had gone comes back to the one that had not', async () => {
      const t = setup({ disks: fox, dies: first(1) })
      const [done] = await t.go('firefox-cookies')
      expect(t.lying).toEqual([])
      expect(done).toMatchObject({ moved: { files: 0 }, ids: [] })
      expect(done!.refused.map((r) => r.code)).toEqual(['zestaw', 'blad', 'blad'])
    })
    it('and when nobody knows whether it has come back, it is said so', async () => {
      let dark = false
      const t = setup({ disks: fox, unread: () => dark, dies: (cmd) => (cmd === 'q.put' ? 1 : ((dark = true), 1)) })
      const ready = await t.measure('firefox-cookies')
      const r = await late(t.clean.run(t.seenOf(ready), false))
      expect(r.ok && r.value[0]).toMatchObject({ moved: { files: 0 }, ids: [], refused: [{ code: 'nie-wiadomo', error: expect.stringContaining('Nie wiadomo, czy ta rzecz wróciła') }, { code: 'blad' }, { code: 'blad' }] })
    })
    it('when nobody knows where one part is, the others are not carried back on a guess', async () => {
      // Two parts of messages: the database goes with the first one, the rest of it with the one without an answer.
      const many = Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`a${i}`, file(1)]))
      let dark = false
      const t = setup({ disks: [{ letter: 'C', tree: local({ Temp: { ...many, 'b.db': file(1), 'b.db-wal': file(1) } }) }], unread: () => dark, dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? ((dark = true), 1) : undefined) })
      const ready = await t.measure('temp')
      const r = await late(t.clean.run(t.seenOf(ready), false))
      const done = r.ok ? r.value[0]! : null
      expect(t.puts.map((p) => p.length)).toEqual([40, 1])
      const [lost] = unknown(done!)
      const mate = lost === 'b.db' ? 'b.db-wal' : 'b.db'
      expect(done!.refused.find((x) => x.path.endsWith(`\\${mate}`))).toMatchObject({ id: expect.any(String), error: `Leży w kwarantannie, ale nie wiadomo, gdzie jest plik „${lost}” z tej samej bazy danych. Sprawdź to na ekranie „Kwarantanna”, zanim otworzysz program.` })
      expect(t.calls.filter((c) => c.startsWith('q.restore'))).toEqual([])
      expect(done).toMatchObject({ moved: { files: 39 } })
      expect(done!.ids).toHaveLength(40)
    })
    it('is not split by „Usuń trwale” either: what only the list knows of keeps the rest with it', async () => {
      const t = setup({ disks: fox, dies: first(3) })
      const [done] = await t.forGood('firefox-cookies')
      expect(t.calls.filter((c) => c.startsWith('q.ticket'))).toEqual([])
      expect(t.lying).toHaveLength(3)
      expect(done).toMatchObject({ removed: { files: 0, places: 0 }, moved: { files: 0 } })
      expect(done!.ids).toHaveLength(3)
      const many = Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`a${i}`, file(1)]))
      const half = setup({ disks: [{ letter: 'C', tree: local({ Temp: { ...many, 'b.db': file(1), 'b.db-wal': file(1) } }) }], dies: second(1) })
      const [some] = await half.forGood('temp')
      expect(half.lying.map((q) => q.path.split('\\').at(-1)).sort()).toEqual(['b.db', 'b.db-wal'])
      expect(some).toMatchObject({ removed: { files: 39, places: 39 }, moved: { files: 0 } })
      expect(some!.refused.map((x) => x.error).sort()).toEqual([expect.stringMatching(/^Leży w kwarantannie, bo plik „b\.db(-wal)?” z tej samej bazy danych też w niej został\.$/), expect.stringMatching(/^Pomocnik przerwał pracę/)])
    })
    it('comes back whole after a „Nie”, and waits whole where nobody has said „Nie”', async () => {
      const many = Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`a${i}`, file(1)]))
      const disks: Disk[] = [{ letter: 'C', tree: local({ Temp: { ...many, 'b.db': file(1), 'b.db-wal': file(1) } }) }]
      const lies = (t: ReturnType<typeof setup>): string[] => t.lying.map((q) => q.path.split('\\').at(-1)!).filter((n) => n.startsWith('b')).sort()
      const back = setup({ disks, dies: second(1), consent: () => no('zgoda', 'Nie wyrażono zgody.') })
      const [all] = await back.forGood('temp')
      expect(back.lying).toEqual([])
      expect(all).toMatchObject({ skipped: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.', why: 'zgoda', ids: [], refused: [] })

      const waits = setup({ disks, dies: second(1), consent: () => no('zajete', 'Trwa już inna operacja.') })
      const [some] = await waits.forGood('temp')
      expect(waits.lying).toHaveLength(41)
      // What is offered for a second question is what the first one was about.
      expect(some!.waiting!.map((w) => w.path.split('\\').at(-1)).filter((n) => !n!.startsWith('a'))).toEqual([])
      expect(some!.waiting).toHaveLength(39)
      expect(some!.refused.map((x) => [x.path.split('\\').at(-1), x.code, !!x.id]).sort()).toEqual([['b.db', 'zostalo', true], ['b.db-wal', 'zostalo', true]])

      // One that changed on its way never goes back by itself, so neither does the rest of its database, and it is said.
      const changed = setup({ disks, put: (p) => (p.endsWith('b.db-wal') ? { code: 'zmienione', error: 'Zmieniło się po drodze.' } : undefined), consent: () => no('zgoda', 'Nie wyrażono zgody.') })
      const [rest] = await changed.forGood('temp')
      expect(lies(changed)).toEqual(['b.db', 'b.db-wal'])
      expect(changed.lying).toHaveLength(2)
      expect(rest).toMatchObject({ skipped: expect.stringMatching(/^Nie wyrażono zgody\. Pliki wróciły na swoje miejsce\. W kwarantannie zostało: b\.db(-wal)?, b\.db(-wal)?\.$/), why: 'zgoda' })
      expect(rest!.ids).toHaveLength(2)
    })
  })
})

describe('a database goes with all its files or not at all', () => {
  const ends = (end: string, now: Now) => ({ disk: (path: string) => (path.endsWith(end) ? now : undefined) })

  it('also with a part that was born after the scan', async () => {
    const t = setup({ disks: profile({ 'cookies.sqlite': file(3) }), ...ends('-wal', { bytes: 2 * MB, files: 1 }) })
    expect(await t.measure('firefox-cookies')).toMatchObject([{ files: 2, bytes: 5 * MB, droppedCount: 0 }])
    expect(await t.go('firefox-cookies')).toMatchObject([{ moved: { files: 2, bytes: 5 * MB }, refused: [] }])
    expect(names(t.puts.flat())).toEqual(['cookies.sqlite', 'cookies.sqlite-wal'])
  })

  it('stays when one part could not be measured', async () => {
    const t = setup({ disks: fox, ...ends('-wal', { error: 'Plik jest otwarty.' }) })
    expect(await t.measure('firefox-cookies')).toMatchObject([{ places: 0, droppedCount: 3, dropped: expect.arrayContaining([{ path: `${FOX}\\cookies.sqlite-wal`, why: 'Plik jest otwarty.' }, { path: `${FOX}\\cookies.sqlite`, why: 'Zostaje razem z plikiem „cookies.sqlite-wal”, bo to jedna baza danych.' }]), skipped: 'Nie ma tu już nic do wyczyszczenia.' }])
  })

  it('comes back when the service refuses a part, and says so', async () => {
    const wal = { put: (path: string) => (path.endsWith('-wal') ? { code: 'uzywane', error: 'Otwarty w innym programie.' } : undefined) }
    const t = setup({ disks: fox, ...wal })
    const [done] = await t.go('firefox-cookies')
    expect(done).toMatchObject({ moved: { files: 0, bytes: 0 }, ids: [] })
    expect(done!.refused.map((r) => [r.path.replace(`${FOX}\\`, ''), r.error])).toEqual([
      ['cookies.sqlite', 'Wróciło na swoje miejsce, bo plik „cookies.sqlite-wal” z tej samej bazy danych zostaje.'],
      ['cookies.sqlite-wal', 'Otwarty w innym programie.'],
      ['cookies.sqlite-shm', 'Wróciło na swoje miejsce, bo plik „cookies.sqlite-wal” z tej samej bazy danych zostaje.']
    ])
    expect(t.lying).toEqual([])
    // What cannot come back lies in the quarantine, and the result says where it is.
    const stuck = setup({ disks: fox, ...wal, back: (path) => (path.endsWith('.sqlite') ? { code: 'blad', error: 'Dysk jest pełny.' } : undefined) })
    expect(await stuck.go('firefox-cookies')).toMatchObject([{ ids: [stuck.lying[0]!.id], refused: [{ error: expect.stringContaining('Leży w kwarantannie, choć plik „cookies.sqlite-wal”') }, {}, {}] }])
    expect(stuck.lying).toHaveLength(1)
  })

  it('stays when only a part of it changed lately', async () => {
    const temp: Disk[] = [{ letter: 'C', tree: local({ Temp: { 'dane.db': file(3), 'dane.db-wal': file(1, { mtime: Math.floor(NOW / 1000) }), inny: file(2) } }) }]
    const t = setup({ disks: temp, ...ends('-wal', { newest: NOW - 1000 }) })
    expect(await t.measure('temp')).toMatchObject([{ places: 1, bytes: 2 * MB, droppedCount: 2 }])
    await t.go('temp')
    expect(names(t.puts.flat())).toEqual(['inny'])
  })

  it('stays when the database itself has to: its journal does not go alone', async () => {
    const chrome = `${LOCAL}\\Google\\Chrome\\User Data\\Default\\History`
    const unread = setup({ ...ends('Chrome\\User Data\\Default\\History', { error: 'Odmowa dostępu.' }) })
    expect(await unread.measure('browser-history')).toMatchObject([{ files: 2, droppedCount: 2 }])
    const t = setup({ settings: () => ({ keep: [chrome.toUpperCase()] }) })
    expect(await t.measure('browser-history')).toMatchObject([{ files: 2, droppedCount: 2, dropped: [{ path: chrome, why: 'Oznaczone „nie ruszać”.' }, { path: `${chrome}-journal` }] }])
    await t.go('browser-history')
    expect(t.puts.flat().every((i) => i.path.includes('Edge'))).toBe(true)
  })

  it('is not torn by „Przerwij” either', async () => {
    const many = Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`f${i}`, file(1)]))
    const disks: Disk[] = [{ letter: 'C', tree: local({ Temp: { ...many, 'dane.db': file(1), 'dane.db-wal': file(1) } }) }]
    const t = setup({ disks, onPut: (n, stop) => void (n === 1 && stop()) })
    const [done] = await t.go('temp')
    const files = new Set(t.lying.map((q) => q.path.split('\\').at(-1)!))
    expect(files.has('dane.db')).toBe(files.has('dane.db-wal'))
    expect(done!.moved.files).toBe(files.size)
  })

  it('a consent is not asked for what could not go whole anyway', async () => {
    const t = setup({ disks: fox, put: (path, allowed) => (path.endsWith('-wal') ? { code: 'uzywane', error: 'Otwarty.' } : allowed ? undefined : { code: 'uprawnienia', error: 'Wymaga zgody.' }) })
    expect(await t.go('firefox-cookies')).toMatchObject([{ moved: { files: 0 }, refused: [{ code: 'zestaw', error: 'Zostaje razem z plikiem „cookies.sqlite-wal”, bo to jedna baza danych.' }, { error: 'Otwarty.' }, {}] }])
    expect(t.calls).not.toContain('ZGODA')
  })

  it('never waits in halves for the consent of Windows', async () => {
    const wal = (path: string, allowed: boolean): Partial<PutResult> | undefined => (path.endsWith('-wal') ? { code: 'uzywane', error: 'Otwarty.' } : path.includes('MEMORY') && !allowed ? { code: 'uprawnienia', error: 'Wymaga zgody.' } : undefined)
    const disks: Disk[] = [{ letter: 'C', tree: { ...fox[0]!.tree, Windows: { 'MEMORY.DMP': file(4) } } }]
    let lying: string[] = ['?']
    const t = setup({ disks, put: wal, consent: () => ((lying = t.lying.map((q) => q.path)), ok()) })
    await t.go('firefox-cookies', 'memory-dumps')
    expect(lying).toEqual([])
    expect(t.lying.map((q) => q.path)).toEqual(['C:\\Windows\\MEMORY.DMP'])
  })

  it('goes on when a part of it is gone since the question', async () => {
    const t = setup({ disks: fox, put: (path) => (path.endsWith('-wal') ? { code: 'brak', error: 'Nie ma takiego pliku.' } : undefined) })
    expect(await t.go('firefox-cookies')).toMatchObject([{ moved: { files: 2 }, refused: [{ code: 'brak' }] }])
    expect(t.calls.some((c) => c.startsWith('q.restore'))).toBe(false)
  })

  it('that comes back under another name says so', async () => {
    const t = setup({ disks: fox, put: (path) => (path.endsWith('-wal') ? { code: 'uzywane', error: 'Otwarty.' } : undefined), back: (path) => (path.endsWith('.sqlite') ? { path: `${FOX}\\cookies (przywrócone).sqlite` } : undefined) })
    expect(await t.go('firefox-cookies')).toMatchObject([{ refused: [{ error: expect.stringContaining('Wróciło jako „cookies (przywrócone).sqlite”') }, {}, {}] }])
  })

  it('takes with one ticked file the rest of its database, and says which goes with which', async () => {
    const downloads = `${HOME}\\Downloads`
    const disks: Disk[] = [{ letter: 'C', tree: local({}, { Downloads: { 'dane.db': file(50), 'dane.db-wal': file(1), 'film.mkv': file(9) } }) }]
    const t = setup({ disks })
    const r = await t.clean.measure([{ id: 'downloads', only: [`${downloads}\\dane.db-wal`] }], 0)
    const items = r.ok ? r.value[0]!.items : []
    expect(items.map((i) => [i.path.replace(`${downloads}\\`, ''), i.along]).sort()).toEqual([['dane.db', 'dane.db-wal'], ['dane.db-wal', undefined]])
  })

  it('a ticked file that is a folder now is named among what stays, and takes nothing with it', async () => {
    const downloads = `${HOME}\\Downloads`
    const disks: Disk[] = [{ letter: 'C', tree: local({}, { Downloads: { 'dane.db': file(50), 'dane.db-wal': file(1) } }) }]
    const t = setup({ disks, disk: (path) => (path.endsWith('.db') ? { dir: true } : undefined) })
    expect(await t.clean.measure([{ id: 'downloads', only: [`${downloads}\\dane.db`] }], 0)).toMatchObject({ value: [{ places: 0, droppedCount: 1, dropped: [{ path: `${downloads}\\dane.db`, why: 'Teraz jest tu folder, a skan widział plik.' }] }] })
  })

  it('is not asked for under a name longer than Windows allows', async () => {
    const long = `${'x'.repeat(251)}.db`
    const seen: string[] = []
    const t = setup({ old: true, disks: [{ letter: 'C', tree: local({ Temp: { [long]: file(1) } }) }], disk: (path) => void seen.push(path.split('\\').at(-1)!) })
    expect(await t.measure('temp')).toMatchObject([{ places: 1 }])
    expect(seen.every((n) => n.length <= 255)).toBe(true)
  })

  it('a folder is no part of one, and beside a file of Windows itself nothing is looked for', async () => {
    const disks: Disk[] = [{ letter: 'C', tree: { ...local({ Temp: { baza: { x: file(1) }, 'baza-wal': file(1) } }), Windows: { 'MEMORY.DMP': file(4) } } }]
    const seen: string[] = []
    const t = setup({ disks, disk: (path) => (seen.push(path), path.endsWith('\\baza') ? { dir: true } : undefined) })
    expect(await t.measure('temp', 'memory-dumps')).toMatchObject([{ places: 2, droppedCount: 0 }, { places: 1, droppedCount: 0 }])
    expect(seen.filter((p) => p.includes('MEMORY'))).toEqual(['C:\\Windows\\MEMORY.DMP'])
  })
})

describe('a database that Windows was not allowed to remove', () => {
  const db = { 'b.db': file(1), 'b.db-wal': file(1), c: file(1) }
  const many = Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`a${i}`, file(1)]))
  const refused = (temp: TestDir, o: Options = {}) => setup({ consent: () => no('zgoda', 'Nie wyrażono zgody.'), disks: [{ letter: 'C', tree: local({ Temp: temp }) }], ...o })
  const left = (t: ReturnType<typeof setup>): string[] => t.lying.map((q) => nameIn(q.path))
  const nameIn = (path: string): string => path.split('\\').at(-1)!
  const why = (d: CleanDone) => d.refused.map((r) => [nameIn(r.path), r.id, r.error])
  const ALONE = 'Leży w kwarantannie, choć plik „b.db” z tej samej bazy danych jest na swoim miejscu. Przywróć go stamtąd, zanim otworzysz program.'

  it.each(['blad', 'uprawnienia'] as const)('when a part of it does not go back, says which one and what to do (%s)', async (code) => {
    const t = refused(db, { back: (p) => (p.endsWith('-wal') ? { code, error: 'Nie da się tam pisać.' } : undefined) })
    const [d] = await t.forGood('temp')
    expect(left(t)).toEqual(['b.db-wal'])
    expect(why(d!)).toEqual([['b.db-wal', t.lying[0]!.id, ALONE]])
    expect(d).toMatchObject({ why: 'zgoda', ids: [t.lying[0]!.id], skipped: expect.stringMatching(/W kwarantannie zostało: b\.db-wal\.$/) as string })
  })
  it('when the service ends in the middle of the return, the rest of it is tried once more', async () => {
    const t = refused(db, { dies: (cmd, call) => (cmd === 'q.restore' && call === 1 ? 1 : undefined) })
    const [d] = await t.forGood('temp')
    expect(left(t)).toEqual(['c'])
    expect(d!.ids).toEqual(t.lying.map((q) => q.id))
    expect(why(d!)).toEqual([['c', t.lying[0]!.id, 'Usługa pomocnika przerwała połączenie.']])
  })
  it('„Przerwij” on the way back does not cut it in two', async () => {
    let stop = (): void => undefined
    const t = refused({ ...many, ...db }, { back: () => (stop(), undefined) })
    stop = () => void t.bin.stop()
    const [d] = await t.forGood('temp')
    expect(left(t)).toEqual(['c'])
    expect(why(d!)).toEqual([['c', t.lying[0]!.id, 'Przerwano, zanim przyszła na to kolej.']])
  })
  it('of a part that nobody knows of it does not say that it is at its place', async () => {
    const t = refused(db, { back: (p) => (p.endsWith('b.db') ? { code: 'nie-wiadomo', error: 'Nie wiadomo, gdzie jest ta rzecz.' } : p.endsWith('-wal') ? { code: 'blad', error: 'Nie da się tam pisać.' } : undefined) })
    const [d] = await t.forGood('temp')
    expect(why(d!).find(([name]) => name === 'b.db-wal')![2]).toBe('Leży w kwarantannie, ale nie wiadomo, gdzie jest plik „b.db” z tej samej bazy danych. Sprawdź to na ekranie „Kwarantanna”, zanim otworzysz program.')
  })
  it('does not send the rest after a part that had to come back under another name', async () => {
    let asked = 0
    const t = refused(db, { back: (p) => (p.endsWith('-wal') ? (asked++, { code: 'blad', error: 'Nie da się tam pisać.' }) : p.endsWith('b.db') ? { path: p.replace('b.db', 'b (przywrócone).db') } : undefined) })
    const [d] = await t.forGood('temp')
    expect(left(t)).toEqual(['b.db-wal'])
    expect(why(d!)).toEqual([['b.db-wal', t.lying[0]!.id, 'Leży w kwarantannie. Plik „b.db” z tej samej bazy danych wrócił jako „b (przywrócone).db”, bo jego nazwę zajął w tym czasie nowy plik. Nie przywracaj tej części obok niego.']])
    expect(asked).toBe(1)
  })
  it('after a part was removed, names all that is left or nothing', async () => {
    const t: ReturnType<typeof setup> = setup({ consent: () => (t.purged(t.lying.slice(0, 1)), no('blad', 'Program rs-admin zakończył się kodem 1.')), disks: [{ letter: 'C', tree: local({ Temp: { ...many, 'z.1': file(1), 'z.2': file(1), 'z.3': file(1) } }) }], dies: (cmd, call) => (cmd === 'q.put' && call === 2 ? 1 : undefined) })
    const [d] = await t.forGood('temp')
    expect(d).toMatchObject({ unsure: true, ids: t.lying.map((q) => q.id) })
    expect(d!.skipped).toContain(`W kwarantannie zostało: ${left(t).slice(0, 3).join(', ')} i ${t.lying.length - 3} więcej.`)
    expect(d!.refused.filter((r) => r.id)).toHaveLength(t.lying.length)
  })
})

describe('the tools of Windows', () => {
  it('empties only the bin of this account, and only when nothing was thrown away after the scan', async () => {
    const t = setup()
    expect(await t.row('recycle-bin')).toMatchObject({ bytes: 10 * MB, files: 2, places: 2, why: null })
    expect(await t.go('recycle-bin')).toMatchObject([{ id: 'recycle-bin', skipped: null, freed: 9 * MB }])
    const bins = `"bins":[{"letter":"C","seenAt":${NOW - 60_000}}]`
    expect(t.calls).toEqual([`bin.check {${bins}}`, `clean.ticket {"what":"recycle-bin",${bins}}`, 'ZGODA', 'clean.result {"ticketId":"t"}'])
    // A scan from before says so in its rows; without the consent, or with a part left, nobody claims it.
    expect(t.removed).toEqual([`C:\\$Recycle.Bin\\${SID}`])
    const kept = setup({ consent: () => no('zgoda', 'Nie.') })
    // The person's own answer is no failure, and the window has to tell the two apart.
    expect(await kept.go('recycle-bin')).toMatchObject([{ skipped: 'Nie.', why: 'zgoda' }])
    expect(kept.removed).toEqual([])
    const broken = await setup({ consent: () => no('blad', 'Windows nie dokończył sprzątania.') }).go('recycle-bin')
    expect(broken).toMatchObject([{ skipped: 'Windows nie dokończył sprzątania.' }])
    expect(broken[0]!.why).toBeUndefined()
    const newer = setup({ bin: no('odmowa', 'Od skanu do Kosza trafiły nowe rzeczy.') })
    expect(await newer.measure('recycle-bin')).toMatchObject([{ skipped: 'Od skanu do Kosza trafiły nowe rzeczy.' }])
    // Thousands of things on an old disk take their time.
    expect(await setup({ binMs: 90_000 }).measure('recycle-bin')).toMatchObject([{ skipped: null, places: 2 }])
  })

  it('code and the cloud in the bin go with the rest, and the question says how many there are', async () => {
    const t = setup({ disks: [{ letter: 'C', tree: { '$Recycle.Bin': { [SID]: { $R1: { '.git': { HEAD: file(1) } }, $R2: { a: file(1, { flags: F.CLOUD }) }, $R3: file(1) } } } }] })
    expect(await t.row('recycle-bin')).toMatchObject({ bytes: 3 * MB, special: 2, leftCount: 0 })
    expect(await t.measure('recycle-bin')).toMatchObject([{ bytes: 3 * MB, places: 3, special: 2, skipped: null }])
  })

  it('hands over the previous Windows of the disk that was shown, with the time of its scan', async () => {
    const disks: Disk[] = [{ letter: 'C', tree: { 'Windows.old': { Windows: { x: file(20) } } } }, { letter: 'D', tree: { 'Windows.old': { x: file(500) } } }]
    const t = setup({ disks })
    expect(await t.row('windows-old')).toMatchObject({ bytes: 20 * MB, disks: ['C:'], partial: null })
    expect(await t.go('windows-old')).toMatchObject([{ skipped: null, freed: 9 * MB }])
    expect(t.removed).toEqual(['C:\\Windows.old'])
    expect(t.calls[0]).toBe(`clean.ticket {"what":"windows-old","waitSeconds":1800,"letter":"C","seenAt":${NOW - 60_000}}`)
    expect(await setup({ disks: [disks[1]!], volumes: [{ letter: 'C' }, { letter: 'D' }] }).measure('windows-old')).toMatchObject([{ bytes: 0, skipped: expect.stringContaining('nic tu nie było') }])
  })

  it('does not hand it over while something in it has to stay', async () => {
    const t = setup({ disks: [{ letter: 'C', tree: { 'Windows.old': { Users: { repo: { '.git': { HEAD: file(1) } } } } } }] })
    expect(await t.measure('windows-old')).toMatchObject([{ bytes: 0, skipped: 'Pominięte, bo jest tam folder z kodem: C:\\Windows.old' }])
    expect(await t.clean.run([{ id: 'windows-old', files: 0, bytes: 0 }], false)).toMatchObject({ ok: false, code: 'zmienione' })
    expect(t.calls).toEqual([])
  })

  it('removes nothing for good while the list „nie ruszać” may lack an entry, also when that came out after the question', async () => {
    const disks: Disk[] = [{ letter: 'C', tree: { ...usual.tree, 'Windows.old': { Windows: { x: file(20) } } } }]
    const words = { damaged: /lista „nie ruszać” może być niepełna/, unreadable: /Nie udało się odczytać listy „nie ruszać”/ }
    for (const problem of ['damaged', 'unreadable'] as const) {
      let now: { keep: string[]; problem?: typeof problem } = { keep: [], problem }
      const t = setup({ disks, settings: () => now })
      const bad = { skipped: expect.stringMatching(words[problem]) }
      expect(await t.measure('windows-old', 'recycle-bin', 'component-store')).toMatchObject([bad, bad, { skipped: null }])
      now = { keep: [] }
      const seen = t.seenOf(await t.measure('windows-old', 'recycle-bin'))
      now = { keep: [], problem }
      expect(await t.clean.run(seen, false)).toMatchObject({ ok: true, value: [bad, bad] })
      expect(t.calls.filter((c) => c.startsWith('clean.ticket') || c === 'ZGODA')).toEqual([])
    }
  })

  it('keeps the result, also of what went before, when the scans cannot be told', async () => {
    const t = setup({ disks: [{ letter: 'C', tree: { ...usual.tree, 'Windows.old': { Windows: { x: file(20) } } } }], removedFails: true })
    expect(await t.go('temp', 'windows-old')).toMatchObject([{ id: 'temp', ids: [expect.any(String), expect.any(String)] }, { id: 'windows-old', skipped: null, freed: 9 * MB }])
  })

  it('gives the store of components to Windows, last, after its consent', async () => {
    const t = setup()
    expect(await t.go('component-store', 'temp')).toMatchObject([{ id: 'temp' }, { id: 'component-store', freed: 9 * MB, skipped: null }])
    expect(t.calls.slice(-3)).toEqual(['clean.ticket {"what":"component-cleanup","waitSeconds":1800}', 'ZGODA', 'clean.result {"ticketId":"t"}'])
    expect(await setup({ freed: no('blad', 'Usługa nie działa.') }).go('component-store')).toMatchObject([{ freed: null, skipped: null }])
  })

  it('reads the free space also after a failure, but not after a refused consent, and work that goes on is no failure', async () => {
    const failed = setup({ consent: () => no('blad', 'Windows nie usunął wszystkiego.') })
    expect(await failed.go('component-store')).toMatchObject([{ freed: 9 * MB, going: null, skipped: 'Windows nie usunął wszystkiego.' }])
    expect(failed.calls.at(-1)).toBe('clean.result {"ticketId":"t"}')
    const refused = setup({ consent: () => no('zgoda', 'Okno zgody zostało odrzucone.') })
    expect(await refused.go('component-store')).toMatchObject([{ freed: null, skipped: 'Okno zgody zostało odrzucone.' }])
    expect(refused.calls.at(-1)).toBe('ZGODA')
    const going = setup({ consent: () => no('trwa', 'Windows nadal sprząta w tle.'), freed: ok() })
    expect(await going.go('component-store')).toMatchObject([{ freed: null, skipped: null, going: 'Windows nadal sprząta w tle.' }])
  })
})

describe('„Małe pliki”', () => {
  it('points to a category only on a disk the cleaning counts, also from an older scan of it', async () => {
    const many = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [`f${i}`, { alloc: 4096, mtime: OLD }]))
    const disks: Disk[] = [{ letter: 'C', tree: local({ Temp: { paczka: many } }) }, { letter: 'C', tree: local({}), at: NOW - 1000 }]
    const first = '11111110-2222-3333-4444-555555555555'
    const crowds = (volumes?: Options['volumes']) => setup({ disks, volumes }).clean.crowds(first)
    expect(await crowds([{ letter: 'C' }])).toMatchObject([{ category: 'temp' }])
    for (const volumes of [[{ letter: 'C', fs: 'exFAT' }], [{ letter: 'C', kind: 'network' }], [{ letter: 'C', serial: 'inny' }], [], null]) expect(await crowds(volumes), JSON.stringify(volumes)).toEqual([])
  })
})

describe('closing a program', () => {
  const chrome = { pid: 100, born: '1', name: 'chrome' }
  it('says that it is closed, that it is not, or that nobody knows', async () => {
    let apps: RunningApp[] | null = [app()]
    const t = setup({ apps: () => apps })
    expect(await t.clean.close(chrome, false)).toEqual({ ok: true, value: 'otwarty' })
    expect(t.calls).toContain('app.close {"pid":100,"born":"1"}')
    // The number went to another program in the meantime: it is not the one that was asked.
    apps = [app({ born: '2' })]
    expect(await t.clean.close(chrome, true)).toEqual({ ok: true, value: 'zamknięty' })
    expect(t.calls.at(-1)).toBe('app.kill {"pid":100,"born":"1"}')
    apps = null
    expect(await t.clean.close(chrome, false)).toEqual({ ok: true, value: 'nie wiadomo' })
    expect(await t.clean.close({ ...chrome, name: 'winword' }, true)).toMatchObject({ ok: false, code: 'argument' })
  })
})

describe('„Usuń trwale” instead of the quarantine', () => {
  it('asks Windows once for all the categories, and nothing is left lying', async () => {
    const t = setup()
    const done = await t.forGood('temp', 'chrome-cache')
    expect(done).toMatchObject([
      { id: 'temp', removed: { files: 2, bytes: 5 * MB }, moved: { files: 0, bytes: 0 }, ids: [], skipped: null },
      { id: 'chrome-cache', removed: { bytes: 7 * MB }, moved: { files: 0, bytes: 0 }, ids: [], skipped: null }
    ])
    expect(t.calls.filter((c) => c === 'ZGODA')).toHaveLength(1)
    expect(t.lying).toEqual([])
  })

  it('without the consent everything is back at its place, and each category says so', async () => {
    const t = setup({ consent: () => no('zgoda', 'Nie wyrażono zgody.') })
    const done = await t.forGood('temp', 'chrome-cache')
    for (const d of done) expect(d).toMatchObject({ removed: { files: 0, bytes: 0 }, moved: { files: 0, bytes: 0 }, ids: [], skipped: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.', why: 'zgoda' })
    expect(t.calls.filter((c) => c === 'ZGODA')).toHaveLength(1)
    expect(t.lying).toEqual([])
  })

  it('when the removal could not begin, nothing goes back: each category says what waits in the quarantine', async () => {
    const t = setup({ consent: () => no('zajete', 'Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę.') })
    const done = await t.forGood('temp', 'chrome-cache')
    expect(done).toMatchObject([
      { removed: { files: 0 }, moved: { files: 2, bytes: 5 * MB }, waiting: [{ id: 'q1' }, { id: 'q2' }], skipped: 'Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę. Pliki leżą teraz w kwarantannie.' },
      { removed: { files: 0 }, moved: { bytes: 7 * MB } }
    ])
    expect(done.flatMap((d) => d.ids)).toEqual(t.lying.map((q) => q.id))
    expect(t.lying.length).toBeGreaterThan(2)
  })

  it('a removal that broke off half-way is not told as one that did nothing', async () => {
    const t: ReturnType<typeof setup> = setup({ consent: () => (t.purged(t.lying.slice(0, 1)), no('blad', 'Program pomocniczy przestał działać.')) })
    const done = await t.forGood('temp', 'chrome-cache')
    for (const d of done) expect(d).toMatchObject({ unsure: true, removed: { files: 0 }, moved: { files: 0 }, skipped: expect.stringMatching(/^Nie wszystko dało się usunąć\. Usunięto trwale: 1/) })
    for (const d of done) expect(d.why).toBeUndefined()
    // After „Nie” everybody knows: nothing is gone.
    const refused = setup({ consent: () => no('zgoda', 'Nie wyrażono zgody.') })
    for (const d of await refused.forGood('temp')) expect(d.unsure).toBeUndefined()
  })

  it('one thing that could not be removed stays in its category with the reason, and takes only its own size away', async () => {
    const t = setup({
      consent: () => no('czesciowo', 'Części rzeczy nie udało się usunąć.'),
      purging: (all) => {
        const [first, ...rest] = all
        for (const q of rest) t.lying.splice(t.lying.indexOf(q), 1)
        return ok({ state: 'koniec', gone: rest.length, files: 0, bytes: 0, left: [{ id: first!.id, path: first!.path, error: 'Plik jest używany.' }] })
      }
    })
    const done = await t.forGood('temp', 'chrome-cache')
    const stayed = t.lying[0]!
    expect(done[0]).toMatchObject({ removed: { files: 1, bytes: 5 * MB - stayed.bytes, places: 1 }, moved: { files: 0, bytes: 0 }, ids: [stayed.id], refused: [{ path: stayed.path, id: stayed.id, error: 'Plik jest używany.' }], skipped: null })
    expect(done[1]).toMatchObject({ removed: { bytes: 7 * MB }, ids: [], refused: [] })
  })

  it('„Przerwij” on the way: nobody is asked and everything goes back', async () => {
    const t = setup({ onPut: (n, stop) => void (n === 1 && stop()) })
    const done = await t.forGood('temp', 'chrome-cache')
    expect(done[0]).toMatchObject({ removed: { files: 0 }, moved: { files: 0 }, ids: [], skipped: 'Przerwano. Nic nie zostało usunięte. Pliki wróciły na swoje miejsce.', why: 'przerwane' })
    expect(done[1]).toMatchObject({ skipped: 'Przerwano, zanim przyszła na to kolej.', why: 'przerwane' })
    expect(t.calls).not.toContain('ZGODA')
    expect(t.lying).toEqual([])
  })

  it('a damaged list „nie ruszać” stops it before anything moves', async () => {
    const t = setup({ settings: () => ({ keep: [], problem: 'damaged' }) })
    const ready = await t.measure('temp')
    // Said before the click, with the way out.
    expect(ready[0]!.noErase).toContain('nie ruszać')
    const no = await t.clean.run(t.seenOf(ready), true)
    expect(no).toEqual({ ok: false, code: 'odmowa', error: ready[0]!.noErase })
    expect(t.puts).toEqual([])
    // What has been counted is not lost with it: the other button still works.
    expect(await t.clean.run(t.seenOf(ready), false)).toMatchObject({ ok: true, value: [{ moved: { files: 2 } }] })
  })

  it('more things than one removal takes: that is said with the measurement, and they can still go to the quarantine', async () => {
    let most = 2
    const t = setup({ noErase: (n) => (n > most ? { ok: false, code: 'odmowa', error: `Najwyżej ${most}, a jest ${n}.` } : null) })
    const ready = await t.measure('temp', 'chrome-cache', 'recycle-bin')
    // Of all the categories together, and what Windows empties itself is not among them.
    const places = ready[0]!.places + ready[1]!.places
    expect(ready.map((r) => r.noErase)).toEqual([`Najwyżej 2, a jest ${places}.`, `Najwyżej 2, a jest ${places}.`, undefined])
    most = places
    expect((await t.measure('temp', 'chrome-cache')).map((r) => r.noErase)).toEqual([undefined, undefined])
  })

  it('what changed on its way is not removed: it alone stays in the quarantine', async () => {
    let first = true
    const t = setup({ put: () => (first ? ((first = false), { code: 'zmienione', error: 'Zmieniło się w ostatniej chwili.' }) : {}) })
    const [done] = await t.forGood('temp')
    expect(done!.removed.files).toBe(1)
    expect(done!.ids).toEqual(['q1'])
    expect(t.lying.map((q) => q.id)).toEqual(['q1'])
  })

  it('a database is not split: when its journal changed on its way, all of it stays in the quarantine', async () => {
    const t = setup({ disks: fox, put: (path) => (path.endsWith('-wal') ? { code: 'zmienione', error: 'Zmieniło się w ostatniej chwili.' } : undefined) })
    const [done] = await t.forGood('firefox-cookies')
    expect(done).toMatchObject({ removed: { files: 0, places: 0 }, moved: { files: 0 } })
    expect(done!.ids).toHaveLength(3)
    expect(done!.refused.map((r) => r.error)).toContain('Leży w kwarantannie, bo plik „cookies.sqlite-wal” z tej samej bazy danych zmienił się po drodze.')
    expect(t.lying).toHaveLength(3)
    expect(t.calls).not.toContain('ZGODA')
  })

  it('what nobody knows the place of after a „Nie” has the code of its own, and only in its category', async () => {
    const t = setup()
    await t.measure('temp', 'chrome-cache')
    const path = t.measures.at(-1)!.paths[0]!
    for (const code of ['zgoda', 'przerwane']) {
      const u = setup({ erases: { ok: false, code, error: 'Nic nie zostało usunięte.', nowhere: [path] } })
      const done = await u.forGood('temp', 'chrome-cache')
      expect(done.flatMap((d) => d.refused.map((r) => [r.path, r.id, r.code])), code).toEqual([[path, undefined, 'nie-wiadomo']])
      for (const d of done) expect(d, code).toMatchObject({ why: code, ids: [] })
    }
  })
  it('a refusal says „wróciły” only where something did come back', async () => {
    const both: Disk[] = [{ letter: 'C', tree: { Users: { Test: { AppData: { Roaming: { Mozilla: { Firefox: { Profiles: { 'a.default': { 'cookies.sqlite': file(3), 'cookies.sqlite-wal': file(1) } } } } }, Local: { Temp: { a: file(3) } } } } } } }]
    const t = setup({ disks: both, consent: () => no('zgoda', 'Nie wyrażono zgody.'), put: (path) => (path.endsWith('-wal') ? { code: 'zmienione', error: 'Zmieniło się w ostatniej chwili.' } : undefined) })
    const done = await t.forGood('temp', 'firefox-cookies')
    expect(done.map((d) => [d.id, d.skipped, d.ids.length])).toEqual([['temp', 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.', 0], ['firefox-cookies', null, 2]])
  })

  it('no other operation comes in between two categories', async () => {
    const others: unknown[] = []
    let t: ReturnType<typeof setup>
    t = setup({ apps: () => (t?.lying.length && void t.bin.restore(['q1']).then((r) => others.push(r)), []) })
    const done = await t.forGood('temp', 'chrome-cache')
    expect(others.length).toBeGreaterThan(0)
    for (const r of others) expect(r).toMatchObject({ ok: false, code: 'zajete' })
    expect(done.every((d) => d.removed.files > 0 && !d.skipped)).toBe(true)
    expect(t.lying).toEqual([])
  })

  it('while the quarantine is at something else nothing moves', async () => {
    const t = setup()
    const ready = await t.measure('temp')
    let end = (): void => undefined
    const other = t.bin.together<null>(() => new Promise((r) => (end = () => r({ ok: true, value: null }))))
    expect(await t.clean.run(t.seenOf(ready), false)).toMatchObject({ ok: false, code: 'zajete' })
    end()
    await other
    expect(t.puts).toEqual([])
  })

  it('the question knows where everything lies', async () => {
    const t = setup()
    const [temp, old, thrown] = await t.measure('temp', 'windows-old', 'recycle-bin')
    expect(temp!.where.reduce((a, w) => a + w.places, 0)).toBe(temp!.places)
    expect(temp!.where.reduce((a, w) => a + w.bytes, 0)).toBe(temp!.bytes)
    expect(temp!.where.every((w) => w.path.startsWith(`${HOME}\\AppData\\Local\\Temp`) || w.path.startsWith('C:\\Windows\\Temp'))).toBe(true)
    if (!old!.skipped) expect(old!.where).toMatchObject([{ path: 'C:\\Windows.old' }])
    expect(thrown!.where).toMatchObject([{ path: `C:\\$Recycle.Bin\\${SID}`, bytes: thrown!.bytes }])
  })

  it('many things in one folder are one line, and a single one is named itself', async () => {
    const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`t${i}.tmp`, file(1)]))
    const t = setup({ disks: [{ letter: 'C', tree: { ...local({ Temp: many }), Windows: { Temp: { 'jeden.log': file(2) } } } }] })
    const [temp] = await t.measure('temp')
    expect(temp!.where).toEqual([
      { path: `${HOME}\\AppData\\Local\\Temp`, places: 300, bytes: 300 * MB },
      { path: 'C:\\Windows\\Temp\\jeden.log', places: 1, bytes: 2 * MB }
    ])
  })
})
