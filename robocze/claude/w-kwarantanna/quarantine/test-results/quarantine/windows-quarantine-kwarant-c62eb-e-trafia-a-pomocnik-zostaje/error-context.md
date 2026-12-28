# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> kwarantanna, którą ktoś przejął na własność: nic nie znika z oczu, nic nowego do niej nie trafia, a pomocnik zostaje
- Location: tests\windows\quarantine.spec.ts:827:1

# Error details

```
Error: expect(received).toHaveLength(expected)

Expected length: 1
Received length: 0
Received array:  []
```

# Test source

```ts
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
  774 |   const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  775 |   const [a, b, c] = results.map((r) => r.id!)
  776 |   const rights = sddl(HOLD), entry = sddl(`${HOLD}\\${a}`)
  777 |   // „Kontynuuj” in Explorer: the account gets rights and Windows stays the owner.
  778 |   const open = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  779 |   open(HOLD)
  780 |   for (const id of [a, b]) open(`${HOLD}\\${id}`)
  781 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${itemOf(b!)}'))`)).toBe('b')
  782 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  783 |   expect(sddl(HOLD)).toBe(rights)
  784 |   for (const id of [a, b]) expect(sddl(`${HOLD}\\${id}`)).toBe(entry)
  785 |   expect(sddl(`${HOLD}\\${b}\\meta.json`)).not.toContain(owner.sid)
  786 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${HOLD}\\${b}\\meta.json'))`)).toMatch(/BŁĄD UnauthorizedAccess/)
  787 |   await back(a!)
  788 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  789 | 
  790 |   // While it was open, a program of the account wrote another way back into it, with the very rights that place has.
  791 |   const target = fresh('Cudze programy')
  792 |   ps(`icacls '${target}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  793 |   const meta = `${HOLD}\\${b}\\meta.json`
  794 |   const probe = file(`${target}\\wzor.txt`, 'x')
  795 |   const [sample] = await put(probe)
  796 |   const theirs = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  797 |   await back(sample!.id!)
  798 |   open(`${HOLD}\\${b}`)
  799 |   const forged = { ...(JSON.parse(readFileSync(meta, 'utf8')) as object), path: '\\Cudze programy\\b.txt', parents: theirs.parents }
  800 |   writeFileSync(`${dir}\\podmiana.json`, JSON.stringify(forged))
  801 |   expect(psAs(owner, `[IO.File]::WriteAllBytes('${meta}', [IO.File]::ReadAllBytes('${dir}\\podmiana.json')); Say 'zapisane'`)).toBe('zapisane')
  802 |   expect((await page()).total).toBe(2)
  803 |   const [no] = await restore(b!)
  804 |   expect(no).toMatchObject({ code: 'odmowa' })
  805 |   expect(no!.error).toContain(itemOf(b!))
  806 |   expect(readdirSync(target)).toEqual(['wzor.txt'])
  807 |   // The rights are whole again and the description is still not believed.
  808 |   expect(sddl(`${HOLD}\\${b}`)).toBe(entry)
  809 |   expect((await restore(b!))[0]).toMatchObject({ code: 'odmowa' })
  810 |   // Where the account itself may write, it comes back; a folder that is gone gets the rights of the one above.
  811 |   ps(`icacls '${target}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  812 |   await back(b!)
  813 |   expect(readFileSync(`${target}\\b.txt`, 'utf8')).toBe('b')
  814 |   open(`${HOLD}\\${c}`)
  815 |   rmSync(dir, { recursive: true })
  816 |   ps(`icacls 'T:\\' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  817 |   try {
  818 |     await back(c!)
  819 |     expect(readFileSync(`${dir}\\c.txt`, 'utf8')).toBe('c')
  820 |     expect(sddl(dir)).toMatch(new RegExp(`^O:${owner.sid}`))
  821 |     expect(sddl(dir)).not.toMatch(/D:P/)
  822 |   } finally {
  823 |     ps(`icacls 'T:\\' /remove '*${owner.sid}' | Out-Null`)
  824 |   }
  825 | })
  826 | 
  827 | test('kwarantanna, którą ktoś przejął na własność: nic nie znika z oczu, nic nowego do niej nie trafia, a pomocnik zostaje', async () => {
  828 |   const dir = fresh('Przejeta')
  829 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  830 |   const id = r!.id!
  831 |   const other = file(`${dir}\\inny.txt`, 'inny')
  832 |   const [items] = [(await measure(other)).map(wish)]
  833 |   const take = (sid: string, path = HOLD): void => void ps(`icacls '${path}' /setowner '*${sid}' /T /C | Out-Null`)
  834 |   const told = async (where: string): Promise<void> => {
  835 |     const p = await page()
  836 |     expect(p.total).toBe(0)
  837 |     const about = p.gaps.filter((g) => g.includes(id))
> 838 |     expect(about).toHaveLength(1)
      |                   ^ Error: expect(received).toHaveLength(expected)
  839 |     expect(about[0]).toContain(`${where}\\${id}\\item`)
  840 |     expect(about[0]).toContain(`${dir}\\umowa.docx`)
  841 |   }
  842 |   take(owner.sid)
  843 |   await told(HOLD)
  844 |   const [no] = await putAs(items)
  845 |   expect(no).toMatchObject({ code: 'odmowa' })
  846 |   expect(no!.error).toContain(HOLD)
  847 |   expect(strange()).toEqual([])
  848 |   expect(held()).toEqual([id])
  849 |   expect(readFileSync(other, 'utf8')).toBe('inny')
  850 |   expect(uninstall()).toBe(19)
  851 |   // Only the entry and what is in it.
  852 |   ps(`icacls '${HOLD}' /setowner '*S-1-5-18' | Out-Null`)
  853 |   await told(HOLD)
  854 |   expect(uninstall()).toBe(19)
  855 |   // Set aside by an older version of the program, with things of the person in it.
  856 |   const old = `${HOLD}.obcy-0123abcd`
  857 |   renameSync(HOLD, old)
  858 |   await told(old)
  859 |   expect(uninstall()).toBe(19)
  860 |   renameSync(old, HOLD)
  861 |   take('S-1-5-18')
  862 |   expect(await page()).toMatchObject({ total: 1, gaps: [] })
  863 |   await back(id)
  864 | })
  865 | 
  866 | test('rzeczy innego konta Windowsa: lista mówi tylko, ile ich jest, a przywrócić i usunąć ich stąd nie można', async () => {
  867 |   const dir = fresh('Profil obcego')
  868 |   const mine = fresh('Moje')
  869 |   const [theirs, own] = await put(file(`${dir}\\list.txt`, 'list'), file(`${mine}\\list.txt`, 'mój'))
  870 |   const key = `HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\S-1-5-21-1-2-3-7777`
  871 |   ps(`New-Item '${key}' -Force | New-ItemProperty -Name ProfileImagePath -Value '${dir}' -PropertyType ExpandString | Out-Null`)
  872 |   try {
  873 |     const p = await page()
  874 |     expect(p.items.map((i) => i.id)).toEqual([own!.id])
  875 |     expect(p.total).toBe(1)
  876 |     expect(p.gaps).toHaveLength(1)
  877 |     expect(p.gaps[0]).toMatch(/^1 rzecz innego konta Windowsa/)
  878 |     expect(JSON.stringify(p)).not.toContain('Profil obcego')
  879 |     for (const cmd of ['q.ticket', 'q.restore']) {
  880 |       const r = await pipe.ask(cmd, { ids: [theirs!.id] })
  881 |       expect(cmd === 'q.ticket' ? r : (r.results as RestoreResult[])[0], cmd).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/innego konta/) })
  882 |     }
  883 |     await back(own!.id!)
  884 |     expect(uninstall()).toBe(19)
  885 |   } finally {
  886 |     ps(`Remove-Item '${key}' -Recurse`)
  887 |   }
  888 |   await back(theirs!.id!)
  889 | })
  890 | 
  891 | test('dziennik, do którego nie da się pisać (pełny dysk): lista, przywracanie i usuwanie działają, a wpisy dochodzą później', async () => {
  892 |   const dir = fresh('Pelny')
  893 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  894 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  895 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${book}', 'Open', 'ReadWrite', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  896 |   await new Promise((go) => hold.stdout!.once('data', go))
  897 |   let ids: string[] = []
  898 |   try {
  899 |     const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  900 |     ids = results.map((r) => r.id!)
  901 |     expect(await page()).toMatchObject({ total: 3, gaps: [] })
  902 |     await back(ids[0]!)
  903 |     expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  904 |     expect(purge(await ticket(ids[1]!))).toBe(0)
  905 |     expect((await list()).map((i) => i.id)).toEqual([ids[2]])
  906 |     await stopService(TEST)
  907 |     await ready()
  908 |     expect(await page()).toMatchObject({ total: 1, gaps: [] })
  909 |   } finally {
  910 |     hold.kill()
  911 |     await new Promise((go) => hold.once('exit', go))
  912 |   }
  913 |   await list()
  914 |   const said = (await journal()).filter((e) => e.path?.startsWith(dir)).map((e) => `${e.what} ${e.path!.slice(dir.length + 1)}`)
  915 |   for (const line of ['przywrocenie a.txt', 'usuniecie b.txt', 'przeniesienie c.txt']) expect(said.filter((s) => s === line), line).toHaveLength(1)
  916 |   await back(ids[2]!)
  917 |   expect(existsSync(HOLD)).toBe(false)
  918 | })
  919 | 
  920 | // ------------------------------------------------------------------ what the client itself may not move
  921 | 
  922 | /** One command of the service, sent by the agent on the ordinary account the helper works for. */
  923 | const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!
  924 | const ownerPuts = (items: Record<string, unknown>[]): PutResult[] => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[]
  925 | 
  926 | /** As ProgramData: everybody makes folders in it and nobody touches those of the others. */
  927 | function shared(name: string): string {
  928 |   const dir = fresh(name)
  929 |   ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-3-0:(OI)(CI)(IO)F' '*S-1-5-32-545:(OI)(CI)RX' '*S-1-5-32-545:(CI)(WD,AD,WEA,WA)' | Out-Null`)
  930 |   return dir
  931 | }
  932 | 
  933 | test('rzecz administratora: bez zgody Windowsa zwykły program jej nie zabierze, ze zgodą tylko tę i tylko raz', async () => {
  934 |   const dir = shared('Wspolne')
  935 |   const vendor = `${dir}\\Dostawca`
  936 |   mkdirSync(vendor)
  937 |   file(`${vendor}\\aktualizacja.exe`, 9000)
  938 |   file(`${vendor}\\dane.txt`, 'dane')
```