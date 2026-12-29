# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: program z innej sesji Windowsa nie dostaje klatek tej
- Location: tests\windows\klatki.spec.ts:145:1

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 7196
Received array: [4496, 9816, 4496, 9816, 4496, 9816, 4496, 4496, 9816, 4496, …]
```

```
Error: EBUSY: resource busy or locked, open 'C:\ProgramData\RegulatedSpace Test\log\uzywany-df4daadccc114b098423c10ea9b61728'
```

# Test source

```ts
  1   | /**
  2   |  * The frames of games in a recording (D55) on real Windows: PresentMon started by the service on the account LocalService, its
  3   |  * frames up to the recording, and nothing of it left behind. The „game” is helper/tests/frames-windows/Okno.cs. Windows CI only.
  4   |  */
  5   | import { expect, test } from '@playwright/test'
  6   | import { spawn, type ChildProcess } from 'node:child_process'
  7   | import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
  8   | import { join, resolve } from 'node:path'
  9   | import type { Recording } from '../../src/shared/slow'
  10  | import { Agent, PLACE, PROGRAMS, Pipe, REAL, ROOT, TEST, exe, holdService, prepare, ps, run, service, sleep, startService, stopService, untilState, versionOf, type Line, type Ran } from './tools'
  11  | 
  12  | test.skip(process.platform !== 'win32', 'tylko Windows')
  13  | test.setTimeout(240_000)
  14  | 
  15  | const { file: PM } = JSON.parse(readFileSync(resolve('helper/presentmon.json'), 'utf8')) as { file: string }
  16  | const INSTALLED = `${TEST.programs}\\${PM}`
  17  | const SESSION = 'RegulatedSpaceFramesTest'
  18  | const WINDOW = join(ROOT, 'okno.exe')
  19  | const NEXT = '9.9.9'
  20  | 
  21  | let me: string
  22  | const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
  23  | const install = (build = 'helper-test', ...more: string[]): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', me, ...more)
  24  | 
  25  | test.beforeAll(() => {
  26  |   prepare()
  27  |   me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  28  |   if (!existsSync(WINDOW)) {
  29  |     const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', `/out:${WINDOW}`, resolve('helper/tests/frames-windows/Okno.cs')])
  30  |     if (r.code !== 0) throw new Error(r.out)
  31  |   }
  32  |   if (service(REAL).exists) setup('helper', 'remove')
  33  |   if (service(TEST).exists) setup('helper-test-next', 'remove')
  34  |   const r = install()
  35  |   if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  36  | })
  37  | test.afterAll(() => {
  38  |   setup('helper-test-next', 'remove')
  39  | })
  40  | 
  41  | const games: ChildProcess[] = []
  42  | test.afterEach(async ({}, info) => {
  43  |   for (const g of games.splice(0)) g.kill()
  44  |   if (info.status === info.expectedStatus) return
  45  |   const log = `${TEST.data}\\log`
> 46  |   for (const f of existsSync(log) ? readdirSync(log) : []) console.log(`${f}:\n${readFileSync(join(log, f), 'utf8').slice(-4000)}`)
      |                                                                                  ^ Error: EBUSY: resource busy or locked, open 'C:\ProgramData\RegulatedSpace Test\log\uzywany-df4daadccc114b098423c10ea9b61728'
  47  |   console.log(`procesy: ${JSON.stringify(running())}, sesje: ${sessions()}`)
  48  | })
  49  | 
  50  | /** The small „game”; it stands still once when asked. */
  51  | async function game(...args: (string | number)[]): Promise<number> {
  52  |   const child = spawn(WINDOW, args.map(String), { stdio: ['ignore', 'pipe', 'inherit'] })
  53  |   games.push(child)
  54  |   let said = ''
  55  |   child.stdout.on('data', (b: Buffer) => (said += b.toString()))
  56  |   for (const end = Date.now() + 20_000; !said.includes('\n'); await sleep(100)) if (Date.now() > end) throw new Error('okno testowe się nie pokazało')
  57  |   const first = JSON.parse(said.split('\n')[0]!) as { pid: number; front: boolean }
  58  |   expect(first.front).toBe(true)
  59  |   return first.pid
  60  | }
  61  | 
  62  | const running = (): { id: number; owner: string; line: string; parent: number }[] =>
  63  |   JSON.parse(ps(`ConvertTo-Json -Compress @(Get-CimInstance Win32_Process -Filter "Name like 'PresentMon%'" | % { @{ id = $_.ProcessId; parent = $_.ParentProcessId; line = "$($_.CommandLine)"; owner = "$((Invoke-CimMethod -InputObject $_ -MethodName GetOwner).User)" } })`)) as { id: number; owner: string; line: string; parent: number }[]
  64  | const sessions = (): string => run('logman.exe', ['query', '-ets']).out
  65  | /** Neither the process nor its trace session. */
  66  | async function nothingLeft(ms: number): Promise<void> {
  67  |   const end = Date.now() + ms
  68  |   let left = ''
  69  |   do {
  70  |     left = `${running().map((p) => p.id).join()} ${/^RegulatedSpaceFrames.*$/m.exec(sessions())?.[0] ?? ''}`.trim()
  71  |     if (!left) return
  72  |     await sleep(500)
  73  |   } while (Date.now() < end)
  74  |   throw new Error(`po ${ms} ms zostało: ${left}`)
  75  | }
  76  | 
  77  | type Row = [number, number, number, number]
  78  | /** Asks as the agent does until `enough` or the time is up. */
  79  | async function frames(pipe: Pipe, ms: number, enough: (rows: Row[]) => boolean): Promise<{ rows: Row[]; last: Line }> {
  80  |   const rows: Row[] = []
  81  |   let from = 0
  82  |   for (const end = Date.now() + ms; ; await sleep(500)) {
  83  |     const last = await pipe.ask('frames.take', { from })
  84  |     expect(last).toMatchObject({ ok: true })
  85  |     from = last.next as number
  86  |     rows.push(...(last.rows as Row[]))
  87  |     if (last.ended || enough(rows) || Date.now() > end) return { rows, last }
  88  |   }
  89  | }
  90  | 
  91  | test('klatki: usługa uruchamia PresentMon na LocalService bez uprawnień i oddaje klatki okna, także zacięcie', async () => {
  92  |   const pid = await game(60, 60, 28_000, 300)
  93  |   const pipe = await holdService(TEST)
  94  |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  95  |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  96  |   const now = running()
  97  |   expect(now).toHaveLength(1)
  98  |   expect(now[0]).toMatchObject({ owner: 'LOCAL SERVICE', parent: service(TEST).pid })
  99  |   expect(now[0]!.line).toContain(`"${INSTALLED}"`)
  100 |   expect(now[0]!.line).toContain('--no_track_input')
  101 |   expect(sessions()).toContain(SESSION)
  102 |   // Nothing beyond what every program has.
  103 |   const rights = ps(`
  104 |     [Diagnostics.Process]::EnterDebugMode()
  105 |     Add-Type -Namespace Rs -Name T -MemberDefinition '
  106 |       [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool i, int p);
  107 |       [DllImport("advapi32.dll", SetLastError=true)] public static extern bool OpenProcessToken(IntPtr p, int a, out IntPtr t);
  108 |       [DllImport("advapi32.dll", SetLastError=true)] public static extern bool GetTokenInformation(IntPtr t, int c, byte[] b, int l, out int n);
  109 |       [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool LookupPrivilegeName(string s, byte[] l, System.Text.StringBuilder n, ref int c);'
  110 |     $t = [IntPtr]::Zero; $n = 0; $b = New-Object byte[] 4096
  111 |     if (-not [Rs.T]::OpenProcessToken([Rs.T]::OpenProcess(0x1000, $false, ${now[0]!.id}), 8, [ref]$t)) { throw "token: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
  112 |     if (-not [Rs.T]::GetTokenInformation($t, 3, $b, $b.Length, [ref]$n)) { throw 'uprawnienia' }
  113 |     for ($i = 0; $i -lt [BitConverter]::ToInt32($b, 0); $i++) { $c = 200; $s = New-Object Text.StringBuilder 200; [Rs.T]::LookupPrivilegeName($null, [byte[]]$b[(4 + 12 * $i)..(11 + 12 * $i)], $s, [ref]$c) | Out-Null; "$s" }`)
  114 |   expect(rights).toBe('SeChangeNotifyPrivilege')
  115 | 
  116 |   // One at a time, whoever asks.
  117 |   const other = await Pipe.open(TEST)
  118 |   expect(await other.ask('frames.start')).toMatchObject({ ok: false, code: 'zajete' })
  119 |   expect(await other.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  120 |   expect(await other.ask('frames.stop')).toMatchObject({ ok: true })
  121 |   expect(running()).toHaveLength(1)
  122 | 
  123 |   const { rows, last } = await frames(pipe, 45_000, (r) => r.some((x) => x[1] === pid && x[2] > 250))
  124 |   const mine = rows.filter((r) => r[1] === pid)
  125 |   const between = mine.map((r) => r[2]).sort((a, b) => a - b)
  126 |   console.log(`${rows.length} klatek, okna ${mine.length}, mediana ${between[between.length >> 1]} ms, najdłuższa ${between.at(-1)} ms, ekran: ${[...new Set(mine.map((r) => Math.sign(r[3])))].join()}, why: ${String(last.why)}`)
  127 |   expect(last).toMatchObject({ why: null, ended: false })
  128 |   expect(mine.length).toBeGreaterThan(300)
  129 |   expect(between[between.length >> 1]).toBeGreaterThan(14)
  130 |   expect(between[between.length >> 1]).toBeLessThan(20)
  131 |   expect(between.at(-1)).toBeGreaterThan(280)
  132 |   expect(between.at(-1)).toBeLessThan(600)
  133 |   for (let i = 1; i < mine.length; i++) expect(mine[i]![0]).toBeGreaterThan(mine[i - 1]![0])
  134 | 
  135 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  136 |   await nothingLeft(0)
  137 |   // The place is free again, also when the one who measured simply goes away.
  138 |   expect(await other.ask('frames.start')).toMatchObject({ ok: true })
  139 |   expect(running()).toHaveLength(1)
  140 |   other.close()
  141 |   await nothingLeft(10_000)
  142 |   pipe.close()
  143 | })
  144 | 
  145 | test('klatki: program z innej sesji Windowsa nie dostaje klatek tej', async () => {
  146 |   const pid = await game(60, 60)
```