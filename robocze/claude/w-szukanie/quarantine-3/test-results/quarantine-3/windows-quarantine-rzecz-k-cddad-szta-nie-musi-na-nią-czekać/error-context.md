# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:1916:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Jedna zepsuta\\dobra.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "084e3ab6a839402fb0961d3b494063e6",
-   "path": "T:\\Jedna zepsuta\\dobra.txt",
  }
```

# Test source

```ts
  1824 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1825 |     rest = rest.filter((p) => !some.includes(p))
  1826 |   }
  1827 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1828 | })
  1829 | 
  1830 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1831 |   const dir = shared('Kopie i zadania')
  1832 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1833 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1834 |   for (const f of files) file(`${dir}\\${f}`)
  1835 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1836 |   ps([
  1837 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1838 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1839 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1840 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1841 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1842 |   ].join('\n'))
  1843 |   try {
  1844 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1845 |       const r = await attempt(`${dir}\\${path}`)
  1846 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1847 |     }
  1848 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1849 |       const r = await attempt(`${dir}\\${path}`)
  1850 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1851 |       if (r.id) await back(r.id)
  1852 |     }
  1853 |   } finally {
  1854 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1855 |   }
  1856 | })
  1857 | 
  1858 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1859 |   const dir = shared('Założył instalator')
  1860 |   const folder = `${dir}\\Instalator\\dane`
  1861 |   mkdirSync(folder, { recursive: true })
  1862 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1863 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1864 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1865 |   expect(r!.error).toBeUndefined()
  1866 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1867 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1868 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1869 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1870 |   const own = `${dir}\\Zwykły`
  1871 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1872 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1873 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1874 | })
  1875 | 
  1876 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1877 |   const dir = fresh('Inna litera')
  1878 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1879 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1880 |   // As the journal is when the disk was Q: at the time.
  1881 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1882 |   const lines = readFileSync(log, 'utf8')
  1883 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1884 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1885 |   take(owner.sid)
  1886 |   const [no] = await putAs(other)
  1887 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  1888 |   expect(strange()).toEqual([])
  1889 |   expect(uninstall()).toBe(19)
  1890 |   take('S-1-5-18')
  1891 |   writeFileSync(log, lines)
  1892 |   await back(r!.id!)
  1893 | })
  1894 | 
  1895 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  1896 |   const many = 200
  1897 |   const old = `${HOLD}.obcy-01234567`
  1898 |   mkdirSync(old)
  1899 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  1900 |   for (let i = 0; i < many; i++) {
  1901 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  1902 |     mkdirSync(entry)
  1903 |     linkSync(big, `${entry}\\meta.json`)
  1904 |   }
  1905 |   const from = Date.now()
  1906 |   const { gaps } = await page()
  1907 |   const took = Date.now() - from
  1908 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  1909 |   rmSync(old, { recursive: true })
  1910 |   expect(took).toBeLessThan(10_000)
  1911 |   expect(gaps.length).toBeLessThanOrEqual(51)
  1912 |   // Each of them and the folder itself.
  1913 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  1914 | })
  1915 | 
  1916 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  1917 |   const dir = programFiles('Jedna zepsuta')
  1918 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  1919 |   const ids = await taken(...paths)
  1920 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  1921 |   const no = asOwner('q.allowBack', { ids })
  1922 |   rmSync(POINT)
  1923 |   const good = returned(ids[0]!)
> 1924 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
       |                ^ Error: expect(received).toEqual(expected) // deep equality
  1925 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  1926 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  1927 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  1928 | })
  1929 | 
  1930 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  1931 |   const dir = shared('Własne konta')
  1932 |   const mine = `${dir}\\Moj`
  1933 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1934 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  1935 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  1936 |   expect(r!.error).toBeUndefined()
  1937 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  1938 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  1939 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  1940 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  1941 | })
  1942 | 
  1943 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  1944 |   const dir = shared('Zadania')
  1945 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1946 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  1947 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  1948 |   ps([
  1949 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  1950 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  1951 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  1952 |   ].join('\n'))
  1953 |   try {
  1954 |     const from = Date.now()
  1955 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  1956 |       const r = await attempt(`${dir}\\${path}`)
  1957 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  1958 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  1959 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  1960 |     }
  1961 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  1962 |     // No consent of Windows is asked for it either.
  1963 |     const [m] = await measure(`${dir}\\Dostawca`)
  1964 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  1965 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  1966 |   } finally {
  1967 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1968 |   }
  1969 | })
  1970 | 
  1971 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  1972 |   const dir = fresh('Podstawiony')
  1973 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  1974 |   expect(existsSync(HOLD)).toBe(false)
  1975 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  1976 |   const before = await page()
  1977 |   expect(before.total).toBe(0)
  1978 |   expect(before.gaps.join('\n')).toContain(HOLD)
  1979 |   // A look changes nothing.
  1980 |   expect(strange()).toEqual([])
  1981 |   expect(uninstall()).toBe(0)
  1982 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  1983 |   await ready()
  1984 | 
  1985 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  1986 |   expect(r!.error).toBeUndefined()
  1987 |   const [aside] = strange()
  1988 |   expect(strange()).toHaveLength(1)
  1989 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  1990 |   const after = await page()
  1991 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  1992 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  1993 |   expect(uninstall()).toBe(19)
  1994 |   await back(r!.id!)
  1995 |   // What is ours is out of it, and what is not does not keep the helper here.
  1996 |   expect(uninstall()).toBe(0)
  1997 |   rmSync(DRIVE + aside!, { recursive: true })
  1998 | })
  1999 | 
  2000 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  2001 |   const dir = fresh('Obce')
  2002 |   const target = fresh('Cel')
  2003 |   file(`${target}\\cenne.txt`, 'cenne')
  2004 |   for (const [what, make] of [
  2005 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  2006 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  2007 |     ['plik', () => void file(HOLD, 'plik')]
  2008 |   ] as const) {
  2009 |     rmSync(HOLD, { recursive: true, force: true })
  2010 |     make()
  2011 |     expect(await list(), what).toEqual([])
  2012 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  2013 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  2014 |     expect(old, what).toHaveLength(1)
  2015 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  2016 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  2017 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  2018 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  2019 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  2020 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  2021 |     const { gaps, total } = await page()
  2022 |     expect(total, what).toBe(1)
  2023 |     expect(gaps, what).toHaveLength(1)
  2024 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
```