# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora
- Location: tests\windows\quarantine.spec.ts:1470:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Podrobiona pieczęć\\druga.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "257bf02aca184cb6b189340361e2c15f",
-   "path": "T:\\Podrobiona pieczęć\\druga.dll",
  }
```

# Test source

```ts
  1398 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1399 |   expect(readdirSync(dir)).toEqual([])
  1400 |   expect(purge(await ticket(...ids))).toBe(0)
  1401 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1402 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1403 | })
  1404 | 
  1405 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1406 | 
  1407 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1408 | const dates = (path: string, work: string): void => void ps(`
  1409 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1410 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1411 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1412 |   ${work}
  1413 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1414 | 
  1415 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1416 |   const dir = programFiles('Miejsce administratora')
  1417 |   const target = fresh('Folder konta')
  1418 |   const program = (name: string): string => {
  1419 |     const app = `${dir}\\${name}`
  1420 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1421 |     file(`${app}\\program.exe`, 'program')
  1422 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1423 |     return app
  1424 |   }
  1425 |   const lone = (name: string): string => {
  1426 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1427 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1428 |   }
  1429 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1430 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1431 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1432 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1433 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1434 |   }
  1435 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1436 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1437 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1438 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1439 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1440 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1441 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1442 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1443 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1444 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1445 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1446 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1447 |   ]
  1448 |   const ids = await taken(...cases.map(([, path]) => path))
  1449 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1450 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1451 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1452 |     if (spoil) spoil(entry)
  1453 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1454 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1455 |     const beside = readdirSync(above)
  1456 |     const r = returned(id)
  1457 |     if (!spoil) {
  1458 |       expect.soft(r, what).toEqual({ id, path })
  1459 |       continue
  1460 |     }
  1461 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1462 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1463 |     expect.soft(held(), what).toContain(id)
  1464 |   }
  1465 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1466 | })
  1467 | 
  1468 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1469 | 
  1470 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1471 |   const dir = programFiles('Podrobiona pieczęć')
  1472 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1473 |   // The account can make the mark itself: it is no secret.
  1474 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1475 |   const [id, other] = (await taken(path, second)) as [string, string]
  1476 |   const seals = `${TEST.data}\\seals`
  1477 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1478 |   const genuine = readFileSync(seal, 'utf8')
  1479 |   enter(entry)
  1480 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1481 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1482 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1483 |   const write = (text: string): void => {
  1484 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1485 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1486 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1487 |   }
  1488 |   const refused = (what: string): void => {
  1489 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1490 |     expect.soft(readdirSync(dir), what).toEqual([])
  1491 |   }
  1492 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1493 |   refused('nowy znacznik')
  1494 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1495 |   refused('prawdziwa pieczęć innej rzeczy')
  1496 |   write(genuine)
  1497 |   refused('jej własna pieczęć')
> 1498 |   expect(returned(other)).toEqual({ id: other, path: second })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
  1499 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1500 | })
  1501 | 
  1502 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1503 |   const dir = programFiles('Bez dziennika')
  1504 |   const mine = fresh('Moje bez dziennika')
  1505 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1506 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1507 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1508 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1509 |   expect(consent(before)).toBe(0)
  1510 |   const own = file(`${mine}\\moje.txt`)
  1511 |   let ownId = ''
  1512 |   log('deletejournal')
  1513 |   try {
  1514 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1515 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1516 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1517 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1518 |     // What the account may move itself goes as before.
  1519 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1520 |     expect(r!.error).toBeUndefined()
  1521 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1522 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1523 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1524 |   } finally {
  1525 |     log('createjournal')
  1526 |   }
  1527 |   // The same bytes and the dates put back leave nothing to see now.
  1528 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1529 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1530 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1531 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1532 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1533 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1534 | })
  1535 | 
  1536 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1537 |   const mine = fresh('Moje do oddania')
  1538 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1539 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1540 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1541 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1542 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1543 |   enter(`${HOLD}\\${ids[1]}`)
  1544 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  1545 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1546 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1547 | })
  1548 | 
  1549 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1550 |   const dir = programFiles('Dwie nazwy')
  1551 |   const pair = (name: string): [string, string] => {
  1552 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1553 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1554 |     linkSync(file(names[0], 9000), names[1])
  1555 |     return names
  1556 |   }
  1557 |   const both = (names: string[]): void => {
  1558 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1559 |   }
  1560 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1561 | 
  1562 |   const first = pair('Razem')
  1563 |   expect(await sums(first)).toBe(1)
  1564 |   const ids = await taken(...first)
  1565 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1566 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1567 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1568 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1569 |   const t = asOwner('q.allowBack', { ids }) as Back
  1570 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1571 |   expect(consent(t)).toBe(0)
  1572 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1573 |   both(first)
  1574 | 
  1575 |   // The other way round, and each with a consent of its own.
  1576 |   const second = pair('Po kolei').reverse()
  1577 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1578 |   both(second)
  1579 | 
  1580 |   // One of them deep in a folder that lies in the quarantine already.
  1581 |   const third = pair('Z folderem')
  1582 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1583 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1584 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1585 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1586 |   both(third)
  1587 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1588 | })
  1589 | 
  1590 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1591 |   const dir = programFiles('Druga nazwa')
  1592 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1593 |     mkdirSync(`${dir}\\${n}`)
  1594 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1595 |     return `${dir}\\${n}\\druga nazwa.dll`
  1596 |   })
  1597 |   const lone = file(`${dir}\\sam.dll`)
  1598 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
```