# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie.spec.ts >> the previous Windows is refused when it is not the one from the screen
- Location: tests\windows\system-czyszczenie.spec.ts:127:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "argument",
+   "code": "brak",
    "ok": false,
  }
```

# Test source

```ts
  29  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  30  |   agent = Agent.open('helper')
  31  | })
  32  | test.afterAll(async () => {
  33  |   ps(`Get-Process Spotify, Discord, OneDrive -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' } | Stop-Process -Force`)
  34  |   await agent?.close()
  35  |   await stopService(REAL)
  36  |   run(exe('helper', 'rs-setup'), ['remove'])
  37  | })
  38  | 
  39  | const open = async (...names: string[]): Promise<RunningApp[]> => {
  40  |   const r = await agent.ask('app.list', { names })
  41  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  42  |   return r.apps as unknown as RunningApp[]
  43  | }
  44  | const start = (name: string): void => void ps(`Start-Process '${HOME}\\${name}.exe'`)
  45  | const alive = (name: string): number => Number(ps(`@(Get-Process ${name} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' }).Count`))
  46  | 
  47  | test('a program is seen once, with the title of its window, and closes when asked', async () => {
  48  |   expect(await open('Spotify', 'TiWorker')).not.toContainEqual(expect.objectContaining({ name: 'Spotify' }))
  49  |   start('Spotify')
  50  |   await expect(async () => expect(await open('Spotify')).toEqual([{ pid: expect.any(Number), born: expect.stringMatching(/^\d{18}$/), name: 'Spotify', title: expect.stringContaining('Okno próbne'), windows: 2, guarded: false }])).toPass({ timeout: 30_000 })
  51  |   const [app] = await open('Spotify')
  52  |   expect(alive('Spotify')).toBe(2)
  53  |   // The number of a program that has ended may belong to another one by now: its birth tells them apart.
  54  |   for (const born of [undefined, '', '1', `${app!.born.slice(0, -1)}${app!.born.endsWith('0') ? 1 : 0}`]) for (const cmd of ['app.close', 'app.kill']) expect(await agent.ask(cmd, { pid: app!.pid, born })).toMatchObject({ ok: false, code: 'brak' })
  55  |   expect(alive('Spotify')).toBe(2)
  56  |   expect(await agent.ask('app.close', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  57  |   // The second process stays and still holds the files: it is the program now.
  58  |   await expect(async () => expect(await open('Spotify')).toMatchObject([{ name: 'Spotify', title: null, windows: 0 }])).toPass({ timeout: 30_000 })
  59  |   const [left] = await open('Spotify')
  60  |   expect(await agent.ask('app.close', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: false, code: 'brak' })
  61  |   expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: false, code: 'brak' })
  62  |   expect(await agent.ask('app.kill', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: true })
  63  |   await expect(async () => expect(alive('Spotify')).toBe(0)).toPass({ timeout: 30_000 })
  64  | })
  65  | 
  66  | test('ending a program ends the ones below it', async () => {
  67  |   start('Discord')
  68  |   await expect(async () => expect(alive('Discord')).toBe(2)).toPass({ timeout: 30_000 })
  69  |   const [app] = await open('Discord')
  70  |   expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  71  |   await expect(async () => expect(alive('Discord')).toBe(0)).toPass({ timeout: 30_000 })
  72  | })
  73  | 
  74  | test('only the owners of the catalog can be asked about, and only what was shown can be closed', async () => {
  75  |   start('OneDrive')
  76  |   await expect(async () => expect(alive('OneDrive')).toBe(2)).toPass({ timeout: 30_000 })
  77  |   expect(await agent.ask('app.list', { names: ['OneDrive'] })).toMatchObject({ ok: false, code: 'argument' })
  78  |   expect(await agent.ask('app.list', {})).toMatchObject({ ok: false, code: 'argument' })
  79  |   const pid = Number(ps(`@(Get-Process OneDrive | Where-Object { $_.Path -like '${HOME}\\*' })[0].Id`))
  80  |   for (const cmd of ['app.close', 'app.kill']) for (const p of [pid, 4, 0, -1, process.pid]) expect(await agent.ask(cmd, { pid: p, born: '1' })).toMatchObject({ ok: false, code: 'brak' })
  81  |   expect(alive('OneDrive')).toBe(2)
  82  | })
  83  | 
  84  | /** The ticket, the consent (none is shown on the machine of CI) and what was won, as the window asks for them. */
  85  | async function clean(what: string, args: Record<string, unknown> = {}): Promise<{ done: Line; freed: unknown }> {
  86  |   const t = await agent.service('clean.ticket', { what, ...args })
  87  |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/), summary: expect.stringContaining('bez cofnięcia') })
  88  |   const from = Date.now()
  89  |   const done = await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 9 * 60_000)
  90  |   const won = await agent.service('clean.result', { ticketId: t.ticketId })
  91  |   console.log(`${what}: ${Math.round((Date.now() - from) / 1000)} s, ${JSON.stringify(done)}, zwolnione ${String(won.freed)}`)
  92  |   // Read once: the number is not kept.
  93  |   expect((await agent.service('clean.result', { ticketId: t.ticketId })).freed).toBeUndefined()
  94  |   return { done, freed: won.freed }
  95  | }
  96  | 
  97  | test('the bin is emptied only when nothing was thrown away after the scan', async () => {
  98  |   const account = (await agent.ask('app.list', { names: ['chrome'] })).account as string
  99  |   expect(account).toBe(ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'))
  100 |   const bin = `C:\\$Recycle.Bin\\${account}`
  101 |   const inBin = (): string[] => (existsSync(bin) ? readdirSync(bin).filter((n) => /^\$R/i.test(n)) : [])
  102 |   const throwAway = (name: string): void => {
  103 |     writeFileSync(`${HOME}\\${name}`, Buffer.alloc(5 * 1024 * 1024, 1))
  104 |     ps(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${HOME}\\${name}', 'OnlyErrorDialogs', 'SendToRecycleBin')`)
  105 |   }
  106 |   throwAway('pierwszy.bin')
  107 |   expect(inBin()).toHaveLength(1)
  108 |   const seenAt = Date.now() + 1000
  109 |   await new Promise((r) => setTimeout(r, 1500))
  110 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: true })
  111 |   throwAway('po-skanie.bin')
  112 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: false, code: 'odmowa' })
  113 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt }] })).done).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nowe rzeczy') })
  114 |   expect(inBin()).toHaveLength(2)
  115 | 
  116 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })).done).toMatchObject({ ok: true })
  117 |   expect(inBin()).toEqual([])
  118 |   for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  119 |   for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
  120 | })
  121 | 
  122 | const OLD = 'C:\\Windows.old'
  123 | const CACHES = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
  124 | const selected = (): string => ps(`@(Get-ChildItem '${CACHES}' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)
  125 | const ticketFor = (seenAt: unknown, letter: unknown = 'C'): Promise<Line> => agent.service('clean.ticket', { what: 'windows-old', letter, seenAt })
  126 | 
  127 | test('the previous Windows is refused when it is not the one from the screen', async () => {
  128 |   const later = Date.now() + 60_000
> 129 |   for (const [seenAt, letter] of [[later, undefined], [later, 'c'], [later, 'C:'], [undefined, 'C'], [0, 'C']]) expect(await ticketFor(seenAt, letter)).toMatchObject({ ok: false, code: 'argument' })
      |                                                                                                                                                         ^ Error: expect(received).toMatchObject(expected)
  130 |   expect(await ticketFor(later, 'D')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('tylko z dysku z Windowsem') })
  131 |   expect(await ticketFor(later)).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  132 |   const before = Date.now() - 1000
  133 |   mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
  134 |   writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
  135 |   expect(await ticketFor(before)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('po skanie') })
  136 | 
  137 |   // Disk Cleanup would take both, and the screen showed one.
  138 |   const elsewhere = 'D:\\Windows.old'
  139 |   const also = { ok: false, code: 'odmowa', error: expect.stringContaining('na dysku D:') }
  140 |   const good = await ticketFor(later)
  141 |   expect(good).toMatchObject({ ok: true, summary: expect.stringContaining('z dysku C:') })
  142 |   mkdirSync(elsewhere)
  143 |   try {
  144 |     expect(await ticketFor(later)).toMatchObject(also)
  145 |     expect(await agent.ask('admin.run', { ticketId: good.ticketId, summary: good.summary }, 60_000)).toMatchObject(also)
  146 |   } finally {
  147 |     rmSync(elsewhere, { recursive: true, force: true })
  148 |   }
  149 |   expect(existsSync(`${OLD}\\Windows\\System32\\stary.dll`)).toBe(true)
  150 | })
  151 | 
  152 | test('the previous Windows goes through the tool of Windows, or it is said that it stayed', async () => {
  153 |   test.setTimeout(12 * 60_000)
  154 |   // As a run that was cut off by a power failure leaves it: it must neither block the next one nor add to it.
  155 |   ps(`foreach ($n in 'Previous Installations', 'Temporary Files') { Set-ItemProperty -LiteralPath "${CACHES}\\$n" -Name StateFlags7413 -Value 2 -Type DWord }`)
  156 |   expect(selected()).toBe('2')
  157 |   const look = setInterval(() => console.log(`cleanmgr: ${ps(`Get-Process cleanmgr, dismhost, rs-admin -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name) $($_.Id) $([Math]::Round($_.CPU, 1)) s „$($_.MainWindowTitle)”" }; Test-Path '${OLD}'`).replace(/\s*\n\s*/g, ' | ')}`), 20_000)
  158 |   try {
  159 |     const { done } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000 })
  160 |     expect(existsSync(OLD), JSON.stringify(done)).toBe(done.ok !== true)
  161 |     if (!done.ok) expect(done).toMatchObject({ error: expect.stringContaining('nie usunął wszystkiego') })
  162 |     // The selection made for this one run is gone from the registry, and so is the old one.
  163 |     expect(selected()).toBe('0')
  164 |   } finally {
  165 |     clearInterval(look)
  166 |     console.log(readFileSync(`${REAL.data}\\log\\admin.log`, 'utf8').split('\n').slice(-12).join('\n'))
  167 |     rmSync(OLD, { recursive: true, force: true })
  168 |   }
  169 | })
  170 | 
  171 | test('things from the places of the catalog in the Windows folder go to the quarantine and come back', async () => {
  172 |   const places = ['C:\\Windows\\Temp', 'C:\\Windows\\SoftwareDistribution\\Download', 'C:\\Windows\\Logs\\DISM', 'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue']
  173 |   const things = places.map((p) => `${p}\\rs-próba`)
  174 |   for (const t of things) {
  175 |     mkdirSync(t, { recursive: true })
  176 |     writeFileSync(`${t}\\plik.txt`, t)
  177 |   }
  178 |   const { items } = (await agent.ask('files.measure', { paths: things })) as unknown as { items: { path: string; record: number; seq: number; bytes: number; files: number; stamp: string; newest: number; error?: string }[] }
  179 |   expect(items.map((i) => i.error)).toEqual(things.map(() => undefined))
  180 |   for (const i of items) expect(Math.abs(i.newest - Date.now())).toBeLessThan(120_000)
  181 |   const put = await agent.service('q.put', { items: items.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, stamp })), reason: 'Test', keep: [] })
  182 |   const results = put.results as { id?: string; error?: string }[]
  183 |   expect(results.map((r) => r.error)).toEqual(things.map(() => undefined))
  184 |   for (const t of things) expect(existsSync(t)).toBe(false)
  185 |   expect((await agent.service('q.restore', { ids: results.map((r) => r.id) })).results).toEqual(things.map((path, i) => ({ id: results[i]!.id, path })))
  186 |   for (const t of things) {
  187 |     expect(readFileSync(`${t}\\plik.txt`, 'utf8')).toBe(t)
  188 |     rmSync(t, { recursive: true })
  189 |   }
  190 |   const beside = 'C:\\Windows\\Logs\\rs-próba.txt'
  191 |   writeFileSync(beside, 'x')
  192 |   expect((await agent.ask('files.measure', { paths: [beside, 'C:\\Windows\\Temp'] })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  193 |   rmSync(beside)
  194 | })
  195 | 
  196 | test('the store of components is cleaned by DISM', async () => {
  197 |   const { done, freed } = await clean('component-cleanup')
  198 |   expect(done, JSON.stringify(done)).toMatchObject({ ok: true })
  199 |   if (freed !== undefined) expect(freed).toBeGreaterThanOrEqual(0)
  200 | })
  201 | 
  202 | test('a result nobody asked about does not stay', async () => {
  203 |   const freed = (): string[] => readdirSync(`${REAL.data}\\tickets`).filter((n) => n.endsWith('.freed'))
  204 |   expect(freed()).toEqual([])
  205 |   const file = `${REAL.data}\\tickets\\${'0'.repeat(32)}.freed`
  206 |   writeFileSync(file, '1')
  207 |   expect(await agent.service('clean.ticket', { what: 'component-cleanup' })).toMatchObject({ ok: true })
  208 |   expect(freed()).toHaveLength(1)
  209 |   ps(`(Get-Item -LiteralPath '${file}').CreationTime = (Get-Date).AddMinutes(-11)`)
  210 |   expect(await agent.service('clean.ticket', { what: 'component-cleanup' })).toMatchObject({ ok: true })
  211 |   expect(freed()).toEqual([])
  212 | })
  213 | 
```