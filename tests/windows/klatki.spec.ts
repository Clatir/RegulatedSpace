/**
 * The frames of games in a recording (D55) on real Windows: PresentMon started by the service on the account LocalService, its
 * frames up to the recording, and nothing of it left behind. The „game” is helper/tests/frames-windows/Okno.cs. Windows CI only.
 */
import { expect, test } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Recording } from '../../src/shared/slow'
import { Agent, PLACE, PROGRAMS, Pipe, REAL, ROOT, TEST, exe, holdService, prepare, ps, psLater, run, service, sleep, startService, stopService, untilState, versionOf, type Line, type Ran } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')
test.setTimeout(240_000)

const { file: PM } = JSON.parse(readFileSync(resolve('helper/presentmon.json'), 'utf8')) as { file: string }
const INSTALLED = `${TEST.programs}\\${PM}`
const SESSION = 'RegulatedSpaceFramesTest'
const WINDOW = join(ROOT, 'okno.exe')
const NEXT = '9.9.9'

let me: string
const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
const install = (build = 'helper-test', ...more: string[]): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', me, ...more)

test.beforeAll(() => {
  prepare()
  me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  if (!existsSync(WINDOW)) {
    const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', `/out:${WINDOW}`, resolve('helper/tests/frames-windows/Okno.cs')])
    if (r.code !== 0) throw new Error(r.out)
  }
  if (service(REAL).exists) setup('helper', 'remove')
  if (service(TEST).exists) setup('helper-test-next', 'remove')
  const r = install()
  if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
})
test.afterAll(() => {
  setup('helper-test-next', 'remove')
})

const games: ChildProcess[] = []
test.afterEach(async ({}, info) => {
  for (const g of games.splice(0)) g.kill()
  if (info.status === info.expectedStatus) return
  const log = `${TEST.data}\\log`
  // „uzywany-” is what the service keeps open.
  for (const f of existsSync(log) ? readdirSync(log).filter((n) => n.endsWith('.log')) : []) console.log(`${f}:\n${readFileSync(join(log, f), 'utf8').slice(-4000)}`)
  console.log(`procesy: ${JSON.stringify(running())}, sesje: ${sessions()}`)
})

/** The small „game”; it stands still once when asked. */
async function game(...args: (string | number)[]): Promise<number> {
  const child = spawn(WINDOW, args.map(String), { stdio: ['ignore', 'pipe', 'inherit'] })
  games.push(child)
  let said = ''
  child.stdout.on('data', (b: Buffer) => (said += b.toString()))
  for (const end = Date.now() + 20_000; !said.includes('\n'); await sleep(100)) if (Date.now() > end) throw new Error('okno testowe się nie pokazało')
  const first = JSON.parse(said.split('\n')[0]!) as { pid: number; front: boolean }
  expect(first.front).toBe(true)
  return first.pid
}

/** Quick on purpose: the service ends what nobody asks about for ten seconds, and PowerShell alone may take longer here. */
const running = (): { id: number; owner: string }[] =>
  run('tasklist.exe', ['/v', '/fo', 'csv', '/nh', '/fi', 'imagename eq PresentMon*']).out.split(/\r?\n/).filter((l) => l.startsWith('"PresentMon')).map((l) => {
    const cells = l.slice(1, -1).split('","')
    return { id: Number(cells[1]), owner: cells[6]! }
  })
/** Asks for frames as the agent does while something slow is looked at. */
async function meanwhile<T>(pipe: Pipe, work: Promise<T>): Promise<T> {
  let over = false
  const asking = (async () => {
    for (; !over; await sleep(500)) expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: true })
  })()
  try {
    return await work
  } finally {
    over = true
    await asking
  }
}
const sessions = (): string => run('logman.exe', ['query', '-ets']).out
/** Neither the process nor its trace session. */
async function nothingLeft(ms: number): Promise<void> {
  const end = Date.now() + ms
  let left = ''
  do {
    left = `${running().map((p) => p.id).join()} ${/^RegulatedSpaceFrames.*$/m.exec(sessions())?.[0] ?? ''}`.trim()
    if (!left) return
    await sleep(500)
  } while (Date.now() < end)
  throw new Error(`po ${ms} ms zostało: ${left}`)
}

type Row = [number, number, number, number]
/** Asks as the agent does until `enough` or the time is up. */
async function frames(pipe: Pipe, ms: number, enough: (rows: Row[]) => boolean): Promise<{ rows: Row[]; last: Line }> {
  const rows: Row[] = []
  let from = 0
  for (const end = Date.now() + ms; ; await sleep(500)) {
    const last = await pipe.ask('frames.take', { from })
    expect(last).toMatchObject({ ok: true })
    from = last.next as number
    rows.push(...(last.rows as Row[]))
    if (last.ended || enough(rows) || Date.now() > end) return { rows, last }
  }
}

test('klatki: usługa uruchamia PresentMon na LocalService bez uprawnień i oddaje klatki okna, także zacięcie', async () => {
  const pid = await game(60, 120, 60_000, 300)
  const pipe = await holdService(TEST)
  expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  const now = running()
  expect(now).toHaveLength(1)
  expect(now[0]!.owner).toMatch(/LOCAL SERVICE$/)
  expect(sessions()).toContain(SESSION)
  // Another one may have taken its place meanwhile (ScreenProbe), so it is found anew. Its rights: nothing beyond what every program has.
  const found = await meanwhile(pipe, psLater(`
    [Diagnostics.Process]::EnterDebugMode()
    Add-Type -Namespace Rs -Name T -MemberDefinition '
      [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool i, int p);
      [DllImport("advapi32.dll", SetLastError=true)] public static extern bool OpenProcessToken(IntPtr p, int a, out IntPtr t);
      [DllImport("advapi32.dll", SetLastError=true)] public static extern bool GetTokenInformation(IntPtr t, int c, byte[] b, int l, out int n);
      [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool LookupPrivilegeName(string s, byte[] l, System.Text.StringBuilder n, ref int c);'
    Get-CimInstance Win32_Process -Filter "ProcessId = $PID" | Out-Null
    $t = [IntPtr]::Zero; $n = 0; $b = New-Object byte[] 4096
    $p = Get-CimInstance Win32_Process -Filter "Name like 'PresentMon%'"
    "$($p.ParentProcessId)"; $p.CommandLine
    if (-not [Rs.T]::OpenProcessToken([Rs.T]::OpenProcess(0x1000, $false, $p.ProcessId), 8, [ref]$t)) { throw "token: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
    if (-not [Rs.T]::GetTokenInformation($t, 3, $b, $b.Length, [ref]$n)) { throw 'uprawnienia' }
    for ($i = 0; $i -lt [BitConverter]::ToInt32($b, 0); $i++) { $c = 200; $s = New-Object Text.StringBuilder 200; [Rs.T]::LookupPrivilegeName($null, [byte[]]$b[(4 + 12 * $i)..(11 + 12 * $i)], $s, [ref]$c) | Out-Null; "$s" }`))
  const [parent, line, ...rights] = found.split(/\r?\n/)
  expect(Number(parent)).toBe(service(TEST).pid)
  expect(line).toContain(`"${INSTALLED}"`)
  expect(line).toContain('--no_track_input')
  expect(rights).toEqual(['SeChangeNotifyPrivilege'])

  // One at a time, whoever asks.
  const other = await Pipe.open(TEST)
  expect(await other.ask('frames.start')).toMatchObject({ ok: false, code: 'zajete' })
  expect(await other.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  expect(await other.ask('frames.stop')).toMatchObject({ ok: true })
  expect(running()).toHaveLength(1)

  const { rows, last } = await frames(pipe, 75_000, (r) => r.some((x) => x[1] === pid && x[2] > 250))
  const mine = rows.filter((r) => r[1] === pid)
  const between = mine.map((r) => r[2]).sort((a, b) => a - b)
  console.log(`${rows.length} klatek, okna ${mine.length}, mediana ${between[between.length >> 1]} ms, najdłuższa ${between.at(-1)} ms, ekran: ${[...new Set(mine.map((r) => (r[3] < 0 ? r[3] : 'ms')))].join()}, why: ${String(last.why)}`)
  expect(last).toMatchObject({ why: null, ended: false })
  expect(mine.length).toBeGreaterThan(300)
  expect(between[between.length >> 1]).toBeGreaterThan(14)
  expect(between[between.length >> 1]).toBeLessThan(20)
  expect(between.at(-1)).toBeGreaterThan(280)
  expect(between.at(-1)).toBeLessThan(600)
  for (let i = 1; i < mine.length; i++) expect(mine[i]![0]).toBeGreaterThan(mine[i - 1]![0])

  expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  await nothingLeft(0)
  // The place is free again, also when the one who measured simply goes away.
  expect(await other.ask('frames.start')).toMatchObject({ ok: true })
  expect(running()).toHaveLength(1)
  other.close()
  await nothingLeft(10_000)
  pipe.close()
})

test('klatki: program z innej sesji Windowsa nie dostaje klatek tej', async () => {
  const pid = await game(60, 200)
  const out = `${ROOT}\\sesja0.json`
  writeFileSync(`${ROOT}\\sesja0.cjs`, `
    const { connect } = require('node:net'), lines = require('node:readline'), fs = require('node:fs')
    const s = connect('\\\\\\\\.\\\\pipe\\\\${TEST.pipe}'); let id = 0; const wait = {}, rows = []
    lines.createInterface({ input: s }).on('line', (l) => { const r = JSON.parse(l); wait[r.re]?.(r) })
    const ask = (cmd, a) => new Promise((r) => { wait[++id] = r; s.write(JSON.stringify({ ...a, cmd, id }) + '\\n') })
    s.on('connect', async () => {
      const start = await ask('frames.start'); let from = 0
      for (let i = 0; i < 40; i++) { const r = await ask('frames.take', { from }); from = r.next; rows.push(...(r.rows ?? [])); await new Promise((d) => setTimeout(d, 500)) }
      fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ start, rows })); s.end()
    })
    s.on('error', (e) => fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ error: String(e) })))`)
  const hold = await holdService(TEST)
  ps(`Register-ScheduledTask -TaskName RsSesja0 -Action (New-ScheduledTaskAction -Execute '${PROGRAMS}\\node.exe' -Argument '${ROOT}\\sesja0.cjs') -Principal (New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U) -Force | Out-Null; Start-ScheduledTask RsSesja0`)
  for (const end = Date.now() + 60_000; !existsSync(out) && Date.now() < end; ) await sleep(500)
  ps('Unregister-ScheduledTask RsSesja0 -Confirm:$false')
  const r = JSON.parse(readFileSync(out, 'utf8')) as { start: Line; rows: Row[]; error?: string }
  expect(r).toMatchObject({ start: { ok: true } })
  // Everything that shows frames on this machine is in the other session.
  expect(r.rows).toEqual([])
  await nothingLeft(10_000)
  // The same question from this session has them.
  expect(await hold.ask('frames.start')).toMatchObject({ ok: true })
  expect((await frames(hold, 25_000, (rows) => rows.some((x) => x[1] === pid))).rows.map((x) => x[1])).toContain(pid)
  await hold.ask('frames.stop')
  hold.close()
})

test('klatki: po ciszy, po zabiciu usługi i po zabiciu PresentMona nic nie zostaje', async () => {
  let pipe = await holdService(TEST)
  expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  await sleep(6000)
  expect(running()).toHaveLength(1)
  await nothingLeft(12_000)
  expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })

  // PresentMon itself ends: said with the last frames, and the service goes on.
  expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  expect(run('taskkill.exe', ['/f', '/pid', String(running()[0]!.id)]).code).toBe(0)
  const { last } = await frames(pipe, 10_000, () => false)
  expect(last).toMatchObject({ ended: true, why: expect.stringContaining('przerwał pracę') as unknown })
  await nothingLeft(5000)
  expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })

  // The service is killed: Windows ends the job with it, and starts the service once more to close the session.
  expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  expect(running()).toHaveLength(1)
  run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  await nothingLeft(30_000)
  expect(await pipe.gone()).toBe(true)
  // Killed when nobody measures, it is not brought back.
  pipe = await holdService(TEST)
  expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  await sleep(6000)
  expect(service(TEST).state).toBe(1)
})

test('klatki: podmieniony albo brakujący PresentMon nie rusza, a naprawa pomocnika go przywraca', async () => {
  const pipe = await holdService(TEST)
  const refused = { ok: false, code: 'odmowa', error: expect.stringContaining('PresentMon') as unknown }
  const good = readFileSync(INSTALLED)
  const other = Buffer.from(good)
  other[other.length - 1]! ^= 1
  writeFileSync(INSTALLED, other)
  expect(await pipe.ask('frames.start')).toMatchObject(refused)
  copyFileSync(`${PROGRAMS}\\node.exe`, INSTALLED)
  expect(await pipe.ask('frames.start')).toMatchObject(refused)
  ps(`Remove-Item '${INSTALLED}' -Force`)
  expect(await pipe.ask('frames.start')).toMatchObject(refused)
  expect(running()).toEqual([])
  expect(sessions()).not.toContain(SESSION)
  pipe.close()
  const r = install()
  expect(r.code, r.out).toBe(0)
  expect(readFileSync(INSTALLED).equals(good)).toBe(true)
  const again = await holdService(TEST)
  expect(await again.ask('frames.start')).toMatchObject({ ok: true })
  expect(await again.ask('frames.stop')).toMatchObject({ ok: true })
  again.close()
})

test('klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie', async () => {
  // The lock of an installation that failed stays; it holds nothing.
  const files = (): string[] => readdirSync(TEST.programs).filter((f) => f !== 'setup.lock').sort()
  const old = versionOf(exe('helper-test', 'rs-service'))
  await stopService(TEST)
  // As in 1.0.0; and a file of another version, as after a later update.
  ps(`Remove-Item '${INSTALLED}' -Force`)
  const failed = install('helper-test-next', '--test-fail', 'trial')
  expect(failed.code, failed.out).toBe(18)
  expect(files()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  writeFileSync(`${TEST.programs}\\PresentMon-0.0.1-x64.exe`, 'x')
  const r = install('helper-test-next')
  expect(r.code, r.out).toBe(0)
  expect(files()).toEqual([PM, 'rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  await startService(TEST)
  await untilState(TEST, 4)
  const removed = setup('helper-test-next', 'remove')
  expect(removed.code, removed.out).toBe(0)
  expect(existsSync(TEST.programs)).toBe(false)
  const back = install()
  expect(back.code, back.out).toBe(0)
})

test('klatki: nagranie ma klatki okna na wierzchu na swojej osi czasu, a całość kosztuje najwyżej 2% sześciu rdzeni', async () => {
  const agent = Agent.open('helper-test')
  const pid = await game(60, 120, 40_000, 300)
  // Who is in front, asked of Windows apart from the agent: on this machine other programs come to the front too.
  const fronts = psLater(`
    Add-Type -Namespace Rs -Name F -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr w, out int pid);'
    $seen = @{}; $t = [Diagnostics.Stopwatch]::StartNew(); $p = 0
    while ($t.ElapsedMilliseconds -lt 75000) { [Rs.F]::GetWindowThreadProcessId([Rs.F]::GetForegroundWindow(), [ref]$p) | Out-Null; $seen["$p"] += 1; Start-Sleep -Milliseconds 50 }
    ConvertTo-Json -Compress $seen`)
  expect(await agent.ask('rec.start', { frames: true })).toMatchObject({ ok: true })
  await agent.until((l) => l.type === 'rec.frames' && l.on === true, 40_000)
  // Until it is known how frames can be read on this machine.
  await sleep(16_000)
  // In cycles: what works in short bursts between two ticks of the clock is hardly seen in the processor time Windows counts.
  const { ms: took, spent } = JSON.parse(await psLater(`
    [Diagnostics.Process]::EnterDebugMode()
    Add-Type -Namespace Rs -Name C -MemberDefinition '[DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool i, int p); [DllImport("kernel32.dll", SetLastError=true)] public static extern bool QueryProcessCycleTime(IntPtr p, out ulong c);'
    $mhz = (Get-ItemProperty 'HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0').'~MHz'
    $all = @(Get-Process rs-service, PresentMon*) + @(Get-Process -Id ${agent.child.pid})
    $open = @($all | % { [Rs.C]::OpenProcess(0x1000, $false, $_.Id) })
    function Cycles { foreach ($h in $open) { $c = [uint64]0; if (-not [Rs.C]::QueryProcessCycleTime($h, [ref]$c)) { throw "cykle: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }; $c } }
    $t = [Diagnostics.Stopwatch]::StartNew(); $a = @(Cycles); Start-Sleep -Seconds 15; $b = @(Cycles); $ms = $t.ElapsedMilliseconds
    $r = @{}; for ($i = 0; $i -lt $all.Count; $i++) { $r[$all[$i].Name] = [math]::Round(($b[$i] - $a[$i]) / $mhz / 1000) }
    ConvertTo-Json -Compress @{ ms = $ms; spent = $r }`)) as { ms: number; spent: Record<string, number> }
  const share = Object.values(spent).reduce((x, y) => x + y, 0) / took / 6
  console.log(`nagrywanie z klatkami: ${JSON.stringify(spent)} ms procesora na ${took} ms, czyli ${(100 * share).toFixed(2)}% z sześciu rdzeni`)
  expect(Object.keys(spent)).toHaveLength(3)
  expect(share).toBeLessThan(0.02)

  await sleep(12_000)
  const out = join(ROOT, 'klatki.json')
  expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  const rows = rec.frames!.rows
  console.log(`${rows.length} klatek, ${rec.samples.length} próbek, ${rec.samples[0]!.t}–${rec.samples.at(-1)!.t} ms, klatki ${rows[0]?.[0]}–${rows.at(-1)?.[0]} ms, why: ${String(rec.frames!.why)}`)
  expect(rec.frames!.why).toBe(null)
  const seen = JSON.parse(await fronts) as Record<string, number>
  const others = [...new Set(rows.map((r) => r[1]))].filter((p) => p !== pid)
  console.log(`na wierzchu: ${JSON.stringify(seen)}, okno ${pid}, inne z klatkami: ${others.map((p) => `${rec.processes[p]} (${p}), ${rows.filter((r) => r[1] === p).length} klatek`).join('; ') || 'żadne'}`)
  for (const p of others) expect(Object.keys(seen).map(Number), `${rec.processes[p]} nie był na wierzchu`).toContain(p)
  expect(rows.filter((r) => r[1] === pid).length / rows.length).toBeGreaterThan(0.9)
  expect(rec.processes[pid]).toMatch(/okno/i)
  // The last frames before the shortcut are there too.
  expect(rec.samples.at(-1)!.t - rows.at(-1)![0]).toBeLessThan(1200)
  const still = rows.filter((r) => r[1] === pid && r[2] > 250)
  expect(still).toHaveLength(1)
  expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  await nothingLeft(5000)

  // Without them it is the recording it always was.
  expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  await sleep(3000)
  expect(running()).toEqual([])
  const plain = join(ROOT, 'bez-klatek.json')
  expect(await agent.ask('rec.mark', { out: plain })).toMatchObject({ ok: true })
  expect(JSON.parse(readFileSync(plain, 'utf8'))).not.toHaveProperty('frames')
  await agent.close()
})
