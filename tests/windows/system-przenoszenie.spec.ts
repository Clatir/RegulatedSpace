/**
 * move.start and cloud.free on a real Windows: what the copy keeps, and that the original is whole whatever happens. The
 * trees are made and described by a program of the test (helper/tests/move-windows), not by the code under test. The new
 * disk is a virtual one. Windows CI only.
 */
import { expect, test } from '@playwright/test'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { appendFileSync, closeSync, existsSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { CloudFreed, MoveDone } from '../../src/shared/files'
import { Agent, agentAs, makeAccount, prepare, ps, PROGRAMS, ROOT, run, SHARED, sleep, type Line } from './tools'

const FROM = `${ROOT}\\przenoszenie`
const VHD = `${ROOT}\\dysk-docelowy.vhdx`
const LETTER = 'V'
const DISK = `${LETTER}:\\`
const PROBA = join(PROGRAMS, 'proba.exe')
const LIMITS = { from: FROM, to: DISK }
const TEMPORARY = /^~RegulatedSpace [0-9a-f]{32}\.tmp$/

const proba = (...args: string[]): string => {
  // Five thousand lines are more than the megabyte `run` takes.
  const r = spawnSync(PROBA, args, { encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  if (r.status !== 0) throw new Error(`proba ${args.join(' ')}: ${r.stdout.slice(0, 2000)}${r.stderr}${r.error ? String(r.error) : ''}`)
  return r.stdout + r.stderr
}
/** Everything about the original, also what a copy cannot have. */
const exact = (path: string): string => proba('picture', path, 'exact')
/** Nobody may keep the date of the last opening of a file that may only be read. */
const picture = (path: string): string =>
  proba('picture', path)
    .split('\n')
    .map((l) => (l.startsWith('\\Tylko odczyt') ? l.replace(/ \| otw \d+/, '') : l))
    .join('\n')
const same = (is: string, was: string, what: string): void => {
  if (is === was) return
  const fields = (text: string): Map<string, string[]> => new Map(text.trim().split('\n').map((l) => l.split(' | ')).map((f) => [f[0]!, f.slice(1)]))
  const a = fields(is)
  const b = fields(was)
  const lines: string[] = []
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const [now, before] = [a.get(path), b.get(path)]
    const differs = (x: string[] | undefined, y: string[] | undefined): string => (x ? x.filter((f) => !y?.includes(f)).join(' | ').slice(0, 400) : 'nie ma')
    const [is, was] = [differs(now, before), differs(before, now)]
    if (is || was) lines.push(`${path.length > 90 ? `${path.slice(0, 40)}…${path.slice(-40)}` : path}\n    jest: ${is}\n    było: ${was}`)
  }
  throw new Error(`${what} (${lines.length}):\n${lines.slice(0, 12).join('\n')}`)
}
/**
 * Everything of the original as before. In the folder where the account may not write attributes Windows notes the opening and
 * lets nobody take it back; reading leaves that one date behind there, and nowhere else.
 */
const untouched = (path: string, before: string, what: string): void => {
  const known = (text: string): string => text.replace(/^(\\Tylko odczyt.*?) \| otw \d+/gm, '$1')
  same(known(exact(path)), known(before), what)
}
const diskpart = (...lines: string[]): void => {
  const file = `${ROOT}\\diskpart.txt`
  writeFileSync(file, lines.join('\r\n'))
  const r = run('diskpart.exe', ['/s', file])
  if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
}
const attach = (): void => {
  diskpart(`select vdisk file=${VHD}`, 'attach vdisk')
  for (let i = 0; i < 100 && !existsSync(DISK); i++) ps('Start-Sleep -Milliseconds 100')
}
const detach = (): void => diskpart(`select vdisk file=${VHD}`, 'detach vdisk')
const leftovers = (): string[] => readdirSync(DISK).filter((n) => n.startsWith('~RegulatedSpace'))
/** What the program knows it left behind; asking removes nothing. */
const left = async (): Promise<string[]> => {
  const r = await agent.ask('move.left')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return (r.items as { id: string; path: string }[]).map((i) => i.path)
}
const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))

test.beforeAll(() => {
  prepare()
  const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  if (csc.code !== 0) throw new Error(csc.out)
  // The disk should note every opening of a file, so that one left behind by reading would be seen.
  console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out, run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)
  run('reg.exe', ['add', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'NtfsEnableDirCaseSensitivity', '/t', 'REG_DWORD', '/d', '1', '/f'])
  // A failed test starts this file anew.
  if (existsSync(VHD)) {
    if (!existsSync(DISK)) attach()
    return
  }
  mkdirSync(FROM, { recursive: true })
  diskpart(`create vdisk file=${VHD} maximum=1200 type=expandable`, `select vdisk file=${VHD}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick label=RSCEL', `assign letter=${LETTER}`)
})
test.afterAll(() => {
  if (existsSync(DISK)) detach()
})

const FIRST = 'on a freshly formatted disk the copy has its own rights and those every new file there gets'
let marked = false
/**
 * A freshly formatted disk does not mark what a file took over from its folder, so rights from the disk look like the file's
 * own. From here on it marks them, as one whose rights somebody has once set in Windows. Each machine of the area gets its own
 * new disk, and only the first test is about one without the mark.
 */
test.beforeEach(({}, info) => {
  if (marked || info.title === FIRST) return
  ps(`icacls '${DISK}' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  expect(ps(`(Get-Acl -LiteralPath '${DISK}').GetSecurityDescriptorSddlForm('Access')`), 'dysk miał dostać znak dziedziczenia').toContain('AI')
  marked = true
})

let agent: Agent
/** The build with the limits of a test. */
async function fresh(): Promise<Agent> {
  agent = Agent.open('helper-test')
  expect(await agent.ask('init')).toMatchObject({ ok: true })
  return agent
}
test.afterEach(async () => agent?.close())

interface Pause {
  at: 'checked' | 'copied' | 'compared' | 'ready' | 'renamed' | 'named'
  then: () => void | Promise<void>
}
/** One move to its end, with something done in a pause. */
async function move(path: string, to: string, pause?: Pause, limits: Record<string, unknown> = LIMITS): Promise<Line> {
  const before = agent.lines.length
  const started = await agent.ask('move.start', { path, to, test: { ...limits, pause: pause?.at } })
  if (!started.ok) return started
  if (pause) {
    await agent.until((l) => agent.lines.indexOf(l) >= before && l.type === 'move.test' && l.moveId === started.moveId, 120_000)
    await pause.then()
    await agent.ask('move.test.go')
  }
  return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
}
/** A copy is as true as to have the folder nobody may write to or delete from. */
const wipe = (copy: string): void => {
  const closed = `${copy}\\Tylko odczyt`
  if (existsSync(closed)) run('icacls.exe', [closed, '/reset', '/T', '/Q'])
  rmSync(copy, { recursive: true, force: true })
}
const tree = (name: string, megabytes: number): string => {
  const path = `${FROM}\\${name}`
  if (!existsSync(path)) {
    const made = proba('tree', path, String(megabytes))
    console.log(made)
    expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  }
  return path
}

test(FIRST, async () => {
  // Such a disk does not mark what a file took over from its folder, and Windows then does not add it to a given list.
  const path = `${FROM}\\prawa`
  mkdirSync(path, { recursive: true })
  for (const n of ['zwykły.txt', 'własne.txt']) writeFileSync(`${path}\\${n}`, 'x')
  ps(`icacls '${path}\\własne.txt' /grant '*S-1-5-32-546:R' | Out-Null`)
  mkdirSync(`${DISK}wzór`)
  writeFileSync(`${DISK}wzór\\plik.txt`, 'x')
  await fresh()
  expect(await move(path, `${DISK}prawa`)).toMatchObject({ type: 'move.done' })
  const places = [DISK, `${DISK}prawa`, `${DISK}wzór`, `${DISK}prawa\\zwykły.txt`, `${DISK}wzór\\plik.txt`, `${DISK}prawa\\własne.txt`]
  const rights = ps(places.map((p) => `(Get-Acl -LiteralPath '${p}').GetSecurityDescriptorSddlForm('Access')`).join('; ')).split(/\r?\n/)
  console.log(places.map((p, i) => `${p} ${rights[i]}`).join('\n'))
  expect(rights).toHaveLength(places.length)
  expect(rights[0], 'dysk miał być bez znaku dziedziczenia').not.toContain('AI')
  expect(rights[1]).toBe(rights[2])
  expect(rights[3]).toBe(rights[4])
  const entries = (sddl: string): string[] => sddl.match(/\([^)]*\)/g)!.map((e) => e.replace(/^\(A;ID;/, '(A;;'))
  expect(entries(rights[5]!)).toEqual(['(A;;FR;;;BG)', ...entries(rights[4]!)])
})

test('a copy has everything the original has, and the original is as it was', async () => {
  const path = tree('Wszystko', 64)
  const before = exact(path)
  const was = picture(path)
  // A program killed in another test on this machine may have left a line of its own there.
  const journal = `${process.env.LOCALAPPDATA}\\RegulatedSpace Test\\move.json`
  rmSync(journal, { force: true })
  await fresh()
  const from = Date.now()
  const end = await move(path, `${DISK}Wszystko`)
  console.log(`przeniesienie: ${Date.now() - from} ms`, JSON.stringify(end))
  expect(end).toMatchObject({ type: 'move.done', path, to: `${DISK}Wszystko`, shared: false })
  same(picture(`${DISK}Wszystko`), was, 'kopia różni się od oryginału')
  untouched(path, before, 'oryginał się zmienił')
  expect(leftovers()).toEqual([])
  const record = BigInt(ps(`(fsutil file queryFileID '${path}') -replace '.*0x','0x' -replace '\\s',''`).trim())
  const done = end as unknown as MoveDone
  expect(BigInt(done.record) | (BigInt(done.seq) << 48n)).toBe(record & 0xffffffffffffffffn)
  const progress = agent.lines.filter((l) => l.type === 'move.progress')
  expect(new Set(progress.map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  for (let i = 1; i < progress.length; i++) expect(Number(progress[i]!.done)).toBeGreaterThanOrEqual(Number(progress[i - 1]!.done))
  // move.json holds nothing once everything has ended.
  expect(statSync(journal).size).toBe(0)
})

test('large files of any length arrive whole, written past the memory of Windows and through it', async () => {
  const path = `${FROM}\\Duże`
  mkdirSync(path, { recursive: true })
  const KB = 1024
  const MB = KB * KB
  // Past its memory Windows writes whole pages only, so the last one of each is cut off afterwards.
  for (const [i, size] of [MB - 1, MB, MB + 1, 4 * MB - 1, 4 * MB, 4 * MB + 4095, 9 * MB + 13].entries()) {
    const data = Buffer.alloc(size)
    for (let at = 0; at < size; at += 509) data[at] = (at / 509 + i * 37) % 251
    data[size - 1] = 77
    writeFileSync(`${path}\\${i}.bin`, data)
    writeFileSync(`${path}\\${i}.bin:opis`, data)
  }
  const before = exact(path)
  const was = picture(path)
  await fresh()
  for (const arm of [false, true]) {
    const what = arm ? 'przez pamięć Windowsa' : 'z pominięciem pamięci Windowsa'
    const r = await move(path, `${DISK}Duże`, undefined, { ...LIMITS, arm })
    expect(r, `${what}: ${JSON.stringify(r)}`).toMatchObject({ type: 'move.done', files: 7 })
    same(picture(`${DISK}Duże`), was, what)
    untouched(path, before, `${what}: oryginał się zmienił`)
    wipe(`${DISK}Duże`)
  }
})

test('a single file moves too, to a folder and under a new name', async () => {
  const path = `${FROM}\\jeden plik.bin`
  proba('tree', `${FROM}\\Do pliku`, '8')
  renameSync(`${FROM}\\Do pliku\\ze strumieniem.txt`, path)
  mkdirSync(`${DISK}Archiwum`, { recursive: true })
  const before = exact(path)
  await fresh()
  expect(await move(path, `${DISK}Archiwum\\Nowa nazwa.bin`)).toMatchObject({ type: 'move.done', files: 1 })
  same(picture(`${DISK}Archiwum\\Nowa nazwa.bin`), picture(path), 'kopia pliku')
  untouched(path, before, 'oryginał')
})

test('what cannot be moved is refused before anything is written', async () => {
  await fresh()
  const make = (name: string, script = ''): string => {
    const p = `${FROM}\\odmowy\\${name}`
    mkdirSync(p, { recursive: true })
    writeFileSync(`${p}\\plik.txt`, 'treść')
    if (script) ps(script.replaceAll('$p', p))
    return p
  }
  const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
    const r = await move(path, to)
    expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
    expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  }
  const plain = make('zwykły')
  mkdirSync(`${DISK}zajęte`, { recursive: true })
  await refused(plain, `${DISK}zajęte`, 'odmowa', 'jest już coś o nazwie')
  await refused(plain, `${DISK}nie ma\\x`, 'brak', 'Nie ma takiego')
  await refused(`${FROM}\\nie ma`, `${DISK}x`, 'brak', 'Nie ma takiego')
  await refused(plain, `${DISK}nul`, 'odmowa', 'zastrzeżona')
  await refused(plain, 'x', 'argument', 'pełną ścieżką')
  await refused('C:\\Windows\\System32\\drivers', `${DISK}x`, 'odmowa', 'folder Windowsa')
  await refused(make('junction', "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  await refused(make('symlink', "New-Item -ItemType SymbolicLink '$p\\link.txt' -Target '$p\\plik.txt' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), `${DISK}x`, 'odmowa', 'repozytorium')
  await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, `${DISK}x`, 'odmowa', 'repozytorium')
  writeFileSync(`${make('maszyna', "New-Item -ItemType Directory '$p\\w środku' | Out-Null")}\\w środku\\dysk.vhdx`, 'x')
  await refused(`${FROM}\\odmowy\\maszyna`, `${DISK}x`, 'odmowa', 'maszyny wirtualnej')
  await refused(`${FROM}\\odmowy\\maszyna`, `${DISK}x`, 'odmowa', '(maszyna\\w środku\\dysk.vhdx)')
  await refused(`${FROM}\\odmowy\\maszyna\\w środku\\dysk.vhdx`, `${DISK}x`, 'odmowa', 'maszyny wirtualnej')
  await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), `${DISK}x`, 'odmowa', 'zaszyfrowane')
  const open = openSync(`${plain}\\plik.txt`, 'r+')
  await refused(plain, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  await refused(`${plain}\\plik.txt`, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  closeSync(open)
  const small = Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 60 * 1024 * 1024
  ps(`fsutil file createnew '${DISK}zapchaj.bin' ${small} | Out-Null`)
  await refused(plain, `${DISK}x`, 'odmowa', 'za mało miejsca')
  rmSync(`${DISK}zapchaj.bin`)
  expect(readdirSync(DISK).filter((n) => n === 'x')).toEqual([])
  expect(leftovers()).toEqual([])
})

test('what the window should say before the start: other accounts and a cloud', async () => {
  await fresh()
  const notes = async (path: string, to: string): Promise<string[]> => {
    const r = await agent.ask('move.check', { path, to, test: LIMITS })
    expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
    return r.notes as string[]
  }
  // As in the folder of an account: nobody but it, Windows and the administrators, and everything inside takes that over.
  const mine = `${FROM}\\tylko moje`
  mkdirSync(mine, { recursive: true })
  ps(`icacls '${mine}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "$([Security.Principal.WindowsIdentity]::GetCurrent().User.Value | ForEach-Object { "*$_" }):(OI)(CI)F" | Out-Null`)
  mkdirSync(`${mine}\\Umowy`)
  writeFileSync(`${mine}\\umowa.pdf`, 'x')
  for (const path of [`${mine}\\umowa.pdf`, `${mine}\\Umowy`]) expect(await notes(path, `${DISK}x`), path).toEqual([expect.stringContaining('inne konta tego komputera')])
  // This one keeps its closed list of rights also on the new disk.
  expect(await notes(mine, `${DISK}x`)).toEqual([])
  ps(`icacls '${mine}' /grant '*S-1-5-32-545:(OI)(CI)R' | Out-Null`)
  expect(await notes(`${mine}\\umowa.pdf`, `${DISK}x`)).toEqual([])

  // Only a name that looks like a cloud's: a warning.
  mkdirSync(`${mine}\\Dysk Google`)
  expect(await notes(`${mine}\\Dysk Google`, `${DISK}x`)).toEqual([expect.stringContaining('znikną też z chmury')])
  // Where the quarantine would not take the original from, it says so now and not after the copying.
  const no = async (path: string, why: string): Promise<void> => expect(await agent.ask('move.check', { path, to: `${DISK}x`, test: LIMITS }), path).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining(why) })
  mkdirSync(`${mine}\\Mój dysk`)
  await no(`${mine}\\Mój dysk`, 'synchronizowany')
  for (const mark of ['.tmp.driveupload', '.tmp.drivedownload', '.sync']) {
    mkdirSync(`${mine}\\Kopia${mark}\\${mark}`, { recursive: true })
    writeFileSync(`${mine}\\Kopia${mark}\\umowa.pdf`, 'x')
    for (const path of [`${mine}\\Kopia${mark}`, `${mine}\\Kopia${mark}\\umowa.pdf`]) await no(path, 'synchronizowany')
  }
  for (const n of ['objects', 'refs']) mkdirSync(`${mine}\\gołe\\${n}`, { recursive: true })
  writeFileSync(`${mine}\\gołe\\opis.txt`, 'x')
  expect(await agent.ask('move.check', { path: `${mine}\\gołe\\opis.txt`, to: `${DISK}x`, test: LIMITS })).toMatchObject({ ok: true })
  writeFileSync(`${mine}\\gołe\\HEAD`, 'ref: refs/heads/main')
  await no(`${mine}\\gołe\\opis.txt`, 'repozytorium')
  mkdirSync(`${DISK}Inna chmura\\.tmp.driveupload`, { recursive: true })
  expect(await notes(`${mine}\\Umowy`, `${DISK}Inna chmura\\x`)).toEqual([expect.stringContaining('zostaną tam wysłane')])
  expect(await agent.ask('move.check', { path: `${mine}\\Umowy`, to: `${DISK}Inna chmura`, test: LIMITS })).toMatchObject({ ok: false, code: 'odmowa' })
  expect(readdirSync(`${DISK}Inna chmura`)).toEqual(['.tmp.driveupload'])
})

test('the ordinary build follows its rules on places and moves a file', async () => {
  agent = Agent.open('helper')
  await agent.ask('init')
  const start = (path: string, to: string): Promise<Line> => agent.ask('move.start', { path, to })
  const path = `${FROM}\\zwykła wersja.txt`
  writeFileSync(path, 'treść')
  for (const [from, to, code, why] of [
    ['C:\\Program Files\\Common Files', `${DISK}x`, 'odmowa', 'zainstalowanych programów'],
    ['C:\\ProgramData\\Microsoft', `${DISK}x`, 'odmowa', 'wspólne dla całego komputera'],
    [process.env.USERPROFILE!, `${DISK}x`, 'odmowa', 'pliki programu RegulatedSpace'],
    [`${process.env.USERPROFILE}\\Desktop`, `${DISK}x`, 'odmowa', 'Windows i programy oczekują'],
    [`${process.env.LOCALAPPDATA}\\Temp`, `${DISK}x`, 'odmowa', 'dane programów'],
    [PROGRAMS, `${DISK}x`, 'odmowa', 'Stąd działa'],
    [path, `${ROOT}\\x.txt`, 'odmowa', 'ten sam dysk'],
    [path, 'C:\\Windows\\x.txt', 'odmowa', 'Windows'],
    [path, `\\\\localhost\\c$\\x.txt`, 'odmowa', 'ten sam dysk'],
    [path, `\\\\localhost\\x.txt`, 'argument', 'pełną ścieżką']
  ] as const) {
    const r = await start(from, to)
    expect.soft(r, `${from} → ${to}`).toMatchObject({ ok: false, code })
    expect.soft(String(r.error), `${from} → ${to}`).toContain(why)
  }
  const from = Date.now()
  const started = await start(path, `${DISK}zwykła wersja.txt`)
  console.log(`odpowiedź na move.start: ${Date.now() - from} ms`)
  expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done' })
  same(picture(`${DISK}zwykła wersja.txt`), picture(path), 'kopia')
})

test('an ordinary account moves its own files', () => {
  const account = makeAccount('rsprzenosi')
  const place = `${SHARED}\\przenoszenie`
  mkdirSync(place, { recursive: true })
  mkdirSync(`${DISK}cel konta`, { recursive: true })
  ps(`icacls '${DISK}cel konta' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  const path = `${place}\\Moje`
  proba('tree', path, '8')
  const before = exact(path)
  const { lines } = agentAs(account, 'helper-test', [{ send: { cmd: 'init' } }, { send: { cmd: 'move.start', path, to: `${DISK}cel konta\\Moje`, test: { from: SHARED, to: DISK } }, wait: 'move.done' }])
  console.log(JSON.stringify(lines.at(-1)))
  same(picture(`${DISK}cel konta\\Moje`), picture(path), 'kopia')
  untouched(path, before, 'oryginał')
})

test('trouble on the way leaves the original whole and no half of a copy', async () => {
  const path = tree('Kłopoty', 40)
  const before = exact(path)
  const target = `${DISK}Kłopoty`
  await fresh()
  const temporary = (): string => join(DISK, leftovers()[0]!)
  const clean = (what: string): void => {
    untouched(path, before, `${what}: oryginał się zmienił`)
    expect(leftovers(), what).toEqual([])
  }

  await test.step('a full disk', async () => {
    const r = await move(path, target, { at: 'checked', then: () => void ps(`fsutil file createnew '${DISK}zapchaj.bin' ${Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 20 * 1024 * 1024} | Out-Null`) })
    rmSync(`${DISK}zapchaj.bin`)
    expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('skończyło się miejsce') })
    expect(r.error).toContain('Oryginał leży tam, gdzie leżał.')
    expect(existsSync(target)).toBe(false)
    clean('pełny dysk')
  })
  await test.step('a damaged copy', async () => {
    const r = await move(path, target, {
      at: 'copied',
      // A failing disk changes no date.
      then: () => void ps(`$f = '${join(temporary(), 'duży 2.bin')}'; $t = [IO.File]::GetLastWriteTimeUtc($f); $s = [IO.File]::OpenWrite($f); $s.Position = 5000000; $s.WriteByte(1); $s.WriteByte(2); $s.WriteByte(3); $s.Close(); [IO.File]::SetLastWriteTimeUtc($f, $t)`)
    })
    expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
    expect(existsSync(target)).toBe(false)
    clean('uszkodzona kopia')
  })
  await test.step('something put into the copy, and a file of it somebody worked on', async () => {
    const r = await move(path, target, {
      at: 'copied',
      then: () => {
        writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'cudze')
        appendFileSync(join(temporary(), 'duży 2.bin'), 'poprawka')
      }
    })
    console.log(r.error)
    expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining('Nie cała kopia dała się usunąć, została:') })
    untouched(path, before, 'obcy plik: oryginał się zmienił')
    const stayed = temporary()
    expect(String(r.error)).toContain(stayed)
    expect(readdirSync(stayed).sort()).toEqual(['Pusty', 'duży 2.bin'].sort())
    expect(readdirSync(join(stayed, 'Pusty'))).toEqual(['obcy.txt'])
    expect(statSync(join(stayed, 'duży 2.bin')).size).toBe(statSync(`${path}\\duży 2.bin`).size + 8)
    expect(await left()).toEqual([stayed])
    rmSync(stayed, { recursive: true })
    expect(await left()).toEqual([])
    clean('obcy plik')
  })
  await test.step('a file of the ready copy open for a while', async () => {
    const r = await move(path, target, {
      at: 'ready',
      then: () => {
        const file = openSync(join(temporary(), 'duży 2.bin'), 'r')
        setTimeout(() => closeSync(file), 8000)
      }
    })
    expect(r).toMatchObject({ type: 'move.done' })
    wipe(target)
  })
  await test.step('a file of the ready copy that stays open', async () => {
    let file = 0
    const r = await move(path, target, { at: 'ready', then: () => void (file = openSync(join(temporary(), 'duży 2.bin'), 'r')) })
    closeSync(file)
    expect(r).toMatchObject({ type: 'move.failed', code: 'uzywane', error: expect.stringContaining('Kopia jest gotowa') })
    const stayed = temporary()
    expect(String(r.error)).toContain(`Kopia leży tutaj: „${stayed}”.`)
    same(picture(stayed), picture(path), 'gotowa kopia bez nazwy')
    expect(await left()).toEqual([stayed])
    wipe(stayed)
    clean('otwarta kopia')
  })
  await test.step('cancelling', async () => {
    const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: 'copied' } })
    await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
    const second = await agent.ask('move.start', { path, to: target, test: LIMITS })
    expect(second).toMatchObject({ ok: false, code: 'zajete' })
    const other = Agent.open('helper-test')
    await other.ask('init')
    expect(await other.ask('move.start', { path, to: `${DISK}drugie okno`, test: LIMITS })).toMatchObject({ ok: false, code: 'zajete' })
    // Work under way is not something left behind.
    expect(await other.ask('move.left')).toMatchObject({ ok: false, code: 'zajete' })
    await other.close()
    expect(await agent.ask('move.cancel', { moveId: started.moveId })).toMatchObject({ ok: true })
    expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.cancelled' })
    clean('przerwanie')
  })
  await test.step('the name taken in the last moment', async () => {
    const r = await move(path, target, { at: 'ready', then: () => writeFileSync(target, 'cudze') })
    expect(r).toMatchObject({ type: 'move.failed', code: 'odmowa' })
    expect(statSync(target).size).toBe(5)
    rmSync(target)
    clean('zajęta nazwa')
  })
  await test.step('the disk goes away', async () => {
    const r = await move(path, target, { at: 'copied', then: detach })
    expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
    console.log(r.error)
    untouched(path, before, 'odłączony dysk: oryginał się zmienił')
    // Remembered also while the disk is away.
    expect(await left()).toEqual([])
    await agent.close()
    attach()
    expect(leftovers()).toHaveLength(1)
    await fresh()
    expect(await left()).toEqual([temporary()])
    wipe(temporary())
    expect(existsSync(target)).toBe(false)
  })
})

/** Enough small files that many are on their way at once, in folders; every tenth has a second and a third name in other folders. */
const many = (name: string): string => {
  const path = `${FROM}\\${name}`
  if (existsSync(path)) return path
  const inside = (folder: number, file: number): string => `${path}\\f${String(folder % 40).padStart(2, '0')}\\${String(file).padStart(3, '0')}.txt`
  for (let f = 0; f < 40; f++) {
    mkdirSync(`${path}\\f${String(f).padStart(2, '0')}`, { recursive: true })
    for (let i = 0; i < 100; i++) writeFileSync(inside(f, i), `${f} ${i} `.repeat(600 + i * 7))
  }
  for (let f = 0; f < 40; f++) for (let i = 0; i < 100; i += 10) for (const other of [13, 27]) linkSync(inside(f, i), inside(f + other, 100 + i + other))
  // One file under nine hundred names, side by side: whoever opens one of them keeps everybody out of the others.
  writeFileSync(`${path}\\jeden.txt`, 'jeden '.repeat(400))
  for (let i = 0; i < 900; i++) linkSync(`${path}\\jeden.txt`, `${path}\\jeden ${i}.txt`)
  for (let i = 0; i < 3; i++) writeFileSync(`${path}\\f0${i}\\długi.bin`, Buffer.alloc(9 * 1024 * 1024 + i * 4097, 65 + i))
  return path
}
/** What Windows has read from the disk of the copy so far; what comes from its memory does not count. */
const fromDisk = (): number => Number(ps(`(Get-CimInstance Win32_PerfRawData_PerfDisk_LogicalDisk -Filter "Name='${LETTER}:'").DiskReadBytesPersec`))

test('many files at once: names of one file, the reading back from the disk, and trouble with one of them', async () => {
  const path = many('Dużo naraz')
  const target = `${DISK}Dużo naraz`
  wipe(target)
  // Before the picture: the folders remember that somebody has read their lists. Each file counts once, by its first name.
  const first = (e: { name: string; isFile: () => boolean }): boolean => e.isFile() && !/^(1\d\d|jeden \d+)\.txt$/.test(e.name)
  const bytes = readdirSync(path, { recursive: true, withFileTypes: true }).filter(first).reduce((n, e) => n + statSync(join(e.parentPath, e.name)).size, 0)
  const before = exact(path)
  const was = picture(path)
  await fresh()
  const clean = (what: string): void => {
    untouched(path, before, `${what}: oryginał się zmienił`)
    expect(leftovers(), what).toEqual([])
    expect(existsSync(target), what).toBe(false)
  }
  /** Something done while files are on their way, as soon as the program says that it is in this phase. */
  const during = async (phase: 'copy' | 'compare', then: (moveId: unknown) => unknown): Promise<Line> => {
    const before = agent.lines.length
    const started = await agent.ask('move.start', { path, to: target, test: LIMITS })
    expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
    await agent.until((l) => agent.lines.indexOf(l) >= before && l.moveId === started.moveId && l.type === 'move.progress' && l.phase === phase, 120_000)
    await then(started.moveId)
    return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
  }

  await test.step('the copy is the same, and all of it came back from the disk', async () => {
    let read = 0
    const r = await move(path, target, { at: 'copied', then: () => void (read = fromDisk()) })
    read = fromDisk() - read
    console.log(`porównanie: ${read} B z dysku, kopia ma ${bytes} B`)
    expect(r, JSON.stringify(r)).toMatchObject({ type: 'move.done', files: 4004 })
    expect(read).toBeGreaterThanOrEqual(bytes)
    same(picture(target), was, 'kopia wielu plików naraz')
    untouched(path, before, 'oryginał się zmienił')
    wipe(target)
  })
  await test.step('one damaged copy of four thousand', async () => {
    const r = await move(path, target, {
      at: 'copied',
      then: () => void ps(`$f = '${join(DISK, leftovers()[0]!, 'f23\\041.txt')}'; $t = [IO.File]::GetLastWriteTimeUtc($f); $s = [IO.File]::OpenWrite($f); $s.Position = 2000; $s.WriteByte(1); $s.Close(); [IO.File]::SetLastWriteTimeUtc($f, $t)`)
    })
    expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
    expect(r.error).toContain('(Dużo naraz\\f23\\041.txt)')
    clean('jedna uszkodzona kopia')
  })
  await test.step('one original another program has open alone', async () => {
    let other: ChildProcess | undefined
    const r = await move(path, target, {
      at: 'checked',
      then: async () => {
        other = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${path}\\f17\\055.txt', 'Open', 'Read', 'None'); 'mam'; [Console]::In.ReadLine()`], { stdio: ['pipe', 'pipe', 'inherit'] })
        await new Promise((r) => other!.stdout!.once('data', r))
      }
    })
    other!.stdin!.end()
    await new Promise((r) => (other!.exitCode === null ? other!.once('exit', r) : r(0)))
    expect(r).toMatchObject({ type: 'move.failed', code: 'uzywane' })
    expect(r.error).toContain('(Dużo naraz\\f17\\055.txt)')
    clean('otwarty oryginał')
  })
  for (const phase of ['copy', 'compare'] as const)
    await test.step(`called off while files are on their way (${phase})`, async () => {
      const from = Date.now()
      const r = await during(phase, (moveId) => agent.ask('move.cancel', { moveId }))
      console.log(`przerwanie (${phase}): ${Date.now() - from} ms od początku`)
      expect(r).toMatchObject({ type: 'move.cancelled' })
      clean(`przerwanie: ${phase}`)
    })
  await test.step('originals written to while others are on their way', async () => {
    const r = await during('copy', () => {
      // One of the first files and one of the last. The program may be reading just this one: then once more.
      for (const file of [`${path}\\f00\\001.txt`, `${path}\\f39\\099.txt`])
        for (const end = Date.now() + 10_000; ; )
          try {
            appendFileSync(file, 'dopisane')
            break
          } catch (e) {
            if (Date.now() > end) throw e
          }
    })
    expect(r, JSON.stringify(r)).toMatchObject({ type: 'move.done' })
    // Whoever writes to a file opens the folder it lies in, and Windows notes that on the folder.
    const opened = (text: string): string => text.replace(/^((?:\.|\\f\d+) \|.*?) \| otw \d+/gm, '$1')
    same(opened(picture(target)), opened(picture(path)), 'kopia po zmianie w trakcie')
    for (const file of ['f00\\001.txt', 'f39\\099.txt']) expect(readFileSync(`${target}\\${file}`, 'utf8')).toMatch(/dopisane$/)
    expect(leftovers()).toEqual([])
    wipe(target)
  })
})

test('a file written to on the way is copied again alone, and any other change of the original is noticed', async () => {
  const path = tree('Zmieniany', 8)
  await fresh()
  const file = `${path}\\plik 65536.bin`
  // The same length and the same date: only the content and the moment of the change tell.
  const secretly = (): void => {
    ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  }
  // Whoever writes to the file opens the folder it lies in, and Windows notes that on the folder after the program has read its dates.
  const opened = (text: string): string => text.replace(/^(\. \|.*?) \| otw \d+/m, '$1')
  for (const at of ['checked', 'copied', 'compared'] as const) {
    const r = await move(path, `${DISK}Zmieniany`, { at, then: secretly })
    expect(r, `${at}: ${JSON.stringify(r)}`).toMatchObject({ type: 'move.done' })
    same(opened(picture(`${DISK}Zmieniany`)), opened(picture(path)), `kopia po zmianie w chwili „${at}”`)
    expect(leftovers()).toEqual([])
    wipe(`${DISK}Zmieniany`)
  }
  expect(await move(path, `${DISK}Zmieniany`, { at: 'compared', then: () => writeFileSync(`${path}\\Pusty\\nowy.txt`, 'x') })).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał zmienił się') })
  expect(leftovers()).toEqual([])
  expect(existsSync(`${DISK}Zmieniany`)).toBe(false)
})

test('a copy whose original is gone stays, and the program says where', async () => {
  const path = tree('Zabierany', 8)
  const target = `${DISK}Zabierany`
  await fresh()
  const only = (): string => {
    expect(leftovers()).toHaveLength(1)
    return join(DISK, leftovers()[0]!)
  }
  const all = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => e.name)

  await test.step('jeden plik z folderu', async () => {
    const file = `${path}\\Pusty\\jedyny.txt`
    writeFileSync(file, 'jedyna treść')
    const r = await move(path, target, { at: 'copied', then: () => rmSync(file) })
    console.log(r.error)
    const copy = join(only(), 'Pusty', 'jedyny.txt')
    expect(r).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining(`Oryginału „${file}” nie ma już na swoim miejscu. Jego kopia została, bo może być jedyna: „${copy}”.`) })
    // Everything else has its original, so it went.
    expect(all(only())).toEqual(['jedyny.txt'])
    expect(readFileSync(copy, 'utf8')).toBe('jedyna treść')
    expect((await agent.ask('move.left')).items).toEqual([{ id: expect.any(String), path: only(), from: path }])
    wipe(only())
  })
  await test.step('cały folder pod inną nazwą, także po przerwaniu', async () => {
    const elsewhere = `${path} gdzie indziej`
    const r = await move(path, target, { at: 'copied', then: () => renameSync(path, elsewhere) })
    expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining(`Oryginału „${path}” nie ma już na swoim miejscu.`) })
    expect(String(r.error)).not.toContain('Oryginał leży tam')
    expect(all(only()).sort()).toEqual(all(elsewhere).sort())
    wipe(only())
    renameSync(elsewhere, path)

    const stopped = await move(path, target, {
      at: 'copied',
      then: async () => {
        renameSync(path, elsewhere)
        const { moveId } = agent.lines.filter((l) => l.type === 'move.test').at(-1)!
        await agent.ask('move.cancel', { moveId })
      }
    })
    expect(stopped).toMatchObject({ type: 'move.cancelled', error: expect.stringContaining(`„${only()}”.`) })
    expect(stopped.error).toContain('nie ma już na swoim miejscu')
    wipe(only())
    renameSync(elsewhere, path)
  })
  await test.step('pojedynczy plik usunięty', async () => {
    const file = `${FROM}\\usuwany.bin`
    writeFileSync(file, Buffer.alloc(3 * 1024 * 1024, 7))
    const r = await move(file, `${DISK}usuwany.bin`, { at: 'copied', then: () => rmSync(file) })
    console.log(r.error)
    expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining(`„${only()}”.`) })
    expect(r.error).not.toContain('Oryginał leży tam')
    expect(statSync(only()).size).toBe(3 * 1024 * 1024)
    wipe(only())
    // Another file saved under the name is the original too: that is how many programs save.
    writeFileSync(file, 'x'.repeat(5000))
    const saved = await move(file, `${DISK}usuwany.bin`, {
      at: 'copied',
      then: () => {
        writeFileSync(`${file}.nowy`, 'y'.repeat(6000))
        rmSync(file)
        renameSync(`${file}.nowy`, file)
      }
    })
    expect(saved).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał leży tam, gdzie leżał.') })
    expect(leftovers()).toEqual([])
  })
})

test('the program ended right before the name and right after it leaves a whole copy, with its rights', async () => {
  const path = tree('Zabijany', 48)
  const before = exact(path)
  const was = picture(path)
  const target = `${DISK}Zabijany`
  const wrong: string[] = []
  const whole = (copy: string, what: string): void => {
    try {
      same(picture(copy), was, what)
    } catch (e) {
      wrong.push((e as Error).message.split('\n').slice(0, 4).join('\n'))
    }
    wipe(copy)
  }
  await fresh()
  expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  whole(target, 'bez przerywania')
  await agent.close()
  // Nothing is written between `ready` and the name; `renamed` is the first moment after it.
  for (const at of ['ready', 'renamed'] as const) {
    await fresh()
    const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: at } })
    await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
    agent.child.kill('SIGKILL')
    await agent.gone()
    const stayed = leftovers().map((n) => join(DISK, n))
    expect([stayed.length, existsSync(target)], at).toEqual(at === 'ready' ? [1, false] : [0, true])
    untouched(path, before, `${at}: oryginał się zmienił`)
    await fresh()
    expect(await left(), at).toEqual(stayed)
    whole(stayed[0] ?? target, at)
    await agent.close()
  }
  expect(wrong.join('\n')).toBe('')
})

// In two halves: with all 36 at once a slow machine of CI did not end in time.
for (const half of [1, 2]) test(`the program ended at any moment leaves the original whole, and the next start says what stayed and removes nothing (${half} of 2)`, async () => {
  // Less than the job has, so that a program that hangs is named here and not cut off without a word.
  test.setTimeout(11 * 60_000)
  const path = tree(`Zabijany ${half}`, 48)
  const before = exact(path)
  const was = picture(path)
  const target = `${DISK}Zabijany ${half}`
  await fresh()
  const from = Date.now()
  expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  const whole = Date.now() - from
  same(picture(target), was, 'kopia bez przerywania')
  wipe(target)
  await agent.close()

  const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000) + half
  console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  let state = seed
  const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  const seen: Record<string, number> = {}
  const pace: string[] = []
  for (let i = 0; i < 18; i++) {
    const began = Date.now()
    const wait = Math.round(random() * whole * 1.05)
    const killed = Agent.open('helper-test')
    await killed.ask('init')
    killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path, to: target, test: LIMITS })}\n`)
    await sleep(wait)
    killed.child.kill('SIGKILL')
    await killed.gone()
    const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
    const stayed = leftovers()
    const done = existsSync(target)
    const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
    seen[key] = (seen[key] ?? 0) + 1
    const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
    untouched(path, before, `${what}: oryginał się zmienił`)
    expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
    if (done) {
      // The name comes last; only the mark „to be archived” of the folder itself may still wait.
      same(picture(target), was, `${what}: niecała kopia pod nazwą docelową`)
      wipe(target)
    }
    await fresh()
    expect(await left(), what).toEqual(stayed.map((n) => join(DISK, n)))
    expect(leftovers(), what).toEqual(stayed)
    for (const n of stayed) wipe(join(DISK, n))
    await agent.close()
    pace.push(((Date.now() - began) / 1000).toFixed(1))
    if (i % 6 === 5) console.log(`próby do ${i}, sekundy każdej: ${pace.splice(0).join(' ')}`)
  }
  console.log('zabicia:', JSON.stringify(seen))
  expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  await fresh()
  expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  same(picture(target), was, 'kopia po 18 przerwanych próbach')
})

test('what stayed is found by its number, not by its name', async () => {
  const path = tree('Zmieniany', 8)
  mkdirSync(`${DISK}Cel A`)
  await fresh()
  const started = await agent.ask('move.start', { path, to: `${DISK}Cel A\\kopia`, test: { ...LIMITS, pause: 'copied' } })
  await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  agent.child.kill('SIGKILL')
  await agent.gone()
  // The folder above has another name now, and somebody has worked on the copy.
  renameSync(`${DISK}Cel A`, `${DISK}Cel B`)
  const [name] = readdirSync(`${DISK}Cel B`)
  expect(name).toMatch(TEMPORARY)
  const copy = `${DISK}Cel B\\${name}`
  writeFileSync(`${copy}\\Pusty\\praca.docx`, 'praca')
  await fresh()
  expect(await left()).toEqual([copy])
  await sleep(1000)
  expect(statSync(`${copy}\\Pusty\\praca.docx`).size).toBe(5)
  // Given a name it is somebody's folder, and another one under the old name never was this program's.
  renameSync(copy, `${DISK}Cel B\\moja`)
  mkdirSync(copy)
  writeFileSync(`${copy}\\cudzy.txt`, 'cudze')
  expect(await left()).toEqual([])
  expect(existsSync(`${copy}\\cudzy.txt`) && existsSync(`${DISK}Cel B\\moja\\Pusty\\praca.docx`)).toBe(true)
})

test('only in the cloud: asks the cloud, refuses what it does not have yet, downloads nothing', async () => {
  const cloud = `${FROM}\\chmura`
  proba('cloud-make', cloud)
  try {
    interface One { state: number; here: number; pin: string; recall: boolean }
    const states = (): Record<string, One> =>
      Object.fromEntries(proba('cloud-state', cloud).trim().split(/\r?\n/).map((l) => l.split('|')).map(([n, s, h, p, r]) => [n!, { state: Number(s), here: Number(h), pin: p!, recall: r === 'recall' }]))
    const before = states()
    console.log(JSON.stringify(before))
    await fresh()
    const free = (path: string): Promise<Line> => agent.ask('cloud.free', { path, test: LIMITS })
    const refused = async (name: string, why: string): Promise<void> => {
      const r = await free(`${cloud}\\${name}`)
      expect.soft(r, name).toMatchObject({ ok: false, code: 'odmowa' })
      expect.soft(String(r.error), name).toContain(why)
      expect.soft(states()[name], name).toEqual(before[name])
    }
    await refused('niezsynchronizowany.bin', 'ostatnich zmian')
    await refused('nowy.bin', 'nie ma jeszcze tego pliku')
    writeFileSync(`${FROM}\\zwykły poza chmurą.txt`, 'x')
    const outside = await free(`${FROM}\\zwykły poza chmurą.txt`)
    expect(outside).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie wie nic o jego kopii') })
    expect(await free(tree('Zmieniany', 8))).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie ma plików z chmury') })

    expect(await free(`${cloud}\\zsynchronizowany.bin`)).toMatchObject({ ok: true, freed: 1, skipped: 0, unpinned: 0 })
    // „Always keep on this device” goes away with it, and the answer says so.
    expect(await free(`${cloud}\\przypięty.bin`)).toMatchObject({ ok: true, freed: 1, unpinned: 1 })
    expect(await free(`${cloud}\\tylko w chmurze.bin`)).toMatchObject({ ok: true, freed: 0, already: 1, bytes: 0 })
    let now = states()
    expect(now['zsynchronizowany.bin']!.pin).toBe('unpinned')
    expect(now['przypięty.bin']!.pin).toBe('unpinned')

    const all = (await free(`${cloud}\\Folder`)) as unknown as CloudFreed & Line
    console.log(JSON.stringify(all))
    expect(all).toMatchObject({ ok: true, freed: 2, already: 1, skipped: 2, unpinned: 2 })
    expect(all.reasons.map((r) => r.count)).toEqual([1, 1])
    expect(all.bytes).toBeGreaterThanOrEqual(600_000)
    now = states()
    expect(now['Folder\\Głębiej']!.pin).not.toBe('pinned')
    expect(now['Folder\\Głębiej\\przypięty.bin']!.pin).toBe('unpinned')
    for (const n of ['Folder\\nowy.bin', 'Folder\\Głębiej\\niezsynchronizowany.bin']) expect(now[n], n).toEqual(before[n])
    // Nobody stands behind this cloud, so a fetched file would show as an error, and one byte of it as space on the disk.
    for (const n of ['tylko w chmurze.bin', 'Folder\\tylko w chmurze.bin']) expect(now[n], n).toMatchObject({ here: 0, recall: true })

    // Code stays on the disk, whole: alone, from inside and as a part of a bigger folder.
    const code = Object.entries(states()).filter(([n]) => /^Praca\\(Repo|Projekt)/.test(n))
    expect(code).toHaveLength(8)
    await refused('Praca\\Repo', 'repozytorium kodu')
    await refused('Praca\\Repo\\kod.bin', 'repozytorium kodu')
    await refused('Praca\\Repo\\.git\\HEAD', 'repozytorium kodu')
    await refused('Praca\\Projekt', 'z kodem')
    await refused('Praca\\Projekt\\node_modules\\paczka.bin', 'z kodem')
    const work = (await free(`${cloud}\\Praca`)) as unknown as CloudFreed & Line
    expect(work).toMatchObject({ ok: true, freed: 1, skipped: 2, unpinned: 0 })
    expect(work.reasons.map((r) => r.example).sort()).toEqual([`${cloud}\\Praca\\Projekt`, `${cloud}\\Praca\\Repo`])
    now = states()
    expect(now['Praca\\film.bin']!.pin).toBe('unpinned')
    for (const [n, was] of code) expect(now[n], n).toEqual(was)

    // Nothing of a cloud moves to another disk.
    for (const p of [`${cloud}\\zsynchronizowany.bin`, `${cloud}\\nowy.bin`, `${cloud}\\Folder`, cloud]) expect(await move(p, `${DISK}z chmury`), p).toMatchObject({ code: 'odmowa' })
    expect(states()['tylko w chmurze.bin']).toMatchObject({ here: 0, recall: true })
  } finally {
    proba('cloud-forget', cloud)
  }
})
