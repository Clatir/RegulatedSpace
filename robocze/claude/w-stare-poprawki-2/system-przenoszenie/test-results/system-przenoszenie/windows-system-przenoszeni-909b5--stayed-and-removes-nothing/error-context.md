# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> the program ended at any moment leaves the original whole, and the next start says what stayed and removes nothing
- Location: tests\windows\system-przenoszenie.spec.ts:502:1

# Error details

```
Error: próba 0, ziarno 807816, po 285 ms (copy, została kopia tymczasowa)

expect(received).toBeLessThanOrEqual(expected)

Expected: <= 1
Received:    4
```

# Test source

```ts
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
  529 |     const stayed = leftovers()
  530 |     const done = existsSync(target)
  531 |     const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  532 |     seen[key] = (seen[key] ?? 0) + 1
  533 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  534 |     untouched(path, before, `${what}: oryginał się zmienił`)
> 535 |     expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
      |                                                ^ Error: próba 0, ziarno 807816, po 285 ms (copy, została kopia tymczasowa)
  536 |     if (done) {
  537 |       // The name comes last; only the mark „to be archived” of the folder itself may still wait.
  538 |       same(picture(target), was, `${what}: niecała kopia pod nazwą docelową`)
  539 |       wipe(target)
  540 |     }
  541 |     await fresh()
  542 |     expect(await left(), what).toEqual(stayed.map((n) => join(DISK, n)))
  543 |     expect(leftovers(), what).toEqual(stayed)
  544 |     for (const n of stayed) wipe(join(DISK, n))
  545 |     await agent.close()
  546 |   }
  547 |   console.log('zabicia:', JSON.stringify(seen))
  548 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  549 |   await fresh()
  550 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  551 |   same(picture(target), was, 'kopia po 36 przerwanych próbach')
  552 | })
  553 | 
  554 | test('what stayed is found by its number, not by its name', async () => {
  555 |   const path = tree('Zmieniany', 8)
  556 |   mkdirSync(`${DISK}Cel A`)
  557 |   await fresh()
  558 |   const started = await agent.ask('move.start', { path, to: `${DISK}Cel A\\kopia`, test: { ...LIMITS, pause: 'copied' } })
  559 |   await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  560 |   agent.child.kill('SIGKILL')
  561 |   await agent.gone()
  562 |   // The folder above has another name now, and somebody has worked on the copy.
  563 |   renameSync(`${DISK}Cel A`, `${DISK}Cel B`)
  564 |   const [name] = readdirSync(`${DISK}Cel B`)
  565 |   expect(name).toMatch(TEMPORARY)
  566 |   const copy = `${DISK}Cel B\\${name}`
  567 |   writeFileSync(`${copy}\\Pusty\\praca.docx`, 'praca')
  568 |   await fresh()
  569 |   expect(await left()).toEqual([copy])
  570 |   await sleep(1000)
  571 |   expect(statSync(`${copy}\\Pusty\\praca.docx`).size).toBe(5)
  572 |   // Given a name it is somebody's folder, and another one under the old name never was this program's.
  573 |   renameSync(copy, `${DISK}Cel B\\moja`)
  574 |   mkdirSync(copy)
  575 |   writeFileSync(`${copy}\\cudzy.txt`, 'cudze')
  576 |   expect(await left()).toEqual([])
  577 |   expect(existsSync(`${copy}\\cudzy.txt`) && existsSync(`${DISK}Cel B\\moja\\Pusty\\praca.docx`)).toBe(true)
  578 | })
  579 | 
  580 | test('only in the cloud: asks the cloud, refuses what it does not have yet, downloads nothing', async () => {
  581 |   const cloud = `${FROM}\\chmura`
  582 |   proba('cloud-make', cloud)
  583 |   try {
  584 |     interface One { state: number; here: number; pin: string; recall: boolean }
  585 |     const states = (): Record<string, One> =>
  586 |       Object.fromEntries(proba('cloud-state', cloud).trim().split(/\r?\n/).map((l) => l.split('|')).map(([n, s, h, p, r]) => [n!, { state: Number(s), here: Number(h), pin: p!, recall: r === 'recall' }]))
  587 |     const before = states()
  588 |     console.log(JSON.stringify(before))
  589 |     await fresh()
  590 |     const free = (path: string): Promise<Line> => agent.ask('cloud.free', { path, test: LIMITS })
  591 |     const refused = async (name: string, why: string): Promise<void> => {
  592 |       const r = await free(`${cloud}\\${name}`)
  593 |       expect.soft(r, name).toMatchObject({ ok: false, code: 'odmowa' })
  594 |       expect.soft(String(r.error), name).toContain(why)
  595 |       expect.soft(states()[name], name).toEqual(before[name])
  596 |     }
  597 |     await refused('niezsynchronizowany.bin', 'ostatnich zmian')
  598 |     await refused('nowy.bin', 'nie ma jeszcze tego pliku')
  599 |     writeFileSync(`${FROM}\\zwykły poza chmurą.txt`, 'x')
  600 |     const outside = await free(`${FROM}\\zwykły poza chmurą.txt`)
  601 |     expect(outside).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie wie nic o jego kopii') })
  602 |     expect(await free(tree('Zmieniany', 8))).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie ma plików z chmury') })
  603 | 
  604 |     expect(await free(`${cloud}\\zsynchronizowany.bin`)).toMatchObject({ ok: true, freed: 1, skipped: 0 })
  605 |     expect(await free(`${cloud}\\przypięty.bin`)).toMatchObject({ ok: true, freed: 1 })
  606 |     expect(await free(`${cloud}\\tylko w chmurze.bin`)).toMatchObject({ ok: true, freed: 0, already: 1, bytes: 0 })
  607 |     let now = states()
  608 |     expect(now['zsynchronizowany.bin']!.pin).toBe('unpinned')
  609 |     expect(now['przypięty.bin']!.pin).toBe('unpinned')
  610 | 
  611 |     const all = (await free(`${cloud}\\Folder`)) as unknown as CloudFreed & Line
  612 |     console.log(JSON.stringify(all))
  613 |     expect(all).toMatchObject({ ok: true, freed: 2, already: 1, skipped: 2 })
  614 |     expect(all.reasons.map((r) => r.count)).toEqual([1, 1])
  615 |     expect(all.bytes).toBeGreaterThanOrEqual(600_000)
  616 |     now = states()
  617 |     expect(now['Folder\\Głębiej']!.pin).not.toBe('pinned')
  618 |     expect(now['Folder\\Głębiej\\przypięty.bin']!.pin).toBe('unpinned')
  619 |     for (const n of ['Folder\\nowy.bin', 'Folder\\Głębiej\\niezsynchronizowany.bin']) expect(now[n], n).toEqual(before[n])
  620 |     // Nobody stands behind this cloud, so a fetched file would show as an error, and one byte of it as space on the disk.
  621 |     for (const n of ['tylko w chmurze.bin', 'Folder\\tylko w chmurze.bin']) expect(now[n], n).toMatchObject({ here: 0, recall: true })
  622 | 
  623 |     // Nothing of a cloud moves to another disk.
  624 |     for (const p of [`${cloud}\\zsynchronizowany.bin`, `${cloud}\\nowy.bin`, `${cloud}\\Folder`, cloud]) expect(await move(p, `${DISK}z chmury`), p).toMatchObject({ code: 'odmowa' })
  625 |     expect(states()['tylko w chmurze.bin']).toMatchObject({ here: 0, recall: true })
  626 |   } finally {
  627 |     proba('cloud-forget', cloud)
  628 |   }
  629 | })
  630 | 
```