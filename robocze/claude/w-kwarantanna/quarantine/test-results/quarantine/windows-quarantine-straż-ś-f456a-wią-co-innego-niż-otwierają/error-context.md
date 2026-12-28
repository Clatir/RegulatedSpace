# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają
- Location: tests\windows\quarantine.spec.ts:403:1

# Error details

```
Error: T:\$RegulatedSpace.Quarantine Test\x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "brak",
    "error": Any<String>,
  }
```

# Test source

```ts
  319 |   const [c] = await put(deep)
  320 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
  321 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
  322 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  323 | })
  324 | 
  325 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  326 |   const dir = fresh('Otwarte')
  327 |   mkdirSync(`${dir}\\Folder`)
  328 |   const inside = file(`${dir}\\Folder\\w środku.txt`)
  329 |   const alone = file(`${dir}\\sam.txt`)
  330 |   const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  331 |   const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  332 |   try {
  333 |     for (const r of await putAs(wishes)) {
  334 |       expect(r, r.path).toMatchObject({ code: 'uzywane' })
  335 |       expect(r.detail, r.path).toMatch(/node/i)
  336 |       expect(r.id).toBeUndefined()
  337 |     }
  338 |   } finally {
  339 |     for (const h of holds) closeSync(h)
  340 |   }
  341 |   expect(existsSync(inside) && existsSync(alone)).toBe(true)
  342 |   expect(await list()).toEqual([])
  343 |   expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  344 |   await back(...(await list()).map((i) => i.id))
  345 | })
  346 | 
  347 | // ------------------------------------------------------------------ the same numbers as the scan
  348 | 
  349 | test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  350 |   const dir = fresh('Liczby')
  351 |   for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  352 |   file(`${dir}\\Strumienie\\a`, 10_000)
  353 |   for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  354 |   writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  355 |   linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  356 |   linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  357 |   linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  358 |   run('compact.exe', ['/c', `${dir}\\Kompresja`])
  359 |   file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  360 |   file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  361 |   run('fltmc.exe', ['attach', 'wof', 'T:'])
  362 |   const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  363 |   ps(`
  364 |     fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
  365 |     $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  366 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  367 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  368 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  369 |   ps('Write-VolumeCache T')
  370 |   await sleep(1000)
  371 | 
  372 |   const started = await good('scan.start', { letter: 'T' })
  373 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  374 |   expect(done.type, JSON.stringify(done)).toBe('scan.done')
  375 |   const view = new ScanView('t', readFileSync(String(done.file)))
  376 |   await good('scan.release', { scanId: started.scanId })
  377 |   const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  378 |   expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()
  379 | 
  380 |   const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  381 |   const measured = await measure(...paths)
  382 |   const scanned = paths.map((path) => {
  383 |     const i = findPath(view.s, view.t, path)
  384 |     const r = view.row(i)
  385 |     return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  386 |   })
  387 |   expect(measured).toEqual(scanned)
  388 |   say(`files.measure = skan: ${measured.map((m) => `${m.path.slice(dir.length) || '\\'} ${m.files}/${m.bytes}`).join(', ')}`)
  389 | 
  390 |   // Through the agent, as the window asks; what cannot be counted says why.
  391 |   const agent = Agent.open('helper-test')
  392 |   expect((await agent.ask('files.measure', { paths: [dir, `${dir}\\nie ma`, `${dir}\\Dowiązania\\folder`, 'T:\\Windows'] })).items).toMatchObject([scanned[0], { code: 'brak' }, { code: 'odmowa' }, { code: 'brak' }])
  393 |   await agent.close()
  394 | 
  395 |   // And what the scan says is enough to move the thing: no measuring in between.
  396 |   const [whole] = await putAs([wish(scanned[0] as Measured)])
  397 |   expect(whole!.error).toBeUndefined()
  398 |   await back(whole!.id!)
  399 | })
  400 | 
  401 | // ------------------------------------------------------------------ the guard
  402 | 
  403 | test('straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają', async () => {
  404 |   const dir = fresh('Straz')
  405 |   mkdirSync(`${dir}\\Folder o długiej nazwie`)
  406 |   const path = file(`${dir}\\Folder o długiej nazwie\\Plik.txt`)
  407 |   const target = fresh('Cel')
  408 |   file(`${target}\\cenne.txt`, 'cenne')
  409 |   symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  410 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
  411 |   const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  412 |   // So that there is a folder of the quarantine to ask for.
  413 |   await back((await put(path))[0]!.id!)
  414 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  415 |   for (const p of [
  416 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  417 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  418 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\x`
> 419 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
      |                                 ^ Error: T:\$RegulatedSpace.Quarantine Test\x
  420 |   // Names that are only not there.
  421 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  422 |   expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  423 |   // The size of letters does not matter; the answer and the list have the name from the disk.
  424 |   const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  425 |   const [r] = await putAs([wish(m!)])
  426 |   expect(r!.error).toBeUndefined()
  427 |   expect((await list())[0]!.path).toBe(path)
  428 |   await back(r!.id!)
  429 | })
  430 | 
  431 | test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  432 |   for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard'])
  433 |     mkdirSync(DRIVE + d, { recursive: true })
  434 |   file('T:\\Uslugi\\Serwer\\serwer.exe')
  435 |   file('T:\\bootmgr')
  436 |   copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  437 |   const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  438 |   ps(`
  439 |     New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
  440 |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'`)
  441 |   expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  442 |   try {
  443 |     const refused: [string, RegExp][] = [
  444 |       ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
  445 |       ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
  446 |       ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/]
  447 |     ]
  448 |     for (const [path, why] of refused) {
  449 |       const r = await attempt(path)
  450 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  451 |       expect(r.error, path).toMatch(why)
  452 |       expect(existsSync(path), path).toBe(true)
  453 |     }
  454 |     for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
  455 |     // Without the list nobody knows whether the window asked about them.
  456 |     for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
  457 |     expect(await list()).toEqual([])
  458 |     const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
  459 |     await back(cache!.id!)
  460 |   } finally {
  461 |     program.kill()
  462 |     run('sc.exe', ['delete', 'rs-test-usluga'])
  463 |     ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Recurse`)
  464 |     await sleep(500)
  465 |     for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard']) rmSync(DRIVE + d, { recursive: true, force: true })
  466 |   }
  467 | })
  468 | 
  469 | test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  470 |   const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  471 |   attach(image, 'U', 'exfat')
  472 |   try {
  473 |     writeFileSync('U:\\plik.txt', 'x')
  474 |     for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
  475 |       expect(r).toMatchObject({ code: 'odmowa' })
  476 |       expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
  477 |     }
  478 |     expect(readdirSync('U:\\')).toContain('plik.txt')
  479 |     expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  480 |   } finally {
  481 |     detach(image)
  482 |   }
  483 | })
  484 | 
  485 | // ------------------------------------------------------------------ what changed since the scan
  486 | 
  487 | test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  488 |   const dir = fresh('Zmiany')
  489 |   mkdirSync(`${dir}\\Folder`)
  490 |   file(`${dir}\\Folder\\a`)
  491 |   const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  492 |   for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
  493 |     expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  494 |   // The same name, the same size, another file.
  495 |   renameSync(`${dir}\\plik`, `${dir}\\stary`)
  496 |   file(`${dir}\\plik`)
  497 |   file(`${dir}\\Folder\\b`)
  498 |   expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  499 |   // A folder swapped for another one with the same content.
  500 |   const [again] = await measure(`${dir}\\Folder`)
  501 |   renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  502 |   mkdirSync(`${dir}\\Folder`)
  503 |   file(`${dir}\\Folder\\a`)
  504 |   file(`${dir}\\Folder\\b`)
  505 |   expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  506 |   expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  507 |   expect(await list()).toEqual([])
  508 |   expect(held()).toEqual([])
  509 |   for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 1001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
  510 | })
  511 | 
  512 | const waitFor = async (path: string): Promise<void> => {
  513 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
  514 | }
  515 | 
  516 | test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  517 |   const dir = fresh('Wyscig')
  518 |   const target = fresh('Cel')
  519 |   mkdirSync(`${dir}\\a`)
```