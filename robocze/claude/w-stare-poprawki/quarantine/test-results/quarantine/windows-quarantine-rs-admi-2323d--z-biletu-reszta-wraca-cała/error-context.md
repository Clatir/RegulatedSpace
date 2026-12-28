# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała
- Location: tests\windows\quarantine.spec.ts:1280:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 50
Received: 32
```

# Test source

```ts
  1223 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  1224 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  1225 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  1226 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  1227 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  1228 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  1229 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  1230 |     const rest = await list()
  1231 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  1232 |     await back(...rest.map((i) => i.id))
  1233 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  1234 |     if (code === 0) break
  1235 |     points++
  1236 |   }
  1237 |   say(`przerwania usuwania w punktach: ${points}`)
  1238 |   expect(points).toBeGreaterThanOrEqual(10)
  1239 | })
  1240 | 
  1241 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  1242 |   test.setTimeout(30 * 60_000)
  1243 |   const random = chance(SEED)
  1244 |   let cut = 0
  1245 |   let half = 0
  1246 |   let tries = 0
  1247 |   const took = { 'q.put': 0, 'q.restore': 0 }
  1248 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  1249 |     const what = n % 2 ? 'q.restore' : 'q.put'
  1250 |     const v = victims('Losowe', 40, 3, `los${n}`)
  1251 |     const items = (await measure(...v.paths)).map(exact)
  1252 |     const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  1253 |     const { pid } = await good('hello')
  1254 |     const from = Date.now()
  1255 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  1256 |     // The first two only measure the time.
  1257 |     const delay = n < 2 ? -1 : moment(random, took[what])
  1258 |     if (delay >= 0) {
  1259 |       tries++
  1260 |       await sleep(delay)
  1261 |       run('taskkill.exe', ['/F', '/PID', String(pid)])
  1262 |       await pipe.gone()
  1263 |     }
  1264 |     const ms = await answer
  1265 |     if (delay < 0) took[what] = ms
  1266 |     else if (!ms) cut++
  1267 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  1268 |     await ready()
  1269 |     const kept = await list()
  1270 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  1271 |     if (kept.length && kept.length < v.paths.length) half++
  1272 |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
  1273 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  1274 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  1275 |   }
  1276 |   say(`usługa zabita ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  1277 |   expect(cut).toBe(CUTS)
  1278 | })
  1279 | 
  1280 | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  1281 |   test.setTimeout(30 * 60_000)
  1282 |   const random = chance(SEED + 1)
  1283 |   let cut = 0
  1284 |   let half = 0
  1285 |   let tries = 0
  1286 |   let took = 0
  1287 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  1288 |     const v = victims('Losowe', 24, 12, `adm${n}`)
  1289 |     const beside = victims('Obok', 2, 2, `ob${n}`)
  1290 |     const moved = await put(...v.paths, ...beside.paths)
  1291 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  1292 |     const t = await ticket(...ids)
  1293 |     const from = Date.now()
  1294 |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  1295 |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  1296 |     // The first start of the program is slow, the second one is measured.
  1297 |     const delay = n < 2 ? -1 : Math.floor(random() * took)
  1298 |     if (delay >= 0) {
  1299 |       tries++
  1300 |       await sleep(delay)
  1301 |       child.kill()
  1302 |     }
  1303 |     const code = await end
  1304 |     if (delay < 0) took = Date.now() - from
  1305 |     else if (code !== 0) cut++
  1306 |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  1307 |     expect(textsBelow(v.dir), why).toEqual([])
  1308 |     const kept = await list()
  1309 |     const texts = textsKept()
  1310 |     expect(new Set(texts).size, why).toBe(texts.length)
  1311 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  1312 |     const left = kept.filter((i) => ids.includes(i.id))
  1313 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  1314 |     // One time it is finished, the other time what is left comes back.
  1315 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  1316 |     const rest = await list()
  1317 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  1318 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  1319 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  1320 |     expect(held(), why).toEqual([])
  1321 |   }
  1322 |   say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
> 1323 |   expect(cut).toBe(CUTS)
       |               ^ Error: expect(received).toBe(expected) // Object.is equality
  1324 | })
  1325 | 
  1326 | // ------------------------------------------------------------------ the journal, the system disk
  1327 | 
  1328 | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  1329 |   const dir = fresh('Dziennik')
  1330 |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  1331 |   const [a] = await put(file(`${dir}\\a`))
  1332 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  1333 |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  1334 |   const [b] = await put(file(`${dir}\\b`))
  1335 |   await back(a!.id!)
  1336 |   const page = await good('journal.list', { offset: 0, limit: 2 })
  1337 |   expect(page.total).toBe(Number(total) + 3)
  1338 |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  1339 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  1340 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  1341 |   await back(b!.id!)
  1342 | })
  1343 | 
  1344 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  1345 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  1346 |   await ready(PLACE)
  1347 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  1348 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  1349 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  1350 |   const before = outside.map((p) => snap(p))
  1351 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  1352 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  1353 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  1354 |   }
  1355 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  1356 |   expect(outside.map((p) => snap(p))).toEqual(before)
  1357 |   // The quarantine of the other disk does not exist for it either.
  1358 |   expect(await list()).toEqual([])
  1359 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1360 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1361 |   // Inside it works, on the disk Windows runs from.
  1362 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1363 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1364 |   const t = await ticket(near!.id!)
  1365 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1366 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1367 |   expect(purge(t)).toBe(50)
  1368 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1369 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1370 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1371 |   await ready()
  1372 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1373 | })
  1374 | 
  1375 | test('zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna', async () => {
  1376 |   const dir = fresh('Zwykla')
  1377 |   const plain = `${DRIVE}$RegulatedSpace.Quarantine`
  1378 |   const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  1379 |   expect(setup('install')).toBe(0)
  1380 |   const agent = Agent.open('helper')
  1381 |   try {
  1382 |     mkdirSync(`${dir}\\Folder`)
  1383 |     file(`${dir}\\Folder\\w środku`, 'w środku')
  1384 |     const paths = [`${dir}\\Folder`, file(`${dir}\\plik.txt`, 'plik')]
  1385 |     const before = snap(dir)
  1386 |     const { items } = (await agent.ask('files.measure', { paths })) as unknown as { items: Measured[] }
  1387 |     const { results } = (await agent.service('q.put', { items: items.map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1388 |     expect(results.map((r) => r.error)).toEqual([undefined, undefined])
  1389 |     const [folder, alone] = results.map((r) => r.id!)
  1390 |     expect(readdirSync(plain).sort()).toEqual([folder, alone].sort())
  1391 |     expect(sddl(plain)).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1392 |     // The two versions do not see each other's things.
  1393 |     expect(await list()).toEqual([])
  1394 |     expect(await agent.service('q.list')).toMatchObject({ ok: true, total: 2, gaps: [] })
  1395 |     // With a number no file has: were the rules not there, this would still not move anything.
  1396 |     const system = ['C:\\Windows', 'C:\\Windows\\notepad.exe', 'C:\\Program Files', 'C:\\Users', 'C:\\ProgramData\\Microsoft', `${REAL.programs}\\rs-service.exe`]
  1397 |     const no = (await agent.service('q.put', { items: system.map((path) => ({ path, record: 5, seq: 9999, bytes: 0, files: 0 })), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1398 |     expect(no.results.map((r) => r.code)).toEqual(system.map(() => 'odmowa'))
  1399 |     expect(setup('remove')).toBe(19)
  1400 |     expect((await agent.service('q.restore', { ids: [folder, alone] })).results).toEqual([{ id: folder, path: paths[0] }, { id: alone, path: paths[1] }])
  1401 |     expect(snap(dir).slice(1)).toEqual(before.slice(1))
  1402 |     const again = (await agent.service('q.put', { items: items.slice(0, 1).map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1403 |     const t = await agent.service('q.ticket', { ids: [again.results[0]!.id] })
  1404 |     expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  1405 |     expect(readdirSync(plain)).toEqual([])
  1406 |     expect(readdirSync(dir)).toEqual(['plik.txt'])
  1407 |   } finally {
  1408 |     await agent.close()
  1409 |   }
  1410 |   expect(setup('remove')).toBe(0)
  1411 |   expect(service(REAL).exists).toBe(false)
  1412 | })
  1413 | 
  1414 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  1415 |   await ready(PLACE)
  1416 |   const cloud = `${PLACE}\\Kopie\\chmura`
  1417 |   const script = (...args: string[]): void => {
  1418 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
  1419 |     if (r.code !== 0) throw new Error(r.out)
  1420 |   }
  1421 |   script('-Zbuduj')
  1422 |   try {
  1423 |     const only = `${cloud}\\tylko w chmurze.bin`
```