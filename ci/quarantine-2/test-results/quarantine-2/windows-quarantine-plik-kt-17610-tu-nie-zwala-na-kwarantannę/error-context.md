# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę
- Location: tests\windows\quarantine.spec.ts:1553:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Druga nazwa\\Zostaje\\druga nazwa.dll: Pliki tej rzeczy mają albo miały też inne nazwy. Od przeniesienia coś się zmieniło i nie wiadomo, czy tutaj, czy pod tamtą nazwą, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "3e5b1c78ada34fed937af38fdbf9e4a1",
-   "path": "T:\\Druga nazwa\\Zostaje\\druga nazwa.dll",
  }
```

# Test source

```ts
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
  1562 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1563 |   expect((await allow(lone)).warning).toBeUndefined()
  1564 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
> 1565 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
  1566 |   rmSync(`${dir}\\Znika\\a.dll`)
  1567 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1568 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1569 |     const r = returned(id)
  1570 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1571 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1572 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1573 |   }
  1574 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1575 |   const shown = (await list()).find((i) => i.id === gone)!
  1576 |   const t = await ticket(gone)
  1577 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1578 |   expect.soft(t.files).toBe(1)
  1579 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1580 | })
  1581 | 
  1582 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1583 |   const dir = programFiles('Bez pieczęci')
  1584 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1585 |   mkdirSync(paths[1]!)
  1586 |   file(`${paths[1]}\\b.dll`)
  1587 |   for (const [i, path] of paths.entries())
  1588 |     for (const point of ['seal.begin', 'seal.write']) {
  1589 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1590 |       const [r] = await takenAs([path])
  1591 |       rmSync(POINT)
  1592 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1593 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1594 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1595 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1596 |     }
  1597 |   // As when the power goes between the rename and the seal.
  1598 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1599 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1600 |   expect(consent(t)).toBe(0)
  1601 |   asOwner('q.put', { ticketId: t.ticketId })
  1602 |   expect(existsSync(paths[0]!)).toBe(false)
  1603 |   await ready()
  1604 |   const [kept] = await list()
  1605 |   expect(kept).toMatchObject({ path: paths[0] })
  1606 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1607 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1608 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1609 | })
  1610 | 
  1611 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1612 |   const dir = programFiles('W trakcie')
  1613 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1614 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1615 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1616 |   const make = (n: number, folder: boolean): string => {
  1617 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1618 |     mkdirSync(`${dir}\\${n}`)
  1619 |     file(`${dir}\\${n}\\w.dll`)
  1620 |     return `${dir}\\${n}`
  1621 |   }
  1622 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1623 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1624 |   let n = 0
  1625 |   for (const [what, folder, work] of [
  1626 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1627 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1628 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1629 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1630 |   ] as const) {
  1631 |     const path = make(n++, folder)
  1632 |     let done = meanwhile('put.count', work)
  1633 |     const [r] = await takenAs([path])
  1634 |     await done()
  1635 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1636 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1637 |     expect.soft(existsSync(path), what).toBe(false)
  1638 |     if (r!.id) {
  1639 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1640 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1641 |     }
  1642 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1643 | 
  1644 |     const away = make(n++, folder)
  1645 |     const [id] = (await taken(away)) as [string]
  1646 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1647 |     expect(consent(t)).toBe(0)
  1648 |     done = meanwhile('restore.sealed', work)
  1649 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1650 |     await done()
  1651 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1652 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1653 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1654 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1655 |   }
  1656 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1657 |   const path = make(n++, true)
  1658 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1659 |   const [r] = await takenAs([path])
  1660 |   await done()
  1661 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1662 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1663 |   expect.soft(held()).toEqual([])
  1664 | })
  1665 | 
```