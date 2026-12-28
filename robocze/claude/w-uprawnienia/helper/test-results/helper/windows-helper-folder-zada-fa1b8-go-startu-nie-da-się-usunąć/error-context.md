# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> folder zadań założony wcześniej przez obce konto: opóźnionego startu nie da się usunąć
- Location: tests\windows\helper.spec.ts:768:1

# Error details

```
Error: expect(received).toMatch(expected)

Expected pattern: /^O:(SY|BA)G:\w+D:P(AI)?(\(A;[A-Z]*;[^;]*;;;(SY|BA)\)|\(A;[A-Z]*;(FRFX|0x1200a9);;;BU\))+$/
Received string:  "O:S-1-5-21-1326781838-1725453237-3268527573-1004G:S-1-5-21-1326781838-1725453237-3268527573-513D:AI(A;CIID;FA;;;BA)(A;OIIOID;0x1f019f;;;BA)(A;CIID;FA;;;SY)(A;OIIOID;0x1f019f;;;SY)(A;CIID;FW;;;AU)(A;CIID;FW;;;NS)(A;CIID;FW;;;LS)(A;ID;FA;;;S-1-5-21-1326781838-1725453237-3268527573-1004)(A;OICIIOID;FA;;;CO)"
```

```
Error: expect(received).toMatch(expected)

Expected pattern: /BŁĄD/
Received string:  "usunięte"
```

```
Error: expect(received).toMatch(expected)

Expected pattern: /BŁĄD/
Received string:  "założony"
```

```
Error: expect(received).toMatch(expected)

Expected pattern: /BŁĄD/
Received string:  "zmienione"
```

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "1"
Received: "0"
```

# Test source

```ts
  679 |   expect(again.code, again.out).toBe(0)
  680 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  681 |   await agent.close()
  682 |   expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  683 |   const old = aside(TEST)
  684 |   expect(old).toHaveLength(1)
  685 |   ps(`cmd /c rmdir '${old[0]}'`)
  686 | })
  687 | 
  688 | test('folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  689 |   await ready('helper-test-next')
  690 |   await stopService(TEST)
  691 |   const seals = `${TEST.data}\\seals`
  692 |   const right = sddl(seals)
  693 |   ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\podrobiona.json', '{}')`)
  694 |   const agent = Agent.open('helper-test-next')
  695 |   try {
  696 |     const r = await agent.service('hello')
  697 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  698 |     expect(r.error).toContain('zmienione uprawnienia')
  699 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  700 |     const again = install('helper-test-next')
  701 |     expect(again.code, again.out).toBe(0)
  702 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  703 |     expect(sddl(seals)).toBe(right)
  704 |     expect(readdirSync(seals)).toEqual([])
  705 |   } finally {
  706 |     await agent.close()
  707 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  708 |   }
  709 | })
  710 | 
  711 | test('prawa folderu danych zmienione, gdy usługa działa: nie ma biletu, a usługa się kończy', async () => {
  712 |   await ready('helper-test-next')
  713 |   const pipe = await Pipe.open(TEST), tickets = (): string[] => readdirSync(`${TEST.data}\\tickets`)
  714 |   try {
  715 |     expect(await pipe.ask('ticket.test', { summary: 'przed' })).toMatchObject({ ok: true })
  716 |     const from = Date.now()
  717 |     for (let i = 0; i < 300; i++) await pipe.ask('hello')
  718 |     console.log(`300 poleceń: ${Date.now() - from} ms`)
  719 |     const before = tickets()
  720 |     // What „Kontynuuj” in the Explorer does to it.
  721 |     ps(`icacls '${TEST.data}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  722 |     const r = await pipe.ask('ticket.test', { summary: 'po' })
  723 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  724 |     expect(r.error).toContain('zmienione uprawnienia')
  725 |     expect(tickets()).toEqual(before)
  726 |     expect(await untilState(TEST, 1, 5000)).toMatchObject({ state: 1 })
  727 |     const agent = Agent.open('helper-test-next')
  728 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad', error: r.error })
  729 |     expect(install('helper-test-next').code).toBe(0)
  730 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  731 |     await agent.close()
  732 |   } finally {
  733 |     pipe.close()
  734 |     for (const f of aside(TEST)) ps(`Remove-Item -Recurse -Force '${f}'`)
  735 |   }
  736 | })
  737 | 
  738 | const SCHEDULER = `$s = New-Object -ComObject Schedule.Service; $s.Connect(); $own = '\\RegulatedSpace Test'`
  739 | const rightsOf = (what: string): string => ps(`${SCHEDULER}; ${what}.GetSecurityDescriptor(7)`)
  740 | /** A program every account starts with Windows, delayed by the helper; `undo` takes it all back. */
  741 | async function delayed(name: string): Promise<{ task: string; undo: () => Promise<void> }> {
  742 |   const program = `${PLACE}\\rs opozniony.exe`
  743 |   if (!existsSync(program)) ps(`Copy-Item '${PROGRAMS}\\node.exe' '${program}'`)
  744 |   ps(`Set-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}' '"${program}" -v'`)
  745 |   const pipe = await Pipe.open(TEST)
  746 |   const r = await pipe.ask('startup.set', { target: `run-machine:${name}`, state: 'delay', minutes: 5 })
  747 |   pipe.close()
  748 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { state: 'active' } })
  749 |   const { id } = r.change as { id: string }
  750 |   const agent = Agent.open('helper-test')
  751 |   const tasks = ((await agent.ask('tasks.list', {}, 180_000)).entries as { path: string }[]).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\') && t.path.endsWith(`(${id.slice(0, 8)})`))
  752 |   await agent.close()
  753 |   expect(tasks).toHaveLength(1)
  754 |   return {
  755 |     task: tasks[0]!.path.split('\\').pop()!,
  756 |     undo: async () => {
  757 |       const again = await Pipe.open(TEST)
  758 |       expect(await again.ask('change.undo', { changeId: id })).toMatchObject({ ok: true })
  759 |       again.close()
  760 |       ps(`Remove-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}'`)
  761 |     }
  762 |   }
  763 | }
  764 | /** Whatever a test left there, so that the next one starts with nothing. */
  765 | const noFolder = (): void => void ps(`${SCHEDULER}; try { $f = $s.GetFolder($own); foreach ($t in $f.GetTasks(1)) { $f.DeleteTask($t.Name, 0) }; foreach ($k in $f.GetFolders(0)) { $f.DeleteFolder($k.Name, 0) }; $s.GetFolder('\\').DeleteFolder($own, 0) } catch [IO.FileNotFoundException] { }`)
  766 | const trusted = /^O:(SY|BA)G:\w+D:P(AI)?(\(A;[A-Z]*;[^;]*;;;(SY|BA)\)|\(A;[A-Z]*;(FRFX|0x1200a9);;;BU\))+$/
  767 | 
  768 | test('folder zadań założony wcześniej przez obce konto: opóźnionego startu nie da się usunąć', async () => {
  769 |   await ready()
  770 |   noFolder()
  771 |   expect(psAs(stranger, `${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null; Say 'założony'`)).toBe('założony')
  772 |   console.log(`folder obcego: ${rightsOf(`$s.GetFolder($own)`)}`)
  773 |   const one = await delayed('RS obcy folder')
  774 |   console.log(`folder po zmianie: ${rightsOf(`$s.GetFolder($own)`)}`)
  775 |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  776 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).DeleteTask('${one.task}', 0); Say 'usunięte'`)).toMatch(/BŁĄD/)
  777 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).CreateFolder('moje', $null) | Out-Null; Say 'założony'`)).toMatch(/BŁĄD/)
  778 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).SetSecurityDescriptor('D:(A;;FA;;;WD)', 0); Say 'zmienione'`)).toMatch(/BŁĄD/)
> 779 |   expect(ps(`${SCHEDULER}; $s.GetFolder($own).GetTasks(1).Count`)).toBe('1')
      |                                                                    ^ Error: expect(received).toBe(expected) // Object.is equality
  780 |   await one.undo()
  781 |   expect(existsSync('C:\\Windows\\System32\\Tasks\\RegulatedSpace Test')).toBe(false)
  782 | })
  783 | 
  784 | test('folder zadań z 0.2.0: opóźnienia, które w nim są, zostają takie, jakie były', async () => {
  785 |   await ready()
  786 |   noFolder()
  787 |   // As 0.2.0 made it: without rights of its own, and a task in it with closed ones.
  788 |   ps(`${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null
  789 |     $xml = '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers/><Principals><Principal id="Author"><GroupId>S-1-5-32-545</GroupId><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Actions Context="Author"><Exec><Command>C:\\Windows\\System32\\where.exe</Command><Arguments>cmd</Arguments></Exec></Actions></Task>'
  790 |     $s.GetFolder('\\').RegisterTask("$own\\stare", $xml, 2, $null, $null, 4, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;BU)') | Out-Null`)
  791 |   const old = `$s.GetFolder($own).GetTask('stare')`
  792 |   const look = (): string => ps(`${SCHEDULER}; $t = ${old}; $t.GetSecurityDescriptor(7); $t.Xml; $t.Enabled`)
  793 |   console.log(`folder z 0.2.0: ${rightsOf(`$s.GetFolder($own)`)}\nzadanie: ${rightsOf(old)}`)
  794 |   const before = look()
  795 |   const one = await delayed('RS nowy wpis')
  796 |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  797 |   expect(look()).toBe(before)
  798 |   // An ordinary account still sees both and the old one still starts.
  799 |   expect(psAs(stranger, `${SCHEDULER}; Say $s.GetFolder($own).GetTasks(0).Count`)).toBe('2')
  800 |   expect(ps(`${SCHEDULER}; ${old}.Run($null) | Out-Null; for ($i = 0; $i -lt 60 -and (${old}).LastTaskResult -ne 0; $i++) { Start-Sleep -Milliseconds 500 }; (${old}).LastTaskResult`)).toBe('0')
  801 |   await one.undo()
  802 |   // Not the helper's own any more, so the folder stays for it.
  803 |   expect(look()).toBe(before)
  804 |   noFolder()
  805 | })
  806 | 
  807 | const TRAPPED = 27
  808 | test('zmienna wstrzykująca kod dopisana w trakcie zgody: rs-setup i rs-admin nic nie robią', async () => {
  809 |   await ready()
  810 |   const pipe = await Pipe.open(TEST)
  811 |   const { ticketId } = await pipe.ask('ticket.test', { summary: 'zmienna' })
  812 |   pipe.close()
  813 |   const admin = (env: NodeJS.ProcessEnv = {}): Ran => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(ticketId), '--summary', 'zmienna'], env)
  814 |   const remove = (env: NodeJS.ProcessEnv = {}): Ran => run(exe('helper-test', 'rs-setup'), ['remove'], env)
  815 |   const refused = (r: Ran): void => {
  816 |     expect.soft(r.code, r.out).toBe(TRAPPED)
  817 |     expect.soft(r.out).toContain('niczego nie zmienił')
  818 |   }
  819 |   const profiler = '{00000000-0000-0000-0000-000000000000}'
  820 |   // Already in the program, whoever took it back from the account meanwhile.
  821 |   for (const name of ['COR_PROFILER', 'cor_enable_profiling', 'COMPlus_Rs', 'APPDOMAIN_MANAGER_RS']) refused(admin({ [name]: profiler }))
  822 |   refused(remove({ COR_PROFILER: profiler }))
  823 |   // In the account, written after the agent has looked.
  824 |   try {
  825 |     ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '${profiler}'`)
  826 |     refused(admin())
  827 |     refused(remove())
  828 |   } finally {
  829 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  830 |   }
  831 |   expect(service(TEST).exists).toBe(true)
  832 |   // Set by an administrator for the whole computer (a program that watches .NET does so): nobody's trick.
  833 |   const machine = `HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment`
  834 |   try {
  835 |     ps(`Set-ItemProperty '${machine}' COR_PROFILER '${profiler}'`)
  836 |     expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', 'f'.repeat(32), '--summary', 'x'], { COR_PROFILER: profiler }).code).toBe(30)
  837 |     refused(admin({ COR_PROFILER: 'inny' }))
  838 |   } finally {
  839 |     ps(`Remove-ItemProperty '${machine}' COR_PROFILER`)
  840 |   }
  841 |   // The ticket was not used up by any of them.
  842 |   expect(admin().code).toBe(0)
  843 | })
  844 | 
  845 | test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  846 |   await ready('helper-test-next')
  847 |   ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  848 |   const agent = Agent.open('helper-test-next')
  849 |   try {
  850 |     const r = await agent.ask('helper.remove')
  851 |     expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  852 |     expect(r.error).toContain('COR_PROFILER')
  853 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER; $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Volatile Environment\\77', 'ReadWriteSubTree', 'Volatile'); $k.SetValue('COR_ENABLE_PROFILING', '0'); $k.Close()`)
  854 |     expect(await agent.ask('helper.remove')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('COR_ENABLE_PROFILING') as unknown })
  855 |   } finally {
  856 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER -ErrorAction SilentlyContinue; Remove-Item 'HKCU:\\Volatile Environment\\77' -ErrorAction SilentlyContinue`)
  857 |     await agent.close()
  858 |   }
  859 |   expect(service(TEST).exists).toBe(true)
  860 | })
  861 | 
  862 | test('zwykła wersja obok testowej: konto z sesji Windowsa i bez poleceń testowych', async () => {
  863 |   await ready('helper-test-next')
  864 |   const agent = Agent.open('helper')
  865 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing', installed: null })
  866 |   expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'brak' })
  867 |   expect(await agent.ask('helper.install')).toMatchObject({ ok: true })
  868 |   expect(JSON.parse(readFileSync(`${REAL.data}\\config.json`, 'utf8'))).toEqual({ owner: me })
  869 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready' })
  870 |   expect(await agent.service('hello')).toMatchObject({ ok: true, test: false })
  871 |   expect(await agent.service('guard.check', { path: PLACE })).toMatchObject({ ok: false, code: 'nieznane' })
  872 |   expect(await agent.service('ticket.test', { summary: 'x' })).toMatchObject({ ok: false, code: 'nieznane' })
  873 |   const started = await agent.service('scan.start', { letter: 'C' })
  874 |   expect(started).toMatchObject({ ok: true })
  875 |   await agent.until((l) => l.type === 'scan.progress')
  876 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  877 |   await agent.until((l) => l.type === 'scan.cancelled')
  878 |   expect(service(TEST).exists).toBe(true)
  879 |   await agent.close()
```