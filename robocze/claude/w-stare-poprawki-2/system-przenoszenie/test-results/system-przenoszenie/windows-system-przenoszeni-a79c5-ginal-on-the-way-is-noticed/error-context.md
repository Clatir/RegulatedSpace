# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> a change of the original on the way is noticed
- Location: tests\windows\system-przenoszenie.spec.ts:418:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 4

- Array []
+ Array [
+   "~RegulatedSpace 3bcff19253b44266a6b959d8f9f714f8.tmp",
+   "~RegulatedSpace 55dc864d1b5441808187923782020f7b.tmp",
+ ]
```

# Test source

```ts
  328 |       // A failing disk changes no date.
  329 |       then: () => void ps(`$f = '${join(temporary(), 'duży 2.bin')}'; $t = [IO.File]::GetLastWriteTimeUtc($f); $s = [IO.File]::OpenWrite($f); $s.Position = 5000000; $s.WriteByte(1); $s.WriteByte(2); $s.WriteByte(3); $s.Close(); [IO.File]::SetLastWriteTimeUtc($f, $t)`)
  330 |     })
  331 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
  332 |     expect(existsSync(target)).toBe(false)
  333 |     clean('uszkodzona kopia')
  334 |   })
  335 |   await test.step('something put into the copy, and a file of it somebody worked on', async () => {
  336 |     const r = await move(path, target, {
  337 |       at: 'copied',
  338 |       then: () => {
  339 |         writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'cudze')
  340 |         appendFileSync(join(temporary(), 'duży 2.bin'), 'poprawka')
  341 |       }
  342 |     })
  343 |     console.log(r.error)
  344 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining('Nie cała kopia dała się usunąć, została:') })
  345 |     untouched(path, before, 'obcy plik: oryginał się zmienił')
  346 |     const stayed = temporary()
  347 |     expect(String(r.error)).toContain(stayed)
  348 |     expect(readdirSync(stayed).sort()).toEqual(['Pusty', 'duży 2.bin'].sort())
  349 |     expect(readdirSync(join(stayed, 'Pusty'))).toEqual(['obcy.txt'])
  350 |     expect(statSync(join(stayed, 'duży 2.bin')).size).toBe(statSync(`${path}\\duży 2.bin`).size + 8)
  351 |     expect(await left()).toEqual([stayed])
  352 |     rmSync(stayed, { recursive: true })
  353 |     expect(await left()).toEqual([])
  354 |     clean('obcy plik')
  355 |   })
  356 |   await test.step('a file of the ready copy open for a while', async () => {
  357 |     const r = await move(path, target, {
  358 |       at: 'ready',
  359 |       then: () => {
  360 |         const file = openSync(join(temporary(), 'duży 2.bin'), 'r')
  361 |         setTimeout(() => closeSync(file), 8000)
  362 |       }
  363 |     })
  364 |     expect(r).toMatchObject({ type: 'move.done' })
  365 |     wipe(target)
  366 |   })
  367 |   await test.step('a file of the ready copy that stays open', async () => {
  368 |     let file = 0
  369 |     const r = await move(path, target, { at: 'ready', then: () => void (file = openSync(join(temporary(), 'duży 2.bin'), 'r')) })
  370 |     closeSync(file)
  371 |     expect(r).toMatchObject({ type: 'move.failed', code: 'uzywane', error: expect.stringContaining('Kopia jest gotowa') })
  372 |     const stayed = temporary()
  373 |     expect(String(r.error)).toContain(`Kopia leży tutaj: „${stayed}”.`)
  374 |     same(picture(stayed), picture(path), 'gotowa kopia bez nazwy')
  375 |     expect(await left()).toEqual([stayed])
  376 |     wipe(stayed)
  377 |     clean('otwarta kopia')
  378 |   })
  379 |   await test.step('cancelling', async () => {
  380 |     const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: 'copied' } })
  381 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  382 |     const second = await agent.ask('move.start', { path, to: target, test: LIMITS })
  383 |     expect(second).toMatchObject({ ok: false, code: 'zajete' })
  384 |     const other = Agent.open('helper-test')
  385 |     await other.ask('init')
  386 |     expect(await other.ask('move.start', { path, to: `${DISK}drugie okno`, test: LIMITS })).toMatchObject({ ok: false, code: 'zajete' })
  387 |     // Work under way is not something left behind.
  388 |     expect(await other.ask('move.left')).toMatchObject({ ok: false, code: 'zajete' })
  389 |     await other.close()
  390 |     expect(await agent.ask('move.cancel', { moveId: started.moveId })).toMatchObject({ ok: true })
  391 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.cancelled' })
  392 |     clean('przerwanie')
  393 |   })
  394 |   await test.step('the name taken in the last moment', async () => {
  395 |     const r = await move(path, target, { at: 'ready', then: () => writeFileSync(target, 'cudze') })
  396 |     expect(r).toMatchObject({ type: 'move.failed', code: 'odmowa' })
  397 |     expect(statSync(target).size).toBe(5)
  398 |     rmSync(target)
  399 |     clean('zajęta nazwa')
  400 |   })
  401 |   await test.step('the disk goes away', async () => {
  402 |     const r = await move(path, target, { at: 'copied', then: detach })
  403 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  404 |     console.log(r.error)
  405 |     untouched(path, before, 'odłączony dysk: oryginał się zmienił')
  406 |     // Remembered also while the disk is away.
  407 |     expect(await left()).toEqual([])
  408 |     await agent.close()
  409 |     attach()
  410 |     expect(leftovers()).toHaveLength(1)
  411 |     await fresh()
  412 |     expect(await left()).toEqual([temporary()])
  413 |     wipe(temporary())
  414 |     expect(existsSync(target)).toBe(false)
  415 |   })
  416 | })
  417 | 
  418 | test('a change of the original on the way is noticed', async () => {
  419 |   const path = tree('Zmieniany', 8)
  420 |   await fresh()
  421 |   const file = `${path}\\plik 65536.bin`
  422 |   // The same length and the same date: only the content and the moment of the change tell.
  423 |   const secretly = (): void => {
  424 |     ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  425 |   }
  426 |   for (const [at, what] of [['checked', secretly], ['copied', secretly], ['compared', secretly], ['compared', () => writeFileSync(`${path}\\Pusty\\nowy.txt`, 'x')]] as const) {
  427 |     expect(await move(path, `${DISK}Zmieniany`, { at, then: what }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał zmienił się') })
> 428 |     expect(leftovers()).toEqual([])
      |                         ^ Error: expect(received).toEqual(expected) // deep equality
  429 |     expect(existsSync(`${DISK}Zmieniany`)).toBe(false)
  430 |   }
  431 | })
  432 | 
  433 | test('a copy whose original is gone stays, and the program says where', async () => {
  434 |   const path = tree('Zabierany', 8)
  435 |   const target = `${DISK}Zabierany`
  436 |   await fresh()
  437 |   const only = (): string => {
  438 |     expect(leftovers()).toHaveLength(1)
  439 |     return join(DISK, leftovers()[0]!)
  440 |   }
  441 |   const all = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => e.name)
  442 | 
  443 |   await test.step('jeden plik z folderu', async () => {
  444 |     const file = `${path}\\Pusty\\jedyny.txt`
  445 |     writeFileSync(file, 'jedyna treść')
  446 |     const r = await move(path, target, { at: 'copied', then: () => rmSync(file) })
  447 |     console.log(r.error)
  448 |     const copy = join(only(), 'Pusty', 'jedyny.txt')
  449 |     expect(r).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining(`Oryginału „${file}” nie ma już na swoim miejscu. Jego kopia została, bo może być jedyna: „${copy}”.`) })
  450 |     // Everything else has its original, so it went.
  451 |     expect(all(only())).toEqual(['jedyny.txt'])
  452 |     expect(readFileSync(copy, 'utf8')).toBe('jedyna treść')
  453 |     expect((await agent.ask('move.left')).items).toEqual([{ id: expect.any(String), path: only(), from: path }])
  454 |     wipe(only())
  455 |   })
  456 |   await test.step('cały folder pod inną nazwą, także po przerwaniu', async () => {
  457 |     const elsewhere = `${path} gdzie indziej`
  458 |     const r = await move(path, target, { at: 'copied', then: () => renameSync(path, elsewhere) })
  459 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining(`Oryginału „${path}” nie ma już na swoim miejscu.`) })
  460 |     expect(String(r.error)).not.toContain('Oryginał leży tam')
  461 |     expect(all(only()).sort()).toEqual(all(elsewhere).sort())
  462 |     wipe(only())
  463 |     renameSync(elsewhere, path)
  464 | 
  465 |     const stopped = await move(path, target, {
  466 |       at: 'copied',
  467 |       then: async () => {
  468 |         renameSync(path, elsewhere)
  469 |         const { moveId } = agent.lines.filter((l) => l.type === 'move.test').at(-1)!
  470 |         await agent.ask('move.cancel', { moveId })
  471 |       }
  472 |     })
  473 |     expect(stopped).toMatchObject({ type: 'move.cancelled', error: expect.stringContaining(`„${only()}”.`) })
  474 |     expect(stopped.error).toContain('nie ma już na swoim miejscu')
  475 |     wipe(only())
  476 |     renameSync(elsewhere, path)
  477 |   })
  478 |   await test.step('pojedynczy plik usunięty', async () => {
  479 |     const file = `${FROM}\\usuwany.bin`
  480 |     writeFileSync(file, Buffer.alloc(3 * 1024 * 1024, 7))
  481 |     const r = await move(file, `${DISK}usuwany.bin`, { at: 'copied', then: () => rmSync(file) })
  482 |     console.log(r.error)
  483 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining(`„${only()}”.`) })
  484 |     expect(r.error).not.toContain('Oryginał leży tam')
  485 |     expect(statSync(only()).size).toBe(3 * 1024 * 1024)
  486 |     wipe(only())
  487 |     // Another file saved under the name is the original too: that is how many programs save.
  488 |     writeFileSync(file, 'x'.repeat(5000))
  489 |     const saved = await move(file, `${DISK}usuwany.bin`, {
  490 |       at: 'copied',
  491 |       then: () => {
  492 |         writeFileSync(`${file}.nowy`, 'y'.repeat(6000))
  493 |         rmSync(file)
  494 |         renameSync(`${file}.nowy`, file)
  495 |       }
  496 |     })
  497 |     expect(saved).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał leży tam, gdzie leżał.') })
  498 |     expect(leftovers()).toEqual([])
  499 |   })
  500 | })
  501 | 
  502 | test('the program ended at any moment leaves the original whole, and the next start says what stayed and removes nothing', async () => {
  503 |   test.setTimeout(20 * 60_000)
  504 |   const path = tree('Zabijany', 48)
  505 |   const before = exact(path)
  506 |   const was = picture(path)
  507 |   const target = `${DISK}Zabijany`
  508 |   await fresh()
  509 |   const from = Date.now()
  510 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  511 |   const whole = Date.now() - from
  512 |   wipe(target)
  513 |   await agent.close()
  514 | 
  515 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  516 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  517 |   let state = seed
  518 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  519 |   const seen: Record<string, number> = {}
  520 |   for (let i = 0; i < 36; i++) {
  521 |     const wait = Math.round(random() * whole * 1.05)
  522 |     const killed = Agent.open('helper-test')
  523 |     await killed.ask('init')
  524 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path, to: target, test: LIMITS })}\n`)
  525 |     await sleep(wait)
  526 |     killed.child.kill('SIGKILL')
  527 |     await killed.gone()
  528 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
```