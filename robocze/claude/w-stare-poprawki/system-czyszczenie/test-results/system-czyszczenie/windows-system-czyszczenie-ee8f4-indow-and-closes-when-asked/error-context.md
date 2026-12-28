# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie.spec.ts >> a program is seen once, with the title of its window, and closes when asked
- Location: tests\windows\system-czyszczenie.spec.ts:46:1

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
  6   | import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
  7   | import { join, resolve } from 'node:path'
  8   | import type { RunningApp } from '../../src/shared/clean'
  9   | import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService, type Line } from './tools'
  10  | 
  11  | const HOME = `${ROOT}\\aplikacje`
  12  | let agent: Agent
  13  | test.beforeAll(() => {
  14  |   rmSync(ROOT, { recursive: true, force: true })
  15  |   mkdirSync(PROGRAMS, { recursive: true })
  16  |   mkdirSync(HOME, { recursive: true })
  17  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  18  |   // A program with a window and a second process without one, as browsers have.
  19  |   ps(`
  20  |     Add-Type -OutputAssembly '${HOME}\\Spotify.exe' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
  21  |       using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
  22  |       static class P { [STAThread] static void Main(string[] a) {
  23  |         if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
  24  |         Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
  25  |         Application.Run(new Form { Text = "Okno próbne" }); } }'
  26  |     foreach ($n in 'OneDrive', 'Discord') { Copy-Item '${HOME}\\Spotify.exe' "${HOME}\\$n.exe" }`)
  27  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  28  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  29  |   agent = Agent.open('helper')
  30  | })
  31  | test.afterAll(async () => {
  32  |   ps(`Get-Process Spotify, Discord, OneDrive -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' } | Stop-Process -Force`)
  33  |   await agent?.close()
  34  |   await stopService(REAL)
  35  |   run(exe('helper', 'rs-setup'), ['remove'])
  36  | })
  37  | 
  38  | const open = async (...names: string[]): Promise<RunningApp[]> => {
  39  |   const r = await agent.ask('app.list', { names })
  40  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  41  |   return r.apps as unknown as RunningApp[]
  42  | }
  43  | const start = (name: string): void => void ps(`Start-Process '${HOME}\\${name}.exe'`)
  44  | const alive = (name: string): number => Number(ps(`@(Get-Process ${name} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' }).Count`))
  45  | 
  46  | test('a program is seen once, with the title of its window, and closes when asked', async () => {
  47  |   expect(await open('Spotify', 'TiWorker')).not.toContainEqual(expect.objectContaining({ name: 'Spotify' }))
  48  |   start('Spotify')
  49  |   await expect(async () => expect(await open('Spotify')).toEqual([{ pid: expect.any(Number), name: 'Spotify', title: 'Okno próbne', guarded: false }])).toPass({ timeout: 30_000 })
  50  |   const [app] = await open('Spotify')
  51  |   expect(alive('Spotify')).toBe(2)
  52  |   expect(await agent.ask('app.close', { pid: app!.pid })).toMatchObject({ ok: true })
  53  |   // The second process stays and still holds the files: it is the program now.
  54  |   await expect(async () => expect(await open('Spotify')).toMatchObject([{ name: 'Spotify', title: null }])).toPass({ timeout: 30_000 })
  55  |   const [left] = await open('Spotify')
  56  |   expect(await agent.ask('app.close', { pid: left!.pid })).toMatchObject({ ok: false, code: 'brak' })
> 57  |   expect(await agent.ask('app.kill', { pid: app!.pid })).toMatchObject({ ok: false, code: 'brak' })
      |                                                          ^ Error: expect(received).toMatchObject(expected)
  58  |   expect(await agent.ask('app.kill', { pid: left!.pid })).toMatchObject({ ok: true })
  59  |   await expect(async () => expect(alive('Spotify')).toBe(0)).toPass({ timeout: 30_000 })
  60  | })
  61  | 
  62  | test('ending a program ends the ones below it', async () => {
  63  |   start('Discord')
  64  |   await expect(async () => expect(alive('Discord')).toBe(2)).toPass({ timeout: 30_000 })
  65  |   const [app] = await open('Discord')
  66  |   expect(await agent.ask('app.kill', { pid: app!.pid })).toMatchObject({ ok: true })
  67  |   await expect(async () => expect(alive('Discord')).toBe(0)).toPass({ timeout: 30_000 })
  68  | })
  69  | 
  70  | test('only the owners of the catalog can be asked about, and only what was shown can be closed', async () => {
  71  |   start('OneDrive')
  72  |   await expect(async () => expect(alive('OneDrive')).toBe(2)).toPass({ timeout: 30_000 })
  73  |   expect(await agent.ask('app.list', { names: ['OneDrive'] })).toMatchObject({ ok: false, code: 'argument' })
  74  |   expect(await agent.ask('app.list', {})).toMatchObject({ ok: false, code: 'argument' })
  75  |   const pid = Number(ps(`@(Get-Process OneDrive | Where-Object { $_.Path -like '${HOME}\\*' })[0].Id`))
  76  |   for (const cmd of ['app.close', 'app.kill']) for (const p of [pid, 4, 0, -1, process.pid]) expect(await agent.ask(cmd, { pid: p })).toMatchObject({ ok: false, code: 'brak' })
  77  |   expect(alive('OneDrive')).toBe(2)
  78  | })
  79  | 
  80  | /** The ticket, the consent (none is shown on the machine of CI) and what was won, as the window asks for them. */
  81  | async function clean(what: string, args: Record<string, unknown> = {}): Promise<{ done: Line; freed: unknown }> {
  82  |   const t = await agent.service('clean.ticket', { what, ...args })
  83  |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/), summary: expect.stringContaining('bez cofnięcia') })
  84  |   const from = Date.now()
  85  |   const done = await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 9 * 60_000)
  86  |   const won = await agent.service('clean.result', { ticketId: t.ticketId })
  87  |   console.log(`${what}: ${Math.round((Date.now() - from) / 1000)} s, ${JSON.stringify(done)}, zwolnione ${String(won.freed)}`)
  88  |   // Read once: the number is not kept.
  89  |   expect((await agent.service('clean.result', { ticketId: t.ticketId })).freed).toBeUndefined()
  90  |   return { done, freed: won.freed }
  91  | }
  92  | 
  93  | test('the bin is emptied only when nothing was thrown away after the scan', async () => {
  94  |   const account = (await agent.ask('app.list', { names: ['chrome'] })).account as string
  95  |   expect(account).toBe(ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'))
  96  |   const bin = `C:\\$Recycle.Bin\\${account}`
  97  |   const inBin = (): string[] => (existsSync(bin) ? readdirSync(bin).filter((n) => /^\$R/i.test(n)) : [])
  98  |   const throwAway = (name: string): void => {
  99  |     writeFileSync(`${HOME}\\${name}`, Buffer.alloc(5 * 1024 * 1024, 1))
  100 |     ps(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${HOME}\\${name}', 'OnlyErrorDialogs', 'SendToRecycleBin')`)
  101 |   }
  102 |   throwAway('pierwszy.bin')
  103 |   expect(inBin()).toHaveLength(1)
  104 |   const seenAt = Date.now() + 1000
  105 |   await new Promise((r) => setTimeout(r, 1500))
  106 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: true })
  107 |   throwAway('po-skanie.bin')
  108 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: false, code: 'odmowa' })
  109 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt }] })).done).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nowe rzeczy') })
  110 |   expect(inBin()).toHaveLength(2)
  111 | 
  112 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })).done).toMatchObject({ ok: true })
  113 |   expect(inBin()).toEqual([])
  114 |   for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  115 |   for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
  116 | })
  117 | 
  118 | test('the previous Windows goes through the tool of Windows, or it is said that it stayed', async () => {
  119 |   expect((await clean('windows-old')).done).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  120 |   mkdirSync('C:\\Windows.old\\Windows\\System32', { recursive: true })
  121 |   writeFileSync('C:\\Windows.old\\Windows\\System32\\stary.dll', Buffer.alloc(3 * 1024 * 1024, 1))
  122 |   const { done } = await clean('windows-old')
  123 |   expect(existsSync('C:\\Windows.old')).toBe(done.ok !== true)
  124 |   // The selection made for this one run is gone from the registry.
  125 |   expect(ps(`@(Get-ChildItem 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)).toBe('0')
  126 |   rmSync('C:\\Windows.old', { recursive: true, force: true })
  127 | })
  128 | 
  129 | test('the store of components is cleaned by DISM', async () => {
  130 |   const { done, freed } = await clean('component-cleanup')
  131 |   expect(done, JSON.stringify(done)).toMatchObject({ ok: true })
  132 |   if (freed !== undefined) expect(freed).toBeGreaterThanOrEqual(0)
  133 | })
  134 | 
```