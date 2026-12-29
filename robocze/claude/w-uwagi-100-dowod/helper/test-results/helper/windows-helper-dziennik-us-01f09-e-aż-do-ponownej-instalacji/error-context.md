# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> dziennik usługi nie prowadzi zapisu gdzie indziej, a po zmianie praw folderu milknie aż do ponownej instalacji
- Location: tests\windows\helper.spec.ts:872:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

- Expected  - 1
+ Received  + 2

- moje
+ moje2026-12-29T01:04:34.354Z WARN klient 4: linia dłuższa niż 1 MB – rozłączony
+
```

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: ""
Received: "2026-12-29T01:04:34.466Z WARN klient 5: linia dłuższa niż 1 MB – rozłączony
"
```

# Test source

```ts
  795 | 
  796 | test('folder zmian zwykłego konta z dobrymi prawami: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  797 |   await ready('helper-test-next')
  798 |   await stopService(TEST)
  799 |   const changes = `${TEST.data}\\journal\\changes`
  800 |   const right = sddl(changes)
  801 |   // Its owner can give the rights back at any time.
  802 |   ps(`icacls '${changes}' /setowner '*${owner.sid}' | Out-Null`)
  803 |   expect(sddl(changes)).toContain(`O:${owner.sid}`)
  804 |   const agent = Agent.open('helper-test-next')
  805 |   try {
  806 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
  807 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  808 |     const again = install('helper-test-next')
  809 |     expect(again.code, again.out).toBe(0)
  810 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  811 |     expect(sddl(changes)).toBe(right)
  812 |   } finally {
  813 |     await agent.close()
  814 |     for (const old of aside(TEST)) ps(`Remove-Item -Recurse -Force '${old}'`)
  815 |   }
  816 | })
  817 | 
  818 | test('naprawa, która się nie udała, zostawia usługę włączoną', async () => {
  819 |   await ready('helper-test-next')
  820 |   const seals = `${TEST.data}\\seals`
  821 |   const start = (): string => /START_TYPE\s*:\s*(\d)/.exec(run('sc.exe', ['qc', TEST.service]).out)?.[1] ?? ''
  822 |   expect(start()).toBe('3')
  823 |   await stopService(TEST)
  824 |   ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\otwarty.txt', 'a')`)
  825 |   // Windows does not move a folder with an open file, so it cannot be set aside.
  826 |   const open = openSync(`${seals}\\otwarty.txt`, 'r')
  827 |   try {
  828 |     const r = install('helper-test-next')
  829 |     expect(r.code, r.out).toBe(13)
  830 |     expect(start()).toBe('3')
  831 |   } finally {
  832 |     closeSync(open)
  833 |   }
  834 |   const again = install('helper-test-next')
  835 |   expect(again.code, again.out).toBe(0)
  836 |   const agent = Agent.open('helper-test-next')
  837 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  838 |   await agent.close()
  839 |   ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  840 | })
  841 | 
  842 | test('prawa folderu danych zmienione, gdy usługa działa: nie ma biletu, a ponowna instalacja pomaga bez zamykania programu', async () => {
  843 |   await ready('helper-test-next')
  844 |   const pipe = await Pipe.open(TEST), tickets = (): string[] => readdirSync(`${TEST.data}\\tickets`), old = aside(TEST)
  845 |   try {
  846 |     expect(await pipe.ask('ticket.test', { summary: 'przed' })).toMatchObject({ ok: true })
  847 |     const from = Date.now()
  848 |     for (let i = 0; i < 300; i++) await pipe.ask('hello')
  849 |     console.log(`300 poleceń: ${Date.now() - from} ms`)
  850 |     const before = tickets()
  851 |     // What „Kontynuuj” in the Explorer does to it.
  852 |     ps(`icacls '${TEST.data}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  853 |     const r = await pipe.ask('ticket.test', { summary: 'po' })
  854 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  855 |     expect(r.error).toContain('zmienione uprawnienia')
  856 |     expect(tickets()).toEqual(before)
  857 |     const agent = Agent.open('helper-test-next')
  858 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad', error: r.error })
  859 |     // The program is open, so the service runs and holds the very folder that has to be set aside.
  860 |     expect(service(TEST).state).toBe(4)
  861 |     const again = install('helper-test-next')
  862 |     expect(again.code, again.out).toBe(0)
  863 |     expect(aside(TEST).filter((f) => !old.includes(f))).toHaveLength(1)
  864 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  865 |     await agent.close()
  866 |   } finally {
  867 |     pipe.close()
  868 |     for (const f of aside(TEST)) ps(`Remove-Item -Recurse -Force '${f}'`)
  869 |   }
  870 | })
  871 | 
  872 | test('dziennik usługi nie prowadzi zapisu gdzie indziej, a po zmianie praw folderu milknie aż do ponownej instalacji', async () => {
  873 |   await ready('helper-test-next')
  874 |   const held = await Pipe.open(TEST), folder = `${TEST.data}\\log`, log = `${folder}\\service.log`, target = `${PLACE}\\cudzy.txt`
  875 |   // The service writes a line for it, and nobody has to send a command before.
  876 |   const tooLong = async (): Promise<void> => {
  877 |     const p = await Pipe.open(TEST)
  878 |     p.raw(`{"id":1,"cmd":"hello","x":"${'a'.repeat(1024 * 1024)}"}\n`)
  879 |     expect(await p.gone()).toBe(true)
  880 |   }
  881 |   try {
  882 |     await tooLong()
  883 |     expect(readFileSync(log, 'utf8')).toContain('linia dłuższa niż 1 MB')
  884 |     // „Kontynuuj” in the Explorer, and a program of the account that puts a link in place of the log.
  885 |     ps(`icacls '${folder}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  886 |     writeFileSync(target, 'moje')
  887 |     rmSync(log)
  888 |     symlinkSync(target, log, 'file')
  889 |     await tooLong()
  890 |     expect.soft(readFileSync(target, 'utf8')).toBe('moje')
  891 |     rmSync(log)
  892 |     writeFileSync(log, '')
  893 |     expect(await held.ask('hello')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown })
  894 |     await tooLong()
> 895 |     expect.soft(readFileSync(log, 'utf8')).toBe('')
      |                                            ^ Error: expect(received).toBe(expected) // Object.is equality
  896 |     const again = install('helper-test-next')
  897 |     expect(again.code, again.out).toBe(0)
  898 |     held.close()
  899 |     await startService(TEST)
  900 |     const { pid } = service(TEST)
  901 |     await tooLong()
  902 |     const lines = readFileSync(log, 'utf8')
  903 |     expect(lines).toContain(`start ${NEXT}, proces ${pid}`)
  904 |     expect(lines).toContain('linia dłuższa niż 1 MB')
  905 |   } finally {
  906 |     held.close()
  907 |     rmSync(target, { force: true })
  908 |     // The folder with the other rights, which the installation has set aside.
  909 |     ps(`Get-ChildItem '${TEST.data}' -Force -Filter 'log.obcy-*' | Remove-Item -Recurse -Force`)
  910 |   }
  911 | })
  912 | 
  913 | const SCHEDULER = `$s = New-Object -ComObject Schedule.Service; $s.Connect(); $own = '\\RegulatedSpace Test'`
  914 | const rightsOf = (what: string): string => ps(`${SCHEDULER}; ${what}.GetSecurityDescriptor(7)`)
  915 | /** A program every account starts with Windows, delayed by the helper; `undo` takes it all back. */
  916 | async function delayed(name: string): Promise<{ task: string; undo: () => Promise<void> }> {
  917 |   const program = `${PLACE}\\rs opozniony.exe`
  918 |   if (!existsSync(program)) ps(`Copy-Item '${PROGRAMS}\\node.exe' '${program}'`)
  919 |   ps(`Set-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}' '"${program}" -v'`)
  920 |   // The service of the tests ends after a few seconds without a client.
  921 |   await ready()
  922 |   const pipe = await Pipe.open(TEST)
  923 |   const r = await pipe.ask('startup.set', { target: `run-machine:${name}`, state: 'delay', minutes: 5 })
  924 |   pipe.close()
  925 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { state: 'active' } })
  926 |   const { id } = r.change as { id: string }
  927 |   const agent = Agent.open('helper-test')
  928 |   const tasks = ((await agent.ask('tasks.list', {}, 180_000)).entries as { path: string }[]).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\') && t.path.endsWith(`(${id.slice(0, 8)})`))
  929 |   await agent.close()
  930 |   expect(tasks).toHaveLength(1)
  931 |   return {
  932 |     task: tasks[0]!.path.split('\\').pop()!,
  933 |     undo: async () => {
  934 |       await ready()
  935 |       const again = await Pipe.open(TEST)
  936 |       expect(await again.ask('change.undo', { changeId: id })).toMatchObject({ ok: true })
  937 |       again.close()
  938 |       ps(`Remove-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}'`)
  939 |     }
  940 |   }
  941 | }
  942 | /** Whatever a test left there, so that the next one starts with nothing. */
  943 | const noFolder = (): void => void ps(`${SCHEDULER}; try { $f = $s.GetFolder($own); foreach ($t in $f.GetTasks(1)) { $f.DeleteTask($t.Name, 0) }; foreach ($k in $f.GetFolders(0)) { $f.DeleteFolder($k.Name, 0) }; $s.GetFolder('\\').DeleteFolder($own, 0) } catch [IO.FileNotFoundException] { }`)
  944 | const trusted = /^O:(SY|BA)G:\w+D:P(AI)?(\(A;[A-Z]*;[^;]*;;;(SY|BA)\)|\(A;[A-Z]*;(FRFX|0x1200a9);;;BU\))+$/
  945 | 
  946 | test('folder zadań założony wcześniej przez obce konto: opóźnionego startu nie da się usunąć', async () => {
  947 |   await ready()
  948 |   noFolder()
  949 |   expect(psAs(stranger, `${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null; Say 'założony'`)).toBe('założony')
  950 |   console.log(`folder obcego: ${rightsOf(`$s.GetFolder($own)`)}`)
  951 |   const one = await delayed('RS obcy folder')
  952 |   console.log(`folder po zmianie: ${rightsOf(`$s.GetFolder($own)`)}`)
  953 |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  954 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).DeleteTask('${one.task}', 0); Say 'usunięte'`)).toMatch(/BŁĄD/)
  955 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).CreateFolder('moje', $null) | Out-Null; Say 'założony'`)).toMatch(/BŁĄD/)
  956 |   expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).SetSecurityDescriptor('D:(A;;FA;;;WD)', 0); Say 'zmienione'`)).toMatch(/BŁĄD/)
  957 |   expect(ps(`${SCHEDULER}; $s.GetFolder($own).GetTasks(1).Count`)).toBe('1')
  958 |   await one.undo()
  959 |   expect(existsSync('C:\\Windows\\System32\\Tasks\\RegulatedSpace Test')).toBe(false)
  960 | })
  961 | 
  962 | test('folder zadań z 0.2.0: opóźnienia, które w nim są, zostają takie, jakie były', async () => {
  963 |   await ready()
  964 |   noFolder()
  965 |   // As 0.2.0 made it: without rights of its own, and a task in it with closed ones.
  966 |   ps(`${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null
  967 |     $xml = '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers/><Principals><Principal id="Author"><GroupId>S-1-5-32-545</GroupId><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Actions Context="Author"><Exec><Command>C:\\Windows\\System32\\where.exe</Command><Arguments>cmd</Arguments></Exec></Actions></Task>'
  968 |     $s.GetFolder('\\').RegisterTask("$own\\stare", $xml, 2, $null, $null, 4, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;BU)') | Out-Null`)
  969 |   const old = `$s.GetFolder($own).GetTask('stare')`
  970 |   const look = (): string => ps(`${SCHEDULER}; $t = ${old}; $t.GetSecurityDescriptor(7); $t.Xml; $t.Enabled`)
  971 |   console.log(`folder z 0.2.0: ${rightsOf(`$s.GetFolder($own)`)}\nzadanie: ${rightsOf(old)}`)
  972 |   const before = look()
  973 |   const one = await delayed('RS nowy wpis')
  974 |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  975 |   expect(look()).toBe(before)
  976 |   // An ordinary account still sees both and the old one still starts.
  977 |   expect(psAs(stranger, `${SCHEDULER}; Say $s.GetFolder($own).GetTasks(0).Count`)).toBe('2')
  978 |   expect(ps(`${SCHEDULER}; ${old}.Run($null) | Out-Null; for ($i = 0; $i -lt 60 -and (${old}).LastTaskResult -ne 0; $i++) { Start-Sleep -Milliseconds 500 }; (${old}).LastTaskResult`)).toBe('0')
  979 |   await one.undo()
  980 |   // Not the helper's own any more, so the folder stays for it.
  981 |   expect(look()).toBe(before)
  982 |   noFolder()
  983 | })
  984 | 
  985 | const TRAPPED = 27
  986 | test('zmienna wstrzykująca kod dopisana w trakcie zgody: rs-setup i rs-admin nic nie robią', async () => {
  987 |   await ready()
  988 |   const pipe = await Pipe.open(TEST)
  989 |   const { ticketId } = await pipe.ask('ticket.test', { summary: 'zmienna' })
  990 |   pipe.close()
  991 |   const admin = (env: NodeJS.ProcessEnv = {}): Ran => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(ticketId), '--summary', 'zmienna'], env)
  992 |   const remove = (env: NodeJS.ProcessEnv = {}): Ran => run(exe('helper-test', 'rs-setup'), ['remove'], env)
  993 |   const refused = (r: Ran): void => {
  994 |     expect.soft(r.code, r.out).toBe(TRAPPED)
  995 |     expect.soft(r.out).toContain('niczego nie zmienił')
```