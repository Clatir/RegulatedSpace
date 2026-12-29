# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę
- Location: tests\windows\quarantine.spec.ts:1570:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Druga nazwa\\Zostaje\\druga nazwa.dll: Pliki tej rzeczy mają albo miały też inne nazwy. Od przeniesienia coś się zmieniło i nie wiadomo, czy tutaj, czy pod tamtą nazwą, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "41f0b381d8914a6db0d96f90ea2b451c",
-   "path": "T:\\Druga nazwa\\Zostaje\\druga nazwa.dll",
  }
```

# Test source

```ts
  1482 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1483 |   const dir = programFiles('Bez dziennika')
  1484 |   const mine = fresh('Moje bez dziennika')
  1485 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1486 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1487 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1488 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1489 |   expect(consent(before)).toBe(0)
  1490 |   const own = file(`${mine}\\moje.txt`)
  1491 |   let ownId = ''
  1492 |   log('deletejournal')
  1493 |   try {
  1494 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1495 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1496 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1497 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1498 |     // What the account may move itself goes as before.
  1499 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1500 |     expect(r!.error).toBeUndefined()
  1501 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1502 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1503 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1504 |   } finally {
  1505 |     log('createjournal')
  1506 |   }
  1507 |   // The same bytes and the dates put back leave nothing to see now.
  1508 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1509 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1510 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1511 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1512 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1513 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1514 | })
  1515 | 
  1516 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1517 |   const mine = fresh('Moje do oddania')
  1518 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1519 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1520 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1521 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1522 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1523 |   enter(`${HOLD}\\${ids[1]}`)
  1524 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  1525 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1526 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1527 | })
  1528 | 
  1529 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1530 |   const dir = programFiles('Dwie nazwy')
  1531 |   const pair = (name: string): [string, string] => {
  1532 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1533 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1534 |     linkSync(file(names[0], 9000), names[1])
  1535 |     return names
  1536 |   }
  1537 |   const both = (names: string[]): void => {
  1538 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1539 |   }
  1540 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1541 | 
  1542 |   const first = pair('Razem')
  1543 |   expect(await sums(first)).toBe(1)
  1544 |   const ids = await taken(...first)
  1545 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1546 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1547 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1548 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1549 |   const t = asOwner('q.allowBack', { ids }) as Back
  1550 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1551 |   expect(consent(t)).toBe(0)
  1552 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1553 |   both(first)
  1554 | 
  1555 |   // The other way round, and each with a consent of its own.
  1556 |   const second = pair('Po kolei').reverse()
  1557 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1558 |   both(second)
  1559 | 
  1560 |   // One of them deep in a folder that lies in the quarantine already.
  1561 |   const third = pair('Z folderem')
  1562 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1563 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1564 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1565 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1566 |   both(third)
  1567 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1568 | })
  1569 | 
  1570 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1571 |   const dir = programFiles('Druga nazwa')
  1572 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1573 |     mkdirSync(`${dir}\\${n}`)
  1574 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1575 |     return `${dir}\\${n}\\druga nazwa.dll`
  1576 |   })
  1577 |   const lone = file(`${dir}\\sam.dll`)
  1578 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1579 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1580 |   expect((await allow(lone)).warning).toBeUndefined()
  1581 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
> 1582 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
  1583 |   rmSync(`${dir}\\Znika\\a.dll`)
  1584 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1585 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1586 |     const r = returned(id)
  1587 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1588 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1589 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1590 |   }
  1591 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1592 |   const shown = (await list()).find((i) => i.id === gone)!
  1593 |   const t = await ticket(gone)
  1594 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1595 |   expect.soft(t.files).toBe(1)
  1596 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1597 | })
  1598 | 
  1599 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1600 |   const dir = programFiles('Bez pieczęci')
  1601 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1602 |   mkdirSync(paths[1]!)
  1603 |   file(`${paths[1]}\\b.dll`)
  1604 |   for (const [i, path] of paths.entries())
  1605 |     for (const point of ['seal.begin', 'seal.write']) {
  1606 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1607 |       const [r] = await takenAs([path])
  1608 |       rmSync(POINT)
  1609 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1610 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1611 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1612 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1613 |     }
  1614 |   // As when the power goes between the rename and the seal.
  1615 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1616 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1617 |   expect(consent(t)).toBe(0)
  1618 |   asOwner('q.put', { ticketId: t.ticketId })
  1619 |   expect(existsSync(paths[0]!)).toBe(false)
  1620 |   await ready()
  1621 |   const [kept] = await list()
  1622 |   expect(kept).toMatchObject({ path: paths[0] })
  1623 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1624 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1625 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1626 | })
  1627 | 
  1628 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1629 |   const dir = programFiles('W trakcie')
  1630 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1631 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1632 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1633 |   const make = (n: number, folder: boolean): string => {
  1634 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1635 |     mkdirSync(`${dir}\\${n}`)
  1636 |     file(`${dir}\\${n}\\w.dll`)
  1637 |     return `${dir}\\${n}`
  1638 |   }
  1639 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1640 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1641 |   let n = 0
  1642 |   for (const [what, folder, work] of [
  1643 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1644 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1645 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1646 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1647 |   ] as const) {
  1648 |     const path = make(n++, folder)
  1649 |     let done = meanwhile('put.count', work)
  1650 |     const [r] = await takenAs([path])
  1651 |     await done()
  1652 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1653 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1654 |     expect.soft(existsSync(path), what).toBe(false)
  1655 |     if (r!.id) {
  1656 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1657 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1658 |     }
  1659 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1660 | 
  1661 |     const away = make(n++, folder)
  1662 |     const [id] = (await taken(away)) as [string]
  1663 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1664 |     expect(consent(t)).toBe(0)
  1665 |     done = meanwhile('restore.sealed', work)
  1666 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1667 |     await done()
  1668 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1669 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1670 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1671 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1672 |   }
  1673 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1674 |   const path = make(n++, true)
  1675 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1676 |   const [r] = await takenAs([path])
  1677 |   await done()
  1678 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1679 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1680 |   expect.soft(held()).toEqual([])
  1681 | })
  1682 | 
```