# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz
- Location: tests\windows\quarantine.spec.ts:1431:1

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
  1347 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1348 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1349 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1350 |   const t2 = allow()
  1351 |   expect(consent(t2)).toBe(0)
  1352 |   expect(existsSync(vendor)).toBe(true)
  1353 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1354 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1355 |   // Consented to for one account of Windows, asked for by another one.
  1356 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1357 |   expect(existsSync(consentOf(t2))).toBe(false)
  1358 | 
  1359 |   const late = allow()
  1360 |   expect(consent(late)).toBe(0)
  1361 |   aged(late)
  1362 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1363 | 
  1364 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1365 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1366 |     const f = allow()
  1367 |     expect(consent(f)).toBe(0)
  1368 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1369 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1370 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1371 |   }
  1372 |   // The ticket of the service itself under the name of a consent: its owner and rights are all right, but nobody has agreed.
  1373 |   const unasked = allow()
  1374 |   renameSync(`${TEST.data}\\tickets\\${unasked.ticketId}.json`, consentOf(unasked))
  1375 |   expect(put(unasked.ticketId)).toMatchObject({ ok: false, code: 'odmowa' })
  1376 |   expect(readdirSync(vendor).length).toBeGreaterThan(0)
  1377 |   const other = allow()
  1378 |   expect(consent(other)).toBe(0)
  1379 |   const name = 'e'.repeat(32)
  1380 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1381 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1382 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1383 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1384 | 
  1385 |   // Changed after the consent: what was consented to is not there any more.
  1386 |   const stale = allow()
  1387 |   expect(consent(stale)).toBe(0)
  1388 |   file(`${vendor}\\dane.txt`, 'DANE')
  1389 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1390 |   expect(readdirSync(vendor)).toHaveLength(2)
  1391 |   // Nor is a consent asked for something that would be refused anyway.
  1392 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1393 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1394 |   expect(held()).toEqual([])
  1395 | 
  1396 |   const last = allow([exact((await measure(vendor))[0]!)])
  1397 |   expect(consent(last)).toBe(0)
  1398 |   const [gone] = put(last.ticketId).results as PutResult[]
  1399 |   expect(gone!.error).toBeUndefined()
  1400 |   expect(existsSync(vendor)).toBe(false)
  1401 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1402 |   await back(gone!.id!)
  1403 |   expect(readdirSync(vendor)).toHaveLength(2)
  1404 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1405 | })
  1406 | 
  1407 | test('foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi', async () => {
  1408 |   const dir = fresh('Podmiana folderu')
  1409 |   const [moved] = await put(file(`${dir}\\a.txt`))
  1410 |   const id = moved!.id!
  1411 |   for (const f of ['scans', 'tickets', 'journal', 'seals', 'log'].map((n) => `${TEST.data}\\${n}`).concat(TEST.data)) {
  1412 |     expect(() => renameSync(f, `${f}-obok`), f).toThrow(/EPERM|EBUSY|EACCES/)
  1413 |     expect(existsSync(f), f).toBe(true)
  1414 |   }
  1415 |   const refused = { ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown }
  1416 |   for (const f of ['seals', 'tickets', 'journal'].map((n) => `${TEST.data}\\${n}`)) {
  1417 |     // „Kontynuuj” in the Explorer while the program is open.
  1418 |     ps(`icacls '${f}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  1419 |     try {
  1420 |       expect(await pipe.ask('q.restore', { ids: [id] }, LONG), f).toMatchObject(refused)
  1421 |       expect(await pipe.ask('q.list', { offset: 0 }, LONG), f).toMatchObject(refused)
  1422 |     } finally {
  1423 |       ps(`icacls '${f}' /remove '*${owner.sid}' /T | Out-Null`)
  1424 |     }
  1425 |     expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  1426 |   }
  1427 |   await back(id)
  1428 |   expect(readdirSync(dir)).toEqual(['a.txt'])
  1429 | })
  1430 | 
  1431 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1432 |   const dir = programFiles('Programy admina')
  1433 |   const app = `${dir}\\Stary program`
  1434 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1435 |   file(`${app}\\dane\\a.txt`, 'a')
  1436 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1437 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1438 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1439 |   const ids = await taken(`${app}\\dane`, loose)
  1440 |   const [data, text] = ids as [string, string]
  1441 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1442 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1443 |   // The folder it lay in is gone as well.
  1444 |   rmSync(app, { recursive: true })
  1445 |   const allow = (what = ids): Back => {
  1446 |     const t = asOwner('q.allowBack', { ids: what }) as Back
> 1447 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
       |                                  ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
  1448 |     return t
  1449 |   }
  1450 |   const consented = (what = ids): Back => {
  1451 |     const t = allow(what)
  1452 |     expect(consent(t)).toBe(0)
  1453 |     return t
  1454 |   }
  1455 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1456 |   const nothing = (): void => {
  1457 |     expect(readdirSync(dir)).toEqual([])
  1458 |     expect(held().sort()).toEqual([...ids].sort())
  1459 |   }
  1460 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1461 |   nothing()
  1462 | 
  1463 |   const first = allow()
  1464 |   expect(first).toMatchObject({ ids, files: 3 })
  1465 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1466 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1467 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1468 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1469 |   const second = consented()
  1470 |   nothing()
  1471 |   // For one account of Windows, asked for by another one.
  1472 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1473 |   expect(existsSync(consentOf(second))).toBe(false)
  1474 |   const late = consented()
  1475 |   aged(late)
  1476 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1477 |   // A consent to put back takes nothing, and the other way round.
  1478 |   const turned = consented()
  1479 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1480 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1481 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1482 |   nothing()
  1483 | 
  1484 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1485 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1486 |   const occupied = consented([text])
  1487 |   file(loose, 'nowy')
  1488 |   changed(answer(occupied), text)
  1489 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1490 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1491 |   const beside = allow([text])
  1492 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1493 |   rmSync(loose)
  1494 | 
  1495 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1496 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1497 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1498 |   await new Promise((go, fail) => {
  1499 |     holder.stdout!.once('data', go)
  1500 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1501 |   })
  1502 |   const open = consented([text])
  1503 |   const [busy] = answer(open).results as RestoreResult[]
  1504 |   const ended = new Promise((go) => holder.once('exit', go))
  1505 |   holder.kill()
  1506 |   await ended
  1507 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1508 |   nothing()
  1509 | 
  1510 |   const last = consented()
  1511 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1512 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1513 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1514 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1515 |   expect(existsSync(HOLD)).toBe(false)
  1516 |   expect(seals()).toEqual([])
  1517 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1518 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1519 | })
  1520 | 
  1521 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1522 |   const dir = programFiles('Po zgodzie')
  1523 |   const app = `${dir}\\Program`
  1524 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1525 |   file(`${app}\\sub\\a.dll`, 'a')
  1526 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1527 |   const ids = await taken(app, other)
  1528 |   const t = asOwner('q.allowBack', { ids }) as Back
  1529 |   expect(consent(t)).toBe(0)
  1530 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1531 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1532 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1533 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1534 |   expect(readdirSync(dir)).toEqual([])
  1535 |   expect(purge(await ticket(...ids))).toBe(0)
  1536 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1537 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1538 | })
  1539 | 
  1540 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1541 | 
  1542 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1543 | const dates = (path: string, work: string): void => void ps(`
  1544 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1545 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1546 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1547 |   ${work}
```