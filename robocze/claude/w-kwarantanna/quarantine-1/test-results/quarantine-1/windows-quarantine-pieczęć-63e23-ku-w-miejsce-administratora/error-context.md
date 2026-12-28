# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora
- Location: tests\windows\quarantine.spec.ts:1447:1

# Error details

```
Error: nowy znacznik

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 1

  Object {
-   "code": "odmowa",
-   "error": StringContaining " więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "5c2f78f0dfb04536af8338ed83e28884",
+   "path": "T:\\Podrobiona pieczęć\\version.dll",
  }
```

```
Error: nowy znacznik

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "version.dll",
+ ]
```

```
Error: prawdziwa pieczęć innej rzeczy

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Object {
-   "code": "odmowa",
-   "error": StringContaining " więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
+   "code": "brak",
+   "error": "Nie ma tej rzeczy w kwarantannie.",
    "id": "5c2f78f0dfb04536af8338ed83e28884",
  }
```

```
Error: prawdziwa pieczęć innej rzeczy

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "version.dll",
+ ]
```

```
Error: jej własna pieczęć

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Object {
-   "code": "odmowa",
-   "error": StringContaining " więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
+   "code": "brak",
+   "error": "Nie ma tej rzeczy w kwarantannie.",
    "id": "5c2f78f0dfb04536af8338ed83e28884",
  }
```

```
Error: jej własna pieczęć

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "version.dll",
+ ]
```

# Test source

```ts
  1367 |   file(`${app}\\sub\\a.dll`, 'a')
  1368 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1369 |   const ids = await taken(app, other)
  1370 |   const t = asOwner('q.allowBack', { ids }) as Back
  1371 |   expect(consent(t)).toBe(0)
  1372 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1373 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1374 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1375 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1376 |   expect(readdirSync(dir)).toEqual([])
  1377 |   expect(purge(await ticket(...ids))).toBe(0)
  1378 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1379 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1380 | })
  1381 | 
  1382 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1383 | 
  1384 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1385 | const dates = (path: string, work: string): void => void ps(`
  1386 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1387 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1388 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1389 |   ${work}
  1390 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1391 | 
  1392 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1393 |   const dir = programFiles('Miejsce administratora')
  1394 |   const target = fresh('Folder konta')
  1395 |   const program = (name: string): string => {
  1396 |     const app = `${dir}\\${name}`
  1397 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1398 |     file(`${app}\\program.exe`, 'program')
  1399 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1400 |     return app
  1401 |   }
  1402 |   const lone = (name: string): string => {
  1403 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1404 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1405 |   }
  1406 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1407 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1408 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1409 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1410 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1411 |   }
  1412 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1413 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1414 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1415 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1416 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1417 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1418 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1419 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1420 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1421 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1422 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1423 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1424 |   ]
  1425 |   const ids = await taken(...cases.map(([, path]) => path))
  1426 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1427 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1428 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1429 |     if (spoil) spoil(entry)
  1430 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1431 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1432 |     const beside = readdirSync(above)
  1433 |     const r = returned(id)
  1434 |     if (!spoil) {
  1435 |       expect.soft(r, what).toEqual({ id, path })
  1436 |       continue
  1437 |     }
  1438 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1439 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1440 |     expect.soft(held(), what).toContain(id)
  1441 |   }
  1442 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1443 | })
  1444 | 
  1445 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1446 | 
  1447 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1448 |   const dir = programFiles('Podrobiona pieczęć')
  1449 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1450 |   // The account can make the mark itself: it is no secret.
  1451 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1452 |   const [id, other] = (await taken(path, second)) as [string, string]
  1453 |   const seals = `${TEST.data}\\seals`
  1454 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1455 |   const genuine = readFileSync(seal, 'utf8')
  1456 |   enter(entry)
  1457 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1458 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1459 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1460 |   const write = (text: string): void => {
  1461 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1462 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1463 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1464 |   }
  1465 |   const refused = (what: string): void => {
  1466 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
> 1467 |     expect.soft(readdirSync(dir), what).toEqual([])
       |                                         ^ Error: jej własna pieczęć
  1468 |   }
  1469 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1470 |   refused('nowy znacznik')
  1471 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1472 |   refused('prawdziwa pieczęć innej rzeczy')
  1473 |   write(genuine)
  1474 |   refused('jej własna pieczęć')
  1475 |   expect(returned(other)).toEqual({ id: other, path: second })
  1476 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1477 | })
  1478 | 
  1479 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1480 |   const dir = programFiles('Bez dziennika')
  1481 |   const mine = fresh('Moje bez dziennika')
  1482 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1483 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1484 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1485 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1486 |   expect(consent(before)).toBe(0)
  1487 |   const own = file(`${mine}\\moje.txt`)
  1488 |   let ownId = ''
  1489 |   log('deletejournal')
  1490 |   try {
  1491 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1492 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1493 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1494 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1495 |     // What the account may move itself goes as before.
  1496 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1497 |     expect(r!.error).toBeUndefined()
  1498 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1499 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1500 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1501 |   } finally {
  1502 |     log('createjournal')
  1503 |   }
  1504 |   // The same bytes and the dates put back leave nothing to see now.
  1505 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1506 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1507 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1508 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1509 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1510 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1511 | })
  1512 | 
  1513 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1514 |   const mine = fresh('Moje do oddania')
  1515 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1516 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1517 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1518 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1519 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1520 |   enter(`${HOLD}\\${ids[1]}`)
  1521 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  1522 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1523 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1524 | })
  1525 | 
  1526 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1527 |   const dir = programFiles('Dwie nazwy')
  1528 |   const pair = (name: string): [string, string] => {
  1529 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1530 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1531 |     linkSync(file(names[0], 9000), names[1])
  1532 |     return names
  1533 |   }
  1534 |   const both = (names: string[]): void => {
  1535 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1536 |   }
  1537 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1538 | 
  1539 |   const first = pair('Razem')
  1540 |   expect(await sums(first)).toBe(1)
  1541 |   const ids = await taken(...first)
  1542 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1543 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1544 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1545 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1546 |   const t = asOwner('q.allowBack', { ids }) as Back
  1547 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1548 |   expect(consent(t)).toBe(0)
  1549 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1550 |   both(first)
  1551 | 
  1552 |   // The other way round, and each with a consent of its own.
  1553 |   const second = pair('Po kolei').reverse()
  1554 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1555 |   both(second)
  1556 | 
  1557 |   // One of them deep in a folder that lies in the quarantine already.
  1558 |   const third = pair('Z folderem')
  1559 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1560 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1561 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1562 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1563 |   both(third)
  1564 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1565 | })
  1566 | 
  1567 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
```