/**
 * The measurement of the next start (D51) against a real Windows. The machine cannot be started anew, so the task the helper
 * has made is started by hand: from there on everything is as after a sign-in. Windows CI only.
 */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import type { BootRun } from '../../src/shared/bootRun'
import { Agent, agentAs, exe, makeAccount, PLACE, prepare, ps, psAs, ROOT, run, service, sleep, startService, stopService, TEST, versionOf, type Account, type Line, type Ran } from './tools'

const RESULTS = `${process.env.APPDATA}\\RegulatedSpace Test\\boot-run`
const TASKS = 'C:\\Windows\\System32\\Tasks\\RegulatedSpace Test'
const PROGRAM = `${TEST.programs}\\rs-agent.exe`
const NONE = { armed: false, armedAt: null, running: false, trouble: null, left: false }
/** With this file the test build cannot remove a task, as when Windows says no. */
const HOLDS = `${TEST.data}\\zadania-zostaja`
/** After every other name of such a task. */
const STRAY = 'Pomiar startu (zzzzzzzz)'
/** What rs-setup leaves for the uninstaller of the app. */
const taskLeft = (): string => ps(`(Get-ItemProperty 'HKLM:\\SOFTWARE\\RegulatedSpace Test' -ErrorAction SilentlyContinue).TaskLeft`)

let agent: Agent, owner: Account, me: string
const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
const install = (build = 'helper-test', ...more: string[]): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', owner.sid, ...more)
const ask = (what: string, args: Record<string, unknown> = {}): Promise<Line> => agent.service(`bootrun.${what}`, args)
const results = (ending = '.json'): string[] => (existsSync(RESULTS) ? readdirSync(RESULTS).filter((f) => f.endsWith(ending)) : [])
/** The tasks of the program: name and definition. */
const tasks = (): { name: string; xml: string }[] =>
  existsSync(TASKS)
    ? (JSON.parse(ps(`$s = New-Object -ComObject Schedule.Service; $s.Connect(); $r = @($s.GetFolder('\\RegulatedSpace Test').GetTasks(1) | % { [pscustomobject]@{ name = $_.Name; xml = $_.Xml } }); ConvertTo-Json -Compress -InputObject $r`)) as { name: string; xml: string }[])
    : []
const signIn = (): void => void ps(`Start-ScheduledTask -TaskPath '\\RegulatedSpace Test\\' -TaskName '${tasks()[0]!.name}'`)
/** Every agent but the one this file talks through; PowerShell would take many seconds each time. */
const measuring = (): number[] => [...run('tasklist.exe', ['/FI', 'IMAGENAME eq rs-agent.exe', '/FO', 'CSV', '/NH']).out.matchAll(/^"rs-agent\.exe","(\d+)"/gm)].map((m) => Number(m[1])).filter((pid) => pid !== agent.child.pid)
/** Windows writes some of the accounts in a definition down by name. */
const sidOf = (user: string): string => (user.startsWith('S-1-') ? user : ps(`(New-Object Security.Principal.NTAccount('${user}')).Translate([Security.Principal.SecurityIdentifier]).Value`))
/** Ours only: what else the helper brings along is not a matter of this file. */
const programs = (): string[] => readdirSync(TEST.programs).filter((f) => /^rs-.*\.exe/.test(f)).sort()
async function until<T>(what: string, look: () => T | Promise<T>, ok: (v: T) => boolean, ms = 60_000): Promise<T> {
  for (const end = Date.now() + ms; ; await sleep(250)) {
    const v = await look()
    if (ok(v)) return v
    if (Date.now() > end) throw new Error(`${what}: ${JSON.stringify(v)}`)
  }
}
/** A result with a sign-in that is known, as everywhere but in the test of the clock. */
const resultOf = (file: string) => JSON.parse(readFileSync(`${RESULTS}\\${file}`, 'utf8')) as BootRun & { at: number; firstMs: number }
/** Armed and started, with its mark on the disk already. */
async function begun(): Promise<void> {
  expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  signIn()
  await until('pomiar nie ruszył', () => results('.part'), (f) => f.length === 1).catch((e: unknown) => {
    throw new Error(`${String(e)}\n${ps(`Get-ScheduledTaskInfo -TaskPath '\\RegulatedSpace Test\\' -TaskName 'Pomiar startu*' | Out-String`)}\n${run('query.exe', ['session']).out}`)
  })
}

test.beforeAll(async () => {
  rmSync(ROOT, { recursive: true, force: true })
  prepare()
  owner = makeAccount('rs-wlasciciel')
  me = /S-1-5-21-[\d-]+/.exec(run('whoami.exe', ['/user']).out)![0]
  // Left by a failed test: an older setup does not replace a newer helper.
  if (service(TEST).exists) setup('helper-test-next', 'remove')
  const r = install()
  expect(r.code, r.out).toBe(0)
  await startService(TEST)
  agent = Agent.open('helper-test')
})
test.afterAll(() => agent?.close())
test.beforeEach(async () => {
  rmSync(HOLDS, { force: true })
  expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  rmSync(RESULTS, { recursive: true, force: true })
})

test('pomiar startu: uzbrojenie tworzy jedno zadanie tego konta, a „Anuluj” usuwa je bez śladu', async () => {
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  const armed = await ask('arm')
  expect(armed, JSON.stringify(armed)).toMatchObject({ ok: true, armed: true, running: false, trouble: null })
  expect(Math.abs(Date.now() - (armed.armedAt as number))).toBeLessThan(60_000)
  const [task, ...others] = tasks()
  expect(others).toEqual([])
  console.log(task!.xml)
  expect(task!.name).toMatch(/^Pomiar startu \([0-9a-f]{8}\)$/)
  expect([...task!.xml.matchAll(/<UserId>([^<]*)<\/UserId>/g)].map((m) => sidOf(m[1]!))).toEqual([me, me])
  expect(task!.xml).not.toContain('HighestAvailable')
  expect(task!.xml).toContain(`<Command>${PROGRAM}</Command>`)
  expect(task!.xml).toMatch(/<Arguments>boot-run [0-9a-f]{32}<\/Arguments>/)
  const last = Date.parse(/<EndBoundary>([^<]+)</.exec(task!.xml)![1]!)
  expect(last - (armed.armedAt as number)).toBeGreaterThan(29.9 * 24 * 3_600_000)
  expect(last - (armed.armedAt as number)).toBeLessThan(30.1 * 24 * 3_600_000)

  // Asked for twice it is one measurement, and it survives the end of the service.
  expect(await ask('arm')).toMatchObject({ ok: true, armed: true, armedAt: armed.armedAt })
  await stopService(TEST)
  expect(await ask('state')).toMatchObject({ ok: true, armed: true, armedAt: armed.armedAt })
  expect(tasks()).toEqual([task])

  // Nobody without the rights of an administrator changes the program the task starts, or the task.
  expect(psAs(owner, `[IO.File]::OpenWrite('${PROGRAM}').Close(); Say 'otwarty'`)).toMatch(/BŁĄD/)
  expect(psAs(owner, `[IO.File]::WriteAllText('${TEST.programs}\\obok.dll', 'x'); Say 'zapisany'`)).toMatch(/BŁĄD/)

  // Another account has its own, and says nothing of this one.
  const svc = (cmd: string) => ({ send: { cmd: 'svc', call: { cmd: `bootrun.${cmd}` } } })
  const theirs = agentAs(owner, 'helper-test', [svc('state'), svc('arm')]).answers
  expect(theirs[0]).toMatchObject({ ok: true, ...NONE })
  expect(theirs[1]).toMatchObject({ ok: true, armed: true })
  expect(tasks().filter((t) => t.xml.includes(owner.sid))).toHaveLength(1)
  expect(agentAs(owner, 'helper-test', [svc('disarm')]).answers[0]).toMatchObject({ ok: true, ...NONE })
  expect(tasks()).toEqual([task])

  expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  expect(existsSync(TASKS)).toBe(false)
  expect(readdirSync(TEST.data).filter((f) => f.startsWith('pomiar-'))).toEqual([])
})

test('pomiar startu: na liście zadań go nie wyłączysz, a obca wiadomość niczego nie kończy', async () => {
  await ask('arm')
  const [task] = tasks()
  const r = await agent.service('task.set', { target: `task:\\RegulatedSpace Test\\${task!.name}`, enabled: false })
  expect(r).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('„Diagnoza”') as unknown })
  expect(await ask('done', { run: 'f'.repeat(32), outcome: 'zapisany' })).toMatchObject({ ok: false, code: 'brak' })
  for (const bad of [{}, { run: '..\\x', outcome: 'zapisany' }, { run: 'f'.repeat(32), outcome: 'inny' }]) expect(await ask('done', bad)).toMatchObject({ ok: false, code: 'argument' })
  expect(await ask('state')).toMatchObject({ armed: true, trouble: null })
  expect(tasks()).toEqual([task])
})

test('pomiar startu: uruchomione zadanie zapisuje wynik i znika', async () => {
  await begun()
  expect(await ask('state')).toMatchObject({ ok: true, armed: false, running: true, trouble: null })
  expect(await ask('arm')).toMatchObject({ ok: false, code: 'zajete' })
  // Works for a few seconds, reads a file and ends long before the measurement does.
  const busy = spawn('powershell.exe', ['-NoProfile', '-Command', `$e = (Get-Date).AddSeconds(5); while ((Get-Date) -lt $e) { [IO.File]::ReadAllBytes('${process.execPath}').Length | Out-Null }`], { stdio: 'ignore' })
  const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  const r = resultOf(file!)
  console.log(JSON.stringify({ ...r, points: r.points.slice(0, 5), rows: r.rows.slice(0, 12) }))
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  await until('agent został', measuring, (p) => p.length === 0)
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  expect(results('.part')).toEqual([])
  expect(readdirSync(TEST.data).filter((f) => f.startsWith('pomiar-'))).toEqual([])

  expect(r).toMatchObject({ format: 1, cores: cpus().length, calmMs: null, gaps: [] })
  // The test build measures for 20 s at most.
  expect(r.lengthMs - r.firstMs).toBeGreaterThanOrEqual(20_000)
  expect(r.lengthMs - r.firstMs).toBeLessThan(25_000)
  expect(r.points.length).toBeGreaterThan(14)
  for (const p of r.points) for (const v of [p.cpu, p.disk!]) expect(v >= 0 && v <= 100, JSON.stringify(p)).toBe(true)
  // The sign-in and the start of Windows, as Windows itself has them.
  const sessions = ps(
    `$mine = Get-CimInstance Win32_LoggedOnUser | Where-Object { $_.Antecedent.Name -eq $env:USERNAME } | % { $_.Dependent.LogonId }; (Get-CimInstance Win32_LogonSession | Where-Object { $_.LogonId -in $mine -and $_.LogonType -in 2, 10, 11 } | % { [DateTimeOffset]::new($_.StartTime).ToUnixTimeMilliseconds() }) -join ' '`
  )
    .split(' ')
    .filter(Boolean)
    .map(Number)
  const started = Number(ps(`[DateTimeOffset]::new((Get-CimInstance Win32_OperatingSystem).LastBootUpTime).ToUnixTimeMilliseconds()`))
  console.log(JSON.stringify({ at: r.at, sessions, startedAt: r.startedAt, startKind: r.startKind, started }))
  expect(Math.min(...sessions.map((at) => Math.abs(at - r.at))), 'zalogowanie tego konta według Windowsa').toBeLessThan(2000)
  expect(Math.abs(Date.now() - r.savedAt)).toBeLessThan(120_000)
  expect(r.startKind).toBe('pelny')
  expect(r.at + r.firstMs).toBeGreaterThan(Date.now() - 120_000)
  expect(r.at).toBeGreaterThan(started - 5000)
  expect(Math.abs(r.startedAt! - started)).toBeLessThan(60_000)

  const mine = r.rows.find((x) => x.pid === busy.pid)!
  expect(mine, 'program, który skończył się przed końcem pomiaru').toMatchObject({ ended: true, program: expect.stringMatching(/powershell\.exe$/i) as unknown, services: [] })
  expect(mine.cpuMs).toBeGreaterThan(1000)
  expect(mine.readBytes).toBeGreaterThan(50e6)
  expect(mine.startedMs).toBeGreaterThan(r.firstMs)
  expect(r.rows.map((x) => x.cpuMs)).toEqual(r.rows.map((x) => x.cpuMs).sort((a, b) => b - a))
  // What the measurement itself takes: less than 2% of the processor.
  const self = r.rows.find((x) => x.program?.toLowerCase() === PROGRAM.toLowerCase())
  expect(self, 'wiersz samego pomiaru').toBeDefined()
  console.log(`sam pomiar: ${self!.cpuMs} ms procesora, ${self!.memory} B pamięci`)
  expect(self!.cpuMs / (r.lengthMs - r.firstMs) / r.cores).toBeLessThan(0.02)

  // Its number is spent: nobody measures by it a second time.
  const again = run(PROGRAM, ['boot-run', file!.replace('.json', '')])
  expect(again.code).toBe(0)
  expect(results()).toEqual([file])
})

test('pomiar startu: przerwany jest rozliczony przy następnym starcie usługi i nie mierzy drugi raz', async () => {
  await begun()
  for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  await stopService(TEST)
  await startService(TEST)
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  const cut = await ask('state')
  expect(cut).toMatchObject({ ok: true, armed: false, armedAt: null, running: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  // The sentence stays until the person asks for another one or closes it.
  await stopService(TEST)
  expect(await ask('state')).toMatchObject({ trouble: cut.trouble })

  // The next sign-in comes before anybody opens the program.
  rmSync(RESULTS, { recursive: true, force: true })
  await begun()
  await stopService(TEST)
  for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  await until('zadanie dalej działa', () => ps(`(Get-ScheduledTask -TaskPath '\\RegulatedSpace Test\\').State`), (s) => s === 'Ready')
  signIn()
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  expect(await ask('state')).toMatchObject({ armed: false, running: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  expect(results()).toEqual([])
  expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
})

test('pomiar startu: gdy usługi nie było przy końcu, zadanie znika przy jej starcie, a wynik zostaje', async () => {
  await begun()
  await stopService(TEST)
  run('sc.exe', ['config', TEST.service, 'start=', 'disabled'])
  try {
    await until('brak wyniku', () => results(), (f) => f.length === 1)
    await until('agent został', measuring, (p) => p.length === 0, 90_000)
    expect(tasks()).toHaveLength(1)
  } finally {
    run('sc.exe', ['config', TEST.service, 'start=', 'demand'])
  }
  await startService(TEST)
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  expect(results()).toHaveLength(1)
})

test('pomiar startu: „Anuluj” w trakcie kończy pomiar i usuwa zadanie', async () => {
  await begun()
  expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  expect(existsSync(TASKS)).toBe(false)
  await until('agent został', measuring, (p) => p.length === 0)
  expect(results()).toEqual([])
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
})

test('pomiar startu: spokojny komputer kończy pomiar przed czasem', async () => {
  // Machines of CI are never calm: with this file the test build takes any load for calm, and ten seconds for enough.
  mkdirSync(RESULTS, { recursive: true })
  writeFileSync(`${RESULTS}\\cisza`, '')
  await begun()
  const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  const r = resultOf(file!)
  expect(r).toMatchObject({ calmMs: r.firstMs, gaps: [] })
  expect(r.lengthMs - r.firstMs).toBeGreaterThanOrEqual(10_000)
  expect(r.lengthMs - r.firstMs).toBeLessThan(18_000)
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
})

test('pomiar startu: gdy Windows nie uruchomił programu, mówi to z kodem', async () => {
  expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  renameSync(PROGRAM, `${PROGRAM}.na-bok`)
  try {
    ps(`Start-ScheduledTask -TaskPath '\\RegulatedSpace Test\\' -TaskName '${tasks()[0]!.name}' -ErrorAction SilentlyContinue`)
    const said = await until('nic nie powiedział', () => ask('state'), (r) => r.trouble !== null)
    expect(said).toMatchObject({ armed: false, running: false, left: false, trouble: expect.stringContaining('Windows nie uruchomił programu, który mierzy start (0x80070002)') as unknown })
  } finally {
    renameSync(`${PROGRAM}.na-bok`, PROGRAM)
  }
  expect(existsSync(TASKS)).toBe(false)
})

test('pomiar startu: zadania, którego Windows nie oddaje, nikt nie gubi, także po odinstalowaniu pomocnika', async () => {
  await begun()
  for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  writeFileSync(HOLDS, '')
  const left = await until('pomiar dalej trwa', () => ask('state'), (r) => r.running === false)
  expect(left).toMatchObject({ ok: true, armed: false, left: true, trouble: expect.stringContaining('nie udało się usunąć') as unknown })
  expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad' })
  expect(await ask('disarm')).toMatchObject({ ok: false, code: 'blad' })
  expect(tasks()).toHaveLength(1)
  rmSync(HOLDS)
  expect(await ask('state')).toMatchObject({ ok: true, left: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  expect(existsSync(TASKS)).toBe(false)

  // „Anuluj” takes back its own one; the one nobody remembers stays in sight for as long as Windows holds it.
  const copy = (name: string, as: string) => ps(`$t = Get-ScheduledTask -TaskPath '\\RegulatedSpace Test\\' -TaskName '${name}'; Register-ScheduledTask -TaskPath $t.TaskPath -TaskName '${as}' -Xml ($t | Export-ScheduledTask) | Out-Null`)
  expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  copy(tasks()[0]!.name, STRAY)
  writeFileSync(HOLDS, STRAY)
  expect(await ask('disarm')).toMatchObject({ ok: true, armed: false, left: true, trouble: expect.stringContaining('nie udało się usunąć') as unknown })
  expect(tasks().map((t) => t.name)).toEqual([STRAY])
  expect(await ask('state')).toMatchObject({ ok: true, armed: false, left: true })
  rmSync(HOLDS)
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  expect(existsSync(TASKS)).toBe(false)

  expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  // The one Windows holds comes first; the other, as of another account, goes all the same.
  const { name } = tasks()[0]!
  copy(name, STRAY)
  expect(tasks()).toHaveLength(2)
  writeFileSync(HOLDS, name)
  const removed = setup('helper-test', 'remove')
  // The exit code the window turns into a sentence: gone, but its task is still in the scheduler.
  expect(removed.code, removed.out).toBe(28)
  expect(service(TEST).exists).toBe(false)
  expect(existsSync(TEST.data)).toBe(false)
  expect(tasks().map((t) => t.name)).toEqual([name])
  expect(taskLeft()).toBe('1')
  // Nobody remembers this one any more, and the next helper removes it as soon as it runs.
  expect(install().code).toBe(0)
  expect(taskLeft()).toBe('')
  await startService(TEST)
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
})

test('pomiar startu: zamówiony przed aktualizacją pomocnika mierzy już nowa wersja', async () => {
  expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  const updated = install('helper-test-next')
  expect(updated.code, updated.out).toBe(0)
  const next = Agent.open('helper-test-next')
  try {
    expect(versionOf(PROGRAM)).toBe('9.9.9')
    expect(await next.service('bootrun.state')).toMatchObject({ ok: true, armed: true })
    signIn()
    const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
    expect(resultOf(file!)).toMatchObject({ format: 1, gaps: [] })
    await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
    expect(await next.service('bootrun.state')).toMatchObject({ ok: true, ...NONE })
  } finally {
    await next.close()
    setup('helper-test-next', 'remove')
    expect(install().code).toBe(0)
  }
})

test('pomiar startu: aktualizacja pomocnika go nie przerywa, a odinstalowanie zabiera zadanie', async () => {
  await begun()
  const updated = install()
  expect(updated.code, updated.out).toBe(0)
  await until('brak wyniku', () => results(), (f) => f.length === 1)
  await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  await until('agent został', measuring, (p) => p.length === 0)

  // A helper from before the measurement has no such program: it says so, and an update that fails leaves it as it was.
  await stopService(TEST)
  ps(`Get-ChildItem '${TEST.programs}' -Filter 'rs-agent.exe*' | Remove-Item -Force`)
  expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Zainstaluj pomocnika jeszcze raz') as unknown })
  const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  const failed = install('helper-test-next', '--test-fail', 'trial')
  expect(failed.code, failed.out).toBe(18)
  expect(programs()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  expect(install().code).toBe(0)
  expect(programs()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])

  // Removed while it waits, and while it measures.
  expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  let removed = setup('helper-test', 'remove')
  expect(removed.code, removed.out).toBe(0)
  expect(existsSync(TASKS)).toBe(false)
  expect(existsSync(TEST.data)).toBe(false)
  expect(install().code).toBe(0)
  rmSync(RESULTS, { recursive: true, force: true })
  await begun()
  removed = setup('helper-test', 'remove')
  expect(removed.code, removed.out).toBe(0)
  expect(existsSync(TASKS)).toBe(false)
  expect(existsSync(TEST.programs)).toBe(false)
  expect(service(TEST).exists).toBe(false)
  expect(install().code).toBe(0)
})

/** What Windows itself keeps about its clock: the sum of all its settings, and the birth of processes by a clock nobody can set. */
const PROBE = `Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices;
public static class P {
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, byte[] b, int n, out int got);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, byte[] b, int n, out int got);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool i, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernelbase.dll")] static extern void QueryInterruptTimePrecise(out ulong t);
  static long L(byte[] b, int at) { return BitConverter.ToInt64(b, at); }
  public static long Sw() { return Stopwatch.GetTimestamp() * 1000 / Stopwatch.Frequency; }
  public static string Bias() { byte[] b = new byte[48]; int n; int s = NtQuerySystemInformation(3, b, 48, out n); return "bias status=" + s + " dl=" + n + " boot=" + DateTime.FromFileTimeUtc(L(b, 0)).ToString("o") + " bias=" + L(b, 32) / 10000 + " ms sen=" + L(b, 40) / 10000 + " ms stoper=" + Sw(); }
  public static string Born() { ulong now; QueryInterruptTimePrecise(out now); long off = (DateTime.UtcNow.ToFileTimeUtc() - (long)now) / 10000; List<string> all = new List<string>(); int no = 0;
    foreach (Process p in Process.GetProcesses()) { IntPtr h = OpenProcess(0x1000, false, p.Id); if (h == IntPtr.Zero) { no++; continue; } byte[] b = new byte[2048]; int n; int s = NtQueryInformationProcess(h, 64, b, b.Length, out n); CloseHandle(h);
      if (s != 0) { all.Add("~ " + p.ProcessName + " status=" + s.ToString("x")); continue; } all.Add(DateTime.FromFileTimeUtc(L(b, 16)).ToString("o") + " " + p.ProcessName + " s" + BitConverter.ToInt32(b, 56) + " " + ((L(b, 16) - L(b, 24)) / 10000 - off)); }
    all.Sort(StringComparer.Ordinal); return "nieotwartych=" + no + "\\n" + string.Join("\\n", all.GetRange(0, Math.Min(all.Count, 60)).ToArray()); }
}
'@
`
// The last two: Windows writes down every change of its clock, and until the next start no measurement here knows its sign-in.
test('pomiar startu: zegar przestawiony w trakcie odbiera wynikowi zalogowanie, a nie resztę', async () => {
  await begun()
  // Windows' clock against its stopwatch, ms. Asked in PowerShell: Date.now() here looks at the clock once a minute.
  const clock = (): number => Number(ps(`[Math]::Round(([DateTime]::UtcNow.Ticks / 1e4) - ([Diagnostics.Stopwatch]::GetTimestamp() * 1e3 / [Diagnostics.Stopwatch]::Frequency))`))
  const before = clock()
  console.log(
    ps(`${PROBE}
      [P]::Bias(); $was = [P]::Sw(); Set-Date -Adjust ([TimeSpan]::FromSeconds(10)) | Out-Null; "zmiana $was"; [P]::Bias(); $s = [Diagnostics.Stopwatch]::StartNew(); $n = 0
      do { $n++; $x = Get-WinEvent -LogName System -MaxEvents 4 -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1]]" -ErrorAction SilentlyContinue | ? { $d = @{}; ([xml]$_.ToXml()).Event.EventData.Data | % { $d[$_.Name] = $_.'#text' }; [Math]::Abs((([DateTime]$d.NewTime) - ([DateTime]$d.OldTime)).TotalSeconds - 10) -lt 1 }; if (-not $x) { Start-Sleep -Milliseconds 200 } } while (-not $x -and $s.Elapsed.TotalSeconds -lt 60)
      "zdarzenie w dzienniku po $($s.ElapsedMilliseconds) ms, pytan $n"; [P]::Born()`)
  )
  let moved = 0
  try {
    await until('brak wyniku', () => results(), (f) => f.length === 1)
    moved = clock() - before
    console.log(`zegar przestawiony o ${moved} ms\n${readFileSync(`${RESULTS}\\slad.txt`, 'utf8')}`)
  } finally {
    const off = clock() - before
    if (Math.abs(off) > 1000) ps(`Set-Date -Adjust ([TimeSpan]::FromMilliseconds(${-off})) | Out-Null`)
  }
  expect(moved, 'Windows sam cofnął zegar, więc ten test niczego nie sprawdził').toBeGreaterThan(5000)
  const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
  expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('przestawiono zegar')] })
  expect(r.points[0]!.t).toBeLessThan(5000)
  expect(r.lengthMs).toBeGreaterThanOrEqual(20_000)
  expect(r.rows.length).toBeGreaterThan(5)
  for (const x of r.rows) expect(x.startedMs === null || (x.startedMs > 0 && x.startedMs <= r.lengthMs), JSON.stringify(x)).toBe(true)
})

test('pomiar startu: zegar przestawiony po zalogowaniu, ale przed pomiarem, też odbiera mu zalogowanie', async () => {
  // The test before this one has moved the clock there and back; an ordinary account reads it in the log.
  // Windows writes to its log a moment after the change: once the way back was still missing a second later. A measurement asks at its end.
  const moves = (): string => psAs(owner, `$x = Get-WinEvent -LogName System -MaxEvents 5 -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1]]"; foreach ($e in $x) { $d = @{}; ([xml]$e.ToXml()).Event.EventData.Data | % { $d[$_.Name] = $_.'#text' }; Say "$($d.OldTime) $($d.NewTime)" }`)
  const by = (seen: string): number[] => seen.split(/\r?\n/).map((l) => l.split(' ').map((t) => Date.parse(t))).map(([from, to]) => to! - from!)
  const plainly = performance.now()
  psAs(owner, `Say 'x'`)
  console.log(`samo psAs ${Math.round(performance.now() - plainly)} ms`)
  console.log(psAs(owner, `${PROBE}\nSay ([P]::Bias()); Say ([P]::Born())`))
  const asked = performance.now()
  const seen = await until('w dzienniku nie ma obu zmian zegara', moves, (s) => by(s).some((ms) => ms > 9000 && ms < 11_000) && by(s).some((ms) => ms < -9000 && ms > -11_000), 30_000)
  console.log(`obie zmiany zegara w dzienniku po ${Math.round(performance.now() - asked)} ms\n${seen}`)

  await begun()
  await until('brak wyniku', () => results(), (f) => f.length === 1)
  const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
  expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('Od startu Windowsa przestawiono zegar')] })
  expect(r.points[0]!.t).toBeLessThan(5000)
})
