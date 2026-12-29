# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: called off in every phase leaves nothing of the copy
- Location: tests\windows\system-przenoszenie-siec.spec.ts:378:1

# Error details

```
Error: C:\rs-test\przenoszenie-siec\dysk\Mały → O:\Przerwane, ready

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "type": "move.cancelled",
+   "type": "move.done",
  }
```

# Test source

```ts
  285 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), 'O:\\x', 'odmowa', 'repozytorium')
  286 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, 'O:\\x', 'odmowa', 'repozytorium')
  287 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), 'O:\\x', 'odmowa', 'zaszyfrowane')
  288 |   make('#recycle')
  289 |   await refused('N:\\odmowy\\#recycle\\plik.txt', 'O:\\x', 'odmowa', 'serwer prowadzi sam')
  290 |   const plain = make('zwykły')
  291 |   const open = openSync(`${NEAR}\\odmowy\\zwykły\\plik.txt`, 'r+')
  292 |   await refused(plain, 'O:\\x', 'uzywane', 'otwarty')
  293 |   closeSync(open)
  294 |   // A name this server does not take: known from the trial, not after an hour of copying.
  295 |   const named = `${HERE}\\nazwy`
  296 |   mkdirSync(named, { recursive: true })
  297 |   writeFileSync(`\\\\?\\${named}\\CON`, 'x')
  298 |   await refused(named, 'O:\\x', 'odmowa', 'nie przyjmuje takiej nazwy: „CON”')
  299 |   expect(readdirSync(FAR).filter((n) => n === 'x')).toEqual([])
  300 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  301 | })
  302 | 
  303 | test('network: one place under two names is one place', async () => {
  304 |   tree(`${HERE}\\Mały`, 8)
  305 |   const near = tree(`${NEAR}\\Mały`, 8)
  306 |   share('rs-deep', `${near}\\Pusty`)
  307 |   await letter('P:', '\\\\localhost\\rs-near')
  308 |   await fresh()
  309 |   const [disk, itself] = ['ten sam dysk', 'trafiłaby do samej siebie']
  310 |   for (const [path, to, why] of [
  311 |     [`${HERE}\\Mały`, 'N:\\x', disk],
  312 |     [near, 'N:\\Mały\\Pusty\\x', itself],
  313 |     ['N:\\Mały', `${near}\\Pusty\\x`, itself],
  314 |     ['N:\\Mały', `${HERE}\\x`, disk],
  315 |     ['N:\\Mały', 'N:\\x', disk],
  316 |     ['N:\\Mały', 'P:\\x', disk],
  317 |     ['N:\\Mały', 'P:\\Mały\\Pusty\\x', itself],
  318 |     ['N:\\Mały', '\\\\localhost\\rs-near\\Mały\\Pusty\\x', itself],
  319 |     // Another name of the same server: only what was written there tells.
  320 |     ['N:\\Mały', '\\\\127.0.0.1\\rs-near\\Mały\\Pusty\\x', itself],
  321 |     ['N:\\Mały', '\\\\127.0.0.1\\rs-near\\x', disk],
  322 |     ['N:\\Mały', '\\\\localhost\\rs-deep\\x', itself],
  323 |     ['N:\\jeden plik.txt', '\\\\localhost\\rs-deep\\x', disk]
  324 |   ] as const) {
  325 |     if (path.endsWith('.txt')) writeFileSync(`${NEAR}\\jeden plik.txt`, 'x')
  326 |     for (const r of [await check(path, to), await move(path, to)]) {
  327 |       expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code: 'odmowa' })
  328 |       expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  329 |     }
  330 |   }
  331 |   expect(readdirSync(`${near}\\Pusty`)).toEqual(['W środku'])
  332 |   expect(leftovers(NEAR)).toEqual([])
  333 |   unshare('rs-deep')
  334 |   await use('P:', '/delete', '/y')
  335 | })
  336 | 
  337 | test('network: a server that keeps less says so, and nothing it would lose is moved', async () => {
  338 |   disk(`${ROOT}\\dysk-fat.vhdx`, 'fat32', 'W')
  339 |   mkdirSync('W:\\serwer', { recursive: true })
  340 |   share('rs-fat', 'W:\\serwer')
  341 |   const to = '\\\\localhost\\rs-fat\\Zdjęcia'
  342 |   const path = `${HERE}\\Zdjęcia`
  343 |   mkdirSync(`${path}\\2019`, { recursive: true })
  344 |   writeFileSync(`${path}\\jeden.jpg`, Buffer.alloc(200_001, 3))
  345 |   writeFileSync(`${path}\\jeden.jpg:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  346 |   writeFileSync(`${path}\\2019\\dwa.jpg`, 'dwa')
  347 |   if (!existsSync(`${path}\\2019\\to samo.jpg`)) linkSync(`${path}\\2019\\dwa.jpg`, `${path}\\2019\\to samo.jpg`)
  348 |   const before = exact(path)
  349 |   await fresh()
  350 |   const said = await notes(path, to)
  351 |   console.log(said)
  352 |   for (const part of ['decyduje serwer', 'pobrane z internetu', 'zaokrągla']) expect(said.join('\n')).toContain(part)
  353 | 
  354 |   await test.step('znacznik pobrania znika, reszta jest cała', async () => {
  355 |     const end = await move(path, to)
  356 |     // Both names of the file went along, though the server keeps two files.
  357 |     expect(end, JSON.stringify(end)).toMatchObject({ type: 'move.done', shared: false })
  358 |     // Before the test itself opens it.
  359 |     untouched(path, before, 'FAT32')
  360 |     for (const f of ['jeden.jpg', '2019\\dwa.jpg', '2019\\to samo.jpg']) {
  361 |       const [a, b] = [`${path}\\${f}`, `W:\\serwer\\Zdjęcia\\${f}`]
  362 |       expect(readFileSync(b).equals(readFileSync(a)), f).toBe(true)
  363 |       expect(Math.abs(statSync(b).mtimeMs - statSync(a).mtimeMs), f).toBeLessThanOrEqual(2000)
  364 |     }
  365 |     rmSync('W:\\serwer\\Zdjęcia', { recursive: true })
  366 |   })
  367 |   await test.step('strumień z czymś więcej to odmowa', async () => {
  368 |     writeFileSync(`${path}\\2019\\dwa.jpg:notatka`, 'coś ważnego')
  369 |     const r = await move(path, to)
  370 |     expect(r).toMatchObject({ code: 'odmowa' })
  371 |     expect(String(r.error)).toContain('dwa.jpg')
  372 |     expect(readdirSync('W:\\serwer')).toEqual([])
  373 |   })
  374 |   unshare('rs-fat')
  375 |   diskpart(`select vdisk file=${ROOT}\\dysk-fat.vhdx`, 'detach vdisk')
  376 | })
  377 | 
  378 | test('network: called off in every phase leaves nothing of the copy', async () => {
  379 |   const [mine, theirs] = [tree(`${HERE}\\Mały`, 8), tree(`${NEAR}\\Mały`, 8)]
  380 |   await fresh()
  381 |   for (const [path, to, original, folder] of [[mine, 'O:\\Przerwane', mine, FAR], ['N:\\Mały', `${LOCAL}\\Przerwane`, theirs, LOCAL], ['N:\\Mały', 'O:\\Przerwane', theirs, FAR]] as const) {
  382 |     const before = exact(original)
  383 |     for (const at of ['checked', 'copied', 'compared', 'ready'] as const) {
  384 |       const r = await move(path, to, { at, then: (moveId) => agent.ask('move.cancel', { moveId }) })
> 385 |       expect(r, `${path} → ${to}, ${at}`).toMatchObject({ type: 'move.cancelled' })
      |                                           ^ Error: C:\rs-test\przenoszenie-siec\dysk\Mały → O:\Przerwane, ready
  386 |       expect(r.error, at).toBeUndefined()
  387 |       expect(leftovers(folder), at).toEqual([])
  388 |       expect(existsSync(`${folder}\\Przerwane`), at).toBe(false)
  389 |       untouched(original, before, at)
  390 |     }
  391 |     // Too late: the copy has its name and the move is over.
  392 |     expect(await move(path, to, { at: 'named', then: (moveId) => agent.ask('move.cancel', { moveId }) })).toMatchObject({ type: 'move.done' })
  393 |     same(picture(`${folder}\\Przerwane`, folder === FAR), picture(original, folder === FAR), 'kopia mimo przerwania')
  394 |     untouched(original, before, 'przerwanie na końcu')
  395 |     wipe(`${folder}\\Przerwane`)
  396 |   }
  397 | })
  398 | 
  399 | test('network: a change of the original on the server is noticed, and the only copy left stays', async () => {
  400 |   const path = tree(`${NEAR}\\Zmieniany`, 8)
  401 |   await fresh()
  402 |   const file = `${path}\\plik 65536.bin`
  403 |   const secretly = (): void => void ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  404 |   for (const at of ['checked', 'copied', 'compared'] as const) {
  405 |     expect(await move('N:\\Zmieniany', 'O:\\Zmieniany', { at, then: secretly }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining(PLACE) })
  406 |     expect(leftovers(FAR), at).toEqual([])
  407 |   }
  408 |   const only = `${path}\\Pusty\\jedyny.txt`
  409 |   writeFileSync(only, 'jedyna treść')
  410 |   const r = await move('N:\\Zmieniany', 'O:\\Zmieniany', { at: 'copied', then: () => rmSync(only) })
  411 |   const [name] = leftovers(FAR)
  412 |   expect(r).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginału „N:\\Zmieniany\\Pusty\\jedyny.txt” nie ma już na swoim miejscu.') })
  413 |   expect(readFileSync(`${FAR}\\${name}\\Pusty\\jedyny.txt`, 'utf8')).toBe('jedyna treść')
  414 |   expect(await left()).toEqual([`O:\\${name}`])
  415 |   wipe(`${FAR}\\${name}`)
  416 |   expect(await left()).toEqual([])
  417 | })
  418 | 
  419 | test('network: a share that goes away at any moment leaves the original whole, and the program shows the copy when it is back', async () => {
  420 |   test.setTimeout(20 * 60_000)
  421 |   const [mine, theirs] = [tree(`${HERE}\\Mały`, 8), tree(`${NEAR}\\Mały`, 8)]
  422 |   const before = exact(mine)
  423 |   await fresh()
  424 |   for (const at of ['checked', 'copied', 'compared', 'ready', 'named'] as const)
  425 |     await test.step(`cel znika: ${at}`, async () => {
  426 |       const from = Date.now()
  427 |       const r = await move(mine, 'O:\\Zerwane', { at, then: () => unshare('rs-far') })
  428 |       console.log(`${at}: ${Date.now() - from} ms`, JSON.stringify(r))
  429 |       untouched(mine, before, at)
  430 |       const stayed = leftovers(FAR)
  431 |       if (at === 'named') expect(r).toMatchObject({ type: 'move.done' })
  432 |       else {
  433 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  434 |         expect(existsSync(`${FAR}\\Zerwane`)).toBe(false)
  435 |         expect(stayed.every((n) => TEMPORARY.test(n)), stayed.join()).toBe(true)
  436 |         // It says where the copy is, or that it may be there.
  437 |         if (at === 'checked') expect(String(r.error)).toContain('Nie wiadomo, czy na dysku docelowym powstał')
  438 |         else expect(String(r.error)).toContain(`O:\\${stayed[0]}`)
  439 |       }
  440 |       // The disk is away: nothing can be shown, and nothing is forgotten.
  441 |       const asked = Date.now()
  442 |       expect(await left()).toEqual([])
  443 |       expect(Date.now() - asked).toBeLessThan(20_000)
  444 |       share('rs-far', FAR)
  445 |       expect(await left()).toEqual(stayed.map((n) => `O:\\${n}`))
  446 |       const whole = at === 'named' ? 'Zerwane' : at === 'ready' ? stayed[0]! : null
  447 |       if (whole) same(picture(`${FAR}\\${whole}`, true), picture(mine, true), `${at}: gotowa kopia`)
  448 |       for (const n of [...stayed, 'Zerwane']) wipe(`${FAR}\\${n}`)
  449 |       expect(await left()).toEqual([])
  450 |     })
  451 |   await test.step('sesja zamknięta przez serwer', async () => {
  452 |     const r = await move(mine, 'O:\\Zerwane', { at: 'copied', then: () => ps('Get-SmbSession | Close-SmbSession -Force') })
  453 |     console.log(JSON.stringify(r))
  454 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  455 |     untouched(mine, before, 'sesja')
  456 |     expect(await left()).toEqual(leftovers(FAR).map((n) => `O:\\${n}`))
  457 |     for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  458 |   })
  459 |   const theirsBefore = exact(theirs)
  460 |   for (const at of ['checked', 'copied', 'compared', 'ready'] as const)
  461 |     await test.step(`oryginał znika: ${at}`, async () => {
  462 |       const r = await move('N:\\Mały', `${LOCAL}\\Zerwane`, { at, then: () => unshare('rs-near') })
  463 |       console.log(`${at}:`, JSON.stringify(r))
  464 |       share('rs-near', NEAR)
  465 |       untouched(theirs, theirsBefore, at)
  466 |       const stayed = leftovers(LOCAL)
  467 |       if (r.type === 'move.done') {
  468 |         // Everything had been read and compared by then.
  469 |         expect(at).toBe('ready')
  470 |         same(picture(`${LOCAL}\\Zerwane`, false), picture(theirs, false), 'kopia')
  471 |       } else {
  472 |         expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  473 |         // Nobody could see whether the original is still there, and that is what it says.
  474 |         if (stayed.length) expect(String(r.error)).toContain('Nie udało się sprawdzić, czy oryginał jest na swoim miejscu')
  475 |         expect(existsSync(`${LOCAL}\\Zerwane`)).toBe(false)
  476 |       }
  477 |       expect(await left()).toEqual(stayed.map((n) => `${LOCAL}\\${n}`))
  478 |       for (const n of [...stayed, 'Zerwane']) wipe(`${LOCAL}\\${n}`)
  479 |     })
  480 | })
  481 | 
  482 | test('network: a server that stops answering does not hang anything', async () => {
  483 |   test.setTimeout(25 * 60_000)
  484 |   const mine = tree(`${HERE}\\Mały`, 8)
  485 |   const before = exact(mine)
```