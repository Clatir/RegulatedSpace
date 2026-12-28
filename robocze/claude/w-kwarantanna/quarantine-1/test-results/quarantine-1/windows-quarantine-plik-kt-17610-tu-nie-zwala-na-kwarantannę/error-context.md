# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę
- Location: tests\windows\quarantine.spec.ts:1567:1

# Error details

```
TypeError: expect(received).toMatch(expected)

Matcher error: received value must be a string

Received has value: undefined
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": StringMatching /inne nazwy.*nie wiadomo/,
+   "error": "T:\\Druga nazwa\\Znika\\druga nazwa.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "4d7d184cc8854aa5af1de4718db556f5",
  }
```

```
Error: expect(received).not.toContain(expected) // indexOf

Expected substring: not "Ktoś miał dostęp"
Received string:        "T:\\Druga nazwa\\Znika\\druga nazwa.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": StringMatching /inne nazwy.*nie wiadomo/,
+   "error": "T:\\Druga nazwa\\Zmieniona\\druga nazwa.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "d33505012da7499c829370628305e6af",
  }
```

```
Error: expect(received).not.toContain(expected) // indexOf

Expected substring: not "Ktoś miał dostęp"
Received string:        "T:\\Druga nazwa\\Zmieniona\\druga nazwa.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Array [
-   1,
-   12288,
+   0,
+   0,
  ]
```

# Test source

```ts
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
  1568 |   const dir = programFiles('Druga nazwa')
  1569 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1570 |     mkdirSync(`${dir}\\${n}`)
  1571 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1572 |     return `${dir}\\${n}\\druga nazwa.dll`
  1573 |   })
  1574 |   const lone = file(`${dir}\\sam.dll`)
  1575 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1576 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1577 |   expect((await allow(lone)).warning).toBeUndefined()
  1578 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1579 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1580 |   rmSync(`${dir}\\Znika\\a.dll`)
  1581 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1582 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1583 |     const r = returned(id)
  1584 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1585 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1586 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1587 |   }
  1588 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1589 |   const shown = (await list()).find((i) => i.id === gone)!
  1590 |   const t = await ticket(gone)
> 1591 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
       |                                           ^ Error: expect(received).toEqual(expected) // deep equality
  1592 |   expect.soft(t.files).toBe(1)
  1593 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1594 | })
  1595 | 
  1596 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1597 |   const dir = programFiles('Bez pieczęci')
  1598 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1599 |   mkdirSync(paths[1]!)
  1600 |   file(`${paths[1]}\\b.dll`)
  1601 |   for (const [i, path] of paths.entries())
  1602 |     for (const point of ['seal.begin', 'seal.write']) {
  1603 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1604 |       const [r] = await takenAs([path])
  1605 |       rmSync(POINT)
  1606 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1607 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1608 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1609 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1610 |     }
  1611 |   // As when the power goes between the rename and the seal.
  1612 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1613 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1614 |   expect(consent(t)).toBe(0)
  1615 |   asOwner('q.put', { ticketId: t.ticketId })
  1616 |   expect(existsSync(paths[0]!)).toBe(false)
  1617 |   await ready()
  1618 |   const [kept] = await list()
  1619 |   expect(kept).toMatchObject({ path: paths[0] })
  1620 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1621 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1622 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1623 | })
  1624 | 
  1625 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1626 |   const dir = programFiles('W trakcie')
  1627 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1628 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1629 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1630 |   const make = (n: number, folder: boolean): string => {
  1631 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1632 |     mkdirSync(`${dir}\\${n}`)
  1633 |     file(`${dir}\\${n}\\w.dll`)
  1634 |     return `${dir}\\${n}`
  1635 |   }
  1636 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1637 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1638 |   let n = 0
  1639 |   for (const [what, folder, work] of [
  1640 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1641 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1642 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1643 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1644 |   ] as const) {
  1645 |     const path = make(n++, folder)
  1646 |     let done = meanwhile('put.count', work)
  1647 |     const [r] = await takenAs([path])
  1648 |     await done()
  1649 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1650 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1651 |     expect.soft(existsSync(path), what).toBe(false)
  1652 |     if (r!.id) {
  1653 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1654 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1655 |     }
  1656 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1657 | 
  1658 |     const away = make(n++, folder)
  1659 |     const [id] = (await taken(away)) as [string]
  1660 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1661 |     expect(consent(t)).toBe(0)
  1662 |     done = meanwhile('restore.sealed', work)
  1663 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1664 |     await done()
  1665 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1666 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1667 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1668 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1669 |   }
  1670 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1671 |   const path = make(n++, true)
  1672 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1673 |   const [r] = await takenAs([path])
  1674 |   await done()
  1675 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1676 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1677 |   expect.soft(held()).toEqual([])
  1678 | })
  1679 | 
  1680 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1681 |   const dir = programFiles('Antywirus')
  1682 |   const app = `${dir}\\Program`
  1683 |   mkdirSync(app)
  1684 |   file(`${app}\\w.dll`)
  1685 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1686 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1687 |     const done = meanwhile('put.count', look, 300)
  1688 |     const [r] = await takenAs([path])
  1689 |     await done()
  1690 |     expect(r!.error).toBeUndefined()
  1691 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
```