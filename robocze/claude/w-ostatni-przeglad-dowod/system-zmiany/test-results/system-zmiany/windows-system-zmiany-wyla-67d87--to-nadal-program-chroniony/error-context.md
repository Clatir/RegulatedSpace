# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> krótka nazwa pliku w usłudze, autostarcie i zadaniu to nadal program chroniony
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:427:1

# Error details

```
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe,Start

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe,Start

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe,Start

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe,Start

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\nie-ma.exe wait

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\nie-ma.exe wait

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\nie-ma.exe wait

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
Error: /c C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\nie-ma.exe wait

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
Error: /c C:\Windows;C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe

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
Error: /c C:\Windows;C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe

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
Error: /c C:\Windows;C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe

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
Error: /c C:\Windows;C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe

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
  435 |     // The last ones: more behind the name of the file, a file that is gone, a second path in one word.
  436 |     const gone = short.replace(/[^\\]+$/, 'nie-ma.exe')
  437 |     for (const [program, args] of [[short, ''], [cmd, `/c ${short} wait`], [cmd, `/c ${short},Start`], [cmd, `/c ${gone} wait`], [cmd, `/c C:\\Windows;${short}`]] as const) {
  438 |       raw('set', 'HKCU', RUN, 'RS krótka', `1:${Buffer.from(`"${program}" ${args}\0`, 'utf16le').toString('hex')}`)
  439 |       ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'krotka' -Action (New-ScheduledTaskAction -Execute '${program}'${args && ` -Argument '${args}'`}) -Force | Out-Null`)
  440 |       const file = args ? cmd : GUARDED
  441 |       expect.soft(((await agent.ask('startup.list')).entries as StartupEntry[]).find((e) => e.id === target), args).toMatchObject({ program: file, ...guarded })
  442 |       expect.soft(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((e) => e.id === t), args).toMatchObject({ program: file, ...guarded })
  443 |       // The service reads all of it again.
  444 |       expect.soft(await ask('startup.set', { target, state: 'off' }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
> 445 |       expect.soft(await ask('task.set', { target: t, enabled: false }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
      |                                                                               ^ Error: /c C:\Windows;C:\rs-test\miejsce\WYLACZ~1\TAILSC~1\rs.exe
  446 |     }
  447 |     expect.soft(await ask('service.set', { target: id, start: 'disabled', stopNow: true })).toMatchObject({ ok: false, code: 'ostrzezenie' })
  448 |   } finally {
  449 |     raw('set', 'HKCU', RUN, 'RS krótka', '-')
  450 |     raw('tasks-drop', TASKS)
  451 |     await dropServices()
  452 |   }
  453 | })
  454 | 
  455 | test('krótka nazwa na drodze do sieci: usługa nie szuka jej, bo przedstawiłaby się tam kontem komputera', async () => {
  456 |   // Addresses for documentation, where nobody answers: whoever asks there waits. Two, because Windows remembers a silent one.
  457 |   const far = '\\\\192.0.2.1\\dane', link = `${HERE}\\siec`, t = `task:${TASKS}\\daleko`
  458 |   expect(run('cmd.exe', ['/c', 'mklink', '/D', link, '\\\\198.51.100.1\\dane'])).toMatchObject({ code: 0 })
  459 |   try {
  460 |     for (const [file, args] of [[`${far}\\RSDANE~1\\rs.exe`, ''], [`${link}\\RSDANE~1\\rs.exe`, ''], [PROGRAM, `wait ${link}\\RSDANE~1\\rs.exe`]] as const) {
  461 |       ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'daleko' -Action (New-ScheduledTaskAction -Execute '${file}'${args && ` -Argument '${args}'`}) -Force | Out-Null`)
  462 |       const from = Date.now()
  463 |       const r = await ask('task.set', { target: t, enabled: false }), ms = Date.now() - from
  464 |       console.log(`${file} ${args}: ${ms} ms`)
  465 |       // Of a file nobody looked for the test build cannot know that it is one of the test.
  466 |       expect.soft(r, file).toMatchObject(args ? { ok: true } : { ok: false, code: 'ostrzezenie', error: expect.stringContaining('nie wiadomo, czy to zabezpieczenia') as unknown })
  467 |       expect.soft(ms, `${file} ${args}`).toBeLessThan(5000)
  468 |       if (!args) expect.soft(await ask('task.set', { target: t, enabled: false, ack: true }), file).toMatchObject({ ok: false, code: 'odmowa-test' })
  469 |       if (r.change) await done('change.undo', { changeId: r.change.id })
  470 |     }
  471 |   } finally {
  472 |     raw('tasks-drop', TASKS)
  473 |     run('cmd.exe', ['/c', 'rmdir', link])
  474 |   }
  475 | })
  476 | 
  477 | test('wspólny autostart i usługa za dowiązaniem do sieci: usługa tam nie zagląda i mówi, że nie wie', async () => {
  478 |   await dropServices()
  479 |   const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', NAME = 'RS daleko', image = 'D:\\rs-wylaczanie-refs.vhdx'
  480 |   const diskpart = (...lines: string[]): void => {
  481 |     writeFileSync(`${HERE}\\diskpart.txt`, lines.join('\r\n'))
  482 |     const r = run('diskpart.exe', ['/s', `${HERE}\\diskpart.txt`])
  483 |     if (r.code !== 0) throw new Error(r.out)
  484 |   }
  485 |   // Each its own address: Windows remembers one that is silent. The disk with ReFS is one whose links this program does not read itself.
  486 |   const links = [[`${HERE}\\daleko-a`, '203.0.113.1'], [`${HERE}\\daleko-b`, '203.0.113.2'], ['Y:\\daleko', '203.0.113.3'], [`${HERE}\\daleko-c`, '203.0.113.4']] as const
  487 |   const shortcut = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\RS daleko.lnk'
  488 |   diskpart(`create vdisk file=${image} maximum=10000 type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', 'format fs=refs quick label=RSWYL', 'assign letter=Y')
  489 |   const timed = async (what: string, args: Record<string, unknown>): Promise<Line> => {
  490 |     const from = Date.now(), r = await ask(what, args), ms = Date.now() - from
  491 |     console.log(`${what} ${JSON.stringify(args)}: ${ms} ms`)
  492 |     expect.soft(ms, JSON.stringify(args)).toBeLessThan(5000)
  493 |     return r
  494 |   }
  495 |   try {
  496 |     for (const [link, address] of links) expect(run('cmd.exe', ['/c', 'mklink', '/D', link, `\\\\${address}\\dane`])).toMatchObject({ code: 0 })
  497 |     for (const link of [links[0][0], links[2][0]]) {
  498 |       raw('set', 'HKLM', RUN, NAME, `1:${Buffer.from(`"${link}\\rs.exe" wait\0`, 'utf16le').toString('hex')}`)
  499 |       const args = { target: `run-machine:${NAME}`, state: 'off' }
  500 |       expect.soft(await timed('startup.set', args), link).toMatchObject({ ok: false, code: 'ostrzezenie', error: expect.stringContaining('nie wiadomo, czy to zabezpieczenia') as unknown })
  501 |       expect.soft(await timed('startup.set', { ...args, ack: true }), link).toMatchObject({ ok: false, code: 'odmowa-test' })
  502 |     }
  503 |     // Its program is here, only the folder it starts in is there.
  504 |     ps(`$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${shortcut}'); $s.TargetPath = '${PROGRAM}'; $s.WorkingDirectory = '${links[3][0]}'; $s.Save()`)
  505 |     const off = await timed('startup.set', { target: 'folder-common:RS daleko.lnk', state: 'off' })
  506 |     expect.soft(off).toMatchObject({ ok: true })
  507 |     if (off.change) await done('change.undo', { changeId: (off.change as Change).id })
  508 |     const id = makeService('RsWylA', `${links[1][0]}\\rs.exe`, 'demand')
  509 |     no(await timed('service.set', { target: id, start: 'disabled', stopNow: true }), 'odmowa', 'Nie wiadomo, do jakiego programu')
  510 |   } finally {
  511 |     raw('set', 'HKLM', RUN, NAME, '-')
  512 |     rmSync(shortcut, { force: true })
  513 |     await dropServices()
  514 |     for (const [link] of links) run('cmd.exe', ['/c', 'rmdir', link])
  515 |     diskpart(`select vdisk file=${image}`, 'detach vdisk')
  516 |     rmSync(image, { force: true })
  517 |   }
  518 | })
  519 | 
  520 | // ------------------------------------------------------------------ processes
  521 | 
  522 | const rows = async (): Promise<ProcessRow[]> => {
  523 |   const r = await agent.ask('processes.sample', { ms: 500 })
  524 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  525 |   return r.rows as ProcessRow[]
  526 | }
  527 | async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  528 |   let found: ProcessRow | undefined
  529 |   await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  530 |   return found!
  531 | }
  532 | function alive(pid: number): boolean {
  533 |   try {
  534 |     return process.kill(pid, 0)
  535 |   } catch (e) {
  536 |     return (e as NodeJS.ErrnoException).code === 'EPERM'
  537 |   }
  538 | }
  539 | async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  540 |   const { pid } = spawn(file, args, { stdio: 'ignore' })
  541 |   return rowOf((r) => r.pid === pid && r.windows === 2)
  542 | }
  543 | const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })
  544 | 
  545 | test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
```