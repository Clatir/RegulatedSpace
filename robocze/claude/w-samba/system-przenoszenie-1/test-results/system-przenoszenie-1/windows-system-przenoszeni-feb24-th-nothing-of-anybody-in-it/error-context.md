# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: of what an ended trial left on the server only a folder of exactly that name goes, with nothing of anybody in it
- Location: tests\windows\system-przenoszenie-siec.spec.ts:404:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 2

@@ -1,8 +1,10 @@
  Array [
    "x~RegulatedSpace proba 90a1b2c3d0a1b2c3d0a1b2c3d0a1b2c3.tmp",
    "~RegulatedSpace b0a1b2c3d0a1b2c3d0a1b2c3d0a1b2c3.tmp",
+   "~RegulatedSpace proba 100a1b2c3d0a1b2c3d0a1b2c3d0a1b2c.tmp",
+   "~RegulatedSpace proba 110a1b2c3d0a1b2c3d0a1b2c3d0a1b2c.tmp",
    "~RegulatedSpace proba 120a1b2c3d0a1b2c3d0a1b2c3d0a1b2c.tmp",
    "~RegulatedSpace proba 130a1b2c3d0a1b2c3d0a1b2c3d0a1b2c.tmp",
    "~RegulatedSpace proba 140a1b2c3d0a1b2c3d0a1b2c3d0a1b2c.tmp",
    "~RegulatedSpace proba 20a1b2c3d0a1b2c3d0a1b2c3d0a1b2c3.tmp",
    "~RegulatedSpace proba 30a1b2c3d0a1b2c3d0a1b2c3d0a1b2c3.tmp",

Call Log:
- Timeout 15000ms exceeded while waiting on the predicate
```

# Test source

```ts
  335 |   await fresh()
  336 |   for (const [what, path, to, original, copy] of [
  337 |     ['na dysk sieciowy', mine, 'O:\\Na dysk', mine, `${FAR}\\Na dysk`],
  338 |     ['na adres', mine, '\\\\localhost\\rs-far\\Na adres', mine, `${FAR}\\Na adres`],
  339 |     ['z dysku sieciowego', 'N:\\Wszystko', `${LOCAL}\\Z sieci`, theirs, `${LOCAL}\\Z sieci`],
  340 |     ['między serwerami', 'N:\\Wszystko', 'O:\\Między', theirs, `${FAR}\\Między`]
  341 |   ] as const)
  342 |     await test.step(what, async () => {
  343 |       const [before, wanted] = [exact(original), picture(original, copy.startsWith(FAR))]
  344 |       const said = (await notes(path, to)).some((n) => n.includes('Data ostatniego otwarcia folderów'))
  345 |       expect(said, 'uprzedzenie o dacie otwarcia').toBe(original === theirs)
  346 |       const from = Date.now()
  347 |       const at = agent.lines.length
  348 |       const end = await move(path, to)
  349 |       console.log(`${what}: ${Date.now() - from} ms`, JSON.stringify(end))
  350 |       // The window takes the original to the quarantine by this path, with the numbers it had from files.measure.
  351 |       expect(end).toMatchObject({ type: 'move.done', path, to, shared: false, ...(path.startsWith('N:') && { record: 0, seq: 0 }) })
  352 |       const dated = said ? listed : (text: string): string => text
  353 |       const is = picture(copy, copy.startsWith(FAR))
  354 |       same(dated(is), dated(wanted), `${what}: kopia różni się od oryginału`)
  355 |       if (said) console.log('data otwarcia samego folderu w kopii jak w oryginale:', is.split('\n')[0] === wanted.split('\n')[0])
  356 |       untouched(original, before, what)
  357 |       for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  358 |       expect(new Set(agent.lines.slice(at).filter((l) => l.type === 'move.progress').map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  359 |       expect(await left()).toEqual([])
  360 |       wipe(copy)
  361 |     })
  362 | })
  363 | 
  364 | test('network: one file, and a file whose other name stays behind', async () => {
  365 |   await fresh()
  366 |   const file = `${NEAR}\\jeden.bin`
  367 |   writeFileSync(file, Buffer.alloc(3_000_001, 7))
  368 |   const before = exact(file)
  369 |   expect(await move('N:\\jeden.bin', 'O:\\pod nową nazwą.bin')).toMatchObject({ type: 'move.done', files: 1, shared: false, record: 0, seq: 0 })
  370 |   same(picture(`${FAR}\\pod nową nazwą.bin`, true), picture(file, true), 'kopia pliku')
  371 |   untouched(file, before, 'plik')
  372 |   linkSync(file, `${NEAR}\\ten sam plik.bin`)
  373 |   const end = (await move('N:\\jeden.bin', `${LOCAL}\\jeden.bin`)) as unknown as MoveDone
  374 |   expect(end).toMatchObject({ type: 'move.done', shared: true })
  375 |   for (const f of [`${FAR}\\pod nową nazwą.bin`, `${LOCAL}\\jeden.bin`, `${NEAR}\\ten sam plik.bin`]) rmSync(f)
  376 | })
  377 | 
  378 | test('network: before the start the window hears what the server decides, and the trial leaves nothing', async () => {
  379 |   tree(`${HERE}\\Mały`, 8)
  380 |   tree(`${NEAR}\\Mały`, 8)
  381 |   await fresh()
  382 |   const from = Date.now()
  383 |   const far = await notes(`${HERE}\\Mały`, 'O:\\Mały')
  384 |   console.log(`${Date.now() - from} ms`, far)
  385 |   expect(far).toContainEqual(expect.stringContaining('decyduje serwer'))
  386 |   expect(far.join(' '), 'serwer Windowsa przechowuje strumienie, daty i oznaczenia').not.toMatch(/strumieni|daty|oznaczeń/)
  387 |   expect(await notes('N:\\Mały', `${LOCAL}\\Mały`)).toEqual([expect.stringContaining('Data ostatniego otwarcia folderów'), expect.stringContaining('prawa dostępu nowego folderu')])
  388 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  389 |   for (const [path, to, code, why] of [
  390 |     [`${HERE}\\Mały`, 'O:\\nie ma\\x', 'brak', 'Nie ma takiego'],
  391 |     ['N:\\nie ma', `${LOCAL}\\x`, 'brak', 'Nie ma takiego'],
  392 |     [`${HERE}\\Mały`, 'O:\\nul', 'odmowa', 'zastrzeżona'],
  393 |     ['N:\\', `${LOCAL}\\x`, 'odmowa', 'cały dysk sieciowy']
  394 |   ] as const) {
  395 |     const r = await check(path, to)
  396 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code })
  397 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  398 |   }
  399 |   mkdirSync(`${FAR}\\zajęte`, { recursive: true })
  400 |   expect(await move(`${HERE}\\Mały`, 'O:\\zajęte')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('niczego nie nadpisuje') })
  401 |   rmSync(`${FAR}\\zajęte`, { recursive: true })
  402 | })
  403 | 
  404 | test('network: of what an ended trial left on the server only a folder of exactly that name goes, with nothing of anybody in it', async () => {
  405 |   const place = `${FAR}\\Po próbie`
  406 |   const file = `${HERE}\\do próby.txt`
  407 |   mkdirSync(place)
  408 |   writeFileSync(file, 'x')
  409 |   const name = (digits: string, end = '.tmp'): string => `~RegulatedSpace proba ${digits}${end}`
  410 |   const hex = (first: string, length = 32): string => first.padEnd(length, '0a1b2c3d')
  411 |   const [empty, full, open, link, plain] = ['1', '2', '3', '4', '5'].map((n) => name(hex(n))) as [string, string, string, string, string]
  412 |   // Ended just when the file of the trial had its second name: that one does not go by itself.
  413 |   const [second, long, more] = ['c', 'd', 'e'].map((n) => name(hex(n))) as [string, string, string]
  414 |   // The server itself went off in the middle of it, and then nothing goes by itself; and the same with something of somebody's.
  415 |   const [off, renaming, written, inner, other] = ['10', '11', '12', '13', '14'].map((n) => name(hex(n))) as [string, string, string, string, string]
  416 |   const alike = [name(hex('6', 31)), name(hex('7', 33)), name(hex('g')), name(hex('8'), '.tmp — kopia'), `x${name(hex('9'))}`, name(hex('a'), ''), `~RegulatedSpace ${hex('b')}.tmp`]
  417 |   for (const n of [empty, full, open, second, long, more, off, renaming, written, inner, other, ...alike]) mkdirSync(`${place}\\${n}`)
  418 |   writeFileSync(`${place}\\${full}\\praca.docx`, 'praca')
  419 |   writeFileSync(`${place}\\${plain}`, 'plik')
  420 |   for (const [n, text] of [[second, '\0'], [long, 'praca'], [more, '\0']] as const) writeFileSync(`${place}\\${n}\\c`, text)
  421 |   writeFileSync(`${place}\\${more}\\d`, '')
  422 |   for (const [n, folder] of [[off, 'b'], [renaming, 'd'], [written, 'b'], [inner, 'b'], [other, 'd']] as const) mkdirSync(`${place}\\${n}\\${folder}`)
  423 |   for (const [path, text] of [[`${off}\\a`, '\0'], [`${off}\\c`, '\0'], [`${off}\\.a`, ''], [`${renaming}\\d\\c`, '\0'], [`${written}\\a`, 'praca'], [`${inner}\\a`, '\0'], [`${inner}\\b\\a`, ''], [`${other}\\a`, ''], [`${other}\\d\\praca.docx`, '']] as const) writeFileSync(`${place}\\${path}`, text)
  424 |   for (const path of [`${off}\\a`, `${off}\\b`]) run('attrib.exe', ['+r', `${place}\\${path}`])
  425 |   symlinkSync(NEAR, `${place}\\${link}`, 'junction')
  426 |   const there = (): string[] => readdirSync(place).sort()
  427 |   const all = there()
  428 |   expect(all).toHaveLength(20)
  429 |   const swept = [empty, second, off, renaming]
  430 |   await fresh()
  431 |   const held = openSync(`${place}\\${open}`, 'r')
  432 |   try {
  433 |     await notes(file, 'O:\\Po próbie\\x.txt')
  434 |     // The folder of the new trial goes with the answer, or a moment later when a program that watches new folders holds it.
> 435 |     await expect.poll(there, { timeout: 15_000 }).toEqual(all.filter((n) => !swept.includes(n)))
      |                                                   ^ Error: expect(received).toEqual(expected) // deep equality
  436 |   } finally {
  437 |     closeSync(held)
  438 |   }
  439 |   expect(readFileSync(`${place}\\${full}\\praca.docx`, 'utf8')).toBe('praca')
  440 |   expect(readFileSync(`${place}\\${plain}`, 'utf8')).toBe('plik')
  441 |   expect([readFileSync(`${place}\\${long}\\c`, 'utf8'), readdirSync(`${place}\\${more}`)]).toEqual(['praca', ['c', 'd']])
  442 |   expect([written, inner, other].map((n) => readdirSync(`${place}\\${n}`, { recursive: true }).map(String).sort())).toEqual([['a', 'b'], ['a', 'b', 'b\\a'], ['a', 'd', 'd\\praca.docx']])
  443 |   expect(existsSync(`${place}\\${link}`) && existsSync(NEAR)).toBe(true)
  444 |   // Nobody has it open any more; the rest stays also then.
  445 |   await notes(file, 'O:\\Po próbie\\x.txt')
  446 |   await expect.poll(there, { timeout: 15_000 }).toEqual(all.filter((n) => !swept.includes(n) && n !== open))
  447 |   // Only the link itself, or everything behind it would go with the folder.
  448 |   rmdirSync(`${place}\\${link}`)
  449 |   rmSync(place, { recursive: true })
  450 | })
  451 | 
  452 | test('network: the folder of the trial goes with the program that was trying', async () => {
  453 |   const file = `${HERE}\\do próby.txt`
  454 |   writeFileSync(file, 'x')
  455 |   await fresh()
  456 |   expect(await agent.ask('move.start', { path: file, to: 'O:\\próba.txt', test: limits(file, 'O:\\próba.txt', 'looked') })).toMatchObject({ ok: true })
  457 |   await agent.until((l) => l.type === 'move.test')
  458 |   expect(leftovers(FAR)).toEqual([expect.stringMatching(TRIAL)])
  459 |   agent.child.kill('SIGKILL')
  460 |   await agent.gone()
  461 |   // By itself: nobody has asked that server since.
  462 |   await expect.poll(() => readdirSync(FAR).filter((n) => TRIAL.test(n) || n === 'próba.txt'), { timeout: 10_000 }).toEqual([])
  463 | })
  464 | 
  465 | test('network: what must not move is refused before anything is written', async () => {
  466 |   await fresh()
  467 |   const make = (name: string, script = ''): string => {
  468 |     const p = `${NEAR}\\odmowy\\${name}`
  469 |     mkdirSync(p, { recursive: true })
  470 |     writeFileSync(`${p}\\plik.txt`, 'treść')
  471 |     if (script) ps(script.replaceAll('$p', p))
  472 |     return `N:\\odmowy\\${name}`
  473 |   }
  474 |   const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
  475 |     const r = await move(path, to)
  476 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
  477 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  478 |   }
  479 |   const junction = "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"
  480 |   await refused(make('junction', junction), 'O:\\x', 'odmowa', 'dowiązanie')
  481 |   // The server would follow it by itself and without a word.
  482 |   await refused(`${make('na ścieżce', junction)}\\link\\Fonts`, 'O:\\x', 'odmowa', 'dowiązanie')
  483 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), 'O:\\x', 'odmowa', 'repozytorium')
  484 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, 'O:\\x', 'odmowa', 'repozytorium')
  485 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), 'O:\\x', 'odmowa', 'zaszyfrowane')
  486 |   make('#recycle')
  487 |   await refused('N:\\odmowy\\#recycle\\plik.txt', 'O:\\x', 'odmowa', 'serwer prowadzi sam')
  488 |   const plain = make('zwykły')
  489 |   const open = openSync(`${NEAR}\\odmowy\\zwykły\\plik.txt`, 'r+')
  490 |   await refused(plain, 'O:\\x', 'uzywane', 'otwarty')
  491 |   closeSync(open)
  492 |   // A name this server does not take: known from the trial, not after an hour of copying.
  493 |   const named = `${HERE}\\nazwy`
  494 |   mkdirSync(named, { recursive: true })
  495 |   writeFileSync(`\\\\?\\${named}\\CON`, 'x')
  496 |   await refused(named, 'O:\\x', 'odmowa', 'nie przyjmuje takiej nazwy: „CON”')
  497 |   expect(readdirSync(FAR).filter((n) => n === 'x')).toEqual([])
  498 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  499 | })
  500 | 
  501 | test('network: an original that could not be taken away afterwards is not copied', async () => {
  502 |   const path = `${NEAR}\\prawa`
  503 |   mkdirSync(`${path}\\w środku`, { recursive: true })
  504 |   writeFileSync(`${path}\\w środku\\plik.txt`, 'treść')
  505 |   await fresh()
  506 |   const refused = async (from: string, why: string): Promise<void> => {
  507 |     for (const r of [await check(from, `${LOCAL}\\x`), await move(from, `${LOCAL}\\x`)]) expect.soft(r, from).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining(why) })
  508 |   }
  509 |   shareToRead('rs-read', path)
  510 |   await refused('\\\\localhost\\rs-read\\w środku', 'tylko czytać')
  511 |   await refused('\\\\localhost\\rs-read\\w środku\\plik.txt', 'tylko czytać')
  512 |   unshare('rs-read')
  513 |   // May write inside, but not make a folder in the root, where the quarantine is.
  514 |   share('rs-root', path)
  515 |   ps(`icacls '${path}' /deny ((whoami) + ':(AD)') | Out-Null`)
  516 |   await refused('\\\\localhost\\rs-root\\w środku', 'w głównym folderze')
  517 |   ps(`icacls '${path}' /remove:d (whoami) | Out-Null`)
  518 |   expect(await move('\\\\localhost\\rs-root\\w środku\\plik.txt', `${LOCAL}\\x`)).toMatchObject({ type: 'move.done' })
  519 |   unshare('rs-root')
  520 |   expect(readFileSync(`${LOCAL}\\x`, 'utf8')).toBe('treść')
  521 |   // It was only asked: no folder of the quarantine came of it.
  522 |   expect(readdirSync(path)).toEqual(['w środku'])
  523 |   rmSync(`${LOCAL}\\x`)
  524 |   expect(leftovers(LOCAL)).toEqual([])
  525 | })
  526 | 
  527 | test('network: files from before 1980 and after 2038 keep their dates on both ways', async () => {
  528 |   await fresh()
  529 |   for (const [year, name] of [[1970, 'stary.txt'], [2050, 'przyszły.txt']] as const) {
  530 |     for (const folder of [HERE, NEAR]) {
  531 |       mkdirSync(`${folder}\\Daty`, { recursive: true })
  532 |       for (const f of [`${folder}\\${name}`, `${folder}\\Daty\\${name}`]) {
  533 |         writeFileSync(f, name)
  534 |         ps(`$f = Get-Item '${f}'; $f.CreationTime = '${year}-03-01'; $f.LastWriteTime = '${year}-03-02'; $f.LastAccessTime = '${year}-03-03'`)
  535 |       }
```