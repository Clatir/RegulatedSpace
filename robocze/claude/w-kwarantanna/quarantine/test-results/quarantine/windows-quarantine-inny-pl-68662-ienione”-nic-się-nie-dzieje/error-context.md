# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje
- Location: tests\windows\quarantine.spec.ts:464:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "61410762566e4326a363cdede29b1cd0",
+ ]
```

# Test source

```ts
  385 |   file(`${target}\\cenne.txt`, 'cenne')
  386 |   symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  387 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
  388 |   const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  389 |   // So that there is a folder of the quarantine to ask for.
  390 |   await restore((await put(path))[0]!.id!)
  391 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  392 |   for (const p of [
  393 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  394 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  395 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\x`
  396 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  397 |   // Names that are only not there.
  398 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  399 |   expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  400 |   // The size of letters does not matter; the answer and the list have the name from the disk.
  401 |   const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  402 |   const [r] = await putAs([wish(m!)])
  403 |   expect(r!.error).toBeUndefined()
  404 |   expect((await list())[0]!.path).toBe(path)
  405 |   await restore(r!.id!)
  406 | })
  407 | 
  408 | test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  409 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard'])
  410 |     mkdirSync(DRIVE + d, { recursive: true })
  411 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  412 |   file('T:\\bootmgr')
  413 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  414 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  415 |   ps(`
  416 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  417 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'`)
  418 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  419 |   try {
  420 |     const refused: [string, RegExp][] = [
  421 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  422 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  423 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/]
  424 |     ]
  425 |     for (const [path, why] of refused) {
  426 |       const r = await attempt(path)
  427 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  428 |       expect(r.error, path).toMatch(why)
  429 |       expect(existsSync(path), path).toBe(true)
  430 |     }
  431 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  432 |     // Without the list nobody knows whether the window asked about them.
  433 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  434 |     expect(await list()).toEqual([])
  435 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  436 |     await restore(cache!.id!)
  437 |   } finally {
  438 |     program.kill()
  439 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  440 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Recurse`)
  441 |     await sleep(500)
  442 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard']) rmSync(DRIVE + d, { recursive: true, force: true })
  443 |   }
  444 | })
  445 | 
  446 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  447 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  448 |   attach(image, 'U', 'exfat')
  449 |   try {
  450 |     writeFileSync('U:\\plik.txt', 'x')
  451 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  452 |       expect(r).toMatchObject({ code: 'odmowa' })
  453 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  454 |     }
  455 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  456 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  457 |   } finally {
  458 |     detach(image)
  459 |   }
  460 | })
  461 | 
  462 | // ------------------------------------------------------------------ what changed since the scan
  463 | 
  464 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  465 |   const dir = fresh('Zmiany')
  466 |   mkdirSync(`${dir}\\Folder`)
  467 |   file(`${dir}\\Folder\\a`)
  468 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  469 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  470 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  471 |   // The same name, the same size, another file.
  472 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  473 |   file(`${dir}\\plik`)
  474 |   file(`${dir}\\Folder\\b`)
  475 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  476 |   // A folder swapped for another one with the same content.
  477 |   const [again] = await measure(`${dir}\\Folder`)
  478 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  479 |   mkdirSync(`${dir}\\Folder`)
  480 |   file(`${dir}\\Folder\\a`)
  481 |   file(`${dir}\\Folder\\b`)
  482 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  483 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  484 |   expect(await list()).toEqual([])
> 485 |   expect(held()).toEqual([])
      |                  ^ Error: expect(received).toEqual(expected) // deep equality
  486 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  487 | })
  488 | 
  489 | const waitFor = async (path: string): Promise<void> => {
  490 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  491 | }
  492 | 
  493 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  494 |   const dir = fresh('Wyscig')
  495 |   const target = fresh('Cel')
  496 |   mkdirSync(`${dir}\\a`)
  497 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  498 |   file(`${target}\\plik.txt`, 'cenny')
  499 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  500 |     const [m] = await measure(what)
  501 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  502 |     const answer = putAs([wish(m!)])
  503 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  504 |     answer.catch(() => null)
  505 |     await waitFor(`${POINT}.here`)
  506 |     swap()
  507 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  508 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  509 |     await ready()
  510 |   }
  511 |   await swapped(inside, () => {
  512 |     // Windows itself does not let anybody rename a folder while something in it is open.
  513 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  514 |     renameSync(inside, `${inside}.mój`)
  515 |     file(inside, 'mój')
  516 |   })
  517 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  518 |   await swapped(inside, () => {
  519 |     rmSync(inside)
  520 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  521 |   })
  522 |   await swapped(`${dir}\\a`, () => {
  523 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  524 |     symlinkSync(target, `${dir}\\a`, 'junction')
  525 |   })
  526 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  527 |   expect(await list()).toEqual([])
  528 | })
  529 | 
  530 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  531 |   const dir = fresh('Trzymane')
  532 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  533 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  534 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  535 |     const [m] = await measure(what)
  536 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  537 |     const answer = putAs([wish(m!)])
  538 |     answer.catch(() => null)
  539 |     await waitFor(`${POINT}.here`)
  540 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  541 |     // At the same time: only one operation that changes anything.
  542 |     const other = await Pipe.open(TEST)
  543 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  544 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  545 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  546 |     other.close()
  547 |     const [r] = await answer
  548 |     expect(r!.error).toBeUndefined()
  549 |     await ready()
  550 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  551 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  552 |   }
  553 | })
  554 | 
  555 | // ------------------------------------------------------------------ chance: one seed for every random number
  556 | 
  557 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  558 | function chance(seed: number): () => number {
  559 |   let a = seed >>> 0
  560 |   return () => {
  561 |     a = (a + 0x6d2b79f5) >>> 0
  562 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  563 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  564 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  565 |   }
  566 | }
  567 | 
  568 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  569 |   test.setTimeout(15 * 60_000)
  570 |   const dir = fresh('Podmiany')
  571 |   const target = fresh('Cel')
  572 |   mkdirSync(`${dir}\\real`)
  573 |   file(`${dir}\\real\\plik.txt`, 'mój')
  574 |   file(`${target}\\plik.txt`, 'cenny')
  575 |   symlinkSync(target, `${dir}\\link`, 'junction')
  576 |   const swap = `
  577 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  578 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  579 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); move('a', 'real'); move('link', 'a'); move('a', 'link'); n++ }
  580 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  581 |   const [real] = await measure(`${dir}\\real`)
  582 |   const [cenny] = await measure(target)
  583 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  584 |   const codes: Record<string, number> = {}
  585 |   try {
```