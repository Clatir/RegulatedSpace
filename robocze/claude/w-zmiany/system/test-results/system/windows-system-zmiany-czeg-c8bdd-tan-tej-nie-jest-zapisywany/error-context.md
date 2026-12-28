# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> czego nie da się odczytać: inne zmiany działają, a stan tej nie jest zapisywany
- Location: tests\windows\system-zmiany.spec.ts:448:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 0

@@ -4,8 +4,7 @@
    "id": "ab74b2e212994340baf76b60d90c7a83",
    "name": "RS program testowy",
    "state": "active",
    "summary": "Program „RS program testowy” uruchamia się 2 min po zalogowaniu zamiast od razu.",
    "target": "run-user:RS wpis",
-   "trouble": StringMatching /zadania „[^”]*” [\s\S]*\.$/,
    "what": "startup",
  }
```

# Test source

```ts
  361 |     expect(startOf(name)).toBe(during)
  362 |     expect((await list<ServiceEntry>('services.list')).find((s) => s.id === id)).toMatchObject({ start })
  363 |     await done('change.undo', { changeId: c.id })
  364 |     expect(raw('dump', 'HKLM', `${SERVICES}\\${name}`), name).toBe(before)
  365 |     expect(startOf(name)).toBe(after)
  366 |   }
  367 |   const manual = makeService('RsZmianyReczna', PROGRAM, 'demand')
  368 |   for (const start of ['manual', 'delayed']) await refused('service.set', { target: manual, start }, 'odmowa', 'nie startuje sama')
  369 |   await refused('service.set', { target: makeService('RsZmianyPozno', PROGRAM, 'delayed-auto', '4:01000000'), start: 'delayed' }, 'odmowa', 'już startuje')
  370 | })
  371 | 
  372 | // ------------------------------------------------------------------ somebody else was here
  373 | 
  374 | test('ktoś zmienił w międzyczasie: „Cofnij” odmawia i niczego nie rusza', async () => {
  375 |   makeEntries()
  376 |   const p = PLACES[0]!
  377 |   const c = await done('startup.set', { target: p.id, state: 'off' })
  378 |   const left = switchOf(p)
  379 |   // Switched on in Task Manager; the same switch written a moment later; the value gone.
  380 |   for (const other of ['3:020000000000000000000000', '3:0300000001020304050607ff', '-']) {
  381 |     set(p.hive, p.switches, p.name, other)
  382 |     if (other === '-') continue
  383 |     expect(await stateOf(c.id)).toBe('changed-elsewhere')
  384 |     await refused('change.undo', { changeId: c.id }, 'zmienione', 'ktoś inny')
  385 |     expect(switchOf(p)).toBe(other)
  386 |   }
  387 |   // There was no value before the change, so its absence is the undone state.
  388 |   expect(await stateOf(c.id)).toBe('undone')
  389 |   set(p.hive, p.switches, p.name, left)
  390 |   expect(await stateOf(c.id)).toBe('active')
  391 |   await done('change.undo', { changeId: c.id })
  392 | 
  393 |   const path = makeTask('obce', PROGRAM)
  394 |   const t = await done('task.set', { target: `task:${path}`, enabled: false })
  395 |   makeTask('obce', GUARDED, '<Settings><Enabled>false</Enabled></Settings>')
  396 |   const theirs = fingerprint(taskFile(path))
  397 |   await refused('change.undo', { changeId: t.id }, 'zmienione')
  398 |   expect(fingerprint(taskFile(path))).toBe(theirs)
  399 |   run('schtasks.exe', ['/delete', '/tn', path, '/f'])
  400 |   await refused('change.undo', { changeId: t.id }, 'zmienione')
  401 |   expect(await stateOf(t.id)).toBe('changed-elsewhere')
  402 | 
  403 |   const id = makeService('RsZmianyAuto', PROGRAM, 'auto')
  404 |   const s = await done('service.set', { target: id, start: 'delayed' })
  405 |   run('sc.exe', ['config', 'RsZmianyAuto', 'start=', 'disabled'])
  406 |   const now = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  407 |   await refused('change.undo', { changeId: s.id }, 'zmienione')
  408 |   expect(raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)).toBe(now)
  409 | })
  410 | 
  411 | test('opóźniony program włączony gdzie indziej: własne zadanie znika przy „Cofnij” i przy następnej zmianie', async () => {
  412 |   makeEntries()
  413 |   const p = PLACES[0]!
  414 |   const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  415 |   const first = (await ownTasks())[0]!
  416 |   set(p.hive, p.switches, p.name, TURNED_ON)
  417 |   // The task goes on starting the program a second time, so the change is still in force.
  418 |   expect(await told(c.id)).toEqual({ ...c, trouble: expect.stringMatching(/^Ten program włączono z powrotem .*jeszcze raz.*\.$/) as unknown })
  419 |   await refused('task.set', { target: first.id, enabled: false }, 'odmowa', 'na liście autostartu')
  420 |   // A refusal takes nothing away.
  421 |   await refused('startup.set', { target: p.id, state: 'delay', minutes: 99 }, 'argument')
  422 |   expect(await ownTasks()).toHaveLength(1)
  423 | 
  424 |   const again = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
  425 |   const [second, ...more] = await ownTasks()
  426 |   expect(more).toEqual([])
  427 |   expect(second!.path).not.toBe(first.path)
  428 |   expect(await stateOf(c.id)).toBe('changed-elsewhere')
  429 |   set(p.hive, p.switches, p.name, TURNED_ON)
  430 |   expect(await done('change.undo', { changeId: again.id })).toMatchObject({ state: 'undone' })
  431 |   // The switch is as the other one left it.
  432 |   expect(switchOf(p)).toBe(TURNED_ON)
  433 |   expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  434 | 
  435 |   // A task somebody has changed is not ours to remove.
  436 |   const last = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  437 |   const theirs = (await ownTasks())[0]!.path
  438 |   set(p.hive, p.switches, p.name, TURNED_ON)
  439 |   writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(PROGRAM, '')}`, 'utf16le')
  440 |   raw('task-make', theirs, `${HERE}\\zadanie.xml`, '-')
  441 |   expect(await told(last.id)).toEqual({ ...last, state: 'changed-elsewhere' })
  442 |   await refused('change.undo', { changeId: last.id }, 'zmienione', 'nadal uruchamia')
  443 |   expect(existsSync(taskFile(theirs))).toBe(true)
  444 |   dropTasks('\\RegulatedSpace Test')
  445 |   makeEntries()
  446 | })
  447 | 
  448 | test('czego nie da się odczytać: inne zmiany działają, a stan tej nie jest zapisywany', async () => {
  449 |   makeEntries()
  450 |   const p = PLACES[0]!, other = PLACES[1]!
  451 |   const works = async (): Promise<void> => {
  452 |     const c = await done('startup.set', { target: other.id, state: 'off' })
  453 |     expect(await told(c.id)).toEqual(c)
  454 |     expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  455 |   }
  456 |   const before = await done('startup.set', { target: other.id, state: 'off' })
  457 |   const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  458 |   const file = taskFile((await ownTasks())[0]!.path), good = readFileSync(file), left = switchOf(p)
  459 |   writeFileSync(file, 'to nie jest zadanie')
  460 |   try {
> 461 |     expect(await told(late.id)).toEqual({ ...late, trouble: expect.stringMatching(/zadania „[^”]*” [\s\S]*\.$/) as unknown })
      |                                 ^ Error: expect(received).toEqual(expected) // deep equality
  462 |     expect(await told(before.id)).toEqual(before)
  463 |     await refused('change.undo', { changeId: late.id }, 'zmienione', 'zadania „')
  464 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'zadania „')
  465 |     expect(switchOf(p)).toBe(left)
  466 |     await done('change.undo', { changeId: before.id })
  467 |     await works()
  468 |   } finally {
  469 |     writeFileSync(file, good)
  470 |   }
  471 |   expect(await told(late.id)).toEqual(late)
  472 |   await done('change.undo', { changeId: late.id })
  473 | 
  474 |   // The key of the switches closed to this account.
  475 |   const off = await done('startup.set', { target: p.id, state: 'off' })
  476 |   raw('key-deny', 'HKCU', p.switches, 'on')
  477 |   try {
  478 |     expect(await told(off.id)).toEqual({ ...off, trouble: expect.stringContaining('nie pozwala otworzyć') as unknown })
  479 |     await refused('change.undo', { changeId: off.id }, 'zmienione', 'nie pozwala otworzyć')
  480 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'nie pozwala otworzyć')
  481 |     await works()
  482 |   } finally {
  483 |     raw('key-deny', 'HKCU', p.switches, 'off')
  484 |   }
  485 |   expect(await told(off.id)).toEqual(off)
  486 |   await done('change.undo', { changeId: off.id })
  487 |   expect(switchOf(p)).toBe('-')
  488 | })
  489 | 
  490 | test('zmienna w poleceniu wspólnego wpisu: straż ocenia je z ustawień komputera i z ustawień konta', async () => {
  491 |   const name = 'RS_ZMIANY_X', system = 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
  492 |   const [plain, defender, sly] = [`${HERE}\\zwykly`, `${HERE}\\Windows Defender`, `${HERE}\\inny.exe`]
  493 |   for (const d of [plain, defender]) mkdirSync(d, { recursive: true })
  494 |   for (const f of [`${plain}\\rs.exe`, `${defender}\\rs.exe`, sly]) copyFileSync(PROGRAM, f)
  495 |   const wpis = PLACES[1]!, skrot = PLACES[4]!
  496 |   try {
  497 |     set(wpis.hive, wpis.run!, wpis.name, text(`%${name}%\\rs.exe /x`, 2))
  498 |     rmSync(skrot.file!)
  499 |     shortcut(skrot.file!, `%${name}%\\rs.exe`, '')
  500 |     for (const p of [wpis, skrot]) {
  501 |       for (const [computer, account, code, word] of [[dirname(GUARDED), `${sly} `, 'ostrzezenie', 'Tailscale'], [defender, `${sly} `, 'odmowa', 'zabezpieczeń'], [plain, dirname(GUARDED), 'ostrzezenie', 'Tailscale'], [plain, defender, 'odmowa', 'zabezpieczeń'], [dirname(GUARDED), defender, 'odmowa', 'zabezpieczeń']] as const) {
  502 |         set('HKLM', system, name, text(computer))
  503 |         set('HKCU', 'Environment', name, text(account))
  504 |         await refused('startup.set', { target: p.id, state: 'off', ...(code === 'odmowa' && { ack: true }) }, code, word)
  505 |         expect(switchOf(p)).toBe('-')
  506 |       }
  507 |     }
  508 |   } finally {
  509 |     set('HKLM', system, name, '-')
  510 |     set('HKCU', 'Environment', name, '-')
  511 |     makeEntries()
  512 |   }
  513 | })
  514 | 
  515 | // ------------------------------------------------------------------ refusals
  516 | 
  517 | test('odmowy: złe argumenty, cudze miejsca, lista chroniona', async () => {
  518 |   makeEntries()
  519 |   const start = 'startup.set'
  520 |   for (const id of ['', 'run-user', 'run-user:', 'inne:RS wpis', 'run-user:RS wpis\0', 'store:a', 'store:..\\..\\x', 'store:Rs.Test_x\\a\\b', 'folder-user:..\\x.lnk', 'folder-user:desktop.ini', 'folder-user:a:b', 'folder-user:..', null, 5, ['run-user:RS wpis']]) await refused(start, { target: id, state: 'off' }, 'argument')
  521 |   for (const state of ['on', '', null, 'OFF']) await refused(start, { target: PLACES[0]!.id, state }, 'argument')
  522 |   await refused(start, { target: 'run-user:nie ma takiego', state: 'off' }, 'brak')
  523 |   await refused(start, { target: 'folder-user:nie ma.lnk', state: 'off' }, 'brak')
  524 |   for (const id of ['', 'task:', 'task:RS', 'task:\\', 'task:\\Microsoft\\..\\x', 'task:\\a/b', 'task:\\\\a', 'service:x', null]) await refused('task.set', { target: id, enabled: false }, 'argument')
  525 |   await refused('task.set', { target: 'task:\\nie ma', enabled: false }, 'brak')
  526 |   for (const enabled of [true, 'false', 0, null, undefined]) await refused('task.set', { target: `task:${makeTask('cel', PROGRAM)}`, enabled }, 'argument')
  527 |   for (const id of ['', 'service:', 'service:a\\b', 'service:..\\x', 'task:\\x', null]) await refused('service.set', { target: id, start: 'manual' }, 'argument')
  528 |   await refused('service.set', { target: 'service:NieMaTakiej', start: 'manual' }, 'brak')
  529 |   for (const s of ['auto', 'disabled', '', null]) await refused('service.set', { target: 'service:Spooler', start: s }, 'argument')
  530 |   for (const changeId of ['', '..\\..\\config', 'f'.repeat(31), null, 5]) await refused('change.undo', { changeId }, 'argument')
  531 |   await refused('change.undo', { changeId: 'f'.repeat(32) }, 'brak')
  532 | 
  533 |   await refused('service.set', { target: 'service:Tcpip', start: 'manual' }, 'odmowa', 'sterownik')
  534 |   await refused('service.set', { target: `service:${TEST.service}`, start: 'manual' }, 'odmowa')
  535 |   await refused('service.set', { target: 'service:WinDefend', start: 'manual', ack: true }, 'odmowa', 'zabezpieczeń')
  536 |   await refused('service.set', { target: 'service:Spooler', start: 'manual', ack: true }, 'odmowa', 'czeka na zatwierdzenie')
  537 |   await refused('service.set', { target: 'service:Dhcp', start: 'manual', ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  538 | 
  539 |   // A protected program: the sentence first, the change only after it was read.
  540 |   const p = PLACES[0]!
  541 |   for (const cmd of [`"${GUARDED}" /x`, `"${HERE}\\Tailscale\\nie ma.exe" /x`, `cmd.exe /c "${GUARDED}"`]) {
  542 |     set(p.hive, p.run!, p.name, text(cmd))
  543 |     await refused(start, { target: p.id, state: 'off' }, 'ostrzezenie', 'Tailscale')
  544 |     await refused(start, { target: p.id, state: 'off', ack: 'true' }, 'ostrzezenie')
  545 |   }
  546 |   set(p.hive, p.run!, p.name, text(`"${GUARDED}"`))
  547 |   const c = await done(start, { target: p.id, state: 'off', ack: true })
  548 |   await done('change.undo', { changeId: c.id })
  549 |   set(p.hive, p.run!, p.name, text('"C:\\Program Files\\Windows Defender\\nie ma.exe"'))
  550 |   await refused(start, { target: p.id, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  551 |   const guarded = `task:${makeTask('strzezone', GUARDED)}`
  552 |   await refused('task.set', { target: guarded, enabled: false }, 'ostrzezenie', 'Tailscale')
  553 |   const t = await done('task.set', { target: guarded, enabled: false, ack: true })
  554 |   await done('change.undo', { changeId: t.id })
  555 | 
  556 |   // Switched off by somebody else: only they switch it on, and there is nothing to take off.
  557 |   makeEntries()
  558 |   set(p.hive, p.switches, p.name, '3:030000000102030405060708')
  559 |   await refused(start, { target: p.id, state: 'off' }, 'odmowa', 'Menedżerze zadań')
  560 |   await refused('task.set', { target: `task:${makeTask('cel', PROGRAM, '<Settings><Enabled>false</Enabled></Settings>')}`, enabled: false }, 'odmowa', 'już wyłączone')
  561 |   expect((await changes()).filter((x) => x.state === 'active')).toEqual([])
```