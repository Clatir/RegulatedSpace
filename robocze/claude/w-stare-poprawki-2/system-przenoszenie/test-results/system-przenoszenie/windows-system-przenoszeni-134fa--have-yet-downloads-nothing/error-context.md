# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> only in the cloud: asks the cloud, refuses what it does not have yet, downloads nothing
- Location: tests\windows\system-przenoszenie.spec.ts:595:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

  Object {
    "freed": 1,
    "ok": true,
    "skipped": 0,
-   "unpinned": 0,
  }
```

# Test source

```ts
  519 |   const path = tree('Zabijany', 48)
  520 |   const before = exact(path)
  521 |   const was = picture(path)
  522 |   const target = `${DISK}Zabijany`
  523 |   await fresh()
  524 |   const from = Date.now()
  525 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  526 |   const whole = Date.now() - from
  527 |   wipe(target)
  528 |   await agent.close()
  529 | 
  530 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  531 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  532 |   let state = seed
  533 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  534 |   const seen: Record<string, number> = {}
  535 |   for (let i = 0; i < 36; i++) {
  536 |     const wait = Math.round(random() * whole * 1.05)
  537 |     const killed = Agent.open('helper-test')
  538 |     await killed.ask('init')
  539 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path, to: target, test: LIMITS })}\n`)
  540 |     await sleep(wait)
  541 |     killed.child.kill('SIGKILL')
  542 |     await killed.gone()
  543 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
  544 |     const stayed = leftovers()
  545 |     const done = existsSync(target)
  546 |     const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  547 |     seen[key] = (seen[key] ?? 0) + 1
  548 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  549 |     untouched(path, before, `${what}: oryginał się zmienił`)
  550 |     expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
  551 |     if (done) {
  552 |       // The name comes last; only the mark „to be archived” of the folder itself may still wait.
  553 |       same(picture(target), was, `${what}: niecała kopia pod nazwą docelową`)
  554 |       wipe(target)
  555 |     }
  556 |     await fresh()
  557 |     expect(await left(), what).toEqual(stayed.map((n) => join(DISK, n)))
  558 |     expect(leftovers(), what).toEqual(stayed)
  559 |     for (const n of stayed) wipe(join(DISK, n))
  560 |     await agent.close()
  561 |   }
  562 |   console.log('zabicia:', JSON.stringify(seen))
  563 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  564 |   await fresh()
  565 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  566 |   same(picture(target), was, 'kopia po 36 przerwanych próbach')
  567 | })
  568 | 
  569 | test('what stayed is found by its number, not by its name', async () => {
  570 |   const path = tree('Zmieniany', 8)
  571 |   mkdirSync(`${DISK}Cel A`)
  572 |   await fresh()
  573 |   const started = await agent.ask('move.start', { path, to: `${DISK}Cel A\\kopia`, test: { ...LIMITS, pause: 'copied' } })
  574 |   await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  575 |   agent.child.kill('SIGKILL')
  576 |   await agent.gone()
  577 |   // The folder above has another name now, and somebody has worked on the copy.
  578 |   renameSync(`${DISK}Cel A`, `${DISK}Cel B`)
  579 |   const [name] = readdirSync(`${DISK}Cel B`)
  580 |   expect(name).toMatch(TEMPORARY)
  581 |   const copy = `${DISK}Cel B\\${name}`
  582 |   writeFileSync(`${copy}\\Pusty\\praca.docx`, 'praca')
  583 |   await fresh()
  584 |   expect(await left()).toEqual([copy])
  585 |   await sleep(1000)
  586 |   expect(statSync(`${copy}\\Pusty\\praca.docx`).size).toBe(5)
  587 |   // Given a name it is somebody's folder, and another one under the old name never was this program's.
  588 |   renameSync(copy, `${DISK}Cel B\\moja`)
  589 |   mkdirSync(copy)
  590 |   writeFileSync(`${copy}\\cudzy.txt`, 'cudze')
  591 |   expect(await left()).toEqual([])
  592 |   expect(existsSync(`${copy}\\cudzy.txt`) && existsSync(`${DISK}Cel B\\moja\\Pusty\\praca.docx`)).toBe(true)
  593 | })
  594 | 
  595 | test('only in the cloud: asks the cloud, refuses what it does not have yet, downloads nothing', async () => {
  596 |   const cloud = `${FROM}\\chmura`
  597 |   proba('cloud-make', cloud)
  598 |   try {
  599 |     interface One { state: number; here: number; pin: string; recall: boolean }
  600 |     const states = (): Record<string, One> =>
  601 |       Object.fromEntries(proba('cloud-state', cloud).trim().split(/\r?\n/).map((l) => l.split('|')).map(([n, s, h, p, r]) => [n!, { state: Number(s), here: Number(h), pin: p!, recall: r === 'recall' }]))
  602 |     const before = states()
  603 |     console.log(JSON.stringify(before))
  604 |     await fresh()
  605 |     const free = (path: string): Promise<Line> => agent.ask('cloud.free', { path, test: LIMITS })
  606 |     const refused = async (name: string, why: string): Promise<void> => {
  607 |       const r = await free(`${cloud}\\${name}`)
  608 |       expect.soft(r, name).toMatchObject({ ok: false, code: 'odmowa' })
  609 |       expect.soft(String(r.error), name).toContain(why)
  610 |       expect.soft(states()[name], name).toEqual(before[name])
  611 |     }
  612 |     await refused('niezsynchronizowany.bin', 'ostatnich zmian')
  613 |     await refused('nowy.bin', 'nie ma jeszcze tego pliku')
  614 |     writeFileSync(`${FROM}\\zwykły poza chmurą.txt`, 'x')
  615 |     const outside = await free(`${FROM}\\zwykły poza chmurą.txt`)
  616 |     expect(outside).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie wie nic o jego kopii') })
  617 |     expect(await free(tree('Zmieniany', 8))).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie ma plików z chmury') })
  618 | 
> 619 |     expect(await free(`${cloud}\\zsynchronizowany.bin`)).toMatchObject({ ok: true, freed: 1, skipped: 0, unpinned: 0 })
      |                                                          ^ Error: expect(received).toMatchObject(expected)
  620 |     // „Always keep on this device” goes away with it, and the answer says so.
  621 |     expect(await free(`${cloud}\\przypięty.bin`)).toMatchObject({ ok: true, freed: 1, unpinned: 1 })
  622 |     expect(await free(`${cloud}\\tylko w chmurze.bin`)).toMatchObject({ ok: true, freed: 0, already: 1, bytes: 0 })
  623 |     let now = states()
  624 |     expect(now['zsynchronizowany.bin']!.pin).toBe('unpinned')
  625 |     expect(now['przypięty.bin']!.pin).toBe('unpinned')
  626 | 
  627 |     const all = (await free(`${cloud}\\Folder`)) as unknown as CloudFreed & Line
  628 |     console.log(JSON.stringify(all))
  629 |     expect(all).toMatchObject({ ok: true, freed: 2, already: 1, skipped: 2, unpinned: 2 })
  630 |     expect(all.reasons.map((r) => r.count)).toEqual([1, 1])
  631 |     expect(all.bytes).toBeGreaterThanOrEqual(600_000)
  632 |     now = states()
  633 |     expect(now['Folder\\Głębiej']!.pin).not.toBe('pinned')
  634 |     expect(now['Folder\\Głębiej\\przypięty.bin']!.pin).toBe('unpinned')
  635 |     for (const n of ['Folder\\nowy.bin', 'Folder\\Głębiej\\niezsynchronizowany.bin']) expect(now[n], n).toEqual(before[n])
  636 |     // Nobody stands behind this cloud, so a fetched file would show as an error, and one byte of it as space on the disk.
  637 |     for (const n of ['tylko w chmurze.bin', 'Folder\\tylko w chmurze.bin']) expect(now[n], n).toMatchObject({ here: 0, recall: true })
  638 | 
  639 |     // Code stays on the disk, whole: alone, from inside and as a part of a bigger folder.
  640 |     const code = Object.entries(states()).filter(([n]) => /^Praca\\(Repo|Projekt)/.test(n))
  641 |     expect(code).toHaveLength(8)
  642 |     await refused('Praca\\Repo', 'repozytorium kodu')
  643 |     await refused('Praca\\Repo\\kod.bin', 'repozytorium kodu')
  644 |     await refused('Praca\\Repo\\.git\\HEAD', 'repozytorium kodu')
  645 |     await refused('Praca\\Projekt', 'z kodem')
  646 |     await refused('Praca\\Projekt\\node_modules\\paczka.bin', 'z kodem')
  647 |     const work = (await free(`${cloud}\\Praca`)) as unknown as CloudFreed & Line
  648 |     expect(work).toMatchObject({ ok: true, freed: 1, skipped: 2, unpinned: 0 })
  649 |     expect(work.reasons.map((r) => r.example).sort()).toEqual([`${cloud}\\Praca\\Projekt`, `${cloud}\\Praca\\Repo`])
  650 |     now = states()
  651 |     expect(now['Praca\\film.bin']!.pin).toBe('unpinned')
  652 |     for (const [n, was] of code) expect(now[n], n).toEqual(was)
  653 | 
  654 |     // Nothing of a cloud moves to another disk.
  655 |     for (const p of [`${cloud}\\zsynchronizowany.bin`, `${cloud}\\nowy.bin`, `${cloud}\\Folder`, cloud]) expect(await move(p, `${DISK}z chmury`), p).toMatchObject({ code: 'odmowa' })
  656 |     expect(states()['tylko w chmurze.bin']).toMatchObject({ here: 0, recall: true })
  657 |   } finally {
  658 |     proba('cloud-forget', cloud)
  659 |   }
  660 | })
  661 | 
```