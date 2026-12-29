# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: what must not move is refused before anything is written
- Location: tests\windows\system-przenoszenie-siec.spec.ts:257:1

# Error details

```
Error: V:\serwer

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "~RegulatedSpace e1f0a371e09c43d0beaef047d45df7d2.tmp",
+ ]
```

# Test source

```ts
  190 | 
  191 | test('network: to a server, from it and between two the copy is the same, and the original is as it was', async () => {
  192 |   const [mine, theirs] = [tree(`${HERE}\\Wszystko`, 40), tree(`${NEAR}\\Wszystko`, 40)]
  193 |   await fresh()
  194 |   for (const [what, path, to, original, copy] of [
  195 |     ['na dysk sieciowy', mine, 'O:\\Na dysk', mine, `${FAR}\\Na dysk`],
  196 |     ['na adres', mine, '\\\\localhost\\rs-far\\Na adres', mine, `${FAR}\\Na adres`],
  197 |     ['z dysku sieciowego', 'N:\\Wszystko', `${LOCAL}\\Z sieci`, theirs, `${LOCAL}\\Z sieci`],
  198 |     ['między serwerami', 'N:\\Wszystko', 'O:\\Między', theirs, `${FAR}\\Między`]
  199 |   ] as const)
  200 |     await test.step(what, async () => {
  201 |       const before = exact(original)
  202 |       const from = Date.now()
  203 |       const at = agent.lines.length
  204 |       const end = await move(path, to)
  205 |       console.log(`${what}: ${Date.now() - from} ms`, JSON.stringify(end))
  206 |       // The window takes the original to the quarantine by this path, with the numbers it had from files.measure.
  207 |       expect(end).toMatchObject({ type: 'move.done', path, to, shared: false, ...(path.startsWith('N:') && { record: 0, seq: 0 }) })
  208 |       same(picture(copy, copy.startsWith(FAR)), picture(original, copy.startsWith(FAR)), `${what}: kopia różni się od oryginału`)
  209 |       untouched(original, before, what)
  210 |       for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  211 |       expect(new Set(agent.lines.slice(at).filter((l) => l.type === 'move.progress').map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  212 |       expect(await left()).toEqual([])
  213 |       wipe(copy)
  214 |     })
  215 | })
  216 | 
  217 | test('network: one file, and a file whose other name stays behind', async () => {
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
> 290 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
      |                                                               ^ Error: V:\serwer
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
  318 |       expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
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
```