# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> klucz przełączników zamknięty przed kontem: zmiana zostaje w mocy z powodem, inne działają
- Location: tests\windows\system-zmiany.spec.ts:565:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 1

  Object {
    "at": 1798488437587,
    "delayMinutes": null,
    "id": "92c4c08089364f9ebb3a44c5ceee0633",
    "name": "RS program testowy",
-   "state": "active",
+   "state": "changed-elsewhere",
    "summary": "Program „RS program testowy” nie uruchamia się już razem z Windowsem.",
    "target": "run-user:RS wpis",
-   "trouble": StringContaining "nie pozwala otworzyć",
    "what": "startup",
  }
```

# Test source

```ts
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
  536 | /** Another change can be made, listed and undone. */
  537 | async function othersWork(): Promise<void> {
  538 |   const c = await done('startup.set', { target: PLACES[1]!.id, state: 'off' })
  539 |   expect(await told(c.id)).toEqual(c)
  540 |   expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  541 | }
  542 | 
  543 | test('zadanie, którego Windows nie umie odczytać: inne zmiany działają, a stan tej nie jest zapisywany', async () => {
  544 |   makeEntries()
  545 |   const p = PLACES[0]!, other = PLACES[1]!
  546 |   const before = await done('startup.set', { target: other.id, state: 'off' })
  547 |   const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  548 |   const left = switchOf(p), spoiled = `${TEST.data}\\zadania-nieczytelne`
  549 |   writeFileSync(spoiled, '')
  550 |   try {
  551 |     expect(await told(late.id)).toEqual({ ...late, trouble: expect.stringMatching(/zadania „[^”]*” [\s\S]*\.$/) as unknown })
  552 |     expect(await told(before.id)).toEqual(before)
  553 |     await refused('change.undo', { changeId: late.id }, 'zmienione', 'zadania „')
  554 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'zadania „')
  555 |     expect(switchOf(p)).toBe(left)
  556 |     await done('change.undo', { changeId: before.id })
  557 |     await othersWork()
  558 |   } finally {
  559 |     rmSync(spoiled)
  560 |   }
  561 |   expect(await told(late.id)).toEqual(late)
  562 |   await done('change.undo', { changeId: late.id })
  563 | })
  564 | 
  565 | test('klucz przełączników zamknięty przed kontem: zmiana zostaje w mocy z powodem, inne działają', async () => {
  566 |   makeEntries()
  567 |   const p = PLACES[0]!
  568 |   const off = await done('startup.set', { target: p.id, state: 'off' })
  569 |   raw('key-deny', 'HKCU', p.switches, 'on')
  570 |   try {
> 571 |     expect(await told(off.id)).toEqual({ ...off, trouble: expect.stringContaining('nie pozwala otworzyć') as unknown })
      |                                ^ Error: expect(received).toEqual(expected) // deep equality
  572 |     await refused('change.undo', { changeId: off.id }, 'zmienione', 'nie pozwala otworzyć')
  573 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'nie pozwala otworzyć')
  574 |     await othersWork()
  575 |   } finally {
  576 |     raw('key-deny', 'HKCU', p.switches, 'off')
  577 |   }
  578 |   expect(await told(off.id)).toEqual(off)
  579 |   await done('change.undo', { changeId: off.id })
  580 |   expect(switchOf(p)).toBe('-')
  581 | })
  582 | 
  583 | test('zajęty plik: skrót wstrzymywany przez inny program i wpis dziennika czytany przez antywirusa', async () => {
  584 |   makeEntries()
  585 |   const p = PLACES[3]!, second = Agent.open('helper-test')
  586 |   const holder = await holding('oplock', p.file!)
  587 |   try {
  588 |     const change = ask('startup.set', { target: p.id, state: 'off' })
  589 |     expect(await second.ask('svc', { call: { cmd: 'changes.list' } }, 10_000)).toMatchObject({ ok: true })
  590 |     const r = await change
  591 |     expect(r).toMatchObject({ ok: false, code: 'zajete' })
  592 |     expect(r.error).toContain(p.name)
  593 |   } finally {
  594 |     holder.kill()
  595 |     await second.close()
  596 |   }
  597 |   const c = await done('startup.set', { target: p.id, state: 'off' })
  598 |   await holding('hold', `${JOURNAL}\\${c.id}.json`, '1000')
  599 |   expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  600 | })
  601 | 
  602 | test('zmienna w poleceniu wspólnego wpisu: straż ocenia je z ustawień komputera i z ustawień konta', async () => {
  603 |   const name = 'RS_ZMIANY_X', system = 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
  604 |   const [plain, defender, sly] = [`${HERE}\\zwykly`, `${HERE}\\Windows Defender`, `${HERE}\\inny.exe`]
  605 |   for (const d of [plain, defender]) mkdirSync(d, { recursive: true })
  606 |   for (const f of [`${plain}\\rs.exe`, `${defender}\\rs.exe`, sly]) copyFileSync(PROGRAM, f)
  607 |   const wpis = PLACES[1]!, skrot = PLACES[4]!
  608 |   try {
  609 |     set(wpis.hive, wpis.run!, wpis.name, text(`%${name}%\\rs.exe /x`, 2))
  610 |     writeFileSync(skrot.file!, shortcutTo(`%${name}%\\rs.exe`))
  611 |     for (const p of [wpis, skrot]) {
  612 |       for (const [computer, account, code, word] of [[dirname(GUARDED), `${sly} `, 'ostrzezenie', 'Tailscale'], [defender, `${sly} `, 'odmowa', 'zabezpieczeń'], [plain, dirname(GUARDED), 'ostrzezenie', 'Tailscale'], [plain, defender, 'odmowa', 'zabezpieczeń'], [dirname(GUARDED), defender, 'odmowa', 'zabezpieczeń']] as const) {
  613 |         set('HKLM', system, name, text(computer))
  614 |         set('HKCU', 'Environment', name, text(account))
  615 |         await refused('startup.set', { target: p.id, state: 'off', ...(code === 'odmowa' && { ack: true }) }, code, word)
  616 |         expect(switchOf(p)).toBe('-')
  617 |       }
  618 |     }
  619 |   } finally {
  620 |     set('HKLM', system, name, '-')
  621 |     set('HKCU', 'Environment', name, '-')
  622 |     makeEntries()
  623 |   }
  624 | })
  625 | 
  626 | // ------------------------------------------------------------------ refusals
  627 | 
  628 | test('odmowy: złe argumenty, cudze miejsca, lista chroniona', async () => {
  629 |   makeEntries()
  630 |   const start = 'startup.set'
  631 |   for (const id of ['', 'run-user', 'run-user:', 'inne:RS wpis', 'run-user:RS wpis\0', 'store:a', 'store:..\\..\\x', 'store:Rs.Test_x\\a\\b', 'folder-user:..\\x.lnk', 'folder-user:desktop.ini', 'folder-user:a:b', 'folder-user:..', null, 5, ['run-user:RS wpis']]) await refused(start, { target: id, state: 'off' }, 'argument')
  632 |   for (const state of ['on', '', null, 'OFF']) await refused(start, { target: PLACES[0]!.id, state }, 'argument')
  633 |   await refused(start, { target: 'run-user:nie ma takiego', state: 'off' }, 'brak')
  634 |   await refused(start, { target: 'folder-user:nie ma.lnk', state: 'off' }, 'brak')
  635 |   for (const id of ['', 'task:', 'task:RS', 'task:\\', 'task:\\Microsoft\\..\\x', 'task:\\a/b', 'task:\\\\a', 'service:x', null]) await refused('task.set', { target: id, enabled: false }, 'argument')
  636 |   await refused('task.set', { target: 'task:\\nie ma', enabled: false }, 'brak')
  637 |   for (const enabled of [true, 'false', 0, null, undefined]) await refused('task.set', { target: `task:${makeTask('cel', PROGRAM)}`, enabled }, 'argument')
  638 |   for (const id of ['', 'service:', 'service:a\\b', 'service:..\\x', 'task:\\x', null]) await refused('service.set', { target: id, start: 'manual' }, 'argument')
  639 |   await refused('service.set', { target: 'service:NieMaTakiej', start: 'manual' }, 'brak')
  640 |   for (const s of ['auto', 'disabled', '', null]) await refused('service.set', { target: 'service:Spooler', start: s }, 'argument')
  641 |   for (const changeId of ['', '..\\..\\config', 'f'.repeat(31), null, 5]) await refused('change.undo', { changeId }, 'argument')
  642 |   await refused('change.undo', { changeId: 'f'.repeat(32) }, 'brak')
  643 | 
  644 |   await refused('service.set', { target: 'service:Tcpip', start: 'manual' }, 'odmowa', 'sterownik')
  645 |   await refused('service.set', { target: `service:${TEST.service}`, start: 'manual' }, 'odmowa')
  646 |   await refused('service.set', { target: 'service:WinDefend', start: 'manual', ack: true }, 'odmowa', 'zabezpieczeń')
  647 |   await refused('service.set', { target: 'service:Spooler', start: 'manual', ack: true }, 'odmowa', 'czeka na zatwierdzenie')
  648 |   await refused('service.set', { target: 'service:Dhcp', start: 'manual', ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  649 | 
  650 |   // A protected program: the sentence first, the change only after it was read.
  651 |   const p = PLACES[0]!
  652 |   for (const cmd of [`"${GUARDED}" /x`, `"${HERE}\\Tailscale\\nie ma.exe" /x`, `cmd.exe /c "${GUARDED}"`]) {
  653 |     set(p.hive, p.run!, p.name, text(cmd))
  654 |     await refused(start, { target: p.id, state: 'off' }, 'ostrzezenie', 'Tailscale')
  655 |     await refused(start, { target: p.id, state: 'off', ack: 'true' }, 'ostrzezenie')
  656 |   }
  657 |   set(p.hive, p.run!, p.name, text(`"${GUARDED}"`))
  658 |   const c = await done(start, { target: p.id, state: 'off', ack: true })
  659 |   await done('change.undo', { changeId: c.id })
  660 |   set(p.hive, p.run!, p.name, text('"C:\\Program Files\\Windows Defender\\nie ma.exe"'))
  661 |   await refused(start, { target: p.id, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  662 |   const guarded = `task:${makeTask('strzezone', GUARDED)}`
  663 |   await refused('task.set', { target: guarded, enabled: false }, 'ostrzezenie', 'Tailscale')
  664 |   const t = await done('task.set', { target: guarded, enabled: false, ack: true })
  665 |   await done('change.undo', { changeId: t.id })
  666 | 
  667 |   // Switched off by somebody else: only they switch it on, and there is nothing to take off.
  668 |   makeEntries()
  669 |   set(p.hive, p.switches, p.name, '3:030000000102030405060708')
  670 |   await refused(start, { target: p.id, state: 'off' }, 'odmowa', 'Menedżerze zadań')
  671 |   await refused('task.set', { target: `task:${makeTask('cel', PROGRAM, '<Settings><Enabled>false</Enabled></Settings>')}`, enabled: false }, 'odmowa', 'już wyłączone')
```