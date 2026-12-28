# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim
- Location: tests\windows\quarantine.spec.ts:530:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "T:\\Trzymane\\a\\b\\plik.txt"
Received: undefined
```

# Test source

```ts
  450 |     writeFileSync('U:\\plik.txt', 'x')
  451 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  452 |       expect(r).toMatchObject({ code: 'odmowa' })
  453 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  454 |     }
  455 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  456 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  457 |   } finally {
  458 |     detach(image)
  459 |   }
  460 | })
  461 | 
  462 | // ------------------------------------------------------------------ what changed since the scan
  463 | 
  464 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  465 |   const dir = fresh('Zmiany')
  466 |   mkdirSync(`${dir}\\Folder`)
  467 |   file(`${dir}\\Folder\\a`)
  468 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  469 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  470 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  471 |   // The same name, the same size, another file.
  472 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  473 |   file(`${dir}\\plik`)
  474 |   file(`${dir}\\Folder\\b`)
  475 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  476 |   // A folder swapped for another one with the same content.
  477 |   const [again] = await measure(`${dir}\\Folder`)
  478 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  479 |   mkdirSync(`${dir}\\Folder`)
  480 |   file(`${dir}\\Folder\\a`)
  481 |   file(`${dir}\\Folder\\b`)
  482 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  483 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  484 |   expect(await list()).toEqual([])
  485 |   expect(held()).toEqual([])
  486 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  487 | })
  488 | 
  489 | const waitFor = async (path: string): Promise<void> => {
  490 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  491 | }
  492 | 
  493 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  494 |   const dir = fresh('Wyscig')
  495 |   const target = fresh('Cel')
  496 |   mkdirSync(`${dir}\\a`)
  497 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  498 |   file(`${target}\\plik.txt`, 'cenny')
  499 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  500 |     const [m] = await measure(what)
  501 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  502 |     const answer = putAs([wish(m!)])
  503 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  504 |     answer.catch(() => null)
  505 |     await waitFor(`${POINT}.here`)
  506 |     swap()
  507 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  508 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  509 |     await ready()
  510 |   }
  511 |   await swapped(inside, () => {
  512 |     // Windows itself does not let anybody rename a folder while something in it is open.
  513 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  514 |     renameSync(inside, `${inside}.mój`)
  515 |     file(inside, 'mój')
  516 |   })
  517 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  518 |   await swapped(inside, () => {
  519 |     rmSync(inside)
  520 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  521 |   })
  522 |   await swapped(`${dir}\\a`, () => {
  523 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  524 |     symlinkSync(target, `${dir}\\a`, 'junction')
  525 |   })
  526 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  527 |   expect(await list()).toEqual([])
  528 | })
  529 | 
  530 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  531 |   const dir = fresh('Trzymane')
  532 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  533 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  534 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  535 |     const [m] = await measure(what)
  536 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  537 |     const answer = putAs([wish(m!)])
  538 |     answer.catch(() => null)
  539 |     await waitFor(`${POINT}.here`)
  540 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  541 |     // At the same time: only one operation that changes anything.
  542 |     const other = await Pipe.open(TEST)
  543 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  544 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  545 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  546 |     other.close()
  547 |     const [r] = await answer
  548 |     expect(r!.error).toBeUndefined()
  549 |     await ready()
> 550 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
      |                                              ^ Error: expect(received).toBe(expected) // Object.is equality
  551 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  552 |   }
  553 | })
  554 | 
  555 | // ------------------------------------------------------------------ chance: one seed for every random number
  556 | 
  557 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  558 | function chance(seed: number): () => number {
  559 |   let a = seed >>> 0
  560 |   return () => {
  561 |     a = (a + 0x6d2b79f5) >>> 0
  562 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  563 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  564 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  565 |   }
  566 | }
  567 | 
  568 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  569 |   test.setTimeout(15 * 60_000)
  570 |   const dir = fresh('Podmiany')
  571 |   const target = fresh('Cel')
  572 |   mkdirSync(`${dir}\\real`)
  573 |   file(`${dir}\\real\\plik.txt`, 'mój')
  574 |   file(`${target}\\plik.txt`, 'cenny')
  575 |   symlinkSync(target, `${dir}\\link`, 'junction')
  576 |   const swap = `
  577 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  578 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  579 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); move('a', 'real'); move('link', 'a'); move('a', 'link'); n++ }
  580 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  581 |   const [real] = await measure(`${dir}\\real`)
  582 |   const [cenny] = await measure(target)
  583 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  584 |   const codes: Record<string, number> = {}
  585 |   try {
  586 |     for (let i = 0; i < 150; i++) {
  587 |       // Even what the foreign program would like: the numbers of the target itself.
  588 |       const w = i % 3 === 0 ? cenny! : real!
  589 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  590 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  591 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  592 |       if (!r!.id) continue
  593 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  594 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  595 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  596 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  597 |     }
  598 |   } finally {
  599 |     file(`${dir}\\stop`)
  600 |     await new Promise((r) => worker.on('exit', r))
  601 |   }
  602 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  603 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  604 |   expect(await list()).toEqual([])
  605 | })
  606 | 
  607 | // ------------------------------------------------------------------ foreign things in the quarantine
  608 | 
  609 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  610 |   const dir = fresh('Obce')
  611 |   const target = fresh('Cel')
  612 |   file(`${target}\\cenne.txt`, 'cenne')
  613 |   for (const [what, make] of [
  614 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  615 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  616 |     ['plik', () => void file(HOLD, 'plik')]
  617 |   ] as const) {
  618 |     rmSync(HOLD, { recursive: true, force: true })
  619 |     make()
  620 |     expect(await list(), what).toEqual([])
  621 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  622 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  623 |     expect(old, what).toHaveLength(1)
  624 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  625 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  626 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  627 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  628 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  629 |     rmSync(DRIVE + old[0]!, { recursive: true, force: true })
  630 |     await restore(r!.id!)
  631 |   }
  632 |   expect(psAs(owner, `[IO.File]::WriteAllText('${HOLD}\\x', 'x'); Say 'zapisane'`)).toMatch(/BŁĄD UnauthorizedAccess/)
  633 |   expect(psAs(owner, `Rename-Item '${HOLD}' 'inna'; Say 'zmieniona'`)).toMatch(/BŁĄD/)
  634 | })
  635 | 
  636 | test('podrobiony i zmieniony opis nie wstawia pliku w obce miejsce i niczego nie usuwa', async () => {
  637 |   const dir = fresh('Opisy')
  638 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  639 |   const id = r!.id!
  640 |   const meta = `${HOLD}\\${id}\\meta.json`
  641 |   const original = readFileSync(meta, 'utf8')
  642 |   const change = (work: (m: Record<string, unknown> & { parents: { name: string; security: string }[] }) => void): void => {
  643 |     const m = JSON.parse(original) as Record<string, unknown> & { parents: { name: string; security: string }[] }
  644 |     work(m)
  645 |     // Over the old one, so that Windows itself still is its owner.
  646 |     writeFileSync(meta, JSON.stringify(m))
  647 |   }
  648 |   const root = (JSON.parse(original) as { parents: { security: string }[] }).parents[0]!
  649 |   mkdirSync('T:\\Windows\\System32', { recursive: true })
  650 |   change((m) => { m.path = '\\Windows\\System32\\plik.txt'; m.parents = [root, { ...root, name: 'Windows' }, { ...root, name: 'System32' }] as never })
```