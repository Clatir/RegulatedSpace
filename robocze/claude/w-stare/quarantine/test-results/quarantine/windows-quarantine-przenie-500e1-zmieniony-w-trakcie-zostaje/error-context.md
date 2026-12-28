# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> przeniesienie na inny dysk: kopiowanie nie zmienia znacznika, więc oryginał idzie do kwarantanny, a zmieniony w trakcie zostaje
- Location: tests\windows\quarantine.spec.ts:656:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  566 |     const [m] = await measure(what)
  567 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  568 |     const answer = putAs([wish(m!)])
  569 |     answer.catch(() => null)
  570 |     await waitFor(`${POINT}.here`)
  571 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  572 |     // At the same time: only one operation that changes anything.
  573 |     const other = await Pipe.open(TEST)
  574 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  575 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  576 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  577 |     other.close()
  578 |     const [r] = await answer
  579 |     expect(r!.error).toBeUndefined()
  580 |     await ready()
  581 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  582 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  583 |   }
  584 | })
  585 | 
  586 | test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  587 |   const dir = fresh('Znacznik')
  588 |   const folder = `${dir}\\Folder`
  589 |   mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  590 |   const inside = `${folder}\\Głębiej\\plik.txt`
  591 |   const alone = `${dir}\\sam.txt`
  592 |   const both = (text: string): void => {
  593 |     for (const p of [inside, alone]) writeFileSync(p, text)
  594 |   }
  595 |   both('treść 0')
  596 |   file(`${folder}\\inny.txt`, 'inny')
  597 |   const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  598 |   const before = await stamps()
  599 |   // To read and to copy is not to change.
  600 |   copyFileSync(alone, `${dir}\\kopia.txt`)
  601 |   cpSync(folder, `${dir}\\Kopia`, { recursive: true })
  602 |   expect(await stamps()).toEqual(before)
  603 |   const steps: [string, () => void][] = [
  604 |     ['treść tej samej długości', () => both('treść 1')],
  605 |     ['treść i dawna data zmiany', () => {
  606 |       const times = [inside, alone].map((p) => statSync(p))
  607 |       both('treść 2')
  608 |       for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
  609 |     }],
  610 |     ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
  611 |     ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
  612 |     ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  613 |   ]
  614 |   for (const [what, change] of steps) {
  615 |     const items = await measure(alone, folder)
  616 |     change()
  617 |     expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
  618 |     expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  619 |   }
  620 |   // Two files of one folder change names with each other: the same files, the same size.
  621 |   const [m] = await measure(folder)
  622 |   renameSync(`${folder}\\inny.txt`, `${folder}\\x`)
  623 |   renameSync(inside, `${folder}\\inny.txt`)
  624 |   renameSync(`${folder}\\x`, inside)
  625 |   expect((await putAs([exact(m!)]))[0]).toMatchObject({ code: 'zmienione' })
  626 |   expect(await list()).toEqual([])
  627 | 
  628 |   // Without the mark such a write goes unnoticed: this is what it is for.
  629 |   run('attrib.exe', ['-H', alone])
  630 |   const [old] = await measure(alone)
  631 |   writeFileSync(alone, 'treść 9')
  632 |   const [r] = await putAs([wish(old!)])
  633 |   expect(r!.error).toBeUndefined()
  634 |   await back(r!.id!)
  635 |   for (const stamp of ['', 'x', 'A'.repeat(48), 5, {}]) expect(await pipe.ask('q.put', { items: [{ ...wish(old!), stamp }], reason: 'x', keep: [] }), String(stamp)).toMatchObject({ ok: false, code: 'argument' })
  636 | })
  637 | 
  638 | test('znacznik nie zmienia się sam: Windows zapisuje daty folderów w tablicy plików dopiero po chwili', async () => {
  639 |   const dir = fresh('Znacznik sam')
  640 |   const paths = Array.from({ length: 100 }, (_, i) => `${dir}\\f${i}`)
  641 |   for (const p of paths) {
  642 |     mkdirSync(`${p}\\w`, { recursive: true })
  643 |     for (const n of ['p0', 'w\\p1', 'p2']) writeFileSync(`${p}\\${n}`, n)
  644 |   }
  645 |   const first = (await measure(...paths)).map((m) => m.stamp)
  646 |   for (const ms of [0, 500, 6000]) {
  647 |     await sleep(ms)
  648 |     expect((await measure(...paths)).filter((m, i) => m.stamp !== first[i]).map((m) => m.path), `po ${ms} ms`).toEqual([])
  649 |   }
  650 |   // Something was there and is gone: the folder itself says so.
  651 |   writeFileSync(`${paths[0]}\\w\\nowy`, 'x')
  652 |   rmSync(`${paths[0]}\\w\\nowy`)
  653 |   expect((await measure(paths[0]!))[0]!.stamp).not.toBe(first[0])
  654 | })
  655 | 
  656 | test('przeniesienie na inny dysk: kopiowanie nie zmienia znacznika, więc oryginał idzie do kwarantanny, a zmieniony w trakcie zostaje', async () => {
  657 |   const dir = fresh('Na inny dysk')
  658 |   const target = `${ROOT}\\na-inny-dysk`
  659 |   rmSync(target, { recursive: true, force: true })
  660 |   mkdirSync(target)
  661 |   const agent = Agent.open('helper-test')
  662 |   try {
  663 |     expect(await agent.ask('init')).toMatchObject({ ok: true })
  664 |     const move = async (path: string, to: string): Promise<Line> => {
  665 |       const from = agent.lines.length
> 666 |       expect(await agent.ask('move.start', { path, to, test: { from: DRIVE, to: target } })).toMatchObject({ ok: true })
      |                                                                                              ^ Error: expect(received).toMatchObject(expected)
  667 |       return agent.until((l) => agent.lines.indexOf(l) >= from && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
  668 |     }
  669 |     for (const name of ['Album', 'sam.bin', 'Zmieniony']) {
  670 |       const path = `${dir}\\${name}`
  671 |       if (name === 'sam.bin') writeFileSync(path, Buffer.alloc(3_000_000, 7))
  672 |       else {
  673 |         mkdirSync(`${path}\\Głębiej`, { recursive: true })
  674 |         for (const n of ['a.txt', 'Głębiej\\b.txt']) writeFileSync(`${path}\\${n}`, n)
  675 |         writeFileSync(`${path}\\a.txt:strumień`, 'x')
  676 |       }
  677 |       // The order of the window: counted, copied, given to the quarantine with the mark of the count.
  678 |       const [before] = await measure(path)
  679 |       expect(before!.stamp).toMatch(/^[0-9a-f]{48}$/)
  680 |       const done = await move(path, `${target}\\${name}`)
  681 |       expect(done).toMatchObject({ type: 'move.done', record: before!.record, seq: before!.seq })
  682 |       expect((await measure(path))[0]!.stamp, name).toBe(before!.stamp)
  683 |       if (name === 'Zmieniony') {
  684 |         writeFileSync(`${path}\\Głębiej\\b.txt`, 'nowa treść')
  685 |         expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
  686 |         expect(readFileSync(`${path}\\Głębiej\\b.txt`, 'utf8')).toBe('nowa treść')
  687 |       } else {
  688 |         const [r] = await moved([exact(before!)])
  689 |         expect(existsSync(path)).toBe(false)
  690 |         await back(r!.id!)
  691 |         expect(existsSync(path)).toBe(true)
  692 |       }
  693 |       expect(existsSync(`${target}\\${name}`)).toBe(true)
  694 |     }
  695 |   } finally {
  696 |     await agent.close()
  697 |     rmSync(target, { recursive: true, force: true })
  698 |   }
  699 | })
  700 | 
  701 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  702 |   const dir = fresh('Ostatnia chwila')
  703 |   const folder = `${dir}\\Folder`
  704 |   mkdirSync(folder)
  705 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  706 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  707 |     const [m] = await measure(folder)
  708 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  709 |     const answer = putAs([exact(m!)])
  710 |     answer.catch(() => null)
  711 |     await waitFor(`${POINT}.here`)
  712 |     work()
  713 |     const [r] = await answer
  714 |     await ready()
  715 |     return r!
  716 |   }
  717 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  718 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  719 |   expect(r.id).toBeUndefined()
  720 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  721 |   expect(await list()).toEqual([])
  722 |   expect(held()).toEqual([])
  723 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  724 | 
  725 |   // It cannot go back, because its place is a link now: the answer says where it is.
  726 |   const target = fresh('Cel')
  727 |   const stays = await paused('put.compare', () => {
  728 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  729 |     renameSync(dir, `${dir} inna`)
  730 |     symlinkSync(target, dir, 'junction')
  731 |   })
  732 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  733 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  734 |   expect(readdirSync(target)).toEqual([])
  735 |   rmSync(dir)
  736 |   renameSync(`${dir} inna`, dir)
  737 |   await back(stays.id!)
  738 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  739 | })
  740 | 
  741 | // ------------------------------------------------------------------ chance: one seed for every random number
  742 | 
  743 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  744 | function chance(seed: number): () => number {
  745 |   let a = seed >>> 0
  746 |   return () => {
  747 |     a = (a + 0x6d2b79f5) >>> 0
  748 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  749 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  750 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  751 |   }
  752 | }
  753 | 
  754 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  755 |   test.setTimeout(15 * 60_000)
  756 |   const dir = fresh('Podmiany')
  757 |   const target = fresh('Cel')
  758 |   mkdirSync(`${dir}\\real`)
  759 |   file(`${dir}\\real\\plik.txt`, 'mój')
  760 |   file(`${target}\\plik.txt`, 'cenny')
  761 |   symlinkSync(target, `${dir}\\link`, 'junction')
  762 |   const swap = `
  763 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  764 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  765 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  766 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
```