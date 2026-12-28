# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury
- Location: tests\windows\quarantine.spec.ts:404:1

# Error details

```
Error: T:\Kod

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "zmienione",
  }
```

# Test source

```ts
  323 | 
  324 | test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  325 |   const dir = fresh('Liczby')
  326 |   for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  327 |   file(`${dir}\\Strumienie\\a`, 10_000)
  328 |   for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  329 |   writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  330 |   linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  331 |   linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  332 |   linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  333 |   run('compact.exe', ['/c', `${dir}\\Kompresja`])
  334 |   file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  335 |   file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  336 |   run('fltmc.exe', ['attach', 'wof', 'T:'])
  337 |   const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  338 |   ps(`
  339 |     fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
  340 |     $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  341 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  342 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  343 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  344 |   ps('Write-VolumeCache T')
  345 |   await sleep(1000)
  346 | 
  347 |   const started = await good('scan.start', { letter: 'T' })
  348 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  349 |   expect(done.type, JSON.stringify(done)).toBe('scan.done')
  350 |   const view = new ScanView('t', readFileSync(String(done.file)))
  351 |   await good('scan.release', { scanId: started.scanId })
  352 |   const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  353 |   expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()
  354 | 
  355 |   const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  356 |   const measured = await measure(...paths)
  357 |   const scanned = paths.map((path) => {
  358 |     const i = findPath(view.s, view.t, path)
  359 |     const r = view.row(i)
  360 |     return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  361 |   })
  362 |   expect(measured).toEqual(scanned)
  363 |   say(`files.measure = skan: ${measured.map((m) => `${m.path.slice(dir.length) || '\\'} ${m.files}/${m.bytes}`).join(', ')}`)
  364 | 
  365 |   // Through the agent, as the window asks; what cannot be counted says why.
  366 |   const agent = Agent.open('helper-test')
  367 |   expect((await agent.ask('files.measure', { paths: [dir, `${dir}\\nie ma`, `${dir}\\Dowiązania\\folder`, 'T:\\Windows'] })).items).toMatchObject([scanned[0], { code: 'brak' }, { code: 'odmowa' }, { code: 'brak' }])
  368 |   await agent.close()
  369 | 
  370 |   // And what the scan says is enough to move the thing: no measuring in between.
  371 |   const [whole] = await putAs([wish(scanned[0] as Measured)])
  372 |   expect(whole!.error).toBeUndefined()
  373 |   await restore(whole!.id!)
  374 | })
  375 | 
  376 | // ------------------------------------------------------------------ the guard
  377 | 
  378 | test('straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają', async () => {
  379 |   const dir = fresh('Straz')
  380 |   mkdirSync(`${dir}\\Folder o długiej nazwie`)
  381 |   const path = file(`${dir}\\Folder o długiej nazwie\\Plik.txt`)
  382 |   const target = fresh('Cel')
  383 |   file(`${target}\\cenne.txt`, 'cenne')
  384 |   symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  385 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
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
> 423 |       expect(r, path).toMatchObject({ code: 'odmowa' })
      |                       ^ Error: T:\Kod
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
  486 |   for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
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
```