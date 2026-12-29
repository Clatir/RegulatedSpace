# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> krótka nazwa pliku w usłudze, autostarcie i zadaniu to nadal program chroniony
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:427:1

# Error details

```
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe wait

expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 1

  Object {
    "program": "C:\\Windows\\System32\\cmd.exe",
-   "protected": Object {
-     "id": "tailscale",
-   },
+   "protected": null,
  }
```

```
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe wait

expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 1

  Object {
    "program": "C:\\Windows\\System32\\cmd.exe",
-   "protected": Object {
-     "id": "tailscale",
-   },
+   "protected": null,
  }
```

```
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe wait

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "ostrzezenie",
+   "code": "odmowa-test",
    "ok": false,
  }
```

```
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe wait

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "ostrzezenie",
+   "code": "odmowa-test",
    "ok": false,
  }
```

# Test source

```ts
  343 |       await dropServices()
  344 |       if (program !== BUILT) {
  345 |         mkdirSync(program.slice(0, program.lastIndexOf('\\')), { recursive: true })
  346 |         copyFileSync(RAW, program)
  347 |       }
  348 |       const id = makeService('RsWylA', program, 'auto'), running = program !== BUILT
  349 |       if (running) await begin('RsWylA')
  350 |       expect(await listed(id), program).toMatchObject({ windows: true, changeable: 'nie', why: expect.stringContaining('spoza sprawdzonej listy') as unknown })
  351 |       await refused('service.stop', { target: id, ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  352 |       await refused('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  353 |       expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', running])
  354 |     }
  355 |   } finally {
  356 |     await dropServices()
  357 |     for (const d of folders) rmSync(d, { recursive: true, force: true })
  358 |   }
  359 | 
  360 |   // The real ones of this machine, read by Windows' own tools.
  361 |   const outside = ((await agent.ask('services.list')).entries as ServiceEntry[]).filter((s) => s.program && !s.program.toLowerCase().startsWith('c:\\windows\\'))
  362 |   writeFileSync(`${HERE}\\pliki.json`, JSON.stringify(outside.map((s) => s.program)))
  363 |   const versions = JSON.parse(ps(`ConvertTo-Json -Compress @(Get-Content '${HERE}\\pliki.json' -Raw -Encoding UTF8 | ConvertFrom-Json | % { $_ } | % { $v = (Get-Item -LiteralPath $_).VersionInfo; "$($v.CompanyName)|$($v.FileVersion)" })`)) as string[]
  364 |   expect(versions.length).toBe(outside.length)
  365 |   const ofMicrosoft = outside.map((s, i) => ({ ...s, says: versions[i]! })).filter((s) => s.says.startsWith('Microsoft'))
  366 |   console.log(ofMicrosoft.map((s) => `${s.windows ? 'Windows' : 'program'} ${s.changeable} ${s.key}: ${s.program} [${s.says}]`).join('\n'))
  367 |   for (const s of ofMicrosoft) expect(s.windows, `${s.key} ${s.program}`).toBe(/WinBuild/i.test(s.says) || /^c:\\program files( \(x86\))?\\windows /i.test(s.program!))
  368 | })
  369 | 
  370 | test('autostart i zadania: nieodczytany wydawca wstrzymuje zmianę, a brak pliku i aplikacja ze Sklepu nie', async () => {
  371 |   const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', target = 'run-user:RS wyłączanie', alias = `${HERE}\\WindowsApps\\rs sklep.exe`
  372 |   const entry = async (): Promise<StartupEntry> => ((await agent.ask('startup.list')).entries as StartupEntry[]).find((e) => e.id === target)!
  373 |   const starts = (program: string): string => raw('set', 'HKCU', RUN, 'RS wyłączanie', `1:${Buffer.from(`"${program}"\0`, 'utf16le').toString('hex')}`)
  374 |   const task = async (program: string): Promise<TaskEntry> => {
  375 |     ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'wydawca' -Action (New-ScheduledTaskAction -Execute '${program}') -Force | Out-Null`)
  376 |     return ((await agent.ask('tasks.list')).entries as TaskEntry[]).find((t) => t.path === `${TASKS}\\wydawca`)!
  377 |   }
  378 |   mkdirSync(`${HERE}\\WindowsApps`, { recursive: true })
  379 |   rmSync(alias, { force: true })
  380 |   raw('alias', alias)
  381 |   try {
  382 |     starts(HEIMDAL)
  383 |     expect(await entry()).toMatchObject({ program: HEIMDAL, protected: { id: 'zabezpieczenia' } })
  384 |     await refused('startup.set', { target, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  385 |     await held(HEIMDAL, async () => {
  386 |       expect(await entry()).toMatchObject({ protected: { id: 'nie-wiadomo', warning: expect.stringContaining(UNKNOWN) as unknown } })
  387 |       await refused('startup.set', { target, state: 'off', ack: true }, 'zajete', UNKNOWN)
  388 |       await refused('startup.set', { target, state: 'delay', minutes: 2, ack: true }, 'zajete', UNKNOWN)
  389 |     })
  390 |     for (const program of [PROGRAM, alias, `${HERE}\\nie ma takiego.exe`]) {
  391 |       starts(program)
  392 |       expect(await entry(), program).toMatchObject({ protected: null })
  393 |       await done('change.undo', { changeId: (await done('startup.set', { target, state: 'off' })).id })
  394 |     }
  395 | 
  396 |     // Open for writing in another program: Windows then gives no version, which is not the same as a program that has none.
  397 |     starts(HEIMDAL)
  398 |     await held(HEIMDAL, async () => {
  399 |       expect(await entry()).toMatchObject({ publisher: null, protected: { id: 'nie-wiadomo' } })
  400 |       await refused('startup.set', { target, state: 'off', ack: true }, 'zajete', UNKNOWN)
  401 |     }, 'pisze')
  402 |     // What is no program at all has no maker to look for.
  403 |     const script = `${HERE}\\rs polecenie.cmd`
  404 |     writeFileSync(script, '@exit')
  405 |     starts(script)
  406 |     await held(script, async () => {
  407 |       expect(await entry()).toMatchObject({ program: script, protected: null })
  408 |       await done('change.undo', { changeId: (await done('startup.set', { target, state: 'off' })).id })
  409 |     }, 'pisze')
  410 | 
  411 |     expect(await task(HEIMDAL)).toMatchObject({ protected: { id: 'zabezpieczenia' } })
  412 |     const t = `task:${TASKS}\\wydawca`
  413 |     await refused('task.set', { target: t, enabled: false, ack: true }, 'odmowa', 'zabezpieczeń')
  414 |     await held(HEIMDAL, async () => {
  415 |       expect(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((x) => x.id === t)).toMatchObject({ protected: { id: 'nie-wiadomo' } })
  416 |       await refused('task.set', { target: t, enabled: false, ack: true }, 'zajete', UNKNOWN)
  417 |     })
  418 |     expect(await task(PROGRAM)).toMatchObject({ protected: null })
  419 |     await done('change.undo', { changeId: (await done('task.set', { target: t, enabled: false })).id })
  420 |   } finally {
  421 |     raw('set', 'HKCU', RUN, 'RS wyłączanie', '-')
  422 |     raw('tasks-drop', TASKS)
  423 |     rmSync(alias, { force: true })
  424 |   }
  425 | })
  426 | 
  427 | test('krótka nazwa pliku w usłudze, autostarcie i zadaniu to nadal program chroniony', async () => {
  428 |   await dropServices()
  429 |   const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', target = 'run-user:RS krótka', t = `task:${TASKS}\\krotka`
  430 |   const short = shortOf(GUARDED), cmd = 'C:\\Windows\\System32\\cmd.exe', guarded = { protected: { id: 'tailscale' } }
  431 |   const id = makeService('RsWylA', short, 'demand')
  432 |   try {
  433 |     expect.soft(await listed(id)).toMatchObject({ program: GUARDED, ...guarded })
  434 |     // By itself, and through another program.
  435 |     for (const [program, args] of [[short, ''], [cmd, `/c ${short} wait`]] as const) {
  436 |       raw('set', 'HKCU', RUN, 'RS krótka', `1:${Buffer.from(`"${program}" ${args}\0`, 'utf16le').toString('hex')}`)
  437 |       ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'krotka' -Action (New-ScheduledTaskAction -Execute '${program}'${args && ` -Argument '${args}'`}) -Force | Out-Null`)
  438 |       const file = args ? cmd : GUARDED
  439 |       expect.soft(((await agent.ask('startup.list')).entries as StartupEntry[]).find((e) => e.id === target), args).toMatchObject({ program: file, ...guarded })
  440 |       expect.soft(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((e) => e.id === t), args).toMatchObject({ program: file, ...guarded })
  441 |       // The service reads all of it again.
  442 |       expect.soft(await ask('startup.set', { target, state: 'off' }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
> 443 |       expect.soft(await ask('task.set', { target: t, enabled: false }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
      |                                                                               ^ Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe wait
  444 |     }
  445 |     expect.soft(await ask('service.set', { target: id, start: 'disabled', stopNow: true })).toMatchObject({ ok: false, code: 'ostrzezenie' })
  446 |   } finally {
  447 |     raw('set', 'HKCU', RUN, 'RS krótka', '-')
  448 |     raw('tasks-drop', TASKS)
  449 |     await dropServices()
  450 |   }
  451 | })
  452 | 
  453 | // ------------------------------------------------------------------ processes
  454 | 
  455 | const rows = async (): Promise<ProcessRow[]> => {
  456 |   const r = await agent.ask('processes.sample', { ms: 500 })
  457 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  458 |   return r.rows as ProcessRow[]
  459 | }
  460 | async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  461 |   let found: ProcessRow | undefined
  462 |   await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  463 |   return found!
  464 | }
  465 | function alive(pid: number): boolean {
  466 |   try {
  467 |     return process.kill(pid, 0)
  468 |   } catch (e) {
  469 |     return (e as NodeJS.ErrnoException).code === 'EPERM'
  470 |   }
  471 | }
  472 | async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  473 |   const { pid } = spawn(file, args, { stdio: 'ignore' })
  474 |   return rowOf((r) => r.pid === pid && r.windows === 2)
  475 | }
  476 | const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })
  477 | 
  478 | test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
  479 |   dropPrograms()
  480 |   const row = await openWindows(WINDOWS)
  481 |   expect(row).toMatchObject({ program: WINDOWS, born: expect.stringMatching(/^\d{18}$/) as unknown, endable: 'tak', why: null, protected: null, service: null, windows: 2 })
  482 |   // An old number with another birth is another process.
  483 |   for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
  484 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
  485 |     await refused('process.ticket', { pid: row.pid, born }, 'brak')
  486 |   }
  487 |   expect(alive(row.pid)).toBe(true)
  488 |   const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  489 |   expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  490 |   expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  491 |   expect(alive(row.pid)).toBe(false)
  492 |   for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, at(row)), 'brak')
  493 | 
  494 |   no(await agent.ask('process.close', at(below[0]!)), 'brak', 'nie ma teraz okna')
  495 |   expect(await agent.ask('process.kill', at(below[0]!))).toMatchObject({ ok: true })
  496 |   expect(alive(below[0]!.pid)).toBe(false)
  497 | 
  498 |   const stays = await openWindows(WINDOWS, 'nie')
  499 |   expect(await agent.ask('process.close', at(stays))).toMatchObject({ ok: true, closed: false })
  500 |   expect(alive(stays.pid)).toBe(true)
  501 |   const child = (await rows()).find((r) => r.program === WINDOWS && r.pid !== stays.pid)!
  502 |   expect(await agent.ask('process.kill', at(stays))).toMatchObject({ ok: true })
  503 |   expect([alive(stays.pid), alive(child.pid)]).toEqual([false, true])
  504 |   dropPrograms()
  505 | })
  506 | 
  507 | test('program Windowsa uruchomiony przez użytkownika można zakończyć', async () => {
  508 |   for (const [file, args] of [['powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600']], ['C:\\Windows\\System32\\wscript.exe', ['//B', `${HERE}\\czekaj.vbs`]]] as const) {
  509 |     writeFileSync(`${HERE}\\czekaj.vbs`, 'WScript.Sleep 600000')
  510 |     const child = spawn(file, args, { stdio: 'ignore' })
  511 |     const row = await rowOf((r) => r.pid === child.pid)
  512 |     expect(row).toMatchObject({ endable: 'tak', why: null })
  513 |     expect(row.program!.toLowerCase()).toContain('c:\\windows\\')
  514 |     expect(await agent.ask('process.kill', at(row))).toMatchObject({ ok: true })
  515 |     expect(alive(row.pid)).toBe(false)
  516 |   }
  517 | })
  518 | 
  519 | test('program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza', async () => {
  520 |   dropPrograms()
  521 |   const row = await openWindows(GUARDED_WINDOWS)
  522 |   expect(row).toMatchObject({ endable: 'nie', protected: { id: 'tailscale' }, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
  523 |   no(await agent.ask('process.kill', at(row)), 'odmowa', 'poprosić o zamknięcie')
  524 |   await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  525 |   no(await agent.ask('process.close', at(row)), 'ostrzezenie', 'Tailscale')
  526 |   no(await agent.ask('process.close', { ...at(row), ack: 'true' }), 'ostrzezenie')
  527 |   expect(alive(row.pid)).toBe(true)
  528 |   expect(await agent.ask('process.close', { ...at(row), ack: true })).toMatchObject({ ok: true, closed: true })
  529 | 
  530 |   const never = async (r: ProcessRow, code: string, word: string): Promise<void> => {
  531 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(r), ack: true }), code, word)
  532 |     await refused('process.ticket', at(r), code, word)
  533 |     expect(alive(r.pid)).toBe(true)
  534 |   }
  535 |   for (const program of [SECURITY, HEIMDAL]) {
  536 |     const { pid } = spawn(program, ['wait'], { stdio: 'ignore' })
  537 |     const theirs = await rowOf((r) => r.pid === pid)
  538 |     expect(theirs).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
  539 |     await never(theirs, 'odmowa', 'zabezpieczeń')
  540 |   }
  541 |   // Started while nobody can read its file; once it can be read, it is an ordinary program again.
  542 |   const { pid } = spawn(PROGRAM, ['wait'], { stdio: 'ignore' })
  543 |   await held(PROGRAM, async () => {
```