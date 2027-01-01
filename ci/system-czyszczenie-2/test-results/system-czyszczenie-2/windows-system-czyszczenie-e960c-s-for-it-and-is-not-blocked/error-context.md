# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie.spec.ts >> a Disk Cleanup that needs too long is left to work, and it is said so; the next try waits for it and is not blocked
- Location: tests\windows\system-czyszczenie.spec.ts:224:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 12
+ Received  +  0

@@ -1,19 +1,7 @@
  Array [
    Object {
-     "at": 1798838395229,
-     "bytes": 0,
-     "files": 0,
-     "id": "20b1281345fc44039f135ee83b790547",
-     "ok": true,
-     "path": null,
-     "summary": "Usuwanie poprzedniego Windowsa z dysku C: (Windows jeszcze pracował, gdy program przestał czekać)",
-     "undo": null,
-     "unsized": true,
-     "what": "czyszczenie",
-   },
-   Object {
      "at": 1798838347571,
      "bytes": 5242880,
      "files": 0,
      "id": "6f58935a23d842688c02cf0d2a4eb787",
      "ok": true,
```

# Test source

```ts
  12  | 
  13  | const HOME = `${ROOT}\\aplikacje`
  14  | let agent: Agent
  15  | test.beforeAll(() => {
  16  |   rmSync(ROOT, { recursive: true, force: true })
  17  |   mkdirSync(PROGRAMS, { recursive: true })
  18  |   mkdirSync(HOME, { recursive: true })
  19  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  20  |   // A program with two windows and a second process without one, as browsers have.
  21  |   ps(`
  22  |     Add-Type -OutputAssembly '${HOME}\\Spotify.exe' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
  23  |       using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
  24  |       static class P { [STAThread] static void Main(string[] a) {
  25  |         if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
  26  |         Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
  27  |         new Form { Text = "Okno próbne 2" }.Show();
  28  |         Application.Run(new Form { Text = "Okno próbne" }); } }'
  29  |     foreach ($n in 'OneDrive', 'Discord') { Copy-Item '${HOME}\\Spotify.exe' "${HOME}\\$n.exe" }`)
  30  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  31  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  32  |   agent = Agent.open('helper')
  33  | })
  34  | test.afterAll(async () => {
  35  |   ps(`Get-Process Spotify, Discord, OneDrive -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' } | Stop-Process -Force`)
  36  |   await agent?.close()
  37  |   await stopService(REAL)
  38  |   run(exe('helper', 'rs-setup'), ['remove'])
  39  | })
  40  | 
  41  | const open = async (...names: string[]): Promise<RunningApp[]> => {
  42  |   const r = await agent.ask('app.list', { names })
  43  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  44  |   return r.apps as unknown as RunningApp[]
  45  | }
  46  | const start = (name: string): void => void ps(`Start-Process '${HOME}\\${name}.exe'`)
  47  | const alive = (name: string): number => Number(ps(`@(Get-Process ${name} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' }).Count`))
  48  | 
  49  | test('a program is seen once, with the title of its window, and closes when asked', async () => {
  50  |   expect(await open('Spotify', 'TiWorker')).not.toContainEqual(expect.objectContaining({ name: 'Spotify' }))
  51  |   start('Spotify')
  52  |   await expect(async () => expect(await open('Spotify')).toEqual([{ pid: expect.any(Number), born: expect.stringMatching(/^\d{18}$/), name: 'Spotify', title: expect.stringContaining('Okno próbne'), windows: 2, guarded: false }])).toPass({ timeout: 30_000 })
  53  |   const [app] = await open('Spotify')
  54  |   expect(alive('Spotify')).toBe(2)
  55  |   // The number of a program that has ended may belong to another one by now: its birth tells them apart.
  56  |   for (const born of [undefined, '', '1', `${app!.born.slice(0, -1)}${app!.born.endsWith('0') ? 1 : 0}`]) for (const cmd of ['app.close', 'app.kill']) expect(await agent.ask(cmd, { pid: app!.pid, born })).toMatchObject({ ok: false, code: 'brak' })
  57  |   expect(alive('Spotify')).toBe(2)
  58  |   expect(await agent.ask('app.close', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  59  |   // The second process stays and still holds the files: it is the program now. The first one may take a while to end after
  60  |   // its window is gone, and until then it is the program.
  61  |   let left: RunningApp | undefined
  62  |   await expect(async () => {
  63  |     const now = await open('Spotify')
  64  |     expect(now).toMatchObject([{ name: 'Spotify', title: null, windows: 0 }])
  65  |     expect(now[0]!.pid).not.toBe(app!.pid)
  66  |     left = now[0]
  67  |   }).toPass({ timeout: 60_000 })
  68  |   expect(await agent.ask('app.close', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: false, code: 'brak' })
  69  |   expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: false, code: 'brak' })
  70  |   expect(await agent.ask('app.kill', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: true })
  71  |   await expect(async () => expect(alive('Spotify')).toBe(0)).toPass({ timeout: 30_000 })
  72  | })
  73  | 
  74  | test('ending a program ends the ones below it', async () => {
  75  |   start('Discord')
  76  |   await expect(async () => expect(alive('Discord')).toBe(2)).toPass({ timeout: 30_000 })
  77  |   const [app] = await open('Discord')
  78  |   expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  79  |   await expect(async () => expect(alive('Discord')).toBe(0)).toPass({ timeout: 30_000 })
  80  | })
  81  | 
  82  | test('only the owners of the catalog can be asked about, and only what was shown can be closed', async () => {
  83  |   start('OneDrive')
  84  |   await expect(async () => expect(alive('OneDrive')).toBe(2)).toPass({ timeout: 30_000 })
  85  |   expect(await agent.ask('app.list', { names: ['OneDrive'] })).toMatchObject({ ok: false, code: 'argument' })
  86  |   expect(await agent.ask('app.list', {})).toMatchObject({ ok: false, code: 'argument' })
  87  |   const pid = Number(ps(`@(Get-Process OneDrive | Where-Object { $_.Path -like '${HOME}\\*' })[0].Id`))
  88  |   for (const cmd of ['app.close', 'app.kill']) for (const p of [pid, 4, 0, -1, process.pid]) expect(await agent.ask(cmd, { pid: p, born: '1' })).toMatchObject({ ok: false, code: 'brak' })
  89  |   expect(alive('OneDrive')).toBe(2)
  90  | })
  91  | 
  92  | /** What the journal says of the cleanings, the last one first. */
  93  | const cleanings = async (): Promise<JournalEntry[]> => ((await agent.service('journal.list', { offset: 0, limit: 500 })).entries as JournalEntry[]).filter((e) => e.what === 'czyszczenie')
  94  | 
  95  | /**
  96  |  * The ticket, the consent (none is shown on the machine of CI) and what was won, as the window asks for them. `summary` = what
  97  |  * the journal says of it; undefined = nothing was begun, so there is no line.
  98  |  */
  99  | async function clean(what: string, args: Record<string, unknown>, summary?: string): Promise<{ done: Line; freed: unknown }> {
  100 |   const before = await cleanings()
  101 |   const t = await agent.service('clean.ticket', { what, ...args })
  102 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/), summary: expect.stringContaining('bez cofnięcia') })
  103 |   const from = Date.now()
  104 |   const done = await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 9 * 60_000)
  105 |   const won = await agent.service('clean.result', { ticketId: t.ticketId })
  106 |   console.log(`${what}: ${Math.round((Date.now() - from) / 1000)} s, ${JSON.stringify(done)}, zwolnione ${String(won.freed)}`)
  107 |   // Read once: the number is not kept.
  108 |   expect((await agent.service('clean.result', { ticketId: t.ticketId })).freed).toBeUndefined()
  109 |   const after = await cleanings()
  110 |   if (summary === undefined) expect(after).toEqual(before)
  111 |   else {
> 112 |     expect(after.slice(1)).toEqual(before)
      |                            ^ Error: expect(received).toEqual(expected) // deep equality
  113 |     expect(after[0]).toEqual({ id: expect.any(String), at: expect.any(Number), what: 'czyszczenie', summary, path: null, files: 0, bytes: won.freed ?? 0, ok: done.ok || done.code === 'trwa', undo: null, ...(won.freed === undefined && { unsized: true }) })
  114 |     expect(Math.abs(after[0]!.at - Date.now())).toBeLessThan(60_000)
  115 |   }
  116 |   return { done, freed: won.freed }
  117 | }
  118 | 
  119 | test('the bin is emptied only when nothing was thrown away after the scan', async () => {
  120 |   const account = (await agent.ask('app.list', { names: ['chrome'] })).account as string
  121 |   expect(account).toBe(ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'))
  122 |   const bin = `C:\\$Recycle.Bin\\${account}`
  123 |   const inBin = (): string[] => (existsSync(bin) ? readdirSync(bin).filter((n) => /^\$R/i.test(n)) : [])
  124 |   const throwAway = (name: string): void => {
  125 |     writeFileSync(`${HOME}\\${name}`, Buffer.alloc(5 * 1024 * 1024, 1))
  126 |     ps(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${HOME}\\${name}', 'OnlyErrorDialogs', 'SendToRecycleBin')`)
  127 |   }
  128 |   throwAway('pierwszy.bin')
  129 |   expect(inBin()).toHaveLength(1)
  130 |   const seenAt = Date.now() + 1000
  131 |   await new Promise((r) => setTimeout(r, 1500))
  132 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: true })
  133 |   throwAway('po-skanie.bin')
  134 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: false, code: 'odmowa' })
  135 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt }] })).done).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nowe rzeczy') })
  136 |   expect(inBin()).toHaveLength(2)
  137 | 
  138 |   const all = (): Record<string, unknown> => ({ bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })
  139 |   const { done, freed } = await clean('recycle-bin', all(), 'Opróżniono Kosz na dysku C:')
  140 |   expect(done).toMatchObject({ ok: true })
  141 |   expect(freed).toBeGreaterThan(0)
  142 |   expect(inBin()).toEqual([])
  143 | 
  144 |   // The service is at work on the quarantine: the cleaning neither fails nor waits for it, and its line comes later.
  145 |   throwAway('przy pracy.bin')
  146 |   const before = await cleanings()
  147 |   const t = await agent.service('clean.ticket', { what: 'recycle-bin', ...all() })
  148 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${REAL.data}\\journal\\quarantine.lock', 'OpenOrCreate', 'Read', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  149 |   await new Promise((go) => hold.stdout!.once('data', go))
  150 |   try {
  151 |     const from = Date.now()
  152 |     expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 60_000)).toMatchObject({ ok: true })
  153 |     expect(Date.now() - from).toBeLessThan(20_000)
  154 |     expect(inBin()).toEqual([])
  155 |     expect(await cleanings()).toEqual(before)
  156 |   } finally {
  157 |     hold.kill()
  158 |     await new Promise((go) => hold.once('exit', go))
  159 |   }
  160 |   const won = (await agent.service('clean.result', { ticketId: t.ticketId })).freed
  161 |   const after = await cleanings()
  162 |   expect(after.slice(1)).toEqual(before)
  163 |   expect(after[0]).toMatchObject({ summary: 'Opróżniono Kosz na dysku C:', bytes: won ?? 0, ok: true })
  164 |   expect(await cleanings()).toEqual(after)
  165 |   expect(readdirSync(`${REAL.data}\\tickets`).filter((n) => n.endsWith('.cleaned'))).toEqual([])
  166 | 
  167 |   for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  168 |   for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
  169 | })
  170 | 
  171 | const OLD = 'C:\\Windows.old'
  172 | const OLD_GONE = 'Usunięto poprzedniego Windowsa z dysku C:'
  173 | const CACHES = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
  174 | const selected = (): string => ps(`@(Get-ChildItem '${CACHES}' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)
  175 | const ticketFor = (seenAt: unknown, letter: unknown = 'C', waitSeconds: unknown = 60): Promise<Line> => agent.service('clean.ticket', { what: 'windows-old', letter, seenAt, waitSeconds })
  176 | const oldWindows = (): void => {
  177 |   mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
  178 |   writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
  179 | }
  180 | const cleaners = (): string => ps(`@(Get-Process cleanmgr -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ' '`)
  181 | 
  182 | test('the previous Windows is refused when it is not the one from the screen', async () => {
  183 |   const later = Date.now() + 60_000
  184 |   for (const [seenAt, letter] of [[later, null], [later, 'c'], [later, 'C:'], [undefined, 'C'], [0, 'C']]) expect(await ticketFor(seenAt, letter)).toMatchObject({ ok: false, code: 'argument' })
  185 |   for (const wait of [null, 0, 4, 3601, '60']) expect(await ticketFor(later, 'C', wait)).toMatchObject({ ok: false, code: 'argument' })
  186 |   expect(await ticketFor(later, 'D')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('tylko z dysku z Windowsem') })
  187 |   expect(await ticketFor(later)).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  188 |   const before = Date.now() - 1000
  189 |   oldWindows()
  190 |   expect(await ticketFor(before)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('po skanie') })
  191 | 
  192 |   // Disk Cleanup would take both, and the screen showed one.
  193 |   const elsewhere = 'D:\\Windows.old'
  194 |   const also = { ok: false, code: 'odmowa', error: expect.stringContaining('na dysku D:') }
  195 |   const good = await ticketFor(later)
  196 |   expect(good).toMatchObject({ ok: true, summary: expect.stringContaining('z dysku C:') })
  197 |   mkdirSync(elsewhere)
  198 |   try {
  199 |     expect(await ticketFor(later)).toMatchObject(also)
  200 |     expect(await agent.ask('admin.run', { ticketId: good.ticketId, summary: good.summary }, 60_000)).toMatchObject(also)
  201 |   } finally {
  202 |     rmSync(elsewhere, { recursive: true, force: true })
  203 |   }
  204 |   expect(existsSync(`${OLD}\\Windows\\System32\\stary.dll`)).toBe(true)
  205 | })
  206 | 
  207 | /** Freezes the next Disk Cleanup in its first moments: a Windows that needs very long. Gives back its number and a way to let it go. */
  208 | function freezeNext(): Promise<{ pid: number; go: () => void }> {
  209 |   const type = `Add-Type -Namespace N -Name P -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr p); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr p);'`
  210 |   return new Promise((done, failed) => {
  211 |     const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${type}; 'gotowe'; for ($i = 0; $i -lt 3000; $i++) { $c = Get-Process cleanmgr -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { [void][N.P]::NtSuspendProcess($c.Handle); "pid $($c.Id)"; break }; Start-Sleep -Milliseconds 20 }`], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PSModulePath: undefined } })
  212 |     let text = ''
```