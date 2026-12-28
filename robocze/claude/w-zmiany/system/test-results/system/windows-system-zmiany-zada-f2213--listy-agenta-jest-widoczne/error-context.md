# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne
- Location: tests\windows\system-zmiany.spec.ts:949:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "True"
Received: "B┼ü─äD C: 5"
```

# Test source

```ts
  867  | 
  868  |   // Changed between the question and the consent.
  869  |   const late = await wait('service.set', { target: id, start: 'manual', ack: true })
  870  |   run('sc.exe', ['config', 'RsZmianyStraz', 'start=', 'delayed-auto'])
  871  |   const theirs = dump()
  872  |   expect(await consent(late)).toMatchObject({ ok: false, code: 'zmienione' })
  873  |   expect(await stateOf(late.changeId)).toBeUndefined()
  874  |   expect(dump()).toBe(theirs)
  875  |   // rs-admin broken off long ago: the service looks for itself.
  876  |   const broken = await wait('service.set', { target: id, start: 'manual', ack: true })
  877  |   const file = `${JOURNAL}\\${broken.changeId}.json`
  878  |   await stopService(TEST)
  879  |   const { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  880  |   expect(signature).toBeTruthy()
  881  |   writeFileSync(file, sealed({ ...entry, state: 'pending', touchedAt: Date.now() - 120_000 }))
  882  |   expect(await stateOf(broken.changeId)).toBe('undone')
  883  |   expect(await consent(broken)).toMatchObject({ ok: false })
  884  |   expect(dump()).toBe(theirs)
  885  | })
  886  | 
  887  | // ------------------------------------------------------------------ whose account
  888  | 
  889  | /** Lines to the pipe from an ordinary account whose own registry is loaded, and its answers. `level`: what it lets the service do. */
  890  | function asOwner(level: string, before: string, lines: string[], after = ''): string[] {
  891  |   const base = `${SHARED}\\konto`
  892  |   rmSync(`${base}.txt`, { force: true })
  893  |   writeFileSync(`${base}.ps1`, `\ufeff$ErrorActionPreference='Stop'
  894  | function Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }
  895  | try {
  896  | ${before}
  897  | $p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', '${level}', 'None')
  898  | $p.Connect(20000)
  899  | $w = New-Object IO.StreamWriter($p, (New-Object Text.UTF8Encoding $false)); $r = New-Object IO.StreamReader($p, (New-Object Text.UTF8Encoding $false))
  900  | $id = ''
  901  | foreach ($l in @(${lines.map((l) => `'${l}'`).join(', ')})) {
  902  |   $w.Write($l.Replace('$ID', $id) + "\`n"); $w.Flush()
  903  |   do { $a = $r.ReadLine() } while ($a -ne $null -and -not $a.Contains('"re":'))
  904  |   Say $a
  905  |   if ($a -match '"change":\\{"id":"([0-9a-f]{32})"') { $id = $Matches[1] }
  906  | }
  907  | $p.Dispose()
  908  | ${after}
  909  | } catch { Say "BŁĄD $($_.Exception.GetBaseException().Message)" }
  910  | `)
  911  |   ps(`$c = New-Object PSCredential('${owner.name}', (ConvertTo-SecureString '${owner.word}' -AsPlainText -Force))
  912  |     Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1' -Credential $c -LoadUserProfile -WindowStyle Hidden -WorkingDirectory '${SHARED}' -Wait`)
  913  |   return readFileSync(`${base}.txt`, 'utf8').trim().split('\n')
  914  | }
  915  | 
  916  | test('zwykłe konto zmienia tylko swoje, a cudzych zmian nie widzi', async () => {
  917  |   await ready()
  918  |   // Holds the service, so that it does not end between the two accounts.
  919  |   await changes()
  920  |   const make = `if (-not (Test-Path 'HKCU:\\${RUN}')) { New-Item 'HKCU:\\${RUN}' -Force | Out-Null }; Set-ItemProperty 'HKCU:\\${RUN}' 'RS konto' '"${PROGRAM}" /konto'`
  921  |   const now = `Say $(if (($k = Get-Item 'HKCU:\\${SWITCH}\\Run' -ErrorAction SilentlyContinue) -and $k.GetValue('RS konto')) { ($k.GetValue('RS konto') | % { $_.ToString('x2') }) -join '' } else { 'brak' })`
  922  |   const mine = 'run-user:RS konto'
  923  |   const off = JSON.stringify({ id: 1, cmd: 'startup.set', target: mine, state: 'off' }), seen = JSON.stringify({ id: 2, cmd: 'changes.list' }), undo = '{"id":3,"cmd":"change.undo","changeId":"$ID"}'
  924  | 
  925  |   // A client that does not lend its rights: the service must not go on with its own.
  926  |   for (const level of ['Identification', 'Anonymous']) {
  927  |     const [said, value] = asOwner(level, make, [off], now)
  928  |     expect(JSON.parse(said!), level).toMatchObject({ re: 1, ok: false, code: 'odmowa' })
  929  |     expect(value).toBe('brak')
  930  |   }
  931  | 
  932  |   const [set1, list1, value1] = asOwner('Impersonation', make, [off, seen], now)
  933  |   const change = (JSON.parse(set1!) as Did).change!
  934  |   expect(change).toMatchObject({ target: mine, name: TITLE, state: 'active' })
  935  |   expect((JSON.parse(list1!) as { entries: Change[] }).entries).toContainEqual(change)
  936  |   expect(value1).toMatch(/^03000000/)
  937  |   // The administrator who runs this test has the same entry of its own: that one is not touched, and the change is not theirs.
  938  |   expect(await stateOf(change.id)).toBeUndefined()
  939  |   await refused('change.undo', { changeId: change.id }, 'brak')
  940  |   const p = PLACES[0]!
  941  |   const own = await done('startup.set', { target: p.id, state: 'off' })
  942  |   const [other, back, after] = asOwner('Impersonation', '', [JSON.stringify({ id: 4, cmd: 'change.undo', changeId: own.id }), undo.replace('$ID', change.id)], now)
  943  |   expect(JSON.parse(other!)).toMatchObject({ ok: false, code: 'brak' })
  944  |   expect(JSON.parse(back!)).toMatchObject({ ok: true, change: { id: change.id, state: 'undone' } })
  945  |   expect(after).toBe('brak')
  946  |   await done('change.undo', { changeId: own.id })
  947  | })
  948  | 
  949  | test('zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne', async () => {
  950  |   const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`, shown = `task:${makeTask('widoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;BU)')}`
  951  |   const svc = (cmd: string, args: Record<string, unknown>): { send: Record<string, unknown> } => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  952  |   const off = (target: string): { send: Record<string, unknown> } => svc('task.set', { target, enabled: false })
  953  |   const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  954  |   expect(theirs.map((t) => t.id)).toContain(shown)
  955  |   expect(theirs.map((t) => t.id)).not.toContain(hidden)
  956  |   const others = theirs.filter((t) => t.id !== shown && !t.microsoft)
  957  |   const [no, yes, ...rest] = agentAs(owner, 'helper-test', [off(hidden), off(shown), ...others.map((t) => off(t.id))]).answers
  958  |   expect(no).toMatchObject({ ok: false, code: 'brak' })
  959  |   expect(yes).toMatchObject({ ok: true })
  960  |   for (const [i, r] of rest.entries()) expect(['odmowa-test', 'odmowa', 'ostrzezenie'], others[i]!.id).toContain(r.code)
  961  |   // An account can turn its own letter C: into any folder: what it then „sees” there does not count.
  962  |   const letter = `${SHARED}\\litera`, own = `\\Windows\\System32\\Tasks${hidden.slice(5)}`, line = `${SHARED}\\polecenie.json`
  963  |   mkdirSync(dirname(`${letter}${own}`), { recursive: true })
  964  |   writeFileSync(`${letter}${own}`, 'x')
  965  |   writeFileSync(line, JSON.stringify({ id: 2, cmd: 'task.set', target: hidden, enabled: false }))
  966  |   const [there, answer] = psAs(owner, `& '${RAW}' remap '${TEST.pipe}' '${letter}' '${line}' 'C:${own}' | % { Say $_ }`).split(/\r?\n/)
> 967  |   expect(there).toBe('True')
       |                 ^ Error: expect(received).toBe(expected) // Object.is equality
  968  |   expect(JSON.parse(answer!)).toMatchObject({ re: 2, ok: false, code: 'brak' })
  969  |   expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === hidden)).toMatchObject({ enabled: true })
  970  |   // Whoever may use the helper may undo what is changed for the whole computer.
  971  |   await done('change.undo', { changeId: (yes!.change as Change).id })
  972  | })
  973  | 
  974  | // ------------------------------------------------------------------ the three readings
  975  | 
  976  | test('historia startu, wpływ programów i stan dysków', async () => {
  977  |   const boots = await ask('boot.history')
  978  |   expect(boots, JSON.stringify(boots)).toMatchObject({ ok: true })
  979  |   const rows = boots.rows as BootRow[], gaps = boots.gaps as string[]
  980  |   console.log(`boot.history: ${JSON.stringify(rows.slice(0, 3))} ${JSON.stringify(gaps)}`)
  981  |   const theirs = Number(ps("@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 100 -ErrorAction SilentlyContinue).Count"))
  982  |   const last = Number(ps("$e = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 1; [long](($e.TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds)"))
  983  |   expect(theirs).toBeGreaterThan(0)
  984  |   expect(rows.length).toBeGreaterThanOrEqual(theirs)
  985  |   expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).sort((a, b) => b - a))
  986  |   expect(rows.some((r) => Math.abs(r.at - last) < 2000 && r.kind !== null)).toBe(true)
  987  |   // No time without a measurement, and then a sentence.
  988  |   expect(rows.every((r) => r.ms === null || r.ms > 0)).toBe(true)
  989  |   if (rows.every((r) => r.ms === null)) expect(gaps.join(' ')).toMatch(/pomiar|ile trwał/)
  990  | 
  991  |   const folder = 'C:\\Windows\\System32\\wdi\\LogFiles\\StartupInfo'
  992  |   const file = `${folder}\\${me}_StartupInfo9.xml`, made = !existsSync(folder)
  993  |   expect(existsSync(file)).toBe(false)
  994  |   const none = await ask('startup.impact')
  995  |   expect(none).toMatchObject({ ok: true })
  996  |   console.log(`startup.impact: ${JSON.stringify(none).slice(0, 300)}`)
  997  |   if (!(none.rows as unknown[]).length) expect((none.gaps as string[]).join(' ')).toContain('Windows nie zapisał')
  998  |   const xml = (body: string): string => `<?xml version="1.0" encoding="UTF-16"?><StartupData>${body}</StartupData>`
  999  |   const one = '<Process Name="C:\\RS\\a.exe" PID="4" StartedInTraceSec="1.0"><CommandLine><![CDATA[a <b>]]></CommandLine><DiskUsage Units="bytes">2048</DiskUsage><CpuUsage Units="us">1500</CpuUsage></Process>'
  1000 |   try {
  1001 |     mkdirSync(folder, { recursive: true })
  1002 |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  1003 |     const r = await ask('startup.impact')
  1004 |     expect(r).toMatchObject({ ok: true, rows: [{ program: 'C:\\RS\\a.exe', diskBytes: 2048, cpuMs: 2 }] satisfies StartupImpactRow[], gaps: [] })
  1005 |     writeFileSync(file, `\ufeff${xml(one).slice(0, 150)}`, 'utf16le')
  1006 |     expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [], gaps: ['Pomiar programów przy ostatnim starcie jest nieczytelny.'] })
  1007 |     // Of a start before the last one.
  1008 |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  1009 |     utimesSync(file, new Date('2020-01-01'), new Date('2020-01-01'))
  1010 |     if (!(none.rows as unknown[]).length) expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [] })
  1011 |   } finally {
  1012 |     rmSync(made ? folder : file, { force: true, recursive: made })
  1013 |   }
  1014 | 
  1015 |   const disks = await ask('disks.health')
  1016 |   expect(disks).toMatchObject({ ok: true })
  1017 |   console.log(`disks.health: ${JSON.stringify(disks.rows)}`)
  1018 |   const health = disks.rows as (Pick<SensorRow, 'id' | 'celsius' | 'detail'> & { health: string | null })[]
  1019 |   expect(health.map((d) => d.id).sort()).toEqual(ps("Get-CimInstance Win32_DiskDrive | % { 'dysk:' + $_.Index }").split(/\r?\n/).sort())
  1020 |   for (const d of health) {
  1021 |     expect(['dobry', 'uwaga', 'zly', null]).toContain(d.health)
  1022 |     expect(d.detail).toMatch(/^[A-ZŁŚŻ].*\.$/)
  1023 |     if (d.celsius !== null) expect(d.celsius).toBeGreaterThan(0)
  1024 |   }
  1025 | })
  1026 | 
  1027 | test('dysk, który nie odpowiada: wiersz z powodem po 10 s, a inne polecenia nie czekają', async () => {
  1028 |   await changes()
  1029 |   const started = Date.now()
  1030 |   let took = 0
  1031 |   const health = ask('disks.health', { silent: 0 }).then((r) => {
  1032 |     took = Date.now() - started
  1033 |     return r
  1034 |   })
  1035 |   await changes()
  1036 |   expect(Date.now() - started).toBeLessThan(2000)
  1037 |   const silent = { id: 'dysk:0', celsius: null, health: null, detail: 'Dysk nie odpowiada.' }
  1038 |   const rows = (r: Did): Record<string, unknown>[] => r.rows as Record<string, unknown>[]
  1039 |   const first = rows(await health)
  1040 |   expect(first).toContainEqual(silent)
  1041 |   expect(first.filter((d) => d.detail === silent.detail)).toHaveLength(1)
  1042 |   expect(took).toBeGreaterThan(9000)
  1043 |   expect(took).toBeLessThan(14_000)
  1044 |   // Still busy with the last question: nobody waits for it a second time.
  1045 |   const again = Date.now()
  1046 |   expect(rows(await ask('disks.health'))).toContainEqual(silent)
  1047 |   expect(Date.now() - again).toBeLessThan(3000)
  1048 |   await sleep(8000)
  1049 |   expect(rows(await ask('disks.health'))).not.toContainEqual(silent)
  1050 | })
  1051 | 
  1052 | // ------------------------------------------------------------------ a pipe that is not the service's; last, because it breaks the installation
  1053 | 
  1054 | test('usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć', async () => {
  1055 |   const p = PLACES[0]!, machine = PLACES[1]!
  1056 |   const setup = (): { code: number | null } => run(exe('helper-test', 'rs-setup'), ['remove'])
  1057 |   const remove = async (active: number): Promise<void> => {
  1058 |     const r = await agent.ask('helper.remove', {}, 180_000)
  1059 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, exitCode: 0, activeChanges: active })
  1060 |     expect(service(TEST).exists).toBe(false)
  1061 |     expect(existsSync(TEST.programs)).toBe(false)
  1062 |     // The key of the signatures stays as long as there is something it has signed.
  1063 |     expect(get('HKLM', `${HELPER_KEY}\\Signature`, 'Key') !== '-').toBe(existsSync(TEST.data))
  1064 |     // What the uninstaller of the app tells: it has no right to look into the folder.
  1065 |     expect(psAs(owner, `$v = Get-ItemProperty 'HKLM:\\${HELPER_KEY}' -ErrorAction SilentlyContinue; Say "$($v.ActiveChanges)"`)).toBe(active ? String(active) : '')
  1066 |   }
  1067 |   makeEntries()
```