# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:2034:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Jedna zepsuta\\dobra.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "c15d7b1b263f46c2bc59d4e9d8336923",
-   "path": "T:\\Jedna zepsuta\\dobra.txt",
  }
```

# Test source

```ts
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
  2006 |   expect(strange()).toEqual([])
  2007 |   expect(uninstall()).toBe(19)
  2008 |   take('S-1-5-18')
  2009 |   writeFileSync(log, lines)
  2010 |   await back(r!.id!)
  2011 | })
  2012 | 
  2013 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  2014 |   const many = 200
  2015 |   const old = `${HOLD}.obcy-01234567`
  2016 |   mkdirSync(old)
  2017 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  2018 |   for (let i = 0; i < many; i++) {
  2019 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  2020 |     mkdirSync(entry)
  2021 |     linkSync(big, `${entry}\\meta.json`)
  2022 |   }
  2023 |   const from = Date.now()
  2024 |   const { gaps } = await page()
  2025 |   const took = Date.now() - from
  2026 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  2027 |   rmSync(old, { recursive: true })
  2028 |   expect(took).toBeLessThan(10_000)
  2029 |   expect(gaps.length).toBeLessThanOrEqual(51)
  2030 |   // Each of them and the folder itself.
  2031 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  2032 | })
  2033 | 
  2034 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  2035 |   const dir = programFiles('Jedna zepsuta')
  2036 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  2037 |   const ids = await taken(...paths)
  2038 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  2039 |   const no = asOwner('q.allowBack', { ids })
  2040 |   rmSync(POINT)
  2041 |   const good = returned(ids[0]!)
> 2042 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
       |                ^ Error: expect(received).toEqual(expected) // deep equality
  2043 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  2044 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  2045 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  2046 | })
  2047 | 
  2048 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  2049 |   const dir = shared('Własne konta')
  2050 |   const mine = `${dir}\\Moj`
  2051 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  2052 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  2053 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  2054 |   expect(r!.error).toBeUndefined()
  2055 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  2056 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  2057 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  2058 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  2059 | })
  2060 | 
  2061 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  2062 |   const dir = shared('Zadania')
  2063 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  2064 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  2065 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  2066 |   ps([
  2067 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  2068 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  2069 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  2070 |   ].join('\n'))
  2071 |   try {
  2072 |     const from = Date.now()
  2073 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  2074 |       const r = await attempt(`${dir}\\${path}`)
  2075 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  2076 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  2077 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  2078 |     }
  2079 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  2080 |     // No consent of Windows is asked for it either.
  2081 |     const [m] = await measure(`${dir}\\Dostawca`)
  2082 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  2083 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  2084 |   } finally {
  2085 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  2086 |   }
  2087 | })
  2088 | 
  2089 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  2090 |   const dir = fresh('Podstawiony')
  2091 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  2092 |   expect(existsSync(HOLD)).toBe(false)
  2093 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  2094 |   const before = await page()
  2095 |   expect(before.total).toBe(0)
  2096 |   expect(before.gaps.join('\n')).toContain(HOLD)
  2097 |   // A look changes nothing.
  2098 |   expect(strange()).toEqual([])
  2099 |   expect(uninstall()).toBe(0)
  2100 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  2101 |   await ready()
  2102 | 
  2103 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  2104 |   expect(r!.error).toBeUndefined()
  2105 |   const [aside] = strange()
  2106 |   expect(strange()).toHaveLength(1)
  2107 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  2108 |   const after = await page()
  2109 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  2110 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  2111 |   expect(uninstall()).toBe(19)
  2112 |   await back(r!.id!)
  2113 |   // What is ours is out of it, and what is not does not keep the helper here.
  2114 |   expect(uninstall()).toBe(0)
  2115 |   rmSync(DRIVE + aside!, { recursive: true })
  2116 | })
  2117 | 
  2118 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  2119 |   const dir = fresh('Obce')
  2120 |   const target = fresh('Cel')
  2121 |   file(`${target}\\cenne.txt`, 'cenne')
  2122 |   for (const [what, make] of [
  2123 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  2124 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  2125 |     ['plik', () => void file(HOLD, 'plik')]
  2126 |   ] as const) {
  2127 |     rmSync(HOLD, { recursive: true, force: true })
  2128 |     make()
  2129 |     expect(await list(), what).toEqual([])
  2130 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  2131 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  2132 |     expect(old, what).toHaveLength(1)
  2133 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  2134 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  2135 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  2136 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  2137 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  2138 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  2139 |     const { gaps, total } = await page()
  2140 |     expect(total, what).toBe(1)
  2141 |     expect(gaps, what).toHaveLength(1)
  2142 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
```