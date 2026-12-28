# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią
- Location: tests\windows\quarantine.spec.ts:652:1

# Error details

```
Error: nie ma C:\ProgramData\RegulatedSpace Test\test-point.json.here
```

# Test source

```ts
  435 |   const [kept] = await put(file(`${dir}\\w kwarantannie.txt`))
  436 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  437 |   for (const p of [
  438 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  439 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  440 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\${kept!.id}`, itemOf(kept!.id!), `${HOLD}\\${kept!.id}\\meta.json`
  441 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  442 |   // Names that are only not there.
  443 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  444 |   expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  445 |   // The size of letters does not matter; the answer and the list have the name from the disk.
  446 |   const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  447 |   const [r] = await putAs([wish(m!)])
  448 |   expect(r!.error).toBeUndefined()
  449 |   expect((await list())[0]!.path).toBe(path)
  450 |   await back(r!.id!, kept!.id!)
  451 | })
  452 | 
  453 | test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  454 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard'])
  455 |     mkdirSync(DRIVE + d, { recursive: true })
  456 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  457 |   file('T:\\bootmgr')
  458 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  459 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  460 |   ps(`
  461 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  462 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'`)
  463 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  464 |   try {
  465 |     const refused: [string, RegExp][] = [
  466 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  467 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  468 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/]
  469 |     ]
  470 |     for (const [path, why] of refused) {
  471 |       const r = await attempt(path)
  472 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  473 |       expect(r.error, path).toMatch(why)
  474 |       expect(existsSync(path), path).toBe(true)
  475 |     }
  476 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  477 |     // Without the list nobody knows whether the window asked about them.
  478 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  479 |     expect(await list()).toEqual([])
  480 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  481 |     await back(cache!.id!)
  482 |   } finally {
  483 |     program.kill()
  484 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  485 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Recurse`)
  486 |     await sleep(500)
  487 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard']) rmSync(DRIVE + d, { recursive: true, force: true })
  488 |   }
  489 | })
  490 | 
  491 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  492 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  493 |   attach(image, 'U', 'exfat')
  494 |   try {
  495 |     writeFileSync('U:\\plik.txt', 'x')
  496 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  497 |       expect(r).toMatchObject({ code: 'odmowa' })
  498 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  499 |     }
  500 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  501 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  502 |   } finally {
  503 |     detach(image)
  504 |   }
  505 | })
  506 | 
  507 | // ------------------------------------------------------------------ what changed since the scan
  508 | 
  509 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  510 |   const dir = fresh('Zmiany')
  511 |   mkdirSync(`${dir}\\Folder`)
  512 |   file(`${dir}\\Folder\\a`)
  513 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  514 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  515 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  516 |   // The same name, the same size, another file.
  517 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  518 |   file(`${dir}\\plik`)
  519 |   file(`${dir}\\Folder\\b`)
  520 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  521 |   // A folder swapped for another one with the same content.
  522 |   const [again] = await measure(`${dir}\\Folder`)
  523 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  524 |   mkdirSync(`${dir}\\Folder`)
  525 |   file(`${dir}\\Folder\\a`)
  526 |   file(`${dir}\\Folder\\b`)
  527 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  528 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  529 |   expect(await list()).toEqual([])
  530 |   expect(held()).toEqual([])
  531 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  532 | })
  533 | 
  534 | const waitFor = async (path: string): Promise<void> => {
> 535 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
      |                                                                                                         ^ Error: nie ma C:\ProgramData\RegulatedSpace Test\test-point.json.here
  536 | }
  537 | 
  538 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  539 |   const dir = fresh('Wyscig')
  540 |   const target = fresh('Cel')
  541 |   mkdirSync(`${dir}\\a`)
  542 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  543 |   file(`${target}\\plik.txt`, 'cenny')
  544 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  545 |     const [m] = await measure(what)
  546 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  547 |     const answer = putAs([wish(m!)])
  548 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  549 |     answer.catch(() => null)
  550 |     await waitFor(`${POINT}.here`)
  551 |     swap()
  552 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  553 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  554 |     await ready()
  555 |   }
  556 |   await swapped(inside, () => {
  557 |     // Windows itself does not let anybody rename a folder while something in it is open.
  558 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  559 |     renameSync(inside, `${inside}.mój`)
  560 |     file(inside, 'mój')
  561 |   })
  562 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  563 |   await swapped(inside, () => {
  564 |     rmSync(inside)
  565 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  566 |   })
  567 |   await swapped(`${dir}\\a`, () => {
  568 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  569 |     symlinkSync(target, `${dir}\\a`, 'junction')
  570 |   })
  571 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  572 |   expect(await list()).toEqual([])
  573 | })
  574 | 
  575 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  576 |   const dir = fresh('Trzymane')
  577 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  578 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  579 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
  580 |     const [m] = await measure(what)
  581 |     writeFileSync(POINT, '{"pause":"put.checked","ms":4000}')
  582 |     const answer = putAs([wish(m!)])
  583 |     answer.catch(() => null)
  584 |     await waitFor(`${POINT}.here`)
  585 |     for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
  586 |     // At the same time: only one operation that changes anything.
  587 |     const other = await Pipe.open(TEST)
  588 |     expect(await other.ask('q.restore', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  589 |     expect(await other.ask('q.ticket', { ids: ['0'.repeat(32)] })).toMatchObject({ ok: false, code: 'zajete' })
  590 |     expect(await other.ask('q.list')).toMatchObject({ ok: true })
  591 |     other.close()
  592 |     const [r] = await answer
  593 |     expect(r!.error).toBeUndefined()
  594 |     await ready()
  595 |     expect((await restore(r!.id!))[0]!.path).toBe(what)
  596 |     expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  597 |   }
  598 | })
  599 | 
  600 | test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  601 |   const dir = fresh('Znacznik')
  602 |   const folder = `${dir}\\Folder`
  603 |   mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  604 |   const inside = `${folder}\\Głębiej\\plik.txt`
  605 |   const alone = `${dir}\\sam.txt`
  606 |   const both = (text: string): void => {
  607 |     for (const p of [inside, alone]) writeFileSync(p, text)
  608 |   }
  609 |   both('treść 0')
  610 |   file(`${folder}\\inny.txt`, 'inny')
  611 |   const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  612 |   const before = await stamps()
  613 |   // To read and to copy is not to change.
  614 |   copyFileSync(alone, `${dir}\\kopia.txt`)
  615 |   cpSync(folder, `${dir}\\Kopia`, { recursive: true })
  616 |   expect(await stamps()).toEqual(before)
  617 |   const steps: [string, () => void][] = [
  618 |     ['treść tej samej długości', () => both('treść 1')],
  619 |     ['treść i dawna data zmiany', () => {
  620 |       const times = [inside, alone].map((p) => statSync(p))
  621 |       both('treść 2')
  622 |       for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
  623 |     }],
  624 |     ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
  625 |     ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
  626 |     ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  627 |   ]
  628 |   for (const [what, change] of steps) {
  629 |     const items = await measure(alone, folder)
  630 |     change()
  631 |     expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
  632 |     expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  633 |   }
  634 |   // Two files of one folder change names with each other: the same files, the same size.
  635 |   const [m] = await measure(folder)
```