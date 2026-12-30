# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim
- Location: tests\windows\quarantine.spec.ts:743:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "zajete",
+   "code": "brak",
    "ok": false,
  }
```

# Test source

```ts
  657 | })
  658 | 
  659 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  660 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  661 |   attach(image, 'U', 'exfat')
  662 |   try {
  663 |     writeFileSync('U:\\plik.txt', 'x')
  664 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  665 |       expect(r).toMatchObject({ code: 'odmowa' })
  666 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  667 |     }
  668 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  669 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  670 |   } finally {
  671 |     detach(image)
  672 |   }
  673 | })
  674 | 
  675 | // ------------------------------------------------------------------ what changed since the scan
  676 | 
  677 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  678 |   const dir = fresh('Zmiany')
  679 |   mkdirSync(`${dir}\\Folder`)
  680 |   file(`${dir}\\Folder\\a`)
  681 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  682 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  683 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  684 |   // The same name, the same size, another file.
  685 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  686 |   file(`${dir}\\plik`)
  687 |   file(`${dir}\\Folder\\b`)
  688 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  689 |   // A folder swapped for another one with the same content.
  690 |   const [again] = await measure(`${dir}\\Folder`)
  691 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  692 |   mkdirSync(`${dir}\\Folder`)
  693 |   file(`${dir}\\Folder\\a`)
  694 |   file(`${dir}\\Folder\\b`)
  695 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  696 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  697 |   expect(await list()).toEqual([])
  698 |   expect(held()).toEqual([])
  699 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 2001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  700 | })
  701 | 
  702 | const waitFor = async (path: string): Promise<void> => {
  703 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  704 | }
  705 | 
  706 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  707 |   const dir = fresh('Wyscig')
  708 |   const target = fresh('Cel')
  709 |   mkdirSync(`${dir}\\a`)
  710 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  711 |   file(`${target}\\plik.txt`, 'cenny')
  712 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  713 |     const [m] = await measure(what)
  714 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  715 |     const answer = putAs([wish(m!)])
  716 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  717 |     answer.catch(() => null)
  718 |     await waitFor(`${POINT}.here`)
  719 |     swap()
  720 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  721 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  722 |     await ready()
  723 |   }
  724 |   await swapped(inside, () => {
  725 |     // Windows itself does not let anybody rename a folder while something in it is open.
  726 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  727 |     renameSync(inside, `${inside}.mój`)
  728 |     file(inside, 'mój')
  729 |   })
  730 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  731 |   await swapped(inside, () => {
  732 |     rmSync(inside)
  733 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  734 |   })
  735 |   await swapped(`${dir}\\a`, () => {
  736 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  737 |     symlinkSync(target, `${dir}\\a`, 'junction')
  738 |   })
  739 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  740 |   expect(await list()).toEqual([])
  741 | })
  742 | 
  743 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  744 |   const dir = fresh('Trzymane')
  745 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  746 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  747 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  748 |     const [m] = await measure(what)
  749 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  750 |     const answer = putAs([wish(m!)])
  751 |     answer.catch(() => null)
  752 |     await waitFor(`${POINT}.here`)
  753 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  754 |     // At the same time: only one operation that changes anything.
  755 |     const other = await Pipe.open(TEST)
  756 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
> 757 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
      |                                                                    ^ Error: expect(received).toMatchObject(expected)
  758 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  759 |     other.close()
  760 |     const [r] = await answer
  761 |     expect(r!.error).toBeUndefined()
  762 |     await ready()
  763 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  764 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  765 |   }
  766 | })
  767 | 
  768 | test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  769 |   const dir = fresh('Znacznik')
  770 |   const folder = `${dir}\\Folder`
  771 |   mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  772 |   const inside = `${folder}\\Głębiej\\plik.txt`
  773 |   const alone = `${dir}\\sam.txt`
  774 |   const both = (text: string): void => {
  775 |     for (const p of [inside, alone]) writeFileSync(p, text)
  776 |   }
  777 |   both('treść 0')
  778 |   file(`${folder}\\inny.txt`, 'inny')
  779 |   const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  780 |   const before = await stamps()
  781 |   // To read and to copy is not to change.
  782 |   copyFileSync(alone, `${dir}\\kopia.txt`)
  783 |   cpSync(folder, `${dir}\\Kopia`, { recursive: true })
  784 |   expect(await stamps()).toEqual(before)
  785 |   const steps: [string, () => void][] = [
  786 |     ['treść tej samej długości', () => both('treść 1')],
  787 |     ['treść i dawna data zmiany', () => {
  788 |       const times = [inside, alone].map((p) => statSync(p))
  789 |       both('treść 2')
  790 |       for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
  791 |     }],
  792 |     ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
  793 |     ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
  794 |     ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  795 |   ]
  796 |   for (const [what, change] of steps) {
  797 |     const items = await measure(alone, folder)
  798 |     change()
  799 |     expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
  800 |     expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  801 |   }
  802 |   // Two files of one folder change names with each other: the same files, the same size.
  803 |   const [m] = await measure(folder)
  804 |   renameSync(`${folder}\\inny.txt`, `${folder}\\x`)
  805 |   renameSync(inside, `${folder}\\inny.txt`)
  806 |   renameSync(`${folder}\\x`, inside)
  807 |   expect((await putAs([exact(m!)]))[0]).toMatchObject({ code: 'zmienione' })
  808 |   expect(await list()).toEqual([])
  809 | 
  810 |   // Without the mark such a write goes unnoticed: this is what it is for.
  811 |   run('attrib.exe', ['-H', alone])
  812 |   const [old] = await measure(alone)
  813 |   writeFileSync(alone, 'treść 9')
  814 |   const [r] = await putAs([wish(old!)])
  815 |   expect(r!.error).toBeUndefined()
  816 |   await back(r!.id!)
  817 |   for (const stamp of ['', 'x', 'A'.repeat(48), 5, {}]) expect(await pipe.ask('q.put', { items: [{ ...wish(old!), stamp }], reason: 'x', keep: [] }), String(stamp)).toMatchObject({ ok: false, code: 'argument' })
  818 | })
  819 | 
  820 | test('znacznik nie zmienia się sam: Windows zapisuje daty folderów w tablicy plików dopiero po chwili', async () => {
  821 |   const dir = fresh('Znacznik sam')
  822 |   const paths = Array.from({ length: 100 }, (_, i) => `${dir}\\f${i}`)
  823 |   for (const p of paths) {
  824 |     mkdirSync(`${p}\\w`, { recursive: true })
  825 |     for (const n of ['p0', 'w\\p1', 'p2']) writeFileSync(`${p}\\${n}`, n)
  826 |   }
  827 |   const first = (await measure(...paths)).map((m) => m.stamp)
  828 |   for (const ms of [0, 500, 6000]) {
  829 |     await sleep(ms)
  830 |     expect((await measure(...paths)).filter((m, i) => m.stamp !== first[i]).map((m) => m.path), `po ${ms} ms`).toEqual([])
  831 |   }
  832 |   // Something was there and is gone: the folder itself says so.
  833 |   writeFileSync(`${paths[0]}\\w\\nowy`, 'x')
  834 |   rmSync(`${paths[0]}\\w\\nowy`)
  835 |   expect((await measure(paths[0]!))[0]!.stamp).not.toBe(first[0])
  836 | })
  837 | 
  838 | test('przeniesienie na inny dysk: kopiowanie nie zmienia znacznika, więc oryginał idzie do kwarantanny, a zmieniony w trakcie zostaje', async () => {
  839 |   const dir = fresh('Na inny dysk')
  840 |   // The test build writes below the place of the test, never into that folder itself.
  841 |   const place = `${ROOT}\\na-inny-dysk`
  842 |   const target = `${place}\\Cel`
  843 |   rmSync(place, { recursive: true, force: true })
  844 |   mkdirSync(target, { recursive: true })
  845 |   let agent = Agent.open('helper-test')
  846 |   try {
  847 |     expect(await agent.ask('init')).toMatchObject({ ok: true })
  848 |     const move = async (path: string, to: string): Promise<Line> => {
  849 |       const from = agent.lines.length
  850 |       const started = await agent.ask('move.start', { path, to, test: { from: DRIVE, to: place } })
  851 |       expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  852 |       return agent.until((l) => agent.lines.indexOf(l) >= from && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
  853 |     }
  854 |     for (const name of ['Album', 'sam.bin', 'Zmieniony']) {
  855 |       const path = `${dir}\\${name}`
  856 |       if (name === 'sam.bin') writeFileSync(path, Buffer.alloc(3_000_000, 7))
  857 |       else {
```