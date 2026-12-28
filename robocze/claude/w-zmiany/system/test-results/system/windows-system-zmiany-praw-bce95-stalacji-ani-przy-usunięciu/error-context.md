# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu
- Location: tests\windows\system-zmiany.spec.ts:1201:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "-"
Received: "3:020000000000000000000000"
```

# Test source

```ts
  1170 |   expect(get('HKLM', HELPER_KEY, 'ActiveChanges')).toBe('-')
  1171 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  1172 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  1173 |   expect(switchOf(p)).toBe('-')
  1174 |   expect(existsSync(taskFile(task))).toBe(false)
  1175 | 
  1176 |   // Without its task a delayed program does not start at all, and only the journal can give the autostart back.
  1177 |   const bare = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1178 |   dropTasks('\\RegulatedSpace Test')
  1179 |   await remove(1)
  1180 |   await ready()
  1181 |   expect(await done('change.undo', { changeId: bare.id })).toEqual({ ...bare, state: 'undone' })
  1182 | 
  1183 |   // A file somebody holds keeps the journal on the disk: then its key stays as well, for the next installation.
  1184 |   const holder = await holding('hold', `${TEST.data}\\config.json`, '600000')
  1185 |   const busy = await agent.ask('helper.remove', {}, 180_000)
  1186 |   holder.kill()
  1187 |   expect(busy).toMatchObject({ ok: false, error: expect.stringContaining('część jego plików była zajęta') as unknown })
  1188 |   await ready()
  1189 |   expect(await gaps()).toEqual([])
  1190 |   expect(await stateOf(bare.id)).toBe('undone')
  1191 | 
  1192 |   // What cannot be read may be a change in force.
  1193 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  1194 |   await remove(null)
  1195 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  1196 |   await ready()
  1197 |   expect(await gaps()).toHaveLength(1)
  1198 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  1199 | })
  1200 | 
  1201 | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  1202 |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  1203 |   const grant = (...folders: string[]): void => {
  1204 |     for (const f of folders) {
  1205 |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  1206 |       if (r.code !== 0) throw new Error(r.out)
  1207 |     }
  1208 |   }
  1209 |   const dropAside = (): void => {
  1210 |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  1211 |   }
  1212 |   try {
  1213 |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
  1214 |       makeEntries()
  1215 |       await ready()
  1216 |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
  1217 |       const c = await done('startup.set', { target: p.id, state: 'off' })
  1218 |       await stopService(TEST)
  1219 |       grant(...folders)
  1220 |       // What such rights let anybody write; its signature is another entry's.
  1221 |       writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
  1222 |       const no = await ask('changes.list')
  1223 |       expect(no).toMatchObject({ ok: false, code: 'blad' })
  1224 |       expect(no.error).toContain('zmienione uprawnienia')
  1225 |       install()
  1226 |       expect(await told(c.id), folders.join()).toEqual(c)
  1227 |       expect(await told(foreign)).toBeUndefined()
  1228 |       expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
  1229 |       rmSync(`${JOURNAL}\\${foreign}.json`)
  1230 |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  1231 |       expect(switchOf(p)).toBe('-')
  1232 |       dropAside()
  1233 |     }
  1234 | 
  1235 |     // A delayed program switched on again: its task is still there, so the change counts.
  1236 |     const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1237 |     set(p.hive, p.switches, p.name, TURNED_ON)
  1238 |     expect(await stateOf(late.id)).toBe('active')
  1239 |     grant(TEST.data)
  1240 |     expect(await agent.ask('helper.remove', {}, 180_000)).toMatchObject({ ok: true, activeChanges: 1 })
  1241 |     expect(readdirSync(TEST.data)).toEqual(['journal'])
  1242 |     await ready()
  1243 |     expect(await stateOf(late.id)).toBe('active')
  1244 |     await done('change.undo', { changeId: late.id })
  1245 |     expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  1246 |     dropAside()
  1247 | 
  1248 |     // Somebody holds an entry (by another name of its file, or the folder could not even be moved) while it has to be taken
  1249 |     // over: nothing is counted as nothing, and the setup that can read it takes it.
  1250 |     const c = await done('startup.set', { target: p.id, state: 'off' }), second = `${HERE}\\drugi wpis.json`
  1251 |     await stopService(TEST)
  1252 |     rmSync(second, { force: true })
  1253 |     linkSync(`${JOURNAL}\\${c.id}.json`, second)
  1254 |     const holder = await holding('hold', second, '600000', 'alone')
  1255 |     expect(() => readFileSync(`${JOURNAL}\\${c.id}.json`), 'trzymany pod drugą nazwą').toThrow(/EBUSY/)
  1256 |     grant(TEST.data)
  1257 |     const gone = await agent.ask('helper.remove', {}, 180_000), [old, ...more] = aside(TEST)
  1258 |     expect(more).toEqual([])
  1259 |     expect(gone, `${JSON.stringify(gone)}\ntrzymający: ${holder.exitCode ?? 'działa'}\n${second} plik ${statSync(second, { bigint: true }).ino}\n${journals()}`).toMatchObject({ ok: true, activeChanges: null, left: [old] })
  1260 |     expect(get('HKLM', HELPER_KEY, 'UnknownChanges')).toBe('4:01000000')
  1261 |     await ready()
  1262 |     expect(await told(c.id)).toBeUndefined()
  1263 |     expect(await gaps()).toEqual([expect.stringContaining(`„${old}”`)])
  1264 |     holder.kill()
  1265 |     await stopService(TEST)
  1266 |     install()
  1267 |     expect(await told(c.id)).toEqual(c)
  1268 |     expect(await gaps()).toEqual([])
  1269 |     await done('change.undo', { changeId: c.id })
> 1270 |     expect(switchOf(p)).toBe('-')
       |                         ^ Error: expect(received).toBe(expected) // Object.is equality
  1271 |   } finally {
  1272 |     dropAside()
  1273 |     await ready()
  1274 |   }
  1275 | })
  1276 | 
  1277 | test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  1278 |   await agent.close()
  1279 |   await stopService(TEST)
  1280 |   // The service „runs”, but its pipe was made by another program.
  1281 |   run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
  1282 |   expect((await startService(TEST)).state).toBe(4)
  1283 |   // On this account, which may take over any client that lets it: an ordinary one never could.
  1284 |   const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  1285 |   const said: string[] = []
  1286 |   createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  1287 |   const round = async (): Promise<string[]> => {
  1288 |     for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1289 |     expect(said.at(-1)).toBe('czeka')
  1290 |     return said.splice(0).slice(0, -1)
  1291 |   }
  1292 |   try {
  1293 |     await round()
  1294 |     const then = async (work: () => Promise<unknown>): Promise<string[]> => {
  1295 |       const r = await work()
  1296 |       void r
  1297 |       for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1298 |       return said.splice(0).filter((l) => l !== 'czeka')
  1299 |     }
  1300 |     // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
  1301 |     const open = '40120000', tracked = '40160000'
  1302 |     expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
  1303 |     expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1304 |     agent = Agent.open('helper-test')
  1305 |     const answers = await then(async () => {
  1306 |       const r = await ask('changes.list')
  1307 |       expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  1308 |       expect(r.error).toContain('Inny program zajął połączenie')
  1309 |     })
  1310 |     expect(answers.length).toBeGreaterThan(0)
  1311 |     expect(answers.length % 3).toBe(0)
  1312 |     for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1313 |   } finally {
  1314 |     fake.kill()
  1315 |     await stopService(TEST)
  1316 |   }
  1317 | })
  1318 | 
```