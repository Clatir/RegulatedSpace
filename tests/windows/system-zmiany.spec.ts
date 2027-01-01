/**
 * The changes of „Co zamula” on real Windows (docs/kontrakty.md 5): every one of them undone to the byte, met by somebody
 * else's change, refused, and broken off between the journal and the system. The machine gets only entries this file makes
 * and takes away again. The programs of all of them lie in the place of the test: the test helper touches nothing else.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { expect, test } from '@playwright/test'
import type { DelayRow, DiskNumbers } from '../../src/shared/diagnosis'
import type { BootRow, Change, SensorRow, ServiceEntry, StartupEntry, StartupImpactRow, TaskEntry } from '../../src/shared/slow'
import { Agent, agentAs, aside, PLACE, PROGRAMS, SHARED, TEST, exe, makeAccount, prepare, ps, run, service, sleep, psAs, startService, stopService, untilState, type Account, type Line } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const HERE = `${PLACE}\\zmiany`
const PROGRAM = `${HERE}\\rs program.exe`
/** On the list of protected programs by its folder. */
const GUARDED = `${HERE}\\Tailscale\\rs.exe`
const RAW = `${PROGRAMS}\\raw.exe`
const TITLE = 'RS program testowy'
const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const SWITCH = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
const MODEL = 'Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel'
const JOURNAL = `${TEST.data}\\journal\\changes`
const HELPER_KEY = 'SOFTWARE\\RegulatedSpace Test'
const TURNED_ON = '3:020000000000000000000000'

let agent: Agent
let me: string
let owner: Account

const raw = (...args: string[]): string => {
  const r = run(RAW, args)
  if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  return r.out.trim()
}
const get = (hive: string, key: string, name: string): string => raw('get', hive, key, name)
const set = (hive: string, key: string, name: string, value: string): string => raw('set', hive, key, name, value)
const text = (s: string, type = 1): string => `${type}:${Buffer.from(`${s}\0`, 'utf16le').toString('hex')}`
/** raw.exe holding something until it is ended, already at it. */
async function holding(...args: string[]): Promise<ChildProcess> {
  const child = spawn(RAW, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  const line = await new Promise<string>((said) => createInterface({ input: child.stdout }).once('line', said))
  expect(line).toBe('trzyma')
  return child
}
const fingerprint = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')

type Told = Change & { trouble?: string }
type Did = Line & { change?: Told }
const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
async function done(cmd: string, args: Record<string, unknown>): Promise<Told> {
  const r = await ask(cmd, args)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  return r.change!
}
async function refused(cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> {
  const r = await ask(cmd, args)
  expect({ args, ok: r.ok, code: r.code }, String(r.error)).toEqual({ args, ok: false, code })
  expect(r.error).toContain(word)
  // What the window shows is a whole sentence.
  expect(r.error).toMatch(/^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/)
}
async function changes(): Promise<Told[]> {
  const r = await ask('changes.list')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r.entries as Told[]
}
const told = async (id: string): Promise<Told | undefined> => (await changes()).find((c) => c.id === id)
const gaps = async (): Promise<unknown> => (await ask('changes.list')).gaps
const stateOf = async (id: string): Promise<string | undefined> => (await told(id))?.state
async function list<T>(cmd: string): Promise<T[]> {
  const r = await agent.ask(cmd, {}, 180_000)
  expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  return r.entries as T[]
}
function install(): void {
  const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
}
async function ready(): Promise<void> {
  if (!service(TEST).exists) install()
  await startService(TEST)
}
/** An entry of the journal signed as the helper signs it, with the key only Windows and administrators can read. */
function sealed(entry: Record<string, unknown>): string {
  const body = JSON.stringify(entry).slice(0, -1), key = get('HKLM', `${HELPER_KEY}\\Signature`, 'Key')
  expect(key).toMatch(/^3:[0-9a-f]{64}$/)
  return `${body},"signature":"${createHmac('sha256', Buffer.from(key.slice(2), 'hex')).update(`changes\n${body}`).digest('hex')}"}\n`
}

// ------------------------------------------------------------------ what the tests make

interface Place {
  id: string
  hive: 'HKCU' | 'HKLM'
  /** The key of the switches. */
  switches: string
  name: string
  /** The value that starts the program, or the file of the shortcut. */
  run?: string
  file?: string
}
let PLACES: Place[] = []
const command = (args: string): string => `"${PROGRAM}" ${args}`
const switchOf = (p: Place): string => get(p.hive, p.switches, p.name)

function shortcut(file: string, target: string, args: string): void {
  raw('shortcut', file, target, args, HERE)
}
/** A shortcut whose target has variables: the shell would replace them already while it writes one. */
function shortcutTo(target: string): Buffer {
  const head = Buffer.alloc(76), variables = Buffer.alloc(0x314 + 4)
  head.writeUInt32LE(76, 0)
  Buffer.from('0114020000000000c000000000000046', 'hex').copy(head, 4)
  head.writeUInt32LE(0x280, 20)
  variables.writeUInt32LE(0x314, 0)
  variables.writeUInt32LE(0xa0000001, 4)
  variables.write(target, 8, 'latin1')
  variables.write(target, 8 + 260, 'utf16le')
  return Buffer.concat([head, variables])
}
function makeEntries(): void {
  for (const p of PLACES) {
    if (p.run) set(p.hive, p.run, p.name, text(command('/x "a b"')))
    else {
      rmSync(p.file!, { force: true })
      shortcut(p.file!, PROGRAM, '/x "zażółć"')
    }
    set(p.hive, p.switches, p.name, '-')
  }
}
const TASKS = '\\RS zmiany'
const taskFile = (path: string): string => `C:\\Windows\\System32\\Tasks${path}`
const taskXml = (body: string, settings: string): string => `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers>${settings}<Actions><Exec><Command>${body}</Command></Exec></Actions></Task>`
function makeTask(name: string, program: string, settings = '<Settings><Enabled>true</Enabled></Settings>', rights = '-'): string {
  writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(program, settings)}`, 'utf16le')
  raw('task-make', `${TASKS}\\${name}`, `${HERE}\\zadanie.xml`, rights)
  return `${TASKS}\\${name}`
}
/** Written once by Windows itself: it puts a definition in its own words when it switches a task. */
function settled(path: string): string {
  raw('task-switch', path, 'off')
  raw('task-switch', path, 'on')
  return path
}
const dropTasks = (folder: string): string => raw('tasks-drop', folder)
const ownTasks = async (): Promise<TaskEntry[]> => (await list<TaskEntry>('tasks.list')).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\'))
function makeService(name: string, program: string, start: string, delayed = '-'): string {
  run('sc.exe', ['delete', name])
  const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" service`, 'start=', start, 'DisplayName=', `RS usługa ${name}`])
  if (r.code !== 0) throw new Error(r.out)
  set('HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', delayed)
  return `service:${name}`
}
const OURS = ['RsZmianyAuto', 'RsZmianyZero', 'RsZmianyPozno', 'RsZmianyReczna', 'RsZmianyStraz']
/** As Windows' service manager has it in its memory. */
const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()

function clean(): void {
  for (const p of PLACES) {
    if (p.run) set(p.hive, p.run, p.name, '-')
    else rmSync(p.file!, { force: true })
    set(p.hive, p.switches, p.name, '-')
  }
  for (const n of OURS) run('sc.exe', ['delete', n])
  dropTasks(TASKS)
  dropTasks('\\RegulatedSpace Test')
  raw('remove', 'HKCU', `${MODEL}\\SystemAppData\\Rs.Test_abcdefghjkmnp`)
  raw('remove', 'HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`)
  raw('remove', 'HKCU', 'Software\\RS zmiany')
}

test.beforeAll(async () => {
  prepare()
  mkdirSync(dirname(GUARDED), { recursive: true })
  if (!existsSync(RAW)) {
    const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${RAW}`, 'helper\\tests\\slow-windows\\Raw.cs'])
    if (r.code !== 0) throw new Error(r.out)
  }
  for (const f of [PROGRAM, GUARDED]) if (!existsSync(f)) copyFileSync(RAW, f)
  owner = makeAccount('rs-wlasciciel')
  me = /S-1-5-21-[\d-]+/.exec(run('whoami.exe', ['/user']).out)![0]
  const [mine, common] = [process.env.APPDATA, process.env.ProgramData].map((d) => `${d}\\Microsoft\\Windows\\Start Menu\\Programs\\Startup`) as [string, string]
  const link = 'RS skrót.lnk'
  PLACES = [
    { id: 'run-user:RS wpis', hive: 'HKCU', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
    { id: 'run-machine:RS wpis', hive: 'HKLM', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
    { id: 'run-machine-32:RS wpis', hive: 'HKLM', run: RUN.replace('Software', 'Software\\WOW6432Node'), switches: `${SWITCH}\\Run32`, name: 'RS wpis' },
    { id: `folder-user:${link}`, hive: 'HKCU', file: `${mine}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link },
    { id: `folder-common:${link}`, hive: 'HKLM', file: `${common}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link }
  ]
  for (const p of PLACES) if (p.file) mkdirSync(dirname(p.file), { recursive: true })
  clean()
  makeEntries()
  await ready()
  agent = Agent.open('helper-test')
})

/** Every entry of the journal and of the ones set aside: which file it is, by how many names, and when it was written. */
function journals(): string {
  return [JOURNAL, ...aside(TEST).map((f) => `${f}\\journal\\changes`)].map((folder) => {
    const files = existsSync(folder) ? readdirSync(folder).map((n) => ({ n, s: statSync(`${folder}\\${n}`, { bigint: true }) })) : []
    return `--- ${folder}\n${files.map(({ n, s }) => `${n} plik ${s.ino} nazw ${s.nlink} zapis ${new Date(Number(s.mtimeMs)).toISOString()}`).join('\n')}`
  }).join('\n')
}

/** The computer of the CI is gone after the run: what the helper itself wrote is the only witness of a failure. */
test.afterEach(({}, info) => {
  if (info.status === info.expectedStatus) return
  for (const log of ['service.log', 'setup.log']) {
    const file = `${TEST.data}\\log\\${log}`
    console.log(`--- ${log}\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  }
  console.log(journals())
  console.log(`--- awarie\n${ps("Get-WinEvent -FilterHashtable @{LogName='Application'; ProviderName='.NET Runtime','Application Error'; StartTime=(Get-Date).AddMinutes(-3)} -ErrorAction SilentlyContinue | % { \"$($_.TimeCreated.ToString('o')) $($_.Message)\" }; exit 0").slice(0, 4000)}`)
})

test.afterAll(async () => {
  await agent?.close()
  if (PLACES.length) clean()
  run(exe('helper-test', 'rs-setup'), ['remove'])
})

// ------------------------------------------------------------------ to the byte and back

test('autostart: wyłączony jak w Menedżerze zadań, a „Cofnij” oddaje każdy bajt', async () => {
  const wereOn = ['-', '3:020000000000000000000000', '3:0600aabbcc', '3:']
  for (const [i, p] of PLACES.entries()) {
    const before = wereOn[i % wereOn.length]!
    set(p.hive, p.switches, p.name, before)
    const starts = p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)
    const shown = (await list<StartupEntry>('startup.list')).find((e) => e.id === p.id)
    expect(shown, p.id).toMatchObject({ enabled: true, name: TITLE })

    const c = await done('startup.set', { target: p.id, state: 'off' })
    expect(c).toMatchObject({ what: 'startup', target: p.id, name: TITLE, state: 'active', delayMinutes: null })
    expect(Math.abs(Date.now() - c.at)).toBeLessThan(60_000)
    const off = switchOf(p)
    expect(off, p.id).toMatch(/^3:03000000[0-9a-f]{16}$/)
    const at = Number(Buffer.from(off.slice(10), 'hex').readBigUInt64LE() / 10_000n) - 11_644_473_600_000
    expect(Math.abs(Date.now() - at)).toBeLessThan(60_000)
    expect((await list<StartupEntry>('startup.list')).find((e) => e.id === p.id)).toMatchObject({ enabled: false })
    expect(await changes()).toContainEqual(c)
    await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'cofnij poprzednią')

    expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
    expect(switchOf(p), p.id).toBe(before)
    expect(p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)).toBe(starts)
    expect(await stateOf(c.id)).toBe('undone')
    await refused('change.undo', { changeId: c.id }, 'brak', 'już cofnięta')
  }
})

test('aplikacja ze Sklepu: wyłączona przez swój stan i przywrócona', async () => {
  const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  set('HKCU', key, 'State', '4:02000000')
  set('HKCU', key, 'UserEnabledStartupOnce', '4:01000000')
  const before = raw('dump', 'HKCU', key)
  expect((await list<StartupEntry>('startup.list')).find((e) => e.id === id)).toMatchObject({ name: 'RS ze Sklepu', enabled: true })
  await refused('startup.set', { target: id, state: 'delay', minutes: 3 }, 'odmowa', 'Sklepu')
  const c = await done('startup.set', { target: id, state: 'off' })
  expect(c).toMatchObject({ name: 'RS ze Sklepu', target: id })
  expect(get('HKCU', key, 'State')).toBe('4:01000000')
  await done('change.undo', { changeId: c.id })
  expect(raw('dump', 'HKCU', key)).toBe(before)
  for (const [state, word] of [['00000000', 'już wyłączona'], ['01000000', 'już wyłączona'], ['03000000', 'zasady'], ['04000000', 'zasady']] as const) {
    set('HKCU', key, 'State', `4:${state}`)
    await refused('startup.set', { target: id, state: 'off' }, 'odmowa', word)
  }
  await refused('startup.set', { target: 'store:Rs.Test_abcdefghjkmnp\\Inny', state: 'off' }, 'brak')
})

test('aplikacja ze Sklepu, której nazwa leży w jej zasobach, nigdzie nie nazywa się „ms-resource:…”', async () => {
  const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`, packages = `${MODEL}\\Repository\\Packages`
  const named = async (): Promise<string | undefined> => (await list<StartupEntry>('startup.list')).find((e) => e.id === id)?.name
  // Windows has no such package, so there is nobody to ask for the text: the name of the package stands for it.
  set('HKCU', `${packages}\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('ms-resource:AppStoreName'))
  set('HKCU', key, 'State', '4:02000000')
  expect(await named()).toBe('Rs.Test')
  const c = await done('startup.set', { target: id, state: 'off' })
  expect(c.name).toBe('Rs.Test')
  await done('change.undo', { changeId: c.id })
  // A part with pictures comes later in the register and has no name of its own.
  set('HKCU', `${packages}\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS z zasobów'))
  set('HKCU', `${packages}\\Rs.Test_1.0.0.0_x86_split.scale-100_abcdefghjkmnp`, 'PackageID', text('Rs.Test_1.0.0.0_x86_split.scale-100_abcdefghjkmnp'))
  expect(await named()).toBe('RS z zasobów')
  const again = await done('startup.set', { target: id, state: 'off' })
  expect(again.name).toBe('RS z zasobów')
  await done('change.undo', { changeId: again.id })
  // Every app of this computer has one a person can read.
  for (const e of await list<StartupEntry>('startup.list')) expect(e.name, e.id).not.toMatch(/ms-resource|@\{/)
  // Left switched on it would be a program that the later tests take for one of this computer.
  for (const k of [`${packages}\\Rs.Test_1.0.0.0_x86_split.scale-100_abcdefghjkmnp`, `${packages}\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, `${MODEL}\\SystemAppData\\${family}`]) raw('remove', 'HKCU', k)
})

test('opóźniony start: zadanie na koncie użytkownika naprawdę uruchamia program, „Cofnij” nie zostawia śladu', async () => {
  const wpis = PLACES[0]!, skrot = PLACES[3]!
  const file = `${HERE}\\slad.txt`, script = `${HERE}\\skrypt a.bat`
  writeFileSync(script, `@"${PROGRAM}" touch "${file}" %1 ze-skryptu\r\n`)
  set('HKCU', 'Environment', 'RS_ZMIANY', text(HERE))
  // What starts, how the task names it, and what the program then had: its words and its folder.
  const starts: [Place, () => unknown, string, string][] = [
    [wpis, () => set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "${file}" "a & b" <ż>`)), `${PROGRAM} touch "${file}" "a & b" <ż>`, 'a & b|<ż>|C:\\Windows\\system32'],
    [skrot, () => shortcut(skrot.file!, PROGRAM, `touch "${file}" "ze skrótu"`), `${PROGRAM} touch "${file}" "ze skrótu"`, `ze skrótu|${HERE}`],
    [skrot, () => shortcut(skrot.file!, script, 'x'), `${script} x`, `x|ze-skryptu|${HERE}`]
  ]
  try {
    for (const [p, make, shown, had] of starts) {
      if (p.file) rmSync(p.file)
      make()
      rmSync(file, { force: true })
      const before = switchOf(p)
      const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
      expect(c).toMatchObject({ what: 'startup', target: p.id, delayMinutes: 3, state: 'active' })
      expect(c.summary).toContain('3 min')
      expect(switchOf(p)).toMatch(/^3:03000000/)
      const made = await ownTasks()
      expect(made).toHaveLength(1)
      expect(made[0]).toMatchObject({ enabled: true, atStart: true, command: shown })
      const xml = readFileSync(taskFile(made[0]!.path), 'utf16le')
      expect(xml).toContain('<Delay>PT3M</Delay>')
      expect(xml.match(/<UserId>[^<]*<\/UserId>/g)).toEqual([`<UserId>${me}</UserId>`, `<UserId>${me}</UserId>`])
      expect(xml).toContain('<LogonType>InteractiveToken</LogonType>')
      expect(xml).not.toContain('HighestAvailable')
      await refused('task.set', { target: made[0]!.id, enabled: false }, 'odmowa', 'na liście autostartu')

      raw('task-run', made[0]!.path)
      const found = (): string => (existsSync(file) ? readFileSync(file, 'utf8') : '')
      for (let i = 0; i < 60 && !found(); i++) await sleep(500)
      expect(found().toLowerCase(), `${p.id}: ${raw('task-result', made[0]!.path)}`).toBe(had.toLowerCase())

      expect(await done('change.undo', { changeId: c.id })).toMatchObject({ state: 'undone' })
      expect(switchOf(p)).toBe(before)
      expect(existsSync(taskFile(made[0]!.path))).toBe(false)
      expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
    }
    // A text with variables is written into the task as this user's, not as the service would read it.
    set(wpis.hive, wpis.run!, wpis.name, text(`"%RS_ZMIANY%\\rs program.exe" touch %USERPROFILE%`, 2))
    const c = await done('startup.set', { target: wpis.id, state: 'delay', minutes: 10 })
    const t = (await list<TaskEntry>('tasks.list')).find((x) => x.path.startsWith('\\RegulatedSpace Test\\'))!
    expect(t.command).toBe(`${PROGRAM} touch ${process.env.USERPROFILE}`)
    await done('change.undo', { changeId: c.id })
  } finally {
    set('HKCU', 'Environment', 'RS_ZMIANY', '-')
  }
  set(wpis.hive, wpis.run!, wpis.name, text(`"${HERE}\\nie ma.exe" /x`))
  await refused('startup.set', { target: wpis.id, state: 'delay', minutes: 3 }, 'odmowa', 'Nie ma pliku')
  for (const [target, word] of [[`${HERE}\\list.txt`, 'otwiera inny program'], [`${HERE}\\nie ma.exe`, 'nie da się go opóźnić']] as const) {
    writeFileSync(`${HERE}\\list.txt`, 'x')
    rmSync(skrot.file!)
    shortcut(skrot.file!, target, '')
    await refused('startup.set', { target: skrot.id, state: 'delay', minutes: 3 }, 'odmowa', word)
  }
  for (const minutes of [0, 11, 2.5, -1, '3', null, undefined]) await refused('startup.set', { target: skrot.id, state: 'delay', minutes }, 'argument')
  makeEntries()
})

test('opóźniony wpis wspólny: zadanie dla każdego konta, bez podniesienia', async () => {
  const wpis = PLACES[1]!, skrot = PLACES[4]!, file = `${HERE}\\slad.txt`
  try {
    set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "${file}" wspólny`))
    rmSync(skrot.file!)
    shortcut(skrot.file!, PROGRAM, `touch "${file}" wspólny`)
    for (const p of [wpis, skrot]) {
      rmSync(file, { force: true })
      const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
      expect(c).toMatchObject({ target: p.id, delayMinutes: 3, state: 'active', summary: expect.stringMatching(/3 min .*dla wszystkich kont/) as unknown })
      const [t, ...more] = await ownTasks()
      expect(more).toEqual([])
      const xml = readFileSync(taskFile(t!.path), 'utf16le')
      expect(xml).toContain('<GroupId>S-1-5-32-545</GroupId>')
      expect(xml).toContain('<Delay>PT3M</Delay>')
      // Another person may be signed in while the program of the first one still works.
      expect(xml).toContain('<MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>')
      expect(xml).not.toMatch(/<UserId>|HighestAvailable/)
      const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
      expect(theirs.map((x) => x.path)).toContain(t!.path)

      raw('task-run', t!.path)
      const found = (): string => (existsSync(file) ? readFileSync(file, 'utf8') : '')
      for (let i = 0; i < 60 && !found(); i++) await sleep(500)
      expect(found(), `${p.id}: ${raw('task-result', t!.path)}`).toMatch(/^wspólny\|/)
      expect(await done('change.undo', { changeId: c.id })).toMatchObject({ state: 'undone' })
      expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
    }
    // What it starts depends on who signs in: it can only be switched off.
    set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "%USERPROFILE%\\x"`, 2))
    await refused('startup.set', { target: wpis.id, state: 'delay', minutes: 3 }, 'odmowa', 'wszystkich kont')
    const off = await done('startup.set', { target: wpis.id, state: 'off' })
    expect(off.summary).toContain('dla wszystkich kont')
    await done('change.undo', { changeId: off.id })
    // Of this account alone: nothing about the others.
    const own = await done('startup.set', { target: PLACES[0]!.id, state: 'off' })
    expect(own.summary).not.toContain('kont')
    await done('change.undo', { changeId: own.id })
  } finally {
    makeEntries()
  }
})

test('opóźniony start, który nie uruchamia już tego, co wpis, mówi o tym, a „Cofnij” działa', async () => {
  makeEntries()
  const old = `${HERE}\\wersja 1.exe`, fresh = `${HERE}\\wersja 2.exe`
  copyFileSync(PROGRAM, fresh)
  const point = (p: Place, program: string): void => {
    if (p.run) { set(p.hive, p.run, p.name, text(`"${program}" /x`)); return }
    rmSync(p.file!, { force: true })
    shortcut(p.file!, program, '/x')
  }
  const drop = (p: Place): unknown => (p.run ? set(p.hive, p.run, p.name, '-') : rmSync(p.file!))
  for (const p of [PLACES[0]!, PLACES[1]!, PLACES[3]!, PLACES[4]!]) {
    // Program i jego wpis zmienione · sam plik usunięty · wpis usunięty
    for (const [change, word] of [[() => point(p, fresh), 'inne polecenie'], [() => rmSync(old), 'wersja 1.exe'], [() => drop(p), 'Nie ma już tego programu w autostarcie']] as const) {
      copyFileSync(PROGRAM, old)
      point(p, old)
      const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
      expect(await told(c.id), p.id).toEqual(c)
      change()
      expect(await told(c.id), `${p.id} ${word}`).toEqual({ ...c, trouble: expect.stringContaining(word) as unknown })
      expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
      expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
    }
  }

  // Somebody holds the program and lets nobody open it: the list and „Cofnij” do not wait for that.
  copyFileSync(PROGRAM, old)
  point(PLACES[0]!, old)
  const c = await done('startup.set', { target: PLACES[0]!.id, state: 'delay', minutes: 2 })
  const holder = await holding('oplock', old), started = Date.now()
  try {
    expect(await told(c.id)).toEqual(c)
    expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
    expect(Date.now() - started).toBeLessThan(5000)
  } finally {
    holder.kill()
  }

  // On a letter that is not a disk of this computer nothing is looked for, so nothing is said of the file.
  makeEntries()
  const far = await done('startup.set', { target: PLACES[0]!.id, state: 'delay', minutes: 2 })
  await stopService(TEST)
  const file = `${JOURNAL}\\${far.id}.json`, { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  expect(signature).toBeTruthy()
  writeFileSync(file, sealed({ ...entry, program: 'Q:\\programy\\rs.exe' }))
  // The first question after every start of the service has to be answered too: once in CI the connection broke right here.
  for (let i = 0; i < 20; i++) {
    expect(await told(far.id), `start ${i + 1}`).toEqual(far)
    await stopService(TEST)
  }
  await done('change.undo', { changeId: far.id })
  makeEntries()
})

/** Every value of a definition with the place it stands in, in no order. */
function leaves(xml: string): string[] {
  const path: string[] = [], all: string[] = []
  for (const m of xml.matchAll(/<(\/?)(\w+)[^>]*?(\/?)>([^<]*)/g)) {
    if (m[1]) { path.pop(); continue }
    path.push(m[2]!)
    if (m[3]) path.pop()
    else if (m[4]!.trim()) all.push(`${path.slice(1).join('/')}=${m[4]!.trim()}`)
  }
  return all.sort()
}

test('zadanie: wyłączone i przywrócone z tą samą definicją i prawami', async () => {
  const settings = [
    '<Settings><Enabled>true</Enabled><Hidden>true</Hidden></Settings>',
    '<Settings><Hidden>false</Hidden></Settings>',
    '<Settings><Priority>4</Priority><Enabled>true</Enabled><RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable></Settings>'
  ]
  for (const [i, s] of settings.entries()) {
    for (const already of [false, true]) {
      const path = makeTask(`zadanie ${i}`, PROGRAM, s), id = `task:${path}`
      if (already) settled(path)
      const before = readFileSync(taskFile(path), 'utf16le'), rights = raw('task-rights', path)
      const c = await done('task.set', { target: id, enabled: false })
      expect(c).toMatchObject({ what: 'task', target: id, name: `zadanie ${i}`, state: 'active', delayMinutes: null })
      expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: false })
      await done('change.undo', { changeId: c.id })
      expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: true })
      expect(raw('task-rights', path)).toBe(rights)
      const after = readFileSync(taskFile(path), 'utf16le')
      if (already) {
        expect(after).toBe(before)
        continue
      }
      // Windows switches a task by writing its definition anew: the account as a number, what was left out by its name.
      const left = ['Settings/DisallowStartIfOnBatteries=true', 'Settings/StopIfGoingOnBatteries=true', 'Settings/MultipleInstancesPolicy=IgnoreNew', 'Settings/IdleSettings/StopOnIdleEnd=true', 'Settings/IdleSettings/RestartOnIdle=false', 'Settings/Enabled=true', 'Settings/Hidden=false', 'Principals/Principal/RunLevel=LeastPrivilege']
      const said = (xml: string): string[] => leaves(xml).filter((l) => !left.includes(l) && !l.startsWith('Principals/Principal/UserId='))
      expect(said(after)).toEqual(said(before))
      expect(said(after).length).toBeGreaterThan(3)
      expect(after).toContain(`<UserId>${me}</UserId>`)
      // The very words Windows' own „Wyłącz” and „Włącz” leave.
      expect(after).toBe(readFileSync(taskFile(settled(makeTask(`zadanie ${i}`, PROGRAM, s))), 'utf16le'))
    }
  }
})

test('usługa: start zmieniony w Windowsie i w rejestrze, przywrócony co do bajtu', async () => {
  const cases: [string, string, string, string, string][] = [
    ['RsZmianyAuto', '-', 'manual', 'DEMAND_START', 'AUTO_START'],
    ['RsZmianyAuto', '-', 'delayed', 'AUTO_START (DELAYED)', 'AUTO_START'],
    ['RsZmianyZero', '4:00000000', 'delayed', 'AUTO_START (DELAYED)', 'AUTO_START'],
    ['RsZmianyPozno', '4:01000000', 'manual', 'DEMAND_START', 'AUTO_START (DELAYED)']
  ]
  for (const [name, delayed, start, during, after] of cases) {
    const id = makeService(name, PROGRAM, name === 'RsZmianyPozno' ? 'delayed-auto' : 'auto', delayed)
    const before = raw('dump', 'HKLM', `${SERVICES}\\${name}`)
    const c = await done('service.set', { target: id, start })
    expect(c).toMatchObject({ what: 'service', target: id, name: `RS usługa ${name}`, state: 'active', delayMinutes: null })
    expect(startOf(name)).toBe(during)
    expect((await list<ServiceEntry>('services.list')).find((s) => s.id === id)).toMatchObject({ start })
    await done('change.undo', { changeId: c.id })
    expect(raw('dump', 'HKLM', `${SERVICES}\\${name}`), name).toBe(before)
    expect(startOf(name)).toBe(after)
  }
  const manual = makeService('RsZmianyReczna', PROGRAM, 'demand')
  for (const start of ['manual', 'delayed']) await refused('service.set', { target: manual, start }, 'odmowa', 'nie startuje sama')
  await refused('service.set', { target: makeService('RsZmianyPozno', PROGRAM, 'delayed-auto', '4:01000000'), start: 'delayed' }, 'odmowa', 'już startuje')
})

// ------------------------------------------------------------------ somebody else was here

test('ktoś zmienił w międzyczasie: „Cofnij” odmawia i niczego nie rusza', async () => {
  makeEntries()
  const p = PLACES[0]!
  const c = await done('startup.set', { target: p.id, state: 'off' })
  const left = switchOf(p)
  // Switched on in Task Manager; the same switch written a moment later; the value gone.
  for (const other of ['3:020000000000000000000000', '3:0300000001020304050607ff', '-']) {
    set(p.hive, p.switches, p.name, other)
    if (other === '-') continue
    expect(await stateOf(c.id)).toBe('changed-elsewhere')
    await refused('change.undo', { changeId: c.id }, 'zmienione', 'ktoś inny')
    expect(switchOf(p)).toBe(other)
  }
  // There was no value before the change, so its absence is the undone state.
  expect(await stateOf(c.id)).toBe('undone')
  set(p.hive, p.switches, p.name, left)
  expect(await stateOf(c.id)).toBe('active')
  await done('change.undo', { changeId: c.id })

  const path = makeTask('obce', PROGRAM)
  const t = await done('task.set', { target: `task:${path}`, enabled: false })
  makeTask('obce', GUARDED, '<Settings><Enabled>false</Enabled></Settings>')
  const theirs = fingerprint(taskFile(path))
  await refused('change.undo', { changeId: t.id }, 'zmienione')
  expect(fingerprint(taskFile(path))).toBe(theirs)
  run('schtasks.exe', ['/delete', '/tn', path, '/f'])
  await refused('change.undo', { changeId: t.id }, 'zmienione')
  expect(await stateOf(t.id)).toBe('changed-elsewhere')

  const id = makeService('RsZmianyAuto', PROGRAM, 'auto')
  const s = await done('service.set', { target: id, start: 'delayed' })
  run('sc.exe', ['config', 'RsZmianyAuto', 'start=', 'disabled'])
  const now = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  await refused('change.undo', { changeId: s.id }, 'zmienione')
  expect(raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)).toBe(now)
})

test('opóźniony program włączony gdzie indziej: własne zadanie znika przy „Cofnij” i przy następnej zmianie', async () => {
  makeEntries()
  const p = PLACES[0]!
  const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  const first = (await ownTasks())[0]!
  set(p.hive, p.switches, p.name, TURNED_ON)
  // The task goes on starting the program a second time, so the change is still in force.
  expect(await told(c.id)).toEqual({ ...c, trouble: expect.stringMatching(/^Ten program włączono z powrotem .*jeszcze raz.*\.$/) as unknown })
  await refused('task.set', { target: first.id, enabled: false }, 'odmowa', 'na liście autostartu')
  // A refusal takes nothing away.
  await refused('startup.set', { target: p.id, state: 'delay', minutes: 99 }, 'argument')
  expect(await ownTasks()).toHaveLength(1)

  const again = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
  const [second, ...more] = await ownTasks()
  expect(more).toEqual([])
  expect(second!.path).not.toBe(first.path)
  expect(await stateOf(c.id)).toBe('changed-elsewhere')
  set(p.hive, p.switches, p.name, TURNED_ON)
  expect(await done('change.undo', { changeId: again.id })).toMatchObject({ state: 'undone' })
  // The switch is as the other one left it.
  expect(switchOf(p)).toBe(TURNED_ON)
  expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)

  // Switched on and then off again in Task Manager: the program starts all the same, only from our task.
  const elsewhere = '3:0300000001020304050607ff'
  const off = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  set(p.hive, p.switches, p.name, elsewhere)
  expect(await told(off.id)).toEqual({ ...off, trouble: expect.stringMatching(/^Ten program wyłączono poza RegulatedSpace, .*nie będzie się uruchamiał\.$/) as unknown })
  expect(await done('change.undo', { changeId: off.id })).toEqual({ ...off, state: 'undone' })
  expect(switchOf(p)).toBe(elsewhere)
  expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  set(p.hive, p.switches, p.name, '-')

  // The other half: only the task is gone, so the program does not start at all.
  const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  dropTasks('\\RegulatedSpace Test')
  expect(await told(bare.id)).toEqual({ ...bare, trouble: expect.stringMatching(/^Zadanie opóźnionego startu usunięto .*„Cofnij” przywraca autostart\.$/) as unknown })
  await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'Najpierw cofnij')
  expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  expect(switchOf(p)).toBe('-')

  // A task somebody has changed is not ours to remove.
  const last = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  const theirs = (await ownTasks())[0]!.path
  set(p.hive, p.switches, p.name, TURNED_ON)
  writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(PROGRAM, '')}`, 'utf16le')
  raw('task-make', theirs, `${HERE}\\zadanie.xml`, '-')
  expect(await told(last.id)).toEqual({ ...last, state: 'changed-elsewhere' })
  await refused('change.undo', { changeId: last.id }, 'zmienione', 'nadal uruchamia')
  expect(existsSync(taskFile(theirs))).toBe(true)
  dropTasks('\\RegulatedSpace Test')
  makeEntries()
})

/** Another change can be made, listed and undone. */
async function othersWork(): Promise<void> {
  const c = await done('startup.set', { target: PLACES[1]!.id, state: 'off' })
  expect(await told(c.id)).toEqual(c)
  expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
}

test('zadanie, którego Windows nie umie odczytać: inne zmiany działają, a stan tej nie jest zapisywany', async () => {
  makeEntries()
  const p = PLACES[0]!, other = PLACES[1]!
  const before = await done('startup.set', { target: other.id, state: 'off' })
  const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  const left = switchOf(p), spoiled = `${TEST.data}\\zadania-nieczytelne`
  writeFileSync(spoiled, '')
  try {
    expect(await told(late.id)).toEqual({ ...late, trouble: expect.stringMatching(/zadania „[^”]*”, więc nie wiadomo[^.]*\.$/) as unknown })
    expect(await told(before.id)).toEqual(before)
    await refused('change.undo', { changeId: late.id }, 'zmienione', 'zadania „')
    await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'zadania „')
    expect(switchOf(p)).toBe(left)
    await done('change.undo', { changeId: before.id })
    await othersWork()
  } finally {
    rmSync(spoiled)
  }
  expect(await told(late.id)).toEqual(late)
  await done('change.undo', { changeId: late.id })
})

test('klucz przełączników zamknięty przed kontem: zmiana zostaje w mocy z powodem, inne działają', async () => {
  makeEntries()
  const p = PLACES[0]!
  const off = await done('startup.set', { target: p.id, state: 'off' })
  raw('key-deny', 'HKCU', p.switches, 'on')
  try {
    expect(await told(off.id)).toEqual({ ...off, trouble: expect.stringContaining('nie pozwala otworzyć') as unknown })
    await refused('change.undo', { changeId: off.id }, 'zmienione', 'nie pozwala otworzyć')
    await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'nie pozwala otworzyć')
    await othersWork()
  } finally {
    raw('key-deny', 'HKCU', p.switches, 'off')
  }
  expect(await told(off.id)).toEqual(off)
  await done('change.undo', { changeId: off.id })
  expect(switchOf(p)).toBe('-')
})

test('zajęty plik: skrót wstrzymywany przez inny program i wpis dziennika czytany przez antywirusa', async () => {
  makeEntries()
  const p = PLACES[3]!, second = Agent.open('helper-test')
  const holder = await holding('oplock', p.file!)
  try {
    const change = ask('startup.set', { target: p.id, state: 'off' })
    expect(await second.ask('svc', { call: { cmd: 'changes.list' } }, 10_000)).toMatchObject({ ok: true })
    const r = await change
    expect(r).toMatchObject({ ok: false, code: 'zajete' })
    expect(r.error).toContain(p.name)
  } finally {
    holder.kill()
    await second.close()
  }
  const c = await done('startup.set', { target: p.id, state: 'off' })
  await holding('hold', `${JOURNAL}\\${c.id}.json`, '1000')
  expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
})

test('zmienna w poleceniu wspólnego wpisu: straż ocenia je z ustawień komputera i z ustawień konta', async () => {
  const name = 'RS_ZMIANY_X', system = 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
  const [plain, defender, sly] = [`${HERE}\\zwykly`, `${HERE}\\Windows Defender`, `${HERE}\\inny.exe`]
  for (const d of [plain, defender]) mkdirSync(d, { recursive: true })
  for (const f of [`${plain}\\rs.exe`, `${defender}\\rs.exe`, sly]) copyFileSync(PROGRAM, f)
  const wpis = PLACES[1]!, skrot = PLACES[4]!
  try {
    set(wpis.hive, wpis.run!, wpis.name, text(`%${name}%\\rs.exe /x`, 2))
    writeFileSync(skrot.file!, shortcutTo(`%${name}%\\rs.exe`))
    for (const p of [wpis, skrot]) {
      for (const [computer, account, code, word] of [[dirname(GUARDED), `${sly} `, 'ostrzezenie', 'Tailscale'], [defender, `${sly} `, 'odmowa', 'zabezpieczeń'], [plain, dirname(GUARDED), 'ostrzezenie', 'Tailscale'], [plain, defender, 'odmowa', 'zabezpieczeń'], [dirname(GUARDED), defender, 'odmowa', 'zabezpieczeń']] as const) {
        set('HKLM', system, name, text(computer))
        set('HKCU', 'Environment', name, text(account))
        await refused('startup.set', { target: p.id, state: 'off', ...(code === 'odmowa' && { ack: true }) }, code, word)
        expect(switchOf(p)).toBe('-')
      }
    }
  } finally {
    set('HKLM', system, name, '-')
    set('HKCU', 'Environment', name, '-')
    makeEntries()
  }
})

// ------------------------------------------------------------------ refusals

test('odmowy: złe argumenty, cudze miejsca, lista chroniona', async () => {
  makeEntries()
  const start = 'startup.set'
  for (const id of ['', 'run-user', 'run-user:', 'inne:RS wpis', 'run-user:RS wpis\0', 'store:a', 'store:..\\..\\x', 'store:Rs.Test_x\\a\\b', 'folder-user:..\\x.lnk', 'folder-user:desktop.ini', 'folder-user:a:b', 'folder-user:..', null, 5, ['run-user:RS wpis']]) await refused(start, { target: id, state: 'off' }, 'argument')
  for (const state of ['on', '', null, 'OFF']) await refused(start, { target: PLACES[0]!.id, state }, 'argument')
  await refused(start, { target: 'run-user:nie ma takiego', state: 'off' }, 'brak')
  await refused(start, { target: 'folder-user:nie ma.lnk', state: 'off' }, 'brak')
  for (const id of ['', 'task:', 'task:RS', 'task:\\', 'task:\\Microsoft\\..\\x', 'task:\\a/b', 'task:\\\\a', 'service:x', null]) await refused('task.set', { target: id, enabled: false }, 'argument')
  await refused('task.set', { target: 'task:\\nie ma', enabled: false }, 'brak')
  for (const enabled of [true, 'false', 0, null, undefined]) await refused('task.set', { target: `task:${makeTask('cel', PROGRAM)}`, enabled }, 'argument')
  for (const id of ['', 'service:', 'service:a\\b', 'service:..\\x', 'task:\\x', null]) await refused('service.set', { target: id, start: 'manual' }, 'argument')
  await refused('service.set', { target: 'service:NieMaTakiej', start: 'manual' }, 'brak')
  for (const s of ['auto', 'off', '', null]) await refused('service.set', { target: 'service:Spooler', start: s }, 'argument')
  for (const changeId of ['', '..\\..\\config', 'f'.repeat(31), null, 5]) await refused('change.undo', { changeId }, 'argument')
  await refused('change.undo', { changeId: 'f'.repeat(32) }, 'brak')

  await refused('service.set', { target: 'service:Tcpip', start: 'manual' }, 'odmowa', 'sterownik')
  await refused('service.set', { target: `service:${TEST.service}`, start: 'manual' }, 'odmowa')
  await refused('service.set', { target: 'service:WinDefend', start: 'manual', ack: true }, 'odmowa', 'zabezpieczeń')
  // Of a service of Windows from the short list only the change that was checked, and never stopping it (D20).
  for (const start of ['delayed', 'disabled']) await refused('service.set', { target: 'service:Spooler', start, ack: true }, 'odmowa', 'tylko inna zmiana')
  await refused('service.set', { target: 'service:Spooler', start: 'manual', stopNow: true, ack: true }, 'odmowa', 'tylko inna zmiana')
  await refused('service.stop', { target: 'service:Spooler', ack: true }, 'odmowa', 'tylko inna zmiana')
  await refused('service.set', { target: 'service:Dhcp', start: 'manual', ack: true }, 'odmowa', 'spoza sprawdzonej listy')

  // A protected program: the sentence first, the change only after it was read.
  const p = PLACES[0]!
  for (const cmd of [`"${GUARDED}" /x`, `"${HERE}\\Tailscale\\nie ma.exe" /x`, `cmd.exe /c "${GUARDED}"`]) {
    set(p.hive, p.run!, p.name, text(cmd))
    await refused(start, { target: p.id, state: 'off' }, 'ostrzezenie', 'Tailscale')
    await refused(start, { target: p.id, state: 'off', ack: 'true' }, 'ostrzezenie')
  }
  set(p.hive, p.run!, p.name, text(`"${GUARDED}"`))
  const c = await done(start, { target: p.id, state: 'off', ack: true })
  await done('change.undo', { changeId: c.id })
  set(p.hive, p.run!, p.name, text('"C:\\Program Files\\Windows Defender\\nie ma.exe"'))
  await refused(start, { target: p.id, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  const guarded = `task:${makeTask('strzezone', GUARDED)}`
  await refused('task.set', { target: guarded, enabled: false }, 'ostrzezenie', 'Tailscale')
  const t = await done('task.set', { target: guarded, enabled: false, ack: true })
  await done('change.undo', { changeId: t.id })

  // Switched off by somebody else: only they switch it on, and there is nothing to take off.
  makeEntries()
  set(p.hive, p.switches, p.name, '3:030000000102030405060708')
  await refused(start, { target: p.id, state: 'off' }, 'odmowa', 'Menedżerze zadań')
  await refused('task.set', { target: `task:${makeTask('cel', PROGRAM, '<Settings><Enabled>false</Enabled></Settings>')}`, enabled: false }, 'odmowa', 'już wyłączone')
  expect((await changes()).filter((x) => x.state === 'active')).toEqual([])
  makeEntries()
})

test('niczego z tej maszyny nie da się zmienić, a powody zgadzają się z listą agenta', async () => {
  for (const n of OURS) run('sc.exe', ['delete', n])
  dropTasks(TASKS)
  for (const p of PLACES) if (p.run) set(p.hive, p.run, p.name, '-')
  for (const p of PLACES) if (p.file) rmSync(p.file, { force: true })
  const all = async (): Promise<{ ours: string[]; windows: string[] }> => {
    const tasks = await list<TaskEntry>('tasks.list')
    const state = (of: TaskEntry[]): string[] => of.map((e) => `${e.id} ${String(e.enabled)}`)
    return {
      ours: [...(await list<StartupEntry>('startup.list')).map((e) => `${e.id} ${String(e.enabled)}`), ...state(tasks.filter((e) => !e.microsoft)), ...(await list<ServiceEntry>('services.list')).map((e) => `${e.id} ${String(e.start)}`)],
      windows: state(tasks.filter((e) => e.microsoft))
    }
  }
  const before = await all()
  const outside = (guard: { id: string } | null, on: boolean): string => (guard?.id === 'zabezpieczenia' || !on ? 'odmowa' : guard ? 'ostrzezenie' : 'odmowa-test')
  const seen: Record<string, number> = {}
  const check = async (cmd: string, args: Record<string, unknown>, expected: string[]): Promise<void> => {
    const r = await ask(cmd, args)
    expect.soft({ args, ok: r.ok, fits: expected.includes(String(r.code)) }, `${String(r.code)} ${String(r.error)}`).toEqual({ args, ok: false, fits: true })
    seen[`${cmd} ${String(r.code)}`] = (seen[`${cmd} ${String(r.code)}`] ?? 0) + 1
  }
  for (const e of await list<StartupEntry>('startup.list')) await check('startup.set', { target: e.id, state: 'off' }, [outside(e.protected, e.enabled), 'odmowa'])
  for (const e of await list<TaskEntry>('tasks.list')) await check('task.set', { target: e.id, enabled: false }, [e.microsoft ? 'odmowa' : outside(e.protected, e.enabled)])
  for (const e of await list<ServiceEntry>('services.list')) {
    const own = e.key === TEST.service
    // `only`: a service of Windows from the short list. Nothing is told beforehand, and one change alone is taken.
    const may = (possible: boolean, start?: string): string[] => [own || e.changeable === 'nie' || !possible || (e.only && start !== e.only) ? 'odmowa' : e.changeable === 'zgoda' && !e.only ? 'ostrzezenie' : 'odmowa-test']
    for (const start of ['manual', 'delayed']) await check('service.set', { target: e.id, start }, may(e.start === 'auto' || (e.start === 'delayed' && start === 'manual'), start))
    await check('service.set', { target: e.id, start: 'disabled', stopNow: true }, may(e.start !== 'disabled'))
    await check('service.stop', { target: e.id }, may(true))
  }
  console.log(JSON.stringify(seen))
  const after = await all()
  expect(after.ours).toEqual(before.ours)
  // Windows switches a task of its own on and off by itself now and then; a refusal that changed them all the same would show in every one.
  const moved = after.windows.filter((t) => !before.windows.includes(t))
  expect(moved.length, moved.join(', ')).toBeLessThanOrEqual(2)
  makeEntries()
})

test('dowiązania: rejestr i folder Autostart nie zaprowadzą usługi gdzie indziej', async () => {
  const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  const target = 'Software\\RS zmiany\\cel'
  set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  set('HKCU', target, 'State', '4:02000000')
  set('HKCU', key, 'State', '4:02000000')
  const c = await done('startup.set', { target: id, state: 'off' })
  // The key is swapped for a link after the change, then before one.
  raw('remove', 'HKCU', key)
  raw('link', 'HKCU', key, `\\REGISTRY\\USER\\${me}\\${target}`)
  try {
    // The link works: an ordinary program comes to the other key through it.
    expect(get('HKCU', key, 'State')).toBe('4:02000000')
    set('HKCU', target, 'State', '4:01000000')
    await refused('change.undo', { changeId: c.id }, 'zmienione')
    expect(get('HKCU', target, 'State')).toBe('4:01000000')
    set('HKCU', target, 'State', '4:02000000')
    await refused('startup.set', { target: id, state: 'off' }, 'odmowa', 'dowiązaniem')
    expect(get('HKCU', target, 'State')).toBe('4:02000000')
  } finally {
    raw('unlink', 'HKCU', key)
  }
  const file = `${dirname(PLACES[3]!.file!)}\\RS dowiązanie.lnk`
  symlinkSync(PLACES[3]!.file!, file)
  try {
    await refused('startup.set', { target: 'folder-user:RS dowiązanie.lnk', state: 'off' }, 'odmowa', 'dowiązanie')
    expect(get('HKCU', `${SWITCH}\\StartupFolder`, 'RS dowiązanie.lnk')).toBe('-')
  } finally {
    rmSync(file, { force: true })
  }
})

// ------------------------------------------------------------------ broken off

/** The service ends at this place as if the power went out; the next question starts it again. */
async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  const r = await ask(cmd, { ...args, break: at })
  expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  expect((await untilState(TEST, 1)).state).toBe(1)
}

test('przerwane między dziennikiem a systemem: wpis dostaje prawdziwy stan', async () => {
  makeEntries()
  const p = PLACES[0]!, machine = PLACES[1]!
  const newest = async (): Promise<Change> => (await changes())[0]!
  for (const x of [p, machine]) {
    await cut('startup.set', { target: x.id, state: 'off' }, 'journal')
    expect(await newest()).toMatchObject({ target: x.id, state: 'undone' })
    expect(switchOf(x)).toBe('-')
    await cut('startup.set', { target: x.id, state: 'off' }, 'part1')
    const c = await newest()
    expect(c).toMatchObject({ target: x.id, state: 'active' })
    await cut('change.undo', { changeId: c.id }, 'undo-journal')
    expect(await stateOf(c.id)).toBe('active')
    expect(switchOf(x)).toMatch(/^3:03/)
    await cut('change.undo', { changeId: c.id }, 'undo-part1')
    expect(await stateOf(c.id)).toBe('undone')
    expect(switchOf(x)).toBe('-')
  }

  // Off without the task that would start it later: then it is simply off, and says so.
  await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part1')
  const off = await newest()
  expect(off).toMatchObject({ state: 'active', delayMinutes: null })
  expect(off.summary).not.toContain('min')
  await done('change.undo', { changeId: off.id })
  await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part2')
  const later = await newest()
  expect(later).toMatchObject({ state: 'active', delayMinutes: 4 })
  await cut('change.undo', { changeId: later.id }, 'undo-part2')
  expect(await newest()).toMatchObject({ id: later.id, state: 'active', delayMinutes: null })
  await done('change.undo', { changeId: later.id })
  expect(switchOf(p)).toBe('-')
  expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)

  const path = settled(makeTask('przerwane', PROGRAM)), xml = fingerprint(taskFile(path))
  const id = makeService('RsZmianyAuto', PROGRAM, 'auto'), dump = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  const now = (what: string): string => (what === 'task' ? fingerprint(taskFile(path)) : raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`))
  for (const [what, cmd, args, before] of [['task', 'task.set', { target: `task:${path}`, enabled: false }, xml], ['service', 'service.set', { target: id, start: 'manual' }, dump]] as const) {
    await cut(cmd, args, 'journal')
    expect(await newest()).toMatchObject({ what, state: 'undone' })
    expect(now(what)).toBe(before)
    await cut(cmd, args, 'part1')
    const c = await newest()
    expect(c).toMatchObject({ what, state: 'active' })
    expect(now(what)).not.toBe(before)
    await done('change.undo', { changeId: c.id })
    expect(now(what)).toBe(before)
  }

  // Somebody changed it while the service was down.
  await cut('startup.set', { target: p.id, state: 'off' }, 'part1')
  set(p.hive, p.switches, p.name, '3:020000000000000000000000')
  expect(await newest()).toMatchObject({ state: 'changed-elsewhere' })
  expect(switchOf(p)).toBe('3:020000000000000000000000')
  makeEntries()
})

test('dziennik: pełna wartość przed zmianą, uszkodzony wpis nie zasłania innych', async () => {
  makeEntries()
  const p = PLACES[1]!
  set(p.hive, p.switches, p.name, '3:0600aabbcc')
  await cut('startup.set', { target: p.id, state: 'off' }, 'journal')
  const files = readdirSync(JOURNAL).filter((f) => f.endsWith('.json'))
  const texts = files.map((f) => readFileSync(`${JOURNAL}\\${f}`, 'utf8'))
  const { signature, ...entry } = texts.map((t) => JSON.parse(t) as { state: string; signature: string }).find((r) => r.state === 'pending')!
  expect(texts).toContain(sealed(entry))
  expect(signature).toMatch(/^[0-9a-f]{64}$/)
  expect(entry).toMatchObject({ target: p.id, parts: [{ kind: 'value', place: 'machine', name: 'RS wpis', before: '3:0600aabbcc', after: expect.stringMatching(/^3:03000000/) as unknown }] })
  expect(await gaps()).toEqual([])
  const known = (await changes()).length
  // Half a file, a part that is no part, another change's entry, a state nobody knows, one nobody has signed, a foreign name; the last one is only an unfinished write.
  const good = { target: p.id, state: 'active', parts: [{ kind: 'value', place: 'machine', key: 'x', name: 'x' }] }
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((x) => x.repeat(32)) as [string, string, string, string, string]
  const broken: [string, string][] = [
    [`${a}.json`, '{"id":'], [`${b}.json`, sealed({ ...good, id: b, parts: ['x'] })], [`${c}.json`, sealed({ ...good, id: a })],
    [`${d}.json`, sealed({ ...good, id: d, state: 'x' })], [`${e}.json`, sealed({ ...good, id: e }).replace('active', 'undone')], ['notatki.json', '{}'], [`${a}.new`, 'x']
  ]
  try {
    writeFileSync(`${JOURNAL}\\${broken[0]![0]}`, broken[0]![1])
    expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu w dzienniku zmian nie da się odczytać\. /)])
    for (const [name, body] of broken) writeFileSync(`${JOURNAL}\\${name}`, body)
    const said = await gaps()
    expect(said).toEqual([expect.stringMatching(/^Nieczytelne wpisy w dzienniku zmian: 6\. [^\\]*\.$/)])
    expect(await changes()).toHaveLength(known)
    expect((await changes())[0]).toMatchObject({ target: p.id, state: 'undone' })
  } finally {
    for (const [name] of broken) rmSync(`${JOURNAL}\\${name}`, { force: true })
  }
  expect(await gaps()).toEqual([])
})

test('wpis dziennika: dowiązanie pod nazwą pliku roboczego nie prowadzi zapisu gdzie indziej', async () => {
  makeEntries()
  const p = PLACES[1]!, other = `${HERE}\\cudzy plik.txt`
  for (const [what, link] of [['druga nazwa pliku', linkSync], ['dowiązanie', symlinkSync]] as const) {
    writeFileSync(other, 'cudze')
    const c = await done('startup.set', { target: p.id, state: 'off' })
    const entry = `${JOURNAL}\\${c.id}`
    link(other, `${entry}.new`)
    expect.soft(await done('change.undo', { changeId: c.id }), what).toEqual({ ...c, state: 'undone' })
    expect.soft(readFileSync(other, 'utf8'), what).toBe('cudze')
    expect.soft(existsSync(`${entry}.new`), what).toBe(false)
    const now = lstatSync(`${entry}.json`)
    expect.soft([now.isSymbolicLink(), now.nlink], what).toEqual([false, 1])
  }
  rmSync(other)
})

// ------------------------------------------------------------------ with Windows' consent

test('usługa z listy chronionej: ostrzeżenie, bilet, zgoda Windowsa i cofnięcie tą samą drogą', async () => {
  const id = makeService('RsZmianyStraz', GUARDED, 'auto')
  const dump = (): string => raw('dump', 'HKLM', `${SERVICES}\\RsZmianyStraz`)
  const before = dump()
  await refused('service.set', { target: id, start: 'manual' }, 'ostrzezenie', 'Tailscale')
  const wait = async (cmd: string, args: Record<string, unknown>): Promise<{ ticketId: string; summary: string; changeId: string }> => {
    const r = await ask(cmd, args)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.any(String) as unknown, summary: expect.stringContaining('RsZmianyStraz') as unknown, changeId: expect.any(String) as unknown })
    // Nothing has happened yet, and nobody may think it has.
    expect(r).not.toHaveProperty('change')
    return r as unknown as { ticketId: string; summary: string; changeId: string }
  }
  const consent = (t: { ticketId: string; summary: string }): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary })
  const first = await wait('service.set', { target: id, start: 'manual', ack: true })
  expect(dump()).toBe(before)
  expect(await stateOf(first.changeId)).toBeUndefined()
  const second = await wait('service.set', { target: id, start: 'manual', ack: true })
  // The first was replaced by the second: its consent does nothing.
  expect(await consent(first)).toMatchObject({ ok: false, code: 'brak' })
  expect(dump()).toBe(before)
  expect(await consent(second)).toMatchObject({ ok: true })
  const c = (await changes()).find((x) => x.id === second.changeId)!
  expect(c).toMatchObject({ what: 'service', target: id, state: 'active' })
  expect(startOf('RsZmianyStraz')).toBe('DEMAND_START')
  await refused('service.set', { target: id, start: 'delayed', ack: true }, 'odmowa', 'cofnij poprzednią')

  const back = await wait('change.undo', { changeId: c.id })
  expect(back.changeId).toBe(c.id)
  expect(await stateOf(c.id)).toBe('active')
  expect(await consent(back)).toMatchObject({ ok: true })
  expect(await stateOf(c.id)).toBe('undone')
  expect(dump()).toBe(before)

  // Changed between the question and the consent.
  const late = await wait('service.set', { target: id, start: 'manual', ack: true })
  run('sc.exe', ['config', 'RsZmianyStraz', 'start=', 'delayed-auto'])
  const theirs = dump()
  expect(await consent(late)).toMatchObject({ ok: false, code: 'zmienione' })
  expect(await stateOf(late.changeId)).toBeUndefined()
  expect(dump()).toBe(theirs)
  // rs-admin broken off long ago: the service looks for itself.
  const broken = await wait('service.set', { target: id, start: 'manual', ack: true })
  const file = `${JOURNAL}\\${broken.changeId}.json`
  await stopService(TEST)
  const { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  expect(signature).toBeTruthy()
  writeFileSync(file, sealed({ ...entry, state: 'pending', touchedAt: Date.now() - 120_000 }))
  expect(await stateOf(broken.changeId)).toBe('undone')
  expect(await consent(broken)).toMatchObject({ ok: false })
  expect(dump()).toBe(theirs)
})

// ------------------------------------------------------------------ whose account

/** Lines to the pipe from an ordinary account whose own registry is loaded, and its answers. `level`: what it lets the service do. */
function asOwner(level: string, before: string, lines: string[], after = ''): string[] {
  const base = `${SHARED}\\konto`
  rmSync(`${base}.txt`, { force: true })
  writeFileSync(`${base}.ps1`, `\ufeff$ErrorActionPreference='Stop'
function Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }
try {
${before}
$p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', '${level}', 'None')
$p.Connect(20000)
$w = New-Object IO.StreamWriter($p, (New-Object Text.UTF8Encoding $false)); $r = New-Object IO.StreamReader($p, (New-Object Text.UTF8Encoding $false))
$id = ''
foreach ($l in @(${lines.map((l) => `'${l}'`).join(', ')})) {
  $w.Write($l.Replace('$ID', $id) + "\`n"); $w.Flush()
  do { $a = $r.ReadLine() } while ($a -ne $null -and -not $a.Contains('"re":'))
  Say $a
  if ($a -match '"change":\\{"id":"([0-9a-f]{32})"') { $id = $Matches[1] }
}
$p.Dispose()
${after}
} catch { Say "BŁĄD $($_.Exception.GetBaseException().Message)" }
`)
  ps(`$c = New-Object PSCredential('${owner.name}', (ConvertTo-SecureString '${owner.word}' -AsPlainText -Force))
    Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1' -Credential $c -LoadUserProfile -WindowStyle Hidden -WorkingDirectory '${SHARED}' -Wait`)
  return readFileSync(`${base}.txt`, 'utf8').trim().split('\n')
}

test('zwykłe konto zmienia tylko swoje, a cudzych zmian nie widzi', async () => {
  await ready()
  // Holds the service, so that it does not end between the two accounts.
  await changes()
  const make = `if (-not (Test-Path 'HKCU:\\${RUN}')) { New-Item 'HKCU:\\${RUN}' -Force | Out-Null }; Set-ItemProperty 'HKCU:\\${RUN}' 'RS konto' '"${PROGRAM}" /konto'`
  const now = `Say $(if (($k = Get-Item 'HKCU:\\${SWITCH}\\Run' -ErrorAction SilentlyContinue) -and $k.GetValue('RS konto')) { ($k.GetValue('RS konto') | % { $_.ToString('x2') }) -join '' } else { 'brak' })`
  const mine = 'run-user:RS konto'
  const off = JSON.stringify({ id: 1, cmd: 'startup.set', target: mine, state: 'off' }), seen = JSON.stringify({ id: 2, cmd: 'changes.list' }), undo = '{"id":3,"cmd":"change.undo","changeId":"$ID"}'

  // A client that does not lend its rights: the service must not go on with its own.
  for (const level of ['Identification', 'Anonymous']) {
    const [said, value] = asOwner(level, make, [off], now)
    expect(JSON.parse(said!), level).toMatchObject({ re: 1, ok: false, code: 'odmowa' })
    expect(value).toBe('brak')
  }

  const [set1, list1, value1] = asOwner('Impersonation', make, [off, seen], now)
  const change = (JSON.parse(set1!) as Did).change!
  expect(change).toMatchObject({ target: mine, name: TITLE, state: 'active' })
  expect((JSON.parse(list1!) as { entries: Change[] }).entries).toContainEqual(change)
  expect(value1).toMatch(/^03000000/)
  // The administrator who runs this test has the same entry of its own: that one is not touched, and the change is not theirs.
  expect(await stateOf(change.id)).toBeUndefined()
  await refused('change.undo', { changeId: change.id }, 'brak')
  const p = PLACES[0]!
  const own = await done('startup.set', { target: p.id, state: 'off' })
  const [other, back, after] = asOwner('Impersonation', '', [JSON.stringify({ id: 4, cmd: 'change.undo', changeId: own.id }), undo.replace('$ID', change.id)], now)
  expect(JSON.parse(other!)).toMatchObject({ ok: false, code: 'brak' })
  expect(JSON.parse(back!)).toMatchObject({ ok: true, change: { id: change.id, state: 'undone' } })
  expect(after).toBe('brak')
  await done('change.undo', { changeId: own.id })
})

test('zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne', async () => {
  const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`, shown = `task:${makeTask('widoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;BU)')}`
  const svc = (cmd: string, args: Record<string, unknown>): { send: Record<string, unknown> } => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  const off = (target: string): { send: Record<string, unknown> } => svc('task.set', { target, enabled: false })
  const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  expect(theirs.map((t) => t.id)).toContain(shown)
  expect(theirs.map((t) => t.id)).not.toContain(hidden)
  const others = theirs.filter((t) => t.id !== shown && !t.microsoft)
  const [no, yes, ...rest] = agentAs(owner, 'helper-test', [off(hidden), off(shown), ...others.map((t) => off(t.id))]).answers
  expect(no).toMatchObject({ ok: false, code: 'brak' })
  expect(yes).toMatchObject({ ok: true })
  for (const [i, r] of rest.entries()) expect(['odmowa-test', 'odmowa', 'ostrzezenie'], others[i]!.id).toContain(r.code)
  // Whoever may use the helper may undo what is changed for the whole computer.
  await done('change.undo', { changeId: (yes!.change as Change).id })
})

// A check of what happens, not of the path in Scheduler.Visible: the Windows of the CI answers the same when the service opens
// the file by its letter.
test('zachowanie: konto, które podmieni swoją literę C:, nadal nie dosięga ukrytego zadania', async () => {
  const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`
  const letter = `${SHARED}\\litera`, own = `\\Windows\\System32\\Tasks${hidden.slice(5)}`, line = `${SHARED}\\polecenie.json`
  mkdirSync(dirname(`${letter}${own}`), { recursive: true })
  writeFileSync(`${letter}${own}`, 'x')
  writeFileSync(line, JSON.stringify({ id: 2, cmd: 'task.set', target: hidden, enabled: false }))
  const [there, answer] = psAs(owner, `& '${RAW}' remap '${TEST.pipe}' '${letter}' '${line}' 'C:${own}' | % { Say $_ }`).split(/\r?\n/)
  expect(there).toBe('True')
  expect(JSON.parse(answer!)).toMatchObject({ re: 2, ok: false, code: 'brak' })
  expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === hidden)).toMatchObject({ enabled: true })
})

// ------------------------------------------------------------------ the three readings

test('historia startu, wpływ programów i stan dysków', async () => {
  const boots = await ask('boot.history')
  expect(boots, JSON.stringify(boots)).toMatchObject({ ok: true })
  const rows = boots.rows as BootRow[], gaps = boots.gaps as string[]
  console.log(`boot.history: ${JSON.stringify(rows.slice(0, 3))} ${JSON.stringify(gaps)}`)
  const theirs = Number(ps("@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 100 -ErrorAction SilentlyContinue).Count"))
  const last = Number(ps("$e = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 1; [long](($e.TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds)"))
  expect(theirs).toBeGreaterThan(0)
  expect(rows.length).toBeGreaterThanOrEqual(theirs)
  expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).sort((a, b) => b - a))
  expect(rows.some((r) => Math.abs(r.at - last) < 2000 && r.kind !== null)).toBe(true)
  // No time without a measurement, and then a sentence.
  expect(rows.every((r) => r.ms === null || r.ms > 0)).toBe(true)
  if (rows.every((r) => r.ms === null)) expect(gaps.join(' ')).toMatch(/pomiar|ile trwał/)

  // Windows Server has no such log at all: no rows, and a sentence instead of a guess.
  const delays = await ask('boot.delays')
  console.log(`boot.delays: ${JSON.stringify(delays).slice(0, 2000)}`)
  expect(delays).toMatchObject({ ok: true })
  const known = ps("if (Get-WinEvent -ListLog 'Microsoft-Windows-Diagnostics-Performance/Operational' -ErrorAction SilentlyContinue) { 'jest' }") === 'jest'
  expect(delays.gaps).toEqual(known ? [] : [expect.stringContaining('nie wiadomo, co opóźniało start')])
  if (!known) expect(delays.rows).toEqual([])
  for (const d of delays.rows as DelayRow[]) expect(d.name.length).toBeGreaterThan(0)

  const folder = 'C:\\Windows\\System32\\wdi\\LogFiles\\StartupInfo'
  const file = `${folder}\\${me}_StartupInfo9.xml`, made = !existsSync(folder)
  expect(existsSync(file)).toBe(false)
  const none = await ask('startup.impact')
  expect(none).toMatchObject({ ok: true })
  console.log(`startup.impact: ${JSON.stringify(none).slice(0, 300)}`)
  if (!(none.rows as unknown[]).length) expect((none.gaps as string[]).join(' ')).toContain('Windows nie zapisał')
  const xml = (body: string): string => `<?xml version="1.0" encoding="UTF-16"?><StartupData>${body}</StartupData>`
  const one = '<Process Name="C:\\RS\\a.exe" PID="4" StartedInTraceSec="1.0"><CommandLine><![CDATA[a <b>]]></CommandLine><DiskUsage Units="bytes">2048</DiskUsage><CpuUsage Units="us">1500</CpuUsage></Process>'
  try {
    mkdirSync(folder, { recursive: true })
    writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
    const r = await ask('startup.impact')
    expect(r).toMatchObject({ ok: true, rows: [{ program: 'C:\\RS\\a.exe', diskBytes: 2048, cpuMs: 2 }] satisfies StartupImpactRow[], gaps: [] })
    writeFileSync(file, `\ufeff${xml(one).slice(0, 150)}`, 'utf16le')
    expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [], gaps: ['Pomiar programów przy ostatnim starcie jest nieczytelny.'] })
    // Of a start before the last one.
    writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
    utimesSync(file, new Date('2020-01-01'), new Date('2020-01-01'))
    if (!(none.rows as unknown[]).length) expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [] })
  } finally {
    rmSync(made ? folder : file, { force: true, recursive: made })
  }

  const disks = await ask('disks.health')
  expect(disks).toMatchObject({ ok: true })
  console.log(`disks.health: ${JSON.stringify(disks.rows)}`)
  const health = disks.rows as (Pick<SensorRow, 'id' | 'celsius' | 'detail'> & { health: string | null; key: string | null; serial: boolean | null; numbers: DiskNumbers })[]
  expect(health.map((d) => d.id).sort()).toEqual(ps("Get-CimInstance Win32_DiskDrive | % { 'dysk:' + $_.Index }").split(/\r?\n/).sort())
  // Two disks are one and the same in the history only when Windows cannot tell them apart by their numbers either: some of the
  // machines of CI have such a pair, and the window then compares neither of them.
  const theirNumbers = new Map(ps(`Get-CimInstance Win32_DiskDrive | % { "dysk:$($_.Index)|$($_.Model)|$("$($_.SerialNumber)".Trim())" }`).split(/\r?\n/).map((l) => [l.slice(0, l.indexOf('|')), l.slice(l.indexOf('|'))]))
  for (const a of health) for (const b of health) if (a.key !== null && a.key === b.key) expect(theirNumbers.get(a.id), `${a.id} i ${b.id}`).toBe(theirNumbers.get(b.id))
  for (const d of health) {
    expect(['dobry', 'uwaga', 'zly', null]).toContain(d.health)
    expect(d.detail).toMatch(/^[A-ZŁŚŻ].*\.$/)
    if (d.celsius !== null) expect(d.celsius).toBeGreaterThan(0)
    if (d.key !== null) expect(d.key).toMatch(/^[0-9a-f]{16}$/)
    expect([true, false, null]).toContain(d.serial)
    if (d.key !== null) expect(d.serial).toBe(true)
    for (const [name, n] of Object.entries(d.numbers)) expect(n === null || n >= 0, name).toBe(true)
  }
})

test('dysk, który nie odpowiada: wiersz z powodem po 10 s, a inne polecenia nie czekają', async () => {
  await changes()
  const started = Date.now()
  let took = 0
  const health = ask('disks.health', { silent: 0 }).then((r) => {
    took = Date.now() - started
    return r
  })
  await changes()
  expect(Date.now() - started).toBeLessThan(2000)
  const silent = { id: 'dysk:0', celsius: null, health: null, detail: 'Dysk nie odpowiada.', key: null, serial: null, numbers: { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null } }
  const rows = (r: Did): Record<string, unknown>[] => r.rows as Record<string, unknown>[]
  const first = rows(await health)
  expect(first).toContainEqual(silent)
  expect(first.filter((d) => d.detail === silent.detail)).toHaveLength(1)
  expect(took).toBeGreaterThan(9000)
  expect(took).toBeLessThan(14_000)
  // Still busy with the last question: nobody waits for it a second time.
  const again = Date.now()
  expect(rows(await ask('disks.health'))).toContainEqual(silent)
  expect(Date.now() - again).toBeLessThan(3000)
  await sleep(8000)
  expect(rows(await ask('disks.health'))).not.toContainEqual(silent)
})

// ------------------------------------------------------------------ a pipe that is not the service's; last, because it breaks the installation

test('usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć', async () => {
  const p = PLACES[0]!, machine = PLACES[1]!
  const setup = (): { code: number | null } => run(exe('helper-test', 'rs-setup'), ['remove'])
  // null = nobody can count them
  const remove = async (active: number | null): Promise<void> => {
    const r = await agent.ask('helper.remove', {}, 180_000)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true, exitCode: 0, activeChanges: active, left: [] })
    expect(service(TEST).exists).toBe(false)
    expect(existsSync(TEST.programs)).toBe(false)
    // The key of the signatures stays as long as there is something it has signed.
    expect(get('HKLM', `${HELPER_KEY}\\Signature`, 'Key') !== '-').toBe(existsSync(TEST.data))
    // What the uninstaller of the app tells: it has no right to look into the folder.
    expect(psAs(owner, `$v = Get-ItemProperty 'HKLM:\\${HELPER_KEY}' -ErrorAction SilentlyContinue; Say "$($v.ActiveChanges)|$($v.UnknownChanges)"`)).toBe(`${active || ''}|${active === null ? 1 : ''}`)
  }
  makeEntries()
  for (const c of await changes()) if (c.state === 'active') await done('change.undo', { changeId: c.id })

  // Somebody has switched it on again: there is nothing left to undo, so nothing is left behind.
  const gone = await done('startup.set', { target: machine.id, state: 'off' })
  set(machine.hive, machine.switches, machine.name, '3:020000000000000000000000')
  expect(await stateOf(gone.id)).toBe('changed-elsewhere')
  await remove(0)
  expect(existsSync(TEST.data)).toBe(false)

  await ready()
  expect(await changes()).toEqual([])
  const undone = await done('startup.set', { target: machine.id, state: 'off' })
  await done('change.undo', { changeId: undone.id })
  const kept = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  const task = (await list<TaskEntry>('tasks.list')).find((t) => t.path.startsWith('\\RegulatedSpace Test\\'))!.path
  const left = switchOf(p)
  await remove(1)
  expect(readdirSync(TEST.data)).toEqual(['journal'])
  expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  // What was changed in Windows is as it was: only the journal knows how to take it back.
  expect(switchOf(p)).toBe(left)
  expect(existsSync(taskFile(task))).toBe(true)
  // Once more there is only the journal, and it stays again.
  expect(setup().code).toBe(1001)
  expect(readdirSync(TEST.data)).toEqual(['journal'])

  await ready()
  expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  expect(switchOf(p)).toBe('-')
  expect(existsSync(taskFile(task))).toBe(false)

  // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  dropTasks('\\RegulatedSpace Test')
  await remove(1)
  await ready()
  expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })

  // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  const busy = await agent.ask('helper.remove', {}, 180_000)
  holder.kill()
  expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  await ready()
  expect(await gaps()).toEqual([])
  expect(await stateOf(bare.id)).toBe('undone')

  // What cannot be read may be a change in force.
  writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  await remove(null)
  expect(readdirSync(TEST.data)).toEqual(['journal'])
  await ready()
  expect(await gaps()).toHaveLength(1)
  rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
})

test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  const p = PLACES[0]!, foreign = 'b'.repeat(32)
  const grant = (...folders: string[]): void => {
    for (const f of folders) {
      const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
      if (r.code !== 0) throw new Error(r.out)
    }
  }
  const dropAside = (): void => {
    for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  }
  try {
    for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
      makeEntries()
      await ready()
      expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
      const c = await done('startup.set', { target: p.id, state: 'off' })
      await stopService(TEST)
      grant(...folders)
      // What such rights let anybody write; its signature is another entry's.
      writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
      const no = await ask('changes.list')
      expect(no).toMatchObject({ ok: false, code: 'blad' })
      expect(no.error).toContain('zmienione uprawnienia')
      install()
      expect(await told(c.id), folders.join()).toEqual(c)
      expect(await told(foreign)).toBeUndefined()
      expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
      rmSync(`${JOURNAL}\\${foreign}.json`)
      expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
      expect(switchOf(p)).toBe('-')
      dropAside()
    }

    // A delayed program switched on again: its task is still there, so the change counts.
    const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
    set(p.hive, p.switches, p.name, TURNED_ON)
    expect(await stateOf(late.id)).toBe('active')
    grant(TEST.data)
    expect(await agent.ask('helper.remove', {}, 180_000)).toMatchObject({ ok: true, activeChanges: 1 })
    expect(readdirSync(TEST.data)).toEqual(['journal'])
    await ready()
    expect(await stateOf(late.id)).toBe('active')
    await done('change.undo', { changeId: late.id })
    expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
    dropAside()

    // Somebody holds an entry (by another name of its file, or the folder could not even be moved) while it has to be taken
    // over: nothing is counted as nothing, and the setup that can read it takes it.
    const before = switchOf(p)
    // As the undone delay above has left it.
    expect(before).toBe(TURNED_ON)
    const c = await done('startup.set', { target: p.id, state: 'off' }), second = `${HERE}\\drugi wpis.json`
    await stopService(TEST)
    rmSync(second, { force: true })
    linkSync(`${JOURNAL}\\${c.id}.json`, second)
    const holder = await holding('hold', second, '600000', 'sam')
    expect(() => readFileSync(`${JOURNAL}\\${c.id}.json`), 'trzymany pod drugą nazwą').toThrow(/EBUSY/)
    grant(TEST.data)
    const gone = await agent.ask('helper.remove', {}, 180_000), [old, ...more] = aside(TEST)
    expect(more).toEqual([])
    expect(gone, `${JSON.stringify(gone)}\ntrzymający: ${holder.exitCode ?? 'działa'}\n${second} plik ${statSync(second, { bigint: true }).ino}\n${journals()}`).toMatchObject({ ok: true, activeChanges: null, left: [old] })
    expect(get('HKLM', HELPER_KEY, 'UnknownChanges')).toBe('4:01000000')
    await ready()
    expect(await told(c.id)).toBeUndefined()
    expect(await gaps()).toEqual([expect.stringContaining(`„${old}”`)])
    holder.kill()
    await stopService(TEST)
    install()
    expect(await told(c.id)).toEqual(c)
    expect(await gaps()).toEqual([])
    await done('change.undo', { changeId: c.id })
    expect(switchOf(p)).toBe(before)
  } finally {
    dropAside()
    await ready()
  }
})

test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  await agent.close()
  await stopService(TEST)
  // The service „runs”, but its pipe was made by another program.
  run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
  expect((await startService(TEST)).state).toBe(4)
  // On this account, which may take over any client that lets it: an ordinary one never could.
  const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  const said: string[] = []
  createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  const round = async (): Promise<string[]> => {
    for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
    expect(said.at(-1)).toBe('czeka')
    return said.splice(0).slice(0, -1)
  }
  try {
    await round()
    const then = async (work: () => Promise<unknown>): Promise<string[]> => {
      const r = await work()
      void r
      for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
      return said.splice(0).filter((l) => l !== 'czeka')
    }
    // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
    const open = '40120000', tracked = '40160000'
    expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
    expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
    agent = Agent.open('helper-test')
    const answers = await then(async () => {
      const r = await ask('changes.list')
      expect(r).toMatchObject({ ok: false, code: 'odmowa' })
      expect(r.error).toContain('Inny program zajął połączenie')
    })
    expect(answers.length).toBeGreaterThan(0)
    expect(answers.length % 3).toBe(0)
    for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  } finally {
    fake.kill()
    await stopService(TEST)
  }
})
