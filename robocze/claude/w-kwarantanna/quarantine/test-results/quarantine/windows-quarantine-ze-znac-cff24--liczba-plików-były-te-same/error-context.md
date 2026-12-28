# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same
- Location: tests\windows\quarantine.spec.ts:600:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
    "909810b0351387cbe3b0c44298fc1c149afbf4c8996fb924",
-   "7e99a3bf23579688893e8aa8b039a8c11c6ca540899fb388",
+   "5da32dca845fa951b4e8c29996922159d336c9bde41c2d40",
  ]
```

# Test source

```ts
  516 |   // The same name, the same size, another file.
  517 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  518 |   file(`${dir}\\plik`)
  519 |   file(`${dir}\\Folder\\b`)
  520 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  521 |   // A folder swapped for another one with the same content.
  522 |   const [again] = await measure(`${dir}\\Folder`)
  523 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  524 |   mkdirSync(`${dir}\\Folder`)
  525 |   file(`${dir}\\Folder\\a`)
  526 |   file(`${dir}\\Folder\\b`)
  527 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  528 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  529 |   expect(await list()).toEqual([])
  530 |   expect(held()).toEqual([])
  531 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  532 | })
  533 | 
  534 | const waitFor = async (path: string): Promise<void> => {
  535 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  536 | }
  537 | 
  538 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  539 |   const dir = fresh('Wyscig')
  540 |   const target = fresh('Cel')
  541 |   mkdirSync(`${dir}\\a`)
  542 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  543 |   file(`${target}\\plik.txt`, 'cenny')
  544 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  545 |     const [m] = await measure(what)
  546 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  547 |     const answer = putAs([wish(m!)])
  548 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  549 |     answer.catch(() => null)
  550 |     await waitFor(`${POINT}.here`)
  551 |     swap()
  552 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  553 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  554 |     await ready()
  555 |   }
  556 |   await swapped(inside, () => {
  557 |     // Windows itself does not let anybody rename a folder while something in it is open.
  558 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  559 |     renameSync(inside, `${inside}.mój`)
  560 |     file(inside, 'mój')
  561 |   })
  562 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  563 |   await swapped(inside, () => {
  564 |     rmSync(inside)
  565 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  566 |   })
  567 |   await swapped(`${dir}\\a`, () => {
  568 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  569 |     symlinkSync(target, `${dir}\\a`, 'junction')
  570 |   })
  571 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  572 |   expect(await list()).toEqual([])
  573 | })
  574 | 
  575 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  576 |   const dir = fresh('Trzymane')
  577 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  578 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  579 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  580 |     const [m] = await measure(what)
  581 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  582 |     const answer = putAs([wish(m!)])
  583 |     answer.catch(() => null)
  584 |     await waitFor(`${POINT}.here`)
  585 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  586 |     // At the same time: only one operation that changes anything.
  587 |     const other = await Pipe.open(TEST)
  588 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  589 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  590 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  591 |     other.close()
  592 |     const [r] = await answer
  593 |     expect(r!.error).toBeUndefined()
  594 |     await ready()
  595 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  596 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  597 |   }
  598 | })
  599 | 
  600 | test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  601 |   const dir = fresh('Znacznik')
  602 |   const folder = `${dir}\\Folder`
  603 |   mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  604 |   const inside = `${folder}\\Głębiej\\plik.txt`
  605 |   const alone = `${dir}\\sam.txt`
  606 |   const both = (text: string): void => {
  607 |     for (const p of [inside, alone]) writeFileSync(p, text)
  608 |   }
  609 |   both('treść 0')
  610 |   file(`${folder}\\inny.txt`, 'inny')
  611 |   const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  612 |   const before = await stamps()
  613 |   // To read and to copy is not to change.
  614 |   copyFileSync(alone, `${dir}\\kopia.txt`)
  615 |   cpSync(folder, `${dir}\\Kopia`, { recursive: true })
> 616 |   expect(await stamps()).toEqual(before)
      |                          ^ Error: expect(received).toEqual(expected) // deep equality
  617 |   const steps: [string, () => void][] = [
  618 |     ['treść tej samej długości', () => both('treść 1')],
  619 |     ['treść i dawna data zmiany', () => {
  620 |       const times = [inside, alone].map((p) => statSync(p))
  621 |       both('treść 2')
  622 |       for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
  623 |     }],
  624 |     ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
  625 |     ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
  626 |     ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  627 |   ]
  628 |   for (const [what, change] of steps) {
  629 |     const items = await measure(alone, folder)
  630 |     change()
  631 |     expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
  632 |     expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  633 |   }
  634 |   // Two files of one folder change names with each other: the same files, the same size.
  635 |   const [m] = await measure(folder)
  636 |   renameSync(`${folder}\\inny.txt`, `${folder}\\x`)
  637 |   renameSync(inside, `${folder}\\inny.txt`)
  638 |   renameSync(`${folder}\\x`, inside)
  639 |   expect((await putAs([exact(m!)]))[0]).toMatchObject({ code: 'zmienione' })
  640 |   expect(await list()).toEqual([])
  641 | 
  642 |   // Without the mark such a write goes unnoticed: this is what it is for.
  643 |   run('attrib.exe', ['-H', alone])
  644 |   const [old] = await measure(alone)
  645 |   writeFileSync(alone, 'treść 9')
  646 |   const [r] = await putAs([wish(old!)])
  647 |   expect(r!.error).toBeUndefined()
  648 |   await back(r!.id!)
  649 |   for (const stamp of ['', 'x', 'A'.repeat(48), 5, {}]) expect(await pipe.ask('q.put', { items: [{ ...wish(old!), stamp }], reason: 'x', keep: [] }), String(stamp)).toMatchObject({ ok: false, code: 'argument' })
  650 | })
  651 | 
  652 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  653 |   const dir = fresh('Ostatnia chwila')
  654 |   const folder = `${dir}\\Folder`
  655 |   mkdirSync(folder)
  656 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  657 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  658 |     const [m] = await measure(folder)
  659 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  660 |     const answer = putAs([exact(m!)])
  661 |     answer.catch(() => null)
  662 |     await waitFor(`${POINT}.here`)
  663 |     work()
  664 |     const [r] = await answer
  665 |     await ready()
  666 |     return r!
  667 |   }
  668 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  669 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  670 |   expect(r.id).toBeUndefined()
  671 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  672 |   expect(await list()).toEqual([])
  673 |   expect(held()).toEqual([])
  674 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  675 | 
  676 |   // It cannot go back, because its place is a link now: the answer says where it is.
  677 |   const target = fresh('Cel')
  678 |   const stays = await paused('put.compare', () => {
  679 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  680 |     renameSync(dir, `${dir} inna`)
  681 |     symlinkSync(target, dir, 'junction')
  682 |   })
  683 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  684 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  685 |   expect(readdirSync(target)).toEqual([])
  686 |   rmSync(dir)
  687 |   renameSync(`${dir} inna`, dir)
  688 |   await back(stays.id!)
  689 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  690 | })
  691 | 
  692 | // ------------------------------------------------------------------ chance: one seed for every random number
  693 | 
  694 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  695 | function chance(seed: number): () => number {
  696 |   let a = seed >>> 0
  697 |   return () => {
  698 |     a = (a + 0x6d2b79f5) >>> 0
  699 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  700 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  701 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  702 |   }
  703 | }
  704 | 
  705 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  706 |   test.setTimeout(15 * 60_000)
  707 |   const dir = fresh('Podmiany')
  708 |   const target = fresh('Cel')
  709 |   mkdirSync(`${dir}\\real`)
  710 |   file(`${dir}\\real\\plik.txt`, 'mój')
  711 |   file(`${target}\\plik.txt`, 'cenny')
  712 |   symlinkSync(target, `${dir}\\link`, 'junction')
  713 |   const swap = `
  714 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  715 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  716 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
```