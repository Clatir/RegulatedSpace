# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu
- Location: tests\windows\system-zmiany.spec.ts:1178:1

# Error details

```
Error: {"re":1071,"ok":true,"activeChanges":1,"left":["C:\\ProgramData\\RegulatedSpace Test.obcy-3c14d706"],"exitCode":0}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "activeChanges": null,
+   "activeChanges": 1,
    "left": Array [
      "C:\\ProgramData\\RegulatedSpace Test.obcy-3c14d706",
    ],
    "ok": true,
  }
```

# Test source

```ts
  1135 |   await remove(1)
  1136 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1137 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  1138 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  1139 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  1140 |   expect(switchOf(p)).toBe(left)
  1141 |   expect(existsSync(taskFile(task))).toBe(true)
  1142 |   // Once more there is only the journal, and it stays again.
  1143 |   expect(setup().code).toBe(1001)
  1144 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1145 | 
  1146 |   await ready()
  1147 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1148 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1149 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1150 |   expect(switchOf(p)).toBe('-')
  1151 |   expect(existsSync(taskFile(task))).toBe(false)
  1152 | 
  1153 |   // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  1154 |   const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1155 |   dropTasks('\\RegulatedSpace Test')
  1156 |   await remove(1)
  1157 |   await ready()
  1158 |   expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  1159 | 
  1160 |   // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  1161 |   const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  1162 |   const busy = await agent.ask('helper.remove', {}, 180_000)
  1163 |   holder.kill()
  1164 |   expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  1165 |   await ready()
  1166 |   expect(await gaps()).toEqual([])
  1167 |   expect(await stateOf(bare.id)).toBe('undone')
  1168 | 
  1169 |   // What cannot be read may be a change in force.
  1170 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  1171 |   await remove(null)
  1172 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1173 |   await ready()
  1174 |   expect(await gaps()).toHaveLength(1)
  1175 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  1176 | })
  1177 | 
  1178 | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  1179 |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  1180 |   const grant = (...folders: string[]): void => {
  1181 |     for (const f of folders) {
  1182 |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  1183 |       if (r.code !== 0) throw new Error(r.out)
  1184 |     }
  1185 |   }
  1186 |   const dropAside = (): void => {
  1187 |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  1188 |   }
  1189 |   try {
  1190 |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
  1191 |       makeEntries()
  1192 |       await ready()
  1193 |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
  1194 |       const c = await done('startup.set', { target: p.id, state: 'off' })
  1195 |       await stopService(TEST)
  1196 |       grant(...folders)
  1197 |       // What such rights let anybody write; its signature is another entry's.
  1198 |       writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
  1199 |       const no = await ask('changes.list')
  1200 |       expect(no).toMatchObject({ ok: false, code: 'blad' })
  1201 |       expect(no.error).toContain('zmienione uprawnienia')
  1202 |       install()
  1203 |       expect(await told(c.id), folders.join()).toEqual(c)
  1204 |       expect(await told(foreign)).toBeUndefined()
  1205 |       expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
  1206 |       rmSync(`${JOURNAL}\\${foreign}.json`)
  1207 |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  1208 |       expect(switchOf(p)).toBe('-')
  1209 |       dropAside()
  1210 |     }
  1211 | 
  1212 |     // A delayed program switched on again: its task is still there, so the change counts.
  1213 |     const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1214 |     set(p.hive, p.switches, p.name, TURNED_ON)
  1215 |     expect(await stateOf(late.id)).toBe('active')
  1216 |     grant(TEST.data)
  1217 |     expect(await agent.ask('helper.remove', {}, 180_000)).toMatchObject({ ok: true, activeChanges: 1 })
  1218 |     expect(readdirSync(TEST.data)).toEqual(['journal'])
  1219 |     await ready()
  1220 |     expect(await stateOf(late.id)).toBe('active')
  1221 |     await done('change.undo', { changeId: late.id })
  1222 |     expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  1223 |     dropAside()
  1224 | 
  1225 |     // Somebody holds an entry (by another name of its file, or the folder could not even be moved) while it has to be taken
  1226 |     // over: nothing is counted as nothing, and the setup that can read it takes it.
  1227 |     const c = await done('startup.set', { target: p.id, state: 'off' }), second = `${HERE}\\drugi wpis.json`
  1228 |     await stopService(TEST)
  1229 |     rmSync(second, { force: true })
  1230 |     linkSync(`${JOURNAL}\\${c.id}.json`, second)
  1231 |     const holder = await holding('hold', second, '600000', 'alone')
  1232 |     grant(TEST.data)
  1233 |     const gone = await agent.ask('helper.remove', {}, 180_000), [old, ...more] = aside(TEST)
  1234 |     expect(more).toEqual([])
> 1235 |     expect(gone, JSON.stringify(gone)).toMatchObject({ ok: true, activeChanges: null, left: [old] })
       |                                        ^ Error: {"re":1071,"ok":true,"activeChanges":1,"left":["C:\\ProgramData\\RegulatedSpace Test.obcy-3c14d706"],"exitCode":0}
  1236 |     expect(get('HKLM', HELPER_KEY, 'UnknownChanges')).toBe('4:01000000')
  1237 |     await ready()
  1238 |     expect(await told(c.id)).toBeUndefined()
  1239 |     expect(await gaps()).toEqual([expect.stringContaining(`„${old}”`)])
  1240 |     holder.kill()
  1241 |     await stopService(TEST)
  1242 |     install()
  1243 |     expect(await told(c.id)).toEqual(c)
  1244 |     expect(await gaps()).toEqual([])
  1245 |     await done('change.undo', { changeId: c.id })
  1246 |     expect(switchOf(p)).toBe('-')
  1247 |   } finally {
  1248 |     dropAside()
  1249 |     await ready()
  1250 |   }
  1251 | })
  1252 | 
  1253 | test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  1254 |   await agent.close()
  1255 |   await stopService(TEST)
  1256 |   // The service „runs”, but its pipe was made by another program.
  1257 |   run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
  1258 |   expect((await startService(TEST)).state).toBe(4)
  1259 |   // On this account, which may take over any client that lets it: an ordinary one never could.
  1260 |   const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  1261 |   const said: string[] = []
  1262 |   createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  1263 |   const round = async (): Promise<string[]> => {
  1264 |     for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1265 |     expect(said.at(-1)).toBe('czeka')
  1266 |     return said.splice(0).slice(0, -1)
  1267 |   }
  1268 |   try {
  1269 |     await round()
  1270 |     const then = async (work: () => Promise<unknown>): Promise<string[]> => {
  1271 |       const r = await work()
  1272 |       void r
  1273 |       for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1274 |       return said.splice(0).filter((l) => l !== 'czeka')
  1275 |     }
  1276 |     // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
  1277 |     const open = '40120000', tracked = '40160000'
  1278 |     expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
  1279 |     expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1280 |     agent = Agent.open('helper-test')
  1281 |     const answers = await then(async () => {
  1282 |       const r = await ask('changes.list')
  1283 |       expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  1284 |       expect(r.error).toContain('Inny program zajął połączenie')
  1285 |     })
  1286 |     expect(answers.length).toBeGreaterThan(0)
  1287 |     expect(answers.length % 3).toBe(0)
  1288 |     for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1289 |   } finally {
  1290 |     fake.kill()
  1291 |     await stopService(TEST)
  1292 |   }
  1293 | })
  1294 | 
```