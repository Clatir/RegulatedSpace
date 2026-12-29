# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:1879:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Jedna zepsuta\\dobra.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "eb6c75b899054483946160d17cf11de7",
-   "path": "T:\\Jedna zepsuta\\dobra.txt",
  }
```

# Test source

```ts
  1787 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1788 |     rest = rest.filter((p) => !some.includes(p))
  1789 |   }
  1790 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1791 | })
  1792 | 
  1793 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1794 |   const dir = shared('Kopie i zadania')
  1795 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1796 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1797 |   for (const f of files) file(`${dir}\\${f}`)
  1798 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1799 |   ps([
  1800 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1801 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1802 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1803 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1804 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1805 |   ].join('\n'))
  1806 |   try {
  1807 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1808 |       const r = await attempt(`${dir}\\${path}`)
  1809 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1810 |     }
  1811 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1812 |       const r = await attempt(`${dir}\\${path}`)
  1813 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1814 |       if (r.id) await back(r.id)
  1815 |     }
  1816 |   } finally {
  1817 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1818 |   }
  1819 | })
  1820 | 
  1821 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1822 |   const dir = shared('Założył instalator')
  1823 |   const folder = `${dir}\\Instalator\\dane`
  1824 |   mkdirSync(folder, { recursive: true })
  1825 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1826 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1827 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1828 |   expect(r!.error).toBeUndefined()
  1829 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1830 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1831 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1832 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1833 |   const own = `${dir}\\Zwykły`
  1834 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1835 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1836 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1837 | })
  1838 | 
  1839 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1840 |   const dir = fresh('Inna litera')
  1841 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1842 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1843 |   // As the journal is when the disk was Q: at the time.
  1844 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1845 |   const lines = readFileSync(log, 'utf8')
  1846 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1847 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1848 |   take(owner.sid)
  1849 |   const [no] = await putAs(other)
  1850 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  1851 |   expect(strange()).toEqual([])
  1852 |   expect(uninstall()).toBe(19)
  1853 |   take('S-1-5-18')
  1854 |   writeFileSync(log, lines)
  1855 |   await back(r!.id!)
  1856 | })
  1857 | 
  1858 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  1859 |   const many = 200
  1860 |   const old = `${HOLD}.obcy-01234567`
  1861 |   mkdirSync(old)
  1862 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  1863 |   for (let i = 0; i < many; i++) {
  1864 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  1865 |     mkdirSync(entry)
  1866 |     linkSync(big, `${entry}\\meta.json`)
  1867 |   }
  1868 |   const from = Date.now()
  1869 |   const { gaps } = await page()
  1870 |   const took = Date.now() - from
  1871 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  1872 |   rmSync(old, { recursive: true })
  1873 |   expect(took).toBeLessThan(10_000)
  1874 |   expect(gaps.length).toBeLessThanOrEqual(51)
  1875 |   // Each of them and the folder itself.
  1876 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  1877 | })
  1878 | 
  1879 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  1880 |   const dir = programFiles('Jedna zepsuta')
  1881 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  1882 |   const ids = await taken(...paths)
  1883 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  1884 |   const no = asOwner('q.allowBack', { ids })
  1885 |   rmSync(POINT)
  1886 |   const good = returned(ids[0]!)
> 1887 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
       |                ^ Error: expect(received).toEqual(expected) // deep equality
  1888 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  1889 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  1890 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  1891 | })
  1892 | 
  1893 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  1894 |   const dir = shared('Własne konta')
  1895 |   const mine = `${dir}\\Moj`
  1896 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1897 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  1898 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  1899 |   expect(r!.error).toBeUndefined()
  1900 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  1901 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  1902 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  1903 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  1904 | })
  1905 | 
  1906 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  1907 |   const dir = shared('Zadania')
  1908 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1909 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  1910 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  1911 |   ps([
  1912 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  1913 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  1914 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  1915 |   ].join('\n'))
  1916 |   try {
  1917 |     const from = Date.now()
  1918 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  1919 |       const r = await attempt(`${dir}\\${path}`)
  1920 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  1921 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  1922 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  1923 |     }
  1924 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  1925 |     // No consent of Windows is asked for it either.
  1926 |     const [m] = await measure(`${dir}\\Dostawca`)
  1927 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  1928 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  1929 |   } finally {
  1930 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1931 |   }
  1932 | })
  1933 | 
  1934 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  1935 |   const dir = fresh('Podstawiony')
  1936 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  1937 |   expect(existsSync(HOLD)).toBe(false)
  1938 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  1939 |   const before = await page()
  1940 |   expect(before.total).toBe(0)
  1941 |   expect(before.gaps.join('\n')).toContain(HOLD)
  1942 |   // A look changes nothing.
  1943 |   expect(strange()).toEqual([])
  1944 |   expect(uninstall()).toBe(0)
  1945 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  1946 |   await ready()
  1947 | 
  1948 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  1949 |   expect(r!.error).toBeUndefined()
  1950 |   const [aside] = strange()
  1951 |   expect(strange()).toHaveLength(1)
  1952 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  1953 |   const after = await page()
  1954 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  1955 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  1956 |   expect(uninstall()).toBe(19)
  1957 |   await back(r!.id!)
  1958 |   // What is ours is out of it, and what is not does not keep the helper here.
  1959 |   expect(uninstall()).toBe(0)
  1960 |   rmSync(DRIVE + aside!, { recursive: true })
  1961 | })
  1962 | 
  1963 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  1964 |   const dir = fresh('Obce')
  1965 |   const target = fresh('Cel')
  1966 |   file(`${target}\\cenne.txt`, 'cenne')
  1967 |   for (const [what, make] of [
  1968 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  1969 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  1970 |     ['plik', () => void file(HOLD, 'plik')]
  1971 |   ] as const) {
  1972 |     rmSync(HOLD, { recursive: true, force: true })
  1973 |     make()
  1974 |     expect(await list(), what).toEqual([])
  1975 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  1976 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  1977 |     expect(old, what).toHaveLength(1)
  1978 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1979 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  1980 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  1981 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  1982 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  1983 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  1984 |     const { gaps, total } = await page()
  1985 |     expect(total, what).toBe(1)
  1986 |     expect(gaps, what).toHaveLength(1)
  1987 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
```