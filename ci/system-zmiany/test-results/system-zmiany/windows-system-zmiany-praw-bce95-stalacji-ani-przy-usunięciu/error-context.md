# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu
- Location: tests\windows\system-zmiany.spec.ts:1228:1

# Error details

```
Error: trzymany pod drugą nazwą

expect(received).toThrow(expected)

Expected pattern: /EBUSY/

Received function did not throw
```

# Test source

```ts
  1185 |   await remove(1)
  1186 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1187 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  1188 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  1189 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  1190 |   expect(switchOf(p)).toBe(left)
  1191 |   expect(existsSync(taskFile(task))).toBe(true)
  1192 |   // Once more there is only the journal, and it stays again.
  1193 |   expect(setup().code).toBe(1001)
  1194 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1195 | 
  1196 |   await ready()
  1197 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1198 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1199 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1200 |   expect(switchOf(p)).toBe('-')
  1201 |   expect(existsSync(taskFile(task))).toBe(false)
  1202 | 
  1203 |   // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  1204 |   const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1205 |   dropTasks('\\RegulatedSpace Test')
  1206 |   await remove(1)
  1207 |   await ready()
  1208 |   expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  1209 | 
  1210 |   // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  1211 |   const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  1212 |   const busy = await agent.ask('helper.remove', {}, 180_000)
  1213 |   holder.kill()
  1214 |   expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  1215 |   await ready()
  1216 |   expect(await gaps()).toEqual([])
  1217 |   expect(await stateOf(bare.id)).toBe('undone')
  1218 | 
  1219 |   // What cannot be read may be a change in force.
  1220 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  1221 |   await remove(null)
  1222 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1223 |   await ready()
  1224 |   expect(await gaps()).toHaveLength(1)
  1225 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  1226 | })
  1227 | 
  1228 | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  1229 |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  1230 |   const grant = (...folders: string[]): void => {
  1231 |     for (const f of folders) {
  1232 |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  1233 |       if (r.code !== 0) throw new Error(r.out)
  1234 |     }
  1235 |   }
  1236 |   const dropAside = (): void => {
  1237 |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  1238 |   }
  1239 |   try {
  1240 |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
  1241 |       makeEntries()
  1242 |       await ready()
  1243 |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
  1244 |       const c = await done('startup.set', { target: p.id, state: 'off' })
  1245 |       await stopService(TEST)
  1246 |       grant(...folders)
  1247 |       // What such rights let anybody write; its signature is another entry's.
  1248 |       writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
  1249 |       const no = await ask('changes.list')
  1250 |       expect(no).toMatchObject({ ok: false, code: 'blad' })
  1251 |       expect(no.error).toContain('zmienione uprawnienia')
  1252 |       install()
  1253 |       expect(await told(c.id), folders.join()).toEqual(c)
  1254 |       expect(await told(foreign)).toBeUndefined()
  1255 |       expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
  1256 |       rmSync(`${JOURNAL}\\${foreign}.json`)
  1257 |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  1258 |       expect(switchOf(p)).toBe('-')
  1259 |       dropAside()
  1260 |     }
  1261 | 
  1262 |     // A delayed program switched on again: its task is still there, so the change counts.
  1263 |     const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1264 |     set(p.hive, p.switches, p.name, TURNED_ON)
  1265 |     expect(await stateOf(late.id)).toBe('active')
  1266 |     grant(TEST.data)
  1267 |     expect(await agent.ask('helper.remove', {}, 180_000)).toMatchObject({ ok: true, activeChanges: 1 })
  1268 |     expect(readdirSync(TEST.data)).toEqual(['journal'])
  1269 |     await ready()
  1270 |     expect(await stateOf(late.id)).toBe('active')
  1271 |     await done('change.undo', { changeId: late.id })
  1272 |     expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  1273 |     dropAside()
  1274 | 
  1275 |     // Somebody holds an entry (by another name of its file, or the folder could not even be moved) while it has to be taken
  1276 |     // over: nothing is counted as nothing, and the setup that can read it takes it.
  1277 |     const before = switchOf(p)
  1278 |     // As the undone delay above has left it.
  1279 |     expect(before).toBe(TURNED_ON)
  1280 |     const c = await done('startup.set', { target: p.id, state: 'off' }), second = `${HERE}\\drugi wpis.json`
  1281 |     await stopService(TEST)
  1282 |     rmSync(second, { force: true })
  1283 |     linkSync(`${JOURNAL}\\${c.id}.json`, second)
  1284 |     const holder = await holding('hold', second, '600000', 'alone')
> 1285 |     expect(() => readFileSync(`${JOURNAL}\\${c.id}.json`), 'trzymany pod drugą nazwą').toThrow(/EBUSY/)
       |                                                                                        ^ Error: trzymany pod drugą nazwą
  1286 |     grant(TEST.data)
  1287 |     const gone = await agent.ask('helper.remove', {}, 180_000), [old, ...more] = aside(TEST)
  1288 |     expect(more).toEqual([])
  1289 |     expect(gone, `${JSON.stringify(gone)}\ntrzymający: ${holder.exitCode ?? 'działa'}\n${second} plik ${statSync(second, { bigint: true }).ino}\n${journals()}`).toMatchObject({ ok: true, activeChanges: null, left: [old] })
  1290 |     expect(get('HKLM', HELPER_KEY, 'UnknownChanges')).toBe('4:01000000')
  1291 |     await ready()
  1292 |     expect(await told(c.id)).toBeUndefined()
  1293 |     expect(await gaps()).toEqual([expect.stringContaining(`„${old}”`)])
  1294 |     holder.kill()
  1295 |     await stopService(TEST)
  1296 |     install()
  1297 |     expect(await told(c.id)).toEqual(c)
  1298 |     expect(await gaps()).toEqual([])
  1299 |     await done('change.undo', { changeId: c.id })
  1300 |     expect(switchOf(p)).toBe(before)
  1301 |   } finally {
  1302 |     dropAside()
  1303 |     await ready()
  1304 |   }
  1305 | })
  1306 | 
  1307 | test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  1308 |   await agent.close()
  1309 |   await stopService(TEST)
  1310 |   // The service „runs”, but its pipe was made by another program.
  1311 |   run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
  1312 |   expect((await startService(TEST)).state).toBe(4)
  1313 |   // On this account, which may take over any client that lets it: an ordinary one never could.
  1314 |   const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  1315 |   const said: string[] = []
  1316 |   createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  1317 |   const round = async (): Promise<string[]> => {
  1318 |     for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1319 |     expect(said.at(-1)).toBe('czeka')
  1320 |     return said.splice(0).slice(0, -1)
  1321 |   }
  1322 |   try {
  1323 |     await round()
  1324 |     const then = async (work: () => Promise<unknown>): Promise<string[]> => {
  1325 |       const r = await work()
  1326 |       void r
  1327 |       for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1328 |       return said.splice(0).filter((l) => l !== 'czeka')
  1329 |     }
  1330 |     // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
  1331 |     const open = '40120000', tracked = '40160000'
  1332 |     expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
  1333 |     expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1334 |     agent = Agent.open('helper-test')
  1335 |     const answers = await then(async () => {
  1336 |       const r = await ask('changes.list')
  1337 |       expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  1338 |       expect(r.error).toContain('Inny program zajął połączenie')
  1339 |     })
  1340 |     expect(answers.length).toBeGreaterThan(0)
  1341 |     expect(answers.length % 3).toBe(0)
  1342 |     for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1343 |   } finally {
  1344 |     fake.kill()
  1345 |     await stopService(TEST)
  1346 |   }
  1347 | })
  1348 | 
```