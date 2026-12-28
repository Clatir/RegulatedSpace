# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:472:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 5
+ Received  + 3

  Object {
-   "endable": "nie",
-   "protected": Object {
-     "id": "nie-wiadomo",
-   },
+   "endable": "tak",
+   "protected": null,
    "publisher": null,
-   "why": StringContaining "nie wiadomo, czy to zabezpieczenia",
+   "why": null,
  }
```

# Test source

```ts
  398 |     await done('change.undo', { changeId: (await done('task.set', { target: t, enabled: false })).id })
  399 |   } finally {
  400 |     raw('set', 'HKCU', RUN, 'RS wyłączanie', '-')
  401 |     raw('tasks-drop', TASKS)
  402 |     rmSync(alias, { force: true })
  403 |   }
  404 | })
  405 | 
  406 | // ------------------------------------------------------------------ processes
  407 | 
  408 | const rows = async (): Promise<ProcessRow[]> => {
  409 |   const r = await agent.ask('processes.sample', { ms: 500 })
  410 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  411 |   return r.rows as ProcessRow[]
  412 | }
  413 | async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  414 |   let found: ProcessRow | undefined
  415 |   await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  416 |   return found!
  417 | }
  418 | function alive(pid: number): boolean {
  419 |   try {
  420 |     return process.kill(pid, 0)
  421 |   } catch (e) {
  422 |     return (e as NodeJS.ErrnoException).code === 'EPERM'
  423 |   }
  424 | }
  425 | async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  426 |   const { pid } = spawn(file, args, { stdio: 'ignore' })
  427 |   return rowOf((r) => r.pid === pid && r.windows === 2)
  428 | }
  429 | const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })
  430 | 
  431 | test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
  432 |   dropPrograms()
  433 |   const row = await openWindows(WINDOWS)
  434 |   expect(row).toMatchObject({ program: WINDOWS, born: expect.stringMatching(/^\d{18}$/) as unknown, endable: 'tak', why: null, protected: null, service: null, windows: 2 })
  435 |   // An old number with another birth is another process.
  436 |   for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
  437 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
  438 |     await refused('process.ticket', { pid: row.pid, born }, 'brak')
  439 |   }
  440 |   expect(alive(row.pid)).toBe(true)
  441 |   const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  442 |   expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  443 |   expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  444 |   expect(alive(row.pid)).toBe(false)
  445 |   for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, at(row)), 'brak')
  446 | 
  447 |   no(await agent.ask('process.close', at(below[0]!)), 'brak', 'nie ma teraz okna')
  448 |   expect(await agent.ask('process.kill', at(below[0]!))).toMatchObject({ ok: true })
  449 |   expect(alive(below[0]!.pid)).toBe(false)
  450 | 
  451 |   const stays = await openWindows(WINDOWS, 'nie')
  452 |   expect(await agent.ask('process.close', at(stays))).toMatchObject({ ok: true, closed: false })
  453 |   expect(alive(stays.pid)).toBe(true)
  454 |   const child = (await rows()).find((r) => r.program === WINDOWS && r.pid !== stays.pid)!
  455 |   expect(await agent.ask('process.kill', at(stays))).toMatchObject({ ok: true })
  456 |   expect([alive(stays.pid), alive(child.pid)]).toEqual([false, true])
  457 |   dropPrograms()
  458 | })
  459 | 
  460 | test('program Windowsa uruchomiony przez użytkownika można zakończyć', async () => {
  461 |   for (const [file, args] of [['powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600']], ['C:\\Windows\\System32\\wscript.exe', ['//B', `${HERE}\\czekaj.vbs`]]] as const) {
  462 |     writeFileSync(`${HERE}\\czekaj.vbs`, 'WScript.Sleep 600000')
  463 |     const child = spawn(file, args, { stdio: 'ignore' })
  464 |     const row = await rowOf((r) => r.pid === child.pid)
  465 |     expect(row).toMatchObject({ endable: 'tak', why: null })
  466 |     expect(row.program!.toLowerCase()).toContain('c:\\windows\\')
  467 |     expect(await agent.ask('process.kill', at(row))).toMatchObject({ ok: true })
  468 |     expect(alive(row.pid)).toBe(false)
  469 |   }
  470 | })
  471 | 
  472 | test('program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza', async () => {
  473 |   dropPrograms()
  474 |   const row = await openWindows(GUARDED_WINDOWS)
  475 |   expect(row).toMatchObject({ endable: 'nie', protected: { id: 'tailscale' }, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
  476 |   no(await agent.ask('process.kill', at(row)), 'odmowa', 'poprosić o zamknięcie')
  477 |   await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  478 |   no(await agent.ask('process.close', at(row)), 'ostrzezenie', 'Tailscale')
  479 |   no(await agent.ask('process.close', { ...at(row), ack: 'true' }), 'ostrzezenie')
  480 |   expect(alive(row.pid)).toBe(true)
  481 |   expect(await agent.ask('process.close', { ...at(row), ack: true })).toMatchObject({ ok: true, closed: true })
  482 | 
  483 |   const never = async (r: ProcessRow, code: string, word: string): Promise<void> => {
  484 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(r), ack: true }), code, word)
  485 |     await refused('process.ticket', at(r), code, word)
  486 |     expect(alive(r.pid)).toBe(true)
  487 |   }
  488 |   for (const program of [SECURITY, HEIMDAL]) {
  489 |     const { pid } = spawn(program, ['wait'], { stdio: 'ignore' })
  490 |     const theirs = await rowOf((r) => r.pid === pid)
  491 |     expect(theirs).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
  492 |     await never(theirs, 'odmowa', 'zabezpieczeń')
  493 |   }
  494 |   // Started while nobody can read its file; once it can be read, it is an ordinary program again.
  495 |   const { pid } = spawn(PROGRAM, ['wait'], { stdio: 'ignore' })
  496 |   await held(PROGRAM, async () => {
  497 |     const theirs = await rowOf((r) => r.pid === pid)
> 498 |     expect(theirs).toMatchObject({ endable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown, publisher: null, protected: { id: 'nie-wiadomo' } })
      |                    ^ Error: expect(received).toMatchObject(expected)
  499 |     await never(theirs, 'zajete', UNKNOWN)
  500 |   })
  501 |   expect(await rowOf((r) => r.pid === pid)).toMatchObject({ endable: 'tak', why: null, protected: null })
  502 |   dropPrograms()
  503 | })
  504 | 
  505 | test('części Windowsa, usługi i nasze programy: nikt ich nie kończy, także z biletem', async () => {
  506 |   await dropServices()
  507 |   const id = makeService('RsWylA', PROGRAM, 'demand')
  508 |   await begin('RsWylA')
  509 |   const all = await rows()
  510 |   const files = (name: string): ProcessRow[] => all.filter((r) => r.program?.toLowerCase().endsWith(`\\${name}`))
  511 |   const parts = ['csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'smss.exe', 'dwm.exe', 'fontdrvhost.exe', 'svchost.exe']
  512 |   for (const name of parts) {
  513 |     const [row] = files(name)
  514 |     expect(row, name).toMatchObject({ endable: 'nie', why: expect.stringMatching(sentence) as unknown })
  515 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(row!), ack: true }), 'odmowa')
  516 |     await refused('process.ticket', at(row!), 'odmowa')
  517 |   }
  518 |   for (const r of all.filter((x) => x.pid === 4 || !x.program)) expect(r).toMatchObject({ endable: 'nie' })
  519 |   // Ours: the agent, the program that started it (here the test) and the service.
  520 |   for (const pid of [agent.child.pid!, process.pid, service(TEST).pid]) {
  521 |     const row = all.find((r) => r.pid === pid)!
  522 |     expect(row, String(pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('RegulatedSpace') as unknown })
  523 |     no(await agent.ask('process.kill', at(row)), 'odmowa', 'RegulatedSpace')
  524 |   }
  525 |   for (const pid of [agent.child.pid!, service(TEST).pid]) await refused('process.ticket', at(all.find((r) => r.pid === pid)!), 'odmowa', 'RegulatedSpace')
  526 | 
  527 |   const own = all.find((r) => r.pid === service({ ...TEST, service: 'RsWylA' }).pid)!
  528 |   expect(own).toMatchObject({ endable: 'nie', service: id, why: expect.stringContaining('„RS usługa RsWylA”') as unknown })
  529 |   no(await agent.ask('process.kill', at(own)), 'odmowa', 'RS usługa RsWylA')
  530 |   await refused('process.ticket', at(own), 'odmowa', 'RS usługa RsWylA')
  531 |   for (const r of files('svchost.exe')) expect(r.service).toBeNull()
  532 |   // Windows opens a process also by its number with something in the two lowest bits, and nobody is called by that one.
  533 |   for (const r of [own, files('spoolsv.exe')[0]!])
  534 |     for (const extra of [1, 2, 3]) {
  535 |       const odd = { pid: r.pid + extra, born: r.born }
  536 |       await refused('process.ticket', odd, 'brak')
  537 |       for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, odd), 'brak')
  538 |     }
  539 |   // Those that are no program at all.
  540 |   const cores = all.filter((r) => ['Registry', 'Memory Compression', 'Secure System'].includes(r.name))
  541 |   expect(cores.map((r) => r.name)).toContain('Registry')
  542 |   for (const r of cores) {
  543 |     no(await agent.ask('process.kill', at(r)), 'odmowa', 'jądro')
  544 |     await refused('process.ticket', at(r), 'odmowa')
  545 |   }
  546 |   expect(runs('RsWylA')).toBe(true)
  547 |   // Outside the place of the test the test build prepares nothing.
  548 |   const other = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600'], { stdio: 'ignore' })
  549 |   await refused('process.ticket', at(await rowOf((r) => r.pid === other.pid)), 'odmowa-test')
  550 |   other.kill()
  551 | })
  552 | 
  553 | /** A command to the service in the steps of an ordinary account. */
  554 | const svc = (cmd: string, args: Record<string, unknown>): Step => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  555 | 
  556 | test('proces konta Windowsa: zwykłe konto go nie zakończy, zgoda tak, i tylko ten jeden', async () => {
  557 |   dropPrograms()
  558 |   raw('tasks-drop', TASKS)
  559 |   const system = async (): Promise<ProcessRow> => {
  560 |     ps(`$a = New-ScheduledTaskAction -Execute '${PROGRAM}' -Argument 'wait'
  561 |       Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka' -Action $a -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
  562 |       Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka'`)
  563 |     return rowOf((r) => r.program === PROGRAM)
  564 |   }
  565 |   const row = await system()
  566 |   const ours = await openWindows(WINDOWS)
  567 |   const [sample, no1, no2, asked, bad, kill] = agentAs(owner, 'helper-test', [
  568 |     { send: { cmd: 'processes.sample', ms: 500 } },
  569 |     { send: { cmd: 'process.kill', ...at(row) } },
  570 |     { send: { cmd: 'process.kill', pid: row.pid, born: '1' } },
  571 |     svc('process.ticket', at(row)),
  572 |     svc('process.ticket', { pid: row.pid, born: '1' }),
  573 |     { send: { cmd: 'process.kill', ...at(ours) } }
  574 |   ]).answers as [Line, Line, Line, Line, Line, Line]
  575 |   const theirs = sample.rows as ProcessRow[], seen = (pid: number): ProcessRow | undefined => theirs.find((r) => r.pid === pid)
  576 |   expect(seen(row.pid)).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, program: PROGRAM, born: row.born, windows: 0, service: null })
  577 |   no(no1, 'uprawnienia', 'zgoda Windowsa')
  578 |   no(no2, 'brak')
  579 |   no(bad, 'brak')
  580 |   // Whatever the list says about a process of another account, the command does.
  581 |   if (seen(ours.pid)!.endable === 'tak') expect(kill).toMatchObject({ ok: true })
  582 |   else no(kill, 'uprawnienia')
  583 |   for (const name of ['csrss.exe', 'lsass.exe', 'winlogon.exe', 'dwm.exe']) {
  584 |     const parts = theirs.filter((r) => r.program?.toLowerCase() === `c:\\windows\\system32\\${name}`)
  585 |     expect(parts.length, name).toBeGreaterThan(0)
  586 |     for (const r of parts) expect(r, name).toMatchObject({ endable: 'nie' })
  587 |   }
  588 |   expect(theirs.filter((r) => r.endable !== 'nie' && !r.program)).toEqual([])
  589 |   // Apps of the Store lie in a folder with rights of its own: their files can still be read.
  590 |   for (const r of theirs.filter((x) => x.program?.includes('\\WindowsApps\\'))) expect(r, r.name).toMatchObject({ endable: 'tak', protected: null })
  591 |   console.log(`nieodczytane: ${theirs.filter((r) => (r.protected?.id as string) === 'nie-wiadomo').map((r) => r.program).join(', ')}`)
  592 |   console.log(theirs.filter((r) => r.endable !== 'nie').map((r) => `${r.endable} ${r.program}`).join('\n'))
  593 | 
  594 |   expect(asked, JSON.stringify(asked)).toMatchObject({ ok: true, summary: expect.stringContaining(PROGRAM) as unknown })
  595 |   expect(asked.summary).toContain(String(row.pid))
  596 |   expect(alive(row.pid)).toBe(true)
  597 |   expect((await consent({ ...asked, summary: String(asked.summary).replace('rs program', 'inny program') })).ok).toBe(false)
  598 |   expect(alive(row.pid)).toBe(true)
```