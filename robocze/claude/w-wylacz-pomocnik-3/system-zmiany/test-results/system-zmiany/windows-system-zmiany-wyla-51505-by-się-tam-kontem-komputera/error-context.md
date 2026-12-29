# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> krótka nazwa na drodze do sieci: usługa nie szuka jej, bo przedstawiłaby się tam kontem komputera
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:453:1

# Error details

```
Error: \\192.0.2.1\dane\RSDANE~1\rs.exe 

expect(received).toBeLessThan(expected)

Expected: < 5000
Received:   21164
```

# Test source

```ts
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
  443 |       expect.soft(await ask('task.set', { target: t, enabled: false }), args).toMatchObject({ ok: false, code: 'ostrzezenie' })
  444 |     }
  445 |     expect.soft(await ask('service.set', { target: id, start: 'disabled', stopNow: true })).toMatchObject({ ok: false, code: 'ostrzezenie' })
  446 |   } finally {
  447 |     raw('set', 'HKCU', RUN, 'RS krótka', '-')
  448 |     raw('tasks-drop', TASKS)
  449 |     await dropServices()
  450 |   }
  451 | })
  452 | 
  453 | test('krótka nazwa na drodze do sieci: usługa nie szuka jej, bo przedstawiłaby się tam kontem komputera', async () => {
  454 |   // An address for documentation, where nobody answers: whoever asks there waits.
  455 |   const far = '\\\\192.0.2.1\\dane', link = `${HERE}\\siec`, t = `task:${TASKS}\\daleko`
  456 |   expect(run('cmd.exe', ['/c', 'mklink', '/D', link, far])).toMatchObject({ code: 0 })
  457 |   try {
  458 |     for (const [file, args] of [[`${far}\\RSDANE~1\\rs.exe`, ''], [`${link}\\RSDANE~1\\rs.exe`, ''], [PROGRAM, `wait ${link}\\RSDANE~1\\rs.exe`]] as const) {
  459 |       ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'daleko' -Action (New-ScheduledTaskAction -Execute '${file}'${args && ` -Argument '${args}'`}) -Force | Out-Null`)
  460 |       const from = Date.now()
  461 |       const r = await ask('task.set', { target: t, enabled: false }), ms = Date.now() - from
  462 |       console.log(`${file} ${args}: ${ms} ms`)
  463 |       // Of a file nobody looked for the test build cannot know that it is one of the test.
  464 |       expect.soft(r, file).toMatchObject(args ? { ok: true } : { ok: false, code: 'odmowa-test' })
> 465 |       expect.soft(ms, `${file} ${args}`).toBeLessThan(5000)
      |                                          ^ Error: \\192.0.2.1\dane\RSDANE~1\rs.exe 
  466 |       if (r.change) await done('change.undo', { changeId: r.change.id })
  467 |     }
  468 |   } finally {
  469 |     raw('tasks-drop', TASKS)
  470 |     run('cmd.exe', ['/c', 'rmdir', link])
  471 |   }
  472 | })
  473 | 
  474 | // ------------------------------------------------------------------ processes
  475 | 
  476 | const rows = async (): Promise<ProcessRow[]> => {
  477 |   const r = await agent.ask('processes.sample', { ms: 500 })
  478 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  479 |   return r.rows as ProcessRow[]
  480 | }
  481 | async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  482 |   let found: ProcessRow | undefined
  483 |   await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  484 |   return found!
  485 | }
  486 | function alive(pid: number): boolean {
  487 |   try {
  488 |     return process.kill(pid, 0)
  489 |   } catch (e) {
  490 |     return (e as NodeJS.ErrnoException).code === 'EPERM'
  491 |   }
  492 | }
  493 | async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  494 |   const { pid } = spawn(file, args, { stdio: 'ignore' })
  495 |   return rowOf((r) => r.pid === pid && r.windows === 2)
  496 | }
  497 | const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })
  498 | 
  499 | test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
  500 |   dropPrograms()
  501 |   const row = await openWindows(WINDOWS)
  502 |   expect(row).toMatchObject({ program: WINDOWS, born: expect.stringMatching(/^\d{18}$/) as unknown, endable: 'tak', why: null, protected: null, service: null, windows: 2 })
  503 |   // An old number with another birth is another process.
  504 |   for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
  505 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
  506 |     await refused('process.ticket', { pid: row.pid, born }, 'brak')
  507 |   }
  508 |   expect(alive(row.pid)).toBe(true)
  509 |   const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  510 |   expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  511 |   expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  512 |   expect(alive(row.pid)).toBe(false)
  513 |   for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, at(row)), 'brak')
  514 | 
  515 |   no(await agent.ask('process.close', at(below[0]!)), 'brak', 'nie ma teraz okna')
  516 |   expect(await agent.ask('process.kill', at(below[0]!))).toMatchObject({ ok: true })
  517 |   expect(alive(below[0]!.pid)).toBe(false)
  518 | 
  519 |   const stays = await openWindows(WINDOWS, 'nie')
  520 |   expect(await agent.ask('process.close', at(stays))).toMatchObject({ ok: true, closed: false })
  521 |   expect(alive(stays.pid)).toBe(true)
  522 |   const child = (await rows()).find((r) => r.program === WINDOWS && r.pid !== stays.pid)!
  523 |   expect(await agent.ask('process.kill', at(stays))).toMatchObject({ ok: true })
  524 |   expect([alive(stays.pid), alive(child.pid)]).toEqual([false, true])
  525 |   dropPrograms()
  526 | })
  527 | 
  528 | test('program Windowsa uruchomiony przez użytkownika można zakończyć', async () => {
  529 |   for (const [file, args] of [['powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600']], ['C:\\Windows\\System32\\wscript.exe', ['//B', `${HERE}\\czekaj.vbs`]]] as const) {
  530 |     writeFileSync(`${HERE}\\czekaj.vbs`, 'WScript.Sleep 600000')
  531 |     const child = spawn(file, args, { stdio: 'ignore' })
  532 |     const row = await rowOf((r) => r.pid === child.pid)
  533 |     expect(row).toMatchObject({ endable: 'tak', why: null })
  534 |     expect(row.program!.toLowerCase()).toContain('c:\\windows\\')
  535 |     expect(await agent.ask('process.kill', at(row))).toMatchObject({ ok: true })
  536 |     expect(alive(row.pid)).toBe(false)
  537 |   }
  538 | })
  539 | 
  540 | test('program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza', async () => {
  541 |   dropPrograms()
  542 |   const row = await openWindows(GUARDED_WINDOWS)
  543 |   expect(row).toMatchObject({ endable: 'nie', protected: { id: 'tailscale' }, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
  544 |   no(await agent.ask('process.kill', at(row)), 'odmowa', 'poprosić o zamknięcie')
  545 |   await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  546 |   no(await agent.ask('process.close', at(row)), 'ostrzezenie', 'Tailscale')
  547 |   no(await agent.ask('process.close', { ...at(row), ack: 'true' }), 'ostrzezenie')
  548 |   expect(alive(row.pid)).toBe(true)
  549 |   expect(await agent.ask('process.close', { ...at(row), ack: true })).toMatchObject({ ok: true, closed: true })
  550 | 
  551 |   const never = async (r: ProcessRow, code: string, word: string): Promise<void> => {
  552 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(r), ack: true }), code, word)
  553 |     await refused('process.ticket', at(r), code, word)
  554 |     expect(alive(r.pid)).toBe(true)
  555 |   }
  556 |   for (const program of [SECURITY, HEIMDAL]) {
  557 |     const { pid } = spawn(program, ['wait'], { stdio: 'ignore' })
  558 |     const theirs = await rowOf((r) => r.pid === pid)
  559 |     expect(theirs).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
  560 |     await never(theirs, 'odmowa', 'zabezpieczeń')
  561 |   }
  562 |   // Started while nobody can read its file; once it can be read, it is an ordinary program again.
  563 |   const { pid } = spawn(PROGRAM, ['wait'], { stdio: 'ignore' })
  564 |   await held(PROGRAM, async () => {
  565 |     const theirs = await rowOf((r) => r.pid === pid)
```