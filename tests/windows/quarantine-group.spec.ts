/**
 * Many plain files at once on a real Windows (docs/kontrakty.md 6, D60): one description for all of them, and still everything that
 * holds for a single thing. On a disk of its own, as quarantine.spec.ts. Windows CI only.
 */
import { spawn } from 'node:child_process'
import { appendFileSync, closeSync, copyFileSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statfsSync, statSync, symlinkSync, writeFileSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { JournalEntry, PutResult, QuarantineItem, RestoreResult } from '../../src/shared/quarantine'
import { ADMIN, attach, buildTool, detach, diskpart, purge, purgeBeside, snap, type Purging, type TicketLine } from './quarantine-tools'
import { PLACE, Pipe, REAL, TEST, agentAs, exe, makeAccount, prepare, ps, psAs, run, sddl, service, sleep, startService, stopService, type Account, type Line } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const DRIVE = 'T:\\'
const DISK = 'D:\\rs-grupa.vhdx'
const STORE = '$RegulatedSpace.Quarantine Test'
const HOLD = `${DRIVE}${STORE}`
const POINT = `${TEST.data}\\test-point.json`
const LONG = 5 * 60_000

let owner: Account
let pipe: Pipe

/** The process that pipe leads to. */
let served = 0
/** The test helper with this place of the test, running, and an open pipe to it. */
async function ready(place = DRIVE): Promise<void> {
  rmSync(POINT, { force: true })
  rmSync(`${POINT}.here`, { force: true })
  const config = `${TEST.data}\\config.json`
  let changed = !pipe
  if (!service(TEST).exists || !existsSync(config) || (JSON.parse(readFileSync(config, 'utf8')) as { testRoot: string }).testRoot !== place) {
    pipe?.close()
    changed = true
    await stopService(TEST)
    const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', place, '--test-owner', owner.sid])
    if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  }
  const { pid } = await startService(TEST)
  // Node learns that a pipe was closed only when it waits for something, and on a quick machine nothing since the end of the last service did.
  if (changed || pipe.closed || pid !== served) pipe = await Pipe.open(TEST)
  served = pid
}

test.beforeAll(async () => {
  prepare()
  buildTool()
  owner = makeAccount('rs-wlasciciel')
  // His first sign-in makes his folder.
  psAs(owner, `Say 'jestem'`)
  attach(DISK, 'T', 'ntfs')
  run('fsutil.exe', ['8dot3name', 'set', 'T:', '0'])
  await ready()
})

test.afterAll(async () => {
  pipe?.close()
  mkdirSync('wyniki', { recursive: true })
  for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\grupa-${test.info().workerIndex}-${f}`)
  await stopService(TEST)
  // A failed test may have left things in the quarantine, and with them the helper would stay. Without its disk they are gone.
  detach(DISK)
  for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) run(exe(build, 'rs-setup'), ['remove'])
})

test.beforeEach(async () => {
  await ready()
})

// ------------------------------------------------------------------ the commands

interface Measured {
  path: string
  record: number
  seq: number
  bytes: number
  files: number
  stamp?: string
  code?: string
}
type Wish = Record<string, unknown> & { path: string }

async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  const r = await pipe.ask(cmd, args, LONG)
  expect(r, JSON.stringify(r).slice(0, 2000)).toMatchObject({ ok: true })
  return r
}
/** As many at once as one question may have. */
async function measure(paths: string[]): Promise<Measured[]> {
  const all: Measured[] = []
  for (let i = 0; i < paths.length; i += 200) all.push(...((await good('files.measure', { paths: paths.slice(i, i + 200) })).items as Measured[]))
  return all
}
/** What the window sends of each: its number, its size and the mark of how it is now. */
async function wishes(paths: string[]): Promise<Wish[]> {
  const items = await measure(paths)
  expect(items.filter((i) => i.code)).toEqual([])
  return items.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, stamp }))
}
const putAs = async (items: Wish[], keep: string[] = []): Promise<PutResult[]> => (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
/** Every one has to succeed. */
async function put(paths: string[]): Promise<string[]> {
  const results = await putAs(await wishes(paths))
  expect(results.filter((r) => !r.id || r.error)).toEqual([])
  return results.map((r) => r.id!)
}
const restore = async (ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
async function back(ids: string[]): Promise<void> {
  if (!ids.length) return
  expect((await restore(ids)).filter((r) => r.error)).toEqual([])
}
interface Page {
  items: QuarantineItem[]
  total: number
  gaps: string[]
}
/** All of it: an answer holds a few hundred. */
async function list(): Promise<Page> {
  const all = (await good('q.list', { offset: 0 })) as unknown as Page
  while (all.items.length < all.total) {
    const next = (await good('q.list', { offset: all.items.length })) as unknown as Page
    expect(next.items.length).toBeGreaterThan(0)
    all.items.push(...next.items)
  }
  return all
}
const journal = async (): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit: 2000 })).entries as JournalEntry[]
interface JournalLine {
  what: string
  item?: string
  ok: boolean
}
const JOURNAL = `${TEST.data}\\journal\\operations.jsonl`
/** None yet, when nothing was ever moved. */
const journalLines = (): JournalLine[] => (existsSync(JOURNAL) ? readFileSync(JOURNAL, 'utf8') : '').split('\n').filter(Boolean).map((l) => JSON.parse(l) as JournalLine)
/** What was written down about these, in order. */
const told = (ids: string[]): string[][] => {
  const lines = journalLines()
  return ids.map((id) => lines.filter((l) => l.item === id).map((l) => l.what))
}

const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!
type Ticket = Line & { ticketId: string; summary: string; paths: string[]; ids: string[] }
/** For a removal for good; every one of these may go. */
async function ticket(ids: string[]): Promise<TicketLine> {
  const t = await good('q.ticket', { ids })
  expect(t.left).toEqual([])
  return t as unknown as TicketLine
}
const purging = async (t: TicketLine): Promise<Purging> => (await good('q.purging', { ticketId: t.ticketId })) as unknown as Purging
/** The consent of Windows itself, as the window has it asked for. */
function consented(t: Ticket): Ticket {
  expect(t, JSON.stringify(t).slice(0, 2000)).toMatchObject({ ok: true })
  expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code).toBe(0)
  return t
}
const allowed = async (paths: string[]): Promise<Ticket> => consented(asOwner('q.allow', { items: await wishes(paths), reason: 'Test', keep: [] }) as Ticket)

// ------------------------------------------------------------------ the files

/** A fresh folder on the test disk. */
function fresh(name: string, rights = ''): string {
  const path = DRIVE + name
  rmSync(path, { recursive: true, force: true })
  mkdirSync(path, { recursive: true })
  if (rights) ps(`icacls '${path}' /inheritance:r /grant ${rights} | Out-Null`)
  return path
}
/** As Program Files: the account reads what is there and writes nothing. */
const programFiles = (name: string): string => fresh(name, `'*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX'`)
function files(dir: string, count: number, text = 'plik', folders = 1): string[] {
  const all: string[] = []
  for (let i = 0; i < count; i++) {
    const at = folders > 1 ? `${dir}\\f${i % folders}` : dir
    if (i < folders) mkdirSync(at, { recursive: true })
    all.push(`${at}\\${text} ${i}.txt`)
    writeFileSync(all[i]!, `${text} ${i}`)
  }
  return all
}
/** Another program opens this file and lets nobody write to it or take it away, until the returned function is called. */
async function taken(path: string): Promise<() => Promise<void>> {
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; $s = [IO.File]::Open('${path}', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  const over = new Promise<void>((go) => hold.once('exit', () => go()))
  await Promise.race([new Promise((go) => hold.stdout.once('data', go)), over.then(() => Promise.reject(new Error(`nie dało się otworzyć: ${path}`)))])
  return async () => {
    hold.kill()
    await over
  }
}
const textOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1, -4)
/** The entries on the disk; of a group its own folder. */
const held = (hold = HOLD): string[] => (existsSync(hold) ? readdirSync(hold) : [])
const groups = (hold = HOLD): string[] => held(hold).filter((n) => n.endsWith('0000') && existsSync(`${hold}\\${n}\\stan.jsonl`))
const groupOf = (id: string): string => `${id.slice(0, 28)}0000`
/** It has an entry of its own. */
const alone = (id: string): boolean => existsSync(`${HOLD}\\${id}`)
/** Where the thing itself lies, in a group or alone. */
const itemOf = (id: string): string => (alone(id) ? `${HOLD}\\${id}\\item` : `${HOLD}\\${groupOf(id)}\\item\\${(parseInt(id.slice(28), 16) - 1).toString(16).padStart(4, '0')}`)
/** A service that was ended a moment ago holds its files until Windows has cleared it away. */
function textIn(path: string): string {
  for (const end = Date.now() + 10_000; ; )
    try {
      return readFileSync(path, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EBUSY' || Date.now() > end) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
}
function textsBelow(path: string): string[] {
  if (!existsSync(path)) return []
  if (!statSync(path).isDirectory()) return [textIn(path)]
  return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
}
/** Every file is there exactly once, in its place or in the quarantine. */
function once(paths: string[], why: string): void {
  const kept = held().flatMap((n) => textsBelow(`${HOLD}\\${n}\\item`))
  const there = [...new Set(paths.map((p) => dirname(p)))].flatMap((d) => (existsSync(d) ? readdirSync(d).map((n) => textIn(`${d}\\${n}`)) : []))
  expect([...there, ...kept].sort(), why).toEqual(paths.map(textOf).sort())
}
async function waitHere(): Promise<void> {
  for (const end = Date.now() + 60_000; !existsSync(`${POINT}.here`); await sleep(5)) if (Date.now() > end) throw new Error('usługa nie stanęła')
}
/** The next operation waits at this point until `goOn`, however slow the machine is. */
function stopAt(point: string, more: object = {}): void {
  rmSync(`${POINT}.here`, { force: true })
  writeFileSync(POINT, JSON.stringify({ pause: point, ...more, held: true, ms: 120_000 }))
}
const goOn = (): void => rmSync(`${POINT}.here`)
/** An operation of the account, and what somebody else does while the service waits at this point of it. */
async function meanwhile(point: string, more: object, what: string, work: () => PutResult[]): Promise<{ results: PutResult[]; said: string }> {
  stopAt(point, more)
  const beside = spawn('powershell.exe', ['-NoProfile', '-Command', `while (-not (Test-Path '${POINT}.here')) { Start-Sleep -Milliseconds 20 }; try { ${what} } finally { Remove-Item -LiteralPath '${POINT}.here' }`], { stdio: ['ignore', 'pipe', 'inherit'] })
  let said = ''
  beside.stdout.setEncoding('utf8').on('data', (t: string) => (said += t))
  const end = new Promise((go) => beside.once('exit', go))
  const results = work()
  await end
  await ready()
  return { results, said: said.trim() }
}
/** Who may do what, whether by its own rights or by those of the folder. */
const rightsOf = (path: string): string => sddl(path).replace(/D:P?/, 'D:').replace(/\(A;\w*;/g, '(A;;')
/** Without the mark of the service that holds the folder. */
const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => !n.startsWith('uzywany-'))
/** An operation about nothing: what the last one left behind is put in order first. */
const tidied = async (): Promise<void> => void (await restore(['0'.repeat(32)]))
const nothing = async (): Promise<void> => {
  expect(held()).toEqual([])
  expect((await list()).total).toBe(0)
  expect(seals()).toEqual([])
}

// ------------------------------------------------------------------ there and back

test('300 plików leży w kwarantannie razem i wraca takie same: numer, daty, strumienie, prawa, atrybuty, krótkie nazwy', async () => {
  const dir = fresh('Wiele')
  const paths = files(dir, 300, 'dokument', 7)
  paths.push(`${dir}\\f0\\${'długa nazwa '.repeat(18)}.txt`, `${dir}\\f0\\.ukryta`, `${dir}\\f0\\a b.c`)
  for (const p of paths.slice(300)) writeFileSync(p, textOf(p))
  writeFileSync(`${paths[3]}:drugi`, Buffer.alloc(70_000, 1))
  writeFileSync(paths[4]!, Buffer.alloc(300_000, 2))
  writeFileSync(paths[5]!, '')
  ps(`
    icacls '${paths[1]}' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
    icacls '${paths[2]}' /setowner '*${owner.sid}' | Out-Null
    attrib +R '${paths[6]}'; attrib +H +S '${paths[7]}'; attrib -A '${paths[8]}'
    compact /c '${paths[4]}' | Out-Null
    $i = Get-Item -LiteralPath '${paths[9]}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  // Of a folder Windows changes the date when something leaves it.
  const now = (): string[] => snap(dir).filter((l) => !/^\.(\\f\d)? \|/.test(l))
  const before = now()
  expect(before).toHaveLength(303)
  expect(before.filter((l) => /DOKUME~\d/.test(l)).length).toBeGreaterThan(20)
  const items = await wishes(paths)

  const ids = (await putAs(items)).map((r) => r.id!)
  expect(readdirSync(`${dir}\\f0`)).toEqual([])
  const [group, ...more] = held()
  expect(more).toEqual([])
  expect(new Set(ids.map(groupOf))).toEqual(new Set([group]))
  expect(new Set(ids).size).toBe(303)
  // One description for all of them and nothing of its own for any.
  expect(readdirSync(`${HOLD}\\${group}`).sort()).toEqual(['item', 'meta.json', 'meta.kopia.json', 'stan.jsonl'])
  expect(readdirSync(`${HOLD}\\${group}\\item`)).toHaveLength(303)
  expect(readFileSync(`${HOLD}\\${group}\\meta.kopia.json`)).toEqual(readFileSync(`${HOLD}\\${group}\\meta.json`))
  expect(seals()).toEqual([`${group}.json`])
  // Only Windows and administrators.
  for (const f of ['', '\\meta.json', '\\meta.kopia.json', '\\stan.jsonl', '\\item']) expect(rightsOf(`${HOLD}\\${group}${f}`), f).toBe('O:SYG:SYD:(A;;FA;;;SY)(A;;FA;;;BA)')

  const page = await list()
  expect(page).toMatchObject({ total: 303, gaps: [] })
  const byPath = new Map(page.items.map((i) => [i.path, i]))
  for (const [i, w] of items.entries()) expect(byPath.get(w.path), w.path).toMatchObject({ id: ids[i], dir: false, files: 1, bytes: w.bytes, reason: 'Test', expired: false })
  const entries = (await journal()).filter((e) => e.what === 'przeniesienie' && paths.includes(e.path!))
  expect(entries).toHaveLength(303)
  for (const e of entries) expect(e, e.path!).toMatchObject({ ok: true, item: byPath.get(e.path!)!.id, undo: { id: byPath.get(e.path!)!.id }, files: 1, bytes: byPath.get(e.path!)!.bytes })

  // Some of them alone, and then the rest.
  await back([ids[4]!, ids[250]!])
  expect((await list()).total).toBe(301)
  expect((await restore([ids[4]!]))[0]).toMatchObject({ id: ids[4], code: 'brak' })
  expect((await restore(ids.filter((id) => id !== ids[4] && id !== ids[250]))).filter((r) => r.error)).toEqual([])
  expect(now()).toEqual(before)
  await nothing()
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie', 'przywrocenie']))
})

test('mniej niż dziesięć plików, foldery i pliki z kilkoma nazwami idą osobno, a reszta z tego samego polecenia razem', async () => {
  const dir = fresh('Mieszane')
  const few = files(`${dir}`, 9, 'mało')
  const lone = await put(few)
  expect(groups()).toEqual([])
  expect(held()).toHaveLength(9)

  const many = files(`${dir}\\razem`, 12, 'razem')
  mkdirSync(`${dir}\\folder`)
  writeFileSync(`${dir}\\folder\\w środku.txt`, 'w środku')
  writeFileSync(`${dir}\\dwie.txt`, 'dwie')
  linkSync(`${dir}\\dwie.txt`, `${dir}\\druga.txt`)
  const ids = await put([`${dir}\\folder`, ...many, `${dir}\\dwie.txt`])
  expect(groups()).toHaveLength(1)
  expect(ids.map(alone)).toEqual([true, ...many.map(() => false), true])
  expect((await list()).total).toBe(9 + 14)
  await back([...ids, ...lone])
  expect(textsBelow(dir).sort()).toEqual([...few.map(textOf), ...many.map(textOf), 'w środku', 'dwie', 'dwie'].sort())
  await nothing()
})

test('foldery, których już nie ma, powstają na nowo ze swoimi prawami, a zajęta nazwa nie jest nadpisywana', async () => {
  const dir = fresh('Powroty')
  const paths = files(`${dir}\\a\\b`, 12, 'x', 3)
  ps(`icacls '${dir}\\a\\b' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  const rights = [`${dir}\\a`, `${dir}\\a\\b`, `${dir}\\a\\b\\f1`].map(sddl)
  const ids = await put(paths)
  rmSync(`${dir}\\a`, { recursive: true })
  mkdirSync(`${dir}\\a\\b\\f0`, { recursive: true })
  for (const t of ['nowy', 'nowy drugi']) writeFileSync(`${dir}\\a\\b\\f0\\x 0${t === 'nowy' ? '' : ' (przywrócone)'}.txt`, t)
  rmSync(`${dir}\\a\\b\\f1`, { recursive: true, force: true })
  const results = await restore(ids)
  expect(results.map((r) => r.path)).toEqual(paths.map((p, i) => (i === 0 ? `${dir}\\a\\b\\f0\\x 0 (przywrócone 2).txt` : p)))
  expect(textsBelow(dir).sort()).toEqual([...paths.map(textOf), 'nowy', 'nowy drugi'].sort())
  expect(sddl(`${dir}\\a\\b\\f1`)).toBe(rights[2])
  const entry = (await journal()).find((e) => e.what === 'przywrocenie' && e.path === results[0]!.path)
  expect(entry).toMatchObject({ ok: true, files: 1 })
  await nothing()
})

test('1000 plików, każdy w swoim folderze: foldery są trzymane tylko w trakcie, a potem usługa oddaje wszystkie uchwyty', async () => {
  test.setTimeout(5 * 60_000)
  const dir = fresh('Tysiąc folderów')
  const warm = files(`${dir}\\najpierw`, 12)
  await back(await put(warm))
  const paths = files(dir, 1000, 'plik', 1000)
  const { pid } = await good('hello')
  const open = (): number => Number(ps(`(Get-Process -Id ${pid as number}).HandleCount`))
  const items = await wishes(paths)
  const before = open()
  /** What it holds in the middle of a command. */
  const during = async <T>(point: string, work: () => Promise<T>): Promise<[number, T]> => {
    stopAt(point)
    const asked = work()
    await waitHere()
    const held = open()
    goOn()
    const r = await asked
    rmSync(POINT, { force: true })
    return [held, r]
  }
  const [there, moved] = await during('group.claimed', () => putAs(items))
  expect(moved.filter((r) => r.error)).toEqual([])
  expect(groups()).toHaveLength(1)
  const [again, returned] = await during('group.back.mark', () => restore(moved.map((r) => r.id!)))
  expect(returned.filter((r) => r.error)).toEqual([])
  const after = open()
  console.log(`uchwyty usługi: ${before} przed, ${there} i ${again} w trakcie, ${after} po`)
  // A file and its folder each, and not one more of any kind.
  // Counted from the quiet after it: what earlier commands left is still open at first, until .NET gets to it.
  for (const n of [there, again]) expect(n - after).toBeLessThan(2100)
  for (const n of [there, again]) expect(n - after).toBeGreaterThan(1900)
  expect(after - before).toBeLessThan(50)
  once([...paths], 'po powrocie')
  await nothing()
})

// ------------------------------------------------------------------ each of them is checked

test('w środku wielu plików odmowa jest tylko dla tego, którego dotyczy, i taka sama jak dla pojedynczego', async () => {
  const dir = fresh('Odmowy')
  ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  const plain = files(`${dir}\\zwykłe`, 15, 'zwykły')
  const [kept] = files(`${dir}\\nie ruszać`, 1, 'zostaje')
  // Two in each: what was found out about a folder holds for the next one in it.
  const code = files(`${dir}\\projekt\\src`, 2, 'kod')
  mkdirSync(`${dir}\\projekt\\.git`)
  const synced = files(`${dir}\\chmura`, 2, 'z chmury')
  mkdirSync(`${dir}\\chmura\\.stfolder`)
  const [foreign, alike, changed, other, gone, busy, grown] = files(dir, 7, 'inny')
  ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*${owner.sid}:RX' | Out-Null
    foreach ($f in '${foreign}', '${alike}') { icacls $f /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null }
    foreach ($f in '${[changed, other, gone, busy, grown].join("', '")}') { icacls $f /grant '*${owner.sid}:M' | Out-Null }`)
  const odd = [kept!, ...code, ...synced, foreign!, alike!, changed!, other!, gone!, busy!, grown!]
  const measured = await measure([...plain, ...odd])
  const items = measured.map(({ path, record, seq, bytes, files: n, stamp }, i): Wish => {
    // The repository and the folder of a cloud are refused already when they are measured; the service must not rely on that.
    const { ino } = statSync(path, { bigint: true })
    return measured[i]!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 1 } : { path, record, seq, bytes, files: n, stamp }
  })
  // The same length at another time, another file under the same name, none at all, and more than there was.
  writeFileSync(changed!, textOf(changed!).replace('inny', 'INNY'))
  rmSync(other!)
  writeFileSync(other!, textOf(other!))
  rmSync(gone!)
  writeFileSync(grown!, Buffer.alloc(50_000, 1))
  const order = [items[0]!, ...items.slice(15, 20), ...items.slice(1, 15), ...items.slice(20)]
  const hold = openSync(busy!, 'r')
  let together: PutResult[], single: PutResult[]
  const asked = (what: Wish[]): PutResult[] => asOwner('q.put', { items: what, reason: 'Test', keep: [`${dir}\\nie ruszać`] }).results as PutResult[]
  try {
    single = items.slice(15).map((w) => asked([w])[0]!)
    together = asked(order)
  } finally {
    closeSync(hold)
  }
  const at = (path: string): PutResult => together.find((r) => r.path === path)!
  expect(together.map((r) => r.path)).toEqual(order.map((w) => w.path))
  expect(odd.map(at)).toEqual(single)
  expect(single.map((r) => r.code)).toEqual(['odmowa', 'odmowa', 'odmowa', 'odmowa', 'odmowa', 'uprawnienia', 'uprawnienia', 'zmienione', 'zmienione', 'brak', 'uzywane', 'zmienione'])
  expect(plain.filter((p) => !at(p).id)).toEqual([])
  expect(new Set(plain.map((p) => groupOf(at(p).id!))).size).toBe(1)
  expect(held()).toEqual(groups())
  for (const p of odd.filter((x) => x !== gone)) expect(existsSync(p), p).toBe(true)
  await back(plain.map((p) => at(p).id!))
  await nothing()
})

test('prawo do pliku jest pytane także wtedy, gdy nikt inny już go nie zmieni, a cudzego pliku nikt przez to nie trzyma', async () => {
  const dir = fresh('Prawa w trakcie')
  const paths = files(dir, 14)
  const mine = (allow: string, ...some: string[]): void => void ps(`foreach ($f in '${some.join("', '")}') { icacls $f /inheritance:r /grant:r '*S-1-5-32-544:F' '*${owner.sid}:${allow}' | Out-Null }`)
  ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*${owner.sid}:RX' | Out-Null`)
  mine('M', ...paths)
  mine('R', paths[1]!)
  const during = async (point: string, more: object, what: string, stamps = true): Promise<{ results: PutResult[]; said: string }> => {
    const items = (await wishes(paths.filter((p) => existsSync(p)))).map(({ stamp, ...i }) => (stamps ? { ...i, stamp } : i))
    return meanwhile(point, more, what, () => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[])
  }
  const open = (path: string): string => `try { [IO.File]::Open('${path}', 'Open', 'ReadWrite', 'None').Dispose(); 'wolny' } catch { 'zajęty'.Substring(0, 3) }`
  const first = await during('group.claimed', {}, `${open(paths[1]!)}; ${open(paths[2]!)}`)
  expect(first.said.split(/\s+/)).toEqual(['wolny', 'zaj'])
  expect(first.results.filter((r) => r.error)).toMatchObject([{ path: paths[1], code: 'uprawnienia' }])
  await back(first.results.filter((r) => r.id).map((r) => r.id!))
  // Nor for a moment: it does not come to its claim, so at the third one that does, the two before are held already.
  const moment = await during('group.claim', { after: 2 }, `${open(paths[2]!)}; ${open(paths[3]!)}`)
  expect(moment.said.split(/\s+/)).toEqual(['zaj', 'wolny'])
  await back(moment.results.filter((r) => r.id).map((r) => r.id!))
  // The eighth one of them: its rights change after the first look at them. Without its mark nothing else would tell.
  const second = await during('group.claim', { after: 6 }, `icacls '${paths[7]}' /inheritance:r /grant:r '*S-1-5-32-544:F' '*${owner.sid}:R'`, false)
  expect(second.results.filter((r) => r.error)).toMatchObject([1, 7].map((i) => ({ path: paths[i], code: 'uprawnienia' })))
  expect(groups()).toHaveLength(1)
  await back(second.results.filter((r) => r.id).map((r) => r.id!))
  once(paths, 'po powrocie')
  await nothing()
})

test('pliki otwarte w programie nie zatrzymują pozostałych, a zwolniony w porę idzie po nich', async () => {
  const dir = fresh('Otwarte razem')
  const paths = files(dir, 40)
  const items = await wishes(paths)
  const holds = [openSync(paths[3]!, 'r'), openSync(paths[20]!, 'r')]
  stopAt('group.journal')
  const asked = putAs(items)
  await waitHere()
  // All the others are there before anybody is waited for.
  expect(groups()).toHaveLength(1)
  expect(readdirSync(dir).sort()).toEqual(['plik 20.txt', 'plik 3.txt'])
  closeSync(holds[0]!)
  goOn()
  const results = await asked
  closeSync(holds[1]!)
  expect(results.filter((r) => r.error)).toMatchObject([{ path: paths[20], code: 'uzywane' }])
  expect(alone(results[3]!.id!)).toBe(true)
  // And on the way back: it need not be closed, because nobody else has written to it.
  const kept = results.filter((r) => r.id)
  const reading = openSync(itemOf(kept[7]!.id!), 'r')
  await back(kept.map((r) => r.id!))
  closeSync(reading)
  once(paths, 'po powrocie')
  await nothing()
})

test('powrót, którego dziennik nie przyjął, jest w nim później: grupa nie znika z ostatnią rzeczą, która wróciła po innych', async () => {
  const paths = files(fresh('Bez wierszy powrotu'), 20), ids = await put(paths)
  const release = await taken(itemOf(ids[7]!))
  // The line of the first fails, and then the service waits before the one in use, which goes alone once it is free.
  stopAt('group.back.done', { fail: 'journal.restored', passes: 0 })
  const asked = restore(ids)
  await waitHere()
  await release()
  goOn()
  expect((await asked).filter((r) => r.error)).toEqual([])
  await ready()
  once(paths, 'po powrocie')
  expect(told(ids)).toEqual(ids.map((_, i) => (i === 7 ? ['przeniesienie', 'przywrocenie'] : ['przeniesienie'])))
  await tidied()
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie', 'przywrocenie']))
  await nothing()
})

test('od zajęcia do zmiany nazw nikt nie podmieni pliku ani folderu nad nim, a zmieniony tuż przedtem zostaje sam', async () => {
  const dir = fresh('Trzymane razem')
  const target = fresh('Cel')
  const paths = files(`${dir}\\a\\b`, 12)
  const items = await wishes(paths)
  stopAt('group.claimed')
  const asked = putAs(items)
  await waitHere()
  for (const what of [paths[5]!, `${dir}\\a\\b`, `${dir}\\a`]) expect(() => renameSync(what, `${what} inny`), what).toThrow(/EPERM|EBUSY|EACCES/)
  expect(() => writeFileSync(paths[5]!, 'podmiana')).toThrow(/EPERM|EBUSY|EACCES/)
  goOn()
  const ids = (await asked).map((r) => r.id!)
  expect(groups()).toHaveLength(1)
  await ready()

  // And back: the folder they go to is a link by now.
  renameSync(`${dir}\\a`, `${dir}\\prawdziwy`)
  symlinkSync(target, `${dir}\\a`, 'junction')
  const refused = await restore(ids)
  expect(new Set(refused.map((r) => r.code))).toEqual(new Set(['odmowa']))
  expect(readdirSync(target)).toEqual([])
  rmSync(`${dir}\\a`)
  renameSync(`${dir}\\prawdziwy`, `${dir}\\a`)
  stopAt('group.back.mark')
  const returning = restore(ids)
  await waitHere()
  for (const what of [`${dir}\\a\\b`, `${dir}\\a`]) expect(() => renameSync(what, `${what} inny`), what).toThrow(/EPERM|EBUSY|EACCES/)
  // The name is taken at the last moment.
  writeFileSync(paths[2]!, 'nowy')
  goOn()
  const results = await returning
  expect(results[2]).toEqual({ id: ids[2], path: `${dir}\\a\\b\\plik 2 (przywrócone).txt` })
  expect(results.filter((r) => r.error)).toEqual([])
  expect(readFileSync(results[2]!.path!, 'utf8')).toBe('plik 2')
  expect(readFileSync(paths[2]!, 'utf8')).toBe('nowy')
  await ready()
  await nothing()
})

test('folder powrotu, który w trakcie stał się dowiązaniem, nie dostaje niczego: rzeczy zostają w kwarantannie', async () => {
  const dir = fresh('Podmieniany')
  const target = fresh('Cel powrotu')
  const paths = files(`${dir}\\pusty`, 12)
  const ids = await put(paths)
  stopAt('group.back.mark')
  const asked = restore(ids)
  await waitHere()
  // An empty folder may be made a link without renaming it, even while somebody holds it.
  const r = ps(`
    Add-Type 'using System; using System.Text; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class J { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] b, int size, IntPtr o, int s, out int got, IntPtr v);
      public static int Make(string path, string target) { byte[] a = Encoding.Unicode.GetBytes("\\\\??\\\\" + target), b = new byte[20 + a.Length]; BitConverter.GetBytes(0xA0000003).CopyTo(b, 0); BitConverter.GetBytes((ushort)(a.Length + 12)).CopyTo(b, 4); BitConverter.GetBytes((ushort)a.Length).CopyTo(b, 10); BitConverter.GetBytes((ushort)(a.Length + 2)).CopyTo(b, 12); a.CopyTo(b, 16); using (SafeFileHandle h = CreateFileW(path, 0x100, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero)) { int n; if (h.IsInvalid) return Marshal.GetLastWin32Error(); return DeviceIoControl(h, 0x900A4, b, b.Length, IntPtr.Zero, 0, out n, IntPtr.Zero) ? 0 : Marshal.GetLastWin32Error(); } } }'
    [J]::Make('${dir}\\pusty', '${target}')`).trim()
  goOn()
  const results = await asked
  await ready()
  console.log(`dowiązanie w trzymanym pustym folderze: ${r}`)
  expect(r).toBe('0')
  // Windows itself puts nothing into what is a link by now.
  for (const x of results) expect(x, x.id).toMatchObject({ code: 'blad', error: expect.stringContaining('Windows nie pozwolił przywrócić tej rzeczy') })
  expect(readdirSync(target)).toEqual([])
  expect((await list()).total).toBe(12)
  run('fsutil.exe', ['reparsepoint', 'delete', `${dir}\\pusty`])
  await back(ids)
  once(paths, 'po powrocie')
  await nothing()
})

test('folder powrotu, którego po przeniesieniu nie dało się sprawdzić, nie dostaje niczego: rzeczy są znowu w kwarantannie', async () => {
  const dir = fresh('Bez sprawdzenia')
  const paths = files(dir, 12), ids = await put(paths)
  writeFileSync(POINT, JSON.stringify({ fail: 'group.back.sure', passes: 0 }))
  const results = await restore(ids)
  rmSync(POINT)
  for (const r of results) expect(r, r.id).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/^Po przywróceniu nie udało się sprawdzić folderu, z którego pochodzi ta rzecz .*więc wróciła do kwarantanny/) })
  expect(readdirSync(dir)).toEqual([])
  expect((await list()).total).toBe(12)
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie']))
  await back(ids)
  once(paths, 'po powrocie')
  await nothing()
})

test('zmieniony zaraz po przeniesieniu wraca sam, z nową treścią, a pozostałe zostają w kwarantannie', async () => {
  const dir = fresh('W ostatniej chwili')
  const paths = files(dir, 12)
  const items = await wishes(paths)
  stopAt('group.moved')
  const asked = putAs(items)
  await waitHere()
  writeFileSync(`${HOLD}\\${groups()[0]}\\item\\0004`, 'plik Z')
  goOn()
  const results = await asked
  await ready()
  expect(results.filter((r) => r.error)).toEqual([{ path: paths[4], code: 'zmienione', error: `W ostatniej chwili coś się tu zmieniło, więc wszystko wróciło na miejsce: ${paths[4]}` }])
  expect(readdirSync(dir)).toEqual(['plik 4.txt'])
  expect(readFileSync(paths[4]!, 'utf8')).toBe('plik Z')
  const ids = results.filter((r) => r.id).map((r) => r.id!)
  expect((await list()).items.map((i) => i.id).sort()).toEqual([...ids].sort())
  await back(ids)
  expect(readdirSync(dir)).toHaveLength(12)
  await nothing()
})

// ------------------------------------------------------------------ things of an administrator

test('rzeczy z miejsca administratora: razem za jedną zgodą w obie strony, a ruszona w kwarantannie nie wraca', async () => {
  const dir = programFiles('Program wiele')
  const paths = files(dir, 30, 'biblioteka')
  const plain = await wishes(paths)
  const refused = asOwner('q.put', { items: plain, reason: 'Test', keep: [] }).results as PutResult[]
  expect(new Set(refused.map((r) => r.code))).toEqual(new Set(['uprawnienia']))
  expect(held()).toEqual([])

  const t = await allowed(paths)
  const moved = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  expect(moved.filter((r) => r.error)).toEqual([])
  expect(groups()).toHaveLength(1)
  const ids = moved.map((r) => r.id!)
  // Without the consent they do not go back either.
  expect(new Set((asOwner('q.restore', { ids }).results as RestoreResult[]).map((r) => r.code))).toEqual(new Set(['uprawnienia']))
  const seal = readFileSync(`${TEST.data}\\seals\\${groupOf(ids[0]!)}.json`, 'utf8').split('\n').filter(Boolean)
  // One line before anything moved and one for each eight.
  expect(seal).toHaveLength(1 + Math.ceil(30 / 8))

  // Read by somebody, written by somebody, and its rights changed.
  readFileSync(itemOf(ids[1]!))
  const agreed = consented(asOwner('q.allowBack', { ids }) as Ticket)
  writeFileSync(itemOf(ids[2]!), 'biblioteka X')
  ps(`icacls '${itemOf(ids[3]!)}' /grant '*${owner.sid}:F' | Out-Null`)
  const results = asOwner('q.restore', { ticketId: agreed.ticketId }).results as RestoreResult[]
  expect(results.filter((r) => r.error).map((r) => r.id)).toEqual([ids[2], ids[3]])
  for (const r of results.slice(2, 4)) expect(r).toMatchObject({ code: 'odmowa', error: expect.stringContaining('Ktoś miał dostęp do tej rzeczy w kwarantannie') })
  expect(readdirSync(dir)).toHaveLength(28)
  // Nor is a consent asked for the next time.
  expect(asOwner('q.allowBack', { ids: [ids[2]] })).toMatchObject({ ok: false, code: 'odmowa' })
  ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  await back([ids[2]!, ids[3]!])
  await nothing()
})

test('rzeczy administratora, na które ktoś patrzy, nie zatrzymują powrotu pozostałych: te są na miejscu od razu', async () => {
  const dir = programFiles('Podglądane'), paths = files(dir, 20, 'biblioteka')
  const t = await allowed(paths)
  const ids = (asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]).map((r) => r.id!)
  const agreed = consented((await good('q.allowBack', { ids })) as Ticket)
  // A handle like this keeps nobody from opening the file, so the service only finds it by asking who uses it.
  const seen = ids.slice(0, 10).map(itemOf)
  const hold = spawn(
    'powershell.exe',
    ['-NoProfile', '-Command', `Add-Type -Namespace Rs -Name File -MemberDefinition '[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr CreateFile(string path, uint access, uint share, IntPtr rights, uint how, uint flags, IntPtr like);'; foreach ($f in '${seen.join("', '")}') { if ([Rs.File]::CreateFile($f, 0x80, 7, 0, 3, 0, 0) -eq -1) { exit 1 } }; 'trzymam'; Start-Sleep 120`],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  )
  const over = new Promise((go) => hold.once('exit', go))
  expect(String(await Promise.race([new Promise((go) => hold.stdout.once('data', go)), over]))).toContain('trzymam')
  const from = Date.now(), asked = good('q.restore', { ticketId: agreed.ticketId })
  // Eight of the ten that are free: an antivirus may be looking at one or two of them just then, and those come after.
  while (readdirSync(dir).length < 8 && Date.now() - from < 30_000) await sleep(5)
  const took = Date.now() - from
  hold.kill()
  await over
  const left = ((await asked).results as RestoreResult[]).filter((r) => r.error)
  console.log(`pozostałe na miejscu po ${took} ms, trzymane dalej: ${left.length}`)
  // If the ten were waited for first, each would take nine times a tenth of a second, on the fastest machine too.
  expect(took).toBeLessThan(8500)
  // Those that were asked for before the holder had gone.
  for (const r of left) expect(r.code).toBe('uzywane')
  ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  await back(left.map((r) => r.id))
  once(paths, 'po powrocie')
  await nothing()
})

test('ktoś dostaje prawa do jednej z rzeczy administratora w trakcie ich przenoszenia: ona jedna zostaje i nie wraca za zgodą', async () => {
  const dir = programFiles('W trakcie razem')
  const paths = files(dir, 12, 'biblioteka')
  const t = await allowed(paths)
  const grant = `icacls ((Get-ChildItem -LiteralPath '${HOLD}' -Directory)[0].FullName + '\\item\\0003') /grant '*${owner.sid}:F' | Out-Null`
  const { results } = await meanwhile('group.moved', {}, grant, () => asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[])
  expect(results[3]).toMatchObject({ path: paths[3], code: 'zmienione', id: expect.any(String), error: expect.stringContaining('Rzecz leży w kwarantannie.') })
  const others = results.filter((_, i) => i !== 3)
  expect(others.filter((r) => r.error ?? !r.id)).toEqual([])
  expect(readdirSync(dir)).toEqual([])
  expect(asOwner('q.allowBack', { ids: [results[3]!.id] })).toMatchObject({ ok: false, code: 'odmowa' })
  const agreed = consented(asOwner('q.allowBack', { ids: others.map((r) => r.id) }) as Ticket)
  expect((asOwner('q.restore', { ticketId: agreed.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  expect(readdirSync(dir)).toHaveLength(11)
  await back([results[3]!.id!])
  await nothing()
})

test('gdy pieczęci grupy nie da się zapisać, rzeczy wracają na miejsce i jest powód', async () => {
  for (const administrators of [false, true]) {
    const dir = administrators ? programFiles('Bez pieczęci') : fresh('Bez pieczęci swoje')
    const paths = files(dir, 12)
    const ticket = administrators ? await allowed(paths) : null
    const items = ticket ? [] : await wishes(paths)
    writeFileSync(POINT, '{"fail":"seal.line","passes":0}')
    const results = ticket ? (asOwner('q.put', { ticketId: ticket.ticketId }).results as PutResult[]) : await putAs(items)
    await ready()
    // Those of an administrator get their seals by eight, so of them the others have not moved yet, and go alone.
    const failed = results.slice(0, administrators ? 8 : 12)
    for (const r of failed) expect(r).toMatchObject({ code: 'blad', error: expect.stringMatching(/^Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny .*więc wszystko wróciło na miejsce/) })
    expect(results.slice(failed.length).filter((r) => r.error)).toEqual([])
    expect(readdirSync(dir)).toHaveLength(failed.length)
    expect(held().sort()).toEqual(results.slice(failed.length).map((r) => r.id!).sort())
    once(paths, 'po błędzie pieczęci')
    await back(results.slice(failed.length).map((r) => r.id!))
    await nothing()
  }
})

test('zanik prądu w połowie rzeczy administratora: bez znacznika zostaje najwyżej osiem, reszta wraca za zgodą', async () => {
  const dir = programFiles('Program przerwany')
  const paths = files(dir, 30, 'biblioteka')
  const t = await allowed(paths)
  // Twice eight have their seal; of the third eight all are renamed and none is sealed.
  writeFileSync(POINT, JSON.stringify({ pause: 'group.moved', after: 2, ms: 60_000 }))
  const asked = agentAs.bind(null, owner, 'helper-test', [{ send: { cmd: 'svc', call: { cmd: 'q.put', ticketId: t.ticketId } } }])
  const { pid } = await good('hello')
  const killer = ps.bind(null, `Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "while (-not (Test-Path '${POINT}.here')) { Start-Sleep -Milliseconds 50 }; taskkill /F /PID ${pid}"`)
  killer()
  asked()
  await ready()
  const kept = (await list()).items
  expect(kept.length + readdirSync(dir).length).toBe(30)
  expect(kept).toHaveLength(24)
  const ids = kept.map((i) => i.id)
  const answers = ids.map((id) => asOwner('q.allowBack', { ids: [id] }))
  const bad = answers.filter((a) => !a.ok)
  expect(bad).toHaveLength(8)
  for (const a of bad) expect(a.error).toContain('program nie zdążył potwierdzić, że nikt jej nie ruszył')
  const sealed = ids.filter((_, i) => answers[i]!.ok)
  const agreed = consented(asOwner('q.allowBack', { ids: sealed }) as Ticket)
  expect((asOwner('q.restore', { ticketId: agreed.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  await back(ids.filter((id) => !sealed.includes(id)))
  once(paths, 'po powrocie')
  await nothing()
})

// ------------------------------------------------------------------ what somebody did to the group

test('jeden zepsuty plik grupy niczego nie zabiera: druga kopia opisu, stan i pieczęć, każde osobno', async () => {
  const dir = fresh('Zepsute')
  const spoils: [string, (group: string) => unknown][] = [
    ['opis pusty', (g) => writeFileSync(`${HOLD}\\${g}\\meta.json`, '')],
    ['opis z inną ścieżką', (g) => writeFileSync(`${HOLD}\\${g}\\meta.json`, readFileSync(`${HOLD}\\${g}\\meta.json`, 'utf8').replace('Zepsute', 'Podrzucone'))],
    ['bez opisu', (g) => rmSync(`${HOLD}\\${g}\\meta.json`)],
    ['bez kopii', (g) => rmSync(`${HOLD}\\${g}\\meta.kopia.json`)],
    ['bez stanu', (g) => rmSync(`${HOLD}\\${g}\\stan.jsonl`)],
    ['stan z byle czym', (g) => writeFileSync(`${HOLD}\\${g}\\stan.jsonl`, Buffer.alloc(5000, 65))],
    ['stan, że wszystko wróciło', (g) => writeFileSync(`${HOLD}\\${g}\\stan.jsonl`, '\n0123456789abcdef {"s":"powrot"}\n')],
    ['bez pieczęci', (g) => rmSync(`${TEST.data}\\seals\\${g}.json`)],
    ['pieczęć bez prawa odczytu', (g) => ps(`icacls '${TEST.data}\\seals\\${g}.json' /deny '*S-1-5-18:(RD)' | Out-Null`)],
    ['pieczęć urwana', (g) => writeFileSync(`${TEST.data}\\seals\\${g}.json`, readFileSync(`${TEST.data}\\seals\\${g}.json`).subarray(0, -40))]
  ]
  for (const [what, spoil] of spoils) {
    const paths = files(dir, 12)
    const ids = await put(paths)
    await stopService(TEST)
    spoil(groupOf(ids[0]!))
    await ready()
    expect((await list()).items.map((i) => i.path).sort(), what).toEqual([...paths].sort())
    const results = await restore(ids)
    expect(results.filter((r) => r.error), what).toEqual([])
    once(paths, what)
    await nothing()
  }
})

test('spis grupy, którego nie da się teraz odczytać, to nie brak spisu: dziennik dostaje resztę wierszy, gdy spis jest wolny', async () => {
  for (const rest of [0, 3]) {
    const why = `zostaje ${rest}`, paths = files(fresh('Zajęty spis'), 12 + rest), ids = await put(paths), gone = ids.slice(rest)
    writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
    const t = await ticket(gone)
    expect(purge(t)).toBe(99)
    rmSync(POINT)
    // The journal gets its lines a few at a time, so it knows of some of them only.
    const before = told(ids)
    expect(before.filter((w) => w.includes('usuniecie')).length, why).toBeLessThan(12)
    // No try has an answer. That another program holds the file is not enough for it: Windows lets a service with its rights read all the same.
    writeFileSync(POINT, JSON.stringify({ fail: 'group.list', passes: 0, times: 1000 }))
    await tidied()
    expect((await list()).gaps, why).not.toEqual([])
    for (const r of rest ? await restore(ids.slice(0, rest)) : []) expect(r, why).toMatchObject({ error: expect.stringContaining('spis rzeczy przeniesionych razem nie dał się teraz odczytać') })
    expect(told(ids), why).toEqual(before)
    // The fourth try has one. The request reads the list once itself, and the next look at the quarantine is the one that writes the lines.
    writeFileSync(POINT, JSON.stringify({ fail: 'group.list', passes: 1, times: 3 }))
    await tidied()
    rmSync(POINT)
    expect((await list()).gaps, why).toEqual([])
    expect(told(gone), why).toEqual(gone.map(() => ['przeniesienie', 'usuniecie']))
    expect((await list()).items.map((i) => i.path).sort(), why).toEqual(paths.slice(0, rest))
    await back(ids.slice(0, rest))
    expect(told(ids.slice(0, rest)), why).toEqual(ids.slice(0, rest).map(() => ['przeniesienie', 'przywrocenie']))
    await nothing()
  }
})

test('zły sektor pod spisem grupy nie odbiera drogi powrotu: inaczej niż zajęty, ten spis nie wróci', async () => {
  for (const code of [1117, 23]) {
    const paths = files(fresh('Zły sektor'), 12), ids = await put(paths)
    writeFileSync(POINT, JSON.stringify({ fail: 'group.list', passes: 0, times: 1000, code }))
    const results = await restore(ids)
    rmSync(POINT)
    expect(results.filter((r) => r.error), String(code)).toEqual([])
    once(paths, String(code))
    await nothing()
  }
})

test('bez obu kopii opisu nic nie znika: lista mówi, że coś leży, a program niczego nie rusza i nie daje się odinstalować', async () => {
  const dir = fresh('Bez opisów')
  const paths = files(dir, 12)
  const [home, ...ids] = (await put(paths)) as [string, ...string[]]
  await back([home])
  const entry = `${HOLD}\\${groupOf(ids[0]!)}`
  const kept = ['meta.json', 'meta.kopia.json'].map((n) => readFileSync(`${entry}\\${n}`))
  for (const n of ['meta.json', 'meta.kopia.json']) writeFileSync(`${entry}\\${n}`, 'zepsuty')
  await stopService(TEST)
  await ready()
  const page = await list()
  expect(page.gaps.join(' ')).not.toBe('')
  expect(readdirSync(`${entry}\\item`)).toHaveLength(11)
  const unusable = async (): Promise<void> => {
    const lines = (await journal()).filter((e) => e.what === 'przeniesienie' && ids.includes(e.item!))
    expect(lines).toHaveLength(11)
    for (const e of lines) expect(e).not.toHaveProperty('away')
    expect(await restore([home])).toMatchObject([{ code: 'brak', error: 'Nie ma tej rzeczy w kwarantannie.' }])
    for (const r of await restore(ids)) expect(r).toMatchObject({ code: 'blad', error: expect.stringMatching(/^Ta rzecz leży w kwarantannie na dysku T:, ale program nie może jej użyć/) })
  }
  await unusable()
  expect(run(exe('helper-test', 'rs-setup'), ['remove']).code).toBe(19)
  await ready()
  for (const [i, n] of ['meta.json', 'meta.kopia.json'].entries()) writeFileSync(`${entry}\\${n}`, kept[i]!)
  // The same when somebody else owns the folder of all of them.
  const owned = (sid: string): string => ps(`icacls '${entry}' /setowner '*${sid}' | Out-Null`)
  owned(owner.sid)
  await unusable()
  owned('S-1-5-18')
  await back(ids)
  once(paths, 'po powrocie')
  await nothing()
})

test('prawa zmienione przez „Kontynuuj” wracają, a opis, który konto mogło poprawić, nie wstawia pliku tam, gdzie pisze tylko administrator', async () => {
  const dir = fresh('Kontynuuj razem')
  const target = programFiles('Cudze razem')
  ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  const paths = files(dir, 12)
  const ids = await put(paths)
  const entry = `${HOLD}\\${groupOf(ids[0]!)}`
  const inside = ['', '\\item', '\\meta.json', '\\meta.kopia.json', '\\stan.jsonl'].map((n) => entry + n)
  const rights = inside.map(rightsOf)
  ps(`foreach ($f in '${inside.join("', '")}') { icacls $f /grant '*${owner.sid}:F' | Out-Null }`)
  expect(psAs(owner, `foreach ($n in 'meta.json', 'meta.kopia.json') { $f = '${entry}\\' + $n; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('Kontynuuj razem', 'Cudze razem')) }; Say 'zapisane'`)).toBe('zapisane')
  await list()
  expect(inside.map(rightsOf)).toEqual(rights)
  // Neither copy is what was sealed, so it says nothing any more about where they came from.
  const results = asOwner('q.restore', { ids }).results as RestoreResult[]
  expect(results.filter((r) => !r.error)).toEqual([])
  expect(readdirSync(target)).toEqual([])
  ps(`foreach ($n in 'meta.json', 'meta.kopia.json') { $f = '${entry}\\' + $n; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('Cudze razem', 'Kontynuuj razem')) }`)
  await back(ids)
  once(paths, 'po powrocie')
  await nothing()
})

test('pełny dziennik traci starszą połowę raz: rzeczy, które dalej leżą w kwarantannie, nie zapełniają go od nowa', async () => {
  const dir = fresh('Dziennik')
  const paths = files(dir, 100), beside = files(`${dir}\\obok`, 2, 'osobny')
  const old = [...(await put(paths)), ...(await put(beside))]
  expect(told(old)).toEqual(old.map(() => ['przeniesienie']))
  await stopService(TEST)
  // Of things that came and went on another day, until the journal is full.
  const line = JSON.stringify({ id: '0'.repeat(32), at: Date.now(), what: 'przywrocenie', summary: 'Przywrócono', path: `T:\\${'x'.repeat(900)}`, files: 1, bytes: 1, ok: true, item: 'f'.repeat(32) })
  appendFileSync(JOURNAL, `${line}\n`.repeat(Math.ceil(2 ** 24 / line.length)))
  await ready()
  const later = files(`${dir}\\potem`, 12, 'potem')
  const after = await put(later)
  expect(readFileSync(JOURNAL, 'utf8').split('\n', 1)[0]).toMatch(/^\{"cutUntil":\d+\}$/)
  const size = statSync(JOURNAL).size
  expect(size).toBeLessThan(2 ** 24 * 0.6)

  // All of it is gone through once more, and nothing comes back.
  await stopService(TEST)
  await ready()
  const { items, gaps } = await list()
  expect(items.map((i) => i.path).sort()).toEqual([...paths, ...beside, ...later].sort())
  expect(gaps).toEqual([])
  expect(told(old)).toEqual(old.map(() => []))
  expect(told(after)).toEqual(after.map(() => ['przeniesienie']))
  expect(statSync(JOURNAL).size).toBe(size)
  // The window is told of things only.
  const total = (await good('journal.list', { offset: 0, limit: 1 })).total as number
  expect(total).toBe(journalLines().length - 1)
  const last = (await good('journal.list', { offset: total - 3, limit: 10 })).entries as JournalEntry[]
  expect(last.map((e) => e.what)).toEqual(['przywrocenie', 'przywrocenie', 'przywrocenie'])

  // Somebody took the folder over. That nobody knows these things any more does not make them those of a stranger.
  await back(after)
  const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  const other = await wishes(files(`${dir}\\obce`, 1, 'obce'))
  take(owner.sid)
  const [no] = await putAs(other)
  take('S-1-5-18')
  expect(no).toMatchObject({ code: 'odmowa' })
  expect(readdirSync(DRIVE).filter((n) => n.startsWith(`${STORE}.`))).toEqual([])

  // What is cut off after that moment gets its lines as before.
  const cut = files(`${dir}\\przerwane`, 12, 'przerwane')
  const wanted = await wishes(cut)
  writeFileSync(POINT, '{"crash":"group.sealed"}')
  expect(await pipe.ask('q.put', { items: wanted, reason: 'x', keep: [] }, LONG).catch(() => null)).toBeNull()
  await ready()
  const now = (await list()).items
  const came = now.filter((i) => cut.includes(i.path)).map((i) => i.id)
  expect(came).toHaveLength(12)
  expect(told(came)).toEqual(came.map(() => ['przeniesienie']))
  await back(now.map((i) => i.id))
  expect(paths.filter((p) => !existsSync(p))).toEqual([])
  await nothing()
  rmSync(JOURNAL)
})

// ------------------------------------------------------------------ gone for good

for (const [place, where] of [[DRIVE, 'na innym dysku niż dziennik'], [PLACE, 'na dysku z dziennikiem']] as const)
  test(`trwałe usunięcie części grupy razem z folderem, a potem reszty, ${where}: liczby jak na liście, a dziennik zna każdą rzecz`, async () => {
    await ready(place)
    const top = place.replace(/\\$/, ''), hold = `${top}\\${STORE}`, dir = `${top}\\Na zawsze`, folder = `${dir}\\osobny`
    const paths = files(dir, 60, 'razem', 3)
    mkdirSync(folder)
    writeFileSync(`${folder}\\w.txt`, 'osobny')
    writeFileSync(paths[0]!, Buffer.alloc(50_000))
    const ids = await put([...paths, folder])
    expect(groups(hold)).toHaveLength(1)
    const bytesOf = new Map((await list()).items.map((i) => [i.id, i.bytes]))
    const sum = (some: string[]): number => some.reduce((n, id) => n + bytesOf.get(id)!, 0)
    const goes = [...ids.slice(0, 40).filter((_, i) => i % 2 === 0), ids[60]!], stays = ids.filter((id) => !goes.includes(id))
    const t = await ticket(goes)
    expect(t).toMatchObject({ files: 21, bytes: sum(goes), paths: goes.map((id) => [...paths, folder][ids.indexOf(id)]) })
    expect(purge(t)).toBe(0)
    expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 21, files: 21, bytes: t.bytes, left: [] })
    expect((await list()).items.map((i) => i.id).sort()).toEqual([...stays].sort())
    expect(told(goes)).toEqual(goes.map(() => ['przeniesienie', 'usuniecie']))
    expect(told(stays)).toEqual(stays.map(() => ['przeniesienie']))
    expect(await pipe.ask('q.ticket', { ids: goes.slice(0, 1) })).toMatchObject({ ok: false, code: 'brak' })
    await back(stays.slice(0, 5))
    const rest = stays.slice(5), last = await ticket(rest)
    expect(last).toMatchObject({ files: 35, bytes: sum(rest) })
    expect(purge(last)).toBe(0)
    expect(textsBelow(dir)).toHaveLength(5)
    expect(held(hold)).toEqual([])
    expect((await list()).total).toBe(0)
    expect(seals()).toEqual([])
    const gone = (await journal()).filter((e) => e.what === 'usuniecie' && ids.includes(e.item!))
    expect(gone.map((e) => [e.item, e.path, e.files, e.bytes, e.ok]).sort()).toEqual([...goes, ...rest].map((id) => [id, [...paths, folder][ids.indexOf(id)], 1, bytesOf.get(id), true]).sort())
    rmSync(dir, { recursive: true })
  })

test('rzecz zmieniona po pytaniu o zgodę zostaje z powodem, a reszta tej samej grupy znika', async () => {
  const dir = fresh('Zmienione'), other = `${DRIVE}druga nazwa.txt`
  const ids = await put(files(dir, 30))
  const t = await ticket(ids)
  const changes: [string, (at: string) => void, string][] = [
    // As long as the text before: only its dates tell.
    ['treść', (at) => writeFileSync(at, 'inna 0'), 'zawartość zmieniła się od pytania o zgodę'],
    ['rozmiar', (at) => writeFileSync(at, Buffer.alloc(20_000)), 'zawartość zmieniła się od pytania o zgodę'],
    ['druga nazwa', (at) => linkSync(at, other), 'zawartość zmieniła się od pytania o zgodę'],
    ['atrybut', (at) => void ps(`attrib +H '${at}'`), 'zawartość zmieniła się od pytania o zgodę'],
    ['prawa', (at) => void ps(`icacls '${at}' /grant '*${owner.sid}:F' | Out-Null`), 'zawartość zmieniła się od pytania o zgodę'],
    ['zniknęła', (at) => rmSync(at), 'nie ma tego w kwarantannie'],
    ['inny plik', (at) => { rmSync(at); writeFileSync(at, 'cudzy') }, 'nie ma tego w kwarantannie']
  ]
  changes.forEach(([, change], i) => change(itemOf(ids[i]!)))
  expect(purge(t)).toBe(51)
  const end = await purging(t)
  expect(end).toMatchObject({ state: 'koniec', gone: 23 })
  expect(end.left.map((l) => [changes[ids.indexOf(l.id)]?.[0], l.error])).toEqual(changes.map(([what, , why]) => [what, why]))
  expect(readdirSync(dirname(itemOf(ids[0]!)))).toHaveLength(6)
  expect(readFileSync(itemOf(ids[6]!), 'utf8')).toBe('cudzy')
  expect(told(ids.slice(0, 7))).toEqual(changes.map(() => ['przeniesienie']))
  expect(told(ids.slice(7))).toEqual(ids.slice(7).map(() => ['przeniesienie', 'usuniecie']))
  // Asked anew, those go as they are now.
  rmSync(itemOf(ids[6]!))
  expect(purge(await ticket(ids.slice(0, 5)))).toBe(0)
  expect(statSync(other).nlink).toBe(1)
  rmSync(other)
  await nothing()
})

test('inny opis grupy niż przy pytaniu o zgodę zatrzymuje całą grupę, a jedna zepsuta kopia niczego', async () => {
  const dir = fresh('Opis')
  const ids = await put([...files(dir, 20), ...files(`${dir}\\osobny`, 1)])
  const folder = `${HOLD}\\${groups()[0]!}`, both = [`${folder}\\meta.json`, `${folder}\\meta.kopia.json`]
  const text = readFileSync(both[0]!, 'utf8'), other = text.replace('"reason":"Test"', '"reason":"Inny"')
  expect(other).not.toBe(text)
  const stayed = async (t: TicketLine, why: string): Promise<void> => {
    expect(purge(t)).toBe(50)
    const end = await purging(t)
    expect(end).toMatchObject({ state: 'koniec', gone: 0 })
    expect(end.left.map((l) => l.id).sort()).toEqual([...ids].sort())
    expect(new Set(end.left.map((l) => l.error))).toEqual(new Set([why]))
    expect(readdirSync(`${folder}\\item`)).toHaveLength(21)
    expect(told(ids)).toEqual(ids.map(() => ['przeniesienie']))
  }
  let t = await ticket(ids)
  for (const f of both) writeFileSync(f, other)
  await stayed(t, 'opis rzeczy przeniesionych razem zmienił się od pytania o zgodę')
  for (const f of both) writeFileSync(f, text)
  // The list of somebody else says nothing, and only the service can make another.
  t = await ticket(ids)
  ps(`icacls '${folder}\\stan.jsonl' /setowner '*${owner.sid}' | Out-Null`)
  await stayed(t, 'spis rzeczy przeniesionych razem jest nieczytelny')
  t = await ticket(ids)
  writeFileSync(both[0]!, 'zepsute')
  expect(purge(t)).toBe(0)
  await nothing()
})

test('rzecz otwarta w programie zostaje sama i potem wraca, a gdy nie da się zapisać, że usuwanie trwa, nie znika nic', async () => {
  const dir = fresh('Otwarta')
  const paths = files(dir, 20), ids = await put(paths)
  let t = await ticket(ids)
  writeFileSync(POINT, JSON.stringify({ fail: 'purge.mark', passes: 0, full: true }))
  try { expect(purge(t)).toBe(51) } finally { rmSync(POINT) }
  const none = await purging(t)
  expect(none).toMatchObject({ gone: 0, files: 0 })
  expect(none.left).toHaveLength(20)
  expect(none.left.every((l) => /^Dysk T: jest całkiem pełny/.test(l.error))).toBe(true)
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie']))

  t = await ticket(ids)
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(ids[5]!)}', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => hold.stdout.once('data', go))
  expect(purge(t)).toBe(51)
  hold.kill()
  await new Promise((go) => hold.once('exit', go))
  const end = await purging(t)
  expect(end).toMatchObject({ gone: 19, files: 19, left: [{ id: ids[5], path: paths[5] }] })
  expect((await journal()).find((e) => e.item === ids[5] && e.what === 'usuniecie')).toMatchObject({ ok: false, files: 0, summary: 'Nie usunięto żadnego pliku, rzecz została w kwarantannie: plik 5.txt' })
  const { items } = await list()
  expect(items).toMatchObject([{ id: ids[5], path: paths[5] }])
  expect(items[0]!.partial).toBeUndefined()
  await back([ids[5]!])
  expect(textsBelow(dir)).toEqual(['plik 5'])
  await nothing()
})

test('zajęty spis jednej grupy zatrzymuje tylko ją: druga z tej samej zgody znika', async () => {
  const dir = fresh('Spis zajęty'), paths = files(dir, 12)
  const ids = await put(paths), others = await put(files(fresh('Spis wolny'), 12, 'obok'))
  const t = await ticket([...ids, ...others])
  const release = await taken(`${HOLD}\\${groupOf(ids[0]!)}\\stan.jsonl`)
  expect(purge(t)).toBe(51)
  await release()
  const end = await purging(t)
  expect(end).toMatchObject({ gone: 12, files: 12 })
  expect(end.left.map((l) => l.id)).toEqual(ids)
  expect(new Set(end.left.map((l) => l.error))).toEqual(new Set(['inny program trzyma spis rzeczy przeniesionych razem']))
  expect(told(others)).toEqual(others.map(() => ['przeniesienie', 'usuniecie']))
  expect((await list()).items.map((i) => i.id).sort()).toEqual([...ids].sort())
  await back(ids)
  once(paths, 'po powrocie')
  await nothing()
})

test('odczyt dysku, który nie udał się dla całej grupy, daje powód każdej rzeczy i nie kończy reszty polecenia', async () => {
  const dir = fresh('Bez odczytu'), other = fresh('Obok')
  const paths = files(dir, 12), items = await wishes(paths)
  const failing = async <T>(fail: string, work: () => Promise<T>): Promise<T> => {
    writeFileSync(POINT, JSON.stringify({ fail, passes: 0 }))
    try { return await work() } finally { rmSync(POINT) }
  }
  const moved = await failing('group.touched', () => putAs(items))
  expect(moved).toHaveLength(12)
  for (const r of moved) expect(r).toMatchObject({ code: 'blad', error: expect.stringMatching(/^Po przeniesieniu nie udało się sprawdzić, czy to nadal ta sama rzecz .*więc wszystko wróciło na miejsce/) })
  once(paths, 'po nieudanym przeniesieniu')
  expect(held()).toEqual([])

  // Each group has its own answer: only the first of them cannot be read.
  const ids = await put(paths), more = await put(files(other, 12, 'obok'))
  const results = await failing('group.back.levels', () => restore([...ids, ...more]))
  expect(results.map((r) => !r.error)).toEqual([...ids.map(() => false), ...more.map(() => true)])
  expect(readdirSync(dir)).toEqual([])
  expect(readdirSync(other)).toHaveLength(12)

  const again = await put(readdirSync(other).map((n) => `${other}\\${n}`)), t = await ticket([...ids, ...again])
  expect(await failing('purge.counter', () => Promise.resolve(purge(t)))).toBe(51)
  const end = await purging(t)
  expect(end).toMatchObject({ gone: 12, files: 12 })
  expect(end.left).toHaveLength(12)
  expect([...ids, ...again].filter((id) => existsSync(itemOf(id)))).toHaveLength(12)
  await back([...ids, ...again].filter((id) => existsSync(itemOf(id))))
  await nothing()
})

test('wiersz dziennika o usuniętej rzeczy, którego nie dało się zapisać, dochodzi z grupy, więc ona nie znika przed nim', async () => {
  const ids = await put(files(fresh('Bez wiersza'), 12))
  const t = await ticket(ids)
  writeFileSync(POINT, JSON.stringify({ fail: 'purge.journal.line', passes: 4 }))
  try { expect(purge(t)).toBe(0) } finally { rmSync(POINT) }
  expect(told(ids).filter((w) => !w.includes('usuniecie'))).toHaveLength(1)
  expect(groups()).toHaveLength(1)
  await tidied()
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie', 'usuniecie']))
  await nothing()
})

test('po przerwanym rs-admin dziennik mówi, ile było w rzeczy, gdy znikała, a nie gdy przyszła', async () => {
  const dir = fresh('Liczby'), other = `${DRIVE}krótka.txt`
  const ids = await put(files(dir, 12))
  // The last of them: the journal gets its lines a few at a time, and these are to be missing when the program is ended.
  const grown = 10, named = 11
  writeFileSync(itemOf(ids[grown]!), Buffer.alloc(50_000))
  // The file counts at its other name from now on, so there is nothing of it here.
  linkSync(itemOf(ids[named]!), other)
  const t = await ticket(ids)
  expect(t.files).toBe(11)
  expect(t.bytes).toBeGreaterThanOrEqual(50_000)
  writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
  expect(purge(t)).toBe(99)
  rmSync(POINT)
  // Eight at once write them, so any of the first eight may be the one that got through.
  expect(told(ids.slice(0, 8)).flat()).toContain('usuniecie')
  expect(told([ids[grown]!, ids[named]!])).toEqual([['przeniesienie'], ['przeniesienie']])
  await tidied()
  const gone = (await journal()).filter((e) => e.what === 'usuniecie' && ids.includes(e.item!))
  // The others are so small that they take no place of their own.
  expect(ids.map((id) => gone.filter((e) => e.item === id).map((e) => [e.files, e.bytes]))).toEqual(ids.map((_, i) => [[i === named ? 0 : 1, i === grown ? t.bytes : 0]]))
  rmSync(other)
  await nothing()
})

test('dysk rzeczy nie potwierdza zapisu: dziennik na innym dysku milczy o usunięciu, a następne polecenie to dopisuje', async () => {
  const ids = await put(files(fresh('Niepotwierdzone'), 12))
  const t = await ticket(ids)
  writeFileSync(POINT, JSON.stringify({ fail: 'journal.settle', passes: 0 }))
  try { expect(purge(t)).toBe(0) } finally { rmSync(POINT) }
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie']))
  expect(groups()).toHaveLength(1)
  await tidied()
  expect(told(ids)).toEqual(ids.map(() => ['przeniesienie', 'usuniecie']))
  await nothing()
})

test('„Przerwij” działa między rzeczami grupy: reszta leży cała, bez śladu usuwania, i wraca', async () => {
  const dir = fresh('Przerwane')
  const paths = files(dir, 40), ids = await put(paths)
  const t = await ticket(ids)
  stopAt('purge.gone', { after: 9 })
  const end = purgeBeside(t)
  await waitHere()
  // It says how far it is three times a second, and hears the wish to end it as often.
  await expect.poll(() => purging(t), { timeout: 30_000 }).toMatchObject({ state: 'usuwanie', things: 9, ofThings: 40, files: 10, ofFiles: 40 })
  expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  await sleep(3000)
  goOn()
  expect(await end).toBe(54)
  rmSync(POINT)
  const result = await purging(t)
  expect(result).toMatchObject({ state: 'koniec', gone: 10, files: 10 })
  expect(result.left.map((l) => [l.id, l.error])).toEqual(ids.slice(10).map((id) => [id, 'usuwanie zostało przerwane']))
  const { items } = await list()
  expect(items.map((i) => i.id).sort()).toEqual(ids.slice(10).sort())
  expect(items.filter((i) => i.partial)).toEqual([])
  expect(told(ids)).toEqual(ids.map((_, i) => (i < 10 ? ['przeniesienie', 'usuniecie'] : ['przeniesienie'])))
  // One that goes now by other hands was not removed by the program, whatever had been said of it.
  await tidied()
  rmSync(itemOf(ids[39]!))
  await stopService(TEST)
  await ready()
  await tidied()
  expect(told([ids[39]!])).toEqual([['przeniesienie']])
  await back(ids.slice(10, 39))
  expect(paths.filter((p) => existsSync(p))).toEqual(paths.slice(10, 39))
  await nothing()
})

test('rs-admin przerwany w każdym punkcie usuwania dwóch grup i osobnego pliku: nic nie wraca do życia i nic nie ginie bez śladu', async () => {
  test.setTimeout(20 * 60_000)
  const drops = ['item', 'meta.json', 'meta.kopia.json', 'stan.jsonl'].map((n) => `group.drop.${n}`)
  const lying = (): string[] => held().flatMap((n) => textsBelow(`${HOLD}\\${n}\\item`)).sort()
  // Of a thing with an entry of its own that was about to go, the journal may say that nothing of it did; that is no removal.
  const removals = (ids: string[]): number[] => {
    const lines = journalLines()
    return ids.map((id) => lines.filter((l) => l.item === id && l.what === 'usuniecie' && l.ok).length)
  }
  const ended: unknown[] = []
  let n = 0
  for (let round = 0; ; round++) {
    const point = drops[round] ?? (n += n < 8 ? 1 : 6)
    const dir = fresh('Punkty na zawsze')
    const ids = [...(await put(files(dir, 12, `znika ${round}`, 2))), ...(await put(files(`${dir}\\inne`, 10, `też ${round}`))), ...(await put(files(`${dir}\\sam`, 1, `sam ${round}`)))]
    expect(groups()).toHaveLength(2)
    const t = await ticket(ids)
    writeFileSync(POINT, JSON.stringify({ crash: point }))
    const code = purge(t), why = `punkt ${point}`
    rmSync(POINT)
    const before = lying()
    await tidied()
    const { items, gaps } = await list()
    expect(lying(), why).toEqual(before)
    expect(gaps, why).toEqual([])
    const left = items.map((i) => i.id)
    expect(left, why).toHaveLength(before.length)
    // What is gone the journal knows, once.
    expect(removals(ids), why).toEqual(ids.map((id) => (left.includes(id) ? 0 : 1)))
    expect(told(ids.slice(0, 22)), why).toEqual(ids.slice(0, 22).map((id) => (left.includes(id) ? ['przeniesienie'] : ['przeniesienie', 'usuniecie'])))
    const now = [journalLines().length, held().join()]
    await stopService(TEST)
    await ready()
    await tidied()
    expect([journalLines().length, held().join()], `${why}: drugi porządek`).toEqual(now)
    if (round % 2) await back(left)
    else if (left.length) expect(purge(await ticket(left)), why).toBe(0)
    await nothing()
    if (code === 0) break
    expect(code, why).toBe(99)
    ended.push([point, before.length])
  }
  console.log(`rs-admin przerwany (punkt, ile zostało z 23): ${JSON.stringify(ended)}`)
  // With nothing gone, with a part and with all of it.
  const counts = ended.map((e) => (e as [unknown, number])[1])
  expect(counts).toContain(23)
  expect(counts).toContain(0)
  expect(new Set(counts.filter((c) => c > 0 && c < 23)).size).toBeGreaterThan(5)
})

// ------------------------------------------------------------------ cut off

/** What holds after the service was ended at any moment, and then everything goes back. */
async function whole(paths: string[], why: string): Promise<void> {
  once(paths, `${why}, zaraz po przerwaniu`)
  await ready()
  const { items, gaps } = await list()
  once(paths, `${why}, po uruchomieniu`)
  expect(gaps, why).toEqual([])
  // What is not in its place is on the list, and the journal knows it.
  expect(items.map((i) => i.path).sort(), why).toEqual(paths.filter((p) => !existsSync(p)).sort())
  expect(new Set(told(items.map((i) => i.id)).map((w) => w.at(-1))), why).toEqual(new Set(items.length ? ['przeniesienie'] : []))
  // Nothing is left to do for the next look.
  const before = [journalLines().length, held().join()]
  await stopService(TEST)
  await ready()
  await list()
  expect([journalLines().length, held().join()], `${why}: drugi porządek`).toEqual(before)
  await back(items.map((i) => i.id))
  once(paths, `${why}, po powrocie`)
  await nothing()
}

for (const what of ['q.put', 'q.restore'] as const)
  test(`usługa przerwana w każdym punkcie, ${what === 'q.put' ? 'gdy wiele plików idzie do kwarantanny' : 'gdy wiele plików wraca'}: każdy jest dokładnie raz`, async () => {
    test.setTimeout(20 * 60_000)
    let points = 0
    for (let n = 1; ; n++) {
      const dir = fresh('Punkty razem')
      const paths = files(dir, 12, `${what === 'q.put' ? 'tam' : 'z powrotem'} ${n}`, 2)
      const items = await wishes(paths)
      const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
      if (what === 'q.restore') {
        expect(groups()).toHaveLength(1)
        rmSync(`${dir}\\f1`, { recursive: true })
        writeFileSync(`${dir}\\f0\\obok.txt`, 'obok')
      }
      const lines = journalLines().length
      writeFileSync(POINT, JSON.stringify({ crash: n }))
      const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
      if (what === 'q.restore') rmSync(`${dir}\\f0\\obok.txt`)
      await whole(paths, `${what}, punkt ${n}`)
      if (ids.length) expect(told(ids).map((w) => w.filter((x) => x === 'przywrocenie').length), `punkt ${n}`).toEqual(ids.map(() => 1))
      expect(journalLines().length - lines, `punkt ${n}`).toBeLessThanOrEqual(24)
      if (r) break
      points++
    }
    console.log(`${what}: przerwania w punktach: ${points}`)
    expect(points).toBeGreaterThanOrEqual(10)
  })

test('usługa przerwana w środku partii 1000 rzeczy, tam i z powrotem: każda jest dokładnie raz, a dziennik zna wszystkie', async () => {
  for (const [what, point] of [['q.put', 'group.half'], ['q.restore', 'group.back.half']] as const) {
    const paths = files(fresh('Tysiąc naraz'), 1000, `${what === 'q.put' ? 'tam' : 'z powrotem'}`, 10)
    const ids = what === 'q.restore' ? await put(paths) : []
    const items = ids.length ? [] : await wishes(paths)
    writeFileSync(POINT, JSON.stringify({ crash: point }))
    await expect(pipe.ask(what, ids.length ? { ids } : { items, reason: 'x', keep: [] }, LONG), what).rejects.toThrow()
    // More than the eight of things with an entry of their own, and not all of them (D60).
    const there = paths.filter((p) => existsSync(p)).length
    console.log(`${what}: w chwili przerwania na miejscu ${there} z 1000`)
    expect(there, what).toBeGreaterThan(8)
    expect(there, what).toBeLessThan(992)
    await whole(paths, what)
    if (ids.length) expect(told(ids), what).toEqual(ids.map(() => ['przeniesienie', 'przywrocenie']))
  }
})

test('usługa zabita w losowej chwili 50 razy, z grupą i osobnymi rzeczami naraz: każdy plik jest dokładnie raz', async () => {
  test.setTimeout(30 * 60_000)
  const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  let state = seed >>> 0
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  let cut = 0, tries = 0, half = 0
  const took = { 'q.put': 0, 'q.restore': 0 }
  const before = Date.now()
  run('taskkill.exe', ['/?'])
  const start = Date.now() - before
  for (let n = 0; cut < 50 && n < 300; n++) {
    const what = n % 2 ? 'q.restore' : 'q.put'
    const dir = fresh('Losowe razem')
    const paths = files(dir, 600, `los ${n}`, 20)
    // These have an entry of their own each: a folder, and a file with two names, one of which stays.
    const folder = `${dir}\\osobny`
    mkdirSync(folder)
    writeFileSync(`${folder}\\w.txt`, 'osobny')
    const all = [...paths.slice(0, 300), folder, ...paths.slice(300)]
    const items = await wishes(all)
    const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
    const { pid } = await good('hello')
    const from = Date.now()
    const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
    // The first two only measure the time; taskkill needs a moment itself.
    const delay = n < 2 ? -1 : Math.max(0, Math.floor(random() * took[what]) - start)
    if (delay >= 0) {
      tries++
      await sleep(delay)
      run('taskkill.exe', ['/F', '/PID', String(pid)])
      await pipe.gone()
    }
    const ms = await answer
    if (delay < 0) took[what] = ms
    else if (!ms) cut++
    else took[what] = Math.min(took[what], ms)
    const why = `ziarno ${seed}, próba ${n}, ${what}, ${delay} ms`
    const texts = (): string[] => [...textsBelow(dir), ...held().flatMap((e) => textsBelow(`${HOLD}\\${e}\\item`))].sort()
    const want = [...paths.map(textOf), 'osobny'].sort()
    expect(texts(), why).toEqual(want)
    await ready()
    const { items: kept } = await list()
    expect(texts(), `${why}, po uruchomieniu`).toEqual(want)
    if (kept.length && kept.length < all.length) half++
    expect(kept.map((i) => i.path).sort(), why).toEqual(all.filter((p) => !existsSync(p)).sort())
    await back(kept.map((i) => i.id))
    expect(textsBelow(dir).sort(), why).toEqual(want)
    await nothing()
  }
  console.log(`usługa zabita ${tries} razy, z tego ${cut} w trakcie (ziarno ${seed}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  expect(cut).toBe(50)
})

// ------------------------------------------------------------------ the list from memory

interface Difference {
  since?: string
  version: string
  changed: QuarantineItem[]
  gone: string[]
  total: number
  gaps: string[]
}
const OPENED = `${POINT}.opened`
/** What a window has that only asks for differences. */
class Mine {
  version = ''
  items = new Map<string, QuarantineItem>()
  gaps: string[] = []

  /** All of it, read anew. */
  async full(): Promise<void> {
    const l = (await list()) as Page & { version: string }
    this.version = l.version
    this.items = new Map(l.items.map((i) => [i.id, i]))
    this.gaps = l.gaps
  }
  /** Returns how many things were opened for it, and how many of the places were looked after. */
  async since(): Promise<{ changed: number; gone: number; order: number; list: number }> {
    writeFileSync(OPENED, '')
    const d = (await good('q.list', { offset: 0, since: this.version })) as unknown as Difference
    const opened = readFileSync(OPENED, 'utf8').trim().split('\n').map((l) => l.split(' ') as [string, string])
    rmSync(OPENED)
    expect(d.since).toBe(this.version)
    expect(d).not.toHaveProperty('items')
    for (const id of d.gone) expect(this.items.delete(id), id).toBe(true)
    for (const i of d.changed) this.items.set(i.id, i)
    expect(this.items.size).toBe(d.total)
    this.version = d.version
    this.gaps = d.gaps
    const of = (what: string): number => opened.filter(([w]) => w === what).reduce((n, [, x]) => n + Number(x), 0)
    return { changed: d.changed.length, gone: d.gone.length, order: of('order'), list: of('list') }
  }
  /** As somebody who has just read everything. */
  async right(why: string): Promise<void> {
    const other = new Mine()
    await other.full()
    const sorted = (m: Mine): QuarantineItem[] => [...m.items.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
    expect(sorted(this), why).toEqual(sorted(other))
    expect([...this.gaps].sort(), why).toEqual([...other.gaps].sort())
    expect(this.version, why).toBe(other.version)
  }
}

/** Thirty files in a group and three things with an entry of their own: a folder, a file, and one with a second name outside. */
async function variety(name: string): Promise<{ dir: string; group: string[]; folder: string; file: string; named: string }> {
  const dir = fresh(name)
  const folder = `${dir}\\folder`, file = `${dir}\\sam.txt`, named = `${dir}\\dwie nazwy.txt`
  mkdirSync(folder)
  writeFileSync(`${folder}\\w.txt`, 'w folderze')
  writeFileSync(file, 'sam')
  writeFileSync(named, 'dwie nazwy'.repeat(1000))
  // The shorter name is the one that counts, until it is gone.
  linkSync(named, `${dir}\\inna.txt`)
  const ids = await put([...files(dir, 30), folder, named])
  expect(groups()).toHaveLength(1)
  const one = await put([file])
  return { dir, group: ids.slice(0, 30), folder: ids[30]!, named: ids[31]!, file: one[0]! }
}

test('lista z pamięci jest taka jak z pełnego odczytu, cokolwiek i ktokolwiek zmienił, a czytane jest tylko to', async () => {
  test.setTimeout(10 * 60_000)
  const v = await variety('Pamięć'), aside = fresh('Na boku')
  const entry = `${HOLD}\\${v.file}`, group = `${HOLD}\\${groupOf(v.group[0]!)}`, meta = `${entry}\\meta.json`
  const was = readFileSync(meta)
  const broken = Buffer.from(was)
  broken[was.length >> 1]! ^= 1
  const users = (path: string): string => ps(`icacls '${path}' /grant '*S-1-5-32-545:(OI)(CI)M'`)
  const strange = `${HOLD}\\${'a'.repeat(32)}`
  let more: string[] = [], lone = ''
  // What is done, and how many places have to be opened after it: the file with two names is counted every time.
  const steps: [name: string, act: () => unknown, order: number, read: number, changed?: number][] = [
    ['nic', () => undefined, 0, 1],
    ['atrybuty opisu', () => ps(`(Get-Item -Force '${meta}').Attributes = 'Hidden'; (Get-Item -Force '${meta}').Attributes = 'Normal'`), 1, 1],
    ['podmieniony bajt opisu', () => writeFileSync(meta, broken), 1, 2],
    ['opis jak był', () => writeFileSync(meta, was), 1, 1],
    ['rzecz zabrana z grupy', () => renameSync(itemOf(v.group[7]!), `${aside}\\siódma`), 1, 30],
    ['rzecz z powrotem w grupie', () => renameSync(`${aside}\\siódma`, itemOf(v.group[7]!)), 1, 1],
    ['coś obcego w grupie', () => writeFileSync(`${group}\\item\\obcy.txt`, 'obcy'), 1, 32],
    ['bez obcego', () => rmSync(`${group}\\item\\obcy.txt`), 1, 1],
    ['druga kopia opisu grupy zepsuta', () => writeFileSync(`${group}\\meta.kopia.json`, 'x'), 1, 1],
    ['prawa wpisu dla wszystkich', () => users(entry), 1, 2],
    ['prawa wpisu dla wszystkich jeszcze raz', () => users(entry), 1, 2],
    ['prawa folderu z rzeczami grupy dla wszystkich', () => users(`${group}\\item`), 1, 31],
    ['obcy folder w składzie', () => mkdirSync(strange), 1, 2],
    ['obcy folder leży dalej', () => undefined, 1, 2],
    ['obcy folder znika', () => rmSync(strange, { recursive: true }), 0, 1],
    ['dużo obcych zmian obok', () => files(aside, 500).forEach((p) => rmSync(p)), 0, 1],
    ['nowa rzecz', async () => (more = await put(files(`${aside}`, 1, 'nowa'))), 1, 1],
    ['druga nowa rzecz', async () => (lone = (await put(files(aside, 1, 'zabierana')))[0]!), 1, 1],
    // An entry without its thing says nothing any more, and goes.
    ['rzecz zabrana z wpisu', () => renameSync(`${HOLD}\\${lone}\\item`, `${aside}\\zabrana`), 1, 1],
    ['nowa grupa', async () => more.push(...(await put(files(aside, 12, 'nowe')))), 1, 1],
    ['powrót jednej z grupy', () => back([v.group[0]!]), 1, 1],
    ['powrót osobnych', () => back([v.file, more.shift()!]), 0, 1],
    ['usunięcie na zawsze jednej z grupy', async () => expect(purge(await ticket([v.group[1]!]))).toBe(0), 1, 1],
    // Nobody touched the thing itself, and it has another size now.
    ['druga nazwa pliku znika', () => rmSync(`${v.dir}\\inna.txt`), 0, 1, 1],
    ['powrót całej grupy', () => back(more), 0, 1],
  ]
  for (const [name, act, order, read, changed] of steps) {
    const mine = new Mine()
    await mine.full()
    await act()
    const r = await mine.since()
    console.log(`${name}: zmienione ${r.changed}, ubyło ${r.gone}, uporządkowane ${r.order}, odczytane ${r.list}`)
    expect(r.order, name).toBeLessThanOrEqual(order)
    expect(r.list, name).toBeLessThanOrEqual(read)
    if (changed !== undefined) expect(r.changed, name).toBe(changed)
    await mine.right(name)
  }
  await back([...v.group.slice(2), v.folder, v.named])
  await nothing()
})

test('same różnice, bez pełnego odczytu po drodze, prowadzą do tej samej listy', async () => {
  test.setTimeout(10 * 60_000)
  const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  let state = seed >>> 0
  const random = (n: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 4294967296) * n)
  }
  const dir = fresh('Różnice'), aside = fresh('Na boku')
  const mine = new Mine()
  await mine.full()
  let away: [string, string][] = []
  /** The place of a thing goes with the last one that lies in it; then there is nowhere to put this one back. */
  const home = (): void => {
    for (const [from, to] of away) if (existsSync(dirname(to))) renameSync(from, to)
    away = []
  }
  console.log(`ziarno ${seed}`)
  for (let n = 0; n < 60; n++) {
    const ids = [...mine.items.keys()], some = ids.length ? ids[random(ids.length)]! : ''
    const what = ids.length < 20 ? 0 : random(7)
    if (what === 0) await put(files(dir, 12 + random(20), `r${n}`))
    else if (what === 1) await put(files(dir, 1 + random(4), `s${n}`))
    else if (what === 2) await back([some])
    else if (what === 3) await back(ids.filter((_, i) => i % 3 === n % 3))
    else if (what === 4) expect(purge(await ticket([some]))).toBe(0)
    else if (what === 5) {
      away.push([`${aside}\\${n}`, itemOf(some)])
      renameSync(itemOf(some), away.at(-1)![0])
    } else home()
    await mine.since()
    if (n % 6 === 5) await mine.right(`ziarno ${seed}, krok ${n}, ${what}`)
  }
  home()
  await mine.since()
  await mine.right(`ziarno ${seed}, koniec`)
  await back([...mine.items.keys()])
  await nothing()
})

test('rzecz z grupy zabrana i oddana dwa razy, gdy inny program trzyma ją otwartą, za każdym razem znika z listy i wraca na nią', async () => {
  const ids = await put(files(fresh('Trzymana rzecz'), 12)), item = itemOf(ids[5]!), away = `${fresh('Na boku')}\\piąta`
  const mine = new Mine()
  await mine.full()
  const fd = openSync(item, 'r')
  try {
    // Without a full reading in between: that would not need to be told of anything.
    for (const n of [1, 2]) {
      renameSync(item, away)
      expect(await mine.since(), `zabrana ${n}`).toMatchObject({ gone: 1, changed: 0 })
      expect(mine.items.has(ids[5]!)).toBe(false)
      renameSync(away, item)
      expect(await mine.since(), `oddana ${n}`).toMatchObject({ gone: 0, changed: 1 })
      expect(mine.items.has(ids[5]!)).toBe(true)
    }
  } finally {
    closeSync(fd)
  }
  await mine.since()
  await mine.right('po wszystkim')
  await back(ids)
  await nothing()
})

test('opis, który ktoś trzyma otwarty do pisania, jest czytany za każdym razem', async () => {
  const v = await variety('Trzymany opis'), group = `${HOLD}\\${groupOf(v.group[0]!)}`
  const mine = new Mine()
  // Without the second copy, the first one is all that the group has.
  const copy = `${group}\\meta.kopia.json`, second = readFileSync(copy)
  writeFileSync(copy, 'x')
  for (const [file, gone] of [[`${HOLD}\\${v.file}\\meta.json`, 1], [`${group}\\meta.json`, v.group.length]] as const) {
    const good = readFileSync(file)
    const fd = openSync(file, 'r+')
    try {
      await mine.full()
      const count = mine.items.size
      // Only the first of these leaves a trace in the log of the disk.
      for (let i = 0; i < 3; i++) {
        writeSync(fd, Buffer.from([good[40]! ^ 1]), 0, 1, 40)
        await mine.since()
        expect(mine.items.size, `${file} ${i}`).toBe(count - gone)
        writeSync(fd, good, 40, 1, 40)
        await mine.since()
        expect(mine.items.size, `${file} ${i}`).toBe(count)
      }
    } finally {
      closeSync(fd)
    }
    await mine.since()
    expect((await mine.since()).order).toBe(0)
    await mine.right(file)
  }
  writeFileSync(copy, second)
  await back([...v.group, v.folder, v.file, v.named])
  await nothing()
})

/** Lets everybody write in this folder, and touches nothing in it: icacls goes on to the files there, and each of them tells of its own change. */
const letIn = (path: string): void =>
  void ps(`
    Add-Type -Namespace Rs -Name Folder -MemberDefinition '[DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SetFileSecurity(string path, uint what, byte[] rights);'
    $d = New-Object Security.AccessControl.RawSecurityDescriptor ((Get-Acl -LiteralPath '${path}').Sddl)
    $d.DiscretionaryAcl.InsertAce($d.DiscretionaryAcl.Count, (New-Object Security.AccessControl.CommonAce ([Security.AccessControl.AceFlags]::None), ([Security.AccessControl.AceQualifier]::AccessAllowed), 0x1301BF, (New-Object Security.Principal.SecurityIdentifier 'S-1-5-32-545'), $false, $null))
    $b = New-Object byte[] $d.BinaryLength
    $d.GetBinaryForm($b, 0)
    if (-not [Rs.Folder]::SetFileSecurity('${path}', 4, $b)) { throw (New-Object ComponentModel.Win32Exception) }`)
test('prawa otwarte drugi raz, gdy ktoś cały czas trzyma folder, też wracają', async () => {
  const v = await variety('Trzymany folder'), mine = new Mine()
  for (const path of [`${HOLD}\\${v.file}`, `${HOLD}\\${groupOf(v.group[0]!)}`, `${HOLD}\\${groupOf(v.group[0]!)}\\item`]) {
    const was = sddl(path)
    // Somebody looks at it in a window of Explorer all the time: until he closes it, Windows notes each kind of change only once.
    const fd = openSync(path, 'r')
    try {
      await mine.full()
      for (let i = 0; i < 3; i++) {
        letIn(path)
        expect(sddl(path), path).not.toBe(was)
        await mine.since()
        expect(sddl(path), `${path} ${i}`).toBe(was)
        // The files in it got their rights back as well, and tell of that. After it only the folder can tell of the next time.
        await mine.since()
        expect((await mine.since()).order, `${path} ${i}`).toBe(0)
      }
    } finally {
      closeSync(fd)
    }
    await mine.since()
    await mine.right(path)
  }
  await back([...v.group, v.folder, v.file, v.named])
  await nothing()
})

/** The log Windows keeps of a disk. */
const usn = (...args: string[]): string => {
  const r = run('fsutil.exe', ['usn', ...args])
  if (r.code !== 0) throw new Error(r.out)
  return r.out
}
test('dysk bez dziennika zmian jest czytany za każdym razem, a dziennik założony na nowo nie udaje starego', async () => {
  const v = await variety('Bez dziennika'), mine = new Mine()
  const aside = fresh('Na boku'), item = itemOf(v.group[3]!)
  await mine.full()
  usn('deletejournal', '/d', 'T:')
  try {
    for (let i = 0; i < 2; i++) {
      // Four places: the group and the three others.
      expect(await mine.since()).toMatchObject({ changed: 0, gone: 0, order: 4, list: 33 })
    }
    renameSync(item, `${aside}\\trzecia`)
    expect(await mine.since()).toMatchObject({ changed: 0, gone: 1, order: 4 })
  } finally {
    usn('createjournal', 'm=8388608', 'a=1048576', 'T:')
  }
  // Nobody has noted this one in the log that is there now.
  expect(await mine.since()).toMatchObject({ changed: 0, gone: 0, order: 4 })
  renameSync(`${aside}\\trzecia`, item)
  expect(await mine.since()).toMatchObject({ changed: 1, gone: 0, order: 1 })
  expect(await mine.since()).toMatchObject({ changed: 0, gone: 0, order: 0, list: 1 })
  await mine.right('nowy dziennik')
  await back([...v.group, v.folder, v.file, v.named])
  await nothing()
})

// With 0 the log has no change in it yet when the list is read for the first time.
for (const before of [0, 1]) test(`gdy dziennik zmian dysku zgubił początek, czytane jest wszystko (zmian przed pierwszą listą: ${before})`, async () => {
  const v = await variety('Krótki dziennik'), mine = new Mine()
  const aside = fresh('Na boku'), item = itemOf(v.group[3]!)
  /** Its first and its next number, whatever the language of Windows: after the number of the log itself. */
  const ends = (): bigint[] => [...usn('queryjournal', 'T:').matchAll(/0x[0-9a-f]+/gi)].slice(1, 3).map(([n]) => BigInt(n))
  try {
    for (let i = 0; ; i++) {
      expect(i, 'Windows za każdym razem coś dopisuje').toBeLessThan(20)
      usn('deletejournal', '/d', 'T:')
      usn('createjournal', 'm=1048576', 'a=131072', 'T:')
      if (before > 0) writeFileSync(`${aside}\\przedtem.txt`, 'x')
      await mine.full()
      await mine.since()
      expect((await mine.since()).order).toBe(0)
      // Empty after the last look as well, or that look began at a later change and this is the other case.
      if ((ends()[1]! > 0n) === before > 0) break
    }
    const from = ends()[1]!
    renameSync(item, `${aside}\\trzecia`)
    for (let i = 0; ends()[0]! <= from; i++) {
      expect(i, 'dziennik się nie skraca').toBeLessThan(200)
      for (let k = 0; k < 500; k++) writeFileSync(`${aside}\\obok.txt`, 'x')
      await new Promise((go) => setTimeout(go, 200))
    }
    expect(await mine.since()).toMatchObject({ changed: 0, gone: 1, order: 4 })
    await mine.right('dziennik bez początku')
    renameSync(`${aside}\\trzecia`, item)
    expect(await mine.since()).toMatchObject({ changed: 1, gone: 0 })
  } finally {
    usn('deletejournal', '/d', 'T:')
    usn('createjournal', 'm=8388608', 'a=1048576', 'T:')
  }
  await back([...v.group, v.folder, v.file, v.named])
  await nothing()
})

test('nieznana wersja listy i różnica, która się nie mieści, dają zwykłą pierwszą stronę', async () => {
  test.setTimeout(5 * 60_000)
  const dir = fresh(`Długie nazwy ${'x'.repeat(150)}`)
  const first = (await good('q.list', { offset: 0 })) as unknown as Difference & Page
  const unknown = await good('q.list', { offset: 0, since: 'f'.repeat(32) })
  expect(unknown).toMatchObject({ items: [], total: 0, version: first.version })
  expect(unknown).not.toHaveProperty('since')
  for (const args of [{ since: 'x' }, { since: 5 }, { since: `${'f'.repeat(31)}F` }, { since: first.version, offset: 1 }]) expect(await pipe.ask('q.list', { offset: 0, ...args }, LONG), JSON.stringify(args)).toMatchObject({ ok: false, code: 'argument' })

  const paths = files(dir, 1000, 'n'.repeat(60))
  // More letters than one order may have, and than one answer.
  const ids = [...(await put(paths.slice(0, 500))), ...(await put(paths.slice(500)))]
  const all = (await good('q.list', { offset: 0, since: first.version })) as unknown as Page & Difference
  expect(all).not.toHaveProperty('since')
  expect(all).not.toHaveProperty('changed')
  expect(all.total).toBe(1000)
  expect(all.items.length).toBeLessThan(1000)
  // The pages go on from there, and then one thing is a difference again. An answer that was lost can be asked for once more.
  const next = (await good('q.list', { offset: all.items.length })) as unknown as Page & Difference
  expect(next.version).toBe(all.version)
  await back([ids[0]!])
  for (let i = 0; i < 2; i++) expect(await good('q.list', { offset: 0, since: all.version })).toMatchObject({ since: all.version, changed: [], gone: [ids[0]], total: 999 })
  await back(ids.slice(1, 500))
  await back(ids.slice(500))
  await nothing()
})

// ------------------------------------------------------------------ the disk

async function smallDisk(file: string, letter: string, body: () => Promise<void>, megabytes = 80): Promise<void> {
  detach(file)
  try {
    diskpart([`create vdisk file=${file} maximum=${megabytes} type=fixed`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick', `assign letter=${letter}`])
    await ready(`${letter}:\\`)
    await body()
  } finally {
    rmSync(POINT, { force: true })
    await stopService(TEST)
    detach(file)
  }
}

for (const [point, what] of [['group.meta', 'opis jest na dysku, zanim coś się ruszy'], ['group.journal', 'każda rzecz jest w kwarantannie razem z opisem'], ['group.back.journal', 'każda rzecz jest na swoim miejscu']] as const)
  test(`zanik prądu w chwili „${point}” na innym dysku niż dziennik: ${what}`, async () => {
    test.setTimeout(3 * 60_000)
    const image = 'D:\\rs-grupa-obraz.vhd', names = Array.from({ length: 40 }, (_, i) => `plik ${i}.txt`)
    let group = ''
    detach(image)
    try {
      diskpart([`create vdisk file=${image} maximum=80 type=fixed`])
      await smallDisk('D:\\rs-grupa-dysk.vhd', 'V', async () => {
        mkdirSync('V:\\Razem')
        for (const n of names) writeFileSync(`V:\\Razem\\${n}`, n.slice(0, -4))
        const number = ps('(Get-Partition -DriveLetter V).DiskNumber')
        const items = await wishes(names.map((n) => `V:\\Razem\\${n}`))
        const ids = point === 'group.back.journal' ? (await putAs(items)).map((r) => r.id!) : []
        // What came before is on the disk by then; what comes now only if the program waits for it.
        ps('Write-VolumeCache V')
        stopAt(point)
        const asked = ids.length ? pipe.ask('q.restore', { ids }, LONG) : pipe.ask('q.put', { items, reason: 'x', keep: [] }, LONG)
        await waitHere()
        const r = run(exe('helper-test', 'rs-service'), ['selftest-image', `\\\\.\\PhysicalDrive${number}`, image])
        goOn()
        expect(r.code, r.out).toBe(0)
        group = groups(`V:\\${STORE}`)[0]!
        const answer = await asked
        expect(answer).toMatchObject({ ok: true })
        expect((answer.results as { error?: string }[]).filter((x) => x.error)).toEqual([])
      })
      diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', 'assign letter=V'])
      const entry = `V:\\${STORE}\\${group}`
      const there = readdirSync('V:\\Razem').filter((n) => readFileSync(`V:\\Razem\\${n}`, 'utf8') === n.slice(0, -4))
      if (point === 'group.back.journal') expect(there.sort()).toEqual([...names].sort())
      else {
        const meta = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as { things: unknown[] }
        expect(meta.things).toHaveLength(40)
        expect(readFileSync(`${entry}\\meta.kopia.json`, 'utf8')).toBe(readFileSync(`${entry}\\meta.json`, 'utf8'))
        expect(statSync(`${entry}\\stan.jsonl`).size).toBe(4096)
      }
      if (point === 'group.journal') {
        expect(there).toEqual([])
        expect(readdirSync(`${entry}\\item`).map((n) => readFileSync(`${entry}\\item\\${n}`, 'utf8')).sort()).toEqual(names.map((n) => n.slice(0, -4)).sort())
      }
    } finally {
      detach(image)
    }
  })

for (const [point, what] of [['purge.deleted', 'zanim zniknie pierwsza rzecz, na dysku jest zapis, że usuwanie trwa'], ['purge.journal', 'rzeczy, o których mówi dziennik, naprawdę nie ma']] as const)
  test(`zanik prądu w chwili „${point}” na innym dysku niż dziennik: ${what}`, async () => {
    test.setTimeout(3 * 60_000)
    const image = 'D:\\rs-grupa-obraz.vhd'
    let group = ''
    detach(image)
    try {
      diskpart([`create vdisk file=${image} maximum=80 type=fixed`])
      await smallDisk('D:\\rs-grupa-dysk.vhd', 'V', async () => {
        const ids = await put(files('V:\\Razem', 40))
        group = groups(`V:\\${STORE}`)[0]!
        const number = ps('(Get-Partition -DriveLetter V).DiskNumber')
        const t = await ticket(ids)
        ps('Write-VolumeCache V')
        stopAt(point)
        const end = purgeBeside(t)
        await waitHere()
        const r = run(exe('helper-test', 'rs-service'), ['selftest-image', `\\\\.\\PhysicalDrive${number}`, image])
        goOn()
        expect(r.code, r.out).toBe(0)
        expect(await end).toBe(0)
      })
      diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', 'assign letter=V'])
      const entry = `V:\\${STORE}\\${group}`
      expect(readFileSync(`${entry}\\stan.jsonl`, 'utf8')).toMatch(/"usuwanie".*"0-39"/)
      // The first file may or may not have been on its way out of the log of NTFS by then.
      if (point === 'purge.deleted') expect(readdirSync(`${entry}\\item`).length).toBeGreaterThanOrEqual(39)
      else expect(readdirSync(`${entry}\\item`)).toEqual([])
    } finally {
      detach(image)
    }
  })

/** Not one byte is left on it. */
function fill(letter: string): void {
  const h = openSync(`${letter}:\\zapychacz.bin`, 'a')
  for (let size = 16 << 20; size >= 512; ) try { writeSync(h, Buffer.alloc(size)) } catch { size /= 2 }
  fsyncSync(h)
  closeSync(h)
  expect(statfsSync(`${letter}:\\`).bfree).toBe(0)
}

test('dysk pełny do ostatniego bajtu: z grupy da się usuwać na zawsze, także wiele razy po jednej rzeczy', async () => {
  test.setTimeout(6 * 60_000)
  await smallDisk('D:\\rs-grupa-pelny.vhd', 'V', async () => {
    const ids = await put(files('V:\\Pelny', 200))
    expect(groups(`V:\\${STORE}`)).toHaveLength(1)
    // Files this small take no place of their own, so each leaves the disk as full as it was; and each says something in the list.
    for (let i = 0; i < 40; i++) {
      fill('V')
      const t = await ticket([ids[i]!])
      expect(purge(t), `rzecz ${i}: ${JSON.stringify(await purging(t))}`).toBe(0)
    }
    fill('V')
    expect(purge(await ticket(ids.slice(40)))).toBe(0)
    expect(held(`V:\\${STORE}`)).toEqual([])
    expect((await list()).total).toBe(0)
  })
})

test('dysk pełny do ostatniego bajtu: nic się nie rusza i jest zdanie dlaczego, a to, co już leży w grupie, wraca', async () => {
  test.setTimeout(4 * 60_000)
  await smallDisk('D:\\rs-grupa-pelny.vhd', 'V', async () => {
    const hold = `V:\\${STORE}`
    mkdirSync('V:\\Pelny')
    const make = (text: string): string[] => Array.from({ length: 300 }, (_, i) => {
      const p = `V:\\Pelny\\${text} ${i}.txt`
      writeFileSync(p, `${text} ${i}`)
      return p
    })
    const inside = make('w środku'), beside = make('obok')
    const ids = await put(inside)
    expect(groups(hold)).toHaveLength(1)
    const items = await wishes(beside)
    fill('V')
    const refused = await putAs(items)
    expect(new Set(refused.map((r) => r.code))).toEqual(new Set(['pelny']))
    expect(refused.every((r) => !r.id && /Kosz/.test(r.error!))).toBe(true)
    expect(beside.filter((p) => !existsSync(p))).toEqual([])
    expect(groups(hold)).toHaveLength(1)
    fill('V')
    // A hundred times: each of them says something in the list of the group, which has to have room for it.
    for (let i = 0; i < 100; i++) await back([ids[i]!])
    await back(ids.slice(100))
    expect(inside.filter((p) => !existsSync(p))).toEqual([])
    expect(held(hold)).toEqual([])
  })
})
