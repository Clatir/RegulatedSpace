# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: one place under two names is one place
- Location: tests\windows\system-przenoszenie-siec.spec.ts:293:1

# Error details

```
Error: N:\Mały → C:\rs-test\przenoszenie-siec\x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "odmowa-test",
    "ok": false,
  }
```

```
Error: N:\Mały → C:\rs-test\przenoszenie-siec\x

expect(received).toContain(expected) // indexOf

Expected substring: "ten sam dysk"
Received string:    "Wersja testowa działa tylko w miejscu testu."
```

```
Error: N:\Mały → C:\rs-test\przenoszenie-siec\x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "odmowa-test",
    "ok": false,
  }
```

```
Error: N:\Mały → C:\rs-test\przenoszenie-siec\x

expect(received).toContain(expected) // indexOf

Expected substring: "ten sam dysk"
Received string:    "Wersja testowa działa tylko w miejscu testu."
```

# Test source

```ts
  218 |   await fresh()
  219 |   const file = `${NEAR}\\jeden.bin`
  220 |   writeFileSync(file, Buffer.alloc(3_000_001, 7))
  221 |   const before = exact(file)
  222 |   expect(await move('N:\\jeden.bin', 'O:\\pod nową nazwą.bin')).toMatchObject({ type: 'move.done', files: 1, shared: false, record: 0, seq: 0 })
  223 |   same(picture(`${FAR}\\pod nową nazwą.bin`, true), picture(file, true), 'kopia pliku')
  224 |   untouched(file, before, 'plik')
  225 |   linkSync(file, `${NEAR}\\ten sam plik.bin`)
  226 |   const end = (await move('N:\\jeden.bin', `${LOCAL}\\jeden.bin`)) as unknown as MoveDone
  227 |   expect(end).toMatchObject({ type: 'move.done', shared: true })
  228 |   for (const f of [`${FAR}\\pod nową nazwą.bin`, `${LOCAL}\\jeden.bin`, `${NEAR}\\ten sam plik.bin`]) rmSync(f)
  229 | })
  230 | 
  231 | test('network: before the start the window hears what the server decides, and the trial leaves nothing', async () => {
  232 |   tree(`${HERE}\\Mały`, 8)
  233 |   tree(`${NEAR}\\Mały`, 8)
  234 |   await fresh()
  235 |   const from = Date.now()
  236 |   const far = await notes(`${HERE}\\Mały`, 'O:\\Mały')
  237 |   console.log(`${Date.now() - from} ms`, far)
  238 |   expect(far).toContainEqual(expect.stringContaining('decyduje serwer'))
  239 |   expect(far.join(' '), 'serwer Windowsa przechowuje strumienie, daty i oznaczenia').not.toMatch(/strumieni|daty|oznaczeń/)
  240 |   expect(await notes('N:\\Mały', `${LOCAL}\\Mały`)).toEqual([expect.stringContaining('prawa dostępu nowego folderu')])
  241 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  242 |   for (const [path, to, code, why] of [
  243 |     [`${HERE}\\Mały`, 'O:\\nie ma\\x', 'brak', 'Nie ma takiego'],
  244 |     ['N:\\nie ma', `${LOCAL}\\x`, 'brak', 'Nie ma takiego'],
  245 |     [`${HERE}\\Mały`, 'O:\\nul', 'odmowa', 'zastrzeżona'],
  246 |     ['N:\\', `${LOCAL}\\x`, 'odmowa', 'cały dysk sieciowy']
  247 |   ] as const) {
  248 |     const r = await check(path, to)
  249 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code })
  250 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  251 |   }
  252 |   mkdirSync(`${FAR}\\zajęte`, { recursive: true })
  253 |   expect(await move(`${HERE}\\Mały`, 'O:\\zajęte')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('niczego nie nadpisuje') })
  254 |   rmSync(`${FAR}\\zajęte`, { recursive: true })
  255 | })
  256 | 
  257 | test('network: what must not move is refused before anything is written', async () => {
  258 |   await fresh()
  259 |   const make = (name: string, script = ''): string => {
  260 |     const p = `${NEAR}\\odmowy\\${name}`
  261 |     mkdirSync(p, { recursive: true })
  262 |     writeFileSync(`${p}\\plik.txt`, 'treść')
  263 |     if (script) ps(script.replaceAll('$p', p))
  264 |     return `N:\\odmowy\\${name}`
  265 |   }
  266 |   const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
  267 |     const r = await move(path, to)
  268 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
  269 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  270 |   }
  271 |   const junction = "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"
  272 |   await refused(make('junction', junction), 'O:\\x', 'odmowa', 'dowiązanie')
  273 |   // The server would follow it by itself and without a word.
  274 |   await refused(`${make('na ścieżce', junction)}\\link\\Fonts`, 'O:\\x', 'odmowa', 'dowiązanie')
  275 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), 'O:\\x', 'odmowa', 'repozytorium')
  276 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, 'O:\\x', 'odmowa', 'repozytorium')
  277 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), 'O:\\x', 'odmowa', 'zaszyfrowane')
  278 |   make('#recycle')
  279 |   await refused('N:\\odmowy\\#recycle\\plik.txt', 'O:\\x', 'odmowa', 'serwer prowadzi sam')
  280 |   const plain = make('zwykły')
  281 |   const open = openSync(`${NEAR}\\odmowy\\zwykły\\plik.txt`, 'r+')
  282 |   await refused(plain, 'O:\\x', 'uzywane', 'otwarty')
  283 |   closeSync(open)
  284 |   // A name this server does not take: known from the trial, not after an hour of copying.
  285 |   const named = `${HERE}\\nazwy`
  286 |   mkdirSync(named, { recursive: true })
  287 |   writeFileSync(`\\\\?\\${named}\\CON`, 'x')
  288 |   await refused(named, 'O:\\x', 'odmowa', 'nie przyjmuje takiej nazwy: „CON”')
  289 |   expect(readdirSync(FAR).filter((n) => n === 'x')).toEqual([])
  290 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  291 | })
  292 | 
  293 | test('network: one place under two names is one place', async () => {
  294 |   tree(`${HERE}\\Mały`, 8)
  295 |   const near = tree(`${NEAR}\\Mały`, 8)
  296 |   share('rs-deep', `${near}\\Pusty`)
  297 |   await letter('P:', '\\\\localhost\\rs-near')
  298 |   await fresh()
  299 |   const [disk, itself] = ['ten sam dysk', 'trafiłaby do samej siebie']
  300 |   for (const [path, to, why] of [
  301 |     [`${HERE}\\Mały`, 'N:\\x', disk],
  302 |     [near, 'N:\\Mały\\Pusty\\x', itself],
  303 |     ['N:\\Mały', `${near}\\Pusty\\x`, itself],
  304 |     ['N:\\Mały', `${BASE}\\x`, disk],
  305 |     ['N:\\Mały', 'N:\\x', disk],
  306 |     ['N:\\Mały', 'P:\\x', disk],
  307 |     ['N:\\Mały', 'P:\\Mały\\Pusty\\x', itself],
  308 |     ['N:\\Mały', '\\\\localhost\\rs-near\\Mały\\Pusty\\x', itself],
  309 |     // Another name of the same server: only what was written there tells.
  310 |     ['N:\\Mały', '\\\\127.0.0.1\\rs-near\\Mały\\Pusty\\x', itself],
  311 |     ['N:\\Mały', '\\\\127.0.0.1\\rs-near\\x', disk],
  312 |     ['N:\\Mały', '\\\\localhost\\rs-deep\\x', itself],
  313 |     ['N:\\jeden plik.txt', '\\\\localhost\\rs-deep\\x', disk]
  314 |   ] as const) {
  315 |     if (path.endsWith('.txt')) writeFileSync(`${NEAR}\\jeden plik.txt`, 'x')
  316 |     for (const r of [await check(path, to), await move(path, to)]) {
  317 |       expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code: 'odmowa' })
> 318 |       expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
      |                                                       ^ Error: N:\Mały → C:\rs-test\przenoszenie-siec\x
  319 |     }
  320 |   }
  321 |   expect(readdirSync(`${near}\\Pusty`)).toEqual(['W środku'])
  322 |   expect(leftovers(NEAR)).toEqual([])
  323 |   unshare('rs-deep')
  324 |   await use('P:', '/delete', '/y')
  325 | })
  326 | 
  327 | test('network: a server that keeps less says so, and nothing it would lose is moved', async () => {
  328 |   disk(`${ROOT}\\dysk-fat.vhdx`, 'fat32', 'W')
  329 |   mkdirSync('W:\\serwer', { recursive: true })
  330 |   share('rs-fat', 'W:\\serwer')
  331 |   const to = '\\\\localhost\\rs-fat\\Zdjęcia'
  332 |   const path = `${HERE}\\Zdjęcia`
  333 |   mkdirSync(`${path}\\2019`, { recursive: true })
  334 |   writeFileSync(`${path}\\jeden.jpg`, Buffer.alloc(200_001, 3))
  335 |   writeFileSync(`${path}\\jeden.jpg:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  336 |   writeFileSync(`${path}\\2019\\dwa.jpg`, 'dwa')
  337 |   if (!existsSync(`${path}\\2019\\to samo.jpg`)) linkSync(`${path}\\2019\\dwa.jpg`, `${path}\\2019\\to samo.jpg`)
  338 |   const before = exact(path)
  339 |   await fresh()
  340 |   const said = await notes(path, to)
  341 |   console.log(said)
  342 |   for (const part of ['decyduje serwer', 'pobrane z internetu', 'zaokrągla']) expect(said.join('\n')).toContain(part)
  343 | 
  344 |   await test.step('znacznik pobrania znika, reszta jest cała', async () => {
  345 |     const end = await move(path, to)
  346 |     // Both names of the file went along, though the server keeps two files.
  347 |     expect(end, JSON.stringify(end)).toMatchObject({ type: 'move.done', shared: false })
  348 |     for (const f of ['jeden.jpg', '2019\\dwa.jpg', '2019\\to samo.jpg']) {
  349 |       const [a, b] = [`${path}\\${f}`, `W:\\serwer\\Zdjęcia\\${f}`]
  350 |       expect(readFileSync(b).equals(readFileSync(a)), f).toBe(true)
  351 |       expect(Math.abs(statSync(b).mtimeMs - statSync(a).mtimeMs), f).toBeLessThanOrEqual(2000)
  352 |     }
  353 |     untouched(path, before, 'FAT32')
  354 |     rmSync('W:\\serwer\\Zdjęcia', { recursive: true })
  355 |   })
  356 |   await test.step('strumień z czymś więcej to odmowa', async () => {
  357 |     writeFileSync(`${path}\\2019\\dwa.jpg:notatka`, 'coś ważnego')
  358 |     const r = await move(path, to)
  359 |     expect(r).toMatchObject({ code: 'odmowa' })
  360 |     expect(String(r.error)).toContain('dwa.jpg')
  361 |     expect(readdirSync('W:\\serwer')).toEqual([])
  362 |   })
  363 |   unshare('rs-fat')
  364 |   diskpart(`select vdisk file=${ROOT}\\dysk-fat.vhdx`, 'detach vdisk')
  365 | })
  366 | 
  367 | test('network: called off in every phase leaves nothing of the copy', async () => {
  368 |   const [mine, theirs] = [tree(`${HERE}\\Mały`, 8), tree(`${NEAR}\\Mały`, 8)]
  369 |   await fresh()
  370 |   for (const [path, to, original, folder] of [[mine, 'O:\\Przerwane', mine, FAR], ['N:\\Mały', `${LOCAL}\\Przerwane`, theirs, LOCAL], ['N:\\Mały', 'O:\\Przerwane', theirs, FAR]] as const) {
  371 |     const before = exact(original)
  372 |     for (const at of ['checked', 'copied', 'compared', 'ready'] as const) {
  373 |       const r = await move(path, to, { at, then: (moveId) => agent.ask('move.cancel', { moveId }) })
  374 |       expect(r, `${path} → ${to}, ${at}`).toMatchObject({ type: 'move.cancelled' })
  375 |       expect(r.error, at).toBeUndefined()
  376 |       expect(leftovers(folder), at).toEqual([])
  377 |       expect(existsSync(`${folder}\\Przerwane`), at).toBe(false)
  378 |       untouched(original, before, at)
  379 |     }
  380 |     // Too late: the copy has its name and the move is over.
  381 |     expect(await move(path, to, { at: 'named', then: (moveId) => agent.ask('move.cancel', { moveId }) })).toMatchObject({ type: 'move.done' })
  382 |     same(picture(`${folder}\\Przerwane`, folder === FAR), picture(original, folder === FAR), 'kopia mimo przerwania')
  383 |     untouched(original, before, 'przerwanie na końcu')
  384 |     wipe(`${folder}\\Przerwane`)
  385 |   }
  386 | })
  387 | 
  388 | test('network: a change of the original on the server is noticed, and the only copy left stays', async () => {
  389 |   const path = tree(`${NEAR}\\Zmieniany`, 8)
  390 |   await fresh()
  391 |   const file = `${path}\\plik 65536.bin`
  392 |   const secretly = (): void => void ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  393 |   for (const at of ['checked', 'copied', 'compared'] as const) {
  394 |     expect(await move('N:\\Zmieniany', 'O:\\Zmieniany', { at, then: secretly }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining(PLACE) })
  395 |     expect(leftovers(FAR), at).toEqual([])
  396 |   }
  397 |   const only = `${path}\\Pusty\\jedyny.txt`
  398 |   writeFileSync(only, 'jedyna treść')
  399 |   const r = await move('N:\\Zmieniany', 'O:\\Zmieniany', { at: 'copied', then: () => rmSync(only) })
  400 |   const [name] = leftovers(FAR)
  401 |   expect(r).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginału „N:\\Zmieniany\\Pusty\\jedyny.txt” nie ma już na swoim miejscu.') })
  402 |   expect(readFileSync(`${FAR}\\${name}\\Pusty\\jedyny.txt`, 'utf8')).toBe('jedyna treść')
  403 |   expect(await left()).toEqual([`O:\\${name}`])
  404 |   wipe(`${FAR}\\${name}`)
  405 |   expect(await left()).toEqual([])
  406 | })
  407 | 
  408 | test('network: a share that goes away at any moment leaves the original whole, and the program shows the copy when it is back', async () => {
  409 |   test.setTimeout(20 * 60_000)
  410 |   const [mine, theirs] = [tree(`${HERE}\\Mały`, 8), tree(`${NEAR}\\Mały`, 8)]
  411 |   const before = exact(mine)
  412 |   await fresh()
  413 |   for (const at of ['checked', 'copied', 'compared', 'ready', 'named'] as const)
  414 |     await test.step(`cel znika: ${at}`, async () => {
  415 |       const from = Date.now()
  416 |       const r = await move(mine, 'O:\\Zerwane', { at, then: () => unshare('rs-far') })
  417 |       console.log(`${at}: ${Date.now() - from} ms`, JSON.stringify(r))
  418 |       untouched(mine, before, at)
```