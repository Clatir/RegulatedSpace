# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> program zainstalowany przez dowiązanie: jego prawdziwy folder zostaje, a dowiązanie do sieci nikogo nie zatrzymuje
- Location: tests\windows\quarantine.spec.ts:493:1

# Error details

```
Error: Program

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 2

  Object {
-   "code": "odmowa",
+   "id": "7f907233a76f4a2ca828ad89992fd2f5",
+   "path": "T:\\Dowiazane\\Program",
  }
```

# Test source

```ts
  414 |   const target = fresh('Cel')
  415 |   file(`${target}\\cenne.txt`, 'cenne')
  416 |   symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  417 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
  418 |   const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  419 |   // So that there is something in the quarantine to ask for.
  420 |   const [kept] = await put(file(`${dir}\\w kwarantannie.txt`))
  421 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  422 |   for (const p of [
  423 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  424 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  425 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\${kept!.id}`, itemOf(kept!.id!), `${HOLD}\\${kept!.id}\\meta.json`
  426 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  427 |   // Names that are only not there.
  428 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  429 |   expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  430 |   // The size of letters does not matter; the answer and the list have the name from the disk.
  431 |   const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  432 |   const [r] = await putAs([wish(m!)])
  433 |   expect(r!.error).toBeUndefined()
  434 |   expect((await list())[0]!.path).toBe(path)
  435 |   await back(r!.id!, kept!.id!)
  436 | })
  437 | 
  438 | test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  439 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard', 'inetpub\\logs', 'Goly\\projekt.git\\objects', 'Goly\\projekt.git\\refs', 'Google\\My Drive\\x', 'Gry\\Epic\\Zamek\\dane', 'Gry\\Gog\\Wieza', 'Steam\\steamapps', 'Biblioteka\\steamapps\\common\\Most', 'Programy z nazwą\\Kalkulator'])
  440 |     mkdirSync(DRIVE + d, { recursive: true })
  441 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  442 |   file('T:\\bootmgr')
  443 |   file('T:\\Goly\\projekt.git\\HEAD', 'ref: refs/heads/main')
  444 |   file('T:\\Steam\\steamapps\\libraryfolders.vdf', '"libraryfolders" { "0" { "path" "T:\\\\Steam" } "1" { "path" "T:\\\\Biblioteka" } }')
  445 |   file('T:\\Biblioteka\\steamapps\\appmanifest_1.acf', '"AppState" { "appid" "1" "name" "Most testowy" "installdir" "Most" }')
  446 |   const epic = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests'
  447 |   const epicThere = existsSync('C:\\ProgramData\\Epic')
  448 |   mkdirSync(epic, { recursive: true })
  449 |   file(`${epic}\\rs-test.item`, JSON.stringify({ DisplayName: 'Zamek testowy', AppName: 'rs', InstallLocation: 'T:/Gry/Epic/Zamek' }))
  450 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  451 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  452 |   ps(`
  453 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  454 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'
  455 |     $short = (New-Object -ComObject Scripting.FileSystemObject).GetFolder('T:\\Programy z nazwą\\Kalkulator').ShortPath
  456 |     if ($short -notlike '*~*') { throw "brak krótkiej nazwy: $short" }
  457 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2' -Force | New-ItemProperty -Name DisplayName -Value 'Kalkulator testowy' | Out-Null
  458 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2' UninstallString "$short\\usun.exe /S"
  459 |     New-Item 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test' -Force | New-ItemProperty -Name path -Value 'T:\\Gry\\Gog\\Wieza' | Out-Null
  460 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test' gameName 'Wieża testowa'
  461 |     New-Item 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam' -Force | New-ItemProperty -Name InstallPath -Value 'T:\\Steam' | Out-Null`)
  462 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  463 |   try {
  464 |     const refused: [string, RegExp][] = [
  465 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  466 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  467 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/],
  468 |       ['T:\\inetpub', /w całości/], ['T:\\Goly', /repozytorium/], ['T:\\Goly\\projekt.git', /repozytorium/], ['T:\\Goly\\projekt.git\\objects', /repozytorium/], ['T:\\Google', /synchronizowany/], ['T:\\Google\\My Drive\\x', /synchronizowany/],
  469 |       ['T:\\Gry\\Epic', /Zamek testowy/], ['T:\\Gry\\Epic\\Zamek\\dane', /Zamek testowy/], ['T:\\Gry\\Gog\\Wieza', /Wieża testowa/], ['T:\\Biblioteka', /Most testowy/], ['T:\\Biblioteka\\steamapps\\common\\Most', /Most testowy/], ['T:\\Programy z nazwą\\Kalkulator', /Kalkulator testowy/]
  470 |     ]
  471 |     for (const [path, why] of refused) {
  472 |       const r = await attempt(path)
  473 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  474 |       expect(r.error, path).toMatch(why)
  475 |       expect(existsSync(path), path).toBe(true)
  476 |     }
  477 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  478 |     // Without the list nobody knows whether the window asked about them.
  479 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  480 |     expect(await list()).toEqual([])
  481 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  482 |     await back(cache!.id!)
  483 |   } finally {
  484 |     program.kill()
  485 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  486 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test', 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2', 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test', 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam' -Recurse`)
  487 |     rmSync(epicThere ? `${epic}\\rs-test.item` : 'C:\\ProgramData\\Epic', { recursive: true, force: true })
  488 |     await sleep(500)
  489 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard', 'inetpub', 'Goly', 'Google', 'Gry', 'Steam', 'Biblioteka', 'Programy z nazwą']) rmSync(DRIVE + d, { recursive: true, force: true })
  490 |   }
  491 | })
  492 | 
  493 | test('program zainstalowany przez dowiązanie: jego prawdziwy folder zostaje, a dowiązanie do sieci nikogo nie zatrzymuje', async () => {
  494 |   const dir = fresh('Dowiazane')
  495 |   for (const d of ['Program', 'Serwer\\bin', 'Trzeci\\w środku', 'Skróty']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  496 |   file(`${dir}\\Serwer\\bin\\serwer.exe`)
  497 |   file(`${dir}\\Program\\p.dll`)
  498 |   symlinkSync(`${dir}\\Program`, `${dir}\\Skróty\\Program`, 'junction')
  499 |   symlinkSync(`${dir}\\Serwer`, `${dir}\\Skróty\\Serwer`, 'junction')
  500 |   // A link to a link, and one written from where it lies.
  501 |   symlinkSync('..\\Trzeci', `${dir}\\Skróty\\Trzeci`, 'dir')
  502 |   symlinkSync(`${dir}\\Skróty\\Trzeci`, `${dir}\\Skróty\\Czwarty`, 'junction')
  503 |   // An address nobody answers at: whoever goes there waits for more than 20 seconds.
  504 |   symlinkSync('\\\\192.0.2.1\\programy\\x', `${dir}\\Skróty\\Siec`, 'dir')
  505 |   symlinkSync(`${dir}\\Skróty\\Kolo`, `${dir}\\Skróty\\Kolo`, 'junction')
  506 |   const list = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
  507 |   const entries: [string, string][] = [['Program', 'Program przez dowiązanie'], ['Czwarty\\w środku', 'Trzeci przez dwa'], ['Siec', 'Sieciowy'], ['Kolo', 'W kółko']]
  508 |   ps(entries.map(([place, name], i) => `New-Item '${list}\\rs-test-l${i}' -Force | New-ItemProperty -Name DisplayName -Value '${name}' | Out-Null; Set-ItemProperty '${list}\\rs-test-l${i}' InstallLocation '${dir}\\Skróty\\${place}'`).join('\n'))
  509 |   expect(run('sc.exe', ['create', 'rs-test-link', 'binPath=', `${dir}\\Skróty\\Serwer\\bin\\serwer.exe`, 'start=', 'demand']).code).toBe(0)
  510 |   try {
  511 |     const from = Date.now()
  512 |     for (const [path, why] of [['Program', /Program przez dowiązanie/], ['Program\\p.dll', /Program przez dowiązanie/], ['Trzeci', /Trzeci przez dwa/], ['Trzeci\\w środku', /Trzeci przez dwa/], ['Serwer', /rs-test-link/], ['Serwer\\bin\\serwer.exe', /rs-test-link/]] as const) {
  513 |       const r = await attempt(`${dir}\\${path}`)
> 514 |       expect(r, path).toMatchObject({ code: 'odmowa' })
      |                       ^ Error: Program
  515 |       expect(r.error, path).toMatch(why)
  516 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  517 |     }
  518 |     say(`dowiązania: 6 odmów w ${Date.now() - from} ms`)
  519 |     expect(Date.now() - from).toBeLessThan(15_000)
  520 |   } finally {
  521 |     run('sc.exe', ['delete', 'rs-test-link'])
  522 |     ps(`Remove-Item '${list}\\rs-test-l*' -Recurse`)
  523 |   }
  524 | })
  525 | 
  526 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  527 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  528 |   attach(image, 'U', 'exfat')
  529 |   try {
  530 |     writeFileSync('U:\\plik.txt', 'x')
  531 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  532 |       expect(r).toMatchObject({ code: 'odmowa' })
  533 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  534 |     }
  535 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  536 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  537 |   } finally {
  538 |     detach(image)
  539 |   }
  540 | })
  541 | 
  542 | // ------------------------------------------------------------------ what changed since the scan
  543 | 
  544 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  545 |   const dir = fresh('Zmiany')
  546 |   mkdirSync(`${dir}\\Folder`)
  547 |   file(`${dir}\\Folder\\a`)
  548 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  549 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  550 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  551 |   // The same name, the same size, another file.
  552 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  553 |   file(`${dir}\\plik`)
  554 |   file(`${dir}\\Folder\\b`)
  555 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  556 |   // A folder swapped for another one with the same content.
  557 |   const [again] = await measure(`${dir}\\Folder`)
  558 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  559 |   mkdirSync(`${dir}\\Folder`)
  560 |   file(`${dir}\\Folder\\a`)
  561 |   file(`${dir}\\Folder\\b`)
  562 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  563 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  564 |   expect(await list()).toEqual([])
  565 |   expect(held()).toEqual([])
  566 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  567 | })
  568 | 
  569 | const waitFor = async (path: string): Promise<void> => {
  570 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  571 | }
  572 | 
  573 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  574 |   const dir = fresh('Wyscig')
  575 |   const target = fresh('Cel')
  576 |   mkdirSync(`${dir}\\a`)
  577 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  578 |   file(`${target}\\plik.txt`, 'cenny')
  579 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  580 |     const [m] = await measure(what)
  581 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  582 |     const answer = putAs([wish(m!)])
  583 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  584 |     answer.catch(() => null)
  585 |     await waitFor(`${POINT}.here`)
  586 |     swap()
  587 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  588 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  589 |     await ready()
  590 |   }
  591 |   await swapped(inside, () => {
  592 |     // Windows itself does not let anybody rename a folder while something in it is open.
  593 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  594 |     renameSync(inside, `${inside}.mój`)
  595 |     file(inside, 'mój')
  596 |   })
  597 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  598 |   await swapped(inside, () => {
  599 |     rmSync(inside)
  600 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  601 |   })
  602 |   await swapped(`${dir}\\a`, () => {
  603 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  604 |     symlinkSync(target, `${dir}\\a`, 'junction')
  605 |   })
  606 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  607 |   expect(await list()).toEqual([])
  608 | })
  609 | 
  610 | test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  611 |   const dir = fresh('Trzymane')
  612 |   mkdirSync(`${dir}\\a\\b`, { recursive: true })
  613 |   file(`${dir}\\a\\b\\plik.txt`, 'mój')
  614 |   for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
```