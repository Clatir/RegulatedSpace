# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: called off in every phase leaves nothing of the copy
- Location: tests\windows\system-przenoszenie-siec.spec.ts:367:1

# Error details

```
Error: checked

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
> 376 |       expect(leftovers(folder), at).toEqual([])
      |                                     ^ Error: checked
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
  419 |       const stayed = leftovers(FAR)
  420 |       if (at === 'named') expect(r).toMatchObject({ type: 'move.done' })
  421 |       else {
  422 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  423 |         expect(existsSync(`${FAR}\\Zerwane`)).toBe(false)
  424 |         expect(stayed.every((n) => TEMPORARY.test(n)), stayed.join()).toBe(true)
  425 |         // It says where the copy is, or that it may be there.
  426 |         if (at === 'checked') expect(String(r.error)).toContain('Nie wiadomo, czy na dysku docelowym powstał')
  427 |         else expect(String(r.error)).toContain(`O:\\${stayed[0]}`)
  428 |       }
  429 |       // The disk is away: nothing can be shown, and nothing is forgotten.
  430 |       const asked = Date.now()
  431 |       expect(await left()).toEqual([])
  432 |       expect(Date.now() - asked).toBeLessThan(20_000)
  433 |       share('rs-far', FAR)
  434 |       expect(await left()).toEqual(stayed.map((n) => `O:\\${n}`))
  435 |       const whole = at === 'named' ? 'Zerwane' : at === 'ready' ? stayed[0]! : null
  436 |       if (whole) same(picture(`${FAR}\\${whole}`, true), picture(mine, true), `${at}: gotowa kopia`)
  437 |       for (const n of [...stayed, 'Zerwane']) wipe(`${FAR}\\${n}`)
  438 |       expect(await left()).toEqual([])
  439 |     })
  440 |   await test.step('sesja zamknięta przez serwer', async () => {
  441 |     const r = await move(mine, 'O:\\Zerwane', { at: 'copied', then: () => ps('Get-SmbSession | Close-SmbSession -Force') })
  442 |     console.log(JSON.stringify(r))
  443 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  444 |     untouched(mine, before, 'sesja')
  445 |     expect(await left()).toEqual(leftovers(FAR).map((n) => `O:\\${n}`))
  446 |     for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  447 |   })
  448 |   const theirsBefore = exact(theirs)
  449 |   for (const at of ['checked', 'copied', 'compared', 'ready'] as const)
  450 |     await test.step(`oryginał znika: ${at}`, async () => {
  451 |       const r = await move('N:\\Mały', `${LOCAL}\\Zerwane`, { at, then: () => unshare('rs-near') })
  452 |       console.log(`${at}:`, JSON.stringify(r))
  453 |       share('rs-near', NEAR)
  454 |       untouched(theirs, theirsBefore, at)
  455 |       const stayed = leftovers(LOCAL)
  456 |       if (r.type === 'move.done') {
  457 |         // Everything had been read and compared by then.
  458 |         expect(at).toBe('ready')
  459 |         same(picture(`${LOCAL}\\Zerwane`, false), picture(theirs, false), 'kopia')
  460 |       } else {
  461 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  462 |         // Nobody could see whether the original is still there, and that is what it says.
  463 |         if (stayed.length) expect(String(r.error)).toContain('Nie udało się sprawdzić, czy oryginał jest na swoim miejscu')
  464 |         expect(existsSync(`${LOCAL}\\Zerwane`)).toBe(false)
  465 |       }
  466 |       expect(await left()).toEqual(stayed.map((n) => `${LOCAL}\\${n}`))
  467 |       for (const n of [...stayed, 'Zerwane']) wipe(`${LOCAL}\\${n}`)
  468 |     })
  469 | })
  470 | 
  471 | test('network: a server that stops answering does not hang anything', async () => {
  472 |   test.setTimeout(25 * 60_000)
  473 |   const mine = tree(`${HERE}\\Mały`, 8)
  474 |   const before = exact(mine)
  475 |   const between = new Between()
  476 |   await between.open()
```