# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> Windows za każdym razem szuka urządzeń dłużej, niż czeka lista zmian: lista i tak się ustala
- Location: tests\windows\system-ustawienia.spec.ts:435:1

# Error details

```
Error: expect(received).not.toHaveProperty(path)

Expected path: not "reading"

Received value: true
```

# Test source

```ts
  348 |     }
  349 |   } finally {
  350 |     rmSync(STAND)
  351 |   }
  352 | })
  353 | 
  354 | test('obecnego planu nie ma na liście Windowsa: odmowa, bo „Cofnij” nie miałoby do czego wrócić', async () => {
  355 |   const before = plan()
  356 |   no(await ask('system.set', { what: 'plan', plan: before === BALANCED ? FAST : BALANCED, hide: before }), 'odmowa', 'nie miałoby do czego wrócić')
  357 |   expect(plan()).toBe(before)
  358 |   expect((await newest())?.state).not.toBe('active')
  359 | })
  360 | 
  361 | test('urządzenie: zmienia się tylko wskazane, „Cofnij” przywraca, a odłączone to nie błąd listy', async () => {
  362 |   const before = switches()
  363 |   const list = (await settings()).wake!
  364 |   console.log(JSON.stringify(list))
  365 |   expect(Object.fromEntries(list.map((d) => [d.id.toUpperCase(), d.armed]))).toEqual(before)
  366 |   no(await ask('system.set', { what: 'wake', device: 'USB\\VID_0000&PID_0000\\1', on: false }), 'brak', 'Nie ma teraz takiego urządzenia')
  367 |   no(await ask('system.set', { what: 'wake', device: list[0]?.id ?? 'x', on: true }), 'argument', 'tylko wyłączyć')
  368 |   const armed = list.filter((d) => d.armed)
  369 |   if (!armed.length) console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zmiana urządzenia zostaje do odbioru')
  370 |   for (const d of armed) {
  371 |     const r = await ask('system.set', { what: 'wake', device: d.id, on: false })
  372 |     if (!r.ok) {
  373 |       console.log(`${d.name}: sterownik nie przyjął zmiany: ${r.error}`)
  374 |       expect(r.error).toMatch(sentence)
  375 |       expect(switches()).toEqual(before)
  376 |       continue
  377 |     }
  378 |     expect(r.change).toMatchObject({ what: 'wake', target: `wake:${d.id}`, name: d.name, state: 'active' })
  379 |     expect(switches()).toEqual({ ...before, [d.id.toUpperCase()]: false })
  380 |     await undo(r.change!.id)
  381 |     expect(switches()).toEqual(before)
  382 |   }
  383 | })
  384 | 
  385 | test('Windows milczy o urządzeniach: lista mówi, że jeszcze szuka, nikt inny nie czeka, a „Cofnij” się doczeka; urządzenia z dziennika już nie ma', async () => {
  386 |   const before = switches(), was = plan()
  387 |   const device = (await settings()).wake!.find((d) => d.armed)
  388 |   if (!device) {
  389 |     console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
  390 |     return
  391 |   }
  392 |   // The change itself waits for Windows outside the thread of the one who asked, so other questions are answered meanwhile.
  393 |   const change = ask('system.set', { what: 'wake', device: device.id, on: false, stall: 1500 })
  394 |   const from = Date.now()
  395 |   expect(await ask('hello')).toMatchObject({ ok: true })
  396 |   expect(Date.now() - from).toBeLessThan(1200)
  397 |   const c = (await change).change!
  398 |   expect(c).toMatchObject({ what: 'wake', state: 'active' })
  399 | 
  400 |   const second = Agent.open('helper-test')
  401 |   await second.service('hello')
  402 |   const asked = Date.now()
  403 |   const list = async (how: Record<string, unknown> = {}): Promise<Change> => ((await ask('changes.list', how)).entries as Change[]).find((x) => x.id === c.id)!
  404 |   const slow = list({ stall: 9000 })
  405 |   await sleep(300)
  406 |   const p = (await second.service('system.set', { what: 'plan', plan: was === BALANCED ? FAST : BALANCED })) as Did
  407 |   expect(p, JSON.stringify(p)).toMatchObject({ ok: true })
  408 |   expect(Date.now() - asked).toBeLessThan(3500)
  409 |   await second.close()
  410 |   const reading = { state: 'active', reading: true, trouble: expect.stringContaining('jeszcze szuka') as unknown }
  411 |   expect(await slow).toMatchObject(reading)
  412 |   expect(Date.now() - asked).toBeLessThan(3500)
  413 |   const again = Date.now()
  414 |   expect(await list()).toMatchObject(reading)
  415 |   expect(Date.now() - again).toBeLessThan(2500)
  416 |   // It comes by itself, as soon as Windows has found them.
  417 |   const known = await told(c.id)
  418 |   expect(known).not.toHaveProperty('trouble')
  419 |   expect(known).not.toHaveProperty('reading')
  420 |   expect(Date.now() - asked).toBeGreaterThan(8500)
  421 |   expect(Date.now() - asked).toBeLessThan(13_000)
  422 |   await undo(p.change!.id)
  423 |   expect(plan()).toBe(was)
  424 | 
  425 |   // Pulled out: the list still opens, and says it of this one alone.
  426 |   expect(await told(c.id, { away: device.id })).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie ma teraz w komputerze') as unknown })
  427 |   expect(await told(p.change!.id, { away: device.id })).not.toHaveProperty('trouble')
  428 |   no(await ask('change.undo', { changeId: c.id, away: device.id }), 'zmienione', 'nie ma teraz w komputerze')
  429 |   // „Cofnij” waits for a slow Windows instead of refusing.
  430 |   await list({ stall: 6000 })
  431 |   await undo(c.id)
  432 |   expect(switches()).toEqual(before)
  433 | })
  434 | 
  435 | test('Windows za każdym razem szuka urządzeń dłużej, niż czeka lista zmian: lista i tak się ustala', async () => {
  436 |   const before = switches()
  437 |   const device = (await settings()).wake!.find((d) => d.armed)
  438 |   if (!device) {
  439 |     console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
  440 |     return
  441 |   }
  442 |   const c = await set({ what: 'wake', device: device.id, on: false })
  443 |   try {
  444 |     const from = Date.now()
  445 |     const known = await told(c.id, { stall: 2500 })
  446 |     console.log(`lista ustalona po ${Date.now() - from} ms`)
  447 |     expect(known).toMatchObject({ state: 'active' })
> 448 |     expect(known).not.toHaveProperty('reading')
      |                       ^ Error: expect(received).not.toHaveProperty(path)
  449 |     expect(known).not.toHaveProperty('trouble')
  450 |     expect(Date.now() - from).toBeLessThan(10_000)
  451 |   } finally {
  452 |     await undo(c.id)
  453 |   }
  454 |   expect(switches()).toEqual(before)
  455 | })
  456 | 
  457 | test('osiem „Cofnij” jednego konta przy wolnym Windowsie: cztery czekają, a pytania i drugie konto mają swoje miejsce', async () => {
  458 |   const before = switches()
  459 |   const device = (await settings()).wake!.find((d) => d.armed)
  460 |   if (!device) {
  461 |     console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
  462 |     return
  463 |   }
  464 |   const c = await set({ what: 'wake', device: device.id, on: false })
  465 |   const from = Date.now()
  466 |   const all = Array.from({ length: 8 }, () => ask('change.undo', { changeId: c.id, stall: 8000 }))
  467 |   expect(await ask('boot.history')).toMatchObject({ ok: true })
  468 |   expect(Date.now() - from).toBeLessThan(7000)
  469 |   // Only the first question is slow.
  470 |   await ask('changes.list')
  471 |   const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { cmd: 'change.undo', changeId: '0'.repeat(32) } } }]).answers[0]!
  472 |   console.log(`drugie konto odpowiedź ma po ${Date.now() - from} ms`)
  473 |   no(theirs, 'brak', 'Nie ma takiej zmiany')
  474 |   const said = await Promise.all(all)
  475 |   expect(said.filter((r) => r.ok), JSON.stringify(said)).toHaveLength(1)
  476 |   expect(said.filter((r) => r.code === 'zajety')).toHaveLength(4)
  477 |   for (const r of said.filter((x) => !x.ok && x.code !== 'zajety')) no(r, 'brak', 'już cofnięta')
  478 |   expect(switches()).toEqual(before)
  479 | })
  480 | 
  481 | test.describe('odświeżanie monitora na próbę', () => {
  482 |   let id = '', start = { now: '', saved: '' }, hz = 0
  483 |   const small = { width: 800, height: 600 }
  484 |   const SMALL = /^800x600x/
  485 |   test.beforeAll(async () => {
  486 |     const d = (await settings()).displays![0]!
  487 |     id = d.id
  488 |     hz = d.hz!
  489 |     start = screen()
  490 |     expect(start.now).toBe(start.saved)
  491 |   })
  492 |   test.afterEach(async () => {
  493 |     const found = screen()
  494 |     // What a failed test has left is not the next one's failure too. Another desktop may be on the screen for a while yet.
  495 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  496 |     if (found.now !== start.now) await expect(() => expect(run(SCREEN, [w!, h!]).code).toBe(0)).toPass({ timeout: 25_000, intervals: [500] })
  497 |     expect(found).toEqual(start)
  498 |     // The program the trial belonged to is gone with it.
  499 |     await expect(() => expect(ps(`(Get-CimInstance Win32_Process -Filter "Name='rs-agent.exe'" | ? CommandLine -match 'display-trial' | Measure-Object).Count`)).toBe('0')).toPass({ timeout: 5000 })
  500 |   })
  501 |   const attempt = (a: Agent, more: Record<string, unknown> = small): Promise<Line> => a.ask('display.try', { display: id, hz, ...more })
  502 | 
  503 |   test('Nowe odświeżanie monitora bez potwierdzenia wraca samo po 15 s', async () => {
  504 |     const from = Date.now()
  505 |     const r = await attempt(agent)
  506 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, display: id, hz, before: hz })
  507 |     expect(Math.abs((r.until as number) - from - 15_000)).toBeLessThan(3000)
  508 |     // Tried, and not saved.
  509 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: start.saved })
  510 |     no(await attempt(agent), 'zajete', 'Trwa już próba')
  511 |     await sleep((r.until as number) - Date.now() - 2000)
  512 |     expect(screen().now).toMatch(SMALL)
  513 |     await sleep(4000)
  514 |     expect(screen()).toEqual(start)
  515 |     no(await agent.ask('display.keep'), 'brak', '15 sekund')
  516 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  517 |   })
  518 | 
  519 |   test('wraca także po zamknięciu okna, po pożegnaniu i po nagłym końcu pomocnika', async () => {
  520 |     for (const end of ['koniec wejścia', 'quit', 'zabity'] as const) {
  521 |       const a = Agent.open('helper-test')
  522 |       expect(await attempt(a), end).toMatchObject({ ok: true })
  523 |       expect(screen().now, end).toMatch(SMALL)
  524 |       const from = Date.now()
  525 |       if (end === 'quit') a.child.stdin!.write('{"id":99,"cmd":"quit"}\n')
  526 |       if (end === 'zabity') a.child.kill()
  527 |       else if (end === 'koniec wejścia') a.child.stdin!.end()
  528 |       await expect(() => expect(a.child.exitCode ?? a.child.signalCode).not.toBeNull()).toPass({ timeout: 5000, intervals: [50] })
  529 |       console.log(`${end}: pomocnik skończył po ${Date.now() - from} ms`)
  530 |       await expect(() => expect(screen(), end).toEqual(start)).toPass({ timeout: 3000, intervals: [100] })
  531 |     }
  532 |   })
  533 | 
  534 |   test('„Przywróć” od razu, „Zostaw” na stałe, a „Cofnij” tylko z tego, co zostawiono', async () => {
  535 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  536 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  537 |     expect(screen()).toEqual(start)
  538 | 
  539 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  540 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true, display: id, before: hz, after: hz })
  541 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: expect.stringMatching(SMALL) as unknown })
  542 |     no(await agent.ask('display.set', { display: id, hz, from: hz + 2, width: 1024, height: 768 }), 'zmienione', 'ktoś inny')
  543 |     const [, width, height] = /^(\d+)x(\d+)/.exec(start.now)!.map(Number)
  544 |     // 59.94 Hz is 59 once and 60 another time: that is no change by somebody else.
  545 |     const back = await agent.ask('display.set', { display: id, hz: hz - 1, from: hz + 1, width, height })
  546 |     expect(back, JSON.stringify(back)).toMatchObject({ ok: true, hz })
  547 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true })
  548 |     expect(screen()).toEqual(start)
```