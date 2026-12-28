# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury
- Location: tests\windows\quarantine.spec.ts:435:1

# Error details

```
Error: T:\inetpub

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 2

  Object {
-   "code": "odmowa",
+   "id": "593a190b1b64490895c35d145a4714f4",
+   "path": "T:\\inetpub",
  }
```

# Test source

```ts
  370 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  371 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  372 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  373 |   ps('Write-VolumeCache T')
  374 |   await sleep(1000)
  375 | 
  376 |   const started = await good('scan.start', { letter: 'T' })
  377 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  378 |   expect(done.type, JSON.stringify(done)).toBe('scan.done')
  379 |   const view = new ScanView('t', readFileSync(String(done.file)))
  380 |   await good('scan.release', { scanId: started.scanId })
  381 |   const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  382 |   expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()
  383 | 
  384 |   const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  385 |   const measured = await measure(...paths)
  386 |   const scanned = paths.map((path) => {
  387 |     const i = findPath(view.s, view.t, path)
  388 |     const r = view.row(i)
  389 |     return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  390 |   })
  391 |   expect(measured.map(({ stamp: _, ...m }) => m)).toEqual(scanned)
  392 |   say(`files.measure = skan: ${measured.map((m) => `${m.path.slice(dir.length) || '\\'} ${m.files}/${m.bytes}`).join(', ')}`)
  393 | 
  394 |   // Through the agent, as the window asks; what cannot be counted says why.
  395 |   const agent = Agent.open('helper-test')
  396 |   expect((await agent.ask('files.measure', { paths: [dir, `${dir}\\nie ma`, `${dir}\\Dowiązania\\folder`, 'T:\\Windows'] })).items).toMatchObject([scanned[0], { code: 'brak' }, { code: 'odmowa' }, { code: 'brak' }])
  397 |   await agent.close()
  398 | 
  399 |   // And what the scan says is enough to move the thing: no measuring in between.
  400 |   const [whole] = await putAs([wish(scanned[0] as Measured)])
  401 |   expect(whole!.error).toBeUndefined()
  402 |   await back(whole!.id!)
  403 | })
  404 | 
  405 | // ------------------------------------------------------------------ the guard
  406 | 
  407 | test('straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają', async () => {
  408 |   const dir = fresh('Straz')
  409 |   mkdirSync(`${dir}\\Folder o długiej nazwie`)
  410 |   const path = file(`${dir}\\Folder o długiej nazwie\\Plik.txt`)
  411 |   const target = fresh('Cel')
  412 |   file(`${target}\\cenne.txt`, 'cenne')
  413 |   symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  414 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
  415 |   const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  416 |   // So that there is something in the quarantine to ask for.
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
  436 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard', 'inetpub\\logs', 'Goly\\projekt.git\\objects', 'Goly\\projekt.git\\refs', 'Google\\My Drive\\x', 'Gry\\Epic\\Zamek\\dane', 'Gry\\Gog\\Wieza', 'Steam\\steamapps', 'Biblioteka\\steamapps\\common\\Most', 'Programy z nazwą\\Kalkulator'])
  437 |     mkdirSync(DRIVE + d, { recursive: true })
  438 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  439 |   file('T:\\bootmgr')
  440 |   file('T:\\Goly\\projekt.git\\HEAD', 'ref: refs/heads/main')
  441 |   file('T:\\Steam\\steamapps\\libraryfolders.vdf', '"libraryfolders" { "0" { "path" "T:\\\\Steam" } "1" { "path" "T:\\\\Biblioteka" } }')
  442 |   file('T:\\Biblioteka\\steamapps\\appmanifest_1.acf', '"AppState" { "appid" "1" "name" "Most testowy" "installdir" "Most" }')
  443 |   const epic = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests'
  444 |   const epicThere = existsSync('C:\\ProgramData\\Epic')
  445 |   mkdirSync(epic, { recursive: true })
  446 |   file(`${epic}\\rs-test.item`, JSON.stringify({ DisplayName: 'Zamek testowy', AppName: 'rs', InstallLocation: 'T:/Gry/Epic/Zamek' }))
  447 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  448 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  449 |   ps(`
  450 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  451 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'
  452 |     $short = (New-Object -ComObject Scripting.FileSystemObject).GetFolder('T:\\Programy z nazwą\\Kalkulator').ShortPath
  453 |     if ($short -notlike '*~*') { throw "brak krótkiej nazwy: $short" }
  454 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2' -Force | New-ItemProperty -Name DisplayName -Value 'Kalkulator testowy' | Out-Null
  455 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2' UninstallString "$short\\usun.exe /S"
  456 |     New-Item 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test' -Force | New-ItemProperty -Name path -Value 'T:\\Gry\\Gog\\Wieza' | Out-Null
  457 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test' gameName 'Wieża testowa'
  458 |     New-Item 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam' -Force | New-ItemProperty -Name InstallPath -Value 'T:\\Steam' | Out-Null`)
  459 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  460 |   try {
  461 |     const refused: [string, RegExp][] = [
  462 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  463 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  464 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/],
  465 |       ['T:\\inetpub', /w całości/], ['T:\\Goly', /repozytorium/], ['T:\\Goly\\projekt.git', /repozytorium/], ['T:\\Goly\\projekt.git\\objects', /repozytorium/], ['T:\\Google', /synchronizowany/], ['T:\\Google\\My Drive\\x', /synchronizowany/],
  466 |       ['T:\\Gry\\Epic', /Zamek testowy/], ['T:\\Gry\\Epic\\Zamek\\dane', /Zamek testowy/], ['T:\\Gry\\Gog\\Wieza', /Wieża testowa/], ['T:\\Biblioteka', /Most testowy/], ['T:\\Biblioteka\\steamapps\\common\\Most', /Most testowy/], ['T:\\Programy z nazwą\\Kalkulator', /Kalkulator testowy/]
  467 |     ]
  468 |     for (const [path, why] of refused) {
  469 |       const r = await attempt(path)
> 470 |       expect(r, path).toMatchObject({ code: 'odmowa' })
      |                       ^ Error: T:\inetpub
  471 |       expect(r.error, path).toMatch(why)
  472 |       expect(existsSync(path), path).toBe(true)
  473 |     }
  474 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  475 |     // Without the list nobody knows whether the window asked about them.
  476 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  477 |     expect(await list()).toEqual([])
  478 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  479 |     await back(cache!.id!)
  480 |   } finally {
  481 |     program.kill()
  482 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  483 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test', 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2', 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test', 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam' -Recurse`)
  484 |     rmSync(epicThere ? `${epic}\\rs-test.item` : 'C:\\ProgramData\\Epic', { recursive: true, force: true })
  485 |     await sleep(500)
  486 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard', 'inetpub', 'Goly', 'Google', 'Gry', 'Steam', 'Biblioteka', 'Programy z nazwą']) rmSync(DRIVE + d, { recursive: true, force: true })
  487 |   }
  488 | })
  489 | 
  490 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  491 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  492 |   attach(image, 'U', 'exfat')
  493 |   try {
  494 |     writeFileSync('U:\\plik.txt', 'x')
  495 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  496 |       expect(r).toMatchObject({ code: 'odmowa' })
  497 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  498 |     }
  499 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  500 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  501 |   } finally {
  502 |     detach(image)
  503 |   }
  504 | })
  505 | 
  506 | // ------------------------------------------------------------------ what changed since the scan
  507 | 
  508 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  509 |   const dir = fresh('Zmiany')
  510 |   mkdirSync(`${dir}\\Folder`)
  511 |   file(`${dir}\\Folder\\a`)
  512 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  513 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  514 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  515 |   // The same name, the same size, another file.
  516 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  517 |   file(`${dir}\\plik`)
  518 |   file(`${dir}\\Folder\\b`)
  519 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  520 |   // A folder swapped for another one with the same content.
  521 |   const [again] = await measure(`${dir}\\Folder`)
  522 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  523 |   mkdirSync(`${dir}\\Folder`)
  524 |   file(`${dir}\\Folder\\a`)
  525 |   file(`${dir}\\Folder\\b`)
  526 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  527 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  528 |   expect(await list()).toEqual([])
  529 |   expect(held()).toEqual([])
  530 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  531 | })
  532 | 
  533 | const waitFor = async (path: string): Promise<void> => {
  534 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  535 | }
  536 | 
  537 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  538 |   const dir = fresh('Wyscig')
  539 |   const target = fresh('Cel')
  540 |   mkdirSync(`${dir}\\a`)
  541 |   const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  542 |   file(`${target}\\plik.txt`, 'cenny')
  543 |   const swapped = async (what: string, swap: () => void): Promise<void> => {
  544 |     const [m] = await measure(what)
  545 |     writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
  546 |     const answer = putAs([wish(m!)])
  547 |     // Whatever comes first: a swap that fails must not leave this answer without a listener.
  548 |     answer.catch(() => null)
  549 |     await waitFor(`${POINT}.here`)
  550 |     swap()
  551 |     expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
  552 |     expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  553 |     await ready()
  554 |   }
  555 |   await swapped(inside, () => {
  556 |     // Windows itself does not let anybody rename a folder while something in it is open.
  557 |     expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
  558 |     renameSync(inside, `${inside}.mój`)
  559 |     file(inside, 'mój')
  560 |   })
  561 |   expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  562 |   await swapped(inside, () => {
  563 |     rmSync(inside)
  564 |     symlinkSync(`${target}\\plik.txt`, inside, 'file')
  565 |   })
  566 |   await swapped(`${dir}\\a`, () => {
  567 |     renameSync(`${dir}\\a`, `${dir}\\b`)
  568 |     symlinkSync(target, `${dir}\\a`, 'junction')
  569 |   })
  570 |   expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
```