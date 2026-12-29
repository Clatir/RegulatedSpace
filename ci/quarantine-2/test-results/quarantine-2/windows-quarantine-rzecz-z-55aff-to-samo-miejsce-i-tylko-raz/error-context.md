# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz
- Location: tests\windows\quarantine.spec.ts:1398:1

# Error details

```
Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  1314 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1315 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1316 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1317 |   const t2 = allow()
  1318 |   expect(consent(t2)).toBe(0)
  1319 |   expect(existsSync(vendor)).toBe(true)
  1320 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1321 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1322 |   // Consented to for one account of Windows, asked for by another one.
  1323 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1324 |   expect(existsSync(consentOf(t2))).toBe(false)
  1325 | 
  1326 |   const late = allow()
  1327 |   expect(consent(late)).toBe(0)
  1328 |   aged(late)
  1329 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1330 | 
  1331 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1332 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1333 |     const f = allow()
  1334 |     expect(consent(f)).toBe(0)
  1335 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1336 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1337 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1338 |   }
  1339 |   // The ticket of the service itself under the name of a consent: its owner and rights are all right, but nobody has agreed.
  1340 |   const unasked = allow()
  1341 |   renameSync(`${TEST.data}\\tickets\\${unasked.ticketId}.json`, consentOf(unasked))
  1342 |   expect(put(unasked.ticketId)).toMatchObject({ ok: false, code: 'odmowa' })
  1343 |   expect(readdirSync(vendor).length).toBeGreaterThan(0)
  1344 |   const other = allow()
  1345 |   expect(consent(other)).toBe(0)
  1346 |   const name = 'e'.repeat(32)
  1347 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1348 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1349 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1350 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1351 | 
  1352 |   // Changed after the consent: what was consented to is not there any more.
  1353 |   const stale = allow()
  1354 |   expect(consent(stale)).toBe(0)
  1355 |   file(`${vendor}\\dane.txt`, 'DANE')
  1356 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1357 |   expect(readdirSync(vendor)).toHaveLength(2)
  1358 |   // Nor is a consent asked for something that would be refused anyway.
  1359 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1360 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1361 |   expect(held()).toEqual([])
  1362 | 
  1363 |   const last = allow([exact((await measure(vendor))[0]!)])
  1364 |   expect(consent(last)).toBe(0)
  1365 |   const [gone] = put(last.ticketId).results as PutResult[]
  1366 |   expect(gone!.error).toBeUndefined()
  1367 |   expect(existsSync(vendor)).toBe(false)
  1368 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1369 |   await back(gone!.id!)
  1370 |   expect(readdirSync(vendor)).toHaveLength(2)
  1371 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1372 | })
  1373 | 
  1374 | test('foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi', async () => {
  1375 |   const dir = fresh('Podmiana folderu')
  1376 |   const [moved] = await put(file(`${dir}\\a.txt`))
  1377 |   const id = moved!.id!
  1378 |   for (const f of ['scans', 'tickets', 'journal', 'seals', 'log'].map((n) => `${TEST.data}\\${n}`).concat(TEST.data)) {
  1379 |     expect(() => renameSync(f, `${f}-obok`), f).toThrow(/EPERM|EBUSY|EACCES/)
  1380 |     expect(existsSync(f), f).toBe(true)
  1381 |   }
  1382 |   const refused = { ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown }
  1383 |   for (const f of ['seals', 'tickets', 'journal'].map((n) => `${TEST.data}\\${n}`)) {
  1384 |     // „Kontynuuj” in the Explorer while the program is open.
  1385 |     ps(`icacls '${f}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  1386 |     try {
  1387 |       expect(await pipe.ask('q.restore', { ids: [id] }, LONG), f).toMatchObject(refused)
  1388 |       expect(await pipe.ask('q.list', { offset: 0 }, LONG), f).toMatchObject(refused)
  1389 |     } finally {
  1390 |       ps(`icacls '${f}' /remove '*${owner.sid}' /T | Out-Null`)
  1391 |     }
  1392 |     expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  1393 |   }
  1394 |   await back(id)
  1395 |   expect(readdirSync(dir)).toEqual(['a.txt'])
  1396 | })
  1397 | 
  1398 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1399 |   const dir = programFiles('Programy admina')
  1400 |   const app = `${dir}\\Stary program`
  1401 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1402 |   file(`${app}\\dane\\a.txt`, 'a')
  1403 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1404 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1405 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1406 |   const ids = await taken(`${app}\\dane`, loose)
  1407 |   const [data, text] = ids as [string, string]
  1408 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1409 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1410 |   // The folder it lay in is gone as well.
  1411 |   rmSync(app, { recursive: true })
  1412 |   const allow = (what = ids): Back => {
  1413 |     const t = asOwner('q.allowBack', { ids: what }) as Back
> 1414 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
       |                                  ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
  1415 |     return t
  1416 |   }
  1417 |   const consented = (what = ids): Back => {
  1418 |     const t = allow(what)
  1419 |     expect(consent(t)).toBe(0)
  1420 |     return t
  1421 |   }
  1422 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1423 |   const nothing = (): void => {
  1424 |     expect(readdirSync(dir)).toEqual([])
  1425 |     expect(held().sort()).toEqual([...ids].sort())
  1426 |   }
  1427 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1428 |   nothing()
  1429 | 
  1430 |   const first = allow()
  1431 |   expect(first).toMatchObject({ ids, files: 3 })
  1432 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1433 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1434 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1435 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1436 |   const second = consented()
  1437 |   nothing()
  1438 |   // For one account of Windows, asked for by another one.
  1439 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1440 |   expect(existsSync(consentOf(second))).toBe(false)
  1441 |   const late = consented()
  1442 |   aged(late)
  1443 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1444 |   // A consent to put back takes nothing, and the other way round.
  1445 |   const turned = consented()
  1446 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1447 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1448 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1449 |   nothing()
  1450 | 
  1451 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1452 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1453 |   const occupied = consented([text])
  1454 |   file(loose, 'nowy')
  1455 |   changed(answer(occupied), text)
  1456 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1457 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1458 |   const beside = allow([text])
  1459 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1460 |   rmSync(loose)
  1461 | 
  1462 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1463 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1464 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1465 |   await new Promise((go, fail) => {
  1466 |     holder.stdout!.once('data', go)
  1467 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1468 |   })
  1469 |   const open = consented([text])
  1470 |   const [busy] = answer(open).results as RestoreResult[]
  1471 |   const ended = new Promise((go) => holder.once('exit', go))
  1472 |   holder.kill()
  1473 |   await ended
  1474 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1475 |   nothing()
  1476 | 
  1477 |   const last = consented()
  1478 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1479 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1480 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1481 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1482 |   expect(existsSync(HOLD)).toBe(false)
  1483 |   expect(seals()).toEqual([])
  1484 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1485 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1486 | })
  1487 | 
  1488 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1489 |   const dir = programFiles('Po zgodzie')
  1490 |   const app = `${dir}\\Program`
  1491 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1492 |   file(`${app}\\sub\\a.dll`, 'a')
  1493 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1494 |   const ids = await taken(app, other)
  1495 |   const t = asOwner('q.allowBack', { ids }) as Back
  1496 |   expect(consent(t)).toBe(0)
  1497 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1498 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1499 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1500 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1501 |   expect(readdirSync(dir)).toEqual([])
  1502 |   expect(purge(await ticket(...ids))).toBe(0)
  1503 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1504 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1505 | })
  1506 | 
  1507 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1508 | 
  1509 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1510 | const dates = (path: string, work: string): void => void ps(`
  1511 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1512 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1513 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1514 |   ${work}
```