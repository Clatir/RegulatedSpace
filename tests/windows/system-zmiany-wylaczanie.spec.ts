/**
 * Switching off and getting rid of things of „Co zamula” on real Windows (docs/kontrakty.md 5, D48): services stopped and
 * started again, processes ended with and without Windows' consent, add-ons of Explorer. Only services, programs and entries
 * this file makes, all in the place of the test.
 */
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { AddonEntry, Change, ProcessRow, ServiceEntry, StartupEntry, TaskEntry } from '../../src/shared/slow'
import { Agent, agentAs, exe, makeAccount, PLACE, prepare, PROGRAMS, ps, psAs, run, service, sleep, startService, TEST, untilState, type Account, type Line, type Step } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const HERE = `${PLACE}\\wylaczanie`
const PROGRAM = `${HERE}\\rs program.exe`
/** On the list of protected programs, and on the one of security, by its folder. */
const GUARDED = `${HERE}\\Tailscale\\rs.exe`
const SECURITY = `${HERE}\\ESET\\rs.exe`
/** Security that only the name of its maker gives away · a part of Windows that only its version gives away. */
const HEIMDAL = `${HERE}\\rs wydawca.exe`
const BUILT = `${HERE}\\rs skladnik.exe`
/** A program with two windows; with „nie” they do not close. It starts a second process without one. */
const WINDOWS = `${HERE}\\RS okna.exe`
const GUARDED_WINDOWS = `${HERE}\\Tailscale\\RS okna.exe`
const RAW = `${PROGRAMS}\\raw.exe`
const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
const OURS = ['RsWylB', 'RsWylA', 'RsWylUparta', 'RsWylStraz']
const TASKS = '\\RS wylaczanie'

let agent: Agent
let owner: Account

const raw = (...args: string[]): string => {
  const r = run(RAW, args)
  if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  return r.out.trim()
}
function compile(file: string, ...args: string[]): void {
  if (existsSync(file)) return
  const r = run(CSC, ['/nologo', '/codepage:65001', `/out:${file}`, ...args])
  if (r.code !== 0) throw new Error(`csc ${file}: ${r.code} ${r.out}`)
}
type Did = Line & { change?: Change }
const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
async function done(cmd: string, args: Record<string, unknown>): Promise<Change> {
  const r = await ask(cmd, args)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  return r.change!
}
const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/
function no(r: Line, code: string, word = ''): void {
  expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
  expect(r.error).toContain(word)
  expect(r.error).toMatch(sentence)
}
const refused = async (cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> => no(await ask(cmd, args), code, word)
const told = async (id: string): Promise<Change | undefined> => {
  const r = await ask('changes.list')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return (r.entries as Change[]).find((c) => c.id === id)
}
const consent = (t: Line): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000)
async function ticket(cmd: string, args: Record<string, unknown>, words: string): Promise<Line> {
  const r = await ask(cmd, args)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary: expect.stringContaining(words) as unknown })
  expect(r).not.toHaveProperty('change')
  return r
}

/** As long as `then` runs, nobody else can open the file; „pisze”: another program has it open for writing, and it can be read. */
async function held(file: string, then: () => Promise<void>, how: 'sam' | 'pisze' = 'sam'): Promise<void> {
  const holder = spawn(RAW, ['hold', file, '600000', how], { stdio: ['ignore', 'pipe', 'inherit'] })
  const gone = new Promise<void>((ok) => holder.once('exit', () => ok()))
  try {
    await Promise.race([new Promise((ok) => holder.stdout.once('data', ok)), gone.then(() => Promise.reject(new Error(`nie trzyma ${file}`)))])
    await then()
  } finally {
    holder.kill()
    await gone
  }
}
const UNKNOWN = 'nie wiadomo, czy to zabezpieczenia'
/** The same file by the names Windows keeps for old programs: „…\\TAILSC~1\\rs.exe”. */
function shortOf(file: string): string {
  const short = ps(`(New-Object -ComObject Scripting.FileSystemObject).GetFile('${file}').ShortPath`).trim()
  expect(short).toMatch(/\\TAILSC~\d\\/i)
  return short
}

// ------------------------------------------------------------------ services

function makeService(name: string, program: string, start: string, mode = 'service', needs = ''): string {
  const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" ${mode}`, 'start=', start, 'DisplayName=', `RS usługa ${name}`, ...(needs ? ['depend=', needs] : [])])
  if (r.code !== 0) throw new Error(r.out)
  return `service:${name}`
}
const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
const named = (name: string): typeof TEST => ({ ...TEST, service: name })
const runs = (name: string): boolean => service(named(name)).state === 4
async function begin(name: string): Promise<void> {
  expect((await startService(named(name))).state, name).toBe(4)
}
const dump = (name: string): string => raw('dump', 'HKLM', `${SERVICES}\\${name}`)
const listed = async (id: string): Promise<ServiceEntry | undefined> => ((await agent.ask('services.list')).entries as ServiceEntry[]).find((s) => s.id === id)

async function dropServices(): Promise<void> {
  for (const n of OURS) {
    const s = service(named(n))
    if (!s.exists) continue
    if (s.state !== 1) {
      run('sc.exe', ['stop', n])
      if ((await untilState(named(n), 1, 3000)).state !== 1) run('taskkill.exe', ['/f', '/pid', String(s.pid)])
      await untilState(named(n), 1)
    }
    run('sc.exe', ['delete', n])
  }
}
const dropPrograms = (): void => void run('taskkill.exe', ['/f', ...['rs program.exe', 'rs wydawca.exe', 'rs.exe', 'RS okna.exe'].flatMap((n) => ['/im', n])])

test.beforeAll(async () => {
  prepare()
  for (const d of ['Tailscale', 'ESET']) mkdirSync(`${HERE}\\${d}`, { recursive: true })
  compile(RAW, 'helper\\tests\\slow-windows\\Raw.cs')
  for (const f of [PROGRAM, GUARDED, SECURITY]) if (!existsSync(f)) copyFileSync(RAW, f)
  writeFileSync(`${HERE}\\wydawca.cs`, readFileSync('helper\\tests\\slow-windows\\Raw.cs', 'utf8').replace('AssemblyCompany("RS test")', 'AssemblyCompany("Heimdal Security A/S")'))
  compile(HEIMDAL, `${HERE}\\wydawca.cs`)
  copyFileSync('C:\\Windows\\System32\\where.exe', BUILT)
  if (!existsSync(WINDOWS))
    ps(`Add-Type -OutputAssembly '${WINDOWS}' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
      using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
      static class P { [STAThread] static void Main(string[] a) {
        if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
        Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
        foreach (string t in new[] { "RS okno 1", "RS okno 2" }) {
          Form f = new Form { Text = t };
          if (a.Length > 0 && a[0] == "nie") f.FormClosing += delegate(object s, FormClosingEventArgs e) { e.Cancel = true; };
          f.FormClosed += delegate { if (Application.OpenForms.Count == 0) Application.Exit(); };
          f.Show(); }
        Application.Run(); } }'
      Copy-Item '${WINDOWS}' '${GUARDED_WINDOWS}'`)
  owner = makeAccount('rs-wlasciciel')
  await dropServices()
  if (!service(TEST).exists) expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])).toMatchObject({ code: 0 })
  await startService(TEST)
  agent = Agent.open('helper-test')
})

test.afterEach(({}, info) => {
  if (info.status === info.expectedStatus) return
  for (const log of ['service.log', 'admin.log']) {
    const file = `${TEST.data}\\log\\${log}`
    console.log(`--- ${log}\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  }
})

test.afterAll(async () => {
  await agent?.close()
  await dropServices()
  dropPrograms()
  if (existsSync(RAW)) raw('tasks-drop', TASKS)
  run(exe('helper-test', 'rs-setup'), ['remove'])
})

test('usługa wyłączona i zatrzymana: „Cofnij” oddaje jej start i uruchamia ją znowu', async () => {
  await dropServices()
  const id = makeService('RsWylA', PROGRAM, 'auto')
  await begin('RsWylA')
  const before = dump('RsWylA')

  const c = await done('service.set', { target: id, start: 'disabled', stopNow: true })
  expect(c).toMatchObject({ what: 'service', target: id, state: 'active', summary: expect.stringContaining('wyłączona') as unknown })
  expect(c).not.toHaveProperty('trouble')
  expect(startOf('RsWylA')).toBe('DISABLED')
  expect(runs('RsWylA')).toBe(false)
  expect(await listed(id)).toMatchObject({ start: 'disabled', running: false })
  await refused('service.set', { target: id, start: 'manual' }, 'odmowa', 'cofnij poprzednią')
  const back = await done('change.undo', { changeId: c.id })
  expect(back).toMatchObject({ state: 'undone' })
  expect(back).not.toHaveProperty('trouble')
  expect(dump('RsWylA')).toBe(before)
  expect(startOf('RsWylA')).toBe('AUTO_START')
  expect(runs('RsWylA')).toBe(true)

  // Without „stopNow” it goes on until the computer is switched off; by then it may stand, and it still comes back.
  const later = await done('service.set', { target: id, start: 'disabled' })
  expect(later).not.toHaveProperty('trouble')
  expect(runs('RsWylA')).toBe(true)
  expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
  await done('change.undo', { changeId: later.id })
  expect(runs('RsWylA')).toBe(true)

  // One that did not run before the change does not run after it either.
  expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
  expect(dump('RsWylA')).toBe(before)
  const idle = await done('service.set', { target: id, start: 'manual', stopNow: true })
  await done('change.undo', { changeId: idle.id })
  expect(runs('RsWylA')).toBe(false)
  expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })

  // Also one that starts only when something needs it; a second time there is nothing to do.
  run('sc.exe', ['config', 'RsWylA', 'start=', 'demand'])
  const manual = await done('service.set', { target: id, start: 'disabled', stopNow: true })
  expect(startOf('RsWylA')).toBe('DISABLED')
  await done('change.undo', { changeId: manual.id })
  expect(startOf('RsWylA')).toBe('DEMAND_START')
  run('sc.exe', ['config', 'RsWylA', 'start=', 'disabled'])
  await refused('service.set', { target: id, start: 'disabled', stopNow: true }, 'odmowa', 'już wyłączona')
})

test('usługa potrzebna innej: zmiana zostaje, zdanie nazywa tamtą, a nic innego nie staje', async () => {
  await dropServices()
  const a = makeService('RsWylA', PROGRAM, 'auto'), b = makeService('RsWylB', PROGRAM, 'demand', 'service', 'RsWylA')
  await begin('RsWylB')
  expect(runs('RsWylA')).toBe(true)

  const c = await done('service.set', { target: a, start: 'disabled', stopNow: true })
  expect(c).toMatchObject({ state: 'active', trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  expect(c.trouble).toMatch(sentence)
  expect([runs('RsWylA'), runs('RsWylB'), startOf('RsWylA')]).toEqual([true, true, 'DISABLED'])
  expect(await told(c.id)).toMatchObject({ state: 'active', trouble: c.trouble })
  expect(await ask('service.stop', { target: a })).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })

  expect(await ask('service.stop', { target: b })).toMatchObject({ ok: true, running: false, trouble: null })
  expect(await ask('service.stop', { target: a })).toMatchObject({ ok: true, running: false, trouble: null })
  // What the sentence said is over.
  expect(await told(c.id)).not.toHaveProperty('trouble')
  await done('change.undo', { changeId: c.id })
  expect([runs('RsWylA'), runs('RsWylB')]).toEqual([true, false])
})

test('usługa, która nie daje się zatrzymać, i taka, która po cofnięciu nie rusza', async () => {
  await dropServices()
  const stubborn = makeService('RsWylUparta', PROGRAM, 'auto', 'stubborn')
  await begin('RsWylUparta')
  const c = await done('service.set', { target: stubborn, start: 'disabled', stopNow: true })
  expect(c).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie przyjmuje polecenia zatrzymania') as unknown })
  expect(startOf('RsWylUparta')).toBe('DISABLED')
  await done('change.undo', { changeId: c.id })
  expect([startOf('RsWylUparta'), runs('RsWylUparta')]).toEqual(['AUTO_START', true])

  const own = `${HERE}\\rs znika.exe`
  copyFileSync(RAW, own)
  const id = makeService('RsWylA', own, 'auto')
  await begin('RsWylA')
  const gone = await done('service.set', { target: id, start: 'disabled', stopNow: true })
  await expect(() => renameSync(own, `${own}.bak`)).toPass({ timeout: 15_000 })
  const back = await done('change.undo', { changeId: gone.id })
  expect(back).toMatchObject({ state: 'undone', trouble: expect.stringContaining('Start usługi jest przywrócony') as unknown })
  expect(back.trouble).toMatch(sentence)
  expect(startOf('RsWylA')).toBe('AUTO_START')
  expect(await told(gone.id)).toMatchObject({ state: 'undone', trouble: back.trouble })
  rmSync(`${own}.bak`, { force: true })
})

test('usługa z listy chronionej: jeden bilet na start razem z zatrzymaniem i jeden na cofnięcie', async () => {
  await dropServices()
  const id = makeService('RsWylStraz', GUARDED, 'auto')
  await begin('RsWylStraz')
  await refused('service.stop', { target: id }, 'ostrzezenie', 'Tailscale')
  await refused('service.set', { target: id, start: 'disabled', stopNow: true }, 'ostrzezenie', 'Tailscale')
  const t = await ticket('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'wyłączenie i zatrzymanie teraz')
  expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['AUTO_START', true])
  expect(await consent(t)).toMatchObject({ ok: true })
  expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['DISABLED', false])
  const c = (await told(String(t.changeId)))!
  expect(c).toMatchObject({ state: 'active' })
  expect(c).not.toHaveProperty('trouble')
  expect(await consent(await ticket('change.undo', { changeId: c.id }, 'Cofnij zmianę usługi'))).toMatchObject({ ok: true })
  expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['AUTO_START', true])

  const stop = await ticket('service.stop', { target: id, ack: true }, 'Zatrzymaj usługę RS usługa RsWylStraz (RsWylStraz)')
  expect(await told(String(stop.changeId))).toBeUndefined()
  expect(runs('RsWylStraz')).toBe(true)
  expect(await consent(stop)).toMatchObject({ ok: true })
  expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['AUTO_START', false])
  expect(await consent(stop)).toMatchObject({ ok: false, code: 'brak' })

  // Another service needs it: nobody is asked for a consent to stop it, and the change with a consent keeps the sentence.
  makeService('RsWylB', PROGRAM, 'demand', 'service', 'RsWylStraz')
  await begin('RsWylB')
  const needed = await ask('service.stop', { target: id, ack: true })
  expect(needed).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  expect(needed).not.toHaveProperty('ticketId')
  const kept = await ticket('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'RsWylStraz')
  expect(await consent(kept)).toMatchObject({ ok: true })
  expect(await told(String(kept.changeId))).toMatchObject({ state: 'active', trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['DISABLED', true])
  expect(await consent(await ticket('change.undo', { changeId: kept.changeId }, 'Cofnij'))).toMatchObject({ ok: true })
  expect(await told(String(kept.changeId))).not.toHaveProperty('trouble')
})

test('odmowy przy usługach: sterownik, Windows, zabezpieczenia, pomocnik, złe argumenty', async () => {
  await dropServices()
  for (const target of ['', 'service:', 'service:a\\b', 'task:\\x', null, 5]) await refused('service.stop', { target }, 'argument')
  await refused('service.stop', { target: 'service:NieMaTakiej' }, 'brak')
  for (const [key, word] of [['Tcpip', 'sterownik'], ['WinDefend', 'zabezpieczeń'], ['Dhcp', 'spoza sprawdzonej listy'], ['Spooler', 'czeka na zatwierdzenie'], [TEST.service, 'pomocnik']] as const) {
    await refused('service.stop', { target: `service:${key}`, ack: true }, 'odmowa', word)
    await refused('service.set', { target: `service:${key}`, start: 'disabled', stopNow: true, ack: true }, 'odmowa', word)
  }
  const id = makeService('RsWylA', SECURITY, 'auto')
  await begin('RsWylA')
  for (const [cmd, more] of [['service.stop', {}], ['service.set', { start: 'disabled', stopNow: true }]] as const) await refused(cmd, { target: id, ack: true, ...more }, 'odmowa', 'zabezpieczeń')
  expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', true])
  await dropServices()
  const plain = makeService('RsWylA', PROGRAM, 'auto')
  for (const stopNow of ['true', 1, null]) await refused('service.set', { target: plain, start: 'disabled', stopNow }, 'argument')
  expect(startOf('RsWylA')).toBe('AUTO_START')
})

test('usługa, którą zdradza tylko wydawca, to zabezpieczenia; nieodczytany wydawca nie znaczy „nie chroniona”', async () => {
  await dropServices()
  const id = makeService('RsWylA', HEIMDAL, 'auto')
  await begin('RsWylA')
  const both = async (code: string, word: string): Promise<void> => {
    for (const ack of [false, true]) {
      await refused('service.stop', { target: id, ack }, code, word)
      await refused('service.set', { target: id, start: 'disabled', stopNow: true, ack }, code, word)
    }
  }
  await both('odmowa', 'zabezpieczeń')
  expect(await listed(id)).toMatchObject({ publisher: 'Heimdal Security A/S', changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  await held(HEIMDAL, async () => {
    await both('zajete', UNKNOWN)
    expect(await listed(id)).toMatchObject({ publisher: null, changeable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown, protected: { id: 'nie-wiadomo' } })
  })
  expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', true])

  // An ordinary one waits only as long as its file is held.
  await dropServices()
  makeService('RsWylA', PROGRAM, 'auto')
  await begin('RsWylA')
  await held(PROGRAM, () => both('zajete', UNKNOWN))
  expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', true])
  expect(await listed(id)).toMatchObject({ changeable: 'tak', protected: null })
  expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
})

test('usługa Windowsa spoza jego folderu to nadal usługa Windowsa', async () => {
  const folders = ['C:\\Program Files\\Windows RS', 'C:\\Program Files (x86)\\Windows RS']
  try {
    for (const program of [BUILT, ...folders.map((d) => `${d}\\rs program.exe`)]) {
      await dropServices()
      if (program !== BUILT) {
        mkdirSync(program.slice(0, program.lastIndexOf('\\')), { recursive: true })
        copyFileSync(RAW, program)
      }
      const id = makeService('RsWylA', program, 'auto'), running = program !== BUILT
      if (running) await begin('RsWylA')
      expect(await listed(id), program).toMatchObject({ windows: true, changeable: 'nie', why: expect.stringContaining('spoza sprawdzonej listy') as unknown })
      await refused('service.stop', { target: id, ack: true }, 'odmowa', 'spoza sprawdzonej listy')
      await refused('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'odmowa', 'spoza sprawdzonej listy')
      expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', running])
    }
  } finally {
    await dropServices()
    for (const d of folders) rmSync(d, { recursive: true, force: true })
  }

  // The real ones of this machine, read by Windows' own tools.
  const outside = ((await agent.ask('services.list')).entries as ServiceEntry[]).filter((s) => s.program && !s.program.toLowerCase().startsWith('c:\\windows\\'))
  writeFileSync(`${HERE}\\pliki.json`, JSON.stringify(outside.map((s) => s.program)))
  const versions = JSON.parse(ps(`ConvertTo-Json -Compress @(Get-Content '${HERE}\\pliki.json' -Raw -Encoding UTF8 | ConvertFrom-Json | % { $_ } | % { $v = (Get-Item -LiteralPath $_).VersionInfo; "$($v.CompanyName)|$($v.FileVersion)" })`)) as string[]
  expect(versions.length).toBe(outside.length)
  const ofMicrosoft = outside.map((s, i) => ({ ...s, says: versions[i]! })).filter((s) => s.says.startsWith('Microsoft'))
  console.log(ofMicrosoft.map((s) => `${s.windows ? 'Windows' : 'program'} ${s.changeable} ${s.key}: ${s.program} [${s.says}]`).join('\n'))
  for (const s of ofMicrosoft) expect(s.windows, `${s.key} ${s.program}`).toBe(/WinBuild/i.test(s.says) || /^c:\\program files( \(x86\))?\\windows /i.test(s.program!))
})

test('autostart i zadania: nieodczytany wydawca wstrzymuje zmianę, a brak pliku i aplikacja ze Sklepu nie', async () => {
  const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', target = 'run-user:RS wyłączanie', alias = `${HERE}\\WindowsApps\\rs sklep.exe`
  const entry = async (): Promise<StartupEntry> => ((await agent.ask('startup.list')).entries as StartupEntry[]).find((e) => e.id === target)!
  const starts = (program: string): string => raw('set', 'HKCU', RUN, 'RS wyłączanie', `1:${Buffer.from(`"${program}"\0`, 'utf16le').toString('hex')}`)
  const task = async (program: string): Promise<TaskEntry> => {
    ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'wydawca' -Action (New-ScheduledTaskAction -Execute '${program}') -Force | Out-Null`)
    return ((await agent.ask('tasks.list')).entries as TaskEntry[]).find((t) => t.path === `${TASKS}\\wydawca`)!
  }
  mkdirSync(`${HERE}\\WindowsApps`, { recursive: true })
  rmSync(alias, { force: true })
  raw('alias', alias)
  try {
    starts(HEIMDAL)
    expect(await entry()).toMatchObject({ program: HEIMDAL, protected: { id: 'zabezpieczenia' } })
    await refused('startup.set', { target, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
    await held(HEIMDAL, async () => {
      expect(await entry()).toMatchObject({ protected: { id: 'nie-wiadomo', warning: expect.stringContaining(UNKNOWN) as unknown } })
      await refused('startup.set', { target, state: 'off', ack: true }, 'zajete', UNKNOWN)
      await refused('startup.set', { target, state: 'delay', minutes: 2, ack: true }, 'zajete', UNKNOWN)
    })
    for (const program of [PROGRAM, alias, `${HERE}\\nie ma takiego.exe`]) {
      starts(program)
      expect(await entry(), program).toMatchObject({ protected: null })
      await done('change.undo', { changeId: (await done('startup.set', { target, state: 'off' })).id })
    }

    // Open for writing in another program: Windows then gives no version, which is not the same as a program that has none.
    starts(HEIMDAL)
    await held(HEIMDAL, async () => {
      expect(await entry()).toMatchObject({ publisher: null, protected: { id: 'nie-wiadomo' } })
      await refused('startup.set', { target, state: 'off', ack: true }, 'zajete', UNKNOWN)
    }, 'pisze')
    // What is no program at all has no maker to look for.
    const script = `${HERE}\\rs polecenie.cmd`
    writeFileSync(script, '@exit')
    starts(script)
    await held(script, async () => {
      expect(await entry()).toMatchObject({ program: script, protected: null })
      await done('change.undo', { changeId: (await done('startup.set', { target, state: 'off' })).id })
    }, 'pisze')

    expect(await task(HEIMDAL)).toMatchObject({ protected: { id: 'zabezpieczenia' } })
    const t = `task:${TASKS}\\wydawca`
    await refused('task.set', { target: t, enabled: false, ack: true }, 'odmowa', 'zabezpieczeń')
    await held(HEIMDAL, async () => {
      expect(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((x) => x.id === t)).toMatchObject({ protected: { id: 'nie-wiadomo' } })
      await refused('task.set', { target: t, enabled: false, ack: true }, 'zajete', UNKNOWN)
    })
    expect(await task(PROGRAM)).toMatchObject({ protected: null })
    await done('change.undo', { changeId: (await done('task.set', { target: t, enabled: false })).id })
  } finally {
    raw('set', 'HKCU', RUN, 'RS wyłączanie', '-')
    raw('tasks-drop', TASKS)
    rmSync(alias, { force: true })
  }
})

test('krótka nazwa pliku w usłudze, autostarcie i zadaniu to nadal program chroniony', async () => {
  await dropServices()
  const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', target = 'run-user:RS krótka', t = `task:${TASKS}\\krotka`
  const short = shortOf(GUARDED), cmd = 'C:\\Windows\\System32\\cmd.exe', guarded = { protected: { id: 'tailscale' } }
  const id = makeService('RsWylA', short, 'demand')
  try {
    expect.soft(await listed(id)).toMatchObject({ program: GUARDED, ...guarded })
    // By itself, and through another program.
    // The last ones: more behind the name of the file, a file that is gone, a second path in one word.
    const gone = short.replace(/[^\\]+$/, 'nie-ma.exe')
    for (const [program, args] of [[short, ''], [cmd, `/c ${short} wait`], [cmd, `/c ${short},Start`], [cmd, `/c ${gone} wait`], [cmd, `/c C:\\Windows;${short}`]] as const) {
      raw('set', 'HKCU', RUN, 'RS krótka', `1:${Buffer.from(`"${program}" ${args}\0`, 'utf16le').toString('hex')}`)
      ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'krotka' -Action (New-ScheduledTaskAction -Execute '${program}'${args && ` -Argument '${args}'`}) -Force | Out-Null`)
      const file = args ? cmd : GUARDED
      expect.soft(((await agent.ask('startup.list')).entries as StartupEntry[]).find((e) => e.id === target), args).toMatchObject({ program: file, ...guarded })
      expect.soft(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((e) => e.id === t), args).toMatchObject({ program: file, ...guarded })
      // The service reads all of it again.
      expect.soft(await ask('startup.set', { target, state: 'off' }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
      expect.soft(await ask('task.set', { target: t, enabled: false }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
    }
    expect.soft(await ask('service.set', { target: id, start: 'disabled', stopNow: true })).toMatchObject({ ok: false, code: 'ostrzezenie' })
  } finally {
    raw('set', 'HKCU', RUN, 'RS krótka', '-')
    raw('tasks-drop', TASKS)
    await dropServices()
  }
})

test('krótka nazwa na drodze do sieci: usługa nie szuka jej, bo przedstawiłaby się tam kontem komputera', async () => {
  // Addresses for documentation, where nobody answers: whoever asks there waits. Two, because Windows remembers a silent one.
  const far = '\\\\192.0.2.1\\dane', link = `${HERE}\\siec`, t = `task:${TASKS}\\daleko`
  expect(run('cmd.exe', ['/c', 'mklink', '/D', link, '\\\\198.51.100.1\\dane'])).toMatchObject({ code: 0 })
  try {
    for (const [file, args] of [[`${far}\\RSDANE~1\\rs.exe`, ''], [`${link}\\RSDANE~1\\rs.exe`, ''], [PROGRAM, `wait ${link}\\RSDANE~1\\rs.exe`]] as const) {
      ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'daleko' -Action (New-ScheduledTaskAction -Execute '${file}'${args && ` -Argument '${args}'`}) -Force | Out-Null`)
      const from = Date.now()
      const r = await ask('task.set', { target: t, enabled: false }), ms = Date.now() - from
      console.log(`${file} ${args}: ${ms} ms`)
      // Of a file nobody looked for the test build cannot know that it is one of the test.
      expect.soft(r, file).toMatchObject(args ? { ok: true } : { ok: false, code: 'ostrzezenie', error: expect.stringContaining('nie wiadomo, czy to zabezpieczenia') as unknown })
      expect.soft(ms, `${file} ${args}`).toBeLessThan(5000)
      if (!args) expect.soft(await ask('task.set', { target: t, enabled: false, ack: true }), file).toMatchObject({ ok: false, code: 'odmowa-test' })
      if (r.change) await done('change.undo', { changeId: r.change.id })
    }
  } finally {
    raw('tasks-drop', TASKS)
    run('cmd.exe', ['/c', 'rmdir', link])
  }
})

test('wspólny autostart i usługa za dowiązaniem do sieci: usługa tam nie zagląda i mówi, że nie wie', async () => {
  await dropServices()
  const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', NAME = 'RS daleko', image = 'D:\\rs-wylaczanie-refs.vhdx'
  const diskpart = (...lines: string[]): void => {
    writeFileSync(`${HERE}\\diskpart.txt`, lines.join('\r\n'))
    const r = run('diskpart.exe', ['/s', `${HERE}\\diskpart.txt`])
    if (r.code !== 0) throw new Error(r.out)
  }
  // Each its own address: Windows remembers one that is silent. The disk with ReFS is one whose links this program does not read itself.
  const links = [[`${HERE}\\daleko-a`, '203.0.113.1'], [`${HERE}\\daleko-b`, '203.0.113.2'], ['Y:\\daleko', '203.0.113.3'], [`${HERE}\\daleko-c`, '203.0.113.4']] as const
  const shortcut = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\RS daleko.lnk'
  diskpart(`create vdisk file=${image} maximum=10000 type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', 'format fs=refs quick label=RSWYL', 'assign letter=Y')
  const timed = async (what: string, args: Record<string, unknown>): Promise<Line> => {
    const from = Date.now(), r = await ask(what, args), ms = Date.now() - from
    console.log(`${what} ${JSON.stringify(args)}: ${ms} ms`)
    expect.soft(ms, JSON.stringify(args)).toBeLessThan(5000)
    return r
  }
  try {
    for (const [link, address] of links) expect(run('cmd.exe', ['/c', 'mklink', '/D', link, `\\\\${address}\\dane`])).toMatchObject({ code: 0 })
    for (const link of [links[0][0], links[2][0]]) {
      raw('set', 'HKLM', RUN, NAME, `1:${Buffer.from(`"${link}\\rs.exe" wait\0`, 'utf16le').toString('hex')}`)
      const args = { target: `run-machine:${NAME}`, state: 'off' }
      expect.soft(await timed('startup.set', args), link).toMatchObject({ ok: false, code: 'ostrzezenie', error: expect.stringContaining('nie wiadomo, czy to zabezpieczenia') as unknown })
      // The words of the first lead into the place of the tests, so after the question it may be switched off.
      const sure = await timed('startup.set', { ...args, ack: true })
      expect.soft(sure, link).toMatchObject(link.startsWith(HERE) ? { ok: true } : { ok: false, code: 'odmowa-test' })
      if (sure.change) await done('change.undo', { changeId: (sure.change as Change).id })
    }
    // Its program is here, only the folder it starts in is there.
    ps(`$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${shortcut}'); $s.TargetPath = '${PROGRAM}'; $s.WorkingDirectory = '${links[3][0]}'; $s.Save()`)
    const off = await timed('startup.set', { target: 'folder-common:RS daleko.lnk', state: 'off' })
    expect.soft(off).toMatchObject({ ok: true })
    if (off.change) await done('change.undo', { changeId: (off.change as Change).id })
    const id = makeService('RsWylA', `${links[1][0]}\\rs.exe`, 'demand')
    no(await timed('service.set', { target: id, start: 'disabled', stopNow: true }), 'odmowa', 'Nie wiadomo, do jakiego programu')
  } finally {
    raw('set', 'HKLM', RUN, NAME, '-')
    rmSync(shortcut, { force: true })
    await dropServices()
    for (const [link] of links) run('cmd.exe', ['/c', 'rmdir', link])
    diskpart(`select vdisk file=${image}`, 'detach vdisk')
    rmSync(image, { force: true })
  }
})

// ------------------------------------------------------------------ processes

const rows = async (): Promise<ProcessRow[]> => {
  const r = await agent.ask('processes.sample', { ms: 500 })
  expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  return r.rows as ProcessRow[]
}
async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  let found: ProcessRow | undefined
  await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  return found!
}
function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}
async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  const { pid } = spawn(file, args, { stdio: 'ignore' })
  return rowOf((r) => r.pid === pid && r.windows === 2)
}
const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })

test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
  dropPrograms()
  const row = await openWindows(WINDOWS)
  expect(row).toMatchObject({ program: WINDOWS, born: expect.stringMatching(/^\d{18}$/) as unknown, endable: 'tak', why: null, protected: null, service: null, windows: 2 })
  // An old number with another birth is another process.
  for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
    for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
    await refused('process.ticket', { pid: row.pid, born }, 'brak')
  }
  expect(alive(row.pid)).toBe(true)
  const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  expect(alive(row.pid)).toBe(false)
  for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, at(row)), 'brak')

  no(await agent.ask('process.close', at(below[0]!)), 'brak', 'nie ma teraz okna')
  expect(await agent.ask('process.kill', at(below[0]!))).toMatchObject({ ok: true })
  expect(alive(below[0]!.pid)).toBe(false)

  const stays = await openWindows(WINDOWS, 'nie')
  expect(await agent.ask('process.close', at(stays))).toMatchObject({ ok: true, closed: false })
  expect(alive(stays.pid)).toBe(true)
  const child = (await rows()).find((r) => r.program === WINDOWS && r.pid !== stays.pid)!
  expect(await agent.ask('process.kill', at(stays))).toMatchObject({ ok: true })
  expect([alive(stays.pid), alive(child.pid)]).toEqual([false, true])
  dropPrograms()
})

test('program Windowsa uruchomiony przez użytkownika można zakończyć', async () => {
  for (const [file, args] of [['powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600']], ['C:\\Windows\\System32\\wscript.exe', ['//B', `${HERE}\\czekaj.vbs`]]] as const) {
    writeFileSync(`${HERE}\\czekaj.vbs`, 'WScript.Sleep 600000')
    const child = spawn(file, args, { stdio: 'ignore' })
    const row = await rowOf((r) => r.pid === child.pid)
    expect(row).toMatchObject({ endable: 'tak', why: null })
    expect(row.program!.toLowerCase()).toContain('c:\\windows\\')
    expect(await agent.ask('process.kill', at(row))).toMatchObject({ ok: true })
    expect(alive(row.pid)).toBe(false)
  }
})

test('program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza', async () => {
  dropPrograms()
  const row = await openWindows(GUARDED_WINDOWS)
  expect(row).toMatchObject({ endable: 'nie', protected: { id: 'tailscale' }, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
  no(await agent.ask('process.kill', at(row)), 'odmowa', 'poprosić o zamknięcie')
  await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  no(await agent.ask('process.close', at(row)), 'ostrzezenie', 'Tailscale')
  no(await agent.ask('process.close', { ...at(row), ack: 'true' }), 'ostrzezenie')
  expect(alive(row.pid)).toBe(true)
  expect(await agent.ask('process.close', { ...at(row), ack: true })).toMatchObject({ ok: true, closed: true })

  const never = async (r: ProcessRow, code: string, word: string): Promise<void> => {
    for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(r), ack: true }), code, word)
    await refused('process.ticket', at(r), code, word)
    expect(alive(r.pid)).toBe(true)
  }
  for (const program of [SECURITY, HEIMDAL]) {
    const { pid } = spawn(program, ['wait'], { stdio: 'ignore' })
    const theirs = await rowOf((r) => r.pid === pid)
    expect(theirs).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
    await never(theirs, 'odmowa', 'zabezpieczeń')
  }
  // Started while nobody can read its file; once it can be read, it is an ordinary program again.
  const { pid } = spawn(PROGRAM, ['wait'], { stdio: 'ignore' })
  await held(PROGRAM, async () => {
    const theirs = await rowOf((r) => r.pid === pid)
    expect(theirs).toMatchObject({ endable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown, publisher: null, protected: { id: 'nie-wiadomo' }, unread: true })
    await never(theirs, 'zajete', UNKNOWN)
  })
  expect(await rowOf((r) => r.pid === pid)).toMatchObject({ endable: 'tak', why: null, protected: null, unread: false })
  dropPrograms()
})

test('części Windowsa, usługi i nasze programy: nikt ich nie kończy, także z biletem', async () => {
  await dropServices()
  const id = makeService('RsWylA', PROGRAM, 'demand')
  await begin('RsWylA')
  const all = await rows()
  const files = (name: string): ProcessRow[] => all.filter((r) => r.program?.toLowerCase().endsWith(`\\${name}`))
  const parts = ['csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'smss.exe', 'dwm.exe', 'fontdrvhost.exe', 'svchost.exe']
  for (const name of parts) {
    const [row] = files(name)
    expect(row, name).toMatchObject({ endable: 'nie', why: expect.stringMatching(sentence) as unknown })
    for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(row!), ack: true }), 'odmowa')
    await refused('process.ticket', at(row!), 'odmowa')
  }
  for (const r of all.filter((x) => x.pid === 4 || !x.program)) expect(r).toMatchObject({ endable: 'nie' })
  // Ours: the agent, the program that started it (here the test) and the service.
  for (const pid of [agent.child.pid!, process.pid, service(TEST).pid]) {
    const row = all.find((r) => r.pid === pid)!
    expect(row, String(pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('RegulatedSpace') as unknown })
    no(await agent.ask('process.kill', at(row)), 'odmowa', 'RegulatedSpace')
  }
  for (const pid of [agent.child.pid!, service(TEST).pid]) await refused('process.ticket', at(all.find((r) => r.pid === pid)!), 'odmowa', 'RegulatedSpace')

  const own = all.find((r) => r.pid === service({ ...TEST, service: 'RsWylA' }).pid)!
  expect(own).toMatchObject({ endable: 'nie', service: id, why: expect.stringContaining('„RS usługa RsWylA”') as unknown })
  no(await agent.ask('process.kill', at(own)), 'odmowa', 'RS usługa RsWylA')
  await refused('process.ticket', at(own), 'odmowa', 'RS usługa RsWylA')
  for (const r of files('svchost.exe')) expect(r.service).toBeNull()
  // Windows opens a process also by its number with something in the two lowest bits, and nobody is called by that one.
  for (const r of [own, files('spoolsv.exe')[0]!])
    for (const extra of [1, 2, 3]) {
      const odd = { pid: r.pid + extra, born: r.born }
      await refused('process.ticket', odd, 'brak')
      for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, odd), 'brak')
    }
  // Those that are no program at all.
  const cores = all.filter((r) => ['Registry', 'Memory Compression', 'Secure System'].includes(r.name))
  expect(cores.map((r) => r.name)).toContain('Registry')
  for (const r of cores) {
    no(await agent.ask('process.kill', at(r)), 'odmowa', 'jądro')
    await refused('process.ticket', at(r), 'odmowa')
  }
  expect(runs('RsWylA')).toBe(true)
  // Outside the place of the test the test build prepares nothing.
  const other = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600'], { stdio: 'ignore' })
  await refused('process.ticket', at(await rowOf((r) => r.pid === other.pid)), 'odmowa-test')
  other.kill()
})

/** A command to the service in the steps of an ordinary account. */
const svc = (cmd: string, args: Record<string, unknown>): Step => ({ send: { cmd: 'svc', call: { ...args, cmd } } })

/** Works as Windows itself, beside every desktop. */
function startAsSystem(name: string, program: string, args: string): void {
  ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName '${name}' -Action (New-ScheduledTaskAction -Execute '${program}' -Argument '${args}') -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
    Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName '${name}'`)
}

test('program, którego pliku to konto nie odczyta: Windows zapyta o zgodę, a osądza go ten, kto plik odczyta', async () => {
  dropPrograms()
  raw('tasks-drop', TASKS)
  const hidden = `${HERE}\\cudze`, [plain, security, part] = ['rs program.exe', 'rs wydawca.exe', 'rs skladnik.exe'].map((n) => `${hidden}\\${n}`) as [string, string, string]
  mkdirSync(hidden, { recursive: true })
  expect(run('icacls.exe', [hidden, '/inheritance:r', '/grant', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'])).toMatchObject({ code: 0 })
  copyFileSync(PROGRAM, plain)
  copyFileSync(HEIMDAL, security)
  copyFileSync('C:\\Windows\\System32\\cmd.exe', part)
  try {
    startAsSystem('zwykly', plain, 'wait')
    startAsSystem('wydawca', security, 'wait')
    startAsSystem('skladnik', part, '/c C:\\Windows\\System32\\ping.exe -n 600 127.0.0.1')
    const [a, b, c] = [await rowOf((r) => r.program === plain), await rowOf((r) => r.program === security), await rowOf((r) => r.program === part)]
    // Who can read them knows at once.
    expect.soft(b).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
    expect.soft(c).toMatchObject({ endable: 'nie', why: expect.stringContaining('działa w tle') as unknown, protected: null, unread: false })

    const [sample, close, kill, ...tickets] = agentAs(owner, 'helper-test', [{ send: { cmd: 'processes.sample', ms: 500 } }, { send: { cmd: 'process.close', ...at(a), ack: true } }, { send: { cmd: 'process.kill', ...at(a) } }, ...[a, b, c].map((r) => svc('process.ticket', at(r)))]).answers as [Line, Line, Line, Line, Line, Line]
    for (const program of [plain, security, part]) expect.soft((sample.rows as ProcessRow[]).find((r) => r.program === program), program).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, publisher: null, protected: null, unread: true })
    no(close, 'zajete', UNKNOWN)
    no(kill, 'uprawnienia', 'zgoda Windowsa')
    expect(tickets[0], JSON.stringify(tickets[0])).toMatchObject({ ok: true, summary: expect.stringContaining(plain) as unknown })
    no(tickets[1]!, 'odmowa', 'zabezpieczeń')
    no(tickets[2]!, 'odmowa', 'działa w tle')
  } finally {
    run('taskkill.exe', ['/f', '/t', '/im', 'rs skladnik.exe'])
    dropPrograms()
    raw('tasks-drop', TASKS)
  }
})

test('plik zajęty tylko przez chwilę: jedna z następnych próbek czyta go jeszcze raz', async () => {
  dropPrograms()
  raw('tasks-drop', TASKS)
  startAsSystem('chwila', PROGRAM, 'wait')
  const row = await rowOf((r) => r.program === PROGRAM)
  // Past its first seconds, when every process is looked at again anyway.
  await sleep(11_000)
  const holder = spawn(RAW, ['hold', PROGRAM, '20000', 'sam'], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    await new Promise((ok) => holder.stdout.once('data', ok))
    const { answers } = agentAs(owner, 'helper-test', [500, 5000, 5000, 5000, 5000, 500].map((ms) => ({ send: { cmd: 'processes.sample', ms } })))
    const seen = answers.map((l) => (l.rows as ProcessRow[]).find((r) => r.pid === row.pid))
    expect(seen[0]).toMatchObject({ endable: 'zgoda', publisher: null, protected: null, unread: true })
    expect(seen.at(-1)).toMatchObject({ endable: 'zgoda', protected: null, unread: false })
  } finally {
    holder.kill()
    dropPrograms()
    raw('tasks-drop', TASKS)
  }
})

test('program z sieci na innym koncie: lista i usługa mówią to samo', async () => {
  dropPrograms()
  raw('tasks-drop', TASKS)
  try {
    startAsSystem('sieciowy', `\\\\localhost\\${PROGRAM.replace(':', '$')}`, 'wait')
    const row = await rowOf((r) => /^\\\\localhost\\.*rs program\.exe$/i.test(r.program ?? ''))
    const [sample, asked] = agentAs(owner, 'helper-test', [{ send: { cmd: 'processes.sample', ms: 500 } }, svc('process.ticket', at(row))]).answers as [Line, Line]
    expect((sample.rows as ProcessRow[]).find((r) => r.pid === row.pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('z sieci') as unknown, protected: null })
    no(asked, 'odmowa', 'z sieci')
  } finally {
    dropPrograms()
    raw('tasks-drop', TASKS)
  }
})

test('program uruchomiony krótką nazwą swojego pliku jest tym samym programem', async () => {
  dropPrograms()
  const { pid } = spawn(shortOf(GUARDED), ['wait'], { stdio: 'ignore' })
  const row = await rowOf((r) => r.pid === pid)
  expect(row).toMatchObject({ program: GUARDED, endable: 'nie', protected: { id: 'tailscale' } })
  await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  dropPrograms()
})

test('aplikacja z pakietu, której pliku nikt nie odczyta, to zwykły program', async () => {
  dropPrograms()
  // Our own program with the package of another one: what is seen here is ended by its number alone.
  ps(`Invoke-CommandInDesktopPackage -PackageFamilyName 'Microsoft.WindowsTerminal_8wekyb3d8bbwe' -AppId 'App' -Command '${PROGRAM}' -Args 'wait' -PreventBreakaway`)
  const { pid } = await rowOf((r) => r.program === PROGRAM)
  // One that has seen nothing yet.
  const fresh = Agent.open('helper-test')
  try {
    await held(PROGRAM, async () => {
      const seen = ((await fresh.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]).find((r) => r.pid === pid)
      expect(seen).toMatchObject({ program: PROGRAM, endable: 'tak', why: null, publisher: null, protected: null })
      expect(await ask('process.ticket', at(seen!))).toMatchObject({ ok: true })
    })
  } finally {
    await fresh.close()
    dropPrograms()
  }
})

test('proces konta Windowsa: zwykłe konto go nie zakończy, zgoda tak, i tylko ten jeden', async () => {
  dropPrograms()
  raw('tasks-drop', TASKS)
  const system = async (): Promise<ProcessRow> => {
    ps(`$a = New-ScheduledTaskAction -Execute '${PROGRAM}' -Argument 'wait'
      Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka' -Action $a -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
      Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka'`)
    return rowOf((r) => r.program === PROGRAM)
  }
  const row = await system()
  const ours = await openWindows(WINDOWS)
  const [sample, no1, no2, asked, bad, kill] = agentAs(owner, 'helper-test', [
    { send: { cmd: 'processes.sample', ms: 500 } },
    { send: { cmd: 'process.kill', ...at(row) } },
    { send: { cmd: 'process.kill', pid: row.pid, born: '1' } },
    svc('process.ticket', at(row)),
    svc('process.ticket', { pid: row.pid, born: '1' }),
    { send: { cmd: 'process.kill', ...at(ours) } }
  ]).answers as [Line, Line, Line, Line, Line, Line]
  const theirs = sample.rows as ProcessRow[], seen = (pid: number): ProcessRow | undefined => theirs.find((r) => r.pid === pid)
  expect(seen(row.pid)).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, program: PROGRAM, born: row.born, windows: 0, service: null })
  no(no1, 'uprawnienia', 'zgoda Windowsa')
  no(no2, 'brak')
  no(bad, 'brak')
  // Whatever the list says about a process of another account, the command does.
  if (seen(ours.pid)!.endable === 'tak') expect(kill).toMatchObject({ ok: true })
  else no(kill, 'uprawnienia')
  for (const name of ['csrss.exe', 'lsass.exe', 'winlogon.exe', 'dwm.exe']) {
    const parts = theirs.filter((r) => r.program?.toLowerCase() === `c:\\windows\\system32\\${name}`)
    expect(parts.length, name).toBeGreaterThan(0)
    for (const r of parts) expect(r, name).toMatchObject({ endable: 'nie' })
  }
  expect(theirs.filter((r) => r.endable !== 'nie' && !r.program)).toEqual([])
  // Apps of the Store lie in a folder with rights of its own: their files can still be read.
  for (const r of theirs.filter((x) => x.program?.includes('\\WindowsApps\\'))) expect(r, r.name).toMatchObject({ endable: 'tak', protected: null })
  console.log(`nieodczytane: ${theirs.filter((r) => (r.protected?.id as string) === 'nie-wiadomo').map((r) => r.program).join(', ')}`)
  console.log(theirs.filter((r) => r.endable !== 'nie').map((r) => `${r.endable} ${r.program}`).join('\n'))

  expect(asked, JSON.stringify(asked)).toMatchObject({ ok: true, summary: expect.stringContaining(PROGRAM) as unknown })
  expect(asked.summary).toContain(String(row.pid))
  expect(alive(row.pid)).toBe(true)
  expect((await consent({ ...asked, summary: String(asked.summary).replace('rs program', 'inny program') })).ok).toBe(false)
  expect(alive(row.pid)).toBe(true)
  const again = await ticket('process.ticket', at(row), PROGRAM)
  expect(await consent(again)).toMatchObject({ ok: true })
  expect(alive(row.pid)).toBe(false)
  expect(await consent(again)).toMatchObject({ ok: false, code: 'brak' })
  await refused('process.ticket', at(row), 'brak')

  const second = await system()
  // rs-admin does not take the word of the ticket: the same number with another birth or another file is another process, and
  // what may not be ended is refused once more.
  await dropServices()
  makeService('RsWylA', GUARDED, 'demand')
  await begin('RsWylA')
  const working = await rowOf((r) => r.program === GUARDED), born = `${second.born.slice(0, -1)}${second.born.endsWith('0') ? 1 : 0}`
  for (const [other, code] of [[{ born }, 'brak'], [{ program: RAW }, 'brak'], [{ ...at(working), program: GUARDED }, 'odmowa']] as const) {
    const t = await ticket('process.ticket', at(second), PROGRAM), path = `${TEST.data}\\tickets\\${String(t.ticketId)}.json`
    writeFileSync(path, JSON.stringify({ ...(JSON.parse(readFileSync(path, 'utf8')) as object), ...other }))
    no(await consent(t), code)
    expect([alive(second.pid), alive(working.pid)], JSON.stringify(other)).toEqual([true, true])
  }
  await dropServices()

  // Ended before the consent, and by then another one may have its number.
  const late = await ticket('process.ticket', at(second), PROGRAM)
  dropPrograms()
  await expect(() => expect(alive(second.pid)).toBe(false)).toPass({ timeout: 20_000 })
  no(await consent(late), 'brak', 'już się zakończył')
  raw('tasks-drop', TASKS)
})

// ------------------------------------------------------------------ add-ons of Explorer

const [ON_FILE, ON_FOLDER] = ['{7A1F0C52-51D0-4A0E-9A53-0D5A5B0F1C01}', '{7A1F0C52-51D0-4A0E-9A53-0D5A5B0F1C02}']
const BLOCKED = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked'
const EMPTY = '1:0000'

const LIBRARY = `${HERE}\\dodatek\\RsAddon.dll`

/** `hive`: for all accounts or only for the one that runs the script. */
const registered = (hive: 'HKLM' | 'HKCU', library: string): string =>
  `foreach ($x in @('${ON_FILE}', 'RsAddon.OnFile', '*'), @('${ON_FOLDER}', 'RsAddon.OnFolder', 'Directory')) {
      $k = [Microsoft.Win32.Registry]::${hive === 'HKLM' ? 'LocalMachine' : 'CurrentUser'}.CreateSubKey("SOFTWARE\\Classes\\CLSID\\$($x[0])\\InprocServer32")
      $k.SetValue('', 'mscoree.dll')
      foreach ($v in @('ThreadingModel', 'Both'), @('Class', $x[1]), @('Assembly', 'RsAddon, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null'), @('RuntimeVersion', 'v4.0.30319'), @('CodeBase', 'file:///${library.replaceAll('\\', '/')}')) { $k.SetValue($v[0], $v[1]) }
      [Microsoft.Win32.Registry]::SetValue("${hive === 'HKLM' ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER'}\\SOFTWARE\\Classes\\$($x[2])\\shellex\\ContextMenuHandlers\\RsDodatek", '', $x[0]) }`

function build(library: string): void {
  mkdirSync(`${HERE}\\folder`, { recursive: true })
  writeFileSync(`${HERE}\\plik.txt`, 'x')
  mkdirSync(library.slice(0, library.lastIndexOf('\\')), { recursive: true })
  compile(library, '/target:library', 'helper\\tests\\slow-windows\\Addon.cs')
}
function addon(library: string): void {
  build(library)
  dropAddon()
  ps(registered('HKLM', library))
}
function dropAddon(): void {
  for (const id of [ON_FILE, ON_FOLDER]) {
    raw('remove', 'HKLM', `SOFTWARE\\Classes\\CLSID\\${id}`)
    for (const hive of ['HKLM', 'HKCU']) if (raw('get', hive, BLOCKED, id) !== '-') raw('set', hive, BLOCKED, id, '-')
  }
  for (const c of ['*', 'Directory']) raw('remove', 'HKLM', `SOFTWARE\\Classes\\${c}\\shellex\\ContextMenuHandlers\\RsDodatek`)
}
/** What the menu of the right button has, in a new process: one that already runs goes on with what it has read. */
const VERBS = `$s = New-Object -ComObject Shell.Application; 'plik.txt', 'folder' | % { $s.NameSpace('${HERE}').ParseName($_).Verbs() } | % { $_.Name } | ? { $_ -like 'RS na*' }`
const menus = (): string[] => ps(`${VERBS}; exit 0`).split(/\r?\n/).filter(Boolean)
const own = async (): Promise<AddonEntry | undefined> => ((await agent.ask('addons.list')).entries as AddonEntry[]).find((e) => e.name === 'RS dodatek')
const blocked = (hive = 'HKCU'): string[] => [ON_FILE, ON_FOLDER].map((id) => raw('get', hive, BLOCKED, id))

test('dodatek Eksploratora: znika z menu cały, a „Cofnij” oddaje go bez śladu', async () => {
  addon(LIBRARY)
  try {
    expect(menus()).toEqual(['RS na pliku', 'RS na folderze'])
    const e = (await own())!
    expect(e).toMatchObject({ where: 'eksplorator', enabled: true, changeable: 'tak', why: null, changeId: null, program: LIBRARY })
    const c = await done('addon.set', { target: e.id, enabled: false })
    expect(c).toMatchObject({ what: 'addon', target: e.id, name: 'RS dodatek', state: 'active', delayMinutes: null })
    expect(c.summary).toMatch(sentence)
    expect(blocked()).toEqual([EMPTY, EMPTY])
    expect(blocked('HKLM')).toEqual(['-', '-'])
    expect(menus()).toEqual([])
    expect(await own()).toMatchObject({ id: e.id, enabled: false })
    await refused('addon.set', { target: e.id, enabled: false }, 'odmowa', 'cofnij poprzednią')

    // Somebody has switched on one half of it.
    raw('set', 'HKCU', BLOCKED, ON_FOLDER, '-')
    expect(await told(c.id)).toMatchObject({ state: 'active', trouble: expect.stringMatching(sentence) as unknown })
    expect(await own()).toMatchObject({ enabled: true })
    await done('change.undo', { changeId: c.id })
    expect(await told(c.id)).toMatchObject({ state: 'undone' })
    expect(blocked()).toEqual(['-', '-'])
    expect(menus()).toEqual(['RS na pliku', 'RS na folderze'])
    expect(await own()).toMatchObject({ enabled: true })
  } finally {
    dropAddon()
  }
})

test('dodatek Eksploratora z rejestru zwykłego konta: znika z jego menu i wraca, a innych kont to nie dotyczy', async () => {
  build(LIBRARY)
  dropAddon()
  const id = `eksplorator:${ON_FILE.toLowerCase()}`
  const list: Step = { send: { cmd: 'addons.list' } }
  const theirs = (r: Line): AddonEntry | undefined => (r.entries as AddonEntry[]).find((e) => e.id === id)
  const menu = (before = ''): string[] => psAs(owner, `${before}\n${VERBS} | % { Say $_ }`).split(/\r?\n/).filter(Boolean)
  try {
    expect(menu(registered('HKCU', LIBRARY))).toEqual(['RS na pliku', 'RS na folderze'])
    expect(await own()).toBeUndefined()
    await refused('addon.set', { target: id, enabled: false }, 'brak')
    const [before, off, after] = agentAs(owner, 'helper-test', [list, svc('addon.set', { target: id, enabled: false }), list]).answers as [Line, Did, Line]
    expect(theirs(before)).toMatchObject({ name: 'RS dodatek', enabled: true, changeable: 'tak', program: LIBRARY })
    expect(off, JSON.stringify(off)).toMatchObject({ ok: true, change: { state: 'active', target: id } })
    expect(theirs(after)).toMatchObject({ enabled: false })
    expect(menu()).toEqual([])
    expect(blocked()).toEqual(['-', '-'])
    const [back, now] = agentAs(owner, 'helper-test', [svc('change.undo', { changeId: off.change!.id }), list]).answers as [Did, Line]
    expect(back, JSON.stringify(back)).toMatchObject({ ok: true, change: { state: 'undone' } })
    expect(theirs(now)).toMatchObject({ enabled: true })
    expect(menu()).toEqual(['RS na pliku', 'RS na folderze'])
  } finally {
    psAs(owner, `foreach ($k in 'CLSID\\${ON_FILE}', 'CLSID\\${ON_FOLDER}', '*\\shellex\\ContextMenuHandlers\\RsDodatek', 'Directory\\shellex\\ContextMenuHandlers\\RsDodatek') { [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree("SOFTWARE\\Classes\\$k", $false) }`)
  }
})

test('dodatek Eksploratora: odmowy', async () => {
  for (const target of ['', 'eksplorator:', 'chrome:Default:abc', null, 5]) await refused('addon.set', { target, enabled: false }, 'argument')
  await refused('addon.set', { target: `eksplorator:${ON_FILE.toLowerCase()}`, enabled: false }, 'brak')
  addon(LIBRARY)
  try {
    const target = (await own())!.id
    for (const enabled of [true, 'false', 0, null, undefined]) await refused('addon.set', { target, enabled }, 'argument')
    for (const id of [ON_FILE, ON_FOLDER]) raw('set', 'HKCU', BLOCKED, id, EMPTY)
    await refused('addon.set', { target, enabled: false }, 'odmowa', 'już wyłączony')
    for (const id of [ON_FILE, ON_FOLDER]) {
      raw('set', 'HKCU', BLOCKED, id, '-')
      raw('set', 'HKLM', BLOCKED, id, EMPTY)
    }
    expect(await own()).toMatchObject({ enabled: false, changeable: 'nie', why: expect.stringMatching(sentence) as unknown })
    await refused('addon.set', { target, enabled: false }, 'odmowa', 'dla wszystkich kont')
    for (const id of [ON_FILE, ON_FOLDER]) raw('set', 'HKLM', BLOCKED, id, '-')
    await held(LIBRARY, async () => {
      expect((await agent.ask('addons.list')).entries).toContainEqual(expect.objectContaining({ id: target, changeable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown, protected: expect.objectContaining({ id: 'nie-wiadomo' }) as unknown }))
      await refused('addon.set', { target, enabled: false }, 'zajete', UNKNOWN)
    })

    addon(`${HERE}\\ESET\\RsAddon.dll`)
    expect(await own()).toMatchObject({ enabled: true, changeable: 'nie', why: expect.stringContaining('zabezpieczeń') as unknown })
    await refused('addon.set', { target: (await own())!.id, enabled: false }, 'odmowa', 'zabezpieczeń')
    expect(blocked()).toEqual(['-', '-'])
  } finally {
    dropAddon()
  }
  // Every other add-on of this machine: known to the service under the same name, and out of reach of a test build.
  for (const e of (await agent.ask('addons.list')).entries as AddonEntry[]) await refused('addon.set', { target: e.id, enabled: false }, e.changeable === 'tak' && e.enabled ? 'odmowa-test' : 'odmowa')
})
