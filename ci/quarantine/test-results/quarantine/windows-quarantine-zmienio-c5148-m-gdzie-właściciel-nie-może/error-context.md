# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zmienione prawa do kwarantanny wracają i nic nie znika z listy, a opis, który ktoś mógł poprawić, nie wstawia pliku tam, gdzie właściciel nie może
- Location: tests\windows\quarantine.spec.ts:772:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "zapisane"
Received: "BŁĄD UnauthorizedAccessException: Access to the path 'T:\\$RegulatedSpace.Quarantine Test\\0d9a7f7064304beba1f6847268a05182\\meta.json' is denied."
```

# Test source

```ts
  704 |   renameSync(`${dir} inna`, dir)
  705 |   await back(stays.id!)
  706 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  707 | })
  708 | 
  709 | // ------------------------------------------------------------------ chance: one seed for every random number
  710 | 
  711 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  712 | function chance(seed: number): () => number {
  713 |   let a = seed >>> 0
  714 |   return () => {
  715 |     a = (a + 0x6d2b79f5) >>> 0
  716 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  717 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  718 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  719 |   }
  720 | }
  721 | 
  722 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  723 |   test.setTimeout(15 * 60_000)
  724 |   const dir = fresh('Podmiany')
  725 |   const target = fresh('Cel')
  726 |   mkdirSync(`${dir}\\real`)
  727 |   file(`${dir}\\real\\plik.txt`, 'mój')
  728 |   file(`${target}\\plik.txt`, 'cenny')
  729 |   symlinkSync(target, `${dir}\\link`, 'junction')
  730 |   const swap = `
  731 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  732 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  733 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  734 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  735 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  736 |   const [real] = await measure(`${dir}\\real`)
  737 |   const [cenny] = await measure(target)
  738 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  739 |   const codes: Record<string, number> = {}
  740 |   try {
  741 |     for (let i = 0; i < 150; i++) {
  742 |       // Even what the foreign program would like: the numbers of the target itself.
  743 |       const w = i % 3 === 0 ? cenny! : real!
  744 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  745 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  746 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  747 |       if (!r!.id) continue
  748 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  749 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  750 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  751 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  752 |     }
  753 |   } finally {
  754 |     file(`${dir}\\stop`)
  755 |     await new Promise((r) => worker.on('exit', r))
  756 |   }
  757 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  758 |   // Both sides of the race were seen.
  759 |   expect(codes.ok).toBeGreaterThan(0)
  760 |   expect(codes.odmowa).toBeGreaterThan(0)
  761 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  762 |   expect(await list()).toEqual([])
  763 | })
  764 | 
  765 | // ------------------------------------------------------------------ foreign things in the quarantine
  766 | 
  767 | // ------------------------------------------------------------------ who else may change what lies there
  768 | 
  769 | const uninstall = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
  770 | const strange = (): string[] => readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  771 | 
  772 | test('zmienione prawa do kwarantanny wracają i nic nie znika z listy, a opis, który ktoś mógł poprawić, nie wstawia pliku tam, gdzie właściciel nie może', async () => {
  773 |   const dir = fresh('Kontynuuj')
  774 |   // A folder of the account, as Documents.
  775 |   ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  776 |   const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  777 |   const [a, b, c] = results.map((r) => r.id!)
  778 |   const rights = sddl(HOLD), entry = sddl(`${HOLD}\\${a}`)
  779 |   // „Kontynuuj” in Explorer: the account gets rights and Windows stays the owner.
  780 |   const open = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  781 |   open(HOLD)
  782 |   for (const id of [a, b]) open(`${HOLD}\\${id}`)
  783 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${itemOf(b!)}'))`)).toBe('b')
  784 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  785 |   expect(sddl(HOLD)).toBe(rights)
  786 |   for (const id of [a, b]) expect(sddl(`${HOLD}\\${id}`)).toBe(entry)
  787 |   expect(sddl(`${HOLD}\\${b}\\meta.json`)).not.toContain(owner.sid)
  788 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${HOLD}\\${b}\\meta.json'))`)).toMatch(/BŁĄD UnauthorizedAccess/)
  789 |   await back(a!)
  790 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  791 | 
  792 |   // While it was open, a program of the account wrote another way back into it, with the very rights that place has.
  793 |   const target = fresh('Cudze programy')
  794 |   ps(`icacls '${target}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  795 |   const meta = `${HOLD}\\${b}\\meta.json`
  796 |   const probe = file(`${target}\\wzor.txt`, 'x')
  797 |   const [sample] = await put(probe)
  798 |   const theirs = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  799 |   await back(sample!.id!)
  800 |   // With /T, because the files in it do not take rights from their folder any more.
  801 |   ps(`icacls '${HOLD}\\${b}' /grant '*${owner.sid}:(OI)(CI)F' /T | Out-Null`)
  802 |   const forged = { ...(JSON.parse(readFileSync(meta, 'utf8')) as object), path: '\\Cudze programy\\b.txt', parents: theirs.parents }
  803 |   writeFileSync(`${dir}\\podmiana.json`, JSON.stringify(forged))
> 804 |   expect(psAs(owner, `[IO.File]::WriteAllBytes('${meta}', [IO.File]::ReadAllBytes('${dir}\\podmiana.json')); Say 'zapisane'`)).toBe('zapisane')
      |                                                                                                                                ^ Error: expect(received).toBe(expected) // Object.is equality
  805 |   expect((await page()).total).toBe(2)
  806 |   const [no] = await restore(b!)
  807 |   expect(no).toMatchObject({ code: 'odmowa' })
  808 |   expect(no!.error).toContain(itemOf(b!))
  809 |   expect(readdirSync(target)).toEqual(['wzor.txt'])
  810 |   // The rights are whole again and the description is still not believed.
  811 |   expect(sddl(`${HOLD}\\${b}`)).toBe(entry)
  812 |   expect((await restore(b!))[0]).toMatchObject({ code: 'odmowa' })
  813 |   // Where the account itself may write, it comes back; a folder that is gone gets the rights of the one above.
  814 |   ps(`icacls '${target}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  815 |   await back(b!)
  816 |   expect(readFileSync(`${target}\\b.txt`, 'utf8')).toBe('b')
  817 |   open(`${HOLD}\\${c}`)
  818 |   rmSync(dir, { recursive: true })
  819 |   ps(`icacls 'T:\\' /grant '*${owner.sid}:M' | Out-Null`)
  820 |   try {
  821 |     await back(c!)
  822 |     expect(readFileSync(`${dir}\\c.txt`, 'utf8')).toBe('c')
  823 |     expect(sddl(dir)).toMatch(new RegExp(`^O:${owner.sid}`))
  824 |     expect(sddl(dir)).not.toMatch(/D:P/)
  825 |   } finally {
  826 |     ps(`icacls 'T:\\' /remove '*${owner.sid}' | Out-Null`)
  827 |   }
  828 | })
  829 | 
  830 | test('kwarantanna, którą ktoś przejął na własność: nic nie znika z oczu, nic nowego do niej nie trafia, a pomocnik zostaje', async () => {
  831 |   const dir = fresh('Przejeta')
  832 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  833 |   const id = r!.id!
  834 |   const other = file(`${dir}\\inny.txt`, 'inny')
  835 |   const [items] = [(await measure(other)).map(wish)]
  836 |   const take = (sid: string, path = HOLD): void => void ps(`icacls '${path}' /setowner '*${sid}' /T /C | Out-Null`)
  837 |   const told = async (where: string): Promise<void> => {
  838 |     const p = await page()
  839 |     expect(p.total).toBe(0)
  840 |     const about = p.gaps.filter((g) => g.includes(id))
  841 |     expect(about).toHaveLength(1)
  842 |     expect(about[0]).toContain(`${where}\\${id}\\item`)
  843 |     expect(about[0]).toContain(`${dir}\\umowa.docx`)
  844 |   }
  845 |   take(owner.sid)
  846 |   await told(HOLD)
  847 |   const [no] = await putAs(items)
  848 |   expect(no).toMatchObject({ code: 'odmowa' })
  849 |   expect(no!.error).toContain(HOLD)
  850 |   expect(strange()).toEqual([])
  851 |   expect(held()).toEqual([id])
  852 |   expect(readFileSync(other, 'utf8')).toBe('inny')
  853 |   expect(uninstall()).toBe(19)
  854 |   // Only the entry and what is in it.
  855 |   ps(`icacls '${HOLD}' /setowner '*S-1-5-18' | Out-Null`)
  856 |   await told(HOLD)
  857 |   expect(uninstall()).toBe(19)
  858 |   // Set aside by an older version of the program, with things of the person in it.
  859 |   const old = `${HOLD}.obcy-0123abcd`
  860 |   renameSync(HOLD, old)
  861 |   await told(old)
  862 |   expect(uninstall()).toBe(19)
  863 |   renameSync(old, HOLD)
  864 |   take('S-1-5-18')
  865 |   expect(await page()).toMatchObject({ total: 1, gaps: [] })
  866 |   await back(id)
  867 | })
  868 | 
  869 | test('rzeczy innego konta Windowsa: lista mówi tylko, ile ich jest, a przywrócić i usunąć ich stąd nie można', async () => {
  870 |   const dir = fresh('Profil obcego')
  871 |   const mine = fresh('Moje')
  872 |   const [theirs, own] = await put(file(`${dir}\\list.txt`, 'list'), file(`${mine}\\list.txt`, 'mój'))
  873 |   const key = `HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\S-1-5-21-1-2-3-7777`
  874 |   ps(`New-Item '${key}' -Force | New-ItemProperty -Name ProfileImagePath -Value '${dir}' -PropertyType ExpandString | Out-Null`)
  875 |   try {
  876 |     const p = await page()
  877 |     expect(p.items.map((i) => i.id)).toEqual([own!.id])
  878 |     expect(p.total).toBe(1)
  879 |     expect(p.gaps).toHaveLength(1)
  880 |     expect(p.gaps[0]).toMatch(/^1 rzecz innego konta Windowsa/)
  881 |     expect(JSON.stringify(p)).not.toContain('Profil obcego')
  882 |     for (const cmd of ['q.ticket', 'q.restore']) {
  883 |       const r = await pipe.ask(cmd, { ids: [theirs!.id] })
  884 |       expect(cmd === 'q.ticket' ? r : (r.results as RestoreResult[])[0], cmd).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/innego konta/) })
  885 |     }
  886 |     await back(own!.id!)
  887 |     expect(uninstall()).toBe(19)
  888 |   } finally {
  889 |     ps(`Remove-Item '${key}' -Recurse`)
  890 |   }
  891 |   await back(theirs!.id!)
  892 | })
  893 | 
  894 | test('dziennik, do którego nie da się pisać (pełny dysk): lista, przywracanie i usuwanie działają, a wpisy dochodzą później', async () => {
  895 |   const dir = fresh('Pelny')
  896 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  897 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  898 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${book}', 'Open', 'ReadWrite', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  899 |   await new Promise((go) => hold.stdout!.once('data', go))
  900 |   let ids: string[] = []
  901 |   try {
  902 |     const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  903 |     ids = results.map((r) => r.id!)
  904 |     expect(await page()).toMatchObject({ total: 3, gaps: [] })
```