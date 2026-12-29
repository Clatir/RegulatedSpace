# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora
- Location: tests\windows\quarantine.spec.ts:1553:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Moje do oddania\\moje.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "04e3678797f9497aae557ea52576735a",
-   "path": "T:\\Moje do oddania\\moje.txt",
  }
```

# Test source

```ts
  1461 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1462 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1463 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1464 |   ]
  1465 |   const ids = await taken(...cases.map(([, path]) => path))
  1466 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1467 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1468 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1469 |     if (spoil) spoil(entry)
  1470 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1471 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1472 |     const beside = readdirSync(above)
  1473 |     const r = returned(id)
  1474 |     if (!spoil) {
  1475 |       expect.soft(r, what).toEqual({ id, path })
  1476 |       continue
  1477 |     }
  1478 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1479 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1480 |     expect.soft(held(), what).toContain(id)
  1481 |   }
  1482 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1483 | })
  1484 | 
  1485 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1486 | 
  1487 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1488 |   const dir = programFiles('Podrobiona pieczęć')
  1489 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1490 |   // The account can make the mark itself: it is no secret.
  1491 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1492 |   const [id, other] = (await taken(path, second)) as [string, string]
  1493 |   const seals = `${TEST.data}\\seals`
  1494 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1495 |   const genuine = readFileSync(seal, 'utf8')
  1496 |   enter(entry)
  1497 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1498 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1499 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1500 |   const write = (text: string): void => {
  1501 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1502 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1503 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1504 |   }
  1505 |   const refused = (what: string): void => {
  1506 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1507 |     expect.soft(readdirSync(dir), what).toEqual([])
  1508 |   }
  1509 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1510 |   refused('nowy znacznik')
  1511 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1512 |   refused('prawdziwa pieczęć innej rzeczy')
  1513 |   write(genuine)
  1514 |   refused('jej własna pieczęć')
  1515 |   expect(returned(other)).toEqual({ id: other, path: second })
  1516 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1517 | })
  1518 | 
  1519 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1520 |   const dir = programFiles('Bez dziennika')
  1521 |   const mine = fresh('Moje bez dziennika')
  1522 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1523 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1524 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1525 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1526 |   expect(consent(before)).toBe(0)
  1527 |   const own = file(`${mine}\\moje.txt`)
  1528 |   let ownId = ''
  1529 |   log('deletejournal')
  1530 |   try {
  1531 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1532 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1533 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1534 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1535 |     // What the account may move itself goes as before.
  1536 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1537 |     expect(r!.error).toBeUndefined()
  1538 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1539 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1540 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1541 |   } finally {
  1542 |     log('createjournal')
  1543 |   }
  1544 |   // The same bytes and the dates put back leave nothing to see now.
  1545 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1546 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1547 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1548 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1549 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1550 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1551 | })
  1552 | 
  1553 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1554 |   const mine = fresh('Moje do oddania')
  1555 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1556 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1557 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1558 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1559 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1560 |   enter(`${HOLD}\\${ids[1]}`)
> 1561 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
       |                                  ^ Error: expect(received).toEqual(expected) // deep equality
  1562 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1563 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1564 | })
  1565 | 
  1566 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1567 |   const dir = programFiles('Dwie nazwy')
  1568 |   const pair = (name: string): [string, string] => {
  1569 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1570 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1571 |     linkSync(file(names[0], 9000), names[1])
  1572 |     return names
  1573 |   }
  1574 |   const both = (names: string[]): void => {
  1575 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1576 |   }
  1577 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1578 | 
  1579 |   const first = pair('Razem')
  1580 |   expect(await sums(first)).toBe(1)
  1581 |   const ids = await taken(...first)
  1582 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1583 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1584 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1585 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1586 |   const t = asOwner('q.allowBack', { ids }) as Back
  1587 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1588 |   expect(consent(t)).toBe(0)
  1589 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1590 |   both(first)
  1591 | 
  1592 |   // The other way round, and each with a consent of its own.
  1593 |   const second = pair('Po kolei').reverse()
  1594 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1595 |   both(second)
  1596 | 
  1597 |   // One of them deep in a folder that lies in the quarantine already.
  1598 |   const third = pair('Z folderem')
  1599 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1600 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1601 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1602 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1603 |   both(third)
  1604 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1605 | })
  1606 | 
  1607 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1608 |   const dir = programFiles('Druga nazwa')
  1609 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1610 |     mkdirSync(`${dir}\\${n}`)
  1611 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1612 |     return `${dir}\\${n}\\druga nazwa.dll`
  1613 |   })
  1614 |   const lone = file(`${dir}\\sam.dll`)
  1615 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1616 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1617 |   expect((await allow(lone)).warning).toBeUndefined()
  1618 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1619 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1620 |   rmSync(`${dir}\\Znika\\a.dll`)
  1621 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1622 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1623 |     const r = returned(id)
  1624 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1625 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1626 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1627 |   }
  1628 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1629 |   const shown = (await list()).find((i) => i.id === gone)!
  1630 |   const t = await ticket(gone)
  1631 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1632 |   expect.soft(t.files).toBe(1)
  1633 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1634 | })
  1635 | 
  1636 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1637 |   const dir = programFiles('Bez pieczęci')
  1638 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1639 |   mkdirSync(paths[1]!)
  1640 |   file(`${paths[1]}\\b.dll`)
  1641 |   for (const [i, path] of paths.entries())
  1642 |     for (const point of ['seal.begin', 'seal.write']) {
  1643 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1644 |       const [r] = await takenAs([path])
  1645 |       rmSync(POINT)
  1646 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1647 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1648 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1649 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1650 |     }
  1651 |   // As when the power goes between the rename and the seal.
  1652 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1653 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1654 |   expect(consent(t)).toBe(0)
  1655 |   asOwner('q.put', { ticketId: t.ticketId })
  1656 |   expect(existsSync(paths[0]!)).toBe(false)
  1657 |   await ready()
  1658 |   const [kept] = await list()
  1659 |   expect(kept).toMatchObject({ path: paths[0] })
  1660 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1661 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
```