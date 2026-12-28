# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu
- Location: tests\windows\system-zmiany.spec.ts:1197:1

# Error details

```
Error: {"re":1211,"ok":true,"activeChanges":1,"left":["C:\\ProgramData\\RegulatedSpace Test.obcy-21d73487"],"exitCode":0}
C:\rs-test\miejsce\zmiany\drugi wpis.json plik 3377699721933987
--- C:\ProgramData\RegulatedSpace Test\journal\changes
1743f4191cce4ccea553c0c30dea6686.json plik 2533274791802030 nazw 1 zapis 2026-12-28T20:50:25.591Z
1781a24815b149a6ba16a66f5e49af7d.json plik 2251799815092567 nazw 1 zapis 2026-12-28T20:50:25.603Z
4b4659711e264035a3e7d2f9b95416a0.json plik 1970324838381919 nazw 1 zapis 2026-12-28T20:50:25.615Z
6353afa758a74448a1ae9faca3404041.json plik 3940649675356512 nazw 1 zapis 2026-12-28T20:50:25.625Z
781e1da627dc4886b2e8e68054af969f.json plik 3096224745224547 nazw 1 zapis 2026-12-28T20:50:25.636Z
84978710f7bc4fb484b121410c0d0510.json plik 1970324838381924 nazw 1 zapis 2026-12-28T20:50:25.647Z
a877a63bde104b628b58cb135be67ad7.json plik 3377699721935206 nazw 1 zapis 2026-12-28T20:50:25.662Z
bbf55a1f9a994767a420e7ba121a5adc.json plik 1970324838381927 nazw 1 zapis 2026-12-28T20:50:25.684Z
--- C:\ProgramData\RegulatedSpace Test.obcy-21d73487\journal\changes
1743f4191cce4ccea553c0c30dea6686.json plik 1688849861670056 nazw 1 zapis 2026-12-28T20:50:23.420Z
1781a24815b149a6ba16a66f5e49af7d.json plik 3377699721933993 nazw 1 zapis 2026-12-28T20:50:23.430Z
4b4659711e264035a3e7d2f9b95416a0.json plik 2533274791802026 nazw 1 zapis 2026-12-28T20:50:23.442Z
6353afa758a74448a1ae9faca3404041.json plik 2251799815091375 nazw 1 zapis 2026-12-28T20:50:23.454Z
781e1da627dc4886b2e8e68054af969f.json plik 1688849861671265 nazw 1 zapis 2026-12-28T20:50:23.463Z
84978710f7bc4fb484b121410c0d0510.json plik 3377699721933987 nazw 2 zapis 2026-12-28T20:50:25.428Z
a877a63bde104b628b58cb135be67ad7.json plik 1125899908249954 nazw 1 zapis 2026-12-28T20:50:23.477Z
bbf55a1f9a994767a420e7ba121a5adc.json plik 3377699721933979 nazw 1 zapis 2026-12-28T20:50:25.027Z

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "activeChanges": null,
+   "activeChanges": 1,
    "left": Array [
      "C:\\ProgramData\\RegulatedSpace Test.obcy-21d73487",
    ],
    "ok": true,
  }
```

# Test source

```ts
  1155 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1156 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  1157 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  1158 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  1159 |   expect(switchOf(p)).toBe(left)
  1160 |   expect(existsSync(taskFile(task))).toBe(true)
  1161 |   // Once more there is only the journal, and it stays again.
  1162 |   expect(setup().code).toBe(1001)
  1163 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1164 | 
  1165 |   await ready()
  1166 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1167 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1168 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1169 |   expect(switchOf(p)).toBe('-')
  1170 |   expect(existsSync(taskFile(task))).toBe(false)
  1171 | 
  1172 |   // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  1173 |   const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1174 |   dropTasks('\\RegulatedSpace Test')
  1175 |   await remove(1)
  1176 |   await ready()
  1177 |   expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  1178 | 
  1179 |   // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  1180 |   const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  1181 |   const busy = await agent.ask('helper.remove', {}, 180_000)
  1182 |   holder.kill()
  1183 |   expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  1184 |   await ready()
  1185 |   expect(await gaps()).toEqual([])
  1186 |   expect(await stateOf(bare.id)).toBe('undone')
  1187 | 
  1188 |   // What cannot be read may be a change in force.
  1189 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  1190 |   await remove(null)
  1191 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1192 |   await ready()
  1193 |   expect(await gaps()).toHaveLength(1)
  1194 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  1195 | })
  1196 | 
  1197 | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  1198 |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  1199 |   const grant = (...folders: string[]): void => {
  1200 |     for (const f of folders) {
  1201 |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  1202 |       if (r.code !== 0) throw new Error(r.out)
  1203 |     }
  1204 |   }
  1205 |   const dropAside = (): void => {
  1206 |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  1207 |   }
  1208 |   try {
  1209 |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
  1210 |       makeEntries()
  1211 |       await ready()
  1212 |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
  1213 |       const c = await done('startup.set', { target: p.id, state: 'off' })
  1214 |       await stopService(TEST)
  1215 |       grant(...folders)
  1216 |       // What such rights let anybody write; its signature is another entry's.
  1217 |       writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
  1218 |       const no = await ask('changes.list')
  1219 |       expect(no).toMatchObject({ ok: false, code: 'blad' })
  1220 |       expect(no.error).toContain('zmienione uprawnienia')
  1221 |       install()
  1222 |       expect(await told(c.id), folders.join()).toEqual(c)
  1223 |       expect(await told(foreign)).toBeUndefined()
  1224 |       expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
  1225 |       rmSync(`${JOURNAL}\\${foreign}.json`)
  1226 |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  1227 |       expect(switchOf(p)).toBe('-')
  1228 |       dropAside()
  1229 |     }
  1230 | 
  1231 |     // A delayed program switched on again: its task is still there, so the change counts.
  1232 |     const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1233 |     set(p.hive, p.switches, p.name, TURNED_ON)
  1234 |     expect(await stateOf(late.id)).toBe('active')
  1235 |     grant(TEST.data)
  1236 |     expect(await agent.ask('helper.remove', {}, 180_000)).toMatchObject({ ok: true, activeChanges: 1 })
  1237 |     expect(readdirSync(TEST.data)).toEqual(['journal'])
  1238 |     await ready()
  1239 |     expect(await stateOf(late.id)).toBe('active')
  1240 |     await done('change.undo', { changeId: late.id })
  1241 |     expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  1242 |     dropAside()
  1243 | 
  1244 |     // Somebody holds an entry (by another name of its file, or the folder could not even be moved) while it has to be taken
  1245 |     // over: nothing is counted as nothing, and the setup that can read it takes it.
  1246 |     const c = await done('startup.set', { target: p.id, state: 'off' }), second = `${HERE}\\drugi wpis.json`
  1247 |     await stopService(TEST)
  1248 |     rmSync(second, { force: true })
  1249 |     linkSync(`${JOURNAL}\\${c.id}.json`, second)
  1250 |     const holder = await holding('hold', second, '600000', 'alone')
  1251 |     expect(() => readFileSync(`${JOURNAL}\\${c.id}.json`), 'trzymany pod drugą nazwą').toThrow(/EBUSY/)
  1252 |     grant(TEST.data)
  1253 |     const gone = await agent.ask('helper.remove', {}, 180_000), [old, ...more] = aside(TEST)
  1254 |     expect(more).toEqual([])
> 1255 |     expect(gone, `${JSON.stringify(gone)}\n${second} plik ${statSync(second, { bigint: true }).ino}\n${journals()}`).toMatchObject({ ok: true, activeChanges: null, left: [old] })
       |                                                                                                                      ^ Error: {"re":1211,"ok":true,"activeChanges":1,"left":["C:\\ProgramData\\RegulatedSpace Test.obcy-21d73487"],"exitCode":0}
  1256 |     expect(get('HKLM', HELPER_KEY, 'UnknownChanges')).toBe('4:01000000')
  1257 |     await ready()
  1258 |     expect(await told(c.id)).toBeUndefined()
  1259 |     expect(await gaps()).toEqual([expect.stringContaining(`„${old}”`)])
  1260 |     holder.kill()
  1261 |     await stopService(TEST)
  1262 |     install()
  1263 |     expect(await told(c.id)).toEqual(c)
  1264 |     expect(await gaps()).toEqual([])
  1265 |     await done('change.undo', { changeId: c.id })
  1266 |     expect(switchOf(p)).toBe('-')
  1267 |   } finally {
  1268 |     dropAside()
  1269 |     await ready()
  1270 |   }
  1271 | })
  1272 | 
  1273 | test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  1274 |   await agent.close()
  1275 |   await stopService(TEST)
  1276 |   // The service „runs”, but its pipe was made by another program.
  1277 |   run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
  1278 |   expect((await startService(TEST)).state).toBe(4)
  1279 |   // On this account, which may take over any client that lets it: an ordinary one never could.
  1280 |   const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  1281 |   const said: string[] = []
  1282 |   createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  1283 |   const round = async (): Promise<string[]> => {
  1284 |     for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1285 |     expect(said.at(-1)).toBe('czeka')
  1286 |     return said.splice(0).slice(0, -1)
  1287 |   }
  1288 |   try {
  1289 |     await round()
  1290 |     const then = async (work: () => Promise<unknown>): Promise<string[]> => {
  1291 |       const r = await work()
  1292 |       void r
  1293 |       for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1294 |       return said.splice(0).filter((l) => l !== 'czeka')
  1295 |     }
  1296 |     // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
  1297 |     const open = '40120000', tracked = '40160000'
  1298 |     expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
  1299 |     expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1300 |     agent = Agent.open('helper-test')
  1301 |     const answers = await then(async () => {
  1302 |       const r = await ask('changes.list')
  1303 |       expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  1304 |       expect(r.error).toContain('Inny program zajął połączenie')
  1305 |     })
  1306 |     expect(answers.length).toBeGreaterThan(0)
  1307 |     expect(answers.length % 3).toBe(0)
  1308 |     for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1309 |   } finally {
  1310 |     fake.kill()
  1311 |     await stopService(TEST)
  1312 |   }
  1313 | })
  1314 | 
```