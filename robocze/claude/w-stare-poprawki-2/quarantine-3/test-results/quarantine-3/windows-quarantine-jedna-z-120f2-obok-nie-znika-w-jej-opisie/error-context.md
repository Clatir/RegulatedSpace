# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie
- Location: tests\windows\quarantine.spec.ts:1885:1

# Error details

```
Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Tysiąc\\Temp\\0.tmp: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 1

  Object {
-   "files": 1201,
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  1805 |     const [r] = await takenAs([path])
  1806 |     await done()
  1807 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1808 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1809 |     expect.soft(existsSync(path), what).toBe(false)
  1810 |     if (r!.id) {
  1811 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1812 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1813 |     }
  1814 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1815 | 
  1816 |     const away = make(n++, folder)
  1817 |     const [id] = (await taken(away)) as [string]
  1818 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1819 |     expect(consent(t)).toBe(0)
  1820 |     done = meanwhile('restore.sealed', work)
  1821 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1822 |     await done()
  1823 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1824 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1825 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1826 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1827 |   }
  1828 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1829 |   const path = make(n++, true)
  1830 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1831 |   const [r] = await takenAs([path])
  1832 |   await done()
  1833 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1834 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1835 |   expect.soft(held()).toEqual([])
  1836 | })
  1837 | 
  1838 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1839 |   const dir = programFiles('Antywirus')
  1840 |   const app = `${dir}\\Program`
  1841 |   mkdirSync(app)
  1842 |   file(`${app}\\w.dll`)
  1843 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1844 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1845 |     const done = meanwhile('put.count', look, 300)
  1846 |     const [r] = await takenAs([path])
  1847 |     await done()
  1848 |     expect(r!.error).toBeUndefined()
  1849 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  1850 |   }
  1851 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1852 | })
  1853 | 
  1854 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1855 |   const dir = programFiles('Powtórzone')
  1856 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1857 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1858 |   const beside = file(`${dir}\\App.txt`)
  1859 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1860 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1861 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1862 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1863 | })
  1864 | 
  1865 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1866 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1867 |   mkdirSync(raw(dir), { recursive: true })
  1868 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1869 |   const ids: string[] = []
  1870 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1871 |   let rounds = 0
  1872 |   for (let rest = ids; rest.length; rounds++) {
  1873 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1874 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1875 |     expect(consent(t)).toBe(0)
  1876 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1877 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1878 |     expect(results.filter((r) => r.error)).toEqual([])
  1879 |     rest = rest.filter((id) => !t.ids.includes(id))
  1880 |   }
  1881 |   expect(rounds).toBeGreaterThan(1)
  1882 |   expect(held()).toEqual([])
  1883 | })
  1884 | 
  1885 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1886 |   const dir = programFiles('Tysiąc')
  1887 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1888 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1889 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1890 |   const items: Record<string, unknown>[] = []
  1891 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1892 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1893 | 
  1894 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1895 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1896 |   expect(t.paths).toEqual(paths)
  1897 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1898 |   expect(consent(t)).toBe(0)
  1899 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1900 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1901 |   expect(paths.filter(existsSync)).toEqual([])
  1902 | 
  1903 |   const ids = put.map((r) => r.id!)
  1904 |   const b = asOwner('q.allowBack', { ids }) as Back
> 1905 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
       |                                              ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Tysiąc\\Temp\\0.tmp: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
  1906 |   expect(b.ids).toEqual(ids)
  1907 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1908 |   expect(consent(b)).toBe(0)
  1909 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1910 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1911 | })
  1912 | 
  1913 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1914 |   const dir = programFiles('Każdy folder')
  1915 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1916 |   for (const f of folders) mkdirSync(f)
  1917 |   // Two of each folder, but not one after another.
  1918 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1919 |   const items = (await measure(...paths)).map(exact)
  1920 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1921 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1922 |     expect(covered.length).toBeGreaterThan(0)
  1923 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1924 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1925 |   }
  1926 |   const ids = new Map<string, string>()
  1927 |   let rounds = 0
  1928 |   for (let rest = items; rest.length; rounds++) {
  1929 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1930 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1931 |     expect(consent(t)).toBe(0)
  1932 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1933 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1934 |   }
  1935 |   expect(rounds).toBeGreaterThan(1)
  1936 |   expect(paths.filter(existsSync)).toEqual([])
  1937 |   for (let rest = paths; rest.length;) {
  1938 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1939 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1940 |     whole(t, some, rest)
  1941 |     expect(consent(t)).toBe(0)
  1942 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1943 |     rest = rest.filter((p) => !some.includes(p))
  1944 |   }
  1945 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1946 | })
  1947 | 
  1948 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1949 |   const dir = shared('Kopie i zadania')
  1950 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1951 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1952 |   for (const f of files) file(`${dir}\\${f}`)
  1953 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1954 |   ps([
  1955 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1956 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1957 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1958 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1959 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1960 |   ].join('\n'))
  1961 |   try {
  1962 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1963 |       const r = await attempt(`${dir}\\${path}`)
  1964 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1965 |     }
  1966 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1967 |       const r = await attempt(`${dir}\\${path}`)
  1968 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1969 |       if (r.id) await back(r.id)
  1970 |     }
  1971 |   } finally {
  1972 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1973 |   }
  1974 | })
  1975 | 
  1976 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1977 |   const dir = shared('Założył instalator')
  1978 |   const folder = `${dir}\\Instalator\\dane`
  1979 |   mkdirSync(folder, { recursive: true })
  1980 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1981 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1982 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1983 |   expect(r!.error).toBeUndefined()
  1984 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1985 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1986 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1987 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1988 |   const own = `${dir}\\Zwykły`
  1989 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1990 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1991 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1992 | })
  1993 | 
  1994 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1995 |   const dir = fresh('Inna litera')
  1996 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1997 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1998 |   // As the journal is when the disk was Q: at the time.
  1999 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  2000 |   const lines = readFileSync(log, 'utf8')
  2001 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  2002 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  2003 |   take(owner.sid)
  2004 |   const [no] = await putAs(other)
  2005 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
```