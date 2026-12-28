# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pomocnika nie da się odinstalować, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić
- Location: tests\windows\quarantine.spec.ts:1117:1

# Error details

```
Error: nie ma C:\ProgramData\RegulatedSpace Test\test-point.json.here
```

# Test source

```ts
  417 |   const [kept] = await put(file(`${dir}\\w kwarantannie.txt`))
  418 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  419 |   for (const p of [
  420 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  421 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  422 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\${kept!.id}`, itemOf(kept!.id!), `${HOLD}\\${kept!.id}\\meta.json`
  423 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  424 |   // Names that are only not there.
  425 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  426 |   expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  427 |   // The size of letters does not matter; the answer and the list have the name from the disk.
  428 |   const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  429 |   const [r] = await putAs([wish(m!)])
  430 |   expect(r!.error).toBeUndefined()
  431 |   expect((await list())[0]!.path).toBe(path)
  432 |   await back(r!.id!, kept!.id!)
  433 | })
  434 | 
  435 | test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  436 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard'])
  437 |     mkdirSync(DRIVE + d, { recursive: true })
  438 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  439 |   file('T:\\bootmgr')
  440 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  441 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  442 |   ps(`
  443 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  444 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'`)
  445 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  446 |   try {
  447 |     const refused: [string, RegExp][] = [
  448 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  449 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  450 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/]
  451 |     ]
  452 |     for (const [path, why] of refused) {
  453 |       const r = await attempt(path)
  454 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  455 |       expect(r.error, path).toMatch(why)
  456 |       expect(existsSync(path), path).toBe(true)
  457 |     }
  458 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  459 |     // Without the list nobody knows whether the window asked about them.
  460 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  461 |     expect(await list()).toEqual([])
  462 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  463 |     await back(cache!.id!)
  464 |   } finally {
  465 |     program.kill()
  466 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  467 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Recurse`)
  468 |     await sleep(500)
  469 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard']) rmSync(DRIVE + d, { recursive: true, force: true })
  470 |   }
  471 | })
  472 | 
  473 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  474 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  475 |   attach(image, 'U', 'exfat')
  476 |   try {
  477 |     writeFileSync('U:\\plik.txt', 'x')
  478 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  479 |       expect(r).toMatchObject({ code: 'odmowa' })
  480 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  481 |     }
  482 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  483 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  484 |   } finally {
  485 |     detach(image)
  486 |   }
  487 | })
  488 | 
  489 | // ------------------------------------------------------------------ what changed since the scan
  490 | 
  491 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  492 |   const dir = fresh('Zmiany')
  493 |   mkdirSync(`${dir}\\Folder`)
  494 |   file(`${dir}\\Folder\\a`)
  495 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  496 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  497 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  498 |   // The same name, the same size, another file.
  499 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  500 |   file(`${dir}\\plik`)
  501 |   file(`${dir}\\Folder\\b`)
  502 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  503 |   // A folder swapped for another one with the same content.
  504 |   const [again] = await measure(`${dir}\\Folder`)
  505 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  506 |   mkdirSync(`${dir}\\Folder`)
  507 |   file(`${dir}\\Folder\\a`)
  508 |   file(`${dir}\\Folder\\b`)
  509 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  510 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  511 |   expect(await list()).toEqual([])
  512 |   expect(held()).toEqual([])
  513 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  514 | })
  515 | 
  516 | const waitFor = async (path: string): Promise<void> => {
> 517 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
      |                                                                                                         ^ Error: nie ma C:\ProgramData\RegulatedSpace Test\test-point.json.here
  518 | }
  519 | 
  520 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  521 |   const dir = fresh('Wyscig')
  522 |   const target = fresh('Cel')
  523 |   mkdirSync(`${dir}\\a`)
  524 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  525 |   file(`${target}\\plik.txt`, 'cenny')
  526 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  527 |     const [m] = await measure(what)
  528 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  529 |     const answer = putAs([wish(m!)])
  530 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  531 |     answer.catch(() => null)
  532 |     await waitFor(`${POINT}.here`)
  533 |     swap()
  534 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  535 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  536 |     await ready()
  537 |   }
  538 |   await swapped(inside, () => {
  539 |     // Windows itself does not let anybody rename a folder while something in it is open.
  540 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  541 |     renameSync(inside, `${inside}.mój`)
  542 |     file(inside, 'mój')
  543 |   })
  544 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  545 |   await swapped(inside, () => {
  546 |     rmSync(inside)
  547 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  548 |   })
  549 |   await swapped(`${dir}\\a`, () => {
  550 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  551 |     symlinkSync(target, `${dir}\\a`, 'junction')
  552 |   })
  553 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  554 |   expect(await list()).toEqual([])
  555 | })
  556 | 
  557 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  558 |   const dir = fresh('Trzymane')
  559 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  560 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  561 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  562 |     const [m] = await measure(what)
  563 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  564 |     const answer = putAs([wish(m!)])
  565 |     answer.catch(() => null)
  566 |     await waitFor(`${POINT}.here`)
  567 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  568 |     // At the same time: only one operation that changes anything.
  569 |     const other = await Pipe.open(TEST)
  570 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  571 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  572 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  573 |     other.close()
  574 |     const [r] = await answer
  575 |     expect(r!.error).toBeUndefined()
  576 |     await ready()
  577 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  578 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  579 |   }
  580 | })
  581 | 
  582 | test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  583 |   const dir = fresh('Znacznik')
  584 |   const folder = `${dir}\\Folder`
  585 |   mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  586 |   const inside = `${folder}\\Głębiej\\plik.txt`
  587 |   const alone = `${dir}\\sam.txt`
  588 |   const both = (text: string): void => {
  589 |     for (const p of [inside, alone]) writeFileSync(p, text)
  590 |   }
  591 |   both('treść 0')
  592 |   file(`${folder}\\inny.txt`, 'inny')
  593 |   const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  594 |   const before = await stamps()
  595 |   // To read and to copy is not to change.
  596 |   copyFileSync(alone, `${dir}\\kopia.txt`)
  597 |   cpSync(folder, `${dir}\\Kopia`, { recursive: true })
  598 |   expect(await stamps()).toEqual(before)
  599 |   const steps: [string, () => void][] = [
  600 |     ['treść tej samej długości', () => both('treść 1')],
  601 |     ['treść i dawna data zmiany', () => {
  602 |       const times = [inside, alone].map((p) => statSync(p))
  603 |       both('treść 2')
  604 |       for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
  605 |     }],
  606 |     ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
  607 |     ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
  608 |     ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  609 |   ]
  610 |   for (const [what, change] of steps) {
  611 |     const items = await measure(alone, folder)
  612 |     change()
  613 |     expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
  614 |     expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  615 |   }
  616 |   // Two files of one folder change names with each other: the same files, the same size.
  617 |   const [m] = await measure(folder)
```