# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same
- Location: tests\windows\quarantine.spec.ts:582:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
    "1140416d846dbec5e3b0c44298fc1c149afbf4c8996fb924",
-   "aa17ff88961fa467d3eb113d97df752d0817321d2450d991",
+   "aa17ff88961fa46782b138f94e66cf8afd59d183c9cfeaa1",
  ]
```

# Test source

```ts
  498 |   // The same name, the same size, another file.
  499 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  500 |   file(`${dir}\\plik`)
  501 |   file(`${dir}\\Folder\\b`)
  502 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  503 |   // A folder swapped for another one with the same content.
  504 |   const [again] = await measure(`${dir}\\Folder`)
  505 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  506 |   mkdirSync(`${dir}\\Folder`)
  507 |   file(`${dir}\\Folder\\a`)
  508 |   file(`${dir}\\Folder\\b`)
  509 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  510 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  511 |   expect(await list()).toEqual([])
  512 |   expect(held()).toEqual([])
  513 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  514 | })
  515 | 
  516 | const waitFor = async (path: string): Promise<void> => {
  517 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  518 | }
  519 | 
  520 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  521 |   const dir = fresh('Wyscig')
  522 |   const target = fresh('Cel')
  523 |   mkdirSync(`${dir}\\a`)
  524 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  525 |   file(`${target}\\plik.txt`, 'cenny')
  526 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  527 |     const [m] = await measure(what)
  528 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  529 |     const answer = putAs([wish(m!)])
  530 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  531 |     answer.catch(() => null)
  532 |     await waitFor(`${POINT}.here`)
  533 |     swap()
  534 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  535 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  536 |     await ready()
  537 |   }
  538 |   await swapped(inside, () => {
  539 |     // Windows itself does not let anybody rename a folder while something in it is open.
  540 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  541 |     renameSync(inside, `${inside}.mój`)
  542 |     file(inside, 'mój')
  543 |   })
  544 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  545 |   await swapped(inside, () => {
  546 |     rmSync(inside)
  547 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  548 |   })
  549 |   await swapped(`${dir}\\a`, () => {
  550 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  551 |     symlinkSync(target, `${dir}\\a`, 'junction')
  552 |   })
  553 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  554 |   expect(await list()).toEqual([])
  555 | })
  556 | 
  557 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  558 |   const dir = fresh('Trzymane')
  559 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  560 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  561 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  562 |     const [m] = await measure(what)
  563 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  564 |     const answer = putAs([wish(m!)])
  565 |     answer.catch(() => null)
  566 |     await waitFor(`${POINT}.here`)
  567 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  568 |     // At the same time: only one operation that changes anything.
  569 |     const other = await Pipe.open(TEST)
  570 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  571 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  572 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  573 |     other.close()
  574 |     const [r] = await answer
  575 |     expect(r!.error).toBeUndefined()
  576 |     await ready()
  577 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  578 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  579 |   }
  580 | })
  581 | 
  582 | test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  583 |   const dir = fresh('Znacznik')
  584 |   const folder = `${dir}\\Folder`
  585 |   mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  586 |   const inside = `${folder}\\Głębiej\\plik.txt`
  587 |   const alone = `${dir}\\sam.txt`
  588 |   const both = (text: string): void => {
  589 |     for (const p of [inside, alone]) writeFileSync(p, text)
  590 |   }
  591 |   both('treść 0')
  592 |   file(`${folder}\\inny.txt`, 'inny')
  593 |   const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  594 |   const before = await stamps()
  595 |   // To read and to copy is not to change.
  596 |   copyFileSync(alone, `${dir}\\kopia.txt`)
  597 |   cpSync(folder, `${dir}\\Kopia`, { recursive: true })
> 598 |   expect(await stamps()).toEqual(before)
      |                          ^ Error: expect(received).toEqual(expected) // deep equality
  599 |   const steps: [string, () => void][] = [
  600 |     ['treść tej samej długości', () => both('treść 1')],
  601 |     ['treść i dawna data zmiany', () => {
  602 |       const times = [inside, alone].map((p) => statSync(p))
  603 |       both('treść 2')
  604 |       for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
  605 |     }],
  606 |     ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
  607 |     ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
  608 |     ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  609 |   ]
  610 |   for (const [what, change] of steps) {
  611 |     const items = await measure(alone, folder)
  612 |     change()
  613 |     expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
  614 |     expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  615 |   }
  616 |   // Two files of one folder change names with each other: the same files, the same size.
  617 |   const [m] = await measure(folder)
  618 |   renameSync(`${folder}\\inny.txt`, `${folder}\\x`)
  619 |   renameSync(inside, `${folder}\\inny.txt`)
  620 |   renameSync(`${folder}\\x`, inside)
  621 |   expect((await putAs([exact(m!)]))[0]).toMatchObject({ code: 'zmienione' })
  622 |   expect(await list()).toEqual([])
  623 | 
  624 |   // Without the mark such a write goes unnoticed: this is what it is for.
  625 |   run('attrib.exe', ['-H', alone])
  626 |   const [old] = await measure(alone)
  627 |   writeFileSync(alone, 'treść 9')
  628 |   const [r] = await putAs([wish(old!)])
  629 |   expect(r!.error).toBeUndefined()
  630 |   await back(r!.id!)
  631 |   for (const stamp of ['', 'x', 'A'.repeat(48), 5, {}]) expect(await pipe.ask('q.put', { items: [{ ...wish(old!), stamp }], reason: 'x', keep: [] }), String(stamp)).toMatchObject({ ok: false, code: 'argument' })
  632 | })
  633 | 
  634 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  635 |   const dir = fresh('Ostatnia chwila')
  636 |   const folder = `${dir}\\Folder`
  637 |   mkdirSync(folder)
  638 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  639 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  640 |     const [m] = await measure(folder)
  641 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  642 |     const answer = putAs([exact(m!)])
  643 |     answer.catch(() => null)
  644 |     await waitFor(`${POINT}.here`)
  645 |     work()
  646 |     const [r] = await answer
  647 |     await ready()
  648 |     return r!
  649 |   }
  650 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  651 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  652 |   expect(r.id).toBeUndefined()
  653 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  654 |   expect(await list()).toEqual([])
  655 |   expect(held()).toEqual([])
  656 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  657 | 
  658 |   // It cannot go back, because its place is a link now: the answer says where it is.
  659 |   const target = fresh('Cel')
  660 |   const stays = await paused('put.compare', () => {
  661 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  662 |     renameSync(dir, `${dir} inna`)
  663 |     symlinkSync(target, dir, 'junction')
  664 |   })
  665 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  666 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  667 |   expect(readdirSync(target)).toEqual([])
  668 |   rmSync(dir)
  669 |   renameSync(`${dir} inna`, dir)
  670 |   await back(stays.id!)
  671 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  672 | })
  673 | 
  674 | // ------------------------------------------------------------------ chance: one seed for every random number
  675 | 
  676 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  677 | function chance(seed: number): () => number {
  678 |   let a = seed >>> 0
  679 |   return () => {
  680 |     a = (a + 0x6d2b79f5) >>> 0
  681 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  682 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  683 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  684 |   }
  685 | }
  686 | 
  687 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  688 |   test.setTimeout(15 * 60_000)
  689 |   const dir = fresh('Podmiany')
  690 |   const target = fresh('Cel')
  691 |   mkdirSync(`${dir}\\real`)
  692 |   file(`${dir}\\real\\plik.txt`, 'mój')
  693 |   file(`${target}\\plik.txt`, 'cenny')
  694 |   symlinkSync(target, `${dir}\\link`, 'junction')
  695 |   const swap = `
  696 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  697 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  698 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
```