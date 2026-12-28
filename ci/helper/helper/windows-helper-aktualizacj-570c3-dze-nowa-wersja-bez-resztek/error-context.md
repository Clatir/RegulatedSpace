# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> aktualizacja przy działającej usłudze: nowa wersja, bez resztek
- Location: tests\windows\helper.spec.ts:482:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "bundled": "9.9.9",
-   "state": "outdated",
+   "state": "error",
  }
```

# Test source

```ts
  387 |     ['\\\\?\\', `\\\\?\\${F}\\plik.txt`],
  388 |     ['\\\\.\\', `\\\\.\\${F}\\plik.txt`],
  389 |     ['\\??\\', `\\??\\${F}\\plik.txt`],
  390 |     ['wolumin', '\\\\.\\C:'],
  391 |     ['sieć', '\\\\localhost\\C$\\rs-test\\miejsce\\folder\\plik.txt'],
  392 |     ['ścieżka bez korzenia', 'C:rs-test\\miejsce'],
  393 |     ['względna', 'folder\\plik.txt'],
  394 |     ['gwiazdka', `${F}\\*`],
  395 |     ['zero w środku', `${F}\\plik.txt\0.jpg`],
  396 |     ['nazwa 8.3', 'C:\\PROGRA~1\\Common Files'],
  397 |     ['korzeń', 'C:\\'],
  398 |     ['Windows', 'C:\\Windows'],
  399 |     ['w Windows', 'C:\\windows\\System32\\drivers\\etc\\hosts'],
  400 |     ['bootmgr', 'C:\\bootmgr'],
  401 |     ['EFI', 'C:\\EFI\\Microsoft'],
  402 |     ['Boot', 'C:\\Boot\\BCD'],
  403 |     ['Recovery', 'C:\\Recovery'],
  404 |     ['pagefile', 'C:\\pagefile.sys'],
  405 |     ['pagefile na D', 'D:\\pagefile.sys'],
  406 |     ['hiberfil', 'C:\\hiberfil.sys'],
  407 |     ['swapfile', 'C:\\swapfile.sys'],
  408 |     ['kopie w tle', 'C:\\System Volume Information'],
  409 |     ['metadane NTFS', 'C:\\$Extend\\$UsnJrnl'],
  410 |     ['$MFT', 'C:\\$MFT'],
  411 |     ['własny program', `${TEST.programs}\\rs-service.exe`],
  412 |     ['własne dane', `${TEST.data}\\config.json`],
  413 |     ['folder nad własnym', 'C:\\ProgramData'],
  414 |     ['folder nad programem', 'C:\\Program Files']
  415 |   ]
  416 |   for (const [what, path] of refused) {
  417 |     const r = await check(path)
  418 |     expect.soft({ what, code: r.code, ok: r.ok }, String(r.error)).toEqual({ what, code: 'odmowa', ok: false })
  419 |   }
  420 |   for (const path of ['', null, 5, {}]) expect.soft(await check(path)).toMatchObject({ ok: false, code: 'argument' })
  421 |   expect.soft(await check(`${F}\\nie-ma.txt`)).toMatchObject({ ok: false, code: 'brak' })
  422 |   expect.soft(await check(`${F}\\plik.txt\\glebiej`)).toMatchObject({ ok: false, code: 'brak' })
  423 |   for (const path of [`${ROOT}\\poza\\plik.txt`, `${ROOT}\\miejsce2`, PLACE, 'C:\\Users\\Public']) expect.soft(await check(path), path).toMatchObject({ ok: false, code: 'odmowa-test' })
  424 |   pipe.close()
  425 |   ps(`Remove-Item 'C:\\Windows\\Temp\\rs-test-wspolny.txt' -Force`)
  426 | })
  427 | 
  428 | test('straż ścieżek: folder podmieniany w trakcie sprawdzania', () => {
  429 |   const dir = `${ROOT}\\wyscig`
  430 |   ps(`New-Item -ItemType Directory '${dir}\\folder', '${dir}-cel' | Out-Null; [IO.File]::WriteAllText('${dir}\\folder\\file.txt', 'nasz'); [IO.File]::WriteAllText('${dir}-cel\\file.txt', 'obcy'); New-Item -ItemType Junction '${dir}\\link' -Value '${dir}-cel' | Out-Null`)
  431 |   const r = run(exe('helper-test', 'rs-service'), ['selftest-guard', dir])
  432 |   console.log(`wyścig: ${r.out.trim()}`)
  433 |   const n = JSON.parse(r.out) as Record<'swaps' | 'passed' | 'refused' | 'fooled' | 'plainFooled', number>
  434 |   expect(n.fooled).toBe(0)
  435 |   expect(n.passed).toBeGreaterThan(0)
  436 |   expect(n.refused).toBeGreaterThan(0)
  437 |   // The proof that the race was real: a plain open by path did read the foreign file.
  438 |   expect(n.plainFooled).toBeGreaterThan(0)
  439 |   expect(r.code).toBe(0)
  440 | })
  441 | 
  442 | test('bilet: raz, na czas, z tym samym opisem i tylko od usługi', async () => {
  443 |   await ready()
  444 |   const pipe = await Pipe.open(TEST)
  445 |   const make = async (summary = 'Usuń trwale: 3 pliki, 4,2 GB'): Promise<string> => String((await pipe.ask('ticket.test', { summary })).ticketId)
  446 |   const admin = (id: string, summary = 'Usuń trwale: 3 pliki, 4,2 GB'): number | null => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', id, '--summary', summary]).code
  447 |   const file = (id: string): string => `${TEST.data}\\tickets\\${id}.json`
  448 | 
  449 |   const once = await make()
  450 |   expect(sddl(file(once))).toMatch(/^O:SY/)
  451 |   expect(admin(once)).toBe(0)
  452 |   expect(existsSync(file(once))).toBe(false)
  453 |   expect(admin(once)).toBe(30)
  454 | 
  455 |   const other = await make()
  456 |   expect(admin(other, 'Usuń trwale: 1 plik, 1 MB')).toBe(32)
  457 |   expect(admin(other)).toBe(30)
  458 | 
  459 |   const late = await make()
  460 |   writeFileSync(file(late), readFileSync(file(late), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  461 |   expect(admin(late)).toBe(31)
  462 |   const kind = await make()
  463 |   writeFileSync(file(kind), readFileSync(file(kind), 'utf8').replace('"kind":"test"', '"kind":"format"'))
  464 |   expect(admin(kind)).toBe(33)
  465 |   const forged = 'f'.repeat(32)
  466 |   writeFileSync(file(forged), JSON.stringify({ id: forged, kind: 'test', summary: 'x', version: versionOf(`${TEST.programs}\\rs-admin.exe`), createdAt: Date.now() }))
  467 |   expect(admin(forged, 'x')).toBe(34)
  468 |   for (const args of [[], ['run'], ['run', '--ticket', '..\\..\\config', '--summary', 'x'], ['delete', '--ticket', once, '--summary', 'x']]) expect(run(`${TEST.programs}\\rs-admin.exe`, args).code).toBe(11)
  469 |   for (const summary of ['', 'a"b', 'a\nb', 'ab\u202Egpj', 'x'.repeat(201), 'x\\', null]) expect(await pipe.ask('ticket.test', { summary }), String(summary)).toMatchObject({ ok: false, code: 'argument' })
  470 | 
  471 |   // Through the agent, as the window does it (this machine gives the consent by itself).
  472 |   const agent = Agent.open('helper-test')
  473 |   const id = await make('Test zgody: 1 plik')
  474 |   expect(await agent.ask('admin.run', { ticketId: id, summary: 'Test zgody: 1 plik' })).toMatchObject({ ok: true, exitCode: 0 })
  475 |   expect(await agent.ask('admin.run', { ticketId: id, summary: 'Test zgody: 1 plik' })).toMatchObject({ ok: false, code: 'brak' })
  476 |   expect(await agent.ask('admin.run', { ticketId: `${id}" --x "`, summary: 'x' })).toMatchObject({ ok: false, code: 'argument' })
  477 |   expect(await agent.ask('admin.run', { ticketId: id, summary: 'x" --y "' })).toMatchObject({ ok: false, code: 'argument' })
  478 |   await agent.close()
  479 |   pipe.close()
  480 | })
  481 | 
  482 | test('aktualizacja przy działającej usłudze: nowa wersja, bez resztek', async () => {
  483 |   await ready()
  484 |   const agent = Agent.open('helper-test')
  485 |   await agent.service('hello')
  486 |   const next = Agent.open('helper-test-next')
> 487 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'outdated', bundled: NEXT })
      |                                           ^ Error: expect(received).toMatchObject(expected)
  488 |   const r = install('helper-test-next')
  489 |   expect(r.code, r.out).toBe(0)
  490 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  491 |   expect(await next.service('hello')).toMatchObject({ ok: true, version: NEXT })
  492 |   // The old window reconnects by itself, and a newer helper is no reason to install an older one.
  493 |   expect(await agent.service('hello')).toMatchObject({ ok: true, version: NEXT })
  494 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  495 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  496 |   await agent.close()
  497 |   await next.close()
  498 | })
  499 | 
  500 | test('przerwana aktualizacja (dwie różne wersje plików) wymaga dokończenia', async () => {
  501 |   await ready('helper-test-next')
  502 |   await stopService(TEST)
  503 |   ps(`Copy-Item '${exe('helper-test', 'rs-admin')}' '${TEST.programs}\\rs-admin.exe' -Force`)
  504 |   const agent = Agent.open('helper-test-next')
  505 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'outdated' })
  506 |   await agent.close()
  507 |   expect(install('helper-test-next').code).toBe(0)
  508 |   expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(NEXT)
  509 | })
  510 | 
  511 | test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  512 |   await ready('helper-test-next')
  513 |   await stopService(TEST)
  514 |   ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  515 |   expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  516 |   const agent = Agent.open('helper-test-next')
  517 |   const r = await agent.service('hello')
  518 |   expect(r).toMatchObject({ ok: false, code: 'blad' })
  519 |   expect(r.error).toContain('zmienione uprawnienia')
  520 |   expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  521 |   const again = install('helper-test-next')
  522 |   expect(again.code, again.out).toBe(0)
  523 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  524 |   await agent.close()
  525 |   expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  526 |   const old = aside(TEST)
  527 |   expect(old).toHaveLength(1)
  528 |   ps(`cmd /c rmdir '${old[0]}'`)
  529 | })
  530 | 
  531 | test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  532 |   await ready('helper-test-next')
  533 |   ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  534 |   const agent = Agent.open('helper-test-next')
  535 |   try {
  536 |     const r = await agent.ask('helper.remove')
  537 |     expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  538 |     expect(r.error).toContain('COR_PROFILER')
  539 |   } finally {
  540 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  541 |     await agent.close()
  542 |   }
  543 |   expect(service(TEST).exists).toBe(true)
  544 | })
  545 | 
  546 | test('zwykła wersja obok testowej: konto z sesji Windowsa i bez poleceń testowych', async () => {
  547 |   await ready('helper-test-next')
  548 |   const agent = Agent.open('helper')
  549 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing', installed: null })
  550 |   expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'brak' })
  551 |   expect(await agent.ask('helper.install')).toMatchObject({ ok: true })
  552 |   expect(JSON.parse(readFileSync(`${REAL.data}\\config.json`, 'utf8'))).toEqual({ owner: me })
  553 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready' })
  554 |   expect(await agent.service('hello')).toMatchObject({ ok: true, test: false })
  555 |   expect(await agent.service('guard.check', { path: PLACE })).toMatchObject({ ok: false, code: 'nieznane' })
  556 |   expect(await agent.service('ticket.test', { summary: 'x' })).toMatchObject({ ok: false, code: 'nieznane' })
  557 |   const started = await agent.service('scan.start', { letter: 'C' })
  558 |   expect(started).toMatchObject({ ok: true })
  559 |   await agent.until((l) => l.type === 'scan.progress')
  560 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  561 |   await agent.until((l) => l.type === 'scan.cancelled')
  562 |   expect(service(TEST).exists).toBe(true)
  563 |   await agent.close()
  564 | })
  565 | 
  566 | test('odinstalowanie nie zostawia śladów', async () => {
  567 |   const agent = Agent.open('helper')
  568 |   await agent.service('hello')
  569 |   expect(await agent.ask('helper.remove')).toMatchObject({ ok: true })
  570 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing' })
  571 |   await agent.close()
  572 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
  573 |   for (const n of [REAL, TEST]) {
  574 |     expect(service(n).exists, n.service).toBe(false)
  575 |     expect(existsSync(n.programs), n.programs).toBe(false)
  576 |     expect(existsSync(n.data), n.data).toBe(false)
  577 |     expect(ps(`Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\${n.service}'`)).toBe('False')
  578 |   }
  579 |   // A second time there is nothing to do, and that is no failure.
  580 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
  581 | })
  582 | 
```