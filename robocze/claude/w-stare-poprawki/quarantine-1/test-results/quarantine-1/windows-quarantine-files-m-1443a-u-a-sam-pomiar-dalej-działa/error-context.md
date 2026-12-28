# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> files.measure przed przeniesieniem: folder programu znanego tylko z ikony jest odrzucany od razu, a sam pomiar dalej działa
- Location: tests\windows\quarantine.spec.ts:720:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 7

  Object {
-   "code": "odmowa",
-   "error": StringContaining "„Edytor z ikoną”",
+   "bytes": 0,
+   "dir": true,
+   "files": 1,
+   "path": "T:\\Program z ikoną\\Edytor",
+   "record": 39,
+   "seq": 1,
+   "stamp": "c404168ffbb208d3110bb94663545c0b4b8d2dadfad62ecf",
  }
```

# Test source

```ts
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
  658 |   // The test build writes below the place of the test, never into that folder itself.
  659 |   const place = `${ROOT}\\na-inny-dysk`
  660 |   const target = `${place}\\Cel`
  661 |   rmSync(place, { recursive: true, force: true })
  662 |   mkdirSync(target, { recursive: true })
  663 |   let agent = Agent.open('helper-test')
  664 |   try {
  665 |     expect(await agent.ask('init')).toMatchObject({ ok: true })
  666 |     const move = async (path: string, to: string): Promise<Line> => {
  667 |       const from = agent.lines.length
  668 |       const started = await agent.ask('move.start', { path, to, test: { from: DRIVE, to: place } })
  669 |       expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  670 |       return agent.until((l) => agent.lines.indexOf(l) >= from && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
  671 |     }
  672 |     for (const name of ['Album', 'sam.bin', 'Zmieniony']) {
  673 |       const path = `${dir}\\${name}`
  674 |       if (name === 'sam.bin') writeFileSync(path, Buffer.alloc(3_000_000, 7))
  675 |       else {
  676 |         mkdirSync(`${path}\\Głębiej`, { recursive: true })
  677 |         for (const n of ['a.txt', 'Głębiej\\b.txt']) writeFileSync(`${path}\\${n}`, n)
  678 |         writeFileSync(`${path}\\a.txt:strumień`, 'x')
  679 |       }
  680 |       // The order of the window: counted, copied, given to the quarantine with the mark of the count.
  681 |       const [before] = await measure(path)
  682 |       expect(before!.stamp).toMatch(/^[0-9a-f]{48}$/)
  683 |       const done = await move(path, `${target}\\${name}`)
  684 |       expect(done).toMatchObject({ type: 'move.done', record: before!.record, seq: before!.seq })
  685 |       expect((await measure(path))[0]!.stamp, name).toBe(before!.stamp)
  686 |       if (name === 'Zmieniony') {
  687 |         writeFileSync(`${path}\\Głębiej\\b.txt`, 'nowa treść')
  688 |         expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
  689 |         expect(readFileSync(`${path}\\Głębiej\\b.txt`, 'utf8')).toBe('nowa treść')
  690 |       } else {
  691 |         const [r] = await moved([exact(before!)])
  692 |         expect(existsSync(path)).toBe(false)
  693 |         await back(r!.id!)
  694 |         expect(existsSync(path)).toBe(true)
  695 |       }
  696 |       expect(existsSync(`${target}\\${name}`)).toBe(true)
  697 |     }
  698 | 
  699 |     // A copy that a sudden end left behind goes away the same way, and is then forgotten.
  700 |     const started = await agent.ask('move.start', { path: `${target}\\Album`, to: `${dir}\\Kopia`, test: { from: place, to: DRIVE, pause: 'copied' } })
  701 |     expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  702 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 60_000)
  703 |     agent.child.kill('SIGKILL')
  704 |     await agent.gone()
  705 |     agent = Agent.open('helper-test')
  706 |     const left = async (): Promise<string[]> => ((await agent.ask('move.left')).items as { path: string }[]).map((i) => i.path)
  707 |     const [copy, ...more] = await left()
  708 |     expect(more).toEqual([])
  709 |     expect(copy!.startsWith(`${dir}\\~RegulatedSpace `), copy).toBe(true)
  710 |     const [m] = await measure(copy!)
  711 |     await moved([exact(m!)])
  712 |     expect(existsSync(copy!)).toBe(false)
  713 |     expect(await left()).toEqual([])
  714 |   } finally {
  715 |     await agent.close()
  716 |     rmSync(place, { recursive: true, force: true })
  717 |   }
  718 | })
  719 | 
  720 | test('files.measure przed przeniesieniem: folder programu znanego tylko z ikony jest odrzucany od razu, a sam pomiar dalej działa', async () => {
  721 |   const dir = fresh('Program z ikoną')
  722 |   mkdirSync(`${dir}\\Edytor`)
  723 |   file(`${dir}\\Edytor\\edytor.exe`, 'MZ')
  724 |   const key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsIkonaKwarantanna'
  725 |   ps(`New-Item '${key}' -Force | Out-Null; Set-ItemProperty '${key}' DisplayName 'Edytor z ikoną'; Set-ItemProperty '${key}' DisplayIcon '"${dir}\\Edytor\\edytor.exe",0'`)
  726 |   try {
  727 |     const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
> 728 |     expect(await leaving(`${dir}\\Edytor`)).toMatchObject({ code: 'odmowa', error: expect.stringContaining('„Edytor z ikoną”') })
      |                                             ^ Error: expect(received).toMatchObject(expected)
  729 |     expect(await leaving(dir)).toMatchObject({ code: 'odmowa' })
  730 |     const [plain] = await measure(`${dir}\\Edytor`)
  731 |     expect(plain!.stamp).toMatch(/^[0-9a-f]{48}$/)
  732 |   } finally {
  733 |     ps(`Remove-Item '${key}' -Recurse -Force`)
  734 |   }
  735 |   expect((await measure(`${dir}\\Edytor`))[0]!.error).toBeUndefined()
  736 | })
  737 | 
  738 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  739 |   const dir = fresh('Ostatnia chwila')
  740 |   const folder = `${dir}\\Folder`
  741 |   mkdirSync(folder)
  742 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  743 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  744 |     const [m] = await measure(folder)
  745 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  746 |     const answer = putAs([exact(m!)])
  747 |     answer.catch(() => null)
  748 |     await waitFor(`${POINT}.here`)
  749 |     work()
  750 |     const [r] = await answer
  751 |     await ready()
  752 |     return r!
  753 |   }
  754 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  755 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  756 |   expect(r.id).toBeUndefined()
  757 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  758 |   expect(await list()).toEqual([])
  759 |   expect(held()).toEqual([])
  760 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  761 | 
  762 |   // It cannot go back, because its place is a link now: the answer says where it is.
  763 |   const target = fresh('Cel')
  764 |   const stays = await paused('put.compare', () => {
  765 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  766 |     renameSync(dir, `${dir} inna`)
  767 |     symlinkSync(target, dir, 'junction')
  768 |   })
  769 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  770 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  771 |   expect(readdirSync(target)).toEqual([])
  772 |   rmSync(dir)
  773 |   renameSync(`${dir} inna`, dir)
  774 |   await back(stays.id!)
  775 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  776 | })
  777 | 
  778 | // ------------------------------------------------------------------ chance: one seed for every random number
  779 | 
  780 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  781 | function chance(seed: number): () => number {
  782 |   let a = seed >>> 0
  783 |   return () => {
  784 |     a = (a + 0x6d2b79f5) >>> 0
  785 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  786 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  787 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  788 |   }
  789 | }
  790 | 
  791 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  792 |   test.setTimeout(15 * 60_000)
  793 |   const dir = fresh('Podmiany')
  794 |   const target = fresh('Cel')
  795 |   mkdirSync(`${dir}\\real`)
  796 |   file(`${dir}\\real\\plik.txt`, 'mój')
  797 |   file(`${target}\\plik.txt`, 'cenny')
  798 |   symlinkSync(target, `${dir}\\link`, 'junction')
  799 |   const swap = `
  800 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  801 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  802 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  803 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  804 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  805 |   const [real] = await measure(`${dir}\\real`)
  806 |   const [cenny] = await measure(target)
  807 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  808 |   const codes: Record<string, number> = {}
  809 |   try {
  810 |     for (let i = 0; i < 150; i++) {
  811 |       // Even what the foreign program would like: the numbers of the target itself.
  812 |       const w = i % 3 === 0 ? cenny! : real!
  813 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  814 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  815 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  816 |       if (!r!.id) continue
  817 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  818 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  819 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  820 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  821 |     }
  822 |   } finally {
  823 |     file(`${dir}\\stop`)
  824 |     await new Promise((r) => worker.on('exit', r))
  825 |   }
  826 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  827 |   // Both sides of the race were seen.
  828 |   expect(codes.ok).toBeGreaterThan(0)
```