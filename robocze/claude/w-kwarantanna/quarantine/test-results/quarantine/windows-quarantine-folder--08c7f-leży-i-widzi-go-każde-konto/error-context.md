# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> folder kwarantanny jest na dysku tylko wtedy, gdy coś w nim leży, i widzi go każde konto
- Location: tests\windows\quarantine.spec.ts:786:1

# Error details

```
Error: po przywróceniu

expect(received).toBe(expected) // Object.is equality

Expected: false
Received: true
```

# Test source

```ts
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
  717 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  718 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  719 |   const [real] = await measure(`${dir}\\real`)
  720 |   const [cenny] = await measure(target)
  721 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  722 |   const codes: Record<string, number> = {}
  723 |   try {
  724 |     for (let i = 0; i < 150; i++) {
  725 |       // Even what the foreign program would like: the numbers of the target itself.
  726 |       const w = i % 3 === 0 ? cenny! : real!
  727 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  728 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  729 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  730 |       if (!r!.id) continue
  731 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  732 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  733 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  734 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  735 |     }
  736 |   } finally {
  737 |     file(`${dir}\\stop`)
  738 |     await new Promise((r) => worker.on('exit', r))
  739 |   }
  740 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  741 |   // Both sides of the race were seen.
  742 |   expect(codes.ok).toBeGreaterThan(0)
  743 |   expect(codes.odmowa).toBeGreaterThan(0)
  744 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  745 |   expect(await list()).toEqual([])
  746 | })
  747 | 
  748 | // ------------------------------------------------------------------ foreign things in the quarantine
  749 | 
  750 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  751 |   const dir = fresh('Obce')
  752 |   const target = fresh('Cel')
  753 |   file(`${target}\\cenne.txt`, 'cenne')
  754 |   for (const [what, make] of [
  755 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  756 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  757 |     ['plik', () => void file(HOLD, 'plik')]
  758 |   ] as const) {
  759 |     rmSync(HOLD, { recursive: true, force: true })
  760 |     make()
  761 |     expect(await list(), what).toEqual([])
  762 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  763 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  764 |     expect(old, what).toHaveLength(1)
  765 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  766 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  767 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  768 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  769 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  770 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  771 |     const { gaps, total } = await page()
  772 |     expect(total, what).toBe(1)
  773 |     expect(gaps, what).toHaveLength(1)
  774 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
  775 |     expect(gaps[0], what).toMatch({ 'folder zwykłego konta': /obcy właściciel/, dowiązanie: /dowiązanie/, plik: /plik zamiast folderu/ }[what])
  776 |     rmSync(DRIVE + old[0]!, { recursive: true, force: true })
  777 |     expect((await page()).gaps, what).toEqual([])
  778 |     if (what === 'plik') {
  779 |       expect(psAs(owner, `[IO.File]::WriteAllText('${HOLD}\\x', 'x'); Say 'zapisane'`)).toMatch(/BŁĄD UnauthorizedAccess/)
  780 |       expect(psAs(owner, `Rename-Item '${HOLD}' 'inna'; Say 'zmieniona'`)).toMatch(/BŁĄD/)
  781 |     }
  782 |     await back(r!.id!)
  783 |   }
  784 | })
  785 | 
  786 | test('folder kwarantanny jest na dysku tylko wtedy, gdy coś w nim leży, i widzi go każde konto', async () => {
  787 |   const dir = fresh('Pusty')
  788 |   const [a, b] = await put(file(`${dir}\\a`, 'a'), file(`${dir}\\b`, 'b'))
  789 |   const name = HOLD.slice(DRIVE.length)
  790 |   // As the uninstaller looks: by the name in the root of the disk. What is inside stays hidden.
  791 |   expect(psAs(owner, `Say ([IO.Directory]::Exists('${HOLD}')); Say ([IO.Directory]::GetFileSystemEntries('${DRIVE}', '${name}').Count)`)).toBe('True\n1')
  792 |   for (const look of [`Get-ChildItem -LiteralPath '${HOLD}' -Force`, `[IO.Directory]::GetFileSystemEntries('${HOLD}')`, `Get-Item -LiteralPath '${HOLD}\\${a!.id}' -Force`]) expect(psAs(owner, `${look} | Out-Null; Say 'widać'`), look).toMatch(/^BŁĄD/)
  793 |   await back(a!.id!)
  794 |   expect(existsSync(HOLD)).toBe(true)
  795 |   await back(b!.id!)
> 796 |   expect(existsSync(HOLD), 'po przywróceniu').toBe(false)
      |                                               ^ Error: po przywróceniu
  797 | 
  798 |   const again = await put(`${dir}\\a`, `${dir}\\b`)
  799 |   expect(purge(await ticket(again[0]!.id!))).toBe(0)
  800 |   expect(existsSync(HOLD)).toBe(true)
  801 |   expect(purge(await ticket(again[1]!.id!))).toBe(0)
  802 |   expect(existsSync(HOLD), 'po usunięciu').toBe(false)
  803 | 
  804 |   // Cut off before the thing came in: the start of the service is enough, no command is needed.
  805 |   const cut = async (): Promise<void> => {
  806 |     const [m] = await measure(file(`${dir}\\c`, 'c'))
  807 |     writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 30_000 }))
  808 |     const answer = putAs([wish(m!)]).catch(() => null)
  809 |     await waitFor(`${POINT}.here`)
  810 |     run('taskkill.exe', ['/F', '/PID', String(service(TEST).pid)])
  811 |     await answer
  812 |     expect(held()).toHaveLength(1)
  813 |     expect(readFileSync(`${dir}\\c`, 'utf8')).toBe('c')
  814 |     rmSync(POINT)
  815 |     rmSync(`${POINT}.here`)
  816 |   }
  817 |   await cut()
  818 |   await startService(TEST)
  819 |   await expect.poll(() => existsSync(HOLD), { message: 'po starcie usługi' }).toBe(false)
  820 |   await ready()
  821 | 
  822 |   // Something of an administrator in it: only an empty folder goes.
  823 |   const [d] = await put(`${dir}\\c`)
  824 |   file(`${HOLD}\\cudzy.txt`, 'cudzy')
  825 |   await back(d!.id!)
  826 |   expect(await list()).toEqual([])
  827 |   expect(readFileSync(`${HOLD}\\cudzy.txt`, 'utf8')).toBe('cudzy')
  828 |   rmSync(`${HOLD}\\cudzy.txt`)
  829 |   expect(await list()).toEqual([])
  830 |   expect(existsSync(HOLD)).toBe(false)
  831 | 
  832 |   // An empty folder of somebody else under this name is not ours to remove.
  833 |   expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  834 |   expect(await list()).toEqual([])
  835 |   expect(existsSync(HOLD)).toBe(true)
  836 |   rmSync(HOLD, { recursive: true })
  837 | 
  838 |   // The same after a cut-off when the helper is removed and never starts again. What was set aside does not hold it back.
  839 |   await cut()
  840 |   mkdirSync(`${HOLD}.obcy-12345678`)
  841 |   expect(run(exe('helper-test', 'rs-setup'), ['remove']).code).toBe(0)
  842 |   expect(existsSync(HOLD), 'po odinstalowaniu').toBe(false)
  843 |   expect(existsSync(`${HOLD}.obcy-12345678`)).toBe(true)
  844 |   rmSync(`${HOLD}.obcy-12345678`, { recursive: true })
  845 | })
  846 | 
  847 | test('podrobiony i zmieniony opis nie wstawia pliku w obce miejsce i niczego nie usuwa', async () => {
  848 |   const dir = fresh('Opisy')
  849 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  850 |   const id = r!.id!
  851 |   const meta = `${HOLD}\\${id}\\meta.json`
  852 |   const original = readFileSync(meta, 'utf8')
  853 |   const change = (work: (m: Record<string, unknown> & { parents: { name: string; security: string }[] }) => void): void => {
  854 |     const m = JSON.parse(original) as Record<string, unknown> & { parents: { name: string; security: string }[] }
  855 |     work(m)
  856 |     // Over the old one, so that Windows itself still is its owner.
  857 |     writeFileSync(meta, JSON.stringify(m))
  858 |   }
  859 |   const root = (JSON.parse(original) as { parents: { security: string }[] }).parents[0]!
  860 |   mkdirSync('T:\\Windows\\System32', { recursive: true })
  861 |   change((m) => { m.path = '\\Windows\\System32\\plik.txt'; m.parents = [root, { ...root, name: 'Windows' }, { ...root, name: 'System32' }] as never })
  862 |   expect((await restore(id))[0]).toMatchObject({ code: 'odmowa' })
  863 |   for (const path of ['\\Opisy\\..\\Windows\\plik.txt', '\\Windows\\System32\\plik.txt', '\\Opisy\\plik.txt:x', 'plik.txt', '\\\\?\\C:\\x']) {
  864 |     change((m) => { m.path = path })
  865 |     expect((await restore(id))[0], path).toMatchObject({ code: 'brak' })
  866 |     expect(await pipe.ask('q.ticket', { ids: [id] }), path).toMatchObject({ ok: false, code: 'brak' })
  867 |   }
  868 |   writeFileSync(meta, original.slice(0, 40))
  869 |   expect(await list()).toEqual([])
  870 |   expect(readdirSync('T:\\Windows\\System32')).toEqual([])
  871 |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  872 |   // The right words, but written by an administrator and not by the service.
  873 |   rmSync(meta)
  874 |   writeFileSync(meta, original)
  875 |   expect(await list()).toEqual([])
  876 |   expect((await restore(id))[0]).toMatchObject({ code: 'brak' })
  877 |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  878 |   rmSync(`${HOLD}\\${id}`, { recursive: true, force: true })
  879 |   rmSync('T:\\Windows', { recursive: true, force: true })
  880 |   for (const ids of [[], null, ['..'], ['X'.repeat(32)], [1], 'x']) for (const cmd of ['q.restore', 'q.ticket']) expect(await pipe.ask(cmd, { ids }), `${cmd} ${JSON.stringify(ids)}`).toMatchObject({ ok: false, code: 'argument' })
  881 | })
  882 | 
  883 | test('przywrócenie nie idzie przez dowiązanie ani do folderu, do którego właściciel nie ma już dostępu', async () => {
  884 |   const dir = fresh('Powrot')
  885 |   const target = fresh('Cel')
  886 |   mkdirSync(`${dir}\\a`)
  887 |   const path = file(`${dir}\\a\\plik.txt`, 'mój')
  888 |   const [r] = await put(path)
  889 |   renameSync(`${dir}\\a`, `${dir}\\b`)
  890 |   symlinkSync(target, `${dir}\\a`, 'junction')
  891 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  892 |   rmSync(`${dir}\\a`)
  893 |   file(`${dir}\\a`, 'plik w miejscu folderu')
  894 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  895 |   rmSync(`${dir}\\a`)
  896 |   mkdirSync(`${dir}\\a`)
```