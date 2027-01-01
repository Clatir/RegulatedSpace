/**
 * The quarantine of network disks on a real Windows (docs/kontrakty.md 10): shares of this very machine, so that the server's
 * side can be looked at without the network. The agent works as the account of CI. Windows CI only.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { appendFileSync, closeSync, copyFileSync, cpSync, existsSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { findPath } from '../../src/scan/tree'
import { ScanView } from '../../src/scan/view'
import type { BinApi } from '../../src/shared/bin'
import type { NetListReply, NetPurged, NetWeighed } from '../../src/shared/net'
import type { JournalEntry, PutItem, PutResult, QuarantineItem, RestoreResult } from '../../src/shared/quarantine'
import { formatSize } from '../../src/shared/format'
import { launch } from '../e2e/app'
import { Agent, PLACE, Pipe, PROGRAMS, ROOT, TEST, exe, holdService, makeAccount, prepare, ps, psAs, run, service, sleep, stopService, type Account, type Line, type Ran } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

/** The folder the server shares; what lies in it is looked at from here, without the network. */
const DISK = `${ROOT}\\siec`
const SHARE = '\\\\localhost\\rs-dane'
const FOLDER = '$RegulatedSpace.Quarantine.siec Test'
const HOLD = `${DISK}\\${FOLDER}`
const POINT = `${TEST.data}\\test-point.json`
const ADMIN = `${TEST.programs}\\rs-admin.exe`
const LONG = 5 * 60_000
const ME = (): string => ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')

let owner: Account
let me: string
let pipe: Pipe
let agent: Agent

const say = (text: string): void => {
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`)
}
/** A path Win32 leaves alone: longer than 260 characters, a name that ends with a dot or a space. */
const raw = (path: string): string => `\\\\?\\${path}`

// ------------------------------------------------------------------ the machine

const everyone = `$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value`
const share = (name: string, path: string, right = 'FullAccess'): string => ps(`${everyone}; New-SmbShare -Name ${name} -Path '${path}' -${right} $all | Out-Null`)
const unshare = (name: string): string => ps(`Get-SmbShare ${name} -ErrorAction SilentlyContinue | Remove-SmbShare -Force`)
const connect = (letter: string, address: string, more = ''): string => ps(`net use ${letter}: '${address}' ${more} /persistent:no | Out-Null; if ($LASTEXITCODE) { throw 'net use' }`)
const disconnect = (letter: string): string => ps(`if (Test-Path ${letter}:) { net use ${letter}: /delete /y | Out-Null }; exit 0`)

test.beforeAll(async () => {
  prepare()
  me = ME()
  owner = makeAccount('rs-wlasciciel')
  // His first sign-in makes his folder.
  psAs(owner, `Say 'jestem'`)
  const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  pipe = await holdService(TEST)
  mkdirSync(DISK, { recursive: true })
  for (const n of ['rs-dane', 'rs-drugi', 'rs-system', 'rs-czytanie', 'rs-miejsce']) unshare(n)
  share('rs-dane', DISK)
  connect('N', SHARE)
})

test.afterAll(async () => {
  await agent?.close()
  pipe?.close()
  mkdirSync('wyniki', { recursive: true })
  for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\siec-${test.info().workerIndex}-${f}`)
  for (const l of ['N', 'M', 'P', 'F']) disconnect(l)
  for (const n of ['rs-dane', 'rs-drugi', 'rs-system', 'rs-czytanie', 'rs-miejsce']) unshare(n)
  await stopService(TEST)
  if (service(TEST).exists) run(exe('helper-test', 'rs-setup'), ['remove'])
})

const point = (what: object | null): void => {
  for (const f of [POINT, `${POINT}.here`]) rmSync(f, { force: true })
  if (what) writeFileSync(POINT, JSON.stringify(what))
}
async function fresh(): Promise<void> {
  if (agent && !agent.closed) await agent.close()
  agent = Agent.open('helper-test')
}

test.beforeEach(async () => {
  point(null)
  for (const f of readdirSync(DISK)) rmSync(raw(`${DISK}\\${f}`), { recursive: true, force: true, maxRetries: 5 })
  await fresh()
})

// ------------------------------------------------------------------ the commands

interface Measured {
  path: string
  dir: boolean
  record: number
  seq: number
  bytes: number
  files: number
  stamp?: string
  newest?: number
  code?: string
  error?: string
}
type Page = NetListReply

async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  const r = await agent.ask(cmd, args, LONG)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r
}
const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
const putAs = async (items: Partial<PutItem>[], keep: string[] = []): Promise<PutResult[]> => (await good('net.put', { items, reason: 'Test', keep })).results as PutResult[]
/** As the window sends what it has just measured. */
const wish = ({ path, bytes, files, stamp }: Measured): PutItem => ({ path, record: 0, seq: 0, bytes, files, ...(stamp && { stamp }) })
/** Measured and moved; everything has to succeed. */
async function put(...paths: string[]): Promise<string[]> {
  const items = await measure(...paths)
  expect(items.filter((i) => i.code)).toEqual([])
  const results = await putAs(items.map(wish))
  expect(results.filter((r) => !r.id)).toEqual([])
  return results.map((r) => r.id!)
}
async function page(): Promise<Page> {
  const p = (await good('net.list', { offset: 0 })) as unknown as Page
  expect(p.gapsOf.map((g) => g.text)).toEqual(p.gaps)
  return p
}
const list = async (): Promise<QuarantineItem[]> => (await page()).items
const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('net.restore', { ids })).results as RestoreResult[]
const weigh = async (...ids: string[]): Promise<NetWeighed> => (await good('net.weigh', { ids })) as unknown as NetWeighed

interface Asked {
  ticketId: string
  summary: string
}
async function ticket(w: NetWeighed, count = 1): Promise<Asked> {
  const r = await agent.service('net.ticket', { count, files: w.files, bytes: w.bytes, paths: w.paths, proof: w.proof })
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r as unknown as Asked
}
/** The consent of Windows itself, as the window has it asked for: the account of CI is an administrator, so nobody has to click. */
const consent = (t: Asked): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
/** Weighed, asked about and agreed to. */
async function allowed(...ids: string[]): Promise<string> {
  const t = await ticket(await weigh(...ids), ids.length)
  expect(consent(t)).toBe(0)
  return t.ticketId
}
const purge = (ticketId: string, ...ids: string[]): Promise<Line & NetPurged> => agent.ask('net.purge', { ticketId, ids }, LONG) as Promise<Line & NetPurged>

// ------------------------------------------------------------------ what lies there

const hash = (b: Buffer): string => createHash('sha256').update(b).digest('hex').slice(0, 12)
/** Everything under a folder of this computer, without the quarantine: path → content; `ids` adds the number of the file on the disk. */
function tree(top: string, ids = false): Record<string, string> {
  const all: Record<string, string> = {}
  const walk = (folder: string, shown: string): void => {
    for (const name of readdirSync(raw(folder))) {
      if (!shown && name === FOLDER) continue
      const path = `${folder}\\${name}`
      const s = lstatSync(raw(path), { bigint: true })
      const what = s.isSymbolicLink() ? `→ ${readlinkSync(raw(path))}` : s.isDirectory() ? 'folder' : hash(readFileSync(raw(path)))
      all[`${shown}${name}`] = ids ? `${what} ${s.ino} ${s.isDirectory() ? '' : s.mtimeNs}` : what
      if (s.isDirectory()) walk(path, `${shown}${name}\\`)
    }
  }
  if (existsSync(raw(top))) walk(top, '')
  return all
}
function lay(files: Record<string, string | number>, root = DISK): void {
  for (const [f, what] of Object.entries(files)) {
    const path = `${root}\\${f}`
    mkdirSync(raw(path.slice(0, path.lastIndexOf('\\'))), { recursive: true })
    writeFileSync(raw(path), typeof what === 'number' ? Buffer.alloc(what, f) : what)
  }
}
const held = (id: string): string => `${HOLD}\\${id.slice(5)}`
const FILM = { 'Filmy\\urlop.mkv': 3_000_000, 'Filmy\\napisy\\urlop.txt': 'Dzień dobry', 'Filmy\\napisy\\pusty.txt': '', 'Filmy\\zażółć gęślą.bin': 70_000 }

async function scan(path: string, name: string): Promise<{ view: ScanView; file: string }> {
  const out = `${ROOT}\\${name}.rss`
  const started = await good('walk.start', { path, out, scanId: name })
  await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), LONG)
  await good('walk.write', { scanId: name })
  const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), LONG)
  expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  return { view: new ScanView(name, readFileSync(out)), file: out }
}
const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)

// ------------------------------------------------------------------ S.1

test('sieć: rzecz idzie do kwarantanny na tym samym dysku i wraca, a nic nie jest kopiowane', async () => {
  lay({ ...FILM, 'stary raport.txt': 'Raport', 'zostaje.txt': 'x' })
  utimesSync(`${DISK}\\stary raport.txt`, 1_600_000_000.75, 1_600_000_000.75)
  const before = tree(DISK, true)
  const { view } = await scan('N:\\', 'siec-1')
  const [film, raport] = await measure('N:\\Filmy', 'N:\\stary raport.txt')
  // One counter: the window compares the numbers of the scan with those of the measurement.
  for (const m of [film!, raport!]) expect(view.row(at(view, m.path)), m.path).toMatchObject({ alloc: m.bytes, files: m.files })
  expect(film).toMatchObject({ dir: true, record: 0, seq: 0, files: 4 })
  expect(film!.stamp).toMatch(/^[0-9a-f]{48}$/)
  // As from a scan: without the mark, and the date of a single file instead.
  const node = at(view, 'N:\\stary raport.txt')
  expect(view.s.mtime[node]).toBe(1_600_000_000)
  const results = await putAs([wish(film!), { path: raport!.path, record: 0, seq: 0, bytes: view.row(node).alloc, files: 1, mtime: view.s.mtime[node]! * 1000 }])
  expect(results).toEqual([{ path: 'N:\\Filmy', id: expect.stringMatching(/^siec-[0-9a-f]{32}$/) }, { path: 'N:\\stary raport.txt', id: expect.stringMatching(/^siec-[0-9a-f]{32}$/) }])
  const [a, b] = results.map((r) => r.id!) as [string, string]

  expect(Object.keys(tree(DISK))).toEqual(['zostaje.txt'])
  // The very same files under another name.
  expect(Object.values(tree(`${held(a)}\\item`, true))).toEqual(Object.entries(before).filter(([p]) => p.startsWith('Filmy\\')).map(([, v]) => v))
  expect(`${hash(readFileSync(`${held(b)}\\item`))} ${lstatSync(`${held(b)}\\item`, { bigint: true }).ino} ${lstatSync(`${held(b)}\\item`, { bigint: true }).mtimeNs}`).toBe(before['stary raport.txt'])
  expect(Number(ps(`[int](Get-Item -LiteralPath '${HOLD}' -Force).Attributes`)) & 2, 'folder kwarantanny jest ukryty').toBe(2)
  const meta = JSON.parse(readFileSync(`${held(a)}\\meta.json`, 'utf8')) as Record<string, unknown>
  expect(meta).toMatchObject({ format: 1, owner: me, rel: 'Filmy', share: SHARE, reason: 'Test', files: 4, bytes: film!.bytes, stamp: film!.stamp, dir: true })

  const p = await page()
  expect(p).toMatchObject({ total: 2, gaps: [], version: expect.stringMatching(/^[0-9a-f]+$/) })
  const shown = { reason: 'Test', expired: false, share: SHARE, movedAt: expect.any(Number) }
  expect([...p.items].sort((x, y) => x.path.localeCompare(y.path))).toEqual([
    { ...shown, id: a, path: 'N:\\Filmy', dir: true, bytes: film!.bytes, files: 4 },
    { ...shown, id: b, path: 'N:\\stary raport.txt', dir: false, bytes: raport!.bytes, files: 1 }
  ])
  // The scan and the list say the same number of one thing.
  const { view: after } = await scan('N:\\', 'siec-2')
  for (const i of p.items) expect(after.row(at(after, `N:\\${FOLDER}\\${i.id.slice(5)}\\item`)), i.path).toMatchObject({ alloc: i.bytes, files: i.files })

  expect(await restore(a, b)).toEqual([{ id: a, path: 'N:\\Filmy' }, { id: b, path: 'N:\\stary raport.txt' }])
  expect(tree(DISK, true)).toEqual(before)
  expect(existsSync(HOLD), 'kwarantanna znika z ostatnią rzeczą').toBe(false)
  expect(await page()).toMatchObject({ items: [], total: 0, gaps: [] })
  expect(await restore(a)).toEqual([{ id: a, code: 'brak', error: expect.any(String) }])
})

test('sieć: zajęta nazwa dostaje dopisek, brakujący folder powstaje na nowo', async () => {
  lay({ 'a\\b\\raport.txt': 'pierwszy', 'a\\b\\folder.1\\x': 'x' })
  const [file, folder] = (await put('N:\\a\\b\\raport.txt', 'N:\\a\\b\\folder.1')) as [string, string]
  lay({ 'a\\b\\raport.txt': 'drugi', 'a\\b\\folder.1\\y': 'y' })
  expect(await restore(file, folder)).toEqual([{ id: file, path: 'N:\\a\\b\\raport (przywrócone).txt', renamed: true }, { id: folder, path: 'N:\\a\\b\\folder.1 (przywrócone)', renamed: true }])
  expect(tree(DISK)).toMatchObject({ 'a\\b\\raport.txt': hash(Buffer.from('drugi')), 'a\\b\\raport (przywrócone).txt': hash(Buffer.from('pierwszy')), 'a\\b\\folder.1 (przywrócone)\\x': expect.any(String) })
  const [again] = (await put('N:\\a\\b\\raport.txt')) as [string]
  const [dir] = (await put('N:\\a\\b\\folder.1')) as [string]
  rmSync(`${DISK}\\a`, { recursive: true })
  // The folders made for a thing that did not come after all do not stay.
  const open = openSync(`${held(dir)}\\item\\y`, 'r')
  expect(await restore(dir)).toMatchObject([{ id: dir, code: 'uzywane' }])
  closeSync(open)
  expect(tree(DISK)).toEqual({})
  expect(await restore(again)).toEqual([{ id: again, path: 'N:\\a\\b\\raport.txt' }])
  expect(tree(DISK)).toEqual({ a: 'folder', 'a\\b': 'folder', 'a\\b\\raport.txt': hash(Buffer.from('drugi')) })
})

test('sieć: rzecz wraca tylko tam, dokąd miała wrócić według pytania, i nigdy przez dowiązanie', async () => {
  lay({ 'a\\1.txt': '1', '2.txt': '2', '3.txt': '3' })
  lay({ 'cudze\\ważne.txt': 'nie moje' }, ROOT)
  symlinkSync(`${ROOT}\\cudze`, `${DISK}\\łącze`, 'junction')
  const ids = (await put('N:\\a\\1.txt', 'N:\\2.txt', 'N:\\3.txt')) as [string, string, string]
  const back = async (expect: (string | null)[], ...of: string[]): Promise<RestoreResult[]> => (await good('net.restore', { ids: of, expect })).results as RestoreResult[]
  const rewrite = (id: string, rel: string): void => writeFileSync(`${held(id)}\\meta.json`, readFileSync(`${held(id)}\\meta.json`, 'utf8').replace(/"rel":"[^"]*"/, `"rel":${JSON.stringify(rel).replaceAll('$', '$$$$')}`))
  // Somebody who may write there has changed the place between the question and the answer.
  rewrite(ids[0], 'Autostart\\1.txt')
  const whole = tree(HOLD)
  expect(await back(['N:\\a\\1.txt', null, 'm:\\3.TXT'], ...ids)).toEqual([{ id: ids[0], code: 'zmienione', error: expect.stringContaining('N:\\Autostart\\1.txt') }, { id: ids[1], path: 'N:\\2.txt' }, { id: ids[2], path: 'N:\\3.txt' }])
  expect(tree(`${held(ids[0])}`)).toEqual(Object.fromEntries(Object.entries(whole).flatMap(([p, w]) => (p.startsWith(`${ids[0].slice(5)}\\`) ? [[p.slice(33), w]] : []))))
  for (const bad of [[], [null, null], [5], ['x']]) expect(await agent.ask('net.restore', { ids: [ids[0]], expect: bad })).toMatchObject({ ok: false, code: 'argument' })
  // A place behind a link, out of the share, or none at all.
  const before = tree(DISK)
  for (const rel of ['łącze\\nowy.txt', 'łącze\\głębiej\\nowy.txt', '..\\nowy.txt', 'a\\..\\..\\nowy.txt', 'C:\\nowy.txt', `${FOLDER}\\nowy.txt`]) {
    rewrite(ids[0], rel)
    expect(await restore(ids[0]), rel).toMatchObject([{ id: ids[0], code: 'odmowa' }])
    expect(tree(DISK), rel).toEqual(before)
    expect(tree(`${ROOT}\\cudze`), rel).toEqual({ 'ważne.txt': expect.any(String) })
  }
  rewrite(ids[0], 'a\\1.txt')
  expect(await back(['N:\\a\\1.txt'], ids[0])).toEqual([{ id: ids[0], path: 'N:\\a\\1.txt' }])
})

test('sieć: długie ścieżki, nazwy z kropką i spacją na końcu, tylko do odczytu i dowiązania w środku', async () => {
  const deep = `${'długi folder numer '.repeat(6)}x\\`.repeat(4)
  lay({ [`dziwne\\${deep}plik.txt`]: 'daleko', 'dziwne\\kropka.': 'kropka', 'dziwne\\spacja ': 'spacja', 'dziwne\\zamknięty.txt': 'tylko do odczytu' }, DISK)
  lay({ 'cudze\\ważne.txt': 'nie moje' }, ROOT)
  symlinkSync(`${ROOT}\\cudze`, `${DISK}\\dziwne\\łącze`, 'junction')
  ps(`Set-ItemProperty -LiteralPath '${DISK}\\dziwne\\zamknięty.txt' IsReadOnly $true`)
  const before = tree(DISK, true)
  expect(await measure('N:\\dziwne\\łącze')).toMatchObject([{ code: 'odmowa' }])
  const [dot, space] = (await put('N:\\dziwne\\kropka.', 'N:\\dziwne\\spacja ')) as [string, string]
  expect((await restore(dot, space)).map((r) => r.path)).toEqual(['N:\\dziwne\\kropka.', 'N:\\dziwne\\spacja '])
  const [id] = (await put('N:\\dziwne')) as [string]
  expect(tree(DISK)).toEqual({})
  expect(await restore(id)).toEqual([{ id, path: 'N:\\dziwne' }])
  expect(tree(DISK, true)).toEqual(before)
  // Removed for good it goes whole, and what a link in it leads to stays.
  const [gone] = (await put('N:\\dziwne')) as [string]
  const r = await purge(await allowed(gone), gone)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 4, results: [{ id: gone }] })
  expect(tree(DISK)).toEqual({})
  expect(existsSync(HOLD)).toBe(false)
  expect(readFileSync(`${ROOT}\\cudze\\ważne.txt`, 'utf8')).toBe('nie moje')
})

test('sieć: litera i adres, dwie litery jednego udziału, litera do folderu w udziale', async () => {
  lay({ 'pod\\a.txt': 'a', 'pod\\b.txt': 'b', 'c.txt': 'c' })
  connect('M', SHARE)
  connect('P', `${SHARE}\\pod`)
  const [byAddress, byOther] = (await put(`${SHARE}\\c.txt`, 'M:\\pod\\a.txt')) as [string, string]
  const [below] = (await put('P:\\b.txt')) as [string]
  expect(existsSync(`${DISK}\\pod\\${FOLDER}\\${below.slice(5)}\\item`)).toBe(true)
  const p = await page()
  expect(p.gapsOf).toEqual([])
  // Once each, though the share has two letters.
  expect(p.items.map((i) => i.id).sort()).toEqual([byAddress, byOther, below].sort())
  expect(new Set(p.items.map((i) => i.share))).toEqual(new Set([SHARE, `${SHARE}\\pod`]))
  expect((await restore(byAddress, byOther, below)).map((r) => r.path?.slice(1))).toEqual([':\\c.txt', ':\\pod\\a.txt', ':\\b.txt'])
  expect(Object.keys(tree(DISK)).sort()).toEqual(['c.txt', 'pod', 'pod\\a.txt', 'pod\\b.txt'])
  // What lies on no letter would not be found again.
  share('rs-drugi', DISK)
  const [m] = await measure('\\\\localhost\\rs-drugi\\c.txt')
  expect(m).toMatchObject({ files: 1 })
  expect(await putAs([wish(m!)])).toEqual([{ path: '\\\\localhost\\rs-drugi\\c.txt', code: 'odmowa', error: expect.stringContaining('literą') }])
  for (const l of ['M', 'P']) disconnect(l)
  unshare('rs-drugi')
})

test('sieć: pomiar plików z sieci i z tego komputera w jednym pytaniu, w kolejności pytania', async () => {
  lay({ 'x.bin': 10_000 })
  lay({ 'tutejszy.bin': 5000 }, PLACE)
  const items = await measure('N:\\nie ma', `${PLACE}\\tutejszy.bin`, 'N:\\x.bin', `${PLACE}\\brak.bin`)
  expect(items).toMatchObject([{ path: 'N:\\nie ma', code: 'brak' }, { files: 1, stamp: expect.any(String) }, { files: 1, record: 0, seq: 0 }, { path: `${PLACE}\\brak.bin`, code: 'brak' }])
  expect(items[1]!.record).toBeGreaterThan(0)
  expect(items[2]!.newest).toBeGreaterThan(Date.now() - 60 * 60_000)
  rmSync(`${PLACE}\\tutejszy.bin`)
})

// ------------------------------------------------------------------ what stays

test('sieć: czego nie wolno ruszać, zostaje, a pomiar przed zabraniem odmawia tak samo', async () => {
  lay({ '#recycle\\a': 'a', 'x\\@eaDir\\b': 'b', 'kod\\.git\\HEAD': 'ref', 'kod\\src\\a.ts': 'a', 'w środku\\repo\\.git\\HEAD': 'ref', 'moje\\ważne\\c': 'c', 'Dropbox\\.dropbox.cache\\x': 'x', 'Dropbox\\plik': 'p', 'System Volume Information\\x': 'x', [`x\\${FOLDER}\\0\\item`]: 'x' })
  symlinkSync(`${ROOT}\\cudze`, `${DISK}\\łącze`, 'junction')
  const before = tree(DISK)
  const refused = ['N:\\', 'N:\\#recycle', 'N:\\#recycle\\a', 'N:\\x\\@eaDir\\b', 'N:\\kod', 'N:\\kod\\.git', 'N:\\kod\\src', 'N:\\kod\\src\\a.ts', 'N:\\w środku', 'N:\\łącze', 'N:\\Dropbox\\plik', 'N:\\System Volume Information', 'N:\\x\\..\\kod', 'N:\\x:y', `N:\\x\\${FOLDER}`, `N:\\x\\${FOLDER}\\0\\item`]
  const leaving = (await good('files.measure', { paths: refused, leaving: true })).items as Measured[]
  const puts = await putAs(refused.map((path) => ({ path, record: 0, seq: 0, bytes: 0, files: 0, mtime: 0 })))
  for (const [i, path] of refused.entries()) {
    expect(leaving[i], path).toMatchObject({ path, code: 'odmowa' })
    expect(puts[i], path).toEqual({ path, code: 'odmowa', error: leaving[i]!.error })
  }
  const [mine, inside] = await measure('N:\\moje', 'N:\\moje\\ważne\\c')
  for (const keep of ['N:\\moje\\ważne', `${SHARE}\\moje`]) expect(await putAs([wish(mine!), wish(inside!)], [keep]), keep).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  // „Nie ruszać” may name the same server otherwise, and what keeps a folder may lie higher than the letter begins.
  expect(await putAs([wish(mine!)], [`\\\\${process.env.COMPUTERNAME}\\rs-dane\\moje\\ważne`])).toMatchObject([{ code: 'odmowa', error: expect.stringContaining('nie ruszać') }])
  expect(await putAs([{ ...wish(mine!), files: 0 }], [`\\\\${process.env.COMPUTERNAME}\\rs-inny\\moje`, '\\\\serwer.invalid\\rs-dane\\moje'])).toMatchObject([{ code: 'zmienione' }])
  connect('P', `${SHARE}\\kod\\src`)
  expect((await good('files.measure', { paths: ['P:\\a.ts'], leaving: true })).items).toMatchObject([{ code: 'odmowa', error: leaving[refused.indexOf('N:\\kod\\src\\a.ts')]!.error }])
  disconnect('P')
  expect(tree(DISK)).toEqual(before)
  expect(existsSync(HOLD)).toBe(false)
  // Outside the shares of the tests the test build does nothing at all.
  expect(await putAs([{ path: '\\\\localhost\\C$\\Windows\\win.ini', record: 0, seq: 0, bytes: 1, files: 1, mtime: 0 }])).toMatchObject([{ code: 'odmowa-test' }])
})

test('sieć: udostępniony dysk z Windowsem ma nietykalne te same foldery co dysk tego komputera', async () => {
  share('rs-system', 'C:\\')
  connect('P', '\\\\localhost\\rs-system')
  const places = ['Windows', 'Windows\\System32\\drivers\\etc\\hosts', 'Program Files', 'Program Files\\Common Files', 'ProgramData', 'Users', 'Users\\Public', 'Users\\Default\\NTUSER.DAT', '$Recycle.Bin', 'pagefile.sys', 'System Volume Information']
  const there = (await good('files.measure', { paths: places.map((p) => `P:\\${p}`), leaving: true })).items as Measured[]
  for (const [i, m] of there.entries()) expect(m.code, `${places[i]}: ${JSON.stringify(m)}`).toMatch(/^(odmowa|brak)$/)
  expect(there.filter((m) => m.code === 'brak').length).toBeLessThan(3)
  // The same through a letter that begins in the middle of that disk.
  disconnect('P')
  connect('P', '\\\\localhost\\rs-system\\Windows')
  expect(await measure('P:\\System32\\drivers\\etc\\hosts')).toMatchObject([{ code: 'odmowa' }])
  disconnect('P')
  unshare('rs-system')
})

test('sieć: rzecz inna niż w skanie zostaje na miejscu', async () => {
  lay({ ...FILM, 'plik.txt': 'jeden' })
  const [film, plik] = await measure('N:\\Filmy', 'N:\\plik.txt')
  const time = Math.floor(lstatSync(`${DISK}\\plik.txt`).mtimeMs / 1000) * 1000
  const { stamp: _, ...bare } = wish(plik!)
  const no = async (items: Partial<PutItem>[], code: string): Promise<void> => {
    const before = tree(DISK, true)
    expect(await putAs(items)).toEqual(items.map((i) => ({ path: i.path, code, error: expect.any(String) })))
    expect(tree(DISK, true)).toEqual(before)
    expect(existsSync(HOLD)).toBe(false)
  }
  await no([{ ...bare, mtime: time - 1000 }, { ...bare, bytes: bare.bytes + 4096, mtime: time }, { ...bare, files: 2, mtime: time }, { ...wish(film!), stamp: '0'.repeat(48) }], 'zmienione')
  await no([bare], 'argument')
  // As long as before and with the date of before: only the mark of the whole knows.
  utimesSync(`${DISK}\\Filmy\\napisy\\urlop.txt`, new Date(), new Date(Date.now() - 60_000))
  await no([wish(film!)], 'zmienione')
  writeFileSync('N:\\plik.txt', 'dwa!!')
  await no([wish(plik!)], 'zmienione')
})

test('sieć: otwarte pliki nie dają się zabrać, a po zamknięciu tak', async () => {
  lay({ ...FILM, 'plik.txt': 'jeden' })
  const items = await measure('N:\\Filmy', 'N:\\plik.txt')
  const before = tree(DISK)
  for (const from of [DISK, 'N:']) {
    // Node opens with every sharing, .NET with none: a program that lets others delete still keeps the folder where it is.
    const inside = openSync(`${from}\\Filmy\\napisy\\urlop.txt`, 'r')
    expect(await putAs([wish(items[0]!)]), from).toEqual([{ path: 'N:\\Filmy', code: 'uzywane', error: expect.stringContaining('otwarte') }])
    closeSync(inside)
    const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${from}\\plik.txt', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
    await new Promise((r) => hold.stdout!.once('data', r))
    expect(await putAs([wish(items[1]!)]), from).toEqual([{ path: 'N:\\plik.txt', code: 'uzywane', error: expect.stringContaining('otwarte') }])
    hold.kill()
    await sleep(500)
    expect(tree(DISK)).toEqual(before)
    expect(existsSync(HOLD)).toBe(false)
  }
  const ids = (await putAs(items.map(wish))).map((r) => r.id!)
  expect(ids.every(Boolean)).toBe(true)
  // The place it goes back to is held by its own name, and the thing in the quarantine is open.
  const f = openSync(`${held(ids[0]!)}\\item\\napisy\\urlop.txt`, 'r')
  expect(await restore(...ids)).toEqual([{ id: ids[0], code: 'uzywane', error: expect.any(String) }, { id: ids[1], path: 'N:\\plik.txt' }])
  closeSync(f)
  expect(await restore(ids[0]!)).toEqual([{ id: ids[0], path: 'N:\\Filmy' }])
  expect(tree(DISK)).toEqual(before)
})

test('sieć: dysk tylko do odczytu odmawia zdaniem o serwerze, a nie zgodą Windowsa', async () => {
  lay({ 'plik.txt': 'jeden' })
  share('rs-czytanie', DISK, 'ReadAccess')
  connect('P', '\\\\localhost\\rs-czytanie')
  const [m] = await measure('P:\\plik.txt')
  expect(m).toMatchObject({ files: 1 })
  expect(await putAs([wish(m!)])).toEqual([{ path: 'P:\\plik.txt', code: 'odmowa', error: expect.stringMatching(/serwer nie pozwala/i) }])
  expect(tree(DISK)).toEqual({ 'plik.txt': expect.any(String) })
  expect(existsSync(HOLD)).toBe(false)
  expect((await page()).gaps).toEqual([])
  disconnect('P')
  unshare('rs-czytanie')
})

test('sieć: plik z drugą nazwą poza folderem jest policzony jak w skanie', async () => {
  lay({ 'a\\film.bin': 500_000, 'b\\inny.txt': 'x' })
  linkSync(`${DISK}\\a\\film.bin`, `${DISK}\\b\\film.bin`)
  const { view } = await scan('N:\\', 'siec-nazwy')
  const b = view.row(at(view, 'N:\\b'))
  const a = view.row(at(view, 'N:\\a'))
  // The scan counts it in one of the two folders only.
  expect(a.files + b.files).toBe(2)
  const results = await putAs([a, b].map((r) => ({ path: r.path, record: 0, seq: 0, bytes: r.alloc, files: r.files })))
  expect(results.filter((r) => !r.id), JSON.stringify(results)).toEqual([])
  expect(results.filter((r) => r.shared)).toHaveLength(1)
  expect((await restore(...results.map((r) => r.id!))).filter((r) => r.error)).toEqual([])
})

// ------------------------------------------------------------------ cut off

/** Asks and dies at the point; true = the operation had no such point any more and ended by itself. */
async function cut(crash: number | string, cmd: string, args: Record<string, unknown>, more = {}): Promise<boolean> {
  point({ crash, ...more })
  const answer = await agent.ask(cmd, args, LONG).catch(() => null)
  point(null)
  if (answer) {
    expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true })
    return true
  }
  expect(agent.closed).toBe(true)
  await fresh()
  return false
}

test('sieć: przerwane w każdym punkcie przenoszenie i przywracanie nie gubi niczego', async () => {
  test.setTimeout(20 * 60_000)
  const all = { ...FILM, 'a\\raport.txt': 'Raport' }
  lay(all)
  const before = tree(DISK, true)
  const items = (await measure('N:\\Filmy', 'N:\\a\\raport.txt')).map(wish)
  let puts = 0
  for (let n = 1; ; n++) {
    const ended = await cut(n, 'net.put', { items, reason: 'Test', keep: [] })
    // Each thing whole in exactly one of its two places, and the list knows which.
    const kept = await page()
    expect(kept.gaps, `punkt ${n}`).toEqual([])
    const lying = kept.items.map((i) => i.path)
    const here = tree(DISK, true)
    for (const [path, name] of [['N:\\Filmy', 'Filmy'], ['N:\\a\\raport.txt', 'a\\raport.txt']] as const) expect(Object.hasOwn(here, name), `punkt ${n}: ${path}`).toBe(!lying.includes(path))
    if (!lying.length) expect(existsSync(HOLD), `punkt ${n}: resztki`).toBe(false)
    else expect(readdirSync(HOLD), `punkt ${n}`).toHaveLength(lying.length)
    if (lying.length) expect((await restore(...kept.items.map((i) => i.id))).filter((r) => r.error), `punkt ${n}`).toEqual([])
    expect(tree(DISK, true), `punkt ${n}`).toEqual(before)
    if (ended) break
    puts = n
  }
  expect(puts).toBeGreaterThan(10)
  let backs = 0
  for (let n = 1; ; n++) {
    const ids = await put('N:\\Filmy', 'N:\\a\\raport.txt')
    rmSync(`${DISK}\\a`, { recursive: true })
    const ended = await cut(n, 'net.restore', { ids })
    const kept = await list()
    if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error), `punkt ${n}`).toEqual([])
    const now = tree(DISK)
    expect(now, `punkt ${n}`).toEqual(Object.fromEntries(Object.entries(before).map(([p, v]) => [p, v.split(' ')[0]])))
    expect(existsSync(HOLD), `punkt ${n}: resztki`).toBe(false)
    if (ended) break
    backs = n
  }
  expect(backs).toBeGreaterThan(5)
  say(`przerwane przenoszenie: ${puts} punktów, przywracanie: ${backs}`)
})

test('sieć: przerwane w każdym punkcie trwałe usuwanie da się dokończyć, a reszta jest cała', async () => {
  test.setTimeout(20 * 60_000)
  let points = 0
  for (let n = 1; ; n++) {
    lay({ ...FILM, 'zostaje.txt': 'x', 'drugi.txt': 'y', 'trzeci.txt': 'z' })
    const [film, second, third] = (await put('N:\\Filmy', 'N:\\drugi.txt', 'N:\\trzeci.txt')) as [string, string, string]
    const ticketId = await allowed(film, second)
    const whole = tree(`${held(film)}\\item`)
    const ended = await cut(n, 'net.purge', { ticketId, ids: [film, second] })
    const p = await page()
    expect(p.gaps, `punkt ${n}`).toEqual([])
    expect(tree(DISK), `punkt ${n}`).toEqual({ 'zostaje.txt': expect.any(String) })
    expect(p.items.map((i) => i.id), `punkt ${n}`).toContain(third)
    const left = p.items.filter((i) => i.id !== third)
    const rest = existsSync(`${held(film)}\\item`) ? tree(`${held(film)}\\item`) : {}
    for (const [f, what] of Object.entries(rest)) expect(whole[f], f).toBe(what)
    const seen = left.find((i) => i.id === film)
    if (seen) expect(seen.files, `punkt ${n}`).toBe(Object.values(rest).filter((v) => v !== 'folder').length)
    if (seen && seen.files < 4) expect(seen.partial).toBe(true)
    if (left.length) {
      // Both are marked, each in two steps, and weighed; until then the consent is still good for exactly this. Later it is used up.
      if (n > 5) expect(await purge(ticketId, ...left.map((i) => i.id)), `punkt ${n}`).toMatchObject({ ok: false })
      const r = await purge(await allowed(...left.map((i) => i.id)), ...left.map((i) => i.id))
      expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: left.reduce((a, i) => a + i.files, 0), bytes: left.reduce((a, i) => a + i.bytes, 0) })
    }
    expect(await restore(third)).toEqual([{ id: third, path: 'N:\\trzeci.txt' }])
    expect(existsSync(HOLD), `punkt ${n}: resztki`).toBe(false)
    if (ended) break
    points = n
  }
  expect(points).toBeGreaterThan(12)
  say(`przerwane usuwanie: ${points} punktów`)
})

// ------------------------------------------------------------------ S.2

const consentOf = (id: string): string => `${TEST.data}\\tickets\\${id}.allowed`
/** The same consent as if it had been given 11 minutes ago, signed as rs-admin signs it. */
function aged(id: string): void {
  const given = JSON.parse(readFileSync(consentOf(id), 'utf8')) as { ticket: string }
  const body = JSON.stringify({ ticket: given.ticket.replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`) }).slice(0, -1)
  const key = Buffer.from(ps(`[BitConverter]::ToString((Get-ItemProperty 'HKLM:\\SOFTWARE\\RegulatedSpace Test\\Signature').Key).Replace('-', '')`).trim(), 'hex')
  expect(key).toHaveLength(32)
  writeFileSync(consentOf(id), `${body},"signature":"${createHmac('sha256', key).update(`zgoda\n${body}`).digest('hex')}"}\n`)
}

test('sieć: trwałe usunięcie tylko po zgodzie Windowsa, raz i tylko tego, o co pytał', async () => {
  lay({ ...FILM, 'drugi.txt': 'y' })
  const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  const w = await weigh(film)
  expect(w).toMatchObject({ files: 4, paths: ['N:\\Filmy'], proof: expect.stringMatching(/^[0-9a-f]{64}$/) })
  const [item] = (await list()).filter((i) => i.id === film)
  expect([w.files, w.bytes]).toEqual([item!.files, item!.bytes])
  const whole = tree(HOLD, true)
  const stays = async (why: string, code: string, ticketId: string, ...ids: string[]): Promise<void> => {
    const r = await purge(ticketId, ...ids)
    expect(r, `${why}: ${JSON.stringify(r)}`).toMatchObject({ ok: false, code })
    expect(tree(HOLD, true), why).toEqual(whole)
  }
  const t = await ticket(w)
  expect(t.summary).toMatch(/^Usuń trwale z dysku sieciowego: 4.pliki, 2,9.MB$/)
  await stays('bilet bez zgody', 'zgoda', t.ticketId, film)
  await stays('zmyślony numer', 'zgoda', '0'.repeat(32), film)
  await stays('nie numer', 'argument', '..\\x', film)
  expect(consent(t)).toBe(0)
  // rs-admin itself removes nothing.
  expect(tree(HOLD, true)).toEqual(whole)
  await stays('zgoda na inną rzecz', 'zmienione', t.ticketId, second)
  await stays('ta zgoda jest już zużyta', 'zgoda', t.ticketId, film)
  const old = await allowed(film)
  aged(old)
  await stays('zgoda sprzed 11 minut', 'odmowa', old, film)
  // A consent for the quarantine of this computer is none for the network, and the other way round.
  expect(await agent.service('q.restore', { ticketId: await allowed(film) })).toMatchObject({ ok: false })
  expect(await pipe.ask('net.consent', { ticketId: await allowed(film), proof: '0'.repeat(64) })).toMatchObject({ ok: false, code: 'zmienione' })
  for (const args of [{}, { ticketId: 'x', proof: w.proof }, { ticketId: '0'.repeat(32), proof: 'x' }]) expect(await pipe.ask('net.consent', args)).toMatchObject({ ok: false, code: 'argument' })
  for (const args of [{}, { ...w, count: 0 }, { ...w, count: 1, files: -1 }, { ...w, count: 1, proof: 'x' }]) expect(await pipe.ask('net.ticket', args as unknown as Record<string, unknown>)).toMatchObject({ ok: false, code: 'argument' })

  const r = await purge(await allowed(film), film)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 4, bytes: w.bytes, results: [{ id: film }] })
  expect((await list()).map((i) => i.id)).toEqual([second])
  expect(readdirSync(HOLD)).toEqual([second.slice(5)])
})

test('sieć: rzecz zmieniona po zgodzie zostaje', async () => {
  lay({ ...FILM, 'drugi.txt': 'y' })
  const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  const inside = `${held(film)}\\item\\napisy`
  for (const [what, change, undo] of [
    ['nowy plik', () => writeFileSync(`${inside}\\nowy.txt`, 'nowy'), () => rmSync(`${inside}\\nowy.txt`)],
    ['inna treść', () => appendFileSync(`${inside}\\urlop.txt`, '!'), () => undefined]
  ] as const) {
    const ticketId = await allowed(film, second)
    change()
    const whole = tree(HOLD)
    const r = await purge(ticketId, film, second)
    expect(r, `${what}: ${JSON.stringify(r)}`).toMatchObject({ ok: false, code: 'zmienione' })
    expect(tree(HOLD), what).toEqual(whole)
    undo()
  }
  // Nobody can tell what it is now, so it is not weighed either; the way back is open.
  expect(await agent.ask('net.weigh', { ids: [film] })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringContaining('N:\\Filmy') })
  expect(await restore(film)).toEqual([{ id: film, path: 'N:\\Filmy' }])

  // At the last moment: after the agent has weighed it once more and Windows' word is used up.
  lay({ 'a\\1.txt': '1', 'a\\2.txt': '2', 'a\\3.txt': '3' })
  const [a] = (await put('N:\\a')) as [string]
  const ticketId = await allowed(a, second)
  point({ pause: 'net.purge.begun', ms: 4000 })
  const asked = purge(ticketId, a, second)
  while (!existsSync(`${POINT}.here`)) await sleep(50)
  writeFileSync(`${held(a)}\\item\\2.txt`, 'zmienione w ostatniej chwili')
  writeFileSync(`${held(a)}\\item\\4.txt`, 'nowy')
  const r = await asked
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: `siec-${a.slice(5)}`, code: 'czesciowo', error: expect.any(String) }, { id: second }] })
  expect(Object.keys(tree(`${held(a)}\\item`))).toEqual(['2.txt', '4.txt'])
  expect(await list()).toMatchObject([{ id: a, partial: true, files: 2 }])
  // What came after the removal began is not a rest of it.
  expect(await agent.ask('net.weigh', { ids: [a] })).toMatchObject({ ok: false, code: 'zmienione' })
  expect(await restore(a)).toEqual([{ id: a, path: 'N:\\a' }])
})

/** As if the server were another one than Windows, which marks nothing that leads elsewhere. */
const OTHER = { fail: 'net.disk.marks', times: 9999 }
const WORK = { 'Praca\\a.txt': 'a', 'Praca\\lato\\d.txt': 'd', 'Praca\\rok\\b.txt': 'b', 'Praca\\rok\\maj\\c.txt': 'c', 'Praca\\zima\\e.txt': 'e' }
/** A file that some program has open and lets nobody rename or remove; the answer closes it. */
async function open(path: string): Promise<() => Promise<void>> {
  const p = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${path}', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((r) => p.stdout!.once('data', r))
  return async () => {
    p.kill()
    await sleep(500)
  }
}

test('sieć: na serwerze innym niż Windows folder dostaje na chwilę inną nazwę, a po przerwaniu „Przywróć” oddaje mu właściwą', async () => {
  lay(WORK)
  mkdirSync(`${DISK}\\Praca\\pusty`)
  const whole = tree(DISK)
  const [whole1] = (await put('N:\\Praca')) as [string]
  point(OTHER)
  expect(await purge(await allowed(whole1), whole1)).toMatchObject({ ok: true, files: 5, results: [{ id: whole1 }] })
  expect(existsSync(HOLD)).toBe(false)

  // Cut off with the other name on it: first at one folder, then at the next.
  point(null)
  lay(WORK)
  mkdirSync(`${DISK}\\Praca\\pusty`)
  const [id] = (await put('N:\\Praca')) as [string]
  const ending = `~${id.slice(5, 13)}`
  const inside = (): string[] => Object.keys(tree(`${held(id)}\\item`))
  expect(await cut('net.purge.aside', 'net.purge', { ticketId: await allowed(id), ids: [id] }, OTHER)).toBe(false)
  expect(inside()).toContain(`lato${ending}\\d.txt`)
  expect(await page()).toMatchObject({ gaps: [], items: [{ id, files: 4, partial: true, path: 'N:\\Praca' }] })
  expect(await restore(id)).toEqual([{ id, path: 'N:\\Praca' }])
  const { 'Praca\\a.txt': _, ...rest } = whole
  expect(tree(DISK)).toEqual(rest)
  expect(existsSync(HOLD)).toBe(false)
})

test('sieć: folder, który nie daje się nazwać inaczej, zostaje, a imię, które nie wróciło, zatrzymuje usuwanie', async () => {
  lay(WORK)
  const [id] = (await put('N:\\Praca')) as [string]
  const inside = (): Record<string, string> => tree(`${held(id)}\\item`)
  // Something is open below; on such a server nobody can tell that from a place mounted there.
  const close = await open(`${held(id)}\\item\\rok\\maj\\c.txt`)
  point(OTHER)
  const kept = await purge(await allowed(id), id)
  await close()
  expect(kept, JSON.stringify(kept)).toMatchObject({ ok: true, files: 3, results: [{ id, code: 'czesciowo', error: expect.stringMatching(/^Serwer nie pozwala zmienić nazwy folderu „rok”/) }] })
  expect(inside()).toEqual({ rok: 'folder', 'rok\\b.txt': hash(Buffer.from('b')), 'rok\\maj': 'folder', 'rok\\maj\\c.txt': hash(Buffer.from('c')) })

  // Opened just when the folder has the other name.
  const ending = `~${id.slice(5, 13)}`
  const ticketId = await allowed(id)
  point({ ...OTHER, pause: 'net.purge.aside', ms: 6000 })
  const asked = purge(ticketId, id)
  while (!existsSync(`${POINT}.here`)) await sleep(20)
  const close2 = await open(`${held(id)}\\item\\rok${ending}\\b.txt`)
  const r = await asked
  point(null)
  await close2()
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 0, results: [{ id, code: 'blad', error: expect.stringContaining(`nazywa się teraz „rok${ending}”`) }] })
  expect(Object.keys(inside())).toContain(`rok${ending}\\b.txt`)
  expect(await restore(id)).toEqual([{ id, path: 'N:\\Praca' }])
  expect(Object.keys(tree(DISK))).toEqual(['Praca', 'Praca\\rok', 'Praca\\rok\\b.txt', 'Praca\\rok\\maj', 'Praca\\rok\\maj\\c.txt'])
})

test('sieć: plik tylko do odczytu, który ma drugą nazwę poza rzeczą, zostaje pod nią tylko do odczytu', async () => {
  lay({ 'rzecz\\plik.txt': 'x' })
  linkSync(`${DISK}\\rzecz\\plik.txt`, `${DISK}\\druga.txt`)
  // By the name in the thing: the list of the other folder learns of it only when somebody opens the file there.
  ps(`(Get-Item '${DISK}\\rzecz\\plik.txt').IsReadOnly = $true`)
  const [id] = (await put('N:\\rzecz')) as [string]
  // As with Samba, which knows only the older way to remove a file.
  point({ fail: 'net.delete.now', times: 9999 })
  const r = await purge(await allowed(id), id)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 1, results: [{ id }] })
  expect(existsSync(HOLD)).toBe(false)
  expect(ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly`)).toBe('True')
  ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly = $false`)
})

test('sieć: otwarty plik zostaje po zgodzie w kwarantannie, a reszta znika', async () => {
  lay(FILM)
  // A clock that was wrong once: the date of what stays says nothing about when the removal began.
  utimesSync(`${DISK}\\Filmy\\urlop.mkv`, new Date('2035-01-01'), new Date('2035-01-01'))
  const [film] = (await put('N:\\Filmy')) as [string]
  const ticketId = await allowed(film)
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(film)}\\item\\urlop.mkv', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((r) => hold.stdout!.once('data', r))
  const r = await purge(ticketId, film)
  hold.kill()
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: film, code: 'czesciowo', error: expect.stringContaining('otwarte') }] })
  expect(await list()).toMatchObject([{ id: film, partial: true, files: 1, path: 'N:\\Filmy' }])
  await sleep(500)
  expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 1, results: [{ id: film }] })
  expect(existsSync(HOLD)).toBe(false)
})

test('sieć: pełny dysk nie zatrzymuje usuwania, a zgoda nie przepada, zanim cokolwiek się zacznie', async () => {
  lay({ ...FILM, 'drugi.txt': 'y' })
  const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  const whole = tree(HOLD)
  const ticketId = await allowed(film, second)
  // Not even an empty file fits, and the description cannot get another name because somebody reads it.
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(second)}\\meta.json', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((r) => hold.stdout!.once('data', r))
  point({ fail: 'net.purge.mark', times: 9 })
  const no = await purge(ticketId, film, second)
  expect(no, JSON.stringify(no)).toMatchObject({ ok: true, files: 0, results: [{ code: 'blad', error: expect.stringContaining('jest pełny') }, { code: 'blad', error: expect.stringContaining('nic nie zostało usunięte') }] })
  expect(tree(HOLD)).toEqual(whole)
  hold.kill()
  await sleep(500)
  // The same consent, and the description says by its name that the removal has begun.
  point({ fail: 'net.purge.mark', times: 9, pause: 'net.purge.begun', ms: 1500 })
  const asked = purge(ticketId, film, second)
  while (!existsSync(`${POINT}.here`)) await sleep(20)
  expect(readdirSync(held(film)).sort()).toEqual(['item', 'meta-purge.json'])
  const r = await asked
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 5, results: [{ id: film }, { id: second }] })
  expect(r.results.filter((x) => x.code)).toEqual([])
  expect(existsSync(HOLD)).toBe(false)
})

test('sieć: liczby w pytaniu są z dysku, a nie z opisu, a własny Kosz serwera jest powiedziany', async () => {
  lay({ ...FILM, 'drugi.txt': 'y' })
  const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  const [item] = (await list()).filter((i) => i.id === film)
  const metaOf = `${held(film)}\\meta.json`
  writeFileSync(metaOf, readFileSync(metaOf, 'utf8').replace(/"files":\d+,"bytes":\d+/, '"files":1,"bytes":4096'))
  expect((await list()).find((i) => i.id === film)).toMatchObject({ files: 1, bytes: 4096 })
  const w = await weigh(film)
  expect(w).toMatchObject({ files: item!.files, bytes: item!.bytes })
  expect(w).not.toHaveProperty('note')
  // The window sees the difference and asks again, and by then the list says the same.
  expect((await list()).find((i) => i.id === film)).toMatchObject({ files: item!.files, bytes: item!.bytes })
  mkdirSync(`${DISK}\\#recycle`)
  const said = { note: expect.stringMatching(/^Serwer dysku N: ma własny Kosz \(„#recycle”\)\./) }
  expect(await weigh(film)).toMatchObject(said)
  expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 4, ...said })
  // A share that is a whole disk of Windows has a folder of this name, but nothing removed from another computer gets there.
  rmSync(`${DISK}\\#recycle`, { recursive: true })
  mkdirSync(`${DISK}\\$Recycle.Bin`)
  expect(await weigh(second)).not.toHaveProperty('note')
})

// ------------------------------------------------------------------ S.3

test('sieć: cudze i nieczytelne rzeczy to zdanie, a nie pozycja, i nic ich nie rusza', async () => {
  lay({ 'moje.txt': 'm', 'cudze.txt': 'c', 'zepsute.txt': 'z', 'bez opisu.txt': 'b', 'dowiązanie.txt': 'd' })
  const [mine, other, broken, bare, link] = (await put('N:\\moje.txt', 'N:\\cudze.txt', 'N:\\zepsute.txt', 'N:\\bez opisu.txt', 'N:\\dowiązanie.txt')) as [string, string, string, string, string]
  const metaOf = (id: string): string => `${held(id)}\\meta.json`
  writeFileSync(metaOf(other), readFileSync(metaOf(other), 'utf8').replace(me, owner.sid))
  writeFileSync(metaOf(broken), readFileSync(metaOf(broken), 'utf8').replace('"rel":"zepsute.txt"', '"rel":"..\\\\..\\\\Windows"'))
  rmSync(metaOf(bare))
  rmSync(`${held(link)}\\item`)
  symlinkSync(`${ROOT}\\cudze`, `${held(link)}\\item`, 'junction')
  mkdirSync(`${HOLD}\\nie nasze`)
  mkdirSync(`${HOLD}\\@eaDir`)
  const before = tree(HOLD)
  const p = await page()
  expect(p.items.map((i) => i.id)).toEqual([mine])
  expect(p.total).toBe(1)
  const words = p.gaps.join('\n')
  expect(p.gaps, words).toHaveLength(5)
  expect(words).toContain(`W „N:\\${FOLDER}” leży 1 rzecz z innego konta.`)
  expect(new Set(p.gapsOf.map((g) => g.share))).toEqual(new Set([SHARE]))
  // Of these two nobody has to think that something of this account may be missing.
  expect(p.gapsOf.filter((g) => g.others).map((g) => g.text)).toEqual([expect.stringContaining('z innego konta'), expect.stringContaining('leży coś, czego program tam nie położył')])
  for (const id of [broken, bare, link]) expect(words).toContain(`„N:\\${FOLDER}\\${id.slice(5)}”`)
  for (const id of [other, broken, bare, link]) {
    expect(await restore(id), id).toMatchObject([{ id, code: expect.stringMatching(/^(brak|odmowa)$/) }])
    expect(await agent.ask('net.weigh', { ids: [id] }), id).toMatchObject({ ok: false, code: expect.stringMatching(/^(brak|odmowa)$/) })
  }
  expect(tree(HOLD)).toEqual(before)
  expect(await restore(mine)).toMatchObject([{ path: 'N:\\moje.txt' }])
})

test('sieć: folder kwarantanny, który jest dowiązaniem, nie jest używany', async () => {
  lay({ 'plik.txt': 'x' })
  lay({ 'podstawiony\\x': 'x' }, ROOT)
  symlinkSync(`${ROOT}\\podstawiony`, HOLD, 'junction')
  const [m] = await measure('N:\\plik.txt')
  expect(await putAs([wish(m!)])).toMatchObject([{ code: 'odmowa' }])
  expect((await page()).gaps).toEqual([expect.stringContaining('dowiązanie')])
  expect(tree(`${ROOT}\\podstawiony`)).toEqual({ x: expect.any(String) })
  expect(existsSync(`${DISK}\\plik.txt`)).toBe(true)
  rmSync(HOLD)
})

test('sieć: Windows mówi, czy odpowiada serwer, czy kopia na tym komputerze', async () => {
  lay({ 'plik.txt': 'plik' })
  // The offline copy itself needs a server to lose; that the right field is read shows in „this very computer” (1).
  const flags = (path: string): string => ps(`[void][Reflection.Assembly]::LoadFrom('${exe('helper-test', 'rs-agent')}'); $f = [IO.File]::OpenRead('${path}'); $v = [RegulatedSpace.OfflineFiles]::Flags($f.SafeFileHandle); $f.Dispose(); if ($null -eq $v) { 'nie mówi' } else { $v -band 3 }`)
  expect([flags('N:\\plik.txt'), flags(`${DISK}\\plik.txt`)]).toEqual(['1', 'nie mówi'])
})

/** „id|up” of each folder with whether it lies in the one before, as the agent's own reader finds them. */
const placesOf = (fs: string, ...paths: string[]): string[] =>
  ps(`[void][Reflection.Assembly]::LoadFrom('${exe('helper-test', 'rs-agent')}'); $r = New-Object RegulatedSpace.Walk.FolderReader '${fs}'; $b = $null; foreach ($p in @(${paths.map((p) => `'${p}'`).join(', ')})) { $l = New-Object 'Collections.Generic.List[RegulatedSpace.Walk.FolderEntry]'; $n = $r.Read($p, $l); $in = if ($null -eq $b) { 'korzeń' } else { $w = $n.In($b); if ($null -eq $w) { 'nie mówi' } elseif ($w) { 'w środku' } else { 'gdzie indziej' } }; "$in|$($n.IdHigh)-$($n.Id)|$($n.UpHigh)-$($n.Up)"; $b = $n }`).split(/\r?\n/)

/** What the volume of a share says of itself: its flags, and the answers to the questions only a file system of Windows knows. */
const volumeOf = (root: string): string =>
  ps(`Add-Type -Namespace P -Name V -MemberDefinition '[DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool GetVolumeInformationW(string r, System.Text.StringBuilder n, int a, out uint s, out uint m, out uint f, System.Text.StringBuilder t, int b); [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr CreateFileW(string p, uint a, uint s, IntPtr x, uint d, uint f, IntPtr t); [DllImport("kernel32.dll", SetLastError=true)] public static extern bool DeviceIoControl(IntPtr h, uint c, byte[] i, int a, byte[] o, int b, out int n, IntPtr v); [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h); public static string Ask(string p, uint c) { IntPtr h = CreateFileW(p, 0x80, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero); byte[] o = new byte[65536]; int n; bool k = DeviceIoControl(h, c, null, 0, o, o.Length, out n, IntPtr.Zero); int e = Marshal.GetLastWin32Error(); CloseHandle(h); return k || n > 0 ? n + " B, rodzaj " + BitConverter.ToUInt16(o, 0) : "błąd " + e; }'; $n = New-Object Text.StringBuilder 261; $t = New-Object Text.StringBuilder 261; $s = 0; $m = 0; $f = 0; [void][P.V]::GetVolumeInformationW('${root}', $n, 261, [ref]$s, [ref]$m, [ref]$f, $t, 261); "$t 0x$($f.ToString('x')), statystyki: $([P.V]::Ask('${root}', 0x90060)), wpis dziennika: $([P.V]::Ask('${root}', 0x900eb)), dowiązanie: $([P.V]::Ask('${root}', 0x900a8))"`)

test('sieć: serwer Windows mówi, w którym folderze leży każdy folder', async () => {
  lay({ 'a\\b\\c\\plik.txt': 'plik' })
  const chain = (places: string[]): string[] => places.slice(1).map((p) => p.split('|')[0]!)
  for (const root of ['N:\\', `${SHARE}\\`]) {
    const places = placesOf('NTFS', root, `${root}a\\`, `${root}a\\b\\`, `${root}a\\b\\c\\`)
    say(`Numery folderów (${root}): ${places.join(' ')}`)
    expect(chain(places), places.join(' ')).toEqual(['w środku', 'w środku', 'w środku'])
  }
  // The whole disk shared, and what is no NTFS: the answer decides what may be removed for good there, so it is written down.
  const disk = placesOf('NTFS', '\\\\localhost\\C$\\', '\\\\localhost\\C$\\Windows\\', '\\\\localhost\\C$\\Windows\\System32\\')
  say(`Numery folderów (cały dysk): ${disk.join(' ')} = ${chain(disk).join(', ')}`)
  expect(chain(disk)).toEqual(['w środku', 'w środku'])
  say(`Wolumin (ntfs): ${volumeOf('N:\\')}`)
  for (const fs of ['exfat', 'fat32', 'refs']) {
    const file = `${ROOT}\\siec-${fs}.vhdx`
    const part = (...lines: string[]): string => ps(`$f = New-TemporaryFile; '${lines.join("','")}' | Out-File $f -Encoding ascii; diskpart /s $f | Out-Null; $c = $LASTEXITCODE; Remove-Item $f; if ($c) { throw "diskpart $c" }`)
    try {
      part(`create vdisk file=${file} maximum=6000 type=expandable`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick`, 'assign letter=W')
      lay({ 'a\\b\\plik.txt': 'plik' }, 'W:')
      share('rs-drugi', 'W:\\')
      const places = placesOf(fs === 'refs' ? 'ReFS' : fs, '\\\\localhost\\rs-drugi\\', '\\\\localhost\\rs-drugi\\a\\', '\\\\localhost\\rs-drugi\\a\\b\\')
      say(`Numery folderów (${fs}): ${places.join(' ')} = ${chain(places).join(', ')}`)
      say(`Wolumin (${fs}): ${volumeOf('\\\\localhost\\rs-drugi\\')}`)
      expect(chain(places)).not.toContain('gdzie indziej')
      // What such a server marks itself needs no numbers, which some of its disks do not have. On a share of this computer the
      // service refuses these disks, so the thing comes there as another computer would have put it.
      rmSync(`${DISK}\\rzecz`, { recursive: true, force: true })
      lay({ 'rzecz\\a\\b\\plik.txt': 'plik', 'rzecz\\a\\stały.txt': 'stały' })
      for (const f of ['a\\b\\plik.txt', 'a\\stały.txt']) utimesSync(`${DISK}\\rzecz\\${f}`, 1_700_000_000, 1_700_000_000)
      ps(`(Get-Item '${DISK}\\rzecz\\a\\stały.txt').IsReadOnly = $true`)
      const [id] = (await put('N:\\rzecz')) as [string]
      cpSync(HOLD, `W:\\${FOLDER}`, { recursive: true, preserveTimestamps: true })
      ps(`(Get-Item '${held(id)}\\item\\a\\stały.txt').IsReadOnly = $false`)
      rmSync(HOLD, { recursive: true })
      connect('M', '\\\\localhost\\rs-drugi')
      expect(await list()).toMatchObject([{ id, path: 'M:\\rzecz', files: 2 }])
      expect((await scan('M:\\', `skan-${fs}`)).view.s.header).not.toHaveProperty('serverLinks')
      const r = await purge(await allowed(id), id)
      expect(r, `${fs}: ${JSON.stringify(r)}`).toMatchObject({ ok: true, files: 2, results: [{ id }] })
      expect(r.results[0], fs).not.toHaveProperty('code')
      expect(readdirSync('W:\\')).not.toContain(FOLDER)
      say(`Trwałe usunięcie na udziale ${fs}: jest`)
    } catch (e) {
      if (!String(e).includes('diskpart')) throw e
      say(`Numery folderów (${fs}): ta maszyna nie robi takiego dysku`)
    } finally {
      if (existsSync('M:\\')) disconnect('M')
      unshare('rs-drugi')
      if (existsSync(file)) ps(`$f = New-TemporaryFile; 'select vdisk file=${file}','detach vdisk' | Out-File $f -Encoding ascii; diskpart /s $f | Out-Null; Remove-Item $f; Remove-Item '${file}' -Force`)
    }
  }
})

test('sieć: usługa nie dotyka sieci', async () => {
  lay({ 'plik.txt': 'x' })
  for (const path of ['N:\\plik.txt', `${SHARE}\\plik.txt`, `\\\\?\\UNC\\localhost\\rs-dane\\plik.txt`]) {
    expect((await pipe.ask('files.measure', { paths: [path] })).items, path).toMatchObject([{ code: expect.stringMatching(/^(odmowa|brak)$/) }])
    expect((await pipe.ask('q.put', { items: [{ path, record: 5, seq: 5, bytes: 1, files: 1 }], reason: 'Test', keep: [] })).results, path).toMatchObject([{ code: expect.stringMatching(/^(odmowa|brak)$/) }])
  }
  for (const cmd of ['net.put', 'net.list', 'net.restore', 'net.weigh', 'net.purge']) expect(await pipe.ask(cmd, {})).toMatchObject({ ok: false, code: 'nieznane' })
  expect(tree(DISK)).toEqual({ 'plik.txt': expect.any(String) })
})

/** A way to the server that can fall silent or break, in a program of its own: `net use` waits for an answer through it. */
class Road {
  private readonly child: ChildProcess
  constructor(port: number) {
    const code = `const net = require('net'); let frozen = false; const all = new Set();
      net.createServer((a) => { const b = net.connect(445, '127.0.0.1'); for (const [x, y] of [[a, b], [b, a]]) { all.add(x); if (frozen) x.pause(); x.on('data', (d) => y.write(d)); x.on('close', () => { all.delete(x); y.destroy() }); x.on('error', () => y.destroy()) } }).listen(${port}, () => console.log('gotowe'));
      process.stdin.on('data', (d) => { const w = String(d).trim(); if (w === 'cisza') { frozen = true; for (const s of all) s.pause() } if (w === 'dalej') { frozen = false; for (const s of all) s.resume() } if (w === 'zerwij') for (const s of all) s.destroy(); console.log(w) });
      process.stdin.on('end', () => process.exit(0))`
    this.child = spawn(join(PROGRAMS, 'node.exe'), ['-e', code], { stdio: ['pipe', 'pipe', 'inherit'] })
  }
  async say(word?: 'cisza' | 'dalej' | 'zerwij'): Promise<void> {
    const heard = new Promise((r) => this.child.stdout!.once('data', r))
    if (word) this.child.stdin!.write(`${word}\n`)
    await heard
  }
  close(): void {
    this.child.stdin!.end()
  }
}

test('sieć: dysk, który milknie albo znika, to zdanie, a nie zawieszone okno', async () => {
  test.setTimeout(15 * 60_000)
  const FAR = '\\\\127.0.0.1\\rs-drugi'
  const second = `${ROOT}\\siec-2`
  mkdirSync(second, { recursive: true })
  share('rs-drugi', second)
  const road = new Road(10_445)
  await road.say()
  // Under another name of this server: Windows keeps to one port for each.
  connect('F', FAR, '/tcpport:10445')
  lay({ 'plik.txt': 'x' })
  lay({ 'daleki.txt': 'd', 'drugi.txt': 'e', 'trzeci.txt': 't' }, second)
  const [near] = (await put('N:\\plik.txt')) as [string]
  const [far] = (await put('F:\\daleki.txt')) as [string]
  expect((await list()).map((i) => i.id).sort()).toEqual([near, far].sort())
  const files = await measure('F:\\drugi.txt', 'F:\\trzeci.txt')
  try {
    await road.say('cisza')
    let from = Date.now()
    const p = await page()
    say(`lista z milczącym dyskiem: ${Date.now() - from} ms`)
    expect(Date.now() - from).toBeLessThan(15_000)
    expect(p.items.map((i) => i.id)).toEqual([near])
    expect(p.gapsOf).toEqual([{ share: FAR, text: expect.stringContaining(`Dysk sieciowy F: (${FAR}) nie odpowiada`) }])
    // Only the disk the thing lies on is asked, so the silent one keeps nobody waiting.
    from = Date.now()
    expect(await restore(near)).toEqual([{ id: near, path: 'N:\\plik.txt' }])
    expect(Date.now() - from).toBeLessThan(5000)
    from = Date.now()
    const refused = await putAs(files.map(wish))
    say(`przenoszenie na milczącym dysku: ${Date.now() - from} ms`)
    expect(Date.now() - from).toBeLessThan(45_000)
    expect(refused).toMatchObject([{ code: 'blad', error: expect.stringContaining('nic się nie stało') }, { code: 'blad', error: expect.stringContaining('nic się nie stało') }])
  } finally {
    await road.say('dalej')
  }
  for (const end = Date.now() + 120_000; Date.now() < end && (await page()).gaps.length; ) await sleep(2000)
  expect((await page()).gaps).toEqual([])

  // The way breaks at the last moment before the change of the name, then before the return, then in the middle of a removal.
  const breaks = async (at: string, cmd: string, args: Record<string, unknown>, how: 'zerwij' | 'cisza' = 'zerwij'): Promise<Line> => {
    point({ pause: at, ms: 1500 })
    const asked = agent.ask(cmd, args, LONG)
    while (!existsSync(`${POINT}.here`)) await sleep(20)
    await road.say(how)
    const from = Date.now()
    const r = await asked
    point(null)
    say(`${how} w ${at}, ${Date.now() - from} ms: ${JSON.stringify(r)}`)
    expect(r).toMatchObject({ ok: true })
    return r
  }
  const where = async (path: string, name: string): Promise<string> => {
    const p = await page()
    expect(p.gaps).toEqual([])
    const kept = p.items.some((i) => i.path === path)
    expect(existsSync(`${second}\\${name}`), path).toBe(!kept)
    return kept ? 'kwarantanna' : 'miejsce'
  }
  const [r] = (await breaks('net.put.meta', 'net.put', { items: [wish(files[0]!)], reason: 'Test', keep: [] })).results as PutResult[]
  expect(await where('F:\\drugi.txt', 'drugi.txt')).toBe(r!.id ? 'kwarantanna' : 'miejsce')
  const [id] = r!.id ? [r!.id] : ((await put('F:\\drugi.txt')) as [string])
  const [b] = (await breaks('net.back.folders', 'net.restore', { ids: [id] })).results as RestoreResult[]
  expect(await where('F:\\drugi.txt', 'drugi.txt')).toBe(b!.path ? 'miejsce' : 'kwarantanna')

  // A server that falls silent during the change of the name: nobody knows on which side of it the thing is, so the answer says just that.
  const back = async (): Promise<void> => {
    await road.say('dalej')
    for (const end = Date.now() + 120_000; Date.now() < end && (await page()).gaps.length; ) await sleep(2000)
  }
  const one = 'F:\\drugi.txt'
  if (!b!.path) expect(await restore(id)).toMatchObject([{ id, path: one }])
  const [u] = (await breaks('net.put.meta', 'net.put', { items: [wish((await measure(one))[0]!)], reason: 'Test', keep: [] }, 'cisza').finally(back)).results as PutResult[]
  expect(u).toEqual({ path: one, code: 'nie-wiadomo', error: expect.stringContaining('Nie wiadomo, czy ta rzecz jest już w kwarantannie.') })
  const taken = (await where(one, 'drugi.txt')) === 'kwarantanna' ? (await list()).find((i) => i.path === one)!.id : (await put(one))[0]!
  const [v] = (await breaks('net.back.folders', 'net.restore', { ids: [taken] }, 'cisza').finally(back)).results as RestoreResult[]
  expect(v).toEqual({ id: taken, code: 'nie-wiadomo', error: expect.stringContaining('Nie wiadomo, czy ta rzecz wróciła na swoje miejsce.') })
  await where(one, 'drugi.txt')

  lay({ 'dużo\\1': '1', 'dużo\\2': '2', 'dużo\\3': '3' }, second)
  const [many] = (await put('F:\\dużo')) as [string]
  const g = (await breaks('net.purge.deleted', 'net.purge', { ticketId: await allowed(many, far), ids: [many, far] })) as Line & NetPurged
  expect(g.results[0]).toMatchObject({ id: many, code: 'czesciowo' })
  const [left] = (await list()).filter((i) => i.id === many)
  expect(left).toMatchObject({ partial: true, files: 3 - g.files + (g.results[1]!.code ? 0 : 1) })
  const all = (await list()).filter((i) => i.path.startsWith('F:')).map((i) => i.id)
  expect(await purge(await allowed(...all), ...all)).toMatchObject({ ok: true })

  // The same with a server that only falls silent: the answer comes, and says which is which.
  lay({ 'dużo\\1': '1', 'dużo\\2': '2', 'dużo\\3': '3', 'cały.txt': 'c' }, second)
  const [half, untouched] = (await put('F:\\dużo', 'F:\\cały.txt')) as [string, string]
  const ticketId = await allowed(half, untouched)
  const from = Date.now()
  try {
    const s = (await breaks('net.purge.deleted', 'net.purge', { ticketId, ids: [half, untouched] }, 'cisza')) as Line & NetPurged
    expect(Date.now() - from).toBeLessThan(90_000)
    expect(s).toMatchObject({ files: 1, results: [{ id: half, code: 'czesciowo', error: expect.stringContaining('przestał odpowiadać') }, { id: untouched, code: 'blad' }] })
  } finally {
    await road.say('dalej')
  }
  for (const end = Date.now() + 120_000; Date.now() < end && (await page()).gaps.length; ) await sleep(2000)
  const after = (await page()).items.filter((i) => i.path.startsWith('F:'))
  // What the server got as the last question it may have done; nothing more, and the other thing is whole.
  expect(after.find((i) => i.id === untouched)).toMatchObject({ files: 1 })
  expect(after.find((i) => i.id === untouched)).not.toHaveProperty('partial')
  expect(after.find((i) => i.id === half)).toMatchObject({ partial: true })
  expect([1, 2]).toContain(after.find((i) => i.id === half)!.files)
  expect(readFileSync(`${second}\\${FOLDER}\\${untouched.slice(5)}\\item`, 'utf8')).toBe('c')
  expect(await purge(await allowed(half, untouched), half, untouched)).toMatchObject({ ok: true })
  disconnect('F')
  unshare('rs-drugi')
  road.close()
})

test('sieć: udział zdjęty w trakcie i druga operacja naraz', async () => {
  lay({ 'plik.txt': 'x', 'drugi.txt': 'y' })
  const items = (await measure('N:\\plik.txt', 'N:\\drugi.txt')).map(wish)
  point({ pause: 'net.put.checked', ms: 6000 })
  const first = agent.ask('net.put', { items, reason: 'Test', keep: [] }, LONG)
  while (!existsSync(`${POINT}.here`)) await sleep(50)
  expect(await agent.ask('net.put', { items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'zajete' })
  unshare('rs-dane')
  const r = await first
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, results: [{ code: 'blad' }, { code: 'blad' }] })
  expect((await page()).gaps).toEqual([expect.stringMatching(/^Dysk sieciowy N: .* nie odpowiada/)])
  expect(await measure('N:\\plik.txt')).toMatchObject([{ code: 'blad' }])
  expect(tree(DISK)).toEqual({ 'plik.txt': expect.any(String), 'drugi.txt': expect.any(String) })
  share('rs-dane', DISK)
  for (const end = Date.now() + 60_000; Date.now() < end && (await page()).gaps.length; ) await sleep(1000)
  expect(await page()).toMatchObject({ items: [], gaps: [] })
  expect(existsSync(HOLD)).toBe(false)
})

test('sieć: tysiące rzeczy naraz mieszczą się w odpowiedziach i w czasie', async () => {
  test.setTimeout(15 * 60_000)
  const names = Array.from({ length: 3000 }, (_, i) => `zdjęcia\\${String(i).padStart(4, '0')} ${'bardzo długa nazwa '.repeat(6)}.jpg`)
  lay(Object.fromEntries(names.map((n) => [n, 10])))
  const time = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
    const from = Date.now()
    const r = await work()
    say(`${what}: ${Date.now() - from} ms`)
    return r
  }
  const { view } = await scan('N:\\', 'siec-duzo')
  const wishes = names.map((n) => {
    const i = at(view, `N:\\${n}`)
    return { path: `N:\\${n}`, record: 0, seq: 0, bytes: view.row(i).alloc, files: 1, mtime: view.s.mtime[i]! * 1000 }
  })
  const ids: string[] = []
  for (let i = 0; i < wishes.length; i += 1000) ids.push(...(await time('przeniesienie 1000 rzeczy', () => putAs(wishes.slice(i, i + 1000)))).map((r) => r.id!))
  expect(ids.every(Boolean)).toBe(true)
  const items: QuarantineItem[] = []
  let pages = 0
  let version: unknown
  await time('lista 3000 rzeczy', async () => {
    for (let total = 1; items.length < total; pages++) {
      const p = (await good('net.list', { offset: items.length })) as unknown as Page
      expect(p.items.length).toBeGreaterThan(0)
      if (pages) expect(p.version).toBe(version)
      ;({ total, version } = p)
      items.push(...p.items)
    }
  })
  expect(pages).toBeGreaterThan(1)
  expect(new Set(items.map((i) => i.id))).toEqual(new Set(ids))
  const w = await time('ważenie 3000 rzeczy', () => weigh(...ids))
  expect(w).toMatchObject({ files: 3000, bytes: items.reduce((a, i) => a + i.bytes, 0) })
  expect(w.paths.length + (w.morePaths ?? 0)).toBe(3000)
  const t = await ticket(w, ids.length)
  expect(consent(t)).toBe(0)
  const r = await time('usunięcie 3000 rzeczy', () => purge(t.ticketId, ...ids))
  expect(r).toMatchObject({ ok: true, files: 3000 })
  expect(r.results.filter((x) => x.code)).toEqual([])
  expect(existsSync(HOLD)).toBe(false)
})

// ------------------------------------------------------------------ the window

/** The window's own side. It is no part of the tests' project (tsconfig.e2e.json), so only what is used here is described. */
interface Main {
  createBin(d: Record<string, unknown>): BinApi & { dispose(): void }
  createNetBooks(o: { journal: string; bins: string; purges: string; moves: string; log: (level: string, text: string, e?: unknown) => void }): { entries(): JournalEntry[] }
  ScanEngine: new (dir: string) => { take(id: string, file: string): unknown; items(id: string, nodes: number[]): unknown[]; bin(list: unknown): void; row(id: string, node: number): { files: number; alloc: number } }
}
// Loaded with this file: later Playwright does not know „@shared” any more.
const { createBin, createNetBooks, ScanEngine } = Object.assign({}, ...['quarantine', 'quarantine/netBooks', 'scan/engine'].map((f): unknown => createRequire(__filename)(`../../src/main/${f}`))) as Main

test('sieć: okno i agent mówią jednym językiem: skan, kwarantanna, powrót, usunięcie i dziennik', async () => {
  lay({ ...FILM, 'raport.txt': 'Raport', 'zbędne\\a.bin': 20_000, 'zbędne\\b.bin': 30_000 })
  const dir = `${ROOT}\\okno`
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const engine = new ScanEngine(dir)
  const books = createNetBooks({ journal: `${dir}\\net-journal.json`, bins: `${dir}\\net-bins.json`, purges: `${dir}\\net-purges.json`, moves: `${dir}\\net-moves.json`, log: (_, m, e) => say(`${m} ${String(e)}`) })
  let agree = true
  const bin = createBin({
    link: {
      service: (cmd: string, args?: Record<string, unknown>) => agent.service(cmd, args),
      agent: (cmd: string, args?: Record<string, unknown>, ms?: number) => agent.ask(cmd, args, ms),
      consent: async (ticketId: string, summary: string) => (agree && consent({ ticketId, summary }) === 0 ? { ok: true } : { ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' })
    },
    books,
    engine: { items: async (id: string, nodes: number[]) => engine.items(id, nodes), bin: async (list: unknown) => engine.bin(list) },
    settings: () => ({ keep: [] }),
    awake: (work: () => Promise<unknown>) => work(),
    log: (_: string, m: string, e?: unknown) => say(`okno: ${m} ${e === undefined ? '' : String(e)}`)
  })
  const { view, file } = await scan('N:\\', '0123456789abcdef0123456789abcdef')
  engine.take(view.id, file)
  const nodes = (...paths: string[]): number[] => paths.map((p) => at(view, p))
  const before = tree(DISK, true)

  const put = await bin.put(view.id, nodes('N:\\Filmy', 'N:\\raport.txt'))
  expect(put, JSON.stringify(put)).toMatchObject({ ok: true, value: [{ path: 'N:\\Filmy', id: expect.any(String) }, { path: 'N:\\raport.txt', id: expect.any(String) }] })
  const content = await bin.list()
  if (!content.ok) throw new Error(content.error)
  expect(content.value.gaps).toEqual([])
  expect(content.value.items.map((i) => i.path).sort()).toEqual(['N:\\Filmy', 'N:\\raport.txt'])
  expect(JSON.parse(readFileSync(`${dir}\\net-bins.json`, 'utf8'))).toMatchObject([{ letter: 'N', count: 2, share: SHARE }])
  const back = await bin.restore(content.value.items.map((i) => i.id))
  expect(back, JSON.stringify(back)).toMatchObject({ ok: true })
  expect(tree(DISK, true)).toEqual(before)

  // „Usuń trwale” of what the scan saw: without the consent everything goes back, with it only that goes.
  const [node] = nodes('N:\\zbędne') as [number]
  const row = engine.row(view.id, node)
  agree = false
  const no = await bin.erase(view.id, [node], { files: row.files, bytes: row.alloc })
  expect(no, JSON.stringify(no)).toMatchObject({ ok: false, code: 'zgoda', error: expect.stringContaining('Pliki wróciły na swoje miejsce') })
  expect(tree(DISK, true)).toEqual(before)
  agree = true
  const yes = await bin.erase(view.id, [node], { files: row.files, bytes: row.alloc })
  expect(yes, JSON.stringify(yes)).toMatchObject({ ok: true, value: { removed: { files: 2, bytes: row.alloc, places: 1 }, refused: [] } })
  expect(Object.keys(tree(DISK)).filter((p) => p.startsWith('zbędne'))).toEqual([])
  expect(existsSync(HOLD)).toBe(false)

  // A part that cannot go: the window says so and the rest waits in the quarantine.
  lay({ 'nowe\\1.bin': 10_000, 'nowe\\2.bin': 10_000 })
  const [m] = await measure('N:\\nowe')
  const moved = await bin.putMeasured([wish(m!)], 'Test')
  if (!moved.ok) throw new Error(moved.error)
  const id = moved.value[0]!.id!
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(id)}\\item\\2.bin', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((r) => hold.stdout!.once('data', r))
  const part = await bin.purge([id], { files: m!.files, bytes: m!.bytes })
  hold.kill()
  expect(part, JSON.stringify(part)).toMatchObject({ ok: false, code: 'czesciowo', error: expect.stringMatching(/usunięto trwale: 1\splik/) })
  expect(await bin.list()).toMatchObject({ ok: true, value: { items: [{ id, partial: true, files: 1 }] } })
  // A service that cannot be asked: nothing has gone, and the window does not say that it does not know.
  await sleep(500)
  const rest = await weigh(id)
  const journal = books.entries().map((e) => `${e.what} ${e.path} ${e.ok}`)
  expect(journal[0]).toBe('usuniecie N:\\nowe false')
  expect(journal).toContain('przywrocenie N:\\Filmy true')
  expect(journal).toContain('usuniecie N:\\zbędne true')
  expect(await bin.purge([id], { files: rest.files, bytes: rest.bytes })).toMatchObject({ ok: true })
  expect(existsSync(HOLD)).toBe(false)
  bin.dispose()
})

/** The program itself with the real agent and service. Windows' consent is given by the account of CI, as in every test here. */
test('sieć: pełna droga w prawdziwym oknie: skan, kwarantanna, powrót i trwałe usunięcie za zgodą', async () => {
  lay({ ...FILM, 'raport.txt': 'Raport' })
  const before = tree(DISK, true)
  const [film] = await measure('N:\\Filmy')
  const size = `4 pliki, ${formatSize(film!.bytes)}`
  if (!existsSync('out/main/index.js')) {
    const built = run(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build'])
    if (built.code !== 0) throw new Error(`okno: ${built.code} ${built.out}`)
  }
  const { app, page, errors } = await launch({ env: { RS_AGENT_PATH: exe('helper-test', 'rs-agent') } })
  const dialog = page.getByTestId('remove-dialog')
  const lying = page.getByTestId('bin-table').getByTestId('table-row')
  const folder = page.getByTestId('folders-table').getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText('Filmy', { exact: true }) })
  try {
    await page.getByTestId('nav-disk').click()
    await page.getByTestId('disk-N').getByTestId('scan-start').click()
    await expect(page.getByTestId('scan-state')).toHaveText('✓ Skan pełny', { timeout: 120_000 })
    await expect(page.getByTestId('own-share')).toBeVisible()

    await folder.click()
    await expect(page.getByTestId('detail-path')).toHaveText('N:\\Filmy')
    await page.getByTestId('detail-remove').click()
    await dialog.getByTestId('remove-move').click()
    await expect(folder).toContainText('w kwarantannie')
    expect(Object.keys(tree(DISK))).toEqual(['raport.txt'])
    expect(readdirSync(HOLD)).toHaveLength(1)

    await page.getByTestId('nav-quarantine').click()
    await expect(page.getByTestId('bin-sum')).toHaveText(`W kwarantannie: 1 pozycja, ${size}.`)
    await expect(page.getByTestId('bin-gaps')).toHaveCount(0)
    await lying.click()
    await page.getByTestId('row-restore').click()
    await expect(page.getByTestId('bin-empty')).toBeVisible()
    // The same files, not copies of them.
    expect(tree(DISK, true)).toEqual(before)
    expect(existsSync(HOLD)).toBe(false)

    // Again, from the same scan, and this time for good.
    await page.getByTestId('nav-disk').click()
    await expect(folder).not.toContainText('w kwarantannie')
    await folder.click()
    await page.getByTestId('detail-remove').click()
    await dialog.getByTestId('remove-move').click()
    await expect(folder).toContainText('w kwarantannie')
    await page.getByTestId('nav-quarantine').click()
    await lying.click()
    await page.getByTestId('row-purge').click()
    await expect(page.getByTestId('purge-consent')).toHaveText('Tego nie da się cofnąć. Windows zapyta o zgodę.')
    expect(readdirSync(HOLD)).toHaveLength(1)
    await page.getByTestId('purge-confirm').click()
    await expect(page.getByTestId('toast').last()).toContainText(`Usunięto trwale: ${size}.`, { timeout: 120_000 })
    await expect(page.getByTestId('bin-empty')).toBeVisible()
    expect(Object.keys(tree(DISK))).toEqual(['raport.txt'])
    expect(existsSync(HOLD)).toBe(false)

    await page.getByTestId('nav-disk').click()
    await expect(folder).toContainText('usunięte')
    await page.getByTestId('nav-quarantine').click()
    await page.getByRole('radio', { name: 'Dziennik' }).click()
    await expect(page.getByTestId('journal-table').getByTestId('table-row')).toHaveCount(4)
    expect(errors).toEqual([])
  } catch (e) {
    await page.screenshot({ path: test.info().outputPath('okno.png') }).catch(() => undefined)
    throw e
  } finally {
    await app.close()
  }
})

// ------------------------------------------------------------------ a disk of this computer

// The last one: it ends with the helper uninstalled.
test('sieć: udział całego dysku tego komputera: kwarantanna usługi i ta z sieci leżą obok siebie', async () => {
  for (const f of readdirSync(PLACE)) if (!f.startsWith('$')) rmSync(raw(`${PLACE}\\${f}`), { recursive: true, force: true })
  share('rs-miejsce', PLACE)
  connect('P', '\\\\localhost\\rs-miejsce')
  lay({ 'z sieci.txt': 'sieć', 'stąd.txt': 'stąd', 'potem.txt': 'potem' }, PLACE)
  const before = tree(PLACE, true)
  const local = async (name: string): Promise<string> => {
    const [m] = await measure(`${PLACE}\\${name}`)
    const r = await agent.service('q.put', { items: [{ path: m!.path, record: m!.record, seq: m!.seq, bytes: m!.bytes, files: m!.files, stamp: m!.stamp }], reason: 'Test', keep: [] })
    const [one] = r.results as PutResult[]
    expect(one!.id, JSON.stringify(r)).toEqual(expect.any(String))
    return one!.id!
  }
  // „Nie ruszać” and the programs of this computer are known by their ordinary paths.
  const [marked] = await measure('P:\\potem.txt')
  for (const keep of [PLACE, `${PLACE}\\potem.txt`]) expect(await putAs([wish(marked!)], [keep]), keep).toEqual([{ path: 'P:\\potem.txt', code: 'odmowa', error: expect.stringMatching(new RegExp(`nie ruszać.*${keep.replaceAll('\\', '\\\\')}$`)) }])
  // What the share does not show, the service knows by the ordinary path: a repository above the folder that is shared.
  const volumes = (await good('volumes')).volumes as { letter: string; own?: boolean; ownFolder?: string | null }[]
  expect(volumes.find((v) => v.letter === 'P')).toMatchObject({ own: true, ownFolder: PLACE })
  expect(volumes.find((v) => v.letter === 'C')).not.toHaveProperty('ownFolder')
  lay({ 'kod\\.git\\HEAD': 'ref', 'kod\\src\\głębiej\\a.ts': 'a' }, PLACE)
  share('rs-drugi', `${PLACE}\\kod\\src`)
  connect('M', '\\\\localhost\\rs-drugi\\głębiej')
  expect(((await good('volumes')).volumes as typeof volumes).find((v) => v.letter === 'M')).toMatchObject({ ownFolder: `${PLACE}\\kod\\src\\głębiej` })
  const [code] = await measure('M:\\a.ts')
  expect((await good('files.measure', { paths: ['M:\\a.ts'], leaving: true })).items).toMatchObject([{ code: 'odmowa', error: expect.stringContaining('repozytori') }])
  expect(await putAs([wish(code!)])).toMatchObject([{ code: 'odmowa', error: expect.stringContaining('repozytori') }])
  disconnect('M')
  unshare('rs-drugi')
  rmSync(`${PLACE}\\kod`, { recursive: true })
  // In both orders: the service comes to a disk where the other one is, and the other way round.
  const [far] = (await put('P:\\z sieci.txt')) as [string]
  const here = await local('stąd.txt')
  const [late] = (await put('P:\\potem.txt')) as [string]
  const kept = async (): Promise<string[]> => ((await agent.service('q.list', { offset: 0 })).items as QuarantineItem[]).map((i) => i.id)
  expect(await kept()).toEqual([here])
  const p = await page()
  expect([p.items.map((i) => i.id).sort(), p.gaps]).toEqual([[far, late].sort(), []])
  expect(readdirSync(PLACE).filter((f) => f.startsWith('$')).sort()).toEqual([FOLDER, '$RegulatedSpace.Quarantine Test'].sort())
  // What lies in either is nobody's to move once more.
  const inside = `${PLACE}\\${FOLDER}\\${far.slice(5)}\\item`
  expect((await good('files.measure', { paths: [`P:\\${FOLDER}`, 'P:\\$RegulatedSpace.Quarantine Test'], leaving: true })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  expect((await agent.service('q.put', { items: [{ path: inside, record: Number(lstatSync(inside, { bigint: true }).ino & 0xffffffffffffn), seq: Number(lstatSync(inside, { bigint: true }).ino >> 48n), bytes: 0, files: 1 }], reason: 'Test', keep: [] })).results).toMatchObject([{ code: 'odmowa' }])

  const uninstall = (): Ran => run(exe('helper-test', 'rs-setup'), ['remove'])
  expect((await agent.service('q.restore', { ids: [here] })).results).toMatchObject([{ id: here, path: `${PLACE}\\stąd.txt` }])
  const metas = [far, late].map((i) => `${PLACE}\\${FOLDER}\\${i.slice(5)}\\meta.json`)
  const own = metas.map((f) => readFileSync(f, 'utf8'))
  // Things of the account the helper serves: without it nobody could remove them any more, so it stays and says where they are.
  writeFileSync(metas[1]!, own[1]!.replace(me, owner.sid))
  expect(uninstall().code).toBe(53)
  expect(service(TEST).exists).toBe(true)
  // Those of others, perhaps on other computers, have programs of their own.
  writeFileSync(metas[1]!, own[1]!)
  await agent.close()
  expect(uninstall().code).toBe(0)
  expect(service(TEST).exists).toBe(false)
  // The things of the share need no service to come back.
  await fresh()
  expect((await restore(far, late)).map((r) => r.path)).toEqual(['P:\\z sieci.txt', 'P:\\potem.txt'])
  expect(tree(PLACE, true)).toEqual(before)
  expect(readdirSync(PLACE).filter((f) => f.startsWith('$'))).toEqual([])
  disconnect('P')
  unshare('rs-miejsce')
})
