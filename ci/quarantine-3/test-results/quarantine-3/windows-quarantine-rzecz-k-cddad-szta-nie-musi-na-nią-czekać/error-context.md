# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:1862:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Jedna zepsuta\\dobra.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "0b61531704a9493c87c252628075abf5",
-   "path": "T:\\Jedna zepsuta\\dobra.txt",
  }
```

# Test source

```ts
  1770 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1771 |     rest = rest.filter((p) => !some.includes(p))
  1772 |   }
  1773 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1774 | })
  1775 | 
  1776 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1777 |   const dir = shared('Kopie i zadania')
  1778 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1779 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1780 |   for (const f of files) file(`${dir}\\${f}`)
  1781 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1782 |   ps([
  1783 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1784 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1785 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1786 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1787 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1788 |   ].join('\n'))
  1789 |   try {
  1790 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1791 |       const r = await attempt(`${dir}\\${path}`)
  1792 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1793 |     }
  1794 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1795 |       const r = await attempt(`${dir}\\${path}`)
  1796 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1797 |       if (r.id) await back(r.id)
  1798 |     }
  1799 |   } finally {
  1800 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1801 |   }
  1802 | })
  1803 | 
  1804 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1805 |   const dir = shared('Założył instalator')
  1806 |   const folder = `${dir}\\Instalator\\dane`
  1807 |   mkdirSync(folder, { recursive: true })
  1808 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1809 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1810 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1811 |   expect(r!.error).toBeUndefined()
  1812 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1813 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1814 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1815 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1816 |   const own = `${dir}\\Zwykły`
  1817 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1818 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1819 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1820 | })
  1821 | 
  1822 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1823 |   const dir = fresh('Inna litera')
  1824 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1825 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1826 |   // As the journal is when the disk was Q: at the time.
  1827 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1828 |   const lines = readFileSync(log, 'utf8')
  1829 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1830 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1831 |   take(owner.sid)
  1832 |   const [no] = await putAs(other)
  1833 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  1834 |   expect(strange()).toEqual([])
  1835 |   expect(uninstall()).toBe(19)
  1836 |   take('S-1-5-18')
  1837 |   writeFileSync(log, lines)
  1838 |   await back(r!.id!)
  1839 | })
  1840 | 
  1841 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  1842 |   const many = 200
  1843 |   const old = `${HOLD}.obcy-01234567`
  1844 |   mkdirSync(old)
  1845 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  1846 |   for (let i = 0; i < many; i++) {
  1847 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  1848 |     mkdirSync(entry)
  1849 |     linkSync(big, `${entry}\\meta.json`)
  1850 |   }
  1851 |   const from = Date.now()
  1852 |   const { gaps } = await page()
  1853 |   const took = Date.now() - from
  1854 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  1855 |   rmSync(old, { recursive: true })
  1856 |   expect(took).toBeLessThan(10_000)
  1857 |   expect(gaps.length).toBeLessThanOrEqual(51)
  1858 |   // Each of them and the folder itself.
  1859 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  1860 | })
  1861 | 
  1862 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  1863 |   const dir = programFiles('Jedna zepsuta')
  1864 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  1865 |   const ids = await taken(...paths)
  1866 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  1867 |   const no = asOwner('q.allowBack', { ids })
  1868 |   rmSync(POINT)
  1869 |   const good = returned(ids[0]!)
> 1870 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
       |                ^ Error: expect(received).toEqual(expected) // deep equality
  1871 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  1872 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  1873 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  1874 | })
  1875 | 
  1876 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  1877 |   const dir = shared('Własne konta')
  1878 |   const mine = `${dir}\\Moj`
  1879 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1880 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  1881 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  1882 |   expect(r!.error).toBeUndefined()
  1883 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  1884 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  1885 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  1886 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  1887 | })
  1888 | 
  1889 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  1890 |   const dir = shared('Zadania')
  1891 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1892 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  1893 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  1894 |   ps([
  1895 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  1896 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  1897 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  1898 |   ].join('\n'))
  1899 |   try {
  1900 |     const from = Date.now()
  1901 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  1902 |       const r = await attempt(`${dir}\\${path}`)
  1903 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  1904 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  1905 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  1906 |     }
  1907 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  1908 |     // No consent of Windows is asked for it either.
  1909 |     const [m] = await measure(`${dir}\\Dostawca`)
  1910 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  1911 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  1912 |   } finally {
  1913 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1914 |   }
  1915 | })
  1916 | 
  1917 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  1918 |   const dir = fresh('Podstawiony')
  1919 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  1920 |   expect(existsSync(HOLD)).toBe(false)
  1921 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  1922 |   const before = await page()
  1923 |   expect(before.total).toBe(0)
  1924 |   expect(before.gaps.join('\n')).toContain(HOLD)
  1925 |   // A look changes nothing.
  1926 |   expect(strange()).toEqual([])
  1927 |   expect(uninstall()).toBe(0)
  1928 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  1929 |   await ready()
  1930 | 
  1931 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  1932 |   expect(r!.error).toBeUndefined()
  1933 |   const [aside] = strange()
  1934 |   expect(strange()).toHaveLength(1)
  1935 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  1936 |   const after = await page()
  1937 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  1938 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  1939 |   expect(uninstall()).toBe(19)
  1940 |   await back(r!.id!)
  1941 |   // What is ours is out of it, and what is not does not keep the helper here.
  1942 |   expect(uninstall()).toBe(0)
  1943 |   rmSync(DRIVE + aside!, { recursive: true })
  1944 | })
  1945 | 
  1946 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  1947 |   const dir = fresh('Obce')
  1948 |   const target = fresh('Cel')
  1949 |   file(`${target}\\cenne.txt`, 'cenne')
  1950 |   for (const [what, make] of [
  1951 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  1952 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  1953 |     ['plik', () => void file(HOLD, 'plik')]
  1954 |   ] as const) {
  1955 |     rmSync(HOLD, { recursive: true, force: true })
  1956 |     make()
  1957 |     expect(await list(), what).toEqual([])
  1958 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  1959 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  1960 |     expect(old, what).toHaveLength(1)
  1961 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1962 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  1963 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  1964 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  1965 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  1966 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  1967 |     const { gaps, total } = await page()
  1968 |     expect(total, what).toBe(1)
  1969 |     expect(gaps, what).toHaveLength(1)
  1970 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
```