# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> folder zadań założony wcześniej przez obce konto: opóźnionego startu nie da się usunąć
- Location: tests\windows\helper.spec.ts:765:1

# Error details

```
Error: expect(received).toHaveLength(expected)

Expected length: 1
Received length: 0
Received array:  []
```

# Test source

```ts
  652 |   expect(versions()).toEqual([NEXT, NEXT])
  653 |   expect(hello()).toMatchObject({ ok: true, version: NEXT })
  654 | 
  655 |   // Cut off between the two files, whichever of them is the new one: there is no newer helper that works, so the older
  656 |   // program may put its own back.
  657 |   for (const newer of ['rs-admin', 'rs-service']) {
  658 |     await ready('helper-test-next')
  659 |     await stopService(TEST)
  660 |     const older = newer === 'rs-admin' ? 'rs-service' : 'rs-admin'
  661 |     ps(`Copy-Item '${exe('helper-test', older)}' '${TEST.programs}\\${older}.exe' -Force`)
  662 |     const back = install('helper-test')
  663 |     expect(back.code, `${newer}: ${back.out}`).toBe(0)
  664 |     expect(versions(), newer).toEqual([old, old])
  665 |   }
  666 | })
  667 | 
  668 | test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  669 |   await ready('helper-test-next')
  670 |   await stopService(TEST)
  671 |   ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  672 |   expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  673 |   const agent = Agent.open('helper-test-next')
  674 |   const r = await agent.service('hello')
  675 |   expect(r).toMatchObject({ ok: false, code: 'blad' })
  676 |   expect(r.error).toContain('zmienione uprawnienia')
  677 |   expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  678 |   const again = install('helper-test-next')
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
  749 |   const agent = Agent.open('helper-test')
  750 |   const tasks = ((await agent.ask('tasks.list', {}, 180_000)).entries as { path: string }[]).filter((t) => t.path.startsWith(`\\RegulatedSpace Test\\${name}`))
  751 |   await agent.close()
> 752 |   expect(tasks).toHaveLength(1)
      |                 ^ Error: expect(received).toHaveLength(expected)
  753 |   return {
  754 |     task: tasks[0]!.path.split('\\').pop()!,
  755 |     undo: async () => {
  756 |       const again = await Pipe.open(TEST)
  757 |       expect(await again.ask('change.undo', { changeId: (r.change as { id: string }).id })).toMatchObject({ ok: true })
  758 |       again.close()
  759 |       ps(`Remove-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}'`)
  760 |     }
  761 |   }
  762 | }
  763 | const trusted = /^O:(SY|BA)G:\w+D:P(AI)?(\(A;[A-Z]*;[^;]*;;;(SY|BA)\)|\(A;[A-Z]*;(FRFX|0x1200a9);;;BU\))+$/
  764 | 
  765 | test('folder zadań założony wcześniej przez obce konto: opóźnionego startu nie da się usunąć', async () => {
  766 |   await ready()
  767 |   expect(psAs(stranger, `${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null; Say 'założony'`)).toBe('założony')
  768 |   console.log(`folder obcego: ${rightsOf(`$s.GetFolder($own)`)}`)
  769 |   const one = await delayed('RS obcy folder')
  770 |   console.log(`folder po zmianie: ${rightsOf(`$s.GetFolder($own)`)}`)
  771 |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  772 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).DeleteTask('${one.task}', 0); Say 'usunięte'`)).toMatch(/BŁĄD/)
  773 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).CreateFolder('moje', $null) | Out-Null; Say 'założony'`)).toMatch(/BŁĄD/)
  774 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).SetSecurityDescriptor('D:(A;;FA;;;WD)', 0); Say 'zmienione'`)).toMatch(/BŁĄD/)
  775 |   expect(ps(`${SCHEDULER}; $s.GetFolder($own).GetTasks(1).Count`)).toBe('1')
  776 |   await one.undo()
  777 |   expect(existsSync('C:\\Windows\\System32\\Tasks\\RegulatedSpace Test')).toBe(false)
  778 | })
  779 | 
  780 | test('folder zadań z 0.2.0: opóźnienia, które w nim są, zostają takie, jakie były', async () => {
  781 |   await ready()
  782 |   // As 0.2.0 made it: without rights of its own, and a task in it with closed ones.
  783 |   ps(`${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null
  784 |     $xml = '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers/><Principals><Principal id="Author"><GroupId>S-1-5-32-545</GroupId><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Actions Context="Author"><Exec><Command>C:\\Windows\\System32\\where.exe</Command><Arguments>cmd</Arguments></Exec></Actions></Task>'
  785 |     $s.GetFolder('\\').RegisterTask("$own\\stare", $xml, 2, $null, $null, 4, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;BU)') | Out-Null`)
  786 |   const old = `$s.GetFolder($own).GetTask('stare')`
  787 |   const look = (): string => ps(`${SCHEDULER}; $t = ${old}; $t.GetSecurityDescriptor(7); $t.Xml; $t.Enabled`)
  788 |   console.log(`folder z 0.2.0: ${rightsOf(`$s.GetFolder($own)`)}\nzadanie: ${rightsOf(old)}`)
  789 |   const before = look()
  790 |   const one = await delayed('RS nowy wpis')
  791 |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  792 |   expect(look()).toBe(before)
  793 |   // An ordinary account still sees both and the old one still starts.
  794 |   expect(psAs(stranger, `${SCHEDULER}; Say $s.GetFolder($own).GetTasks(0).Count`)).toBe('2')
  795 |   expect(ps(`${SCHEDULER}; ${old}.Run($null) | Out-Null; for ($i = 0; $i -lt 60 -and (${old}).LastTaskResult -ne 0; $i++) { Start-Sleep -Milliseconds 500 }; (${old}).LastTaskResult`)).toBe('0')
  796 |   await one.undo()
  797 |   // Not the helper's own any more, so the folder stays for it.
  798 |   expect(look()).toBe(before)
  799 |   ps(`${SCHEDULER}; $s.GetFolder($own).DeleteTask('stare', 0); $s.GetFolder('\\').DeleteFolder($own, 0)`)
  800 | })
  801 | 
  802 | const TRAPPED = 27
  803 | test('zmienna wstrzykująca kod dopisana w trakcie zgody: rs-setup i rs-admin nic nie robią', async () => {
  804 |   await ready()
  805 |   const pipe = await Pipe.open(TEST)
  806 |   const { ticketId } = await pipe.ask('ticket.test', { summary: 'zmienna' })
  807 |   pipe.close()
  808 |   const admin = (env: NodeJS.ProcessEnv = {}): Ran => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(ticketId), '--summary', 'zmienna'], env)
  809 |   const remove = (env: NodeJS.ProcessEnv = {}): Ran => run(exe('helper-test', 'rs-setup'), ['remove'], env)
  810 |   const refused = (r: Ran): void => {
  811 |     expect.soft(r.code, r.out).toBe(TRAPPED)
  812 |     expect.soft(r.out).toContain('niczego nie zmienił')
  813 |   }
  814 |   const profiler = '{00000000-0000-0000-0000-000000000000}'
  815 |   // Already in the program, whoever took it back from the account meanwhile.
  816 |   for (const name of ['COR_PROFILER', 'cor_enable_profiling', 'COMPlus_Version', 'APPDOMAIN_MANAGER_TYPE']) refused(admin({ [name]: profiler }))
  817 |   refused(remove({ COR_PROFILER: profiler }))
  818 |   // In the account, written after the agent has looked.
  819 |   try {
  820 |     ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '${profiler}'`)
  821 |     refused(admin())
  822 |     refused(remove())
  823 |   } finally {
  824 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  825 |   }
  826 |   expect(service(TEST).exists).toBe(true)
  827 |   // Set by an administrator for the whole computer (a program that watches .NET does so): nobody's trick.
  828 |   const machine = `HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment`
  829 |   try {
  830 |     ps(`Set-ItemProperty '${machine}' COR_PROFILER '${profiler}'`)
  831 |     expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', 'f'.repeat(32), '--summary', 'x'], { COR_PROFILER: profiler }).code).toBe(30)
  832 |     refused(admin({ COR_PROFILER: 'inny' }))
  833 |   } finally {
  834 |     ps(`Remove-ItemProperty '${machine}' COR_PROFILER`)
  835 |   }
  836 |   // The ticket was not used up by any of them.
  837 |   expect(admin().code).toBe(0)
  838 | })
  839 | 
  840 | test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  841 |   await ready('helper-test-next')
  842 |   ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  843 |   const agent = Agent.open('helper-test-next')
  844 |   try {
  845 |     const r = await agent.ask('helper.remove')
  846 |     expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  847 |     expect(r.error).toContain('COR_PROFILER')
  848 |   } finally {
  849 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  850 |     await agent.close()
  851 |   }
  852 |   expect(service(TEST).exists).toBe(true)
```