# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie.spec.ts >> a Disk Cleanup that needs too long is left to work, and it is said so; the next try waits for it and is not blocked
- Location: tests\windows\system-czyszczenie.spec.ts:181:1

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
  106 |   expect(account).toBe(ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'))
  107 |   const bin = `C:\\$Recycle.Bin\\${account}`
  108 |   const inBin = (): string[] => (existsSync(bin) ? readdirSync(bin).filter((n) => /^\$R/i.test(n)) : [])
  109 |   const throwAway = (name: string): void => {
  110 |     writeFileSync(`${HOME}\\${name}`, Buffer.alloc(5 * 1024 * 1024, 1))
  111 |     ps(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${HOME}\\${name}', 'OnlyErrorDialogs', 'SendToRecycleBin')`)
  112 |   }
  113 |   throwAway('pierwszy.bin')
  114 |   expect(inBin()).toHaveLength(1)
  115 |   const seenAt = Date.now() + 1000
  116 |   await new Promise((r) => setTimeout(r, 1500))
  117 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: true })
  118 |   throwAway('po-skanie.bin')
  119 |   expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: false, code: 'odmowa' })
  120 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt }] })).done).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nowe rzeczy') })
  121 |   expect(inBin()).toHaveLength(2)
  122 | 
  123 |   expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })).done).toMatchObject({ ok: true })
  124 |   expect(inBin()).toEqual([])
  125 |   for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  126 |   for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
  127 | })
  128 | 
  129 | const OLD = 'C:\\Windows.old'
  130 | const CACHES = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
  131 | const selected = (): string => ps(`@(Get-ChildItem '${CACHES}' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)
  132 | const ticketFor = (seenAt: unknown, letter: unknown = 'C', waitSeconds: unknown = 60): Promise<Line> => agent.service('clean.ticket', { what: 'windows-old', letter, seenAt, waitSeconds })
  133 | const oldWindows = (): void => {
  134 |   mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
  135 |   writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
  136 | }
  137 | const cleaners = (): string => ps(`@(Get-Process cleanmgr -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ' '`)
  138 | 
  139 | test('the previous Windows is refused when it is not the one from the screen', async () => {
  140 |   const later = Date.now() + 60_000
  141 |   for (const [seenAt, letter] of [[later, null], [later, 'c'], [later, 'C:'], [undefined, 'C'], [0, 'C']]) expect(await ticketFor(seenAt, letter)).toMatchObject({ ok: false, code: 'argument' })
  142 |   for (const wait of [null, 0, 4, 3601, '60']) expect(await ticketFor(later, 'C', wait)).toMatchObject({ ok: false, code: 'argument' })
  143 |   expect(await ticketFor(later, 'D')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('tylko z dysku z Windowsem') })
  144 |   expect(await ticketFor(later)).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  145 |   const before = Date.now() - 1000
  146 |   oldWindows()
  147 |   expect(await ticketFor(before)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('po skanie') })
  148 | 
  149 |   // Disk Cleanup would take both, and the screen showed one.
  150 |   const elsewhere = 'D:\\Windows.old'
  151 |   const also = { ok: false, code: 'odmowa', error: expect.stringContaining('na dysku D:') }
  152 |   const good = await ticketFor(later)
  153 |   expect(good).toMatchObject({ ok: true, summary: expect.stringContaining('z dysku C:') })
  154 |   mkdirSync(elsewhere)
  155 |   try {
  156 |     expect(await ticketFor(later)).toMatchObject(also)
  157 |     expect(await agent.ask('admin.run', { ticketId: good.ticketId, summary: good.summary }, 60_000)).toMatchObject(also)
  158 |   } finally {
  159 |     rmSync(elsewhere, { recursive: true, force: true })
  160 |   }
  161 |   expect(existsSync(`${OLD}\\Windows\\System32\\stary.dll`)).toBe(true)
  162 | })
  163 | 
  164 | /** Freezes the next Disk Cleanup in its first moments: a Windows that needs very long. Gives back its number and a way to let it go. */
  165 | function freezeNext(): Promise<{ pid: number; go: () => void }> {
  166 |   const type = `Add-Type -Namespace N -Name P -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr p); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr p);'`
  167 |   return new Promise((done, failed) => {
  168 |     const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${type}; 'gotowe'; for ($i = 0; $i -lt 3000; $i++) { $c = Get-Process cleanmgr -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { [void][N.P]::NtSuspendProcess($c.Handle); "pid $($c.Id)"; break }; Start-Sleep -Milliseconds 20 }`], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PSModulePath: undefined } })
  169 |     let text = ''
  170 |     p.stdout.on('data', (d: Buffer) => {
  171 |       text += d.toString()
  172 |       if (/gotowe/.test(text)) ready()
  173 |       const pid = Number(/pid (\d+)/.exec(text)?.[1])
  174 |       if (pid) done({ pid, go: () => void ps(`${type}; [N.P]::NtResumeProcess((Get-Process -Id ${pid}).Handle)`) })
  175 |     })
  176 |     p.on('exit', () => failed(new Error(`Disk Cleanup did not start: ${text}`)))
  177 |   })
  178 | }
  179 | let ready = (): void => undefined
  180 | 
  181 | test('a Disk Cleanup that needs too long is left to work, and it is said so; the next try waits for it and is not blocked', async () => {
  182 |   test.setTimeout(6 * 60_000)
  183 |   expect(cleaners()).toBe('')
  184 |   oldWindows()
  185 |   const listening = new Promise<void>((r) => (ready = r))
  186 |   const frozen = freezeNext()
  187 |   await listening
  188 |   const { done, freed } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 10 })
  189 |   const { pid, go } = await frozen
  190 |   try {
  191 |     expect(done).toMatchObject({ ok: false, code: 'trwa', error: expect.stringContaining('nadal sprząta w tle') })
  192 |     // It is not known yet how much was won, nobody ended the tool, and the selection is gone from the registry all the same.
  193 |     expect(freed).toBeUndefined()
  194 |     expect(existsSync(OLD)).toBe(true)
  195 |     expect(cleaners()).toBe(String(pid))
  196 |     expect(selected()).toBe('0')
  197 |     // Windows runs one at a time: a second would end at once with 0 and the folder would stay.
  198 |     const again = { letter: 'C', seenAt: Date.now() + 10 * 60_000, waitSeconds: 120 }
  199 |     expect((await clean('windows-old', again)).done).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('już działa') })
  200 |     expect(existsSync(OLD)).toBe(true)
  201 |     go()
  202 |     await sleep(8000)
  203 |     // Its selection was gone before it looked for one, and now it waits for a message to close.
  204 |     console.log(`po wznowieniu: cleanmgr ${cleaners()}, Windows.old ${existsSync(OLD)}`)
  205 |     if (!existsSync(OLD)) oldWindows()
> 206 |     expect((await clean('windows-old', again)).done).toMatchObject({ ok: true })
      |                                                      ^ Error: expect(received).toMatchObject(expected)
  207 |     expect(existsSync(OLD)).toBe(false)
  208 |     expect(cleaners()).toBe('')
  209 |   } finally {
  210 |     ps(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`)
  211 |     console.log(adminLog())
  212 |     rmSync(OLD, { recursive: true, force: true })
  213 |   }
  214 | })
  215 | const adminLog = (): string => readFileSync(`${REAL.data}\\log\\admin.log`, 'utf8').split('\n').slice(-12).join('\n')
  216 | 
  217 | test('the previous Windows goes through the tool of Windows, which closes by itself', async () => {
  218 |   test.setTimeout(4 * 60_000)
  219 |   oldWindows()
  220 |   // As a run that was cut off by a power failure leaves it: it must neither block the next one nor add to it.
  221 |   ps(`foreach ($n in 'Previous Installations', 'Temporary Files') { Set-ItemProperty -LiteralPath "${CACHES}\\$n" -Name StateFlags7413 -Value 2 -Type DWord }`)
  222 |   expect(selected()).toBe('2')
  223 |   try {
  224 |     const { done } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 120 })
  225 |     expect(done).toMatchObject({ ok: true })
  226 |     expect(existsSync(OLD)).toBe(false)
  227 |     // The selection made for this one run is gone from the registry, and so is the old one.
  228 |     expect(selected()).toBe('0')
  229 |     expect(cleaners()).toBe('')
  230 |     // Not ended by rs-admin: the tool said itself that it was done.
  231 |     expect(adminLog()).toMatch(/cleanmgr\.exe: kod 0 po \d+ s/)
  232 |   } finally {
  233 |     console.log(adminLog())
  234 |     rmSync(OLD, { recursive: true, force: true })
  235 |   }
  236 | })
  237 | 
  238 | test('things from the places of the catalog in the Windows folder go to the quarantine and come back', async () => {
  239 |   const places = ['C:\\Windows\\Temp', 'C:\\Windows\\SoftwareDistribution\\Download', 'C:\\Windows\\Logs\\DISM', 'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue']
  240 |   const things = places.map((p) => `${p}\\rs-próba`)
  241 |   for (const t of things) {
  242 |     mkdirSync(t, { recursive: true })
  243 |     writeFileSync(`${t}\\plik.txt`, t)
  244 |   }
  245 |   const { items } = (await agent.ask('files.measure', { paths: things })) as unknown as { items: { path: string; record: number; seq: number; bytes: number; files: number; stamp: string; newest: number; error?: string }[] }
  246 |   expect(items.map((i) => i.error)).toEqual(things.map(() => undefined))
  247 |   for (const i of items) expect(Math.abs(i.newest - Date.now())).toBeLessThan(120_000)
  248 |   const put = await agent.service('q.put', { items: items.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, stamp })), reason: 'Test', keep: [] })
  249 |   const results = put.results as { id?: string; error?: string }[]
  250 |   expect(results.map((r) => r.error)).toEqual(things.map(() => undefined))
  251 |   for (const t of things) expect(existsSync(t)).toBe(false)
  252 |   expect((await agent.service('q.restore', { ids: results.map((r) => r.id) })).results).toEqual(things.map((path, i) => ({ id: results[i]!.id, path })))
  253 |   for (const t of things) {
  254 |     expect(readFileSync(`${t}\\plik.txt`, 'utf8')).toBe(t)
  255 |     rmSync(t, { recursive: true })
  256 |   }
  257 |   const beside = 'C:\\Windows\\Logs\\rs-próba.txt'
  258 |   writeFileSync(beside, 'x')
  259 |   expect((await agent.ask('files.measure', { paths: [beside, 'C:\\Windows\\Temp'] })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  260 |   rmSync(beside)
  261 | })
  262 | 
  263 | test('a database is measured with the files beside it, and what is not there is missing, not refused', async () => {
  264 |   const db = 'C:\\Windows\\Temp\\rs-próba.db'
  265 |   const set = ['', '-wal', '-shm', '-journal'].map((end) => db + end)
  266 |   for (const f of set.slice(0, 2)) writeFileSync(f, 'x')
  267 |   try {
  268 |     expect((await agent.ask('files.measure', { paths: set })).items).toMatchObject([{ path: set[0], files: 1 }, { path: set[1], files: 1 }, { path: set[2], code: 'brak' }, { path: set[3], code: 'brak' }])
  269 |     // The window asks neither for names like these beside a file of Windows itself nor for names longer than a disk can have.
  270 |     expect((await agent.ask('files.measure', { paths: ['C:\\Windows\\MEMORY.DMP-wal', `C:\\Windows\\Temp\\${'x'.repeat(250)}-journal`] })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  271 |     const many = Array.from({ length: 200 }, (_, i) => `C:\\Windows\\Temp\\rs-nie-ma-${i}.db-wal`)
  272 |     const from = Date.now()
  273 |     const { items } = (await agent.ask('files.measure', { paths: many })) as unknown as { items: { code?: string }[] }
  274 |     console.log(`200 plików, których nie ma: ${Date.now() - from} ms`)
  275 |     expect(items.every((i) => i.code === 'brak')).toBe(true)
  276 |   } finally {
  277 |     for (const f of set) rmSync(f, { force: true })
  278 |   }
  279 | })
  280 | 
  281 | test('the store of components is cleaned by DISM', async () => {
  282 |   const { done, freed } = await clean('component-cleanup', { waitSeconds: 540 })
  283 |   expect(done, JSON.stringify(done)).toMatchObject({ ok: true })
  284 |   if (freed !== undefined) expect(freed).toBeGreaterThanOrEqual(0)
  285 | })
  286 | 
  287 | test('a result nobody asked about does not stay', async () => {
  288 |   const freed = (): string[] => readdirSync(`${REAL.data}\\tickets`).filter((n) => n.endsWith('.freed'))
  289 |   expect(freed()).toEqual([])
  290 |   const file = `${REAL.data}\\tickets\\${'0'.repeat(32)}.freed`
  291 |   writeFileSync(file, '1')
  292 |   expect(await agent.service('clean.ticket', { what: 'component-cleanup', waitSeconds: 60 })).toMatchObject({ ok: true })
  293 |   expect(freed()).toHaveLength(1)
  294 |   ps(`(Get-Item -LiteralPath '${file}').CreationTime = (Get-Date).AddMinutes(-11)`)
  295 |   expect(await agent.service('clean.ticket', { what: 'component-cleanup', waitSeconds: 60 })).toMatchObject({ ok: true })
  296 |   expect(freed()).toEqual([])
  297 | })
  298 | 
```