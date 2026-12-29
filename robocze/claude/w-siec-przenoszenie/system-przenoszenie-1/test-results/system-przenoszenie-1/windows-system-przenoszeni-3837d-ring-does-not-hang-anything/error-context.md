# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: a server that stops answering does not hang anything
- Location: tests\windows\system-przenoszenie-siec.spec.ts:590:1

# Error details

```
Error: expect(received).toBeLessThan(expected)

Expected: < 90000
Received:   96706
```

# Test source

```ts
  534 |       if (at === 'named') expect(r).toMatchObject({ type: 'move.done' })
  535 |       else {
  536 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  537 |         expect(existsSync(`${FAR}\\Zerwane`)).toBe(false)
  538 |         expect(stayed.every((n) => TEMPORARY.test(n)), stayed.join()).toBe(true)
  539 |         // It says where the copy is, or that it may be there.
  540 |         if (at === 'checked') expect(String(r.error)).toContain('Nie wiadomo, czy na dysku docelowym powstał')
  541 |         else expect(String(r.error)).toContain(`O:\\${stayed[0]}`)
  542 |       }
  543 |       // The disk is away: nothing can be shown, and nothing is forgotten.
  544 |       const asked = Date.now()
  545 |       expect(await left()).toEqual([])
  546 |       expect(Date.now() - asked).toBeLessThan(20_000)
  547 |       share('rs-far', FAR)
  548 |       expect(await left()).toEqual(stayed.map((n) => `O:\\${n}`))
  549 |       const whole = at === 'named' ? 'Zerwane' : at === 'ready' ? stayed[0]! : null
  550 |       if (whole) same(picture(`${FAR}\\${whole}`, true), picture(mine, true), `${at}: gotowa kopia`)
  551 |       for (const n of [...stayed, 'Zerwane']) wipe(`${FAR}\\${n}`)
  552 |       expect(await left()).toEqual([])
  553 |     })
  554 |   await test.step('sesja zamknięta przez serwer', async () => {
  555 |     const r = await move(mine, 'O:\\Zerwane', { at: 'copied', then: () => net('session', '/delete', '/y') })
  556 |     console.log(JSON.stringify(r))
  557 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  558 |     untouched(mine, before, 'sesja')
  559 |     expect(await left()).toEqual(leftovers(FAR).map((n) => `O:\\${n}`))
  560 |     for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  561 |   })
  562 | })
  563 | 
  564 | test('network: when the original goes away with its share, the copy that may be the only one stays', async () => {
  565 |   const theirs = tree(`${NEAR}\\Mały`, 8)
  566 |   const theirsBefore = exact(theirs)
  567 |   await fresh()
  568 |   for (const at of ['checked', 'copied', 'compared', 'ready'] as const)
  569 |     await test.step(`oryginał znika: ${at}`, async () => {
  570 |       const r = await move('N:\\Mały', `${LOCAL}\\Zerwane`, { at, then: () => unshare('rs-near') })
  571 |       console.log(`${at}:`, JSON.stringify(r))
  572 |       share('rs-near', NEAR)
  573 |       untouched(theirs, theirsBefore, at)
  574 |       const stayed = leftovers(LOCAL)
  575 |       if (r.type === 'move.done') {
  576 |         // Everything had been read and compared by then.
  577 |         expect(at).toBe('ready')
  578 |         same(listed(picture(`${LOCAL}\\Zerwane`, false)), listed(picture(theirs, false)), 'kopia')
  579 |       } else {
  580 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  581 |         // Nobody could see whether the original is still there, and that is what it says.
  582 |         if (stayed.length) expect(String(r.error)).toContain('Nie udało się sprawdzić, czy oryginał jest na swoim miejscu')
  583 |         expect(existsSync(`${LOCAL}\\Zerwane`)).toBe(false)
  584 |       }
  585 |       expect(await left()).toEqual(stayed.map((n) => `${LOCAL}\\${n}`))
  586 |       for (const n of [...stayed, 'Zerwane']) wipe(`${LOCAL}\\${n}`)
  587 |     })
  588 | })
  589 | 
  590 | test('network: a server that stops answering does not hang anything', async () => {
  591 |   test.setTimeout(7 * MINUTE)
  592 |   const mine = tree(`${HERE}\\Mały`, 8)
  593 |   const before = exact(mine)
  594 |   const between = new Between()
  595 |   await between.open()
  596 |   await letter('X:', '\\\\127.0.0.1\\rs-far', `/tcpport:${PORT}`)
  597 |   await fresh()
  598 |   const quiet = async (at: Pause['at'], then?: (moveId: string) => unknown): Promise<[Line, number]> => {
  599 |     let from = 0
  600 |     const r = await move(mine, 'X:\\Cisza', {
  601 |       at,
  602 |       then: (moveId) => {
  603 |         between.freeze()
  604 |         from = Date.now()
  605 |         if (then) setTimeout(() => void then(moveId), 3000)
  606 |       }
  607 |     })
  608 |     const took = Date.now() - from
  609 |     console.log(`cisza (${at}${then ? ', z przerwaniem' : ''}): ${took} ms`, JSON.stringify(r))
  610 |     untouched(mine, before, `cisza: ${at}`)
  611 |     return [r, took]
  612 |   }
  613 |   /** What is there once the server answers again, and that the program knows it. */
  614 |   const after = async (r: Line, at: string): Promise<void> => {
  615 |     between.thaw()
  616 |     let shown: string[] = []
  617 |     for (let i = 0; i < 40; i++) {
  618 |       shown = await left()
  619 |       if (shown.length === leftovers(FAR).length) break
  620 |       await sleep(1000)
  621 |     }
  622 |     expect(shown, at).toEqual(leftovers(FAR).map((n) => `X:\\${n}`))
  623 |     if (existsSync(`${FAR}\\Cisza`)) same(picture(`${FAR}\\Cisza`, true), picture(mine, true), `${at}: kopia pod nazwą`)
  624 |     for (const n of [...leftovers(FAR), 'Cisza']) {
  625 |       if (existsSync(`${FAR}\\${n}`) && r.type !== 'move.done') expect(String(r.error), at).toContain(`X:\\${n}`)
  626 |       wipe(`${FAR}\\${n}`)
  627 |     }
  628 |   }
  629 |   try {
  630 |     for (const at of ['checked', 'copied', 'ready'] as const)
  631 |       await test.step(at, async () => {
  632 |         const [r, took] = await quiet(at)
  633 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
> 634 |         expect(took).toBeLessThan(1.5 * MINUTE)
      |                      ^ Error: expect(received).toBeLessThan(expected)
  635 |         if (at === 'checked') {
  636 |           // The server is still silent and the files on it are only now being closed: the answer has not waited for that, and
  637 |           // the next move does not either. The log says how long each closing takes.
  638 |           const small = `${HERE}\\obok ciszy.txt`
  639 |           writeFileSync(small, 'x')
  640 |           expect(await move(small, `${LOCAL}\\obok ciszy.txt`)).toMatchObject({ type: 'move.done' })
  641 |           rmSync(`${LOCAL}\\obok ciszy.txt`)
  642 |           await sleep(1.25 * MINUTE)
  643 |         }
  644 |         await after(r, at)
  645 |       })
  646 |     await test.step('przerwane w ciszy', async () => {
  647 |       const [r, took] = await quiet('copied', (moveId) => agent.ask('move.cancel', { moveId }))
  648 |       expect(r).toMatchObject({ type: 'move.cancelled' })
  649 |       expect(took).toBeLessThan(1.5 * MINUTE)
  650 |       await after(r, 'przerwane')
  651 |     })
  652 |     await test.step('okno dostaje odpowiedź, zanim przestanie czekać, a inne przenoszenie rusza od razu', async () => {
  653 |       // One copy that stayed there, so that move.left has something to ask the silent server about.
  654 |       const r = await move(mine, 'X:\\Cisza', { at: 'copied', then: () => between.close() })
  655 |       expect(r).toMatchObject({ type: 'move.failed' })
  656 |       const deaf = createServer(() => undefined)
  657 |       await new Promise<void>((ok) => void deaf.listen(PORT, ok))
  658 |       const small = `${HERE}\\mały plik.txt`
  659 |       writeFileSync(small, 'x')
  660 |       const from = Date.now()
  661 |       const asked = Promise.all([check(small, 'X:\\mały plik.txt'), left()])
  662 |       await sleep(500)
  663 |       expect(await move(small, `${LOCAL}\\mały plik.txt`)).toMatchObject({ type: 'move.done' })
  664 |       const free = Date.now() - from
  665 |       const [no, none] = await asked
  666 |       console.log(`przenoszenie obok: ${free} ms, odpowiedzi: ${Date.now() - from} ms`, JSON.stringify(no))
  667 |       // src/main/helper/client.ts gives move.check 30 seconds.
  668 |       expect(Date.now() - from).toBeLessThan(30_000)
  669 |       expect(free).toBeLessThan(5000)
  670 |       expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Dysk X: nie odpowiada.') })
  671 |       expect(none).toEqual([])
  672 |       rmSync(`${LOCAL}\\mały plik.txt`)
  673 |       deaf.close()
  674 |     })
  675 |   } finally {
  676 |     between.close()
  677 |     await use('X:', '/delete', '/y').catch(() => undefined)
  678 |     for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  679 |   }
  680 |   // The copy is gone and its share answers by its address, without the letter: the program forgets it.
  681 |   expect(await left()).toEqual([])
  682 | })
  683 | 
  684 | test('network: the program ended at any moment leaves the original whole and nothing it does not know of', async () => {
  685 |   test.setTimeout(6 * MINUTE)
  686 |   const mine = tree(`${HERE}\\Zabijany`, 48)
  687 |   const before = exact(mine)
  688 |   await fresh()
  689 |   const from = Date.now()
  690 |   expect(await move(mine, 'O:\\Zabijany')).toMatchObject({ type: 'move.done' })
  691 |   const whole = Date.now() - from
  692 |   wipe(`${FAR}\\Zabijany`)
  693 |   await agent.close()
  694 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  695 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  696 |   let state = seed
  697 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  698 |   const seen: Record<string, number> = {}
  699 |   for (let i = 0; i < 12; i++) {
  700 |     // Every third one while the server is still being tried.
  701 |     const wait = Math.round(random() * (i % 3 === 0 ? 400 : whole * 1.05))
  702 |     const killed = Agent.open('helper-test')
  703 |     await killed.ask('init')
  704 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path: mine, to: 'O:\\Zabijany', test: limits(mine, 'O:\\Zabijany') })}\n`)
  705 |     await sleep(wait)
  706 |     killed.child.kill('SIGKILL')
  707 |     await killed.gone()
  708 |     // The server closes what the program had open a moment later.
  709 |     await sleep(500)
  710 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
  711 |     // The folder of the trial on the server is empty then, and the next question sweeps it away.
  712 |     const stayed = leftovers(FAR).filter((n) => !TRIAL.test(n))
  713 |     if (stayed.length < leftovers(FAR).length) seen['folder próby'] = (seen['folder próby'] ?? 0) + 1
  714 |     const done = existsSync(`${FAR}\\Zabijany`)
  715 |     const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  716 |     seen[key] = (seen[key] ?? 0) + 1
  717 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  718 |     untouched(mine, before, what)
  719 |     expect(stayed.every((n) => TEMPORARY.test(n)), `${what}: ${stayed.join()}`).toBe(true)
  720 |     expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
  721 |     if (done) same(picture(`${FAR}\\Zabijany`, true), picture(mine, true), `${what}: niecała kopia pod nazwą docelową`)
  722 |     await fresh()
  723 |     expect(await left(), what).toEqual(stayed.map((n) => `O:\\${n}`))
  724 |     await check(mine, 'O:\\Sprzątanie')
  725 |     expect(leftovers(FAR), what).toEqual(stayed)
  726 |     for (const n of [...stayed, 'Zabijany']) wipe(`${FAR}\\${n}`)
  727 |     await agent.close()
  728 |   }
  729 |   console.log('zabicia:', JSON.stringify(seen))
  730 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  731 | })
  732 | 
  733 | test('network: the ordinary build moves a file to a server and back', async () => {
  734 |   agent = Agent.open('helper')
```