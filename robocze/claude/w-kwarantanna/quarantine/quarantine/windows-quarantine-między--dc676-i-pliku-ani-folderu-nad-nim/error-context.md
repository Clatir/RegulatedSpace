# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim
- Location: tests\windows\quarantine.spec.ts:511:1

# Error details

```
Error: nie ma C:\ProgramData\RegulatedSpace Test\test-point.json.here
```

# Test source

```ts
  386 |   const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  387 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  388 |   for (const p of [
  389 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  390 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  391 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\x`
  392 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  393 |   // Names that are only not there.
  394 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  395 |   expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  396 |   // The size of letters does not matter; the answer and the list have the name from the disk.
  397 |   const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  398 |   const [r] = await putAs([wish(m!)])
  399 |   expect(r!.error).toBeUndefined()
  400 |   expect((await list())[0]!.path).toBe(path)
  401 |   await restore(r!.id!)
  402 | })
  403 | 
  404 | test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  405 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard'])
  406 |     mkdirSync(DRIVE + d, { recursive: true })
  407 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  408 |   file('T:\\bootmgr')
  409 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  410 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  411 |   ps(`
  412 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  413 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'`)
  414 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  415 |   try {
  416 |     const refused: [string, RegExp][] = [
  417 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  418 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  419 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/]
  420 |     ]
  421 |     for (const [path, why] of refused) {
  422 |       const r = await attempt(path)
  423 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  424 |       expect(r.error, path).toMatch(why)
  425 |       expect(existsSync(path), path).toBe(true)
  426 |     }
  427 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  428 |     // Without the list nobody knows whether the window asked about them.
  429 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  430 |     expect(await list()).toEqual([])
  431 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  432 |     await restore(cache!.id!)
  433 |   } finally {
  434 |     program.kill()
  435 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  436 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Recurse`)
  437 |     await sleep(500)
  438 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard']) rmSync(DRIVE + d, { recursive: true, force: true })
  439 |   }
  440 | })
  441 | 
  442 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  443 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  444 |   attach(image, 'U', 'exfat')
  445 |   try {
  446 |     writeFileSync('U:\\plik.txt', 'x')
  447 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  448 |       expect(r).toMatchObject({ code: 'odmowa' })
  449 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  450 |     }
  451 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  452 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  453 |   } finally {
  454 |     detach(image)
  455 |   }
  456 | })
  457 | 
  458 | // ------------------------------------------------------------------ what changed since the scan
  459 | 
  460 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  461 |   const dir = fresh('Zmiany')
  462 |   mkdirSync(`${dir}\\Folder`)
  463 |   file(`${dir}\\Folder\\a`)
  464 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  465 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  466 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  467 |   // The same name, the same size, another file.
  468 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  469 |   file(`${dir}\\plik`)
  470 |   file(`${dir}\\Folder\\b`)
  471 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  472 |   // A folder swapped for another one with the same content.
  473 |   const [again] = await measure(`${dir}\\Folder`)
  474 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  475 |   mkdirSync(`${dir}\\Folder`)
  476 |   file(`${dir}\\Folder\\a`)
  477 |   file(`${dir}\\Folder\\b`)
  478 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  479 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  480 |   expect(await list()).toEqual([])
  481 |   expect(readdirSync(HOLD)).toEqual([])
  482 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  483 | })
  484 | 
  485 | const waitFor = async (path: string): Promise<void> => {
> 486 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
      |                                                                                                         ^ Error: nie ma C:\ProgramData\RegulatedSpace Test\test-point.json.here
  487 | }
  488 | 
  489 | test('folder podmieniony na dowiązanie między sprawdzeniem a zajęciem: cel dowiązania zostaje', async () => {
  490 |   const dir = fresh('Wyscig')
  491 |   const target = fresh('Cel')
  492 |   mkdirSync(`${dir}\\a`)
  493 |   file(`${dir}\\a\\plik.txt`, 'mój')
  494 |   file(`${target}\\plik.txt`, 'cenny')
  495 |   for (const what of [`${dir}\\a\\plik.txt`, `${dir}\\a`]) {
  496 |     const [m] = await measure(what)
  497 |     writeFileSync(POINT, '{"pause":"put.seen","ms":2500}')
  498 |     const answer = putAs([wish(m!)])
  499 |     await waitFor(`${POINT}.here`)
  500 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  501 |     symlinkSync(target, `${dir}\\a`, 'junction')
  502 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  503 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  504 |     expect(readFileSync(`${dir}\\b\\plik.txt`, 'utf8')).toBe('mój')
  505 |     rmSync(`${dir}\\a`)
  506 |     renameSync(`${dir}\\b`, `${dir}\\a`)
  507 |     await ready()
  508 |   }
  509 | })
  510 | 
  511 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  512 |   const dir = fresh('Trzymane')
  513 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  514 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  515 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  516 |     const [m] = await measure(what)
  517 |     writeFileSync(POINT, '{"pause":"put.checked","ms":2500}')
  518 |     const answer = putAs([wish(m!)])
  519 |     await waitFor(`${POINT}.here`)
  520 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  521 |     // At the same time: only one operation that changes anything.
  522 |     const other = await Pipe.open(TEST)
  523 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  524 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  525 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  526 |     other.close()
  527 |     const [r] = await answer
  528 |     expect(r!.error).toBeUndefined()
  529 |     await ready()
  530 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  531 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  532 |   }
  533 | })
  534 | 
  535 | // ------------------------------------------------------------------ chance: one seed for every random number
  536 | 
  537 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  538 | function chance(seed: number): () => number {
  539 |   let a = seed >>> 0
  540 |   return () => {
  541 |     a = (a + 0x6d2b79f5) >>> 0
  542 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  543 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  544 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  545 |   }
  546 | }
  547 | 
  548 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  549 |   test.setTimeout(15 * 60_000)
  550 |   const dir = fresh('Podmiany')
  551 |   const target = fresh('Cel')
  552 |   mkdirSync(`${dir}\\real`)
  553 |   file(`${dir}\\real\\plik.txt`, 'mój')
  554 |   file(`${target}\\plik.txt`, 'cenny')
  555 |   symlinkSync(target, `${dir}\\link`, 'junction')
  556 |   const swap = `
  557 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  558 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  559 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); move('a', 'real'); move('link', 'a'); move('a', 'link'); n++ }
  560 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  561 |   const [real] = await measure(`${dir}\\real`)
  562 |   const [cenny] = await measure(target)
  563 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  564 |   const codes: Record<string, number> = {}
  565 |   try {
  566 |     for (let i = 0; i < 150; i++) {
  567 |       // Even what the foreign program would like: the numbers of the target itself.
  568 |       const w = i % 3 === 0 ? cenny! : real!
  569 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  570 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  571 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  572 |       if (!r!.id) continue
  573 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  574 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  575 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  576 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  577 |     }
  578 |   } finally {
  579 |     file(`${dir}\\stop`)
  580 |     await new Promise((r) => worker.on('exit', r))
  581 |   }
  582 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  583 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  584 |   expect(await list()).toEqual([])
  585 | })
  586 | 
```