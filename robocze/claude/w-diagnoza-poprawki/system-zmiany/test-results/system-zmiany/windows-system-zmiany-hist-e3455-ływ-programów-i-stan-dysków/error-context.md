# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> historia startu, wpływ programów i stan dysków
- Location: tests\windows\system-zmiany.spec.ts:1050:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 2
Received: 1
```

# Test source

```ts
  1005 |   expect(value1).toMatch(/^03000000/)
  1006 |   // The administrator who runs this test has the same entry of its own: that one is not touched, and the change is not theirs.
  1007 |   expect(await stateOf(change.id)).toBeUndefined()
  1008 |   await refused('change.undo', { changeId: change.id }, 'brak')
  1009 |   const p = PLACES[0]!
  1010 |   const own = await done('startup.set', { target: p.id, state: 'off' })
  1011 |   const [other, back, after] = asOwner('Impersonation', '', [JSON.stringify({ id: 4, cmd: 'change.undo', changeId: own.id }), undo.replace('$ID', change.id)], now)
  1012 |   expect(JSON.parse(other!)).toMatchObject({ ok: false, code: 'brak' })
  1013 |   expect(JSON.parse(back!)).toMatchObject({ ok: true, change: { id: change.id, state: 'undone' } })
  1014 |   expect(after).toBe('brak')
  1015 |   await done('change.undo', { changeId: own.id })
  1016 | })
  1017 | 
  1018 | test('zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne', async () => {
  1019 |   const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`, shown = `task:${makeTask('widoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;BU)')}`
  1020 |   const svc = (cmd: string, args: Record<string, unknown>): { send: Record<string, unknown> } => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  1021 |   const off = (target: string): { send: Record<string, unknown> } => svc('task.set', { target, enabled: false })
  1022 |   const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  1023 |   expect(theirs.map((t) => t.id)).toContain(shown)
  1024 |   expect(theirs.map((t) => t.id)).not.toContain(hidden)
  1025 |   const others = theirs.filter((t) => t.id !== shown && !t.microsoft)
  1026 |   const [no, yes, ...rest] = agentAs(owner, 'helper-test', [off(hidden), off(shown), ...others.map((t) => off(t.id))]).answers
  1027 |   expect(no).toMatchObject({ ok: false, code: 'brak' })
  1028 |   expect(yes).toMatchObject({ ok: true })
  1029 |   for (const [i, r] of rest.entries()) expect(['odmowa-test', 'odmowa', 'ostrzezenie'], others[i]!.id).toContain(r.code)
  1030 |   // Whoever may use the helper may undo what is changed for the whole computer.
  1031 |   await done('change.undo', { changeId: (yes!.change as Change).id })
  1032 | })
  1033 | 
  1034 | // A check of what happens, not of the path in Scheduler.Visible: the Windows of the CI answers the same when the service opens
  1035 | // the file by its letter.
  1036 | test('zachowanie: konto, które podmieni swoją literę C:, nadal nie dosięga ukrytego zadania', async () => {
  1037 |   const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`
  1038 |   const letter = `${SHARED}\\litera`, own = `\\Windows\\System32\\Tasks${hidden.slice(5)}`, line = `${SHARED}\\polecenie.json`
  1039 |   mkdirSync(dirname(`${letter}${own}`), { recursive: true })
  1040 |   writeFileSync(`${letter}${own}`, 'x')
  1041 |   writeFileSync(line, JSON.stringify({ id: 2, cmd: 'task.set', target: hidden, enabled: false }))
  1042 |   const [there, answer] = psAs(owner, `& '${RAW}' remap '${TEST.pipe}' '${letter}' '${line}' 'C:${own}' | % { Say $_ }`).split(/\r?\n/)
  1043 |   expect(there).toBe('True')
  1044 |   expect(JSON.parse(answer!)).toMatchObject({ re: 2, ok: false, code: 'brak' })
  1045 |   expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === hidden)).toMatchObject({ enabled: true })
  1046 | })
  1047 | 
  1048 | // ------------------------------------------------------------------ the three readings
  1049 | 
  1050 | test('historia startu, wpływ programów i stan dysków', async () => {
  1051 |   const boots = await ask('boot.history')
  1052 |   expect(boots, JSON.stringify(boots)).toMatchObject({ ok: true })
  1053 |   const rows = boots.rows as BootRow[], gaps = boots.gaps as string[]
  1054 |   console.log(`boot.history: ${JSON.stringify(rows.slice(0, 3))} ${JSON.stringify(gaps)}`)
  1055 |   const theirs = Number(ps("@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 100 -ErrorAction SilentlyContinue).Count"))
  1056 |   const last = Number(ps("$e = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 1; [long](($e.TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds)"))
  1057 |   expect(theirs).toBeGreaterThan(0)
  1058 |   expect(rows.length).toBeGreaterThanOrEqual(theirs)
  1059 |   expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).sort((a, b) => b - a))
  1060 |   expect(rows.some((r) => Math.abs(r.at - last) < 2000 && r.kind !== null)).toBe(true)
  1061 |   // No time without a measurement, and then a sentence.
  1062 |   expect(rows.every((r) => r.ms === null || r.ms > 0)).toBe(true)
  1063 |   if (rows.every((r) => r.ms === null)) expect(gaps.join(' ')).toMatch(/pomiar|ile trwał/)
  1064 | 
  1065 |   // Windows Server has no such log at all: no rows, and a sentence instead of a guess.
  1066 |   const delays = await ask('boot.delays')
  1067 |   console.log(`boot.delays: ${JSON.stringify(delays).slice(0, 2000)}`)
  1068 |   expect(delays).toMatchObject({ ok: true })
  1069 |   const known = ps("if (Get-WinEvent -ListLog 'Microsoft-Windows-Diagnostics-Performance/Operational' -ErrorAction SilentlyContinue) { 'jest' }") === 'jest'
  1070 |   expect(delays.gaps).toEqual(known ? [] : [expect.stringContaining('nie wiadomo, co opóźniało start')])
  1071 |   if (!known) expect(delays.rows).toEqual([])
  1072 |   for (const d of delays.rows as DelayRow[]) expect(d.name.length).toBeGreaterThan(0)
  1073 | 
  1074 |   const folder = 'C:\\Windows\\System32\\wdi\\LogFiles\\StartupInfo'
  1075 |   const file = `${folder}\\${me}_StartupInfo9.xml`, made = !existsSync(folder)
  1076 |   expect(existsSync(file)).toBe(false)
  1077 |   const none = await ask('startup.impact')
  1078 |   expect(none).toMatchObject({ ok: true })
  1079 |   console.log(`startup.impact: ${JSON.stringify(none).slice(0, 300)}`)
  1080 |   if (!(none.rows as unknown[]).length) expect((none.gaps as string[]).join(' ')).toContain('Windows nie zapisał')
  1081 |   const xml = (body: string): string => `<?xml version="1.0" encoding="UTF-16"?><StartupData>${body}</StartupData>`
  1082 |   const one = '<Process Name="C:\\RS\\a.exe" PID="4" StartedInTraceSec="1.0"><CommandLine><![CDATA[a <b>]]></CommandLine><DiskUsage Units="bytes">2048</DiskUsage><CpuUsage Units="us">1500</CpuUsage></Process>'
  1083 |   try {
  1084 |     mkdirSync(folder, { recursive: true })
  1085 |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  1086 |     const r = await ask('startup.impact')
  1087 |     expect(r).toMatchObject({ ok: true, rows: [{ program: 'C:\\RS\\a.exe', diskBytes: 2048, cpuMs: 2 }] satisfies StartupImpactRow[], gaps: [] })
  1088 |     writeFileSync(file, `\ufeff${xml(one).slice(0, 150)}`, 'utf16le')
  1089 |     expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [], gaps: ['Pomiar programów przy ostatnim starcie jest nieczytelny.'] })
  1090 |     // Of a start before the last one.
  1091 |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  1092 |     utimesSync(file, new Date('2020-01-01'), new Date('2020-01-01'))
  1093 |     if (!(none.rows as unknown[]).length) expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [] })
  1094 |   } finally {
  1095 |     rmSync(made ? folder : file, { force: true, recursive: made })
  1096 |   }
  1097 | 
  1098 |   const disks = await ask('disks.health')
  1099 |   expect(disks).toMatchObject({ ok: true })
  1100 |   console.log(`disks.health: ${JSON.stringify(disks.rows)}`)
  1101 |   const health = disks.rows as (Pick<SensorRow, 'id' | 'celsius' | 'detail'> & { health: string | null; key: string | null; serial: boolean | null; numbers: DiskNumbers })[]
  1102 |   expect(health.map((d) => d.id).sort()).toEqual(ps("Get-CimInstance Win32_DiskDrive | % { 'dysk:' + $_.Index }").split(/\r?\n/).sort())
  1103 |   // Two disks are never one and the same in the history.
  1104 |   const keys = health.flatMap((d) => d.key ?? [])
> 1105 |   expect(new Set(keys).size).toBe(keys.length)
       |                              ^ Error: expect(received).toBe(expected) // Object.is equality
  1106 |   for (const d of health) {
  1107 |     expect(['dobry', 'uwaga', 'zly', null]).toContain(d.health)
  1108 |     expect(d.detail).toMatch(/^[A-ZŁŚŻ].*\.$/)
  1109 |     if (d.celsius !== null) expect(d.celsius).toBeGreaterThan(0)
  1110 |     if (d.key !== null) expect(d.key).toMatch(/^[0-9a-f]{16}$/)
  1111 |     expect([true, false, null]).toContain(d.serial)
  1112 |     if (d.key !== null) expect(d.serial).toBe(true)
  1113 |     for (const [name, n] of Object.entries(d.numbers)) expect(n === null || n >= 0, name).toBe(true)
  1114 |   }
  1115 | })
  1116 | 
  1117 | test('dysk, który nie odpowiada: wiersz z powodem po 10 s, a inne polecenia nie czekają', async () => {
  1118 |   await changes()
  1119 |   const started = Date.now()
  1120 |   let took = 0
  1121 |   const health = ask('disks.health', { silent: 0 }).then((r) => {
  1122 |     took = Date.now() - started
  1123 |     return r
  1124 |   })
  1125 |   await changes()
  1126 |   expect(Date.now() - started).toBeLessThan(2000)
  1127 |   const silent = { id: 'dysk:0', celsius: null, health: null, detail: 'Dysk nie odpowiada.', key: null, serial: null, numbers: { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null } }
  1128 |   const rows = (r: Did): Record<string, unknown>[] => r.rows as Record<string, unknown>[]
  1129 |   const first = rows(await health)
  1130 |   expect(first).toContainEqual(silent)
  1131 |   expect(first.filter((d) => d.detail === silent.detail)).toHaveLength(1)
  1132 |   expect(took).toBeGreaterThan(9000)
  1133 |   expect(took).toBeLessThan(14_000)
  1134 |   // Still busy with the last question: nobody waits for it a second time.
  1135 |   const again = Date.now()
  1136 |   expect(rows(await ask('disks.health'))).toContainEqual(silent)
  1137 |   expect(Date.now() - again).toBeLessThan(3000)
  1138 |   await sleep(8000)
  1139 |   expect(rows(await ask('disks.health'))).not.toContainEqual(silent)
  1140 | })
  1141 | 
  1142 | // ------------------------------------------------------------------ a pipe that is not the service's; last, because it breaks the installation
  1143 | 
  1144 | test('usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć', async () => {
  1145 |   const p = PLACES[0]!, machine = PLACES[1]!
  1146 |   const setup = (): { code: number | null } => run(exe('helper-test', 'rs-setup'), ['remove'])
  1147 |   // null = nobody can count them
  1148 |   const remove = async (active: number | null): Promise<void> => {
  1149 |     const r = await agent.ask('helper.remove', {}, 180_000)
  1150 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, exitCode: 0, activeChanges: active, left: [] })
  1151 |     expect(service(TEST).exists).toBe(false)
  1152 |     expect(existsSync(TEST.programs)).toBe(false)
  1153 |     // The key of the signatures stays as long as there is something it has signed.
  1154 |     expect(get('HKLM', `${HELPER_KEY}\\Signature`, 'Key') !== '-').toBe(existsSync(TEST.data))
  1155 |     // What the uninstaller of the app tells: it has no right to look into the folder.
  1156 |     expect(psAs(owner, `$v = Get-ItemProperty 'HKLM:\\${HELPER_KEY}' -ErrorAction SilentlyContinue; Say "$($v.ActiveChanges)|$($v.UnknownChanges)"`)).toBe(`${active || ''}|${active === null ? 1 : ''}`)
  1157 |   }
  1158 |   makeEntries()
  1159 |   for (const c of await changes()) if (c.state === 'active') await done('change.undo', { changeId: c.id })
  1160 | 
  1161 |   // Somebody has switched it on again: there is nothing left to undo, so nothing is left behind.
  1162 |   const gone = await done('startup.set', { target: machine.id, state: 'off' })
  1163 |   set(machine.hive, machine.switches, machine.name, '3:020000000000000000000000')
  1164 |   expect(await stateOf(gone.id)).toBe('changed-elsewhere')
  1165 |   await remove(0)
  1166 |   expect(existsSync(TEST.data)).toBe(false)
  1167 | 
  1168 |   await ready()
  1169 |   expect(await changes()).toEqual([])
  1170 |   const undone = await done('startup.set', { target: machine.id, state: 'off' })
  1171 |   await done('change.undo', { changeId: undone.id })
  1172 |   const kept = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1173 |   const task = (await list<TaskEntry>('tasks.list')).find((t) => t.path.startsWith('\\RegulatedSpace Test\\'))!.path
  1174 |   const left = switchOf(p)
  1175 |   await remove(1)
  1176 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1177 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  1178 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  1179 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  1180 |   expect(switchOf(p)).toBe(left)
  1181 |   expect(existsSync(taskFile(task))).toBe(true)
  1182 |   // Once more there is only the journal, and it stays again.
  1183 |   expect(setup().code).toBe(1001)
  1184 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1185 | 
  1186 |   await ready()
  1187 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1188 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1189 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1190 |   expect(switchOf(p)).toBe('-')
  1191 |   expect(existsSync(taskFile(task))).toBe(false)
  1192 | 
  1193 |   // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  1194 |   const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1195 |   dropTasks('\\RegulatedSpace Test')
  1196 |   await remove(1)
  1197 |   await ready()
  1198 |   expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  1199 | 
  1200 |   // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  1201 |   const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  1202 |   const busy = await agent.ask('helper.remove', {}, 180_000)
  1203 |   holder.kill()
  1204 |   expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  1205 |   await ready()
```