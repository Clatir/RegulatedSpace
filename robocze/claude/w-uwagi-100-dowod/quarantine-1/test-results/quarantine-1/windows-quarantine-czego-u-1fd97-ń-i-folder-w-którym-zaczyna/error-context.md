# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna
- Location: tests\windows\quarantine.spec.ts:2225:1

# Error details

```
Error: Dostawca

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "Stąd działa zaplanowane zadanie „Aktualizacja testowa”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 24576,
+   "dir": true,
+   "files": 3,
+   "newest": 1798506153447,
+   "path": "T:\\Zadania\\Dostawca",
+   "record": 40,
+   "seq": 1,
+   "stamp": "c3f0069677ca2ffa0e6986d71508a90a1d02ebcd220a1476",
  }
```

```
Error: Dostawca\bin

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "Stąd działa zaplanowane zadanie „Aktualizacja testowa”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 16384,
+   "dir": true,
+   "files": 2,
+   "newest": 1798506153445,
+   "path": "T:\\Zadania\\Dostawca\\bin",
+   "record": 41,
+   "seq": 1,
+   "stamp": "5bfc43618ad9aa719056d5366f887c1eb47fbe374b33a512",
  }
```

```
Error: Dostawca\bin\aktualizacja.exe

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "Stąd działa zaplanowane zadanie „Aktualizacja testowa”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 8192,
+   "dir": false,
+   "files": 1,
+   "newest": 1798506153445,
+   "path": "T:\\Zadania\\Dostawca\\bin\\aktualizacja.exe",
+   "record": 46,
+   "seq": 1,
+   "stamp": "2fbb388b81a64acbe3b0c44298fc1c149afbf4c8996fb924",
  }
```

```
Error: Dostawca\bin\obok.dll

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "To część programu z zaplanowanym zadaniem „Aktualizacja testowa”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 8192,
+   "dir": false,
+   "files": 1,
+   "newest": 1798506153445,
+   "path": "T:\\Zadania\\Dostawca\\bin\\obok.dll",
+   "record": 47,
+   "seq": 1,
+   "stamp": "e9933addd8caaa17e3b0c44298fc1c149afbf4c8996fb924",
  }
```

```
Error: Skrypty

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "Stąd działa zaplanowane zadanie „Sprzątanie testowe”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 8192,
+   "dir": true,
+   "files": 1,
+   "newest": 1798506153447,
+   "path": "T:\\Zadania\\Skrypty",
+   "record": 43,
+   "seq": 1,
+   "stamp": "48a80bcab71b45ed2a6bea15948509f01ffe4fe10a09978a",
  }
```

```
Error: Skrypty\sprzątaj.ps1

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "Stąd działa zaplanowane zadanie „Sprzątanie testowe”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 8192,
+   "dir": false,
+   "files": 1,
+   "newest": 1798506153447,
+   "path": "T:\\Zadania\\Skrypty\\sprzątaj.ps1",
+   "record": 49,
+   "seq": 1,
+   "stamp": "9653b6d02c5905e0e3b0c44298fc1c149afbf4c8996fb924",
  }
```

```
Error: Start

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "W tym folderze zaczyna zaplanowane zadanie „Nocne testowe”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 8192,
+   "dir": true,
+   "files": 1,
+   "newest": 1798506153447,
+   "path": "T:\\Zadania\\Start",
+   "record": 44,
+   "seq": 1,
+   "stamp": "a962ed90def6da30d34c3d7540c9aa358e8c8579460a9647",
  }
```

```
Error: Start\nocne.cmd

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": "W tym folderze zaczyna zaplanowane zadanie „Nocne testowe”. Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.",
+   "bytes": 8192,
+   "dir": false,
+   "files": 1,
+   "newest": 1798506153447,
+   "path": "T:\\Zadania\\Start\\nocne.cmd",
+   "record": 50,
+   "seq": 1,
+   "stamp": "6d603ac9107e8bdbe3b0c44298fc1c149afbf4c8996fb924",
  }
```

# Test source

```ts
  2144 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  2145 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  2146 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  2147 |   expect(r!.error).toBeUndefined()
  2148 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  2149 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  2150 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  2151 |   // As if made by the account itself just now: its own, with what the folder above gives.
  2152 |   const own = `${dir}\\Zwykły`
  2153 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  2154 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  2155 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  2156 | })
  2157 | 
  2158 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  2159 |   const dir = fresh('Inna litera')
  2160 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  2161 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  2162 |   // As the journal is when the disk was Q: at the time.
  2163 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  2164 |   const lines = readFileSync(log, 'utf8')
  2165 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  2166 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  2167 |   take(owner.sid)
  2168 |   const [no] = await putAs(other)
  2169 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  2170 |   expect(strange()).toEqual([])
  2171 |   expect(uninstall()).toBe(19)
  2172 |   take('S-1-5-18')
  2173 |   writeFileSync(log, lines)
  2174 |   await back(r!.id!)
  2175 | })
  2176 | 
  2177 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  2178 |   const many = 200
  2179 |   const old = `${HOLD}.obcy-01234567`
  2180 |   mkdirSync(old)
  2181 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  2182 |   for (let i = 0; i < many; i++) {
  2183 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  2184 |     mkdirSync(entry)
  2185 |     linkSync(big, `${entry}\\meta.json`)
  2186 |   }
  2187 |   const from = Date.now()
  2188 |   const { gaps } = await page()
  2189 |   const took = Date.now() - from
  2190 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  2191 |   rmSync(old, { recursive: true })
  2192 |   expect(took).toBeLessThan(10_000)
  2193 |   expect(gaps.length).toBeLessThanOrEqual(51)
  2194 |   // Each of them and the folder itself.
  2195 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  2196 | })
  2197 | 
  2198 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  2199 |   const dir = programFiles('Jedna zepsuta')
  2200 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  2201 |   const ids = await taken(...paths)
  2202 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  2203 |   const no = asOwner('q.allowBack', { ids })
  2204 |   rmSync(POINT)
  2205 |   const good = returned(ids[0]!)
  2206 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
  2207 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  2208 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  2209 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  2210 | })
  2211 | 
  2212 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  2213 |   const dir = shared('Własne konta')
  2214 |   const mine = `${dir}\\Moj`
  2215 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  2216 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  2217 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  2218 |   expect(r!.error).toBeUndefined()
  2219 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  2220 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  2221 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  2222 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  2223 | })
  2224 | 
  2225 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  2226 |   const dir = shared('Zadania')
  2227 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  2228 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  2229 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  2230 |   ps([
  2231 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  2232 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  2233 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  2234 |   ].join('\n'))
  2235 |   const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  2236 |   try {
  2237 |     const from = Date.now()
  2238 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  2239 |       const r = await attempt(`${dir}\\${path}`)
  2240 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  2241 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  2242 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  2243 |       // Before a move to another disk it is said at once, not after an hour of copying.
> 2244 |       expect.soft(await leaving(`${dir}\\${path}`), path).toMatchObject({ code: 'odmowa', error: r.error })
       |                                                           ^ Error: Start\nocne.cmd
  2245 |     }
  2246 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  2247 |     for (const path of ['Inny', 'Dostawca\\dane']) expect((await leaving(`${dir}\\${path}`)).stamp, path).toMatch(/^[0-9a-f]{48}$/)
  2248 |     // No consent of Windows is asked for it either.
  2249 |     const [m] = await measure(`${dir}\\Dostawca`)
  2250 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  2251 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  2252 |   } finally {
  2253 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  2254 |   }
  2255 | })
  2256 | 
  2257 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  2258 |   const dir = fresh('Podstawiony')
  2259 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  2260 |   expect(existsSync(HOLD)).toBe(false)
  2261 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  2262 |   const before = await page()
  2263 |   expect(before.total).toBe(0)
  2264 |   expect(before.gaps.join('\n')).toContain(HOLD)
  2265 |   // A look changes nothing.
  2266 |   expect(strange()).toEqual([])
  2267 |   expect(uninstall()).toBe(0)
  2268 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  2269 |   await ready()
  2270 | 
  2271 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  2272 |   expect(r!.error).toBeUndefined()
  2273 |   const [aside] = strange()
  2274 |   expect(strange()).toHaveLength(1)
  2275 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  2276 |   const after = await page()
  2277 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  2278 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  2279 |   expect(uninstall()).toBe(19)
  2280 |   await back(r!.id!)
  2281 |   // What is ours is out of it, and what is not does not keep the helper here.
  2282 |   expect(uninstall()).toBe(0)
  2283 |   rmSync(DRIVE + aside!, { recursive: true })
  2284 | })
  2285 | 
  2286 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  2287 |   const dir = fresh('Obce')
  2288 |   const target = fresh('Cel')
  2289 |   file(`${target}\\cenne.txt`, 'cenne')
  2290 |   for (const [what, make] of [
  2291 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  2292 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  2293 |     ['plik', () => void file(HOLD, 'plik')]
  2294 |   ] as const) {
  2295 |     rmSync(HOLD, { recursive: true, force: true })
  2296 |     make()
  2297 |     expect(await list(), what).toEqual([])
  2298 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  2299 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  2300 |     expect(old, what).toHaveLength(1)
  2301 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  2302 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  2303 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  2304 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  2305 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  2306 |     // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
  2307 |     const { gaps, total } = await page()
  2308 |     expect(total, what).toBe(1)
  2309 |     expect(gaps, what).toHaveLength(1)
  2310 |     expect(gaps[0], what).toContain(DRIVE + old[0]!)
  2311 |     expect(gaps[0], what).toMatch({ 'folder zwykłego konta': /obcy właściciel/, dowiązanie: /dowiązanie/, plik: /plik zamiast folderu/ }[what])
  2312 |     rmSync(DRIVE + old[0]!, { recursive: true, force: true })
  2313 |     expect((await page()).gaps, what).toEqual([])
  2314 |     if (what === 'plik') {
  2315 |       expect(psAs(owner, `[IO.File]::WriteAllText('${HOLD}\\x', 'x'); Say 'zapisane'`)).toMatch(/BŁĄD UnauthorizedAccess/)
  2316 |       expect(psAs(owner, `Rename-Item '${HOLD}' 'inna'; Say 'zmieniona'`)).toMatch(/BŁĄD/)
  2317 |     }
  2318 |     await back(r!.id!)
  2319 |   }
  2320 | })
  2321 | 
  2322 | test('folder kwarantanny jest na dysku tylko wtedy, gdy coś w nim leży, i widzi go każde konto', async () => {
  2323 |   const dir = fresh('Pusty')
  2324 |   const [a, b] = await put(file(`${dir}\\a`, 'a'), file(`${dir}\\b`, 'b'))
  2325 |   const name = HOLD.slice(DRIVE.length)
  2326 |   // As the uninstaller looks: by the name in the root of the disk. What is inside stays hidden.
  2327 |   expect(psAs(owner, `Say ([IO.Directory]::Exists('${HOLD}')); Say ([IO.Directory]::GetFileSystemEntries('${DRIVE}', '${name}').Count)`)).toBe('True\n1')
  2328 |   for (const look of [`Get-ChildItem -LiteralPath '${HOLD}' -Force`, `[IO.Directory]::GetFileSystemEntries('${HOLD}')`, `Get-Item -LiteralPath '${HOLD}\\${a!.id}' -Force`]) expect(psAs(owner, `${look} | Out-Null; Say 'widać'`), look).toMatch(/^BŁĄD/)
  2329 |   await back(a!.id!)
  2330 |   expect(existsSync(HOLD)).toBe(true)
  2331 |   await back(b!.id!)
  2332 |   expect(existsSync(HOLD), 'po przywróceniu').toBe(false)
  2333 | 
  2334 |   const again = await put(`${dir}\\a`, `${dir}\\b`)
  2335 |   expect(purge(await ticket(again[0]!.id!))).toBe(0)
  2336 |   expect(existsSync(HOLD)).toBe(true)
  2337 |   expect(purge(await ticket(again[1]!.id!))).toBe(0)
  2338 |   expect(existsSync(HOLD), 'po usunięciu').toBe(false)
  2339 | 
  2340 |   // Cut off before the thing came in: the start of the service is enough, no command is needed.
  2341 |   const cut = async (): Promise<void> => {
  2342 |     const [m] = await measure(file(`${dir}\\c`, 'c'))
  2343 |     writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 30_000 }))
  2344 |     const answer = putAs([wish(m!)]).catch(() => null)
```