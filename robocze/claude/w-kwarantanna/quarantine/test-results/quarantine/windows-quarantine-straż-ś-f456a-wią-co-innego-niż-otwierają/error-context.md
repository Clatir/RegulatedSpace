# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają
- Location: tests\windows\quarantine.spec.ts:380:1

# Error details

```
Error: T:\Straz\FOLDER~1\Plik.txt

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
  296 |   const [c] = await put(deep)
  297 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
  298 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
  299 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  300 | })
  301 | 
  302 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  303 |   const dir = fresh('Otwarte')
  304 |   mkdirSync(`${dir}\\Folder`)
  305 |   const inside = file(`${dir}\\Folder\\w środku.txt`)
  306 |   const alone = file(`${dir}\\sam.txt`)
  307 |   const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  308 |   const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  309 |   try {
  310 |     for (const r of await putAs(wishes)) {
  311 |       expect(r, r.path).toMatchObject({ code: 'uzywane' })
  312 |       expect(r.detail, r.path).toMatch(/node/i)
  313 |       expect(r.id).toBeUndefined()
  314 |     }
  315 |   } finally {
  316 |     for (const h of holds) closeSync(h)
  317 |   }
  318 |   expect(existsSync(inside) && existsSync(alone)).toBe(true)
  319 |   expect(await list()).toEqual([])
  320 |   expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  321 |   await restore(...(await list()).map((i) => i.id))
  322 | })
  323 | 
  324 | // ------------------------------------------------------------------ the same numbers as the scan
  325 | 
  326 | test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  327 |   const dir = fresh('Liczby')
  328 |   for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  329 |   file(`${dir}\\Strumienie\\a`, 10_000)
  330 |   for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  331 |   writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  332 |   linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  333 |   linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  334 |   linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  335 |   run('compact.exe', ['/c', `${dir}\\Kompresja`])
  336 |   file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  337 |   file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  338 |   run('fltmc.exe', ['attach', 'wof', 'T:'])
  339 |   const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  340 |   ps(`
  341 |     fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
  342 |     $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  343 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  344 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  345 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  346 |   ps('Write-VolumeCache T')
  347 |   await sleep(1000)
  348 | 
  349 |   const started = await good('scan.start', { letter: 'T' })
  350 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  351 |   expect(done.type, JSON.stringify(done)).toBe('scan.done')
  352 |   const view = new ScanView('t', readFileSync(String(done.file)))
  353 |   await good('scan.release', { scanId: started.scanId })
  354 |   const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  355 |   expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()
  356 | 
  357 |   const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  358 |   const measured = await measure(...paths)
  359 |   const scanned = paths.map((path) => {
  360 |     const i = findPath(view.s, view.t, path)
  361 |     const r = view.row(i)
  362 |     return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  363 |   })
  364 |   expect(measured).toEqual(scanned)
  365 |   say(`files.measure = skan: ${measured.map((m) => `${m.path.slice(dir.length) || '\\'} ${m.files}/${m.bytes}`).join(', ')}`)
  366 | 
  367 |   // Through the agent, as the window asks; what cannot be counted says why.
  368 |   const agent = Agent.open('helper-test')
  369 |   expect((await agent.ask('files.measure', { paths: [dir, `${dir}\\nie ma`, `${dir}\\Dowiązania\\folder`, 'T:\\Windows'] })).items).toMatchObject([scanned[0], { code: 'brak' }, { code: 'odmowa' }, { code: 'brak' }])
  370 |   await agent.close()
  371 | 
  372 |   // And what the scan says is enough to move the thing: no measuring in between.
  373 |   const [whole] = await putAs([wish(scanned[0] as Measured)])
  374 |   expect(whole!.error).toBeUndefined()
  375 |   await restore(whole!.id!)
  376 | })
  377 | 
  378 | // ------------------------------------------------------------------ the guard
  379 | 
  380 | test('straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają', async () => {
  381 |   const dir = fresh('Straz')
  382 |   mkdirSync(`${dir}\\Folder o długiej nazwie`)
  383 |   const path = file(`${dir}\\Folder o długiej nazwie\\Plik.txt`)
  384 |   const target = fresh('Cel')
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
> 396 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
      |                                 ^ Error: T:\Straz\FOLDER~1\Plik.txt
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
  485 |   expect(held()).toEqual([])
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
```