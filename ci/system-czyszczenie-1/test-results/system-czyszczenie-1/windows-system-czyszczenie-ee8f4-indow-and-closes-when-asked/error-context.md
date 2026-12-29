# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie.spec.ts >> a program is seen once, with the title of its window, and closes when asked
- Location: tests\windows\system-czyszczenie.spec.ts:48:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 1

  Object {
-   "code": "brak",
-   "ok": false,
+   "ok": true,
  }
```

# Test source

```ts
  1   | /**
  2   |  * Cleaning on the real Windows: open owners of the files, and the cleanings Windows does after its consent, with the real
  3   |  * helper. Windows CI only: they work on the whole machine.
  4   |  */
  5   | import { expect, test } from '@playwright/test'
  6   | import { spawn } from 'node:child_process'
  7   | import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
  8   | import { join, resolve } from 'node:path'
  9   | import type { RunningApp } from '../../src/shared/clean'
  10  | import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, sleep, stopService, type Line } from './tools'
  11  | 
  12  | const HOME = `${ROOT}\\aplikacje`
  13  | let agent: Agent
  14  | test.beforeAll(() => {
  15  |   rmSync(ROOT, { recursive: true, force: true })
  16  |   mkdirSync(PROGRAMS, { recursive: true })
  17  |   mkdirSync(HOME, { recursive: true })
  18  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  19  |   // A program with two windows and a second process without one, as browsers have.
  20  |   ps(`
  21  |     Add-Type -OutputAssembly '${HOME}\\Spotify.exe' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
  22  |       using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
  23  |       static class P { [STAThread] static void Main(string[] a) {
  24  |         if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
  25  |         Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
  26  |         new Form { Text = "Okno próbne 2" }.Show();
  27  |         Application.Run(new Form { Text = "Okno próbne" }); } }'
  28  |     foreach ($n in 'OneDrive', 'Discord') { Copy-Item '${HOME}\\Spotify.exe' "${HOME}\\$n.exe" }`)
  29  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  30  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  31  |   agent = Agent.open('helper')
  32  | })
  33  | test.afterAll(async () => {
  34  |   ps(`Get-Process Spotify, Discord, OneDrive -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' } | Stop-Process -Force`)
  35  |   await agent?.close()
  36  |   await stopService(REAL)
  37  |   run(exe('helper', 'rs-setup'), ['remove'])
  38  | })
  39  | 
  40  | const open = async (...names: string[]): Promise<RunningApp[]> => {
  41  |   const r = await agent.ask('app.list', { names })
  42  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  43  |   return r.apps as unknown as RunningApp[]
  44  | }
  45  | const start = (name: string): void => void ps(`Start-Process '${HOME}\\${name}.exe'`)
  46  | const alive = (name: string): number => Number(ps(`@(Get-Process ${name} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' }).Count`))
  47  | 
  48  | test('a program is seen once, with the title of its window, and closes when asked', async () => {
  49  |   expect(await open('Spotify', 'TiWorker')).not.toContainEqual(expect.objectContaining({ name: 'Spotify' }))
  50  |   start('Spotify')
  51  |   await expect(async () => expect(await open('Spotify')).toEqual([{ pid: expect.any(Number), born: expect.stringMatching(/^\d{18}$/), name: 'Spotify', title: expect.stringContaining('Okno próbne'), windows: 2, guarded: false }])).toPass({ timeout: 30_000 })
  52  |   const [app] = await open('Spotify')
  53  |   expect(alive('Spotify')).toBe(2)
  54  |   // The number of a program that has ended may belong to another one by now: its birth tells them apart.
  55  |   for (const born of [undefined, '', '1', `${app!.born.slice(0, -1)}${app!.born.endsWith('0') ? 1 : 0}`]) for (const cmd of ['app.close', 'app.kill']) expect(await agent.ask(cmd, { pid: app!.pid, born })).toMatchObject({ ok: false, code: 'brak' })
  56  |   expect(alive('Spotify')).toBe(2)
  57  |   expect(await agent.ask('app.close', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  58  |   // The second process stays and still holds the files: it is the program now.
  59  |   await expect(async () => expect(await open('Spotify')).toMatchObject([{ name: 'Spotify', title: null, windows: 0 }])).toPass({ timeout: 30_000 })
  60  |   const [left] = await open('Spotify')
  61  |   expect(await agent.ask('app.close', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: false, code: 'brak' })
> 62  |   expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: false, code: 'brak' })
      |                                                                           ^ Error: expect(received).toMatchObject(expected)
  63  |   expect(await agent.ask('app.kill', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: true })
  64  |   await expect(async () => expect(alive('Spotify')).toBe(0)).toPass({ timeout: 30_000 })
  65  | })
  66  | 
  67  | test('ending a program ends the ones below it', async () => {
  68  |   start('Discord')
  69  |   await expect(async () => expect(alive('Discord')).toBe(2)).toPass({ timeout: 30_000 })
  70  |   const [app] = await open('Discord')
  71  |   expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  72  |   await expect(async () => expect(alive('Discord')).toBe(0)).toPass({ timeout: 30_000 })
  73  | })
  74  | 
  75  | test('only the owners of the catalog can be asked about, and only what was shown can be closed', async () => {
  76  |   start('OneDrive')
  77  |   await expect(async () => expect(alive('OneDrive')).toBe(2)).toPass({ timeout: 30_000 })
  78  |   expect(await agent.ask('app.list', { names: ['OneDrive'] })).toMatchObject({ ok: false, code: 'argument' })
  79  |   expect(await agent.ask('app.list', {})).toMatchObject({ ok: false, code: 'argument' })
  80  |   const pid = Number(ps(`@(Get-Process OneDrive | Where-Object { $_.Path -like '${HOME}\\*' })[0].Id`))
  81  |   for (const cmd of ['app.close', 'app.kill']) for (const p of [pid, 4, 0, -1, process.pid]) expect(await agent.ask(cmd, { pid: p, born: '1' })).toMatchObject({ ok: false, code: 'brak' })
  82  |   expect(alive('OneDrive')).toBe(2)
  83  | })
  84  | 
  85  | /** The ticket, the consent (none is shown on the machine of CI) and what was won, as the window asks for them. */
  86  | async function clean(what: string, args: Record<string, unknown> = {}): Promise<{ done: Line; freed: unknown }> {
  87  |   const t = await agent.service('clean.ticket', { what, ...args })
  88  |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/), summary: expect.stringContaining('bez cofnięcia') })
  89  |   const from = Date.now()
  90  |   const done = await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 9 * 60_000)
  91  |   const won = await agent.service('clean.result', { ticketId: t.ticketId })
  92  |   console.log(`${what}: ${Math.round((Date.now() - from) / 1000)} s, ${JSON.stringify(done)}, zwolnione ${String(won.freed)}`)
  93  |   // Read once: the number is not kept.
  94  |   expect((await agent.service('clean.result', { ticketId: t.ticketId })).freed).toBeUndefined()
  95  |   return { done, freed: won.freed }
  96  | }
  97  | 
  98  | test('the bin is emptied only when nothing was thrown away after the scan', async () => {
  99  |   const account = (await agent.ask('app.list', { names: ['chrome'] })).account as string
  100 |   expect(account).toBe(ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'))
  101 |   const bin = `C:\\$Recycle.Bin\\${account}`
  102 |   const inBin = (): string[] => (existsSync(bin) ? readdirSync(bin).filter((n) => /^\$R/i.test(n)) : [])
  103 |   const throwAway = (name: string): void => {
  104 |     writeFileSync(`${HOME}\\${name}`, Buffer.alloc(5 * 1024 * 1024, 1))
  105 |     ps(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${HOME}\\${name}', 'OnlyErrorDialogs', 'SendToRecycleBin')`)
  106 |   }
  107 |   throwAway('pierwszy.bin')
  108 |   expect(inBin()).toHaveLength(1)
  109 |   const seenAt = Date.now() + 1000
  110 |   await new Promise((r) => setTimeout(r, 1500))
  111 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: true })
  112 |   throwAway('po-skanie.bin')
  113 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: false, code: 'odmowa' })
  114 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt }] })).done).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nowe rzeczy') })
  115 |   expect(inBin()).toHaveLength(2)
  116 | 
  117 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })).done).toMatchObject({ ok: true })
  118 |   expect(inBin()).toEqual([])
  119 |   for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  120 |   for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
  121 | })
  122 | 
  123 | const OLD = 'C:\\Windows.old'
  124 | const CACHES = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
  125 | const selected = (): string => ps(`@(Get-ChildItem '${CACHES}' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)
  126 | const ticketFor = (seenAt: unknown, letter: unknown = 'C', waitSeconds: unknown = 60): Promise<Line> => agent.service('clean.ticket', { what: 'windows-old', letter, seenAt, waitSeconds })
  127 | const oldWindows = (): void => {
  128 |   mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
  129 |   writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
  130 | }
  131 | const cleaners = (): string => ps(`@(Get-Process cleanmgr -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ' '`)
  132 | 
  133 | test('the previous Windows is refused when it is not the one from the screen', async () => {
  134 |   const later = Date.now() + 60_000
  135 |   for (const [seenAt, letter] of [[later, null], [later, 'c'], [later, 'C:'], [undefined, 'C'], [0, 'C']]) expect(await ticketFor(seenAt, letter)).toMatchObject({ ok: false, code: 'argument' })
  136 |   for (const wait of [null, 0, 4, 3601, '60']) expect(await ticketFor(later, 'C', wait)).toMatchObject({ ok: false, code: 'argument' })
  137 |   expect(await ticketFor(later, 'D')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('tylko z dysku z Windowsem') })
  138 |   expect(await ticketFor(later)).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  139 |   const before = Date.now() - 1000
  140 |   oldWindows()
  141 |   expect(await ticketFor(before)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('po skanie') })
  142 | 
  143 |   // Disk Cleanup would take both, and the screen showed one.
  144 |   const elsewhere = 'D:\\Windows.old'
  145 |   const also = { ok: false, code: 'odmowa', error: expect.stringContaining('na dysku D:') }
  146 |   const good = await ticketFor(later)
  147 |   expect(good).toMatchObject({ ok: true, summary: expect.stringContaining('z dysku C:') })
  148 |   mkdirSync(elsewhere)
  149 |   try {
  150 |     expect(await ticketFor(later)).toMatchObject(also)
  151 |     expect(await agent.ask('admin.run', { ticketId: good.ticketId, summary: good.summary }, 60_000)).toMatchObject(also)
  152 |   } finally {
  153 |     rmSync(elsewhere, { recursive: true, force: true })
  154 |   }
  155 |   expect(existsSync(`${OLD}\\Windows\\System32\\stary.dll`)).toBe(true)
  156 | })
  157 | 
  158 | /** Freezes the next Disk Cleanup in its first moments: a Windows that needs very long. Gives back its number and a way to let it go. */
  159 | function freezeNext(): Promise<{ pid: number; go: () => void }> {
  160 |   const type = `Add-Type -Namespace N -Name P -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr p); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr p);'`
  161 |   return new Promise((done, failed) => {
  162 |     const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${type}; 'gotowe'; for ($i = 0; $i -lt 3000; $i++) { $c = Get-Process cleanmgr -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { [void][N.P]::NtSuspendProcess($c.Handle); "pid $($c.Id)"; break }; Start-Sleep -Milliseconds 20 }`], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PSModulePath: undefined } })
```