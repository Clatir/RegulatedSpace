# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna
- Location: tests\windows\quarantine.spec.ts:1410:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: false
Received: true
```

# Test source

```ts
  1340 |     else if (code !== 0) cut++
  1341 |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  1342 |     expect(textsBelow(v.dir), why).toEqual([])
  1343 |     const kept = await list()
  1344 |     const texts = textsKept()
  1345 |     expect(new Set(texts).size, why).toBe(texts.length)
  1346 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  1347 |     const left = kept.filter((i) => ids.includes(i.id))
  1348 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  1349 |     // One time it is finished, the other time what is left comes back.
  1350 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  1351 |     const rest = await list()
  1352 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  1353 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  1354 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  1355 |     expect(held(), why).toEqual([])
  1356 |   }
  1357 |   say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
  1358 |   expect(cut).toBe(CUTS)
  1359 | })
  1360 | 
  1361 | // ------------------------------------------------------------------ the journal, the system disk
  1362 | 
  1363 | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  1364 |   const dir = fresh('Dziennik')
  1365 |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  1366 |   const [a] = await put(file(`${dir}\\a`))
  1367 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  1368 |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  1369 |   const [b] = await put(file(`${dir}\\b`))
  1370 |   await back(a!.id!)
  1371 |   const page = await good('journal.list', { offset: 0, limit: 2 })
  1372 |   expect(page.total).toBe(Number(total) + 3)
  1373 |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  1374 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  1375 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  1376 |   await back(b!.id!)
  1377 | })
  1378 | 
  1379 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  1380 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  1381 |   await ready(PLACE)
  1382 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  1383 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  1384 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  1385 |   const before = outside.map((p) => snap(p))
  1386 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  1387 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  1388 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  1389 |   }
  1390 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  1391 |   expect(outside.map((p) => snap(p))).toEqual(before)
  1392 |   // The quarantine of the other disk does not exist for it either.
  1393 |   expect(await list()).toEqual([])
  1394 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1395 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1396 |   // Inside it works, on the disk Windows runs from.
  1397 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1398 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1399 |   const t = await ticket(near!.id!)
  1400 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1401 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1402 |   expect(purge(t)).toBe(50)
  1403 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1404 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1405 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1406 |   await ready()
  1407 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1408 | })
  1409 | 
  1410 | test('zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna', async () => {
  1411 |   const dir = fresh('Zwykla')
  1412 |   const plain = `${DRIVE}$RegulatedSpace.Quarantine`
  1413 |   const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  1414 |   expect(setup('install')).toBe(0)
  1415 |   const agent = Agent.open('helper')
  1416 |   try {
  1417 |     mkdirSync(`${dir}\\Folder`)
  1418 |     file(`${dir}\\Folder\\w środku`, 'w środku')
  1419 |     const paths = [`${dir}\\Folder`, file(`${dir}\\plik.txt`, 'plik')]
  1420 |     const before = snap(dir)
  1421 |     const { items } = (await agent.ask('files.measure', { paths })) as unknown as { items: Measured[] }
  1422 |     const { results } = (await agent.service('q.put', { items: items.map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1423 |     expect(results.map((r) => r.error)).toEqual([undefined, undefined])
  1424 |     const [folder, alone] = results.map((r) => r.id!)
  1425 |     expect(readdirSync(plain).sort()).toEqual([folder, alone].sort())
  1426 |     expect(sddl(plain)).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1427 |     // The two versions do not see each other's things.
  1428 |     expect(await list()).toEqual([])
  1429 |     expect(await agent.service('q.list')).toMatchObject({ ok: true, total: 2, gaps: [] })
  1430 |     // With a number no file has: were the rules not there, this would still not move anything.
  1431 |     const system = ['C:\\Windows', 'C:\\Windows\\notepad.exe', 'C:\\Program Files', 'C:\\Users', 'C:\\ProgramData\\Microsoft', `${REAL.programs}\\rs-service.exe`]
  1432 |     const no = (await agent.service('q.put', { items: system.map((path) => ({ path, record: 5, seq: 9999, bytes: 0, files: 0 })), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1433 |     expect(no.results.map((r) => r.code)).toEqual(system.map(() => 'odmowa'))
  1434 |     expect(setup('remove')).toBe(19)
  1435 |     expect((await agent.service('q.restore', { ids: [folder, alone] })).results).toEqual([{ id: folder, path: paths[0] }, { id: alone, path: paths[1] }])
  1436 |     expect(snap(dir).slice(1)).toEqual(before.slice(1))
  1437 |     const again = (await agent.service('q.put', { items: items.slice(0, 1).map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1438 |     const t = await agent.service('q.ticket', { ids: [again.results[0]!.id] })
  1439 |     expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
> 1440 |     expect(existsSync(plain)).toBe(false)
       |                               ^ Error: expect(received).toBe(expected) // Object.is equality
  1441 |     expect(readdirSync(dir)).toEqual(['plik.txt'])
  1442 |   } finally {
  1443 |     await agent.close()
  1444 |   }
  1445 |   expect(setup('remove')).toBe(0)
  1446 |   expect(service(REAL).exists).toBe(false)
  1447 | })
  1448 | 
  1449 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  1450 |   await ready(PLACE)
  1451 |   const cloud = `${PLACE}\\Kopie\\chmura`
  1452 |   const script = (...args: string[]): void => {
  1453 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
  1454 |     if (r.code !== 0) throw new Error(r.out)
  1455 |   }
  1456 |   script('-Zbuduj')
  1457 |   try {
  1458 |     const only = `${cloud}\\tylko w chmurze.bin`
  1459 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${only}')`))
  1460 |     const before = attributes()
  1461 |     expect(before & 0x400000).toBeTruthy()
  1462 |     for (const p of [only, cloud, `${PLACE}\\Kopie`]) {
  1463 |       const r = await attempt(p)
  1464 |       expect(r, p).toMatchObject({ code: 'odmowa' })
  1465 |       say(`chmura: ${p.slice(PLACE.length)}: ${r.error}`)
  1466 |     }
  1467 |     expect(attributes()).toBe(before)
  1468 |     expect(await list()).toEqual([])
  1469 |   } finally {
  1470 |     script('-Sprzatnij')
  1471 |   }
  1472 | })
  1473 | 
```