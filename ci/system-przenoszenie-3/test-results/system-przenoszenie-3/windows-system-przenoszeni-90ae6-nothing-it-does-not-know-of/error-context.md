# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: the program ended at any moment leaves the original whole and nothing it does not know of
- Location: tests\windows\system-przenoszenie-siec.spec.ts:735:1

# Error details

```
Error: próba 0, ziarno 602118, po 214 ms (przed kopią)

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "~RegulatedSpace proba 79f199ee8d0f40f6836a5a2da5ddf303.tmp",
+ ]
```

# Test source

```ts
  676 |       console.log(`${at}: ${Date.now() - from} ms`, JSON.stringify(r))
  677 |       untouched(mine, before, at)
  678 |       const stayed = leftovers(FAR)
  679 |       if (at === 'named') expect(r).toMatchObject({ type: 'move.done' })
  680 |       else {
  681 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  682 |         expect(existsSync(`${FAR}\\Zerwane`)).toBe(false)
  683 |         expect(stayed.every((n) => TEMPORARY.test(n)), stayed.join()).toBe(true)
  684 |         // It says where the copy is, or that it may be there.
  685 |         if (at === 'checked') expect(String(r.error)).toContain('Nie wiadomo, czy na dysku docelowym powstał')
  686 |         else expect(String(r.error)).toContain(`O:\\${stayed[0]}`)
  687 |       }
  688 |       // The disk is away: nothing can be shown, and nothing is forgotten.
  689 |       const asked = Date.now()
  690 |       expect(await left()).toEqual([])
  691 |       expect(Date.now() - asked).toBeLessThan(20_000)
  692 |       share('rs-far', FAR)
  693 |       expect(await left()).toEqual(stayed.map((n) => `O:\\${n}`))
  694 |       const whole = at === 'named' ? 'Zerwane' : at === 'ready' ? stayed[0]! : null
  695 |       if (whole) same(picture(`${FAR}\\${whole}`, true), picture(mine, true), `${at}: gotowa kopia`)
  696 |       for (const n of [...stayed, 'Zerwane']) wipe(`${FAR}\\${n}`)
  697 |       expect(await left()).toEqual([])
  698 |     })
  699 |   await test.step('sesja zamknięta przez serwer', async () => {
  700 |     const r = await move(mine, 'O:\\Zerwane', { at: 'copied', then: () => net('session', '/delete', '/y') })
  701 |     console.log(JSON.stringify(r))
  702 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  703 |     untouched(mine, before, 'sesja')
  704 |     expect(await left()).toEqual(leftovers(FAR).map((n) => `O:\\${n}`))
  705 |     for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  706 |   })
  707 | })
  708 | 
  709 | test('network: when the original goes away with its share, the copy that may be the only one stays', async () => {
  710 |   const theirs = tree(`${NEAR}\\Mały`, 8)
  711 |   const theirsBefore = exact(theirs)
  712 |   await fresh()
  713 |   for (const at of ['checked', 'copied', 'compared', 'ready'] as const)
  714 |     await test.step(`oryginał znika: ${at}`, async () => {
  715 |       const r = await move('N:\\Mały', `${LOCAL}\\Zerwane`, { at, then: () => unshare('rs-near') })
  716 |       console.log(`${at}:`, JSON.stringify(r))
  717 |       share('rs-near', NEAR)
  718 |       untouched(theirs, theirsBefore, at)
  719 |       const stayed = leftovers(LOCAL)
  720 |       if (r.type === 'move.done') {
  721 |         // Everything had been read and compared by then.
  722 |         expect(at).toBe('ready')
  723 |         same(listed(picture(`${LOCAL}\\Zerwane`, false)), listed(picture(theirs, false)), 'kopia')
  724 |       } else {
  725 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  726 |         // Nobody could see whether the original is still there, and that is what it says.
  727 |         if (stayed.length) expect(String(r.error)).toContain('Nie udało się sprawdzić, czy oryginał jest na swoim miejscu')
  728 |         expect(existsSync(`${LOCAL}\\Zerwane`)).toBe(false)
  729 |       }
  730 |       expect(await left()).toEqual(stayed.map((n) => `${LOCAL}\\${n}`))
  731 |       for (const n of [...stayed, 'Zerwane']) wipe(`${LOCAL}\\${n}`)
  732 |     })
  733 | })
  734 | 
  735 | test('network: the program ended at any moment leaves the original whole and nothing it does not know of', async () => {
  736 |   test.setTimeout(6 * MINUTE)
  737 |   const mine = tree(`${HERE}\\Zabijany`, 48)
  738 |   const before = exact(mine)
  739 |   await fresh()
  740 |   const from = Date.now()
  741 |   expect(await move(mine, 'O:\\Zabijany')).toMatchObject({ type: 'move.done' })
  742 |   const whole = Date.now() - from
  743 |   wipe(`${FAR}\\Zabijany`)
  744 |   await agent.close()
  745 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  746 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  747 |   let state = seed
  748 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  749 |   const seen: Record<string, number> = {}
  750 |   for (let i = 0; i < 12; i++) {
  751 |     // Every third one while the server is still being tried.
  752 |     const wait = Math.round(random() * (i % 3 === 0 ? 400 : whole * 1.05))
  753 |     const killed = Agent.open('helper-test')
  754 |     await killed.ask('init')
  755 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path: mine, to: 'O:\\Zabijany', test: limits(mine, 'O:\\Zabijany') })}\n`)
  756 |     await sleep(wait)
  757 |     killed.child.kill('SIGKILL')
  758 |     await killed.gone()
  759 |     // The server closes what the program had open a moment later.
  760 |     await sleep(500)
  761 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
  762 |     // The folder of the trial on the server is empty then, and the next question sweeps it away.
  763 |     const stayed = leftovers(FAR).filter((n) => !TRIAL.test(n))
  764 |     if (stayed.length < leftovers(FAR).length) seen['folder próby'] = (seen['folder próby'] ?? 0) + 1
  765 |     const done = existsSync(`${FAR}\\Zabijany`)
  766 |     const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  767 |     seen[key] = (seen[key] ?? 0) + 1
  768 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  769 |     untouched(mine, before, what)
  770 |     expect(stayed.every((n) => TEMPORARY.test(n)), `${what}: ${stayed.join()}`).toBe(true)
  771 |     expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
  772 |     if (done) same(picture(`${FAR}\\Zabijany`, true), picture(mine, true), `${what}: niecała kopia pod nazwą docelową`)
  773 |     await fresh()
  774 |     expect(await left(), what).toEqual(stayed.map((n) => `O:\\${n}`))
  775 |     await check(mine, 'O:\\Sprzątanie')
> 776 |     expect(leftovers(FAR), what).toEqual(stayed)
      |                                  ^ Error: próba 0, ziarno 602118, po 214 ms (przed kopią)
  777 |     for (const n of [...stayed, 'Zabijany']) wipe(`${FAR}\\${n}`)
  778 |     await agent.close()
  779 |   }
  780 |   console.log('zabicia:', JSON.stringify(seen))
  781 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  782 | })
  783 | 
  784 | test('network: the ordinary build moves a file to a server and back', async () => {
  785 |   agent = Agent.open('helper')
  786 |   await agent.ask('init')
  787 |   const file = `${HERE}\\zwykła wersja.txt`
  788 |   writeFileSync(file, 'treść')
  789 |   const go = async (path: string, to: string): Promise<void> => {
  790 |     const started = await agent.ask('move.start', { path, to })
  791 |     expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  792 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done', path, to })
  793 |   }
  794 |   await go(file, 'O:\\zwykła wersja.txt')
  795 |   expect(readFileSync(`${FAR}\\zwykła wersja.txt`, 'utf8')).toBe('treść')
  796 |   renameSync(`${FAR}\\zwykła wersja.txt`, `${FAR}\\wraca.txt`)
  797 |   // From the other disk to the one with Windows.
  798 |   await go('O:\\wraca.txt', `${HERE}\\wraca.txt`)
  799 |   same(picture(`${HERE}\\wraca.txt`, false), picture(`${FAR}\\wraca.txt`, false), 'droga powrotna')
  800 | })
  801 | 
```