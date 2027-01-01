# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> odinstalowanie nie zostawia śladów
- Location: tests\windows\helper.spec.ts:1056:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 1001
```

# Test source

```ts
  962  |   noFolder()
  963  |   // As 0.2.0 made it: without rights of its own, and a task in it with closed ones.
  964  |   ps(`${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null
  965  |     $xml = '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers/><Principals><Principal id="Author"><GroupId>S-1-5-32-545</GroupId><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Actions Context="Author"><Exec><Command>C:\\Windows\\System32\\where.exe</Command><Arguments>cmd</Arguments></Exec></Actions></Task>'
  966  |     $s.GetFolder('\\').RegisterTask("$own\\stare", $xml, 2, $null, $null, 4, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;BU)') | Out-Null`)
  967  |   const old = `$s.GetFolder($own).GetTask('stare')`
  968  |   const look = (): string => ps(`${SCHEDULER}; $t = ${old}; $t.GetSecurityDescriptor(7); $t.Xml; $t.Enabled`)
  969  |   console.log(`folder z 0.2.0: ${rightsOf(`$s.GetFolder($own)`)}\nzadanie: ${rightsOf(old)}`)
  970  |   const before = look()
  971  |   const one = await delayed('RS nowy wpis')
  972  |   expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  973  |   expect(look()).toBe(before)
  974  |   // An ordinary account still sees both and the old one still starts.
  975  |   expect(psAs(stranger, `${SCHEDULER}; Say $s.GetFolder($own).GetTasks(0).Count`)).toBe('2')
  976  |   expect(ps(`${SCHEDULER}; ${old}.Run($null) | Out-Null; for ($i = 0; $i -lt 60 -and (${old}).LastTaskResult -ne 0; $i++) { Start-Sleep -Milliseconds 500 }; (${old}).LastTaskResult`)).toBe('0')
  977  |   await one.undo()
  978  |   // Not the helper's own any more, so the folder stays for it.
  979  |   expect(look()).toBe(before)
  980  |   noFolder()
  981  | })
  982  | 
  983  | const TRAPPED = 27
  984  | test('zmienna wstrzykująca kod dopisana w trakcie zgody: rs-setup i rs-admin nic nie robią', async () => {
  985  |   await ready()
  986  |   const pipe = await Pipe.open(TEST)
  987  |   const { ticketId } = await pipe.ask('ticket.test', { summary: 'zmienna' })
  988  |   pipe.close()
  989  |   const admin = (env: NodeJS.ProcessEnv = {}): Ran => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(ticketId), '--summary', 'zmienna'], env)
  990  |   const remove = (env: NodeJS.ProcessEnv = {}): Ran => run(exe('helper-test', 'rs-setup'), ['remove'], env)
  991  |   const refused = (r: Ran): void => {
  992  |     expect.soft(r.code, r.out).toBe(TRAPPED)
  993  |     expect.soft(r.out).toContain('niczego nie zmienił')
  994  |   }
  995  |   const profiler = '{00000000-0000-0000-0000-000000000000}'
  996  |   // Already in the program, whoever took it back from the account meanwhile.
  997  |   for (const name of ['COR_PROFILER', 'cor_enable_profiling', 'COMPlus_Rs', 'APPDOMAIN_MANAGER_RS']) refused(admin({ [name]: profiler }))
  998  |   refused(remove({ COR_PROFILER: profiler }))
  999  |   // In the account, written after the agent has looked.
  1000 |   try {
  1001 |     ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '${profiler}'`)
  1002 |     refused(admin())
  1003 |     refused(remove())
  1004 |   } finally {
  1005 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  1006 |   }
  1007 |   expect(service(TEST).exists).toBe(true)
  1008 |   // Set by an administrator for the whole computer (a program that watches .NET does so): nobody's trick.
  1009 |   const machine = `HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment`
  1010 |   try {
  1011 |     ps(`Set-ItemProperty '${machine}' COR_PROFILER '${profiler}'`)
  1012 |     expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', 'f'.repeat(32), '--summary', 'x'], { COR_PROFILER: profiler }).code).toBe(30)
  1013 |     refused(admin({ COR_PROFILER: 'inny' }))
  1014 |   } finally {
  1015 |     ps(`Remove-ItemProperty '${machine}' COR_PROFILER`)
  1016 |   }
  1017 |   // The ticket was not used up by any of them.
  1018 |   expect(admin().code).toBe(0)
  1019 | })
  1020 | 
  1021 | test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  1022 |   await ready('helper-test-next')
  1023 |   ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  1024 |   const agent = Agent.open('helper-test-next')
  1025 |   try {
  1026 |     const r = await agent.ask('helper.remove')
  1027 |     expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  1028 |     expect(r.error).toContain('COR_PROFILER')
  1029 |   } finally {
  1030 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  1031 |     await agent.close()
  1032 |   }
  1033 |   expect(service(TEST).exists).toBe(true)
  1034 | })
  1035 | 
  1036 | test('zwykła wersja obok testowej: konto z sesji Windowsa i bez poleceń testowych', async () => {
  1037 |   await ready('helper-test-next')
  1038 |   const agent = Agent.open('helper')
  1039 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing', installed: null })
  1040 |   expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'brak' })
  1041 |   expect(await agent.ask('helper.install')).toMatchObject({ ok: true })
  1042 |   expect(JSON.parse(readFileSync(`${REAL.data}\\config.json`, 'utf8'))).toEqual({ owner: me })
  1043 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready' })
  1044 |   expect(await agent.service('hello')).toMatchObject({ ok: true, test: false })
  1045 |   expect(await agent.service('guard.check', { path: PLACE })).toMatchObject({ ok: false, code: 'nieznane' })
  1046 |   expect(await agent.service('ticket.test', { summary: 'x' })).toMatchObject({ ok: false, code: 'nieznane' })
  1047 |   const started = await agent.service('scan.start', { letter: 'C' })
  1048 |   expect(started).toMatchObject({ ok: true })
  1049 |   await agent.until((l) => l.type === 'scan.progress')
  1050 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  1051 |   await agent.until((l) => l.type === 'scan.cancelled')
  1052 |   expect(service(TEST).exists).toBe(true)
  1053 |   await agent.close()
  1054 | })
  1055 | 
  1056 | test('odinstalowanie nie zostawia śladów', async () => {
  1057 |   const agent = Agent.open('helper')
  1058 |   await agent.service('hello')
  1059 |   expect(await agent.ask('helper.remove')).toMatchObject({ ok: true })
  1060 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing' })
  1061 |   await agent.close()
> 1062 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
       |                                                    ^ Error: expect(received).toBe(expected) // Object.is equality
  1063 |   for (const n of [REAL, TEST]) {
  1064 |     expect(service(n).exists, n.service).toBe(false)
  1065 |     expect(existsSync(n.programs), n.programs).toBe(false)
  1066 |     expect(existsSync(n.data), n.data).toBe(false)
  1067 |     expect(ps(`Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\${n.service}'`)).toBe('False')
  1068 |   }
  1069 |   // A second time there is nothing to do, and that is no failure.
  1070 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
  1071 | })
  1072 | 
```