# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> opóźniony program włączony gdzie indziej: własne zadanie znika przy „Cofnij” i przy następnej zmianie
- Location: tests\windows\system-zmiany.spec.ts:411:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 1

  Object {
    "at": 1798485855553,
    "delayMinutes": 2,
    "id": "0ee554d3043745eeaf2b05b890454c25",
    "name": "RS program testowy",
-   "state": "active",
+   "state": "changed-elsewhere",
    "summary": "Program „RS program testowy” uruchamia się 2 min po zalogowaniu zamiast od razu.",
    "target": "run-user:RS wpis",
-   "trouble": StringMatching /^Ten program włączono z powrotem .*jeszcze raz.*\.$/,
    "what": "startup",
  }
```

# Test source

```ts
  318 |     '<Settings><Hidden>false</Hidden></Settings>',
  319 |     '<Settings><Priority>4</Priority><Enabled>true</Enabled><RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable></Settings>'
  320 |   ]
  321 |   for (const [i, s] of settings.entries()) {
  322 |     for (const already of [false, true]) {
  323 |       const path = makeTask(`zadanie ${i}`, PROGRAM, s), id = `task:${path}`
  324 |       if (already) settled(path)
  325 |       const before = readFileSync(taskFile(path), 'utf16le'), rights = raw('task-rights', path)
  326 |       const c = await done('task.set', { target: id, enabled: false })
  327 |       expect(c).toMatchObject({ what: 'task', target: id, name: `zadanie ${i}`, state: 'active', delayMinutes: null })
  328 |       expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: false })
  329 |       await done('change.undo', { changeId: c.id })
  330 |       expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: true })
  331 |       expect(raw('task-rights', path)).toBe(rights)
  332 |       const after = readFileSync(taskFile(path), 'utf16le')
  333 |       if (already) {
  334 |         expect(after).toBe(before)
  335 |         continue
  336 |       }
  337 |       // Windows switches a task by writing its definition anew: the account as a number, what was left out by its name.
  338 |       const left = ['Settings/DisallowStartIfOnBatteries=true', 'Settings/StopIfGoingOnBatteries=true', 'Settings/MultipleInstancesPolicy=IgnoreNew', 'Settings/IdleSettings/StopOnIdleEnd=true', 'Settings/IdleSettings/RestartOnIdle=false', 'Settings/Enabled=true', 'Settings/Hidden=false', 'Principals/Principal/RunLevel=LeastPrivilege']
  339 |       const said = (xml: string): string[] => leaves(xml).filter((l) => !left.includes(l) && !l.startsWith('Principals/Principal/UserId='))
  340 |       expect(said(after)).toEqual(said(before))
  341 |       expect(said(after).length).toBeGreaterThan(3)
  342 |       expect(after).toContain(`<UserId>${me}</UserId>`)
  343 |       // The very words Windows' own „Wyłącz” and „Włącz” leave.
  344 |       expect(after).toBe(readFileSync(taskFile(settled(makeTask(`zadanie ${i}`, PROGRAM, s))), 'utf16le'))
  345 |     }
  346 |   }
  347 | })
  348 | 
  349 | test('usługa: start zmieniony w Windowsie i w rejestrze, przywrócony co do bajtu', async () => {
  350 |   const cases: [string, string, string, string, string][] = [
  351 |     ['RsZmianyAuto', '-', 'manual', 'DEMAND_START', 'AUTO_START'],
  352 |     ['RsZmianyAuto', '-', 'delayed', 'AUTO_START (DELAYED)', 'AUTO_START'],
  353 |     ['RsZmianyZero', '4:00000000', 'delayed', 'AUTO_START (DELAYED)', 'AUTO_START'],
  354 |     ['RsZmianyPozno', '4:01000000', 'manual', 'DEMAND_START', 'AUTO_START (DELAYED)']
  355 |   ]
  356 |   for (const [name, delayed, start, during, after] of cases) {
  357 |     const id = makeService(name, PROGRAM, name === 'RsZmianyPozno' ? 'delayed-auto' : 'auto', delayed)
  358 |     const before = raw('dump', 'HKLM', `${SERVICES}\\${name}`)
  359 |     const c = await done('service.set', { target: id, start })
  360 |     expect(c).toMatchObject({ what: 'service', target: id, name: `RS usługa ${name}`, state: 'active', delayMinutes: null })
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
> 418 |   expect(await told(c.id)).toEqual({ ...c, trouble: expect.stringMatching(/^Ten program włączono z powrotem .*jeszcze raz.*\.$/) as unknown })
      |                            ^ Error: expect(received).toEqual(expected) // deep equality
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
  461 |     expect(await told(late.id)).toEqual({ ...late, trouble: expect.stringMatching(/zadania „[^”]*” [\s\S]*\.$/) as unknown })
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
```