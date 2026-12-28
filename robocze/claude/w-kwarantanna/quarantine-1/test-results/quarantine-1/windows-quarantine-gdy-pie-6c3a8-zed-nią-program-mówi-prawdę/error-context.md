# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę
- Location: tests\windows\quarantine.spec.ts:1596:1

# Error details

```
Error: seal.begin 0

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 0

  Object {
-   "code": "blad",
-   "error": StringMatching /odczyt przerwany przez test/,
    "path": "T:\\Bez pieczęci\\a.dll",
  }
```

```
Error: seal.begin 0

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: seal.begin 0

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "c2b577f9d4634eafb9471dd27971543d",
+ ]
```

```
Error: seal.write 0

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 0

  Object {
-   "code": "blad",
-   "error": StringMatching /odczyt przerwany przez test/,
    "path": "T:\\Bez pieczęci\\a.dll",
  }
```

```
Error: seal.write 0

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: seal.write 0

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "dbaef79e6d8448368c55b039c5a36f87",
+ ]
```

```
Error: seal.begin 1

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 0

  Object {
-   "code": "blad",
-   "error": StringMatching /odczyt przerwany przez test/,
    "path": "T:\\Bez pieczęci\\Folder",
  }
```

```
Error: seal.begin 1

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: seal.begin 1

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "cec0b0df5f4449a295ccabab9b69bc02",
+ ]
```

```
Error: seal.write 1

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 0

  Object {
-   "code": "blad",
-   "error": StringMatching /odczyt przerwany przez test/,
    "path": "T:\\Bez pieczęci\\Folder",
  }
```

```
Error: seal.write 1

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: seal.write 1

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "d826a3bb554f4f87b0392547c126e504",
+ ]
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": "T:\\Bez pieczęci\\a.dll: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
+   "error": "T:\\Bez pieczęci\\a.dll: Nie ma zapisu, jaka ta rzecz trafiła do kwarantanny, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "bd8c03221bd44691bb0bab13b025bfda",
  }
```

```
Error: expect(received).toMatch(expected)

Expected pattern: /bd8c03221bd44691bb0bab13b025bfda.*przerwan/
Received string:  "2026-12-28T23:21:43.466Z INFO start 0.3.0, proces 5344
2026-12-28T23:22:25.045Z INFO start 0.3.0, proces 3360
2026-12-28T23:22:25.090Z INFO dziennik uzupełniony po przerwaniu: przeniesienie bd8c03221bd44691bb0bab13b025bfda
"
```

# Test source

```ts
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
  1591 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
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
> 1621 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
       |                                                                       ^ Error: expect(received).toMatch(expected)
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
  1692 |   }
  1693 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1694 | })
  1695 | 
  1696 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1697 |   const dir = programFiles('Powtórzone')
  1698 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1699 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1700 |   const beside = file(`${dir}\\App.txt`)
  1701 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1702 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1703 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1704 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1705 | })
  1706 | 
  1707 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1708 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1709 |   mkdirSync(raw(dir), { recursive: true })
  1710 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1711 |   const ids: string[] = []
  1712 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1713 |   let rounds = 0
  1714 |   for (let rest = ids; rest.length; rounds++) {
  1715 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1716 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1717 |     expect(consent(t)).toBe(0)
  1718 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1719 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1720 |     expect(results.filter((r) => r.error)).toEqual([])
  1721 |     rest = rest.filter((id) => !t.ids.includes(id))
```