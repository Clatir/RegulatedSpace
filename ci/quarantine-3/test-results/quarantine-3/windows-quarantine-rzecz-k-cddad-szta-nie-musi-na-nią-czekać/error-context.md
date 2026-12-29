# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:2001:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Jedna zepsuta\\dobra.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "3f398318b19645dd8e47e9e2976c986d",
-   "path": "T:\\Jedna zepsuta\\dobra.txt",
  }
```

# Test source

```ts
  1909 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1910 |     rest = rest.filter((p) => !some.includes(p))
  1911 |   }
  1912 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1913 | })
  1914 | 
  1915 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1916 |   const dir = shared('Kopie i zadania')
  1917 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1918 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1919 |   for (const f of files) file(`${dir}\\${f}`)
  1920 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1921 |   ps([
  1922 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1923 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1924 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1925 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1926 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1927 |   ].join('\n'))
  1928 |   try {
  1929 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1930 |       const r = await attempt(`${dir}\\${path}`)
  1931 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1932 |     }
  1933 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1934 |       const r = await attempt(`${dir}\\${path}`)
  1935 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1936 |       if (r.id) await back(r.id)
  1937 |     }
  1938 |   } finally {
  1939 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1940 |   }
  1941 | })
  1942 | 
  1943 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1944 |   const dir = shared('Założył instalator')
  1945 |   const folder = `${dir}\\Instalator\\dane`
  1946 |   mkdirSync(folder, { recursive: true })
  1947 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1948 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1949 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1950 |   expect(r!.error).toBeUndefined()
  1951 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1952 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1953 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1954 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1955 |   const own = `${dir}\\Zwykły`
  1956 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1957 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1958 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1959 | })
  1960 | 
  1961 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1962 |   const dir = fresh('Inna litera')
  1963 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1964 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1965 |   // As the journal is when the disk was Q: at the time.
  1966 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1967 |   const lines = readFileSync(log, 'utf8')
  1968 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1969 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1970 |   take(owner.sid)
  1971 |   const [no] = await putAs(other)
  1972 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  1973 |   expect(strange()).toEqual([])
  1974 |   expect(uninstall()).toBe(19)
  1975 |   take('S-1-5-18')
  1976 |   writeFileSync(log, lines)
  1977 |   await back(r!.id!)
  1978 | })
  1979 | 
  1980 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  1981 |   const many = 200
  1982 |   const old = `${HOLD}.obcy-01234567`
  1983 |   mkdirSync(old)
  1984 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  1985 |   for (let i = 0; i < many; i++) {
  1986 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  1987 |     mkdirSync(entry)
  1988 |     linkSync(big, `${entry}\\meta.json`)
  1989 |   }
  1990 |   const from = Date.now()
  1991 |   const { gaps } = await page()
  1992 |   const took = Date.now() - from
  1993 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  1994 |   rmSync(old, { recursive: true })
  1995 |   expect(took).toBeLessThan(10_000)
  1996 |   expect(gaps.length).toBeLessThanOrEqual(51)
  1997 |   // Each of them and the folder itself.
  1998 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  1999 | })
  2000 | 
  2001 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  2002 |   const dir = programFiles('Jedna zepsuta')
  2003 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  2004 |   const ids = await taken(...paths)
  2005 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  2006 |   const no = asOwner('q.allowBack', { ids })
  2007 |   rmSync(POINT)
  2008 |   const good = returned(ids[0]!)
> 2009 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
       |                ^ Error: expect(received).toEqual(expected) // deep equality
  2010 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  2011 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  2012 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  2013 | })
  2014 | 
  2015 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  2016 |   const dir = shared('Własne konta')
  2017 |   const mine = `${dir}\\Moj`
  2018 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  2019 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  2020 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  2021 |   expect(r!.error).toBeUndefined()
  2022 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  2023 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  2024 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  2025 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  2026 | })
  2027 | 
  2028 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  2029 |   const dir = shared('Zadania')
  2030 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  2031 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  2032 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  2033 |   ps([
  2034 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  2035 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  2036 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  2037 |   ].join('\n'))
  2038 |   try {
  2039 |     const from = Date.now()
  2040 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  2041 |       const r = await attempt(`${dir}\\${path}`)
  2042 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  2043 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  2044 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  2045 |     }
  2046 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  2047 |     // No consent of Windows is asked for it either.
  2048 |     const [m] = await measure(`${dir}\\Dostawca`)
  2049 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  2050 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  2051 |   } finally {
  2052 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  2053 |   }
  2054 | })
  2055 | 
  2056 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  2057 |   const dir = fresh('Podstawiony')
  2058 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  2059 |   expect(existsSync(HOLD)).toBe(false)
  2060 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  2061 |   const before = await page()
  2062 |   expect(before.total).toBe(0)
  2063 |   expect(before.gaps.join('\n')).toContain(HOLD)
  2064 |   // A look changes nothing.
  2065 |   expect(strange()).toEqual([])
  2066 |   expect(uninstall()).toBe(0)
  2067 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  2068 |   await ready()
  2069 | 
  2070 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  2071 |   expect(r!.error).toBeUndefined()
  2072 |   const [aside] = strange()
  2073 |   expect(strange()).toHaveLength(1)
  2074 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  2075 |   const after = await page()
  2076 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  2077 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  2078 |   expect(uninstall()).toBe(19)
  2079 |   await back(r!.id!)
  2080 |   // What is ours is out of it, and what is not does not keep the helper here.
  2081 |   expect(uninstall()).toBe(0)
  2082 |   rmSync(DRIVE + aside!, { recursive: true })
  2083 | })
  2084 | 
  2085 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  2086 |   const dir = fresh('Obce')
  2087 |   const target = fresh('Cel')
  2088 |   file(`${target}\\cenne.txt`, 'cenne')
  2089 |   for (const [what, make] of [
  2090 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  2091 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  2092 |     ['plik', () => void file(HOLD, 'plik')]
  2093 |   ] as const) {
  2094 |     rmSync(HOLD, { recursive: true, force: true })
  2095 |     make()
  2096 |     expect(await list(), what).toEqual([])
  2097 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  2098 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  2099 |     expect(old, what).toHaveLength(1)
  2100 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  2101 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  2102 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  2103 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  2104 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  2105 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  2106 |     const { gaps, total } = await page()
  2107 |     expect(total, what).toBe(1)
  2108 |     expect(gaps, what).toHaveLength(1)
  2109 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
```