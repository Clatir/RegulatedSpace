# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> dysk, który nie odpowiada: wiersz z powodem po 10 s, a inne polecenia nie czekają
- Location: tests\windows\system-zmiany.spec.ts:1115:1

# Error details

```
Error: expect(received).toContainEqual(expected) // deep equality

Expected value: {"celsius": null, "detail": "Dysk nie odpowiada.", "health": null, "id": "dysk:0"}
Received array: [{"celsius": null, "detail": "Dysk nie odpowiada.", "health": null, "id": "dysk:0", "key": null, "numbers": {"errors": null, "lost": null, "moved": null, "spare": null, "used": null, "waiting": null, "written": null}, "serial": null}, {"celsius": 72, "detail": "Zużycie według producenta: 0%, zapas: 100%.", "health": "dobry", "id": "dysk:1", "key": "edb01e82d8435367", "numbers": {"errors": 0, "lost": null, "moved": null, "spare": 100, "used": 0, "waiting": null, "written": 0}, "serial": true}]
```

# Test source

```ts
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
  1101 |   const health = disks.rows as (Pick<SensorRow, 'id' | 'celsius' | 'detail'> & { health: string | null; key: string | null; numbers: DiskNumbers })[]
  1102 |   expect(health.map((d) => d.id).sort()).toEqual(ps("Get-CimInstance Win32_DiskDrive | % { 'dysk:' + $_.Index }").split(/\r?\n/).sort())
  1103 |   // Two disks are never one and the same in the history.
  1104 |   const keys = health.flatMap((d) => d.key ?? [])
  1105 |   expect(new Set(keys).size).toBe(keys.length)
  1106 |   for (const d of health) {
  1107 |     expect(['dobry', 'uwaga', 'zly', null]).toContain(d.health)
  1108 |     expect(d.detail).toMatch(/^[A-ZŁŚŻ].*\.$/)
  1109 |     if (d.celsius !== null) expect(d.celsius).toBeGreaterThan(0)
  1110 |     if (d.key !== null) expect(d.key).toMatch(/^[0-9a-f]{16}$/)
  1111 |     for (const [name, n] of Object.entries(d.numbers)) expect(n === null || n >= 0, name).toBe(true)
  1112 |   }
  1113 | })
  1114 | 
  1115 | test('dysk, który nie odpowiada: wiersz z powodem po 10 s, a inne polecenia nie czekają', async () => {
  1116 |   await changes()
  1117 |   const started = Date.now()
  1118 |   let took = 0
  1119 |   const health = ask('disks.health', { silent: 0 }).then((r) => {
  1120 |     took = Date.now() - started
  1121 |     return r
  1122 |   })
  1123 |   await changes()
  1124 |   expect(Date.now() - started).toBeLessThan(2000)
  1125 |   const silent = { id: 'dysk:0', celsius: null, health: null, detail: 'Dysk nie odpowiada.' }
  1126 |   const rows = (r: Did): Record<string, unknown>[] => r.rows as Record<string, unknown>[]
  1127 |   const first = rows(await health)
> 1128 |   expect(first).toContainEqual(silent)
       |                 ^ Error: expect(received).toContainEqual(expected) // deep equality
  1129 |   expect(first.filter((d) => d.detail === silent.detail)).toHaveLength(1)
  1130 |   expect(took).toBeGreaterThan(9000)
  1131 |   expect(took).toBeLessThan(14_000)
  1132 |   // Still busy with the last question: nobody waits for it a second time.
  1133 |   const again = Date.now()
  1134 |   expect(rows(await ask('disks.health'))).toContainEqual(silent)
  1135 |   expect(Date.now() - again).toBeLessThan(3000)
  1136 |   await sleep(8000)
  1137 |   expect(rows(await ask('disks.health'))).not.toContainEqual(silent)
  1138 | })
  1139 | 
  1140 | // ------------------------------------------------------------------ a pipe that is not the service's; last, because it breaks the installation
  1141 | 
  1142 | test('usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć', async () => {
  1143 |   const p = PLACES[0]!, machine = PLACES[1]!
  1144 |   const setup = (): { code: number | null } => run(exe('helper-test', 'rs-setup'), ['remove'])
  1145 |   // null = nobody can count them
  1146 |   const remove = async (active: number | null): Promise<void> => {
  1147 |     const r = await agent.ask('helper.remove', {}, 180_000)
  1148 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, exitCode: 0, activeChanges: active, left: [] })
  1149 |     expect(service(TEST).exists).toBe(false)
  1150 |     expect(existsSync(TEST.programs)).toBe(false)
  1151 |     // The key of the signatures stays as long as there is something it has signed.
  1152 |     expect(get('HKLM', `${HELPER_KEY}\\Signature`, 'Key') !== '-').toBe(existsSync(TEST.data))
  1153 |     // What the uninstaller of the app tells: it has no right to look into the folder.
  1154 |     expect(psAs(owner, `$v = Get-ItemProperty 'HKLM:\\${HELPER_KEY}' -ErrorAction SilentlyContinue; Say "$($v.ActiveChanges)|$($v.UnknownChanges)"`)).toBe(`${active || ''}|${active === null ? 1 : ''}`)
  1155 |   }
  1156 |   makeEntries()
  1157 |   for (const c of await changes()) if (c.state === 'active') await done('change.undo', { changeId: c.id })
  1158 | 
  1159 |   // Somebody has switched it on again: there is nothing left to undo, so nothing is left behind.
  1160 |   const gone = await done('startup.set', { target: machine.id, state: 'off' })
  1161 |   set(machine.hive, machine.switches, machine.name, '3:020000000000000000000000')
  1162 |   expect(await stateOf(gone.id)).toBe('changed-elsewhere')
  1163 |   await remove(0)
  1164 |   expect(existsSync(TEST.data)).toBe(false)
  1165 | 
  1166 |   await ready()
  1167 |   expect(await changes()).toEqual([])
  1168 |   const undone = await done('startup.set', { target: machine.id, state: 'off' })
  1169 |   await done('change.undo', { changeId: undone.id })
  1170 |   const kept = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1171 |   const task = (await list<TaskEntry>('tasks.list')).find((t) => t.path.startsWith('\\RegulatedSpace Test\\'))!.path
  1172 |   const left = switchOf(p)
  1173 |   await remove(1)
  1174 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1175 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  1176 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  1177 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  1178 |   expect(switchOf(p)).toBe(left)
  1179 |   expect(existsSync(taskFile(task))).toBe(true)
  1180 |   // Once more there is only the journal, and it stays again.
  1181 |   expect(setup().code).toBe(1001)
  1182 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1183 | 
  1184 |   await ready()
  1185 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1186 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1187 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1188 |   expect(switchOf(p)).toBe('-')
  1189 |   expect(existsSync(taskFile(task))).toBe(false)
  1190 | 
  1191 |   // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  1192 |   const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1193 |   dropTasks('\\RegulatedSpace Test')
  1194 |   await remove(1)
  1195 |   await ready()
  1196 |   expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  1197 | 
  1198 |   // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  1199 |   const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  1200 |   const busy = await agent.ask('helper.remove', {}, 180_000)
  1201 |   holder.kill()
  1202 |   expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  1203 |   await ready()
  1204 |   expect(await gaps()).toEqual([])
  1205 |   expect(await stateOf(bare.id)).toBe('undone')
  1206 | 
  1207 |   // What cannot be read may be a change in force.
  1208 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  1209 |   await remove(null)
  1210 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1211 |   await ready()
  1212 |   expect(await gaps()).toHaveLength(1)
  1213 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  1214 | })
  1215 | 
  1216 | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  1217 |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  1218 |   const grant = (...folders: string[]): void => {
  1219 |     for (const f of folders) {
  1220 |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  1221 |       if (r.code !== 0) throw new Error(r.out)
  1222 |     }
  1223 |   }
  1224 |   const dropAside = (): void => {
  1225 |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  1226 |   }
  1227 |   try {
  1228 |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
```