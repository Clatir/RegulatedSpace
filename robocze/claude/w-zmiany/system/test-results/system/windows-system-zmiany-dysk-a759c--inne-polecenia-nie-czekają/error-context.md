# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> dysk, który nie odpowiada: wiersz z powodem po 10 s, a inne polecenia nie czekają
- Location: tests\windows\system-zmiany.spec.ts:1027:1

# Error details

```
Error: expect(received).toContainEqual(expected) // deep equality

Expected value: {"celsius": null, "detail": "Dysk nie odpowiada.", "health": null, "id": "dysk:0"}
Received array: [{"celsius": 50, "detail": "Zużycie według producenta: 0%, zapas: 0%.", "health": "dobry", "id": "dysk:0"}, {"celsius": 72, "detail": "Zużycie według producenta: 0%, zapas: 100%.", "health": "dobry", "id": "dysk:1"}]
```

# Test source

```ts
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
  967  |   expect(there).toBe('True')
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
> 1040 |   expect(first).toContainEqual(silent)
       |                 ^ Error: expect(received).toContainEqual(expected) // deep equality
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
  1068 |   for (const c of await changes()) if (c.state === 'active') await done('change.undo', { changeId: c.id })
  1069 | 
  1070 |   // Somebody has switched it on again: there is nothing left to undo, so nothing is left behind.
  1071 |   const gone = await done('startup.set', { target: machine.id, state: 'off' })
  1072 |   set(machine.hive, machine.switches, machine.name, '3:020000000000000000000000')
  1073 |   expect(await stateOf(gone.id)).toBe('changed-elsewhere')
  1074 |   await remove(0)
  1075 |   expect(existsSync(TEST.data)).toBe(false)
  1076 | 
  1077 |   await ready()
  1078 |   expect(await changes()).toEqual([])
  1079 |   const undone = await done('startup.set', { target: machine.id, state: 'off' })
  1080 |   await done('change.undo', { changeId: undone.id })
  1081 |   const kept = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1082 |   const task = (await list<TaskEntry>('tasks.list')).find((t) => t.path.startsWith('\\RegulatedSpace Test\\'))!.path
  1083 |   const left = switchOf(p)
  1084 |   await remove(1)
  1085 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1086 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  1087 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  1088 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  1089 |   expect(switchOf(p)).toBe(left)
  1090 |   expect(existsSync(taskFile(task))).toBe(true)
  1091 |   // Once more there is only the journal, and it stays again.
  1092 |   expect(setup().code).toBe(1001)
  1093 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1094 | 
  1095 |   await ready()
  1096 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1097 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1098 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1099 |   expect(switchOf(p)).toBe('-')
  1100 |   expect(existsSync(taskFile(task))).toBe(false)
  1101 | 
  1102 |   // What cannot be read may be a change in force.
  1103 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  1104 |   await remove(0)
  1105 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1106 |   await ready()
  1107 |   expect(await gaps()).toHaveLength(1)
  1108 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  1109 | })
  1110 | 
  1111 | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  1112 |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  1113 |   const grant = (...folders: string[]): void => {
  1114 |     for (const f of folders) {
  1115 |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  1116 |       if (r.code !== 0) throw new Error(r.out)
  1117 |     }
  1118 |   }
  1119 |   const dropAside = (): void => {
  1120 |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  1121 |   }
  1122 |   try {
  1123 |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
  1124 |       makeEntries()
  1125 |       await ready()
  1126 |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
  1127 |       const c = await done('startup.set', { target: p.id, state: 'off' })
  1128 |       await stopService(TEST)
  1129 |       grant(...folders)
  1130 |       // What such rights let anybody write; its signature is another entry's.
  1131 |       writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
  1132 |       const no = await ask('changes.list')
  1133 |       expect(no).toMatchObject({ ok: false, code: 'blad' })
  1134 |       expect(no.error).toContain('zmienione uprawnienia')
  1135 |       install()
  1136 |       expect(await told(c.id), folders.join()).toEqual(c)
  1137 |       expect(await told(foreign)).toBeUndefined()
  1138 |       expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
  1139 |       rmSync(`${JOURNAL}\\${foreign}.json`)
  1140 |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
```