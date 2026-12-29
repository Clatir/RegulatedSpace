# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> odświeżanie monitora na próbę >> czego Windows nie ma na liście, tego nie włącza; cudza zmiana w trakcie próby zostaje
- Location: tests\windows\system-ustawienia.spec.ts:427:3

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
  335 |   await second.service('hello')
  336 |   const asked = Date.now()
  337 |   const list = told(c.id, { stall: 9000 })
  338 |   await sleep(500)
  339 |   const p = (await second.service('system.set', { what: 'plan', plan: was === BALANCED ? FAST : BALANCED })) as Did
  340 |   expect(p, JSON.stringify(p)).toMatchObject({ ok: true })
  341 |   expect(Date.now() - asked).toBeLessThan(3500)
  342 |   await second.close()
  343 |   expect(await list).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie wiadomo') as unknown })
  344 |   expect(Date.now() - asked).toBeLessThan(6500)
  345 |   // That question still hangs: no other one is put behind it.
  346 |   const again = Date.now()
  347 |   expect(await told(c.id)).toMatchObject({ trouble: expect.stringContaining('nie wiadomo') as unknown })
  348 |   expect(Date.now() - again).toBeLessThan(2000)
  349 |   await sleep(asked + 10_000 - Date.now())
  350 |   expect(await told(c.id)).not.toHaveProperty('trouble')
  351 |   await undo(p.change!.id)
  352 |   expect(plan()).toBe(was)
  353 | 
  354 |   // Pulled out: the list still opens, and says it of this one alone.
  355 |   expect(await told(c.id, { away: device.id })).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie ma teraz w komputerze') as unknown })
  356 |   expect(await told(p.change!.id, { away: device.id })).not.toHaveProperty('trouble')
  357 |   no(await ask('change.undo', { changeId: c.id, away: device.id }), 'zmienione', 'nie ma teraz w komputerze')
  358 |   await undo(c.id)
  359 |   expect(switches()).toEqual(before)
  360 | })
  361 | 
  362 | test.describe('odświeżanie monitora na próbę', () => {
  363 |   let id = '', start = { now: '', saved: '' }, hz = 0
  364 |   const small = { width: 800, height: 600 }
  365 |   const SMALL = /^800x600x/
  366 |   test.beforeAll(async () => {
  367 |     const d = (await settings()).displays![0]!
  368 |     id = d.id
  369 |     hz = d.hz!
  370 |     start = screen()
  371 |     expect(start.now).toBe(start.saved)
  372 |   })
  373 |   test.afterEach(async () => {
  374 |     expect(screen()).toEqual(start)
  375 |     // The program the trial belonged to is gone with it.
  376 |     await expect(() => expect(ps(`(Get-CimInstance Win32_Process -Filter "Name='rs-agent.exe'" | ? CommandLine -match 'display-trial' | Measure-Object).Count`)).toBe('0')).toPass({ timeout: 5000 })
  377 |   })
  378 |   const attempt = (a: Agent, more: Record<string, unknown> = small): Promise<Line> => a.ask('display.try', { display: id, hz, ...more })
  379 | 
  380 |   test('Nowe odświeżanie monitora bez potwierdzenia wraca samo po 15 s', async () => {
  381 |     const from = Date.now()
  382 |     const r = await attempt(agent)
  383 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, display: id, hz, before: hz })
  384 |     expect(Math.abs((r.until as number) - from - 15_000)).toBeLessThan(3000)
  385 |     // Tried, and not saved.
  386 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: start.saved })
  387 |     no(await attempt(agent), 'zajete', 'Trwa już próba')
  388 |     await sleep((r.until as number) - Date.now() - 2000)
  389 |     expect(screen().now).toMatch(SMALL)
  390 |     await sleep(4000)
  391 |     expect(screen()).toEqual(start)
  392 |     no(await agent.ask('display.keep'), 'brak', '15 sekund')
  393 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  394 |   })
  395 | 
  396 |   test('wraca także po zamknięciu okna, po pożegnaniu i po nagłym końcu pomocnika', async () => {
  397 |     for (const end of ['koniec wejścia', 'quit', 'zabity'] as const) {
  398 |       const a = Agent.open('helper-test')
  399 |       expect(await attempt(a), end).toMatchObject({ ok: true })
  400 |       expect(screen().now, end).toMatch(SMALL)
  401 |       const from = Date.now()
  402 |       if (end === 'quit') a.child.stdin!.write('{"id":99,"cmd":"quit"}\n')
  403 |       if (end === 'zabity') a.child.kill()
  404 |       else if (end === 'koniec wejścia') a.child.stdin!.end()
  405 |       await expect(() => expect(a.child.exitCode ?? a.child.signalCode).not.toBeNull()).toPass({ timeout: 5000, intervals: [50] })
  406 |       console.log(`${end}: pomocnik skończył po ${Date.now() - from} ms`)
  407 |       await expect(() => expect(screen(), end).toEqual(start)).toPass({ timeout: 3000, intervals: [100] })
  408 |     }
  409 |   })
  410 | 
  411 |   test('„Przywróć” od razu, „Zostaw” na stałe, a „Cofnij” tylko z tego, co zostawiono', async () => {
  412 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  413 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  414 |     expect(screen()).toEqual(start)
  415 | 
  416 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  417 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true, display: id, before: hz, after: hz })
  418 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: expect.stringMatching(SMALL) as unknown })
  419 |     no(await agent.ask('display.set', { display: id, hz, from: hz + 2, width: 1024, height: 768 }), 'zmienione', 'ktoś inny')
  420 |     const [, width, height] = /^(\d+)x(\d+)/.exec(start.now)!.map(Number)
  421 |     // 59.94 Hz is 59 once and 60 another time: that is no change by somebody else.
  422 |     expect(await agent.ask('display.set', { display: id, hz, from: hz + 1, width, height })).toMatchObject({ ok: true })
  423 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true })
  424 |     expect(screen()).toEqual(start)
  425 |   })
  426 | 
  427 |   test('czego Windows nie ma na liście, tego nie włącza; cudza zmiana w trakcie próby zostaje', async () => {
  428 |     no(await agent.ask('display.try', { display: id, hz }), 'odmowa', 'już')
  429 |     no(await agent.ask('display.try', { display: id, hz: 9999 }), 'odmowa', 'nie ma dla tego monitora')
  430 |     no(await agent.ask('display.try', { display: id, hz: 'dużo' }), 'argument', 'Nieprawidłowe')
  431 |     no(await agent.ask('display.try', { display: '\\\\.\\DISPLAY77', hz }), 'brak', 'Nie ma teraz takiego monitora')
  432 |     no(await agent.ask('display.try', { display: id, hz, width: 801, height: 601 }), 'odmowa', 'nie przyjmie')
  433 |     expect(screen()).toEqual(start)
  434 | 
> 435 |     expect(await attempt(agent)).toMatchObject({ ok: true })
      |                                  ^ Error: expect(received).toMatchObject(expected)
  436 |     expect(run(SCREEN, ['1280', '720']).code).toBe(0)
  437 |     no(await agent.ask('display.keep'), 'zmienione', 'ktoś inny')
  438 |     expect(screen().now).toMatch(/^1280x720x/)
  439 |     // Not „the old one is back”: it is not.
  440 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  441 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  442 |     expect(run(SCREEN, [w!, h!]).code).toBe(0)
  443 |     no(await agent.ask('display.drop'), 'zmienione', 'ktoś inny')
  444 |   })
  445 | 
  446 |   test('ekran należy do kogo innego: po 15 s poprzedni obraz i tak wraca, a gdy Windows nie pozwala, to zaraz potem', async () => {
  447 |     const r = await attempt(agent)
  448 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  449 |     const other = elsewhere(20_000)
  450 |     await sleep(1000)
  451 |     expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
  452 |     await sleep((r.until as number) - Date.now() + 2500)
  453 |     expect(screen()).toEqual(start)
  454 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  455 |     expect(await other).toBe(0)
  456 | 
  457 |     // Somebody's picture that was never saved: the end of a program does not bring that one back, and no program may until then.
  458 |     expect(run(SCREEN, ['1280', '720']).code).toBe(0)
  459 |     const before = screen()
  460 |     const again = await attempt(agent)
  461 |     expect(again, JSON.stringify(again)).toMatchObject({ ok: true })
  462 |     const longer = elsewhere(20_000)
  463 |     await sleep((again.until as number) - Date.now() + 2000)
  464 |     expect(screen().now).not.toBe(before.now)
  465 |     no(await agent.ask('display.drop'), 'blad', 'próbuje dalej')
  466 |     no(await attempt(agent), 'zajete', 'próbuje dalej')
  467 |     expect(await longer).toBe(0)
  468 |     await expect(() => expect(screen()).toEqual(before)).toPass({ timeout: 4000, intervals: [200] })
  469 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  470 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  471 |     expect(run(SCREEN, [w!, h!]).code).toBe(0)
  472 |   })
  473 | 
  474 |   // The last of all: nobody here can unlock it.
  475 |   test('zablokowany ekran: poprzedni obraz wraca po 15 s', async () => {
  476 |     const r = await attempt(agent)
  477 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  478 |     expect(run(SCREEN, ['lock']).code).toBe(0)
  479 |     await sleep(2000)
  480 |     expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
  481 |     expect(screen().now).toMatch(SMALL)
  482 |     await sleep((r.until as number) - Date.now() + 2500)
  483 |     expect(screen()).toEqual(start)
  484 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  485 |   })
  486 | })
  487 | 
```