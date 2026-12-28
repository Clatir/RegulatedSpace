# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią
- Location: tests\windows\quarantine.spec.ts:739:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 12

- Array []
+ Array [
+   Object {
+     "bytes": 0,
+     "dir": true,
+     "expired": false,
+     "files": 2,
+     "id": "c7117aec124846838c571114f0ef46c4",
+     "movedAt": 1798494661104,
+     "path": "T:\\Na inny dysk\\~RegulatedSpace 2770c614a4064d8b8a408fd4e1708f62.tmp",
+     "reason": "Test",
+   },
+ ]
```

# Test source

```ts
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
  724 |   // For every account: the helper belongs to another one than the tests.
  725 |   const key = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsIkonaKwarantanna'
  726 |   ps(`New-Item '${key}' -Force | Out-Null; Set-ItemProperty '${key}' DisplayName 'Edytor z ikoną'; Set-ItemProperty '${key}' DisplayIcon '"${dir}\\Edytor\\edytor.exe",0'`)
  727 |   try {
  728 |     const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  729 |     expect(await leaving(`${dir}\\Edytor`)).toMatchObject({ code: 'odmowa', error: expect.stringContaining('„Edytor z ikoną”') })
  730 |     expect(await leaving(dir)).toMatchObject({ code: 'odmowa' })
  731 |     const [plain] = await measure(`${dir}\\Edytor`)
  732 |     expect(plain!.stamp).toMatch(/^[0-9a-f]{48}$/)
  733 |   } finally {
  734 |     ps(`Remove-Item '${key}' -Recurse -Force`)
  735 |   }
  736 |   expect((await measure(`${dir}\\Edytor`))[0]!.error).toBeUndefined()
  737 | })
  738 | 
  739 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  740 |   const dir = fresh('Ostatnia chwila')
  741 |   const folder = `${dir}\\Folder`
  742 |   mkdirSync(folder)
  743 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  744 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  745 |     const [m] = await measure(folder)
  746 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  747 |     const answer = putAs([exact(m!)])
  748 |     answer.catch(() => null)
  749 |     await waitFor(`${POINT}.here`)
  750 |     work()
  751 |     const [r] = await answer
  752 |     await ready()
  753 |     return r!
  754 |   }
  755 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  756 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  757 |   expect(r.id).toBeUndefined()
  758 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
> 759 |   expect(await list()).toEqual([])
      |                        ^ Error: expect(received).toEqual(expected) // deep equality
  760 |   expect(held()).toEqual([])
  761 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  762 | 
  763 |   // It cannot go back, because its place is a link now: the answer says where it is.
  764 |   const target = fresh('Cel')
  765 |   const stays = await paused('put.compare', () => {
  766 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  767 |     renameSync(dir, `${dir} inna`)
  768 |     symlinkSync(target, dir, 'junction')
  769 |   })
  770 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  771 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  772 |   expect(readdirSync(target)).toEqual([])
  773 |   rmSync(dir)
  774 |   renameSync(`${dir} inna`, dir)
  775 |   await back(stays.id!)
  776 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  777 | })
  778 | 
  779 | // ------------------------------------------------------------------ chance: one seed for every random number
  780 | 
  781 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  782 | function chance(seed: number): () => number {
  783 |   let a = seed >>> 0
  784 |   return () => {
  785 |     a = (a + 0x6d2b79f5) >>> 0
  786 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  787 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  788 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  789 |   }
  790 | }
  791 | 
  792 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  793 |   test.setTimeout(15 * 60_000)
  794 |   const dir = fresh('Podmiany')
  795 |   const target = fresh('Cel')
  796 |   mkdirSync(`${dir}\\real`)
  797 |   file(`${dir}\\real\\plik.txt`, 'mój')
  798 |   file(`${target}\\plik.txt`, 'cenny')
  799 |   symlinkSync(target, `${dir}\\link`, 'junction')
  800 |   const swap = `
  801 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  802 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  803 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  804 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  805 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  806 |   const [real] = await measure(`${dir}\\real`)
  807 |   const [cenny] = await measure(target)
  808 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  809 |   const codes: Record<string, number> = {}
  810 |   try {
  811 |     for (let i = 0; i < 150; i++) {
  812 |       // Even what the foreign program would like: the numbers of the target itself.
  813 |       const w = i % 3 === 0 ? cenny! : real!
  814 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  815 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  816 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  817 |       if (!r!.id) continue
  818 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  819 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  820 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  821 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  822 |     }
  823 |   } finally {
  824 |     file(`${dir}\\stop`)
  825 |     await new Promise((r) => worker.on('exit', r))
  826 |   }
  827 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  828 |   // Both sides of the race were seen.
  829 |   expect(codes.ok).toBeGreaterThan(0)
  830 |   expect(codes.odmowa).toBeGreaterThan(0)
  831 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  832 |   expect(await list()).toEqual([])
  833 | })
  834 | 
  835 | // ------------------------------------------------------------------ foreign things in the quarantine
  836 | 
  837 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  838 |   const dir = fresh('Obce')
  839 |   const target = fresh('Cel')
  840 |   file(`${target}\\cenne.txt`, 'cenne')
  841 |   for (const [what, make] of [
  842 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  843 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  844 |     ['plik', () => void file(HOLD, 'plik')]
  845 |   ] as const) {
  846 |     rmSync(HOLD, { recursive: true, force: true })
  847 |     make()
  848 |     expect(await list(), what).toEqual([])
  849 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  850 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  851 |     expect(old, what).toHaveLength(1)
  852 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  853 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  854 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  855 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  856 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  857 |     rmSync(DRIVE + old[0]!, { recursive: true, force: true })
  858 |     await back(r!.id!)
  859 |   }
```