# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> czego nie da się odczytać: inne zmiany działają, a stan tej nie jest zapisywany
- Location: tests\windows\system-zmiany.spec.ts:536:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 0

@@ -4,8 +4,7 @@
    "id": "f7fa1211b2654489ba3fd423834b1a0e",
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
  450 |     expect((await list<ServiceEntry>('services.list')).find((s) => s.id === id)).toMatchObject({ start })
  451 |     await done('change.undo', { changeId: c.id })
  452 |     expect(raw('dump', 'HKLM', `${SERVICES}\\${name}`), name).toBe(before)
  453 |     expect(startOf(name)).toBe(after)
  454 |   }
  455 |   const manual = makeService('RsZmianyReczna', PROGRAM, 'demand')
  456 |   for (const start of ['manual', 'delayed']) await refused('service.set', { target: manual, start }, 'odmowa', 'nie startuje sama')
  457 |   await refused('service.set', { target: makeService('RsZmianyPozno', PROGRAM, 'delayed-auto', '4:01000000'), start: 'delayed' }, 'odmowa', 'już startuje')
  458 | })
  459 | 
  460 | // ------------------------------------------------------------------ somebody else was here
  461 | 
  462 | test('ktoś zmienił w międzyczasie: „Cofnij” odmawia i niczego nie rusza', async () => {
  463 |   makeEntries()
  464 |   const p = PLACES[0]!
  465 |   const c = await done('startup.set', { target: p.id, state: 'off' })
  466 |   const left = switchOf(p)
  467 |   // Switched on in Task Manager; the same switch written a moment later; the value gone.
  468 |   for (const other of ['3:020000000000000000000000', '3:0300000001020304050607ff', '-']) {
  469 |     set(p.hive, p.switches, p.name, other)
  470 |     if (other === '-') continue
  471 |     expect(await stateOf(c.id)).toBe('changed-elsewhere')
  472 |     await refused('change.undo', { changeId: c.id }, 'zmienione', 'ktoś inny')
  473 |     expect(switchOf(p)).toBe(other)
  474 |   }
  475 |   // There was no value before the change, so its absence is the undone state.
  476 |   expect(await stateOf(c.id)).toBe('undone')
  477 |   set(p.hive, p.switches, p.name, left)
  478 |   expect(await stateOf(c.id)).toBe('active')
  479 |   await done('change.undo', { changeId: c.id })
  480 | 
  481 |   const path = makeTask('obce', PROGRAM)
  482 |   const t = await done('task.set', { target: `task:${path}`, enabled: false })
  483 |   makeTask('obce', GUARDED, '<Settings><Enabled>false</Enabled></Settings>')
  484 |   const theirs = fingerprint(taskFile(path))
  485 |   await refused('change.undo', { changeId: t.id }, 'zmienione')
  486 |   expect(fingerprint(taskFile(path))).toBe(theirs)
  487 |   run('schtasks.exe', ['/delete', '/tn', path, '/f'])
  488 |   await refused('change.undo', { changeId: t.id }, 'zmienione')
  489 |   expect(await stateOf(t.id)).toBe('changed-elsewhere')
  490 | 
  491 |   const id = makeService('RsZmianyAuto', PROGRAM, 'auto')
  492 |   const s = await done('service.set', { target: id, start: 'delayed' })
  493 |   run('sc.exe', ['config', 'RsZmianyAuto', 'start=', 'disabled'])
  494 |   const now = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  495 |   await refused('change.undo', { changeId: s.id }, 'zmienione')
  496 |   expect(raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)).toBe(now)
  497 | })
  498 | 
  499 | test('opóźniony program włączony gdzie indziej: własne zadanie znika przy „Cofnij” i przy następnej zmianie', async () => {
  500 |   makeEntries()
  501 |   const p = PLACES[0]!
  502 |   const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  503 |   const first = (await ownTasks())[0]!
  504 |   set(p.hive, p.switches, p.name, TURNED_ON)
  505 |   // The task goes on starting the program a second time, so the change is still in force.
  506 |   expect(await told(c.id)).toEqual({ ...c, trouble: expect.stringMatching(/^Ten program włączono z powrotem .*jeszcze raz.*\.$/) as unknown })
  507 |   await refused('task.set', { target: first.id, enabled: false }, 'odmowa', 'na liście autostartu')
  508 |   // A refusal takes nothing away.
  509 |   await refused('startup.set', { target: p.id, state: 'delay', minutes: 99 }, 'argument')
  510 |   expect(await ownTasks()).toHaveLength(1)
  511 | 
  512 |   const again = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
  513 |   const [second, ...more] = await ownTasks()
  514 |   expect(more).toEqual([])
  515 |   expect(second!.path).not.toBe(first.path)
  516 |   expect(await stateOf(c.id)).toBe('changed-elsewhere')
  517 |   set(p.hive, p.switches, p.name, TURNED_ON)
  518 |   expect(await done('change.undo', { changeId: again.id })).toMatchObject({ state: 'undone' })
  519 |   // The switch is as the other one left it.
  520 |   expect(switchOf(p)).toBe(TURNED_ON)
  521 |   expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  522 | 
  523 |   // A task somebody has changed is not ours to remove.
  524 |   const last = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  525 |   const theirs = (await ownTasks())[0]!.path
  526 |   set(p.hive, p.switches, p.name, TURNED_ON)
  527 |   writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(PROGRAM, '')}`, 'utf16le')
  528 |   raw('task-make', theirs, `${HERE}\\zadanie.xml`, '-')
  529 |   expect(await told(last.id)).toEqual({ ...last, state: 'changed-elsewhere' })
  530 |   await refused('change.undo', { changeId: last.id }, 'zmienione', 'nadal uruchamia')
  531 |   expect(existsSync(taskFile(theirs))).toBe(true)
  532 |   dropTasks('\\RegulatedSpace Test')
  533 |   makeEntries()
  534 | })
  535 | 
  536 | test('czego nie da się odczytać: inne zmiany działają, a stan tej nie jest zapisywany', async () => {
  537 |   makeEntries()
  538 |   const p = PLACES[0]!, other = PLACES[1]!
  539 |   const works = async (): Promise<void> => {
  540 |     const c = await done('startup.set', { target: other.id, state: 'off' })
  541 |     expect(await told(c.id)).toEqual(c)
  542 |     expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  543 |   }
  544 |   const before = await done('startup.set', { target: other.id, state: 'off' })
  545 |   const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  546 |   const path = (await ownTasks())[0]!.path, rights = raw('task-rights', path), left = switchOf(p)
  547 |   // Not even Windows itself may read this task.
  548 |   raw('task-secure', path, 'D:P(D;;FA;;;SY)(A;;FA;;;BA)')
  549 |   try {
> 550 |     expect(await told(late.id)).toEqual({ ...late, trouble: expect.stringMatching(/zadania „[^”]*” [\s\S]*\.$/) as unknown })
      |                                 ^ Error: expect(received).toEqual(expected) // deep equality
  551 |     expect(await told(before.id)).toEqual(before)
  552 |     await refused('change.undo', { changeId: late.id }, 'zmienione', 'zadania „')
  553 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'zadania „')
  554 |     expect(switchOf(p)).toBe(left)
  555 |     await done('change.undo', { changeId: before.id })
  556 |     await works()
  557 |   } finally {
  558 |     raw('task-secure', path, rights.slice(rights.indexOf('D:')))
  559 |   }
  560 |   expect(await told(late.id)).toEqual(late)
  561 |   await done('change.undo', { changeId: late.id })
  562 | 
  563 |   // The key of the switches closed to this account.
  564 |   const off = await done('startup.set', { target: p.id, state: 'off' })
  565 |   raw('key-deny', 'HKCU', p.switches, 'on')
  566 |   try {
  567 |     expect(await told(off.id)).toEqual({ ...off, trouble: expect.stringContaining('nie pozwala otworzyć') as unknown })
  568 |     await refused('change.undo', { changeId: off.id }, 'zmienione', 'nie pozwala otworzyć')
  569 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'nie pozwala otworzyć')
  570 |     await works()
  571 |   } finally {
  572 |     raw('key-deny', 'HKCU', p.switches, 'off')
  573 |   }
  574 |   expect(await told(off.id)).toEqual(off)
  575 |   await done('change.undo', { changeId: off.id })
  576 |   expect(switchOf(p)).toBe('-')
  577 | })
  578 | 
  579 | test('zajęty plik: skrót wstrzymywany przez inny program i wpis dziennika czytany przez antywirusa', async () => {
  580 |   makeEntries()
  581 |   const p = PLACES[3]!, second = Agent.open('helper-test')
  582 |   const holder = await holding('oplock', p.file!)
  583 |   try {
  584 |     const change = ask('startup.set', { target: p.id, state: 'off' })
  585 |     expect(await second.ask('svc', { call: { cmd: 'changes.list' } }, 10_000)).toMatchObject({ ok: true })
  586 |     const r = await change
  587 |     expect(r).toMatchObject({ ok: false, code: 'zajete' })
  588 |     expect(r.error).toContain(p.name)
  589 |   } finally {
  590 |     holder.kill()
  591 |     await second.close()
  592 |   }
  593 |   const c = await done('startup.set', { target: p.id, state: 'off' })
  594 |   await holding('hold', `${JOURNAL}\\${c.id}.json`, '1000')
  595 |   expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  596 | })
  597 | 
  598 | test('zmienna w poleceniu wspólnego wpisu: straż ocenia je z ustawień komputera i z ustawień konta', async () => {
  599 |   const name = 'RS_ZMIANY_X', system = 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
  600 |   const [plain, defender, sly] = [`${HERE}\\zwykly`, `${HERE}\\Windows Defender`, `${HERE}\\inny.exe`]
  601 |   for (const d of [plain, defender]) mkdirSync(d, { recursive: true })
  602 |   for (const f of [`${plain}\\rs.exe`, `${defender}\\rs.exe`, sly]) copyFileSync(PROGRAM, f)
  603 |   const wpis = PLACES[1]!, skrot = PLACES[4]!
  604 |   try {
  605 |     set(wpis.hive, wpis.run!, wpis.name, text(`%${name}%\\rs.exe /x`, 2))
  606 |     writeFileSync(skrot.file!, shortcutTo(`%${name}%\\rs.exe`))
  607 |     for (const p of [wpis, skrot]) {
  608 |       for (const [computer, account, code, word] of [[dirname(GUARDED), `${sly} `, 'ostrzezenie', 'Tailscale'], [defender, `${sly} `, 'odmowa', 'zabezpieczeń'], [plain, dirname(GUARDED), 'ostrzezenie', 'Tailscale'], [plain, defender, 'odmowa', 'zabezpieczeń'], [dirname(GUARDED), defender, 'odmowa', 'zabezpieczeń']] as const) {
  609 |         set('HKLM', system, name, text(computer))
  610 |         set('HKCU', 'Environment', name, text(account))
  611 |         await refused('startup.set', { target: p.id, state: 'off', ...(code === 'odmowa' && { ack: true }) }, code, word)
  612 |         expect(switchOf(p)).toBe('-')
  613 |       }
  614 |     }
  615 |   } finally {
  616 |     set('HKLM', system, name, '-')
  617 |     set('HKCU', 'Environment', name, '-')
  618 |     makeEntries()
  619 |   }
  620 | })
  621 | 
  622 | // ------------------------------------------------------------------ refusals
  623 | 
  624 | test('odmowy: złe argumenty, cudze miejsca, lista chroniona', async () => {
  625 |   makeEntries()
  626 |   const start = 'startup.set'
  627 |   for (const id of ['', 'run-user', 'run-user:', 'inne:RS wpis', 'run-user:RS wpis\0', 'store:a', 'store:..\\..\\x', 'store:Rs.Test_x\\a\\b', 'folder-user:..\\x.lnk', 'folder-user:desktop.ini', 'folder-user:a:b', 'folder-user:..', null, 5, ['run-user:RS wpis']]) await refused(start, { target: id, state: 'off' }, 'argument')
  628 |   for (const state of ['on', '', null, 'OFF']) await refused(start, { target: PLACES[0]!.id, state }, 'argument')
  629 |   await refused(start, { target: 'run-user:nie ma takiego', state: 'off' }, 'brak')
  630 |   await refused(start, { target: 'folder-user:nie ma.lnk', state: 'off' }, 'brak')
  631 |   for (const id of ['', 'task:', 'task:RS', 'task:\\', 'task:\\Microsoft\\..\\x', 'task:\\a/b', 'task:\\\\a', 'service:x', null]) await refused('task.set', { target: id, enabled: false }, 'argument')
  632 |   await refused('task.set', { target: 'task:\\nie ma', enabled: false }, 'brak')
  633 |   for (const enabled of [true, 'false', 0, null, undefined]) await refused('task.set', { target: `task:${makeTask('cel', PROGRAM)}`, enabled }, 'argument')
  634 |   for (const id of ['', 'service:', 'service:a\\b', 'service:..\\x', 'task:\\x', null]) await refused('service.set', { target: id, start: 'manual' }, 'argument')
  635 |   await refused('service.set', { target: 'service:NieMaTakiej', start: 'manual' }, 'brak')
  636 |   for (const s of ['auto', 'disabled', '', null]) await refused('service.set', { target: 'service:Spooler', start: s }, 'argument')
  637 |   for (const changeId of ['', '..\\..\\config', 'f'.repeat(31), null, 5]) await refused('change.undo', { changeId }, 'argument')
  638 |   await refused('change.undo', { changeId: 'f'.repeat(32) }, 'brak')
  639 | 
  640 |   await refused('service.set', { target: 'service:Tcpip', start: 'manual' }, 'odmowa', 'sterownik')
  641 |   await refused('service.set', { target: `service:${TEST.service}`, start: 'manual' }, 'odmowa')
  642 |   await refused('service.set', { target: 'service:WinDefend', start: 'manual', ack: true }, 'odmowa', 'zabezpieczeń')
  643 |   await refused('service.set', { target: 'service:Spooler', start: 'manual', ack: true }, 'odmowa', 'czeka na zatwierdzenie')
  644 |   await refused('service.set', { target: 'service:Dhcp', start: 'manual', ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  645 | 
  646 |   // A protected program: the sentence first, the change only after it was read.
  647 |   const p = PLACES[0]!
  648 |   for (const cmd of [`"${GUARDED}" /x`, `"${HERE}\\Tailscale\\nie ma.exe" /x`, `cmd.exe /c "${GUARDED}"`]) {
  649 |     set(p.hive, p.run!, p.name, text(cmd))
  650 |     await refused(start, { target: p.id, state: 'off' }, 'ostrzezenie', 'Tailscale')
```