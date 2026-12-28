# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora
- Location: tests\windows\quarantine.spec.ts:1433:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Podrobiona pieczęć\\druga.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "729522060a884a218b88b63098c2092b",
-   "path": "T:\\Podrobiona pieczęć\\druga.dll",
  }
```

# Test source

```ts
  1361 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1362 |   expect(readdirSync(dir)).toEqual([])
  1363 |   expect(purge(await ticket(...ids))).toBe(0)
  1364 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1365 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1366 | })
  1367 | 
  1368 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1369 | 
  1370 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1371 | const dates = (path: string, work: string): void => void ps(`
  1372 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1373 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1374 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1375 |   ${work}
  1376 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1377 | 
  1378 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1379 |   const dir = programFiles('Miejsce administratora')
  1380 |   const target = fresh('Folder konta')
  1381 |   const program = (name: string): string => {
  1382 |     const app = `${dir}\\${name}`
  1383 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1384 |     file(`${app}\\program.exe`, 'program')
  1385 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1386 |     return app
  1387 |   }
  1388 |   const lone = (name: string): string => {
  1389 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1390 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1391 |   }
  1392 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1393 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1394 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1395 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1396 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1397 |   }
  1398 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1399 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1400 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1401 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1402 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1403 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1404 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1405 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1406 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1407 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1408 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1409 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1410 |   ]
  1411 |   const ids = await taken(...cases.map(([, path]) => path))
  1412 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1413 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1414 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1415 |     if (spoil) spoil(entry)
  1416 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1417 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1418 |     const beside = readdirSync(above)
  1419 |     const r = returned(id)
  1420 |     if (!spoil) {
  1421 |       expect.soft(r, what).toEqual({ id, path })
  1422 |       continue
  1423 |     }
  1424 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1425 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1426 |     expect.soft(held(), what).toContain(id)
  1427 |   }
  1428 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1429 | })
  1430 | 
  1431 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1432 | 
  1433 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1434 |   const dir = programFiles('Podrobiona pieczęć')
  1435 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1436 |   // The account can make the mark itself: it is no secret.
  1437 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1438 |   const [id, other] = (await taken(path, second)) as [string, string]
  1439 |   const seals = `${TEST.data}\\seals`
  1440 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1441 |   const genuine = readFileSync(seal, 'utf8')
  1442 |   enter(entry)
  1443 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1444 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1445 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1446 |   const write = (text: string): void => {
  1447 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1448 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1449 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1450 |   }
  1451 |   const refused = (what: string): void => {
  1452 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1453 |     expect.soft(readdirSync(dir), what).toEqual([])
  1454 |   }
  1455 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1456 |   refused('nowy znacznik')
  1457 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1458 |   refused('prawdziwa pieczęć innej rzeczy')
  1459 |   write(genuine)
  1460 |   refused('jej własna pieczęć')
> 1461 |   expect(returned(other)).toEqual({ id: other, path: second })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
  1462 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1463 | })
  1464 | 
  1465 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1466 |   const dir = programFiles('Bez dziennika')
  1467 |   const mine = fresh('Moje bez dziennika')
  1468 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1469 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1470 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1471 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1472 |   expect(consent(before)).toBe(0)
  1473 |   const own = file(`${mine}\\moje.txt`)
  1474 |   let ownId = ''
  1475 |   log('deletejournal')
  1476 |   try {
  1477 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1478 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1479 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1480 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1481 |     // What the account may move itself goes as before.
  1482 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1483 |     expect(r!.error).toBeUndefined()
  1484 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1485 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1486 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1487 |   } finally {
  1488 |     log('createjournal')
  1489 |   }
  1490 |   // The same bytes and the dates put back leave nothing to see now.
  1491 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1492 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1493 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1494 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1495 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1496 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1497 | })
  1498 | 
  1499 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1500 |   const mine = fresh('Moje do oddania')
  1501 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1502 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1503 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1504 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1505 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1506 |   enter(`${HOLD}\\${ids[1]}`)
  1507 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  1508 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1509 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1510 | })
  1511 | 
  1512 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1513 |   const dir = programFiles('Dwie nazwy')
  1514 |   const pair = (name: string): [string, string] => {
  1515 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1516 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1517 |     linkSync(file(names[0], 9000), names[1])
  1518 |     return names
  1519 |   }
  1520 |   const both = (names: string[]): void => {
  1521 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1522 |   }
  1523 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1524 | 
  1525 |   const first = pair('Razem')
  1526 |   expect(await sums(first)).toBe(1)
  1527 |   const ids = await taken(...first)
  1528 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1529 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1530 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1531 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1532 |   const t = asOwner('q.allowBack', { ids }) as Back
  1533 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1534 |   expect(consent(t)).toBe(0)
  1535 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1536 |   both(first)
  1537 | 
  1538 |   // The other way round, and each with a consent of its own.
  1539 |   const second = pair('Po kolei').reverse()
  1540 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1541 |   both(second)
  1542 | 
  1543 |   // One of them deep in a folder that lies in the quarantine already.
  1544 |   const third = pair('Z folderem')
  1545 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1546 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1547 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1548 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1549 |   both(third)
  1550 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1551 | })
  1552 | 
  1553 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1554 |   const dir = programFiles('Druga nazwa')
  1555 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1556 |     mkdirSync(`${dir}\\${n}`)
  1557 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1558 |     return `${dir}\\${n}\\druga nazwa.dll`
  1559 |   })
  1560 |   const lone = file(`${dir}\\sam.dll`)
  1561 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
```