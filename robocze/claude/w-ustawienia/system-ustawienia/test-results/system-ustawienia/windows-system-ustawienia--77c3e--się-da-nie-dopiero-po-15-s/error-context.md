# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> odświeżanie monitora na próbę >> odpowiedź przed czasem, a obrazu nie da się jeszcze przywrócić: wraca zaraz, gdy się da, nie dopiero po 15 s
- Location: tests\windows\system-ustawienia.spec.ts:509:3

# Error details

```
Error: display.drop

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
-   "now": "1280x720x32@64 0,0 0",
+   "now": "1024x768x32@64 0,0 0",
    "saved": "1024x768x32@64 0,0 0",
  }

Call Log:
- Timeout 3000ms exceeded while waiting on the predicate
```

# Test source

```ts
  421 |     no(await attempt(agent), 'zajete', 'Trwa już próba')
  422 |     await sleep((r.until as number) - Date.now() - 2000)
  423 |     expect(screen().now).toMatch(SMALL)
  424 |     await sleep(4000)
  425 |     expect(screen()).toEqual(start)
  426 |     no(await agent.ask('display.keep'), 'brak', '15 sekund')
  427 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  428 |   })
  429 | 
  430 |   test('wraca także po zamknięciu okna, po pożegnaniu i po nagłym końcu pomocnika', async () => {
  431 |     for (const end of ['koniec wejścia', 'quit', 'zabity'] as const) {
  432 |       const a = Agent.open('helper-test')
  433 |       expect(await attempt(a), end).toMatchObject({ ok: true })
  434 |       expect(screen().now, end).toMatch(SMALL)
  435 |       const from = Date.now()
  436 |       if (end === 'quit') a.child.stdin!.write('{"id":99,"cmd":"quit"}\n')
  437 |       if (end === 'zabity') a.child.kill()
  438 |       else if (end === 'koniec wejścia') a.child.stdin!.end()
  439 |       await expect(() => expect(a.child.exitCode ?? a.child.signalCode).not.toBeNull()).toPass({ timeout: 5000, intervals: [50] })
  440 |       console.log(`${end}: pomocnik skończył po ${Date.now() - from} ms`)
  441 |       await expect(() => expect(screen(), end).toEqual(start)).toPass({ timeout: 3000, intervals: [100] })
  442 |     }
  443 |   })
  444 | 
  445 |   test('„Przywróć” od razu, „Zostaw” na stałe, a „Cofnij” tylko z tego, co zostawiono', async () => {
  446 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  447 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  448 |     expect(screen()).toEqual(start)
  449 | 
  450 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  451 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true, display: id, before: hz, after: hz })
  452 |     expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: expect.stringMatching(SMALL) as unknown })
  453 |     no(await agent.ask('display.set', { display: id, hz, from: hz + 2, width: 1024, height: 768 }), 'zmienione', 'ktoś inny')
  454 |     const [, width, height] = /^(\d+)x(\d+)/.exec(start.now)!.map(Number)
  455 |     // 59.94 Hz is 59 once and 60 another time: that is no change by somebody else.
  456 |     const back = await agent.ask('display.set', { display: id, hz: hz - 1, from: hz + 1, width, height })
  457 |     expect(back, JSON.stringify(back)).toMatchObject({ ok: true, hz })
  458 |     expect(await agent.ask('display.keep')).toMatchObject({ ok: true })
  459 |     expect(screen()).toEqual(start)
  460 |   })
  461 | 
  462 |   test('czego Windows nie ma na liście, tego nie włącza; cudza zmiana w trakcie próby zostaje', async () => {
  463 |     no(await agent.ask('display.try', { display: id, hz }), 'odmowa', 'już')
  464 |     no(await agent.ask('display.try', { display: id, hz: 9999 }), 'odmowa', 'nie ma dla tego monitora')
  465 |     no(await agent.ask('display.try', { display: id, hz: 'dużo' }), 'argument', 'Nieprawidłowe')
  466 |     no(await agent.ask('display.try', { display: '\\\\.\\DISPLAY77', hz }), 'brak', 'Nie ma teraz takiego monitora')
  467 |     no(await agent.ask('display.try', { display: id, hz, width: 801, height: 601 }), 'odmowa', 'nie przyjmie')
  468 |     expect(screen()).toEqual(start)
  469 | 
  470 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  471 |     expect(run(SCREEN, ['1280', '720']).code).toBe(0)
  472 |     no(await agent.ask('display.keep'), 'zmienione', 'ktoś inny')
  473 |     expect(screen().now).toMatch(/^1280x720x/)
  474 |     // Not „the old one is back”: it is not.
  475 |     expect(await attempt(agent)).toMatchObject({ ok: true })
  476 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  477 |     expect(run(SCREEN, [w!, h!]).code).toBe(0)
  478 |     no(await agent.ask('display.drop'), 'zmienione', 'ktoś inny')
  479 |   })
  480 | 
  481 |   test('ekran należy do kogo innego: po 15 s poprzedni obraz i tak wraca, a gdy Windows nie pozwala, to zaraz potem', async () => {
  482 |     const r = await attempt(agent)
  483 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  484 |     const other = elsewhere(20_000)
  485 |     await sleep(1000)
  486 |     expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
  487 |     await sleep((r.until as number) - Date.now() + 2500)
  488 |     expect(screen()).toEqual(start)
  489 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  490 |     expect(await other).toBe(0)
  491 | 
  492 |     // Somebody's picture that was never saved: the end of a program does not bring that one back, and no program may until then.
  493 |     expect(run(SCREEN, ['1280', '720']).code).toBe(0)
  494 |     const before = screen()
  495 |     const again = await attempt(agent)
  496 |     expect(again, JSON.stringify(again)).toMatchObject({ ok: true })
  497 |     const longer = elsewhere(20_000)
  498 |     await sleep((again.until as number) - Date.now() + 2000)
  499 |     expect(screen().now).not.toBe(before.now)
  500 |     no(await agent.ask('display.drop'), 'blad', 'próbuje dalej')
  501 |     no(await attempt(agent), 'zajete', 'próbuje dalej')
  502 |     expect(await longer).toBe(0)
  503 |     await expect(() => expect(screen()).toEqual(before)).toPass({ timeout: 4000, intervals: [200] })
  504 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  505 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  506 |     expect(run(SCREEN, [w!, h!]).code).toBe(0)
  507 |   })
  508 | 
  509 |   test('odpowiedź przed czasem, a obrazu nie da się jeszcze przywrócić: wraca zaraz, gdy się da, nie dopiero po 15 s', async () => {
  510 |     const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  511 |     for (const answer of ['display.drop', 'display.keep']) {
  512 |       // Not saved, so the end of a program does not bring it back.
  513 |       expect(run(SCREEN, ['1280', '720']).code, answer).toBe(0)
  514 |       const before = screen()
  515 |       const r = await attempt(agent)
  516 |       expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  517 |       const other = elsewhere(4000)
  518 |       await sleep(1000)
  519 |       no(await agent.ask(answer), 'blad', 'próbuje dalej co sekundę')
  520 |       expect(await other).toBe(0)
> 521 |       await expect(() => expect(screen(), answer).toEqual(before)).toPass({ timeout: 3000, intervals: [200] })
      |                                                                    ^ Error: display.drop
  522 |       console.log(`${answer}: obraz wrócił ${(r.until as number) - Date.now()} ms przed końcem próby`)
  523 |       expect(Date.now()).toBeLessThan((r.until as number) - 3000)
  524 |       expect(await agent.ask('display.drop'), answer).toMatchObject({ ok: true })
  525 |       expect(run(SCREEN, [w!, h!]).code).toBe(0)
  526 |     }
  527 |   })
  528 | 
  529 |   // The last of all: nobody here can unlock it.
  530 |   test('zablokowany ekran: poprzedni obraz wraca po 15 s', async () => {
  531 |     const r = await attempt(agent)
  532 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  533 |     expect(run(SCREEN, ['lock']).code).toBe(0)
  534 |     await sleep(2000)
  535 |     expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
  536 |     expect(screen().now).toMatch(SMALL)
  537 |     await sleep((r.until as number) - Date.now() + 2500)
  538 |     expect(screen()).toEqual(start)
  539 |     expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  540 |   })
  541 | })
  542 | 
```