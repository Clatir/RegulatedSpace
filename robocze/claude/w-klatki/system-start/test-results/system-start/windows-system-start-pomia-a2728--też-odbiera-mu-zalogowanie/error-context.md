# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-start.spec.ts >> pomiar startu: zegar przestawiony po zalogowaniu, ale przed pomiarem, też odbiera mu zalogowanie
- Location: tests\windows\system-start.spec.ts:391:1

# Error details

```
Error: 2026-12-29T07:36:12.6220000Z 2026-12-29T07:36:12.6220000Z
2026-12-29T07:36:02.6245271Z 2026-12-29T07:36:12.6220000Z
2026-12-29T07:31:25.8109237Z 2026-12-29T07:31:25.8109237Z
2026-12-29T07:28:09.7612436Z 2026-12-29T07:28:10.6450000Z
2026-12-14T02:58:36.2847761Z 2026-12-14T02:58:36.2854261Z

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  297 |   expect(service(TEST).exists).toBe(false)
  298 |   expect(existsSync(TEST.data)).toBe(false)
  299 |   expect(tasks().map((t) => t.name)).toEqual([name])
  300 |   expect(taskLeft()).toBe('1')
  301 |   // Nobody remembers this one any more, and the next helper removes it as soon as it runs.
  302 |   expect(install().code).toBe(0)
  303 |   expect(taskLeft()).toBe('')
  304 |   await startService(TEST)
  305 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  306 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  307 | })
  308 | 
  309 | test('pomiar startu: zamówiony przed aktualizacją pomocnika mierzy już nowa wersja', async () => {
  310 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  311 |   const updated = install('helper-test-next')
  312 |   expect(updated.code, updated.out).toBe(0)
  313 |   const next = Agent.open('helper-test-next')
  314 |   try {
  315 |     expect(versionOf(PROGRAM)).toBe('9.9.9')
  316 |     expect(await next.service('bootrun.state')).toMatchObject({ ok: true, armed: true })
  317 |     signIn()
  318 |     const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  319 |     expect(resultOf(file!)).toMatchObject({ format: 1, gaps: [] })
  320 |     await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  321 |     expect(await next.service('bootrun.state')).toMatchObject({ ok: true, ...NONE })
  322 |   } finally {
  323 |     await next.close()
  324 |     setup('helper-test-next', 'remove')
  325 |     expect(install().code).toBe(0)
  326 |   }
  327 | })
  328 | 
  329 | test('pomiar startu: aktualizacja pomocnika go nie przerywa, a odinstalowanie zabiera zadanie', async () => {
  330 |   await begun()
  331 |   const updated = install()
  332 |   expect(updated.code, updated.out).toBe(0)
  333 |   await until('brak wyniku', () => results(), (f) => f.length === 1)
  334 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  335 |   await until('agent został', measuring, (p) => p.length === 0)
  336 | 
  337 |   // A helper from before the measurement has no such program: it says so, and an update that fails leaves it as it was.
  338 |   await stopService(TEST)
  339 |   ps(`Get-ChildItem '${TEST.programs}' -Filter 'rs-agent.exe*' | Remove-Item -Force`)
  340 |   expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Zainstaluj pomocnika jeszcze raz') as unknown })
  341 |   const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  342 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  343 |   expect(failed.code, failed.out).toBe(18)
  344 |   expect(programs()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  345 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  346 |   expect(install().code).toBe(0)
  347 |   expect(programs()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  348 | 
  349 |   // Removed while it waits, and while it measures.
  350 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  351 |   let removed = setup('helper-test', 'remove')
  352 |   expect(removed.code, removed.out).toBe(0)
  353 |   expect(existsSync(TASKS)).toBe(false)
  354 |   expect(existsSync(TEST.data)).toBe(false)
  355 |   expect(install().code).toBe(0)
  356 |   rmSync(RESULTS, { recursive: true, force: true })
  357 |   await begun()
  358 |   removed = setup('helper-test', 'remove')
  359 |   expect(removed.code, removed.out).toBe(0)
  360 |   expect(existsSync(TASKS)).toBe(false)
  361 |   expect(existsSync(TEST.programs)).toBe(false)
  362 |   expect(service(TEST).exists).toBe(false)
  363 |   expect(install().code).toBe(0)
  364 | })
  365 | 
  366 | // The last two: Windows writes down every change of its clock, and until the next start no measurement here knows its sign-in.
  367 | test('pomiar startu: zegar przestawiony w trakcie odbiera wynikowi zalogowanie, a nie resztę', async () => {
  368 |   await begun()
  369 |   // Windows' clock against its stopwatch, ms. Asked in PowerShell: Date.now() here looks at the clock once a minute.
  370 |   const clock = (): number => Number(ps(`[Math]::Round(([DateTime]::UtcNow.Ticks / 1e4) - ([Diagnostics.Stopwatch]::GetTimestamp() * 1e3 / [Diagnostics.Stopwatch]::Frequency))`))
  371 |   const before = clock()
  372 |   ps(`Set-Date -Adjust ([TimeSpan]::FromSeconds(10)) | Out-Null`)
  373 |   let moved = 0
  374 |   try {
  375 |     await until('brak wyniku', () => results(), (f) => f.length === 1)
  376 |     moved = clock() - before
  377 |     console.log(`zegar przestawiony o ${moved} ms`)
  378 |   } finally {
  379 |     const off = clock() - before
  380 |     if (Math.abs(off) > 1000) ps(`Set-Date -Adjust ([TimeSpan]::FromMilliseconds(${-off})) | Out-Null`)
  381 |   }
  382 |   expect(moved, 'Windows sam cofnął zegar, więc ten test niczego nie sprawdził').toBeGreaterThan(5000)
  383 |   const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
  384 |   expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('przestawiono zegar')] })
  385 |   expect(r.points[0]!.t).toBeLessThan(5000)
  386 |   expect(r.lengthMs).toBeGreaterThanOrEqual(20_000)
  387 |   expect(r.rows.length).toBeGreaterThan(5)
  388 |   for (const x of r.rows) expect(x.startedMs === null || (x.startedMs > 0 && x.startedMs <= r.lengthMs), JSON.stringify(x)).toBe(true)
  389 | })
  390 | 
  391 | test('pomiar startu: zegar przestawiony po zalogowaniu, ale przed pomiarem, też odbiera mu zalogowanie', async () => {
  392 |   // The test before this one has moved the clock there and back; an ordinary account reads it in the log.
  393 |   const seen = psAs(owner, `$x = Get-WinEvent -LogName System -MaxEvents 5 -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1]]"; foreach ($e in $x) { $d = @{}; ([xml]$e.ToXml()).Event.EventData.Data | % { $d[$_.Name] = $_.'#text' }; Say "$($d.OldTime) $($d.NewTime)" }`)
  394 |   console.log(seen)
  395 |   const moved = seen.split(/\r?\n/).map((l) => l.split(' ').map((t) => Date.parse(t))).map(([from, to]) => to! - from!)
  396 |   expect(moved.some((ms) => ms > 9000 && ms < 11_000), seen).toBe(true)
> 397 |   expect(moved.some((ms) => ms < -9000 && ms > -11_000), seen).toBe(true)
      |                                                                ^ Error: 2026-12-29T07:36:12.6220000Z 2026-12-29T07:36:12.6220000Z
  398 | 
  399 |   await begun()
  400 |   await until('brak wyniku', () => results(), (f) => f.length === 1)
  401 |   const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
  402 |   expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('Od startu Windowsa przestawiono zegar')] })
  403 |   expect(r.points[0]!.t).toBeLessThan(5000)
  404 | })
  405 | 
```