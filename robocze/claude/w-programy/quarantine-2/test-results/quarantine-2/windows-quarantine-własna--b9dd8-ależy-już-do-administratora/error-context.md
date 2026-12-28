# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora
- Location: tests\windows\quarantine.spec.ts:1536:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Moje do oddania\\moje.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "fee1d8698e974d958946b6cb50d9aa37",
-   "path": "T:\\Moje do oddania\\moje.txt",
  }
```

# Test source

```ts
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
  1498 |   expect(returned(other)).toEqual({ id: other, path: second })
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
> 1544 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
       |                                  ^ Error: expect(received).toEqual(expected) // deep equality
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
  1599 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1600 |   expect((await allow(lone)).warning).toBeUndefined()
  1601 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1602 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1603 |   rmSync(`${dir}\\Znika\\a.dll`)
  1604 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1605 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1606 |     const r = returned(id)
  1607 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1608 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1609 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1610 |   }
  1611 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1612 |   const shown = (await list()).find((i) => i.id === gone)!
  1613 |   const t = await ticket(gone)
  1614 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1615 |   expect.soft(t.files).toBe(1)
  1616 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1617 | })
  1618 | 
  1619 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1620 |   const dir = programFiles('Bez pieczęci')
  1621 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1622 |   mkdirSync(paths[1]!)
  1623 |   file(`${paths[1]}\\b.dll`)
  1624 |   for (const [i, path] of paths.entries())
  1625 |     for (const point of ['seal.begin', 'seal.write']) {
  1626 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1627 |       const [r] = await takenAs([path])
  1628 |       rmSync(POINT)
  1629 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1630 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1631 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1632 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1633 |     }
  1634 |   // As when the power goes between the rename and the seal.
  1635 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1636 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1637 |   expect(consent(t)).toBe(0)
  1638 |   asOwner('q.put', { ticketId: t.ticketId })
  1639 |   expect(existsSync(paths[0]!)).toBe(false)
  1640 |   await ready()
  1641 |   const [kept] = await list()
  1642 |   expect(kept).toMatchObject({ path: paths[0] })
  1643 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1644 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
```