# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie
- Location: tests\windows\klatki.spec.ts:315:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 3

  Array [
+   "SeAssignPrimaryTokenPrivilege",
    "SeBackupPrivilege",
    "SeChangeNotifyPrivilege",
    "SeCreatePagefilePrivilege",
    "SeImpersonatePrivilege",
+   "SeIncreaseQuotaPrivilege",
    "SeRestorePrivilege",
+   "SeTcbPrivilege",
  ]
```

# Test source

```ts
  237 |   // The same question from this session has them.
  238 |   expect(await hold.ask('frames.start')).toMatchObject({ ok: true })
  239 |   expect((await frames(hold, 25_000, (rows) => rows.some((x) => x[1] === pid))).rows.map((x) => x[1])).toContain(pid)
  240 |   await hold.ask('frames.stop')
  241 |   hold.close()
  242 | })
  243 | 
  244 | test('klatki: po ciszy, po zabiciu usługi i po zabiciu PresentMona nic nie zostaje', async () => {
  245 |   let pipe = await holdService(TEST)
  246 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  247 |   await sleep(6000)
  248 |   expect(running()).toHaveLength(1)
  249 |   await nothingLeft(12_000)
  250 |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  251 | 
  252 |   // PresentMon itself ends: said with the last frames, and the service goes on.
  253 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  254 |   expect(run('taskkill.exe', ['/f', '/pid', String(running()[0]!.id)]).code).toBe(0)
  255 |   const { last } = await frames(pipe, 10_000, () => false)
  256 |   expect(last).toMatchObject({ ended: true, why: expect.stringContaining('przerwał pracę') as unknown })
  257 |   await nothingLeft(5000)
  258 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  259 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  260 | 
  261 |   // The service is killed: Windows ends the job with it, and starts the service once more to close the session. The second time
  262 |   // within the hour too.
  263 |   for (let i = 0; i < 2; i++) {
  264 |     expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  265 |     expect(running()).toHaveLength(1)
  266 |     run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  267 |     const killed = Date.now()
  268 |     await nothingLeft(12_000)
  269 |     console.log(`po awarii ${i + 1}: czysto po ${Date.now() - killed} ms`)
  270 |     expect(await pipe.gone()).toBe(true)
  271 |     pipe = await holdService(TEST)
  272 |   }
  273 |   // One that is left all the same is closed by the next recording.
  274 |   expect(run('logman.exe', ['create', 'trace', SESSION, '-p', 'Microsoft-Windows-DXGI', '-o', `${ROOT}\\sierota.etl`, '-ets']).code).toBe(0)
  275 |   expect(sessions()).toContain(SESSION)
  276 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  277 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  278 |   await nothingLeft(0)
  279 |   // Killed when nobody measures, it is not brought back.
  280 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  281 |   run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  282 |   await sleep(6000)
  283 |   expect(service(TEST).state).toBe(1)
  284 | })
  285 | 
  286 | test('klatki: podmieniony albo brakujący PresentMon nie rusza, a naprawa pomocnika go przywraca', async () => {
  287 |   const pipe = await holdService(TEST)
  288 |   const refused = { ok: false, code: 'odmowa', error: expect.stringContaining('PresentMon') as unknown }
  289 |   const good = readFileSync(INSTALLED)
  290 |   const other = Buffer.from(good)
  291 |   other[other.length - 1]! ^= 1
  292 |   writeFileSync(INSTALLED, other)
  293 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  294 |   copyFileSync(`${PROGRAMS}\\node.exe`, INSTALLED)
  295 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  296 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  297 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  298 |   expect(running()).toEqual([])
  299 |   expect(sessions()).not.toContain(SESSION)
  300 |   pipe.close()
  301 |   // The settings have to say it, with a button that mends it.
  302 |   const agent = Agent.open('helper-test')
  303 |   expect(await agent.ask('helper.status')).toMatchObject({ ok: true, state: 'ready', detail: expect.stringContaining('PresentMon') as unknown })
  304 |   const r = install()
  305 |   expect(r.code, r.out).toBe(0)
  306 |   expect(readFileSync(INSTALLED).equals(good)).toBe(true)
  307 |   expect(await agent.ask('helper.status')).toMatchObject({ ok: true, state: 'ready', detail: null })
  308 |   await agent.close()
  309 |   const again = await holdService(TEST)
  310 |   expect(await again.ask('frames.start')).toMatchObject({ ok: true })
  311 |   expect(await again.ask('frames.stop')).toMatchObject({ ok: true })
  312 |   again.close()
  313 | })
  314 | 
  315 | test('klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie', async () => {
  316 |   // The lock of an installation that failed stays; it holds nothing.
  317 |   const files = (): string[] => readdirSync(TEST.programs).filter((f) => f !== 'setup.lock').sort()
  318 |   const old = versionOf(exe('helper-test', 'rs-service'))
  319 |   await stopService(TEST)
  320 |   // As in 1.0.0; and a file of another version, as after a later update.
  321 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  322 |   const privileges = (): string[] => run('sc.exe', ['qprivs', TEST.service]).out.match(/Se\w+Privilege/g)!.sort()
  323 |   const [all, few] = [privileges(), ['SeBackupPrivilege', 'SeChangeNotifyPrivilege', 'SeCreatePagefilePrivilege', 'SeImpersonatePrivilege', 'SeRestorePrivilege']]
  324 |   expect(all).toHaveLength(8)
  325 |   expect(run('sc.exe', ['privs', TEST.service, few.join('/')]).code).toBe(0)
  326 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  327 |   expect(failed.code, failed.out).toBe(18)
  328 |   expect(files()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  329 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  330 |   // The previous service has the rights it had, not those of the one that failed.
  331 |   expect(privileges()).toEqual(few)
  332 |   // Also when it is not known any more whose the helper was.
  333 |   writeFileSync(`${TEST.data}\\config.json`, '{')
  334 |   const again = install('helper-test-next', '--test-fail', 'trial')
  335 |   expect(again.code, again.out).toBe(18)
  336 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
> 337 |   expect(privileges()).toEqual(few)
      |                        ^ Error: expect(received).toEqual(expected) // deep equality
  338 |   writeFileSync(`${TEST.programs}\\PresentMon-0.0.1-x64.exe`, 'x')
  339 |   const r = install('helper-test-next')
  340 |   expect(r.code, r.out).toBe(0)
  341 |   expect(files()).toEqual([PM, 'rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  342 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  343 |   expect(privileges()).toEqual(all)
  344 |   await startService(TEST)
  345 |   await untilState(TEST, 4)
  346 |   const removed = setup('helper-test-next', 'remove')
  347 |   expect(removed.code, removed.out).toBe(0)
  348 |   expect(existsSync(TEST.programs)).toBe(false)
  349 |   const back = install()
  350 |   expect(back.code, back.out).toBe(0)
  351 | })
  352 | 
  353 | test('klatki: nagranie ma klatki okna na wierzchu na swojej osi czasu, a całość kosztuje najwyżej 2% sześciu rdzeni', async () => {
  354 |   const agent = Agent.open('helper-test')
  355 |   const pid = await game(60, 120, 40_000, 300)
  356 |   // Who is in front, asked of Windows apart from the agent: on this machine other programs come to the front too.
  357 |   const fronts = psLater(`
  358 |     Add-Type -Namespace Rs -Name F -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr w, out int pid);'
  359 |     $seen = @{}; $t = [Diagnostics.Stopwatch]::StartNew(); $p = 0
  360 |     while ($t.ElapsedMilliseconds -lt 75000) { [Rs.F]::GetWindowThreadProcessId([Rs.F]::GetForegroundWindow(), [ref]$p) | Out-Null; $seen["$p"] += 1; Start-Sleep -Milliseconds 50 }
  361 |     ConvertTo-Json -Compress $seen`)
  362 |   await record(agent)
  363 |   expect(await cost(agent)).toBeLessThan(0.02)
  364 | 
  365 |   await sleep(12_000)
  366 |   const rec = await saved(agent, 'klatki.json')
  367 |   const rows = rec.frames!.rows
  368 |   expect(rec.frames!.why).toBe(null)
  369 |   const seen = JSON.parse(await fronts) as Record<string, number>
  370 |   const others = [...new Set(rows.map((r) => r[1]))].filter((p) => p !== pid)
  371 |   console.log(`na wierzchu: ${JSON.stringify(seen)}, okno ${pid}, inne z klatkami: ${others.map((p) => `${rec.processes[p]} (${p}), ${rows.filter((r) => r[1] === p).length} klatek`).join('; ') || 'żadne'}`)
  372 |   for (const p of others) expect(Object.keys(seen).map(Number), `${rec.processes[p]} nie był na wierzchu`).toContain(p)
  373 |   expect(rows.filter((r) => r[1] === pid).length / rows.length).toBeGreaterThan(0.9)
  374 |   expect(rec.processes[pid]).toMatch(/okno/i)
  375 |   // The last frames before the shortcut are there too.
  376 |   expect(rec.samples.at(-1)!.t - rows.at(-1)![0]).toBeLessThan(1200)
  377 |   const still = rows.filter((r) => r[1] === pid && r[2] > 250)
  378 |   expect(still).toHaveLength(1)
  379 |   const said = findStutters(rec)!
  380 |   expect(said).toMatchObject({ pid, silentMs: null, leftMs: null })
  381 |   expect(Math.abs(said.rate - 60)).toBeLessThan(5)
  382 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  383 |   await nothingLeft(5000)
  384 | 
  385 |   // Without them it is the recording it always was.
  386 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  387 |   await sleep(3000)
  388 |   expect(running()).toEqual([])
  389 |   const plain = join(ROOT, 'bez-klatek.json')
  390 |   expect(await agent.ask('rec.mark', { out: plain })).toMatchObject({ ok: true })
  391 |   expect(JSON.parse(readFileSync(plain, 'utf8'))).not.toHaveProperty('frames')
  392 |   await agent.close()
  393 | })
  394 | 
  395 | test('klatki: nagrywanie szybkiej gry też kosztuje najwyżej 2% sześciu rdzeni', async () => {
  396 |   const agent = Agent.open('helper-test')
  397 |   const pid = await game(1000, 100)
  398 |   await record(agent)
  399 |   const share = await cost(agent)
  400 |   const said = findStutters(await saved(agent, 'szybka.json'))!
  401 |   console.log(`${Math.round(said.rate)} klatek na sekundę`)
  402 |   expect(said.pid).toBe(pid)
  403 |   expect(said.rate).toBeGreaterThan(450)
  404 |   expect(share).toBeLessThan(0.02)
  405 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  406 |   await agent.close()
  407 | })
  408 | 
  409 | test('klatki: gra, która zamarła i nie odpowiada, zostaje na wierzchu, a skrót w tej chwili mówi, że obraz stoi', async () => {
  410 |   const agent = Agent.open('helper-test')
  411 |   const pid = await game(60, 60, 30_000, 12_000, 'hang')
  412 |   const began = Date.now()
  413 |   await record(agent)
  414 |   await sleep(Math.max(0, began + 36_000 - Date.now()))
  415 |   // Six seconds into it.
  416 |   const during = await saved(agent, 'zamarla.json')
  417 |   const standing = findStutters(during)!
  418 |   expect(standing).toMatchObject({ pid, silentMs: null, leftMs: null })
  419 |   expect(standing.stutters[0]).toMatchObject({ open: true })
  420 |   expect(standing.stutters[0]!.ms).toBeGreaterThan(4000)
  421 |   expect(standing.stutters[0]!.ms).toBeLessThan(during.markedAt - during.frames!.rows.at(-1)![0] + 100)
  422 |   await sleep(Math.max(0, began + 46_000 - Date.now()))
  423 |   const whole = findStutters(await saved(agent, 'ruszyla.json'))!
  424 |   expect(whole.stutters[0]).toMatchObject({ open: false })
  425 |   expect(whole.stutters[0]!.ms).toBeGreaterThan(11_500)
  426 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  427 |   await agent.close()
  428 |   for (const end = Date.now() + 30_000; !games[0]!.said().includes('ghost') && Date.now() < end; ) await sleep(500)
  429 |   console.log(`okno: ${games[0]!.said().trim().split('\n').at(-1)}`)
  430 | })
  431 | 
```