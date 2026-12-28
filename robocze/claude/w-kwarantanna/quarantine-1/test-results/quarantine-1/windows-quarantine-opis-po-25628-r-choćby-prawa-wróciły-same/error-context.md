# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> opis podmieniony po „Kontynuuj” nie wstawia pliku tam, gdzie może pisać tylko administrator, choćby prawa wróciły same
- Location: tests\windows\quarantine.spec.ts:889:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Array [
-   "O:SYG:SYD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)",
-   "O:SYG:SYD:(A;ID;FA;;;SY)(A;ID;FA;;;BA)",
+   "O:SYG:SYD:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)",
+   "O:SYG:SYD:AI(A;ID;FA;;;SY)(A;ID;FA;;;BA)",
  ]
```

# Test source

```ts
  798 |   expect(await list()).toEqual([])
  799 | })
  800 | 
  801 | // ------------------------------------------------------------------ foreign things in the quarantine
  802 | 
  803 | // ------------------------------------------------------------------ who else may change what lies there
  804 | 
  805 | const uninstall = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
  806 | const strange = (): string[] => readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  807 | 
  808 | test('zmienione prawa do kwarantanny wracają i nic nie znika z listy, a opis, który ktoś mógł poprawić, nie wstawia pliku tam, gdzie właściciel nie może', async () => {
  809 |   const dir = fresh('Kontynuuj')
  810 |   // A folder of the account, as Documents.
  811 |   ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  812 |   const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  813 |   const [a, b, c] = results.map((r) => r.id!)
  814 |   const rights = sddl(HOLD), entry = sddl(`${HOLD}\\${a}`)
  815 |   // „Kontynuuj” in Explorer: the account gets rights and Windows stays the owner.
  816 |   const open = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  817 |   open(HOLD)
  818 |   for (const id of [a, b]) open(`${HOLD}\\${id}`)
  819 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${itemOf(b!)}'))`)).toBe('b')
  820 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  821 |   expect(sddl(HOLD)).toBe(rights)
  822 |   for (const id of [a, b]) expect(sddl(`${HOLD}\\${id}`)).toBe(entry)
  823 |   expect(sddl(`${HOLD}\\${b}\\meta.json`)).not.toContain(owner.sid)
  824 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${HOLD}\\${b}\\meta.json'))`)).toMatch(/BŁĄD UnauthorizedAccess/)
  825 |   await back(a!)
  826 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  827 | 
  828 |   // While it was open, a program of the account wrote another way back into it, with the very rights that place has.
  829 |   const target = fresh('Cudze programy')
  830 |   ps(`icacls '${target}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  831 |   const meta = `${HOLD}\\${b}\\meta.json`
  832 |   const probe = file(`${target}\\wzor.txt`, 'x')
  833 |   const [sample] = await put(probe)
  834 |   const theirs = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  835 |   await back(sample!.id!)
  836 |   open(`${HOLD}\\${b}`)
  837 |   // The file takes no rights from its folder, so it needs its own.
  838 |   ps(`icacls '${meta}' /grant '*${owner.sid}:F' | Out-Null`)
  839 |   expect(sddl(meta)).toContain(owner.sid)
  840 |   const forged = { ...(JSON.parse(readFileSync(meta, 'utf8')) as object), path: '\\Cudze programy\\b.txt', parents: theirs.parents }
  841 |   writeFileSync(`${dir}\\podmiana.json`, JSON.stringify(forged))
  842 |   expect(psAs(owner, `[IO.File]::WriteAllBytes('${meta}', [IO.File]::ReadAllBytes('${dir}\\podmiana.json')); Say 'zapisane'`)).toBe('zapisane')
  843 |   expect((await page()).total).toBe(2)
  844 |   const [no] = await restore(b!)
  845 |   expect(no).toMatchObject({ code: 'odmowa' })
  846 |   expect(no!.error).toContain(itemOf(b!))
  847 |   expect(readdirSync(target)).toEqual(['wzor.txt'])
  848 |   // The rights are whole again and the description is still not believed.
  849 |   expect(sddl(`${HOLD}\\${b}`)).toBe(entry)
  850 |   expect((await restore(b!))[0]).toMatchObject({ code: 'odmowa' })
  851 |   // Where the account itself may write, it comes back; a folder that is gone gets the rights of the one above.
  852 |   ps(`icacls '${target}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  853 |   await back(b!)
  854 |   expect(readFileSync(`${target}\\b.txt`, 'utf8')).toBe('b')
  855 |   open(`${HOLD}\\${c}`)
  856 |   rmSync(dir, { recursive: true })
  857 |   ps(`icacls 'T:\\' /grant '*${owner.sid}:M' | Out-Null`)
  858 |   try {
  859 |     await back(c!)
  860 |     expect(readFileSync(`${dir}\\c.txt`, 'utf8')).toBe('c')
  861 |     expect(sddl(dir)).toMatch(new RegExp(`^O:${owner.sid}`))
  862 |     expect(sddl(dir)).not.toMatch(/D:P/)
  863 |   } finally {
  864 |     ps(`icacls 'T:\\' /remove '*${owner.sid}' | Out-Null`)
  865 |   }
  866 | })
  867 | 
  868 | /** As Program Files: the account reads what is there and writes nothing. */
  869 | function programFiles(name: string): string {
  870 |   const dir = fresh(name)
  871 |   ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  872 |   return dir
  873 | }
  874 | 
  875 | /** What a program of the account writes over the entry it was let into: its own library and a way into this folder with its true rights. */
  876 | async function forgery(id: string, target: string): Promise<{ write: string; entry: string }> {
  877 |   const [sample] = await put(file(`${target}\\wzor.dll`, 'x'))
  878 |   const { parents } = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  879 |   await back(sample!.id!)
  880 |   rmSync(`${target}\\wzor.dll`)
  881 |   const entry = `${HOLD}\\${id}`
  882 |   const forged = `${SHARED}\\${id}.json`
  883 |   writeFileSync(forged, JSON.stringify({ ...(JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as object), path: `${target.slice(2)}\\version.dll`, parents }))
  884 |   return { entry, write: `[IO.File]::WriteAllText('${entry}\\item', 'obca biblioteka'); [IO.File]::WriteAllBytes('${entry}\\meta.json', [IO.File]::ReadAllBytes('${forged}'))` }
  885 | }
  886 | /** „Kontynuuj” in Explorer: every right to the entry and all that is in it, for the account and so for its programs. */
  887 | const enter = (entry: string): void => void ps(`icacls '${entry}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; foreach ($f in 'item', 'meta.json', 'content.bin') { icacls '${entry}\\$f' /grant '*${owner.sid}:F' | Out-Null }`)
  888 | 
  889 | test('opis podmieniony po „Kontynuuj” nie wstawia pliku tam, gdzie może pisać tylko administrator, choćby prawa wróciły same', async () => {
  890 |   const dir = fresh('Kontynuuj sam')
  891 |   const target = programFiles('Program obcy')
  892 |   const [r] = await put(file(`${dir}\\film.txt`, 'film'))
  893 |   const { entry, write } = await forgery(r!.id!, target)
  894 |   const rights = [entry, `${entry}\\meta.json`].map(sddl)
  895 |   enter(entry)
  896 |   // It takes its own rights away again, before the service looks.
  897 |   expect(psAs(owner, `${write}; foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
> 898 |   expect([entry, `${entry}\\meta.json`].map(sddl)).toEqual(rights)
      |                                                    ^ Error: expect(received).toEqual(expected) // deep equality
  899 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('obca biblioteka')
  900 |   const [no] = asOwner('q.restore', { ids: [r!.id] }).results as RestoreResult[]
  901 |   expect(readdirSync(target)).toEqual([])
  902 |   expect(no).toEqual({ id: r!.id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' })
  903 |   rmSync(entry, { recursive: true })
  904 | })
  905 | 
  906 | test('uchwyt do wpisu otwarty przed naprawą praw nie wstawia pliku tam, gdzie może pisać tylko administrator', async () => {
  907 |   const dir = fresh('Uchwyt')
  908 |   const target = programFiles('Program obcy')
  909 |   const [r] = await put(file(`${dir}\\film.txt`, 'film'))
  910 |   const { entry, write } = await forgery(r!.id!, target)
  911 |   const rights = sddl(entry)
  912 |   enter(entry)
  913 |   const go = `${SHARED}\\${r!.id}.go`
  914 |   const D = 'D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)'
  915 |   const said = psAs(owner, `
  916 |     Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("advapi32.dll", SetLastError = true)] public static extern bool SetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] sd); }'
  917 |     function Rights($text) { $sd = New-Object Security.AccessControl.RawSecurityDescriptor $text; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); if (-not [U]::SetKernelObjectSecurity($h, 2147483652, $b)) { throw "prawa: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" } }
  918 |     ${write}
  919 |     $h = [U]::CreateFileW('${entry}', 0x60000, 7, [IntPtr]::Zero, 3, 0x02000000, [IntPtr]::Zero)
  920 |     if ($h.IsInvalid) { throw 'uchwyt' }
  921 |     Say 'trzymam'
  922 |     while (-not (Test-Path -LiteralPath '${go}')) { Start-Sleep -Milliseconds 100 }
  923 |     Rights '${D}(A;OICI;FA;;;${owner.sid})'
  924 |     [IO.File]::Delete('${entry}\\opened')
  925 |     Rights '${D}'
  926 |     Say 'cofnięte'`, false)
  927 |   const heard = async (word: string): Promise<void> => {
  928 |     for (const end = Date.now() + 60_000; ; await sleep(100)) {
  929 |       const text = existsSync(said) ? readFileSync(said, 'utf8') : ''
  930 |       if (text.includes('BŁĄD')) throw new Error(text)
  931 |       if (text.includes(word)) return
  932 |       if (Date.now() > end) throw new Error(`nie powiedział „${word}”: ${text}`)
  933 |     }
  934 |   }
  935 |   await heard('trzymam')
  936 |   expect(await page()).toMatchObject({ total: 1, gaps: [] })
  937 |   expect(sddl(entry)).toBe(rights)
  938 |   writeFileSync(go, '')
  939 |   await heard('cofnięte')
  940 |   expect(sddl(entry)).toBe(rights)
  941 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('obca biblioteka')
  942 |   const [no] = asOwner('q.restore', { ids: [r!.id] }).results as RestoreResult[]
  943 |   expect(readdirSync(target)).toEqual([])
  944 |   expect(no).toMatchObject({ code: 'uprawnienia' })
  945 |   rmSync(entry, { recursive: true })
  946 | })
  947 | 
  948 | test('kwarantanna, którą ktoś przejął na własność: nic nie znika z oczu, nic nowego do niej nie trafia, a pomocnik zostaje', async () => {
  949 |   const dir = fresh('Przejeta')
  950 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  951 |   const id = r!.id!
  952 |   const other = file(`${dir}\\inny.txt`, 'inny')
  953 |   const [items] = [(await measure(other)).map(wish)]
  954 |   const take = (sid: string, path = HOLD): void => void ps(`icacls '${path}' /setowner '*${sid}' /T /C | Out-Null`)
  955 |   const told = async (where: string): Promise<void> => {
  956 |     const p = await page()
  957 |     expect(p.total).toBe(0)
  958 |     const about = p.gaps.filter((g) => g.includes(id))
  959 |     expect(about).toHaveLength(1)
  960 |     expect(about[0]).toContain(`${where}\\${id}\\item`)
  961 |     expect(about[0]).toContain(`${dir}\\umowa.docx`)
  962 |   }
  963 |   take(owner.sid)
  964 |   await told(HOLD)
  965 |   const [no] = await putAs(items)
  966 |   expect(no).toMatchObject({ code: 'odmowa' })
  967 |   expect(no!.error).toContain(HOLD)
  968 |   expect(strange()).toEqual([])
  969 |   expect(held()).toEqual([id])
  970 |   expect(readFileSync(other, 'utf8')).toBe('inny')
  971 |   expect(uninstall()).toBe(19)
  972 |   // Only the entry and what is in it.
  973 |   ps(`icacls '${HOLD}' /setowner '*S-1-5-18' | Out-Null`)
  974 |   await told(HOLD)
  975 |   expect(uninstall()).toBe(19)
  976 |   // Set aside by an older version of the program, with things of the person in it.
  977 |   const old = `${HOLD}.obcy-0123abcd`
  978 |   renameSync(HOLD, old)
  979 |   await told(old)
  980 |   expect(uninstall()).toBe(19)
  981 |   renameSync(old, HOLD)
  982 |   take('S-1-5-18')
  983 |   expect(await page()).toMatchObject({ total: 1, gaps: [] })
  984 |   await back(id)
  985 | })
  986 | 
  987 | test('rzeczy innego konta Windowsa: lista mówi tylko, ile ich jest, a przywrócić i usunąć ich stąd nie można', async () => {
  988 |   const dir = fresh('Profil obcego')
  989 |   const mine = fresh('Moje')
  990 |   const [theirs, own] = await put(file(`${dir}\\list.txt`, 'list'), file(`${mine}\\list.txt`, 'mój'))
  991 |   const key = `HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\S-1-5-21-1-2-3-7777`
  992 |   ps(`New-Item '${key}' -Force | New-ItemProperty -Name ProfileImagePath -Value '${dir}' -PropertyType ExpandString | Out-Null`)
  993 |   try {
  994 |     const p = await page()
  995 |     expect(p.items.map((i) => i.id)).toEqual([own!.id])
  996 |     expect(p.total).toBe(1)
  997 |     expect(p.gaps).toHaveLength(1)
  998 |     expect(p.gaps[0]).toMatch(/^1 rzecz innego konta Windowsa/)
```