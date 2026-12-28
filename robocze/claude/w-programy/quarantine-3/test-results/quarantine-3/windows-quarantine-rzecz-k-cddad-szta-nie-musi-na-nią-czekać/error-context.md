# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:1899:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Jedna zepsuta\\dobra.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "c9d18f935fc84a2a99dfe81c200561a0",
-   "path": "T:\\Jedna zepsuta\\dobra.txt",
  }
```

# Test source

```ts
  1807 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1808 |     rest = rest.filter((p) => !some.includes(p))
  1809 |   }
  1810 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1811 | })
  1812 | 
  1813 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1814 |   const dir = shared('Kopie i zadania')
  1815 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1816 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1817 |   for (const f of files) file(`${dir}\\${f}`)
  1818 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1819 |   ps([
  1820 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1821 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1822 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1823 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1824 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1825 |   ].join('\n'))
  1826 |   try {
  1827 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1828 |       const r = await attempt(`${dir}\\${path}`)
  1829 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1830 |     }
  1831 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1832 |       const r = await attempt(`${dir}\\${path}`)
  1833 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1834 |       if (r.id) await back(r.id)
  1835 |     }
  1836 |   } finally {
  1837 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1838 |   }
  1839 | })
  1840 | 
  1841 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1842 |   const dir = shared('Założył instalator')
  1843 |   const folder = `${dir}\\Instalator\\dane`
  1844 |   mkdirSync(folder, { recursive: true })
  1845 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1846 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1847 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1848 |   expect(r!.error).toBeUndefined()
  1849 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1850 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1851 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1852 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1853 |   const own = `${dir}\\Zwykły`
  1854 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1855 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1856 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1857 | })
  1858 | 
  1859 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1860 |   const dir = fresh('Inna litera')
  1861 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1862 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1863 |   // As the journal is when the disk was Q: at the time.
  1864 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1865 |   const lines = readFileSync(log, 'utf8')
  1866 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1867 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1868 |   take(owner.sid)
  1869 |   const [no] = await putAs(other)
  1870 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  1871 |   expect(strange()).toEqual([])
  1872 |   expect(uninstall()).toBe(19)
  1873 |   take('S-1-5-18')
  1874 |   writeFileSync(log, lines)
  1875 |   await back(r!.id!)
  1876 | })
  1877 | 
  1878 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  1879 |   const many = 200
  1880 |   const old = `${HOLD}.obcy-01234567`
  1881 |   mkdirSync(old)
  1882 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  1883 |   for (let i = 0; i < many; i++) {
  1884 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  1885 |     mkdirSync(entry)
  1886 |     linkSync(big, `${entry}\\meta.json`)
  1887 |   }
  1888 |   const from = Date.now()
  1889 |   const { gaps } = await page()
  1890 |   const took = Date.now() - from
  1891 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  1892 |   rmSync(old, { recursive: true })
  1893 |   expect(took).toBeLessThan(10_000)
  1894 |   expect(gaps.length).toBeLessThanOrEqual(51)
  1895 |   // Each of them and the folder itself.
  1896 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  1897 | })
  1898 | 
  1899 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  1900 |   const dir = programFiles('Jedna zepsuta')
  1901 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  1902 |   const ids = await taken(...paths)
  1903 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  1904 |   const no = asOwner('q.allowBack', { ids })
  1905 |   rmSync(POINT)
  1906 |   const good = returned(ids[0]!)
> 1907 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
       |                ^ Error: expect(received).toEqual(expected) // deep equality
  1908 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  1909 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  1910 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  1911 | })
  1912 | 
  1913 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  1914 |   const dir = shared('Własne konta')
  1915 |   const mine = `${dir}\\Moj`
  1916 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1917 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  1918 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  1919 |   expect(r!.error).toBeUndefined()
  1920 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  1921 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  1922 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  1923 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  1924 | })
  1925 | 
  1926 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  1927 |   const dir = shared('Zadania')
  1928 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1929 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  1930 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  1931 |   ps([
  1932 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  1933 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  1934 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  1935 |   ].join('\n'))
  1936 |   try {
  1937 |     const from = Date.now()
  1938 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  1939 |       const r = await attempt(`${dir}\\${path}`)
  1940 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  1941 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  1942 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  1943 |     }
  1944 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  1945 |     // No consent of Windows is asked for it either.
  1946 |     const [m] = await measure(`${dir}\\Dostawca`)
  1947 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  1948 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  1949 |   } finally {
  1950 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1951 |   }
  1952 | })
  1953 | 
  1954 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  1955 |   const dir = fresh('Podstawiony')
  1956 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  1957 |   expect(existsSync(HOLD)).toBe(false)
  1958 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  1959 |   const before = await page()
  1960 |   expect(before.total).toBe(0)
  1961 |   expect(before.gaps.join('\n')).toContain(HOLD)
  1962 |   // A look changes nothing.
  1963 |   expect(strange()).toEqual([])
  1964 |   expect(uninstall()).toBe(0)
  1965 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  1966 |   await ready()
  1967 | 
  1968 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  1969 |   expect(r!.error).toBeUndefined()
  1970 |   const [aside] = strange()
  1971 |   expect(strange()).toHaveLength(1)
  1972 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  1973 |   const after = await page()
  1974 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  1975 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  1976 |   expect(uninstall()).toBe(19)
  1977 |   await back(r!.id!)
  1978 |   // What is ours is out of it, and what is not does not keep the helper here.
  1979 |   expect(uninstall()).toBe(0)
  1980 |   rmSync(DRIVE + aside!, { recursive: true })
  1981 | })
  1982 | 
  1983 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  1984 |   const dir = fresh('Obce')
  1985 |   const target = fresh('Cel')
  1986 |   file(`${target}\\cenne.txt`, 'cenne')
  1987 |   for (const [what, make] of [
  1988 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  1989 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  1990 |     ['plik', () => void file(HOLD, 'plik')]
  1991 |   ] as const) {
  1992 |     rmSync(HOLD, { recursive: true, force: true })
  1993 |     make()
  1994 |     expect(await list(), what).toEqual([])
  1995 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  1996 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  1997 |     expect(old, what).toHaveLength(1)
  1998 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1999 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  2000 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  2001 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  2002 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  2003 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  2004 |     const { gaps, total } = await page()
  2005 |     expect(total, what).toBe(1)
  2006 |     expect(gaps, what).toHaveLength(1)
  2007 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
```