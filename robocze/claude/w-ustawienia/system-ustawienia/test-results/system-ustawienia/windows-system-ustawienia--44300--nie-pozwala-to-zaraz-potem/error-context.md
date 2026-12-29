# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> odświeżanie monitora na próbę >> ekran należy do kogo innego: po 15 s poprzedni obraz i tak wraca, a gdy Windows nie pozwala, to zaraz potem
- Location: tests\windows\system-ustawienia.spec.ts:450:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
-   "now": "1024x768x32@64 0,0 0",
+   "now": "800x600x32@64 0,0 0",
    "saved": "1024x768x32@64 0,0 0",
  }
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
-   "now": "1024x768x32@64 0,0 0",
+   "now": "800x600x32@64 0,0 0",
    "saved": "1024x768x32@64 0,0 0",
  }
```

# Test source

```ts
  278 |     expect(await told(d.id)).toMatchObject({ state: 'active', trouble: expect.stringContaining('Kliknij „Cofnij” jeszcze raz') as unknown })
  279 |     expect(stood()).toBe('1 2 0 0')
  280 |     await undo(d.id)
  281 |     expect(stood()).toBe('1 1 0 0')
  282 |     expect((await told(d.id)).state).toBe('undone')
  283 | 
  284 |     // Broken off at the same place by the end of the service: its next start does the rest.
  285 |     const e = await set({ what: 'hibernation', on: false })
  286 |     await cut('change.undo', { changeId: e.id }, 'undo-journal')
  287 |     stand('1 2 0 0')
  288 |     expect((await told(e.id)).state).toBe('undone')
  289 |     expect(stood()).toBe('1 1 0 0')
  290 |   } finally {
  291 |     rmSync(STAND)
  292 |   }
  293 | })
  294 | 
  295 | test('urządzenie: zmienia się tylko wskazane, „Cofnij” przywraca, a odłączone to nie błąd listy', async () => {
  296 |   const before = switches()
  297 |   const list = (await settings()).wake!
  298 |   console.log(JSON.stringify(list))
  299 |   expect(Object.fromEntries(list.map((d) => [d.id.toUpperCase(), d.armed]))).toEqual(before)
  300 |   no(await ask('system.set', { what: 'wake', device: 'USB\\VID_0000&PID_0000\\1', on: false }), 'brak', 'Nie ma teraz takiego urządzenia')
  301 |   no(await ask('system.set', { what: 'wake', device: list[0]?.id ?? 'x', on: true }), 'argument', 'tylko wyłączyć')
  302 |   const armed = list.filter((d) => d.armed)
  303 |   if (!armed.length) console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zmiana urządzenia zostaje do odbioru')
  304 |   for (const d of armed) {
  305 |     const r = await ask('system.set', { what: 'wake', device: d.id, on: false })
  306 |     if (!r.ok) {
  307 |       console.log(`${d.name}: sterownik nie przyjął zmiany: ${r.error}`)
  308 |       expect(r.error).toMatch(sentence)
  309 |       expect(switches()).toEqual(before)
  310 |       continue
  311 |     }
  312 |     expect(r.change).toMatchObject({ what: 'wake', target: `wake:${d.id}`, name: d.name, state: 'active' })
  313 |     expect(switches()).toEqual({ ...before, [d.id.toUpperCase()]: false })
  314 |     await undo(r.change!.id)
  315 |     expect(switches()).toEqual(before)
  316 |   }
  317 | })
  318 | 
  319 | test('Windows milczy o urządzeniach: po kilku sekundach „nie wiadomo”, nikt inny nie czeka; urządzenia z dziennika już nie ma', async () => {
  320 |   const before = switches(), was = plan()
  321 |   const device = (await settings()).wake!.find((d) => d.armed)
  322 |   if (!device) {
  323 |     console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
  324 |     return
  325 |   }
  326 |   // The change itself waits for Windows outside the thread of the one who asked, so other questions are answered meanwhile.
  327 |   const change = ask('system.set', { what: 'wake', device: device.id, on: false, stall: 1500 })
  328 |   const from = Date.now()
  329 |   expect(await ask('hello')).toMatchObject({ ok: true })
  330 |   expect(Date.now() - from).toBeLessThan(1200)
  331 |   const c = (await change).change!
  332 |   expect(c).toMatchObject({ what: 'wake', state: 'active' })
  333 | 
  334 |   const second = Agent.open('helper-test')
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
  374 |     const found = screen()
  375 |     // What a failed test has left is not the next one's failure too. Another desktop may be on the screen for a while yet.
  376 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  377 |     if (found.now !== start.now) await expect(() => expect(run(SCREEN, [w!, h!]).code).toBe(0)).toPass({ timeout: 25_000, intervals: [500] })
> 378 |     expect(found).toEqual(start)
      |                   ^ Error: expect(received).toEqual(expected) // deep equality
  379 |     // The program the trial belonged to is gone with it.
  380 |     await expect(() => expect(ps(`(Get-CimInstance Win32_Process -Filter "Name='rs-agent.exe'" | ? CommandLine -match 'display-trial' | Measure-Object).Count`)).toBe('0')).toPass({ timeout: 5000 })
  381 |   })
  382 |   const attempt = (a: Agent, more: Record<string, unknown> = small): Promise<Line> => a.ask('display.try', { display: id, hz, ...more })
  383 | 
  384 |   test('Nowe odświeżanie monitora bez potwierdzenia wraca samo po 15 s', async () => {
  385 |     const from = Date.now()
  386 |     const r = await attempt(agent)
  387 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, display: id, hz, before: hz })
  388 |     expect(Math.abs((r.until as number) - from - 15_000)).toBeLessThan(3000)
  389 |     // Tried, and not saved.
  390 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: start.saved })
  391 |     no(await attempt(agent), 'zajete', 'Trwa już próba')
  392 |     await sleep((r.until as number) - Date.now() - 2000)
  393 |     expect(screen().now).toMatch(SMALL)
  394 |     await sleep(4000)
  395 |     expect(screen()).toEqual(start)
  396 |     no(await agent.ask('display.keep'), 'brak', '15 sekund')
  397 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  398 |   })
  399 | 
  400 |   test('wraca także po zamknięciu okna, po pożegnaniu i po nagłym końcu pomocnika', async () => {
  401 |     for (const end of ['koniec wejścia', 'quit', 'zabity'] as const) {
  402 |       const a = Agent.open('helper-test')
  403 |       expect(await attempt(a), end).toMatchObject({ ok: true })
  404 |       expect(screen().now, end).toMatch(SMALL)
  405 |       const from = Date.now()
  406 |       if (end === 'quit') a.child.stdin!.write('{"id":99,"cmd":"quit"}\n')
  407 |       if (end === 'zabity') a.child.kill()
  408 |       else if (end === 'koniec wejścia') a.child.stdin!.end()
  409 |       await expect(() => expect(a.child.exitCode ?? a.child.signalCode).not.toBeNull()).toPass({ timeout: 5000, intervals: [50] })
  410 |       console.log(`${end}: pomocnik skończył po ${Date.now() - from} ms`)
  411 |       await expect(() => expect(screen(), end).toEqual(start)).toPass({ timeout: 3000, intervals: [100] })
  412 |     }
  413 |   })
  414 | 
  415 |   test('„Przywróć” od razu, „Zostaw” na stałe, a „Cofnij” tylko z tego, co zostawiono', async () => {
  416 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  417 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  418 |     expect(screen()).toEqual(start)
  419 | 
  420 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  421 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true, display: id, before: hz, after: hz })
  422 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: expect.stringMatching(SMALL) as unknown })
  423 |     no(await agent.ask('display.set', { display: id, hz, from: hz + 2, width: 1024, height: 768 }), 'zmienione', 'ktoś inny')
  424 |     const [, width, height] = /^(\d+)x(\d+)/.exec(start.now)!.map(Number)
  425 |     // 59.94 Hz is 59 once and 60 another time: that is no change by somebody else.
  426 |     expect(await agent.ask('display.set', { display: id, hz, from: hz + 1, width, height })).toMatchObject({ ok: true })
  427 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true })
  428 |     expect(screen()).toEqual(start)
  429 |   })
  430 | 
  431 |   test('czego Windows nie ma na liście, tego nie włącza; cudza zmiana w trakcie próby zostaje', async () => {
  432 |     no(await agent.ask('display.try', { display: id, hz }), 'odmowa', 'już')
  433 |     no(await agent.ask('display.try', { display: id, hz: 9999 }), 'odmowa', 'nie ma dla tego monitora')
  434 |     no(await agent.ask('display.try', { display: id, hz: 'dużo' }), 'argument', 'Nieprawidłowe')
  435 |     no(await agent.ask('display.try', { display: '\\\\.\\DISPLAY77', hz }), 'brak', 'Nie ma teraz takiego monitora')
  436 |     no(await agent.ask('display.try', { display: id, hz, width: 801, height: 601 }), 'odmowa', 'nie przyjmie')
  437 |     expect(screen()).toEqual(start)
  438 | 
  439 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  440 |     expect(run(SCREEN, ['1280', '720']).code).toBe(0)
  441 |     no(await agent.ask('display.keep'), 'zmienione', 'ktoś inny')
  442 |     expect(screen().now).toMatch(/^1280x720x/)
  443 |     // Not „the old one is back”: it is not.
  444 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  445 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  446 |     expect(run(SCREEN, [w!, h!]).code).toBe(0)
  447 |     no(await agent.ask('display.drop'), 'zmienione', 'ktoś inny')
  448 |   })
  449 | 
  450 |   test('ekran należy do kogo innego: po 15 s poprzedni obraz i tak wraca, a gdy Windows nie pozwala, to zaraz potem', async () => {
  451 |     const r = await attempt(agent)
  452 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  453 |     const other = elsewhere(20_000)
  454 |     await sleep(1000)
  455 |     expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
  456 |     await sleep((r.until as number) - Date.now() + 2500)
  457 |     expect(screen()).toEqual(start)
  458 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  459 |     expect(await other).toBe(0)
  460 | 
  461 |     // Somebody's picture that was never saved: the end of a program does not bring that one back, and no program may until then.
  462 |     expect(run(SCREEN, ['1280', '720']).code).toBe(0)
  463 |     const before = screen()
  464 |     const again = await attempt(agent)
  465 |     expect(again, JSON.stringify(again)).toMatchObject({ ok: true })
  466 |     const longer = elsewhere(20_000)
  467 |     await sleep((again.until as number) - Date.now() + 2000)
  468 |     expect(screen().now).not.toBe(before.now)
  469 |     no(await agent.ask('display.drop'), 'blad', 'próbuje dalej')
  470 |     no(await attempt(agent), 'zajete', 'próbuje dalej')
  471 |     expect(await longer).toBe(0)
  472 |     await expect(() => expect(screen()).toEqual(before)).toPass({ timeout: 4000, intervals: [200] })
  473 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  474 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  475 |     expect(run(SCREEN, [w!, h!]).code).toBe(0)
  476 |   })
  477 | 
  478 |   // The last of all: nobody here can unlock it.
```