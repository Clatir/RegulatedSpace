# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> plik zajęty tylko przez chwilę: jedna z następnych próbek czyta go jeszcze raz
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:708:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
    "endable": "zgoda",
    "protected": null,
-   "publisher": null,
-   "unread": true,
+   "publisher": "RS test",
+   "unread": false,
  }
```

# Test source

```ts
  620 |   await dropServices()
  621 |   const id = makeService('RsWylA', PROGRAM, 'demand')
  622 |   await begin('RsWylA')
  623 |   const all = await rows()
  624 |   const files = (name: string): ProcessRow[] => all.filter((r) => r.program?.toLowerCase().endsWith(`\\${name}`))
  625 |   const parts = ['csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'smss.exe', 'dwm.exe', 'fontdrvhost.exe', 'svchost.exe']
  626 |   for (const name of parts) {
  627 |     const [row] = files(name)
  628 |     expect(row, name).toMatchObject({ endable: 'nie', why: expect.stringMatching(sentence) as unknown })
  629 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(row!), ack: true }), 'odmowa')
  630 |     await refused('process.ticket', at(row!), 'odmowa')
  631 |   }
  632 |   for (const r of all.filter((x) => x.pid === 4 || !x.program)) expect(r).toMatchObject({ endable: 'nie' })
  633 |   // Ours: the agent, the program that started it (here the test) and the service.
  634 |   for (const pid of [agent.child.pid!, process.pid, service(TEST).pid]) {
  635 |     const row = all.find((r) => r.pid === pid)!
  636 |     expect(row, String(pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('RegulatedSpace') as unknown })
  637 |     no(await agent.ask('process.kill', at(row)), 'odmowa', 'RegulatedSpace')
  638 |   }
  639 |   for (const pid of [agent.child.pid!, service(TEST).pid]) await refused('process.ticket', at(all.find((r) => r.pid === pid)!), 'odmowa', 'RegulatedSpace')
  640 | 
  641 |   const own = all.find((r) => r.pid === service({ ...TEST, service: 'RsWylA' }).pid)!
  642 |   expect(own).toMatchObject({ endable: 'nie', service: id, why: expect.stringContaining('„RS usługa RsWylA”') as unknown })
  643 |   no(await agent.ask('process.kill', at(own)), 'odmowa', 'RS usługa RsWylA')
  644 |   await refused('process.ticket', at(own), 'odmowa', 'RS usługa RsWylA')
  645 |   for (const r of files('svchost.exe')) expect(r.service).toBeNull()
  646 |   // Windows opens a process also by its number with something in the two lowest bits, and nobody is called by that one.
  647 |   for (const r of [own, files('spoolsv.exe')[0]!])
  648 |     for (const extra of [1, 2, 3]) {
  649 |       const odd = { pid: r.pid + extra, born: r.born }
  650 |       await refused('process.ticket', odd, 'brak')
  651 |       for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, odd), 'brak')
  652 |     }
  653 |   // Those that are no program at all.
  654 |   const cores = all.filter((r) => ['Registry', 'Memory Compression', 'Secure System'].includes(r.name))
  655 |   expect(cores.map((r) => r.name)).toContain('Registry')
  656 |   for (const r of cores) {
  657 |     no(await agent.ask('process.kill', at(r)), 'odmowa', 'jądro')
  658 |     await refused('process.ticket', at(r), 'odmowa')
  659 |   }
  660 |   expect(runs('RsWylA')).toBe(true)
  661 |   // Outside the place of the test the test build prepares nothing.
  662 |   const other = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600'], { stdio: 'ignore' })
  663 |   await refused('process.ticket', at(await rowOf((r) => r.pid === other.pid)), 'odmowa-test')
  664 |   other.kill()
  665 | })
  666 | 
  667 | /** A command to the service in the steps of an ordinary account. */
  668 | const svc = (cmd: string, args: Record<string, unknown>): Step => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  669 | 
  670 | /** Works as Windows itself, beside every desktop. */
  671 | function startAsSystem(name: string, program: string, args: string): void {
  672 |   ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName '${name}' -Action (New-ScheduledTaskAction -Execute '${program}' -Argument '${args}') -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
  673 |     Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName '${name}'`)
  674 | }
  675 | 
  676 | test('program, którego pliku to konto nie odczyta: Windows zapyta o zgodę, a osądza go ten, kto plik odczyta', async () => {
  677 |   dropPrograms()
  678 |   raw('tasks-drop', TASKS)
  679 |   const hidden = `${HERE}\\cudze`, [plain, security, part] = ['rs program.exe', 'rs wydawca.exe', 'rs skladnik.exe'].map((n) => `${hidden}\\${n}`) as [string, string, string]
  680 |   mkdirSync(hidden, { recursive: true })
  681 |   expect(run('icacls.exe', [hidden, '/inheritance:r', '/grant', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'])).toMatchObject({ code: 0 })
  682 |   copyFileSync(PROGRAM, plain)
  683 |   copyFileSync(HEIMDAL, security)
  684 |   copyFileSync('C:\\Windows\\System32\\cmd.exe', part)
  685 |   try {
  686 |     startAsSystem('zwykly', plain, 'wait')
  687 |     startAsSystem('wydawca', security, 'wait')
  688 |     startAsSystem('skladnik', part, '/c C:\\Windows\\System32\\ping.exe -n 600 127.0.0.1')
  689 |     const [a, b, c] = [await rowOf((r) => r.program === plain), await rowOf((r) => r.program === security), await rowOf((r) => r.program === part)]
  690 |     // Who can read them knows at once.
  691 |     expect.soft(b).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
  692 |     expect.soft(c).toMatchObject({ endable: 'nie', why: expect.stringContaining('działa w tle') as unknown, protected: null, unread: false })
  693 | 
  694 |     const [sample, close, kill, ...tickets] = agentAs(owner, 'helper-test', [{ send: { cmd: 'processes.sample', ms: 500 } }, { send: { cmd: 'process.close', ...at(a), ack: true } }, { send: { cmd: 'process.kill', ...at(a) } }, ...[a, b, c].map((r) => svc('process.ticket', at(r)))]).answers as [Line, Line, Line, Line, Line, Line]
  695 |     for (const program of [plain, security, part]) expect.soft((sample.rows as ProcessRow[]).find((r) => r.program === program), program).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, publisher: null, protected: null, unread: true })
  696 |     no(close, 'zajete', UNKNOWN)
  697 |     no(kill, 'uprawnienia', 'zgoda Windowsa')
  698 |     expect(tickets[0], JSON.stringify(tickets[0])).toMatchObject({ ok: true, summary: expect.stringContaining(plain) as unknown })
  699 |     no(tickets[1]!, 'odmowa', 'zabezpieczeń')
  700 |     no(tickets[2]!, 'odmowa', 'działa w tle')
  701 |   } finally {
  702 |     run('taskkill.exe', ['/f', '/t', '/im', 'rs skladnik.exe'])
  703 |     dropPrograms()
  704 |     raw('tasks-drop', TASKS)
  705 |   }
  706 | })
  707 | 
  708 | test('plik zajęty tylko przez chwilę: jedna z następnych próbek czyta go jeszcze raz', async () => {
  709 |   dropPrograms()
  710 |   raw('tasks-drop', TASKS)
  711 |   startAsSystem('chwila', PROGRAM, 'wait')
  712 |   const row = await rowOf((r) => r.program === PROGRAM)
  713 |   // Past its first seconds, when every process is looked at again anyway.
  714 |   await sleep(11_000)
  715 |   const holder = spawn(RAW, ['hold', PROGRAM, '20000', 'sam'], { stdio: ['ignore', 'pipe', 'inherit'] })
  716 |   try {
  717 |     await new Promise((ok) => holder.stdout.once('data', ok))
  718 |     const { answers } = agentAs(owner, 'helper-test', [500, 5000, 5000, 5000, 5000, 500].map((ms) => ({ send: { cmd: 'processes.sample', ms } })))
  719 |     const seen = answers.map((l) => (l.rows as ProcessRow[]).find((r) => r.pid === row.pid))
> 720 |     expect(seen[0]).toMatchObject({ endable: 'zgoda', publisher: null, protected: null, unread: true })
      |                     ^ Error: expect(received).toMatchObject(expected)
  721 |     expect(seen.at(-1)).toMatchObject({ endable: 'zgoda', protected: null, unread: false })
  722 |   } finally {
  723 |     holder.kill()
  724 |     dropPrograms()
  725 |     raw('tasks-drop', TASKS)
  726 |   }
  727 | })
  728 | 
  729 | test('program z sieci na innym koncie: lista i usługa mówią to samo', async () => {
  730 |   dropPrograms()
  731 |   raw('tasks-drop', TASKS)
  732 |   try {
  733 |     startAsSystem('sieciowy', `\\\\localhost\\${PROGRAM.replace(':', '$')}`, 'wait')
  734 |     const row = await rowOf((r) => /^\\\\localhost\\.*rs program\.exe$/i.test(r.program ?? ''))
  735 |     const [sample, asked] = agentAs(owner, 'helper-test', [{ send: { cmd: 'processes.sample', ms: 500 } }, svc('process.ticket', at(row))]).answers as [Line, Line]
  736 |     expect((sample.rows as ProcessRow[]).find((r) => r.pid === row.pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('z sieci') as unknown, protected: null })
  737 |     no(asked, 'odmowa', 'z sieci')
  738 |   } finally {
  739 |     dropPrograms()
  740 |     raw('tasks-drop', TASKS)
  741 |   }
  742 | })
  743 | 
  744 | test('program uruchomiony krótką nazwą swojego pliku jest tym samym programem', async () => {
  745 |   dropPrograms()
  746 |   const { pid } = spawn(shortOf(GUARDED), ['wait'], { stdio: 'ignore' })
  747 |   const row = await rowOf((r) => r.pid === pid)
  748 |   expect(row).toMatchObject({ program: GUARDED, endable: 'nie', protected: { id: 'tailscale' } })
  749 |   await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  750 |   dropPrograms()
  751 | })
  752 | 
  753 | test('aplikacja z pakietu, której pliku nikt nie odczyta, to zwykły program', async () => {
  754 |   dropPrograms()
  755 |   // Our own program with the package of another one: what is seen here is ended by its number alone.
  756 |   ps(`Invoke-CommandInDesktopPackage -PackageFamilyName 'Microsoft.WindowsTerminal_8wekyb3d8bbwe' -AppId 'App' -Command '${PROGRAM}' -Args 'wait' -PreventBreakaway`)
  757 |   const { pid } = await rowOf((r) => r.program === PROGRAM)
  758 |   // One that has seen nothing yet.
  759 |   const fresh = Agent.open('helper-test')
  760 |   try {
  761 |     await held(PROGRAM, async () => {
  762 |       const seen = ((await fresh.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]).find((r) => r.pid === pid)
  763 |       expect(seen).toMatchObject({ program: PROGRAM, endable: 'tak', why: null, publisher: null, protected: null })
  764 |       expect(await ask('process.ticket', at(seen!))).toMatchObject({ ok: true })
  765 |     })
  766 |   } finally {
  767 |     await fresh.close()
  768 |     dropPrograms()
  769 |   }
  770 | })
  771 | 
  772 | test('proces konta Windowsa: zwykłe konto go nie zakończy, zgoda tak, i tylko ten jeden', async () => {
  773 |   dropPrograms()
  774 |   raw('tasks-drop', TASKS)
  775 |   const system = async (): Promise<ProcessRow> => {
  776 |     ps(`$a = New-ScheduledTaskAction -Execute '${PROGRAM}' -Argument 'wait'
  777 |       Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka' -Action $a -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
  778 |       Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka'`)
  779 |     return rowOf((r) => r.program === PROGRAM)
  780 |   }
  781 |   const row = await system()
  782 |   const ours = await openWindows(WINDOWS)
  783 |   const [sample, no1, no2, asked, bad, kill] = agentAs(owner, 'helper-test', [
  784 |     { send: { cmd: 'processes.sample', ms: 500 } },
  785 |     { send: { cmd: 'process.kill', ...at(row) } },
  786 |     { send: { cmd: 'process.kill', pid: row.pid, born: '1' } },
  787 |     svc('process.ticket', at(row)),
  788 |     svc('process.ticket', { pid: row.pid, born: '1' }),
  789 |     { send: { cmd: 'process.kill', ...at(ours) } }
  790 |   ]).answers as [Line, Line, Line, Line, Line, Line]
  791 |   const theirs = sample.rows as ProcessRow[], seen = (pid: number): ProcessRow | undefined => theirs.find((r) => r.pid === pid)
  792 |   expect(seen(row.pid)).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, program: PROGRAM, born: row.born, windows: 0, service: null })
  793 |   no(no1, 'uprawnienia', 'zgoda Windowsa')
  794 |   no(no2, 'brak')
  795 |   no(bad, 'brak')
  796 |   // Whatever the list says about a process of another account, the command does.
  797 |   if (seen(ours.pid)!.endable === 'tak') expect(kill).toMatchObject({ ok: true })
  798 |   else no(kill, 'uprawnienia')
  799 |   for (const name of ['csrss.exe', 'lsass.exe', 'winlogon.exe', 'dwm.exe']) {
  800 |     const parts = theirs.filter((r) => r.program?.toLowerCase() === `c:\\windows\\system32\\${name}`)
  801 |     expect(parts.length, name).toBeGreaterThan(0)
  802 |     for (const r of parts) expect(r, name).toMatchObject({ endable: 'nie' })
  803 |   }
  804 |   expect(theirs.filter((r) => r.endable !== 'nie' && !r.program)).toEqual([])
  805 |   // Apps of the Store lie in a folder with rights of its own: their files can still be read.
  806 |   for (const r of theirs.filter((x) => x.program?.includes('\\WindowsApps\\'))) expect(r, r.name).toMatchObject({ endable: 'tak', protected: null })
  807 |   console.log(`nieodczytane: ${theirs.filter((r) => (r.protected?.id as string) === 'nie-wiadomo').map((r) => r.program).join(', ')}`)
  808 |   console.log(theirs.filter((r) => r.endable !== 'nie').map((r) => `${r.endable} ${r.program}`).join('\n'))
  809 | 
  810 |   expect(asked, JSON.stringify(asked)).toMatchObject({ ok: true, summary: expect.stringContaining(PROGRAM) as unknown })
  811 |   expect(asked.summary).toContain(String(row.pid))
  812 |   expect(alive(row.pid)).toBe(true)
  813 |   expect((await consent({ ...asked, summary: String(asked.summary).replace('rs program', 'inny program') })).ok).toBe(false)
  814 |   expect(alive(row.pid)).toBe(true)
  815 |   const again = await ticket('process.ticket', at(row), PROGRAM)
  816 |   expect(await consent(again)).toMatchObject({ ok: true })
  817 |   expect(alive(row.pid)).toBe(false)
  818 |   expect(await consent(again)).toMatchObject({ ok: false, code: 'brak' })
  819 |   await refused('process.ticket', at(row), 'brak')
  820 | 
```