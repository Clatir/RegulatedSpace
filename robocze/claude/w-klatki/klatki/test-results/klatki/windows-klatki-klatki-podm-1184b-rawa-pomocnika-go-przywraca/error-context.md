# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: podmieniony albo brakujący PresentMon nie rusza, a naprawa pomocnika go przywraca
- Location: tests\windows\klatki.spec.ts:278:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "detail": StringContaining "PresentMon",
+   "detail": null,
    "ok": true,
    "state": "ready",
  }
```

# Test source

```ts
  195 |   // The place is free again, also when the one who measured simply goes away.
  196 |   expect(await other.ask('frames.start')).toMatchObject({ ok: true })
  197 |   expect(running()).toHaveLength(1)
  198 |   other.close()
  199 |   await nothingLeft(10_000)
  200 |   pipe.close()
  201 | })
  202 | 
  203 | test('klatki: program z innej sesji Windowsa nie dostaje klatek tej', async () => {
  204 |   const pid = await game(60, 200)
  205 |   const out = `${ROOT}\\sesja0.json`
  206 |   writeFileSync(`${ROOT}\\sesja0.cjs`, `
  207 |     const { connect } = require('node:net'), lines = require('node:readline'), fs = require('node:fs')
  208 |     const s = connect('\\\\\\\\.\\\\pipe\\\\${TEST.pipe}'); let id = 0; const wait = {}, rows = []
  209 |     lines.createInterface({ input: s }).on('line', (l) => { const r = JSON.parse(l); wait[r.re]?.(r) })
  210 |     const ask = (cmd, a) => new Promise((r) => { wait[++id] = r; s.write(JSON.stringify({ ...a, cmd, id }) + '\\n') })
  211 |     s.on('connect', async () => {
  212 |       const start = await ask('frames.start'); let from = 0
  213 |       for (let i = 0; i < 40; i++) { const r = await ask('frames.take', { from }); from = r.next; rows.push(...(r.rows ?? [])); await new Promise((d) => setTimeout(d, 500)) }
  214 |       fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ start, rows })); s.end()
  215 |     })
  216 |     s.on('error', (e) => fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ error: String(e) })))`)
  217 |   const hold = await holdService(TEST)
  218 |   ps(`Register-ScheduledTask -TaskName RsSesja0 -Action (New-ScheduledTaskAction -Execute '${PROGRAMS}\\node.exe' -Argument '${ROOT}\\sesja0.cjs') -Principal (New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U) -Force | Out-Null; Start-ScheduledTask RsSesja0`)
  219 |   for (const end = Date.now() + 60_000; !existsSync(out) && Date.now() < end; ) await sleep(500)
  220 |   ps('Unregister-ScheduledTask RsSesja0 -Confirm:$false')
  221 |   const r = JSON.parse(readFileSync(out, 'utf8')) as { start: Line; rows: Row[]; error?: string }
  222 |   expect(r).toMatchObject({ start: { ok: true } })
  223 |   // Everything that shows frames on this machine is in the other session.
  224 |   expect(r.rows).toEqual([])
  225 |   await nothingLeft(10_000)
  226 |   // They were there: PresentMon saw them all the time, and the service kept them for itself.
  227 |   const [, all, own] = /klatki: koniec, odebrane (\d+), z tej sesji Windowsa (\d+)/.exec(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8').split(/\r?\n/).findLast((l) => l.includes('klatki: koniec'))!)!
  228 |   console.log(`odebrane ${all}, z sesji 0: ${own}`)
  229 |   expect(Number(all)).toBeGreaterThan(300)
  230 |   expect(Number(own)).toBe(0)
  231 |   // The same question from this session has them.
  232 |   expect(await hold.ask('frames.start')).toMatchObject({ ok: true })
  233 |   expect((await frames(hold, 25_000, (rows) => rows.some((x) => x[1] === pid))).rows.map((x) => x[1])).toContain(pid)
  234 |   await hold.ask('frames.stop')
  235 |   hold.close()
  236 | })
  237 | 
  238 | test('klatki: po ciszy, po zabiciu usługi i po zabiciu PresentMona nic nie zostaje', async () => {
  239 |   let pipe = await holdService(TEST)
  240 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  241 |   await sleep(6000)
  242 |   expect(running()).toHaveLength(1)
  243 |   await nothingLeft(12_000)
  244 |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  245 | 
  246 |   // PresentMon itself ends: said with the last frames, and the service goes on.
  247 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  248 |   expect(run('taskkill.exe', ['/f', '/pid', String(running()[0]!.id)]).code).toBe(0)
  249 |   const { last } = await frames(pipe, 10_000, () => false)
  250 |   expect(last).toMatchObject({ ended: true, why: expect.stringContaining('przerwał pracę') as unknown })
  251 |   await nothingLeft(5000)
  252 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  253 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  254 | 
  255 |   // The service is killed: Windows ends the job with it, and starts the service once more to close the session. The second time
  256 |   // within the hour too.
  257 |   for (let i = 0; i < 2; i++) {
  258 |     expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  259 |     expect(running()).toHaveLength(1)
  260 |     run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  261 |     await nothingLeft(30_000)
  262 |     expect(await pipe.gone()).toBe(true)
  263 |     pipe = await holdService(TEST)
  264 |   }
  265 |   // One that is left all the same is closed by the next recording.
  266 |   expect(run('logman.exe', ['create', 'trace', SESSION, '-p', 'Microsoft-Windows-DXGI', '-o', `${ROOT}\\sierota.etl`, '-ets']).code).toBe(0)
  267 |   expect(sessions()).toContain(SESSION)
  268 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  269 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  270 |   await nothingLeft(0)
  271 |   // Killed when nobody measures, it is not brought back.
  272 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  273 |   run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  274 |   await sleep(6000)
  275 |   expect(service(TEST).state).toBe(1)
  276 | })
  277 | 
  278 | test('klatki: podmieniony albo brakujący PresentMon nie rusza, a naprawa pomocnika go przywraca', async () => {
  279 |   const pipe = await holdService(TEST)
  280 |   const refused = { ok: false, code: 'odmowa', error: expect.stringContaining('PresentMon') as unknown }
  281 |   const good = readFileSync(INSTALLED)
  282 |   const other = Buffer.from(good)
  283 |   other[other.length - 1]! ^= 1
  284 |   writeFileSync(INSTALLED, other)
  285 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  286 |   copyFileSync(`${PROGRAMS}\\node.exe`, INSTALLED)
  287 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  288 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  289 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  290 |   expect(running()).toEqual([])
  291 |   expect(sessions()).not.toContain(SESSION)
  292 |   pipe.close()
  293 |   // The settings have to say it, with a button that mends it.
  294 |   const agent = Agent.open('helper-test')
> 295 |   expect(await agent.ask('helper.status')).toMatchObject({ ok: true, state: 'ready', detail: expect.stringContaining('PresentMon') as unknown })
      |                                            ^ Error: expect(received).toMatchObject(expected)
  296 |   const r = install()
  297 |   expect(r.code, r.out).toBe(0)
  298 |   expect(readFileSync(INSTALLED).equals(good)).toBe(true)
  299 |   expect(await agent.ask('helper.status')).toMatchObject({ ok: true, state: 'ready', detail: null })
  300 |   await agent.close()
  301 |   const again = await holdService(TEST)
  302 |   expect(await again.ask('frames.start')).toMatchObject({ ok: true })
  303 |   expect(await again.ask('frames.stop')).toMatchObject({ ok: true })
  304 |   again.close()
  305 | })
  306 | 
  307 | test('klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie', async () => {
  308 |   // The lock of an installation that failed stays; it holds nothing.
  309 |   const files = (): string[] => readdirSync(TEST.programs).filter((f) => f !== 'setup.lock').sort()
  310 |   const old = versionOf(exe('helper-test', 'rs-service'))
  311 |   await stopService(TEST)
  312 |   // As in 1.0.0; and a file of another version, as after a later update.
  313 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  314 |   const privileges = (): string[] => run('sc.exe', ['qprivs', TEST.service]).out.match(/Se\w+Privilege/g)!.sort()
  315 |   const [all, few] = [privileges(), ['SeBackupPrivilege', 'SeChangeNotifyPrivilege', 'SeCreatePagefilePrivilege', 'SeImpersonatePrivilege', 'SeRestorePrivilege']]
  316 |   expect(all).toHaveLength(8)
  317 |   expect(run('sc.exe', ['privs', TEST.service, few.join('/')]).code).toBe(0)
  318 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  319 |   expect(failed.code, failed.out).toBe(18)
  320 |   expect(files()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  321 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  322 |   // The previous service has the rights it had, not those of the one that failed.
  323 |   expect(privileges()).toEqual(few)
  324 |   writeFileSync(`${TEST.programs}\\PresentMon-0.0.1-x64.exe`, 'x')
  325 |   const r = install('helper-test-next')
  326 |   expect(r.code, r.out).toBe(0)
  327 |   expect(files()).toEqual([PM, 'rs-admin.exe', 'rs-service.exe'])
  328 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  329 |   expect(privileges()).toEqual(all)
  330 |   await startService(TEST)
  331 |   await untilState(TEST, 4)
  332 |   const removed = setup('helper-test-next', 'remove')
  333 |   expect(removed.code, removed.out).toBe(0)
  334 |   expect(existsSync(TEST.programs)).toBe(false)
  335 |   const back = install()
  336 |   expect(back.code, back.out).toBe(0)
  337 | })
  338 | 
  339 | test('klatki: nagranie ma klatki okna na wierzchu na swojej osi czasu, a całość kosztuje najwyżej 2% sześciu rdzeni', async () => {
  340 |   const agent = Agent.open('helper-test')
  341 |   const pid = await game(60, 120, 40_000, 300)
  342 |   // Who is in front, asked of Windows apart from the agent: on this machine other programs come to the front too.
  343 |   const fronts = psLater(`
  344 |     Add-Type -Namespace Rs -Name F -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr w, out int pid);'
  345 |     $seen = @{}; $t = [Diagnostics.Stopwatch]::StartNew(); $p = 0
  346 |     while ($t.ElapsedMilliseconds -lt 75000) { [Rs.F]::GetWindowThreadProcessId([Rs.F]::GetForegroundWindow(), [ref]$p) | Out-Null; $seen["$p"] += 1; Start-Sleep -Milliseconds 50 }
  347 |     ConvertTo-Json -Compress $seen`)
  348 |   await record(agent)
  349 |   expect(await cost(agent)).toBeLessThan(0.02)
  350 | 
  351 |   await sleep(12_000)
  352 |   const rec = await saved(agent, 'klatki.json')
  353 |   const rows = rec.frames!.rows
  354 |   expect(rec.frames!.why).toBe(null)
  355 |   const seen = JSON.parse(await fronts) as Record<string, number>
  356 |   const others = [...new Set(rows.map((r) => r[1]))].filter((p) => p !== pid)
  357 |   console.log(`na wierzchu: ${JSON.stringify(seen)}, okno ${pid}, inne z klatkami: ${others.map((p) => `${rec.processes[p]} (${p}), ${rows.filter((r) => r[1] === p).length} klatek`).join('; ') || 'żadne'}`)
  358 |   for (const p of others) expect(Object.keys(seen).map(Number), `${rec.processes[p]} nie był na wierzchu`).toContain(p)
  359 |   expect(rows.filter((r) => r[1] === pid).length / rows.length).toBeGreaterThan(0.9)
  360 |   expect(rec.processes[pid]).toMatch(/okno/i)
  361 |   // The last frames before the shortcut are there too.
  362 |   expect(rec.samples.at(-1)!.t - rows.at(-1)![0]).toBeLessThan(1200)
  363 |   const still = rows.filter((r) => r[1] === pid && r[2] > 250)
  364 |   expect(still).toHaveLength(1)
  365 |   const said = findStutters(rec)!
  366 |   expect(said).toMatchObject({ pid, silentMs: null, leftMs: null })
  367 |   expect(Math.abs(said.rate - 60)).toBeLessThan(5)
  368 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  369 |   await nothingLeft(5000)
  370 | 
  371 |   // Without them it is the recording it always was.
  372 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  373 |   await sleep(3000)
  374 |   expect(running()).toEqual([])
  375 |   const plain = join(ROOT, 'bez-klatek.json')
  376 |   expect(await agent.ask('rec.mark', { out: plain })).toMatchObject({ ok: true })
  377 |   expect(JSON.parse(readFileSync(plain, 'utf8'))).not.toHaveProperty('frames')
  378 |   await agent.close()
  379 | })
  380 | 
  381 | test('klatki: nagrywanie szybkiej gry też kosztuje najwyżej 2% sześciu rdzeni', async () => {
  382 |   const agent = Agent.open('helper-test')
  383 |   const pid = await game(1000, 100)
  384 |   await record(agent)
  385 |   const share = await cost(agent)
  386 |   const said = findStutters(await saved(agent, 'szybka.json'))!
  387 |   console.log(`${Math.round(said.rate)} klatek na sekundę`)
  388 |   expect(said.pid).toBe(pid)
  389 |   expect(said.rate).toBeGreaterThan(450)
  390 |   expect(share).toBeLessThan(0.02)
  391 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  392 |   await agent.close()
  393 | })
  394 | 
  395 | test('klatki: gra, która zamarła i nie odpowiada, zostaje na wierzchu, a skrót w tej chwili mówi, że obraz stoi', async () => {
```