# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: the program ended at any moment leaves the original whole and nothing it does not know of
- Location: tests\windows\system-przenoszenie-siec.spec.ts:556:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "type": "move.done",
+   "type": "move.failed",
  }
```

# Test source

```ts
  462 |         // Nobody could see whether the original is still there, and that is what it says.
  463 |         if (stayed.length) expect(String(r.error)).toContain('Nie udało się sprawdzić, czy oryginał jest na swoim miejscu')
  464 |         expect(existsSync(`${LOCAL}\\Zerwane`)).toBe(false)
  465 |       }
  466 |       expect(await left()).toEqual(stayed.map((n) => `${LOCAL}\\${n}`))
  467 |       for (const n of [...stayed, 'Zerwane']) wipe(`${LOCAL}\\${n}`)
  468 |     })
  469 | })
  470 | 
  471 | test('network: a server that stops answering does not hang anything', async () => {
  472 |   test.setTimeout(25 * 60_000)
  473 |   const mine = tree(`${HERE}\\Mały`, 8)
  474 |   const before = exact(mine)
  475 |   const between = new Between()
  476 |   await between.open()
  477 |   await letter('X:', '\\\\127.0.0.1\\rs-far', `/tcpport:${PORT}`)
  478 |   await fresh()
  479 |   const quiet = async (at: Pause['at'], then?: (moveId: string) => unknown): Promise<[Line, number]> => {
  480 |     let from = 0
  481 |     const r = await move(mine, 'X:\\Cisza', {
  482 |       at,
  483 |       then: (moveId) => {
  484 |         between.freeze()
  485 |         from = Date.now()
  486 |         if (then) setTimeout(() => void then(moveId), 3000)
  487 |       }
  488 |     })
  489 |     const took = Date.now() - from
  490 |     console.log(`cisza (${at}${then ? ', z przerwaniem' : ''}): ${took} ms`, JSON.stringify(r))
  491 |     untouched(mine, before, `cisza: ${at}`)
  492 |     return [r, took]
  493 |   }
  494 |   /** What is there once the server answers again, and that the program knows it. */
  495 |   const after = async (r: Line, at: string): Promise<void> => {
  496 |     between.thaw()
  497 |     let shown: string[] = []
  498 |     for (let i = 0; i < 40; i++) {
  499 |       shown = await left()
  500 |       if (shown.length === leftovers(FAR).length) break
  501 |       await sleep(1000)
  502 |     }
  503 |     expect(shown, at).toEqual(leftovers(FAR).map((n) => `X:\\${n}`))
  504 |     if (existsSync(`${FAR}\\Cisza`)) same(picture(`${FAR}\\Cisza`, true), picture(mine, true), `${at}: kopia pod nazwą`)
  505 |     for (const n of [...leftovers(FAR), 'Cisza']) {
  506 |       if (existsSync(`${FAR}\\${n}`) && r.type !== 'move.done') expect(String(r.error), at).toContain(`X:\\${n}`)
  507 |       wipe(`${FAR}\\${n}`)
  508 |     }
  509 |   }
  510 |   try {
  511 |     for (const at of ['checked', 'copied', 'ready'] as const)
  512 |       await test.step(at, async () => {
  513 |         const [r, took] = await quiet(at)
  514 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  515 |         expect(took).toBeLessThan(5 * 60_000)
  516 |         await after(r, at)
  517 |       })
  518 |     await test.step('przerwane w ciszy', async () => {
  519 |       const [r, took] = await quiet('copied', (moveId) => agent.ask('move.cancel', { moveId }))
  520 |       expect(r).toMatchObject({ type: 'move.cancelled' })
  521 |       expect(took).toBeLessThan(2 * 60_000)
  522 |       await after(r, 'przerwane')
  523 |     })
  524 |     await test.step('okno dostaje odpowiedź, zanim przestanie czekać, a inne przenoszenie rusza od razu', async () => {
  525 |       // One copy that stayed there, so that move.left has something to ask the silent server about.
  526 |       const r = await move(mine, 'X:\\Cisza', { at: 'copied', then: () => between.close() })
  527 |       expect(r).toMatchObject({ type: 'move.failed' })
  528 |       const deaf = createServer(() => undefined)
  529 |       await new Promise<void>((ok) => void deaf.listen(PORT, ok))
  530 |       const small = `${HERE}\\mały plik.txt`
  531 |       writeFileSync(small, 'x')
  532 |       const from = Date.now()
  533 |       const asked = Promise.all([check(small, 'X:\\mały plik.txt'), left()])
  534 |       await sleep(500)
  535 |       expect(await move(small, `${LOCAL}\\mały plik.txt`)).toMatchObject({ type: 'move.done' })
  536 |       const free = Date.now() - from
  537 |       const [no, none] = await asked
  538 |       console.log(`przenoszenie obok: ${free} ms, odpowiedzi: ${Date.now() - from} ms`, JSON.stringify(no))
  539 |       // src/main/helper/client.ts gives move.check 30 seconds.
  540 |       expect(Date.now() - from).toBeLessThan(30_000)
  541 |       expect(free).toBeLessThan(5000)
  542 |       expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Dysk X: nie odpowiada.') })
  543 |       expect(none).toEqual([])
  544 |       rmSync(`${LOCAL}\\mały plik.txt`)
  545 |       deaf.close()
  546 |     })
  547 |   } finally {
  548 |     between.close()
  549 |     await use('X:', '/delete', '/y').catch(() => undefined)
  550 |     for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  551 |   }
  552 |   // The copy is gone and its share answers by its address, without the letter: the program forgets it.
  553 |   expect(await left()).toEqual([])
  554 | })
  555 | 
  556 | test('network: the program ended at any moment leaves the original whole and nothing it does not know of', async () => {
  557 |   test.setTimeout(20 * 60_000)
  558 |   const mine = tree(`${HERE}\\Zabijany`, 48)
  559 |   const before = exact(mine)
  560 |   await fresh()
  561 |   const from = Date.now()
> 562 |   expect(await move(mine, 'O:\\Zabijany')).toMatchObject({ type: 'move.done' })
      |                                            ^ Error: expect(received).toMatchObject(expected)
  563 |   const whole = Date.now() - from
  564 |   wipe(`${FAR}\\Zabijany`)
  565 |   await agent.close()
  566 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  567 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  568 |   let state = seed
  569 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  570 |   const seen: Record<string, number> = {}
  571 |   for (let i = 0; i < 24; i++) {
  572 |     // Every third one while the server is still being tried.
  573 |     const wait = Math.round(random() * (i % 3 === 0 ? 400 : whole * 1.05))
  574 |     const killed = Agent.open('helper-test')
  575 |     await killed.ask('init')
  576 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path: mine, to: 'O:\\Zabijany', test: limits(mine, 'O:\\Zabijany') })}\n`)
  577 |     await sleep(wait)
  578 |     killed.child.kill('SIGKILL')
  579 |     await killed.gone()
  580 |     // The server closes what the program had open a moment later.
  581 |     await sleep(500)
  582 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
  583 |     const stayed = leftovers(FAR)
  584 |     const done = existsSync(`${FAR}\\Zabijany`)
  585 |     const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  586 |     seen[key] = (seen[key] ?? 0) + 1
  587 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  588 |     untouched(mine, before, what)
  589 |     expect(stayed.every((n) => TEMPORARY.test(n)), `${what}: ${stayed.join()}`).toBe(true)
  590 |     expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
  591 |     if (done) same(picture(`${FAR}\\Zabijany`, true), picture(mine, true), `${what}: niecała kopia pod nazwą docelową`)
  592 |     await fresh()
  593 |     expect(await left(), what).toEqual(stayed.map((n) => `O:\\${n}`))
  594 |     for (const n of [...stayed, 'Zabijany']) wipe(`${FAR}\\${n}`)
  595 |     await agent.close()
  596 |   }
  597 |   console.log('zabicia:', JSON.stringify(seen))
  598 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  599 | })
  600 | 
  601 | test('network: the ordinary build moves a file to a server and back', async () => {
  602 |   agent = Agent.open('helper')
  603 |   await agent.ask('init')
  604 |   const file = `${HERE}\\zwykła wersja.txt`
  605 |   writeFileSync(file, 'treść')
  606 |   const go = async (path: string, to: string): Promise<void> => {
  607 |     const started = await agent.ask('move.start', { path, to })
  608 |     expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  609 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done', path, to })
  610 |   }
  611 |   await go(file, 'O:\\zwykła wersja.txt')
  612 |   expect(readFileSync(`${FAR}\\zwykła wersja.txt`, 'utf8')).toBe('treść')
  613 |   renameSync(`${FAR}\\zwykła wersja.txt`, `${FAR}\\wraca.txt`)
  614 |   // From the other disk to the one with Windows.
  615 |   await go('O:\\wraca.txt', `${HERE}\\wraca.txt`)
  616 |   same(picture(`${HERE}\\wraca.txt`, false), picture(`${FAR}\\wraca.txt`, false), 'droga powrotna')
  617 | })
  618 | 
```