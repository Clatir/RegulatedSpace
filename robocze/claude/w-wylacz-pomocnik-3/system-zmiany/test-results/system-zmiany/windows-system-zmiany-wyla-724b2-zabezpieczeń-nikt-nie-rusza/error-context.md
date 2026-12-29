# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:519:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

@@ -2,8 +2,7 @@
    "endable": "nie",
    "protected": Object {
      "id": "nie-wiadomo",
    },
    "publisher": null,
-   "unread": true,
    "why": StringContaining "nie wiadomo, czy to zabezpieczenia",
  }
```

# Test source

```ts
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
  544 |     const theirs = await rowOf((r) => r.pid === pid)
> 545 |     expect(theirs).toMatchObject({ endable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown, publisher: null, protected: { id: 'nie-wiadomo' }, unread: true })
      |                    ^ Error: expect(received).toMatchObject(expected)
  546 |     await never(theirs, 'zajete', UNKNOWN)
  547 |   })
  548 |   expect(await rowOf((r) => r.pid === pid)).toMatchObject({ endable: 'tak', why: null, protected: null, unread: false })
  549 |   dropPrograms()
  550 | })
  551 | 
  552 | test('części Windowsa, usługi i nasze programy: nikt ich nie kończy, także z biletem', async () => {
  553 |   await dropServices()
  554 |   const id = makeService('RsWylA', PROGRAM, 'demand')
  555 |   await begin('RsWylA')
  556 |   const all = await rows()
  557 |   const files = (name: string): ProcessRow[] => all.filter((r) => r.program?.toLowerCase().endsWith(`\\${name}`))
  558 |   const parts = ['csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'smss.exe', 'dwm.exe', 'fontdrvhost.exe', 'svchost.exe']
  559 |   for (const name of parts) {
  560 |     const [row] = files(name)
  561 |     expect(row, name).toMatchObject({ endable: 'nie', why: expect.stringMatching(sentence) as unknown })
  562 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(row!), ack: true }), 'odmowa')
  563 |     await refused('process.ticket', at(row!), 'odmowa')
  564 |   }
  565 |   for (const r of all.filter((x) => x.pid === 4 || !x.program)) expect(r).toMatchObject({ endable: 'nie' })
  566 |   // Ours: the agent, the program that started it (here the test) and the service.
  567 |   for (const pid of [agent.child.pid!, process.pid, service(TEST).pid]) {
  568 |     const row = all.find((r) => r.pid === pid)!
  569 |     expect(row, String(pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('RegulatedSpace') as unknown })
  570 |     no(await agent.ask('process.kill', at(row)), 'odmowa', 'RegulatedSpace')
  571 |   }
  572 |   for (const pid of [agent.child.pid!, service(TEST).pid]) await refused('process.ticket', at(all.find((r) => r.pid === pid)!), 'odmowa', 'RegulatedSpace')
  573 | 
  574 |   const own = all.find((r) => r.pid === service({ ...TEST, service: 'RsWylA' }).pid)!
  575 |   expect(own).toMatchObject({ endable: 'nie', service: id, why: expect.stringContaining('„RS usługa RsWylA”') as unknown })
  576 |   no(await agent.ask('process.kill', at(own)), 'odmowa', 'RS usługa RsWylA')
  577 |   await refused('process.ticket', at(own), 'odmowa', 'RS usługa RsWylA')
  578 |   for (const r of files('svchost.exe')) expect(r.service).toBeNull()
  579 |   // Windows opens a process also by its number with something in the two lowest bits, and nobody is called by that one.
  580 |   for (const r of [own, files('spoolsv.exe')[0]!])
  581 |     for (const extra of [1, 2, 3]) {
  582 |       const odd = { pid: r.pid + extra, born: r.born }
  583 |       await refused('process.ticket', odd, 'brak')
  584 |       for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, odd), 'brak')
  585 |     }
  586 |   // Those that are no program at all.
  587 |   const cores = all.filter((r) => ['Registry', 'Memory Compression', 'Secure System'].includes(r.name))
  588 |   expect(cores.map((r) => r.name)).toContain('Registry')
  589 |   for (const r of cores) {
  590 |     no(await agent.ask('process.kill', at(r)), 'odmowa', 'jądro')
  591 |     await refused('process.ticket', at(r), 'odmowa')
  592 |   }
  593 |   expect(runs('RsWylA')).toBe(true)
  594 |   // Outside the place of the test the test build prepares nothing.
  595 |   const other = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600'], { stdio: 'ignore' })
  596 |   await refused('process.ticket', at(await rowOf((r) => r.pid === other.pid)), 'odmowa-test')
  597 |   other.kill()
  598 | })
  599 | 
  600 | /** A command to the service in the steps of an ordinary account. */
  601 | const svc = (cmd: string, args: Record<string, unknown>): Step => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  602 | 
  603 | /** Works as Windows itself, beside every desktop. */
  604 | function startAsSystem(name: string, program: string, args: string): void {
  605 |   ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName '${name}' -Action (New-ScheduledTaskAction -Execute '${program}' -Argument '${args}') -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
  606 |     Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName '${name}'`)
  607 | }
  608 | 
  609 | test('program, którego pliku to konto nie odczyta: Windows zapyta o zgodę, a osądza go ten, kto plik odczyta', async () => {
  610 |   dropPrograms()
  611 |   raw('tasks-drop', TASKS)
  612 |   const hidden = `${HERE}\\cudze`, [plain, security, part] = ['rs program.exe', 'rs wydawca.exe', 'rs skladnik.exe'].map((n) => `${hidden}\\${n}`) as [string, string, string]
  613 |   mkdirSync(hidden, { recursive: true })
  614 |   expect(run('icacls.exe', [hidden, '/inheritance:r', '/grant', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'])).toMatchObject({ code: 0 })
  615 |   copyFileSync(PROGRAM, plain)
  616 |   copyFileSync(HEIMDAL, security)
  617 |   copyFileSync('C:\\Windows\\System32\\cmd.exe', part)
  618 |   try {
  619 |     startAsSystem('zwykly', plain, 'wait')
  620 |     startAsSystem('wydawca', security, 'wait')
  621 |     startAsSystem('skladnik', part, '/c C:\\Windows\\System32\\ping.exe -n 600 127.0.0.1')
  622 |     const [a, b, c] = [await rowOf((r) => r.program === plain), await rowOf((r) => r.program === security), await rowOf((r) => r.program === part)]
  623 |     // Who can read them knows at once.
  624 |     expect.soft(b).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
  625 |     expect.soft(c).toMatchObject({ endable: 'nie', why: expect.stringContaining('działa w tle') as unknown, protected: null, unread: false })
  626 | 
  627 |     const [sample, close, kill, ...tickets] = agentAs(owner, 'helper-test', [{ send: { cmd: 'processes.sample', ms: 500 } }, { send: { cmd: 'process.close', ...at(a), ack: true } }, { send: { cmd: 'process.kill', ...at(a) } }, ...[a, b, c].map((r) => svc('process.ticket', at(r)))]).answers as [Line, Line, Line, Line, Line, Line]
  628 |     for (const program of [plain, security, part]) expect.soft((sample.rows as ProcessRow[]).find((r) => r.program === program), program).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, publisher: null, protected: null, unread: true })
  629 |     no(close, 'zajete', UNKNOWN)
  630 |     no(kill, 'uprawnienia', 'zgoda Windowsa')
  631 |     expect(tickets[0], JSON.stringify(tickets[0])).toMatchObject({ ok: true, summary: expect.stringContaining(plain) as unknown })
  632 |     no(tickets[1]!, 'odmowa', 'zabezpieczeń')
  633 |     no(tickets[2]!, 'odmowa', 'działa w tle')
  634 |   } finally {
  635 |     run('taskkill.exe', ['/f', '/t', '/im', 'rs skladnik.exe'])
  636 |     dropPrograms()
  637 |     raw('tasks-drop', TASKS)
  638 |   }
  639 | })
  640 | 
  641 | test('program z sieci na innym koncie: lista i usługa mówią to samo', async () => {
  642 |   dropPrograms()
  643 |   raw('tasks-drop', TASKS)
  644 |   try {
  645 |     startAsSystem('sieciowy', `\\\\localhost\\${PROGRAM.replace(':', '$')}`, 'wait')
```