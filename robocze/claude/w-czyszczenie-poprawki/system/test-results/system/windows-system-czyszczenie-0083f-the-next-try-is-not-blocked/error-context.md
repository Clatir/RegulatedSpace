# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie.spec.ts >> a Disk Cleanup that needs too long is left to work, and it is said so; the next try is not blocked
- Location: tests\windows\system-czyszczenie.spec.ts:175:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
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
  163 |     let text = ''
  164 |     p.stdout.on('data', (d: Buffer) => {
  165 |       text += d.toString()
  166 |       if (/gotowe/.test(text)) ready()
  167 |       const pid = Number(/pid (\d+)/.exec(text)?.[1])
  168 |       if (pid) done({ pid, go: () => void ps(`${type}; [N.P]::NtResumeProcess((Get-Process -Id ${pid}).Handle)`) })
  169 |     })
  170 |     p.on('exit', () => failed(new Error(`Disk Cleanup did not start: ${text}`)))
  171 |   })
  172 | }
  173 | let ready = (): void => undefined
  174 | 
  175 | test('a Disk Cleanup that needs too long is left to work, and it is said so; the next try is not blocked', async () => {
  176 |   test.setTimeout(6 * 60_000)
  177 |   expect(cleaners()).toBe('')
  178 |   oldWindows()
  179 |   const listening = new Promise<void>((r) => (ready = r))
  180 |   const frozen = freezeNext()
  181 |   await listening
  182 |   const { done, freed } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 10 })
  183 |   const { pid, go } = await frozen
  184 |   try {
  185 |     expect(done).toMatchObject({ ok: false, code: 'trwa', error: expect.stringContaining('nadal sprząta w tle') })
  186 |     // It is not known yet how much was won, nobody ended the tool, and the selection is gone from the registry all the same.
  187 |     expect(freed).toBeUndefined()
  188 |     expect(existsSync(OLD)).toBe(true)
  189 |     expect(cleaners()).toBe(String(pid))
  190 |     expect(selected()).toBe('0')
  191 |     const again = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 120 })
> 192 |     expect(again.done).toMatchObject({ ok: true })
      |                        ^ Error: expect(received).toMatchObject(expected)
  193 |     expect(existsSync(OLD)).toBe(false)
  194 |   } finally {
  195 |     go()
  196 |     await sleep(3000)
  197 |     console.log(`po wznowieniu: cleanmgr ${cleaners()}, Windows.old ${existsSync(OLD)}`)
  198 |     ps(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`)
  199 |     console.log(adminLog())
  200 |     rmSync(OLD, { recursive: true, force: true })
  201 |   }
  202 | })
  203 | const adminLog = (): string => readFileSync(`${REAL.data}\\log\\admin.log`, 'utf8').split('\n').slice(-12).join('\n')
  204 | 
  205 | test('the previous Windows goes through the tool of Windows, which closes by itself', async () => {
  206 |   test.setTimeout(4 * 60_000)
  207 |   oldWindows()
  208 |   // As a run that was cut off by a power failure leaves it: it must neither block the next one nor add to it.
  209 |   ps(`foreach ($n in 'Previous Installations', 'Temporary Files') { Set-ItemProperty -LiteralPath "${CACHES}\\$n" -Name StateFlags7413 -Value 2 -Type DWord }`)
  210 |   expect(selected()).toBe('2')
  211 |   try {
  212 |     const { done } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 120 })
  213 |     expect(done).toMatchObject({ ok: true })
  214 |     expect(existsSync(OLD)).toBe(false)
  215 |     // The selection made for this one run is gone from the registry, and so is the old one.
  216 |     expect(selected()).toBe('0')
  217 |     expect(cleaners()).toBe('')
  218 |     // Not ended by rs-admin: the tool said itself that it was done.
  219 |     expect(adminLog()).toMatch(/cleanmgr\.exe: kod 0 po \d+ s/)
  220 |   } finally {
  221 |     console.log(adminLog())
  222 |     rmSync(OLD, { recursive: true, force: true })
  223 |   }
  224 | })
  225 | 
  226 | test('things from the places of the catalog in the Windows folder go to the quarantine and come back', async () => {
  227 |   const places = ['C:\\Windows\\Temp', 'C:\\Windows\\SoftwareDistribution\\Download', 'C:\\Windows\\Logs\\DISM', 'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue']
  228 |   const things = places.map((p) => `${p}\\rs-próba`)
  229 |   for (const t of things) {
  230 |     mkdirSync(t, { recursive: true })
  231 |     writeFileSync(`${t}\\plik.txt`, t)
  232 |   }
  233 |   const { items } = (await agent.ask('files.measure', { paths: things })) as unknown as { items: { path: string; record: number; seq: number; bytes: number; files: number; stamp: string; newest: number; error?: string }[] }
  234 |   expect(items.map((i) => i.error)).toEqual(things.map(() => undefined))
  235 |   for (const i of items) expect(Math.abs(i.newest - Date.now())).toBeLessThan(120_000)
  236 |   const put = await agent.service('q.put', { items: items.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, stamp })), reason: 'Test', keep: [] })
  237 |   const results = put.results as { id?: string; error?: string }[]
  238 |   expect(results.map((r) => r.error)).toEqual(things.map(() => undefined))
  239 |   for (const t of things) expect(existsSync(t)).toBe(false)
  240 |   expect((await agent.service('q.restore', { ids: results.map((r) => r.id) })).results).toEqual(things.map((path, i) => ({ id: results[i]!.id, path })))
  241 |   for (const t of things) {
  242 |     expect(readFileSync(`${t}\\plik.txt`, 'utf8')).toBe(t)
  243 |     rmSync(t, { recursive: true })
  244 |   }
  245 |   const beside = 'C:\\Windows\\Logs\\rs-próba.txt'
  246 |   writeFileSync(beside, 'x')
  247 |   expect((await agent.ask('files.measure', { paths: [beside, 'C:\\Windows\\Temp'] })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  248 |   rmSync(beside)
  249 | })
  250 | 
  251 | test('the store of components is cleaned by DISM', async () => {
  252 |   const { done, freed } = await clean('component-cleanup', { waitSeconds: 540 })
  253 |   expect(done, JSON.stringify(done)).toMatchObject({ ok: true })
  254 |   if (freed !== undefined) expect(freed).toBeGreaterThanOrEqual(0)
  255 | })
  256 | 
  257 | test('a result nobody asked about does not stay', async () => {
  258 |   const freed = (): string[] => readdirSync(`${REAL.data}\\tickets`).filter((n) => n.endsWith('.freed'))
  259 |   expect(freed()).toEqual([])
  260 |   const file = `${REAL.data}\\tickets\\${'0'.repeat(32)}.freed`
  261 |   writeFileSync(file, '1')
  262 |   expect(await agent.service('clean.ticket', { what: 'component-cleanup', waitSeconds: 60 })).toMatchObject({ ok: true })
  263 |   expect(freed()).toHaveLength(1)
  264 |   ps(`(Get-Item -LiteralPath '${file}').CreationTime = (Get-Date).AddMinutes(-11)`)
  265 |   expect(await agent.service('clean.ticket', { what: 'component-cleanup', waitSeconds: 60 })).toMatchObject({ ok: true })
  266 |   expect(freed()).toEqual([])
  267 | })
  268 | 
```