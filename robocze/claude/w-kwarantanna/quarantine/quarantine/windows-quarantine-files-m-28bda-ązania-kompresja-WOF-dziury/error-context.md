# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury
- Location: tests\windows\quarantine.spec.ts:324:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 50
+ Received  + 20

@@ -1,45 +1,33 @@
  Array [
    Object {
-     "bytes": 2027520,
-     "dir": true,
-     "files": 608,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby",
-     "record": 38,
-     "seq": 1,
    },
    Object {
-     "bytes": 1474560,
-     "dir": true,
-     "files": 1,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Strumienie",
-     "record": 39,
-     "seq": 1,
    },
    Object {
      "bytes": 1421312,
      "dir": false,
      "files": 1,
      "path": "T:\\Liczby\\Strumienie\\a",
      "record": 48,
      "seq": 1,
    },
    Object {
-     "bytes": 40960,
-     "dir": true,
-     "files": 2,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Nazwy",
-     "record": 40,
-     "seq": 1,
    },
    Object {
-     "bytes": 0,
-     "dir": true,
-     "files": 0,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Nazwy\\Głębiej",
-     "record": 41,
-     "seq": 1,
    },
    Object {
      "bytes": 20480,
      "dir": false,
      "files": 1,
@@ -86,77 +74,59 @@
      "path": "T:\\Liczby\\dłuższy na zewnątrz",
      "record": 87,
      "seq": 1,
    },
    Object {
-     "bytes": 126976,
-     "dir": true,
-     "files": 1,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Kompresja",
-     "record": 42,
-     "seq": 1,
    },
    Object {
      "bytes": 126976,
      "dir": false,
      "files": 1,
      "path": "T:\\Liczby\\Kompresja\\tekst",
      "record": 88,
      "seq": 1,
    },
    Object {
-     "bytes": 73728,
-     "dir": true,
-     "files": 1,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\WOF",
-     "record": 43,
-     "seq": 1,
    },
    Object {
      "bytes": 73728,
      "dir": false,
      "files": 1,
      "path": "T:\\Liczby\\WOF\\tekst",
      "record": 89,
      "seq": 1,
    },
    Object {
-     "bytes": 131072,
-     "dir": true,
-     "files": 1,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Dziury",
-     "record": 44,
-     "seq": 1,
    },
    Object {
      "bytes": 131072,
      "dir": false,
      "files": 1,
      "path": "T:\\Liczby\\Dziury\\d",
      "record": 90,
      "seq": 1,
    },
    Object {
-     "bytes": 159744,
-     "dir": true,
-     "files": 600,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Duży",
-     "record": 45,
-     "seq": 1,
    },
    Object {
-     "bytes": 0,
-     "dir": true,
-     "files": 0,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Pusty",
-     "record": 46,
-     "seq": 1,
    },
    Object {
-     "bytes": 0,
-     "dir": true,
-     "files": 1,
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
      "path": "T:\\Liczby\\Dowiązania",
-     "record": 47,
-     "seq": 1,
    },
  ]
```

# Test source

```ts
  262 |   const [moved] = await put(path)
  263 |   expect(moved!.shared).toBeUndefined()
  264 |   expect((await restore(moved!.id!))[0]!.path).toBe(path)
  265 |   expect(snap(path)).toEqual(before)
  266 | 
  267 |   const other = `${dir}\\x`
  268 |   linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
  269 |   // The shorter path is the main one: this name has no size of its own.
  270 |   expect((await measure(`${dir}\\dłuższa nazwa`, other)).map((m) => [m.files, m.bytes > 0])).toEqual([[0, false], [1, true]])
  271 |   const [half] = await put(other)
  272 |   expect(half!.shared).toBe(true)
  273 |   expect(statSync(`${dir}\\dłuższa nazwa`).size).toBe(30_000)
  274 |   await restore(half!.id!)
  275 |   expect(statSync(other).nlink).toBe(2)
  276 | })
  277 | 
  278 | test('przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami', async () => {
  279 |   const dir = fresh('Powroty')
  280 |   const [a, b] = await put(file(`${dir}\\raport.txt`, 'stary'), file(`${dir}\\bez końcówki`, 'stary'))
  281 |   file(`${dir}\\raport.txt`, 'nowy')
  282 |   file(`${dir}\\raport (przywrócone).txt`, 'też nowy')
  283 |   file(`${dir}\\bez końcówki`, 'nowy')
  284 |   expect((await restore(a!.id!, b!.id!)).map((r) => r.path)).toEqual([`${dir}\\raport (przywrócone 2).txt`, `${dir}\\bez końcówki (przywrócone)`])
  285 |   expect(readFileSync(`${dir}\\raport.txt`, 'utf8')).toBe('nowy')
  286 |   expect(readFileSync(`${dir}\\raport (przywrócone).txt`, 'utf8')).toBe('też nowy')
  287 |   expect(readFileSync(`${dir}\\raport (przywrócone 2).txt`, 'utf8')).toBe('stary')
  288 |   expect(readFileSync(`${dir}\\bez końcówki (przywrócone)`, 'utf8')).toBe('stary')
  289 | 
  290 |   mkdirSync(`${dir}\\Zniknie\\Środek`, { recursive: true })
  291 |   ps(`icacls '${dir}\\Zniknie' /setowner '*${owner.sid}' | Out-Null; icacls '${dir}\\Zniknie' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null; icacls '${dir}\\Zniknie\\Środek' /inheritance:r /grant '*${owner.sid}:(OI)(CI)F' '*S-1-5-32-544:F' | Out-Null`)
  292 |   const deep = file(`${dir}\\Zniknie\\Środek\\plik.txt`, 'treść')
  293 |   const rights = [sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]
  294 |   const [c] = await put(deep)
  295 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
  296 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
  297 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  298 | })
  299 | 
  300 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  301 |   const dir = fresh('Otwarte')
  302 |   mkdirSync(`${dir}\\Folder`)
  303 |   const inside = file(`${dir}\\Folder\\w środku.txt`)
  304 |   const alone = file(`${dir}\\sam.txt`)
  305 |   const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  306 |   const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  307 |   try {
  308 |     for (const r of await putAs(wishes)) {
  309 |       expect(r, r.path).toMatchObject({ code: 'uzywane' })
  310 |       expect(r.detail, r.path).toMatch(/node/i)
  311 |       expect(r.id).toBeUndefined()
  312 |     }
  313 |   } finally {
  314 |     for (const h of holds) closeSync(h)
  315 |   }
  316 |   expect(existsSync(inside) && existsSync(alone)).toBe(true)
  317 |   expect(await list()).toEqual([])
  318 |   expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  319 |   await restore(...(await list()).map((i) => i.id))
  320 | })
  321 | 
  322 | // ------------------------------------------------------------------ the same numbers as the scan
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
> 362 |   expect(measured).toEqual(scanned)
      |                    ^ Error: expect(received).toEqual(expected) // deep equality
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
```