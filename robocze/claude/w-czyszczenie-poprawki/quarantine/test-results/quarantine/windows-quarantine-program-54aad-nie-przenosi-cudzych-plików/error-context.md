# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików
- Location: tests\windows\quarantine.spec.ts:726:1

# Error details

```
Error: ENOENT: no such file or directory, open 'T:\Podmiany\a\plik.txt'
```

# Test source

```ts
  655 | test('znacznik nie zmienia się sam: Windows zapisuje daty folderów w tablicy plików dopiero po chwili', async () => {
  656 |   const dir = fresh('Znacznik sam')
  657 |   const paths = Array.from({ length: 100 }, (_, i) => `${dir}\\f${i}`)
  658 |   for (const p of paths) {
  659 |     mkdirSync(`${p}\\w`, { recursive: true })
  660 |     for (const n of ['p0', 'w\\p1', 'p2']) writeFileSync(`${p}\\${n}`, n)
  661 |   }
  662 |   const first = (await measure(...paths)).map((m) => m.stamp)
  663 |   for (const ms of [0, 500, 6000]) {
  664 |     await sleep(ms)
  665 |     expect((await measure(...paths)).filter((m, i) => m.stamp !== first[i]).map((m) => m.path), `po ${ms} ms`).toEqual([])
  666 |   }
  667 |   // Something was there and is gone: the folder itself says so.
  668 |   writeFileSync(`${paths[0]}\\w\\nowy`, 'x')
  669 |   rmSync(`${paths[0]}\\w\\nowy`)
  670 |   expect((await measure(paths[0]!))[0]!.stamp).not.toBe(first[0])
  671 | })
  672 | 
  673 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  674 |   const dir = fresh('Ostatnia chwila')
  675 |   const folder = `${dir}\\Folder`
  676 |   mkdirSync(folder)
  677 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  678 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  679 |     const [m] = await measure(folder)
  680 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  681 |     const answer = putAs([exact(m!)])
  682 |     answer.catch(() => null)
  683 |     await waitFor(`${POINT}.here`)
  684 |     work()
  685 |     const [r] = await answer
  686 |     await ready()
  687 |     return r!
  688 |   }
  689 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  690 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  691 |   expect(r.id).toBeUndefined()
  692 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  693 |   expect(await list()).toEqual([])
  694 |   expect(held()).toEqual([])
  695 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  696 | 
  697 |   // It cannot go back, because its place is a link now: the answer says where it is.
  698 |   const target = fresh('Cel')
  699 |   const stays = await paused('put.compare', () => {
  700 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  701 |     renameSync(dir, `${dir} inna`)
  702 |     symlinkSync(target, dir, 'junction')
  703 |   })
  704 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  705 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  706 |   expect(readdirSync(target)).toEqual([])
  707 |   rmSync(dir)
  708 |   renameSync(`${dir} inna`, dir)
  709 |   await back(stays.id!)
  710 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  711 | })
  712 | 
  713 | // ------------------------------------------------------------------ chance: one seed for every random number
  714 | 
  715 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  716 | function chance(seed: number): () => number {
  717 |   let a = seed >>> 0
  718 |   return () => {
  719 |     a = (a + 0x6d2b79f5) >>> 0
  720 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  721 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  722 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  723 |   }
  724 | }
  725 | 
  726 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  727 |   test.setTimeout(15 * 60_000)
  728 |   const dir = fresh('Podmiany')
  729 |   const target = fresh('Cel')
  730 |   mkdirSync(`${dir}\\real`)
  731 |   file(`${dir}\\real\\plik.txt`, 'mój')
  732 |   file(`${target}\\plik.txt`, 'cenny')
  733 |   symlinkSync(target, `${dir}\\link`, 'junction')
  734 |   const swap = `
  735 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  736 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  737 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  738 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  739 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  740 |   const [real] = await measure(`${dir}\\real`)
  741 |   const [cenny] = await measure(target)
  742 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  743 |   const codes: Record<string, number> = {}
  744 |   try {
  745 |     for (let i = 0; i < 150; i++) {
  746 |       // Even what the foreign program would like: the numbers of the target itself.
  747 |       const w = i % 3 === 0 ? cenny! : real!
  748 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  749 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  750 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  751 |       if (!r!.id) continue
  752 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  753 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  754 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
> 755 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
      |                                                                                                          ^ Error: ENOENT: no such file or directory, open 'T:\Podmiany\a\plik.txt'
  756 |     }
  757 |   } finally {
  758 |     file(`${dir}\\stop`)
  759 |     await new Promise((r) => worker.on('exit', r))
  760 |   }
  761 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  762 |   // Both sides of the race were seen.
  763 |   expect(codes.ok).toBeGreaterThan(0)
  764 |   expect(codes.odmowa).toBeGreaterThan(0)
  765 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  766 |   expect(await list()).toEqual([])
  767 | })
  768 | 
  769 | // ------------------------------------------------------------------ foreign things in the quarantine
  770 | 
  771 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  772 |   const dir = fresh('Obce')
  773 |   const target = fresh('Cel')
  774 |   file(`${target}\\cenne.txt`, 'cenne')
  775 |   for (const [what, make] of [
  776 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  777 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  778 |     ['plik', () => void file(HOLD, 'plik')]
  779 |   ] as const) {
  780 |     rmSync(HOLD, { recursive: true, force: true })
  781 |     make()
  782 |     expect(await list(), what).toEqual([])
  783 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  784 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  785 |     expect(old, what).toHaveLength(1)
  786 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  787 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  788 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  789 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  790 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  791 |     rmSync(DRIVE + old[0]!, { recursive: true, force: true })
  792 |     await back(r!.id!)
  793 |   }
  794 |   expect(psAs(owner, `[IO.File]::WriteAllText('${HOLD}\\x', 'x'); Say 'zapisane'`)).toMatch(/BŁĄD UnauthorizedAccess/)
  795 |   expect(psAs(owner, `Rename-Item '${HOLD}' 'inna'; Say 'zmieniona'`)).toMatch(/BŁĄD/)
  796 | })
  797 | 
  798 | test('podrobiony i zmieniony opis nie wstawia pliku w obce miejsce i niczego nie usuwa', async () => {
  799 |   const dir = fresh('Opisy')
  800 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  801 |   const id = r!.id!
  802 |   const meta = `${HOLD}\\${id}\\meta.json`
  803 |   const original = readFileSync(meta, 'utf8')
  804 |   const change = (work: (m: Record<string, unknown> & { parents: { name: string; security: string }[] }) => void): void => {
  805 |     const m = JSON.parse(original) as Record<string, unknown> & { parents: { name: string; security: string }[] }
  806 |     work(m)
  807 |     // Over the old one, so that Windows itself still is its owner.
  808 |     writeFileSync(meta, JSON.stringify(m))
  809 |   }
  810 |   const root = (JSON.parse(original) as { parents: { security: string }[] }).parents[0]!
  811 |   mkdirSync('T:\\Windows\\System32', { recursive: true })
  812 |   change((m) => { m.path = '\\Windows\\System32\\plik.txt'; m.parents = [root, { ...root, name: 'Windows' }, { ...root, name: 'System32' }] as never })
  813 |   expect((await restore(id))[0]).toMatchObject({ code: 'odmowa' })
  814 |   for (const path of ['\\Opisy\\..\\Windows\\plik.txt', '\\Windows\\System32\\plik.txt', '\\Opisy\\plik.txt:x', 'plik.txt', '\\\\?\\C:\\x']) {
  815 |     change((m) => { m.path = path })
  816 |     expect((await restore(id))[0], path).toMatchObject({ code: 'brak' })
  817 |     expect(await pipe.ask('q.ticket', { ids: [id] }), path).toMatchObject({ ok: false, code: 'brak' })
  818 |   }
  819 |   writeFileSync(meta, original.slice(0, 40))
  820 |   expect(await list()).toEqual([])
  821 |   expect(readdirSync('T:\\Windows\\System32')).toEqual([])
  822 |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  823 |   // The right words, but written by an administrator and not by the service.
  824 |   rmSync(meta)
  825 |   writeFileSync(meta, original)
  826 |   expect(await list()).toEqual([])
  827 |   expect((await restore(id))[0]).toMatchObject({ code: 'brak' })
  828 |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  829 |   rmSync(`${HOLD}\\${id}`, { recursive: true, force: true })
  830 |   rmSync('T:\\Windows', { recursive: true, force: true })
  831 |   for (const ids of [[], null, ['..'], ['X'.repeat(32)], [1], 'x']) for (const cmd of ['q.restore', 'q.ticket']) expect(await pipe.ask(cmd, { ids }), `${cmd} ${JSON.stringify(ids)}`).toMatchObject({ ok: false, code: 'argument' })
  832 | })
  833 | 
  834 | test('przywrócenie nie idzie przez dowiązanie ani do folderu, do którego właściciel nie ma już dostępu', async () => {
  835 |   const dir = fresh('Powrot')
  836 |   const target = fresh('Cel')
  837 |   mkdirSync(`${dir}\\a`)
  838 |   const path = file(`${dir}\\a\\plik.txt`, 'mój')
  839 |   const [r] = await put(path)
  840 |   renameSync(`${dir}\\a`, `${dir}\\b`)
  841 |   symlinkSync(target, `${dir}\\a`, 'junction')
  842 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  843 |   rmSync(`${dir}\\a`)
  844 |   file(`${dir}\\a`, 'plik w miejscu folderu')
  845 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  846 |   rmSync(`${dir}\\a`)
  847 |   mkdirSync(`${dir}\\a`)
  848 |   ps(`icacls '${dir}\\a' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null`)
  849 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'zmienione' })
  850 |   expect(readdirSync(target)).toEqual([])
  851 |   expect(readdirSync(`${dir}\\a`)).toEqual([])
  852 |   expect(await list()).toHaveLength(1)
  853 |   rmSync(`${dir}\\a`, { recursive: true })
  854 |   renameSync(`${dir}\\b`, `${dir}\\a`)
  855 |   expect((await restore(r!.id!))[0]!.path).toBe(path)
```