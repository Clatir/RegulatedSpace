# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> opis jednej nazwy pliku zmieniony, gdy przenosi się druga, nie dostaje pieczęci
- Location: tests\windows\quarantine.spec.ts:1570:1

# Error details

```
Error: put.moved

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 1

  Object {
-   "code": "odmowa",
-   "error": "T:\\Cudzy opis\\podmieniona.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "e7eae089f32e4e36bcc1e9751bb5c067",
+   "path": "T:\\Cudzy opis\\podmieniona.dll",
  }
```

```
Error: put.moved

expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Array [
    "druga.dll",
+   "podmieniona.dll",
  ]
```

```
Error: restore.moved

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 1

  Object {
-   "code": "odmowa",
-   "error": "T:\\Cudzy opis\\podmieniona.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "4c55c26ce75a45d18b79fe90be469d47",
+   "path": "T:\\Cudzy opis\\podmieniona.dll",
  }
```

```
Error: restore.moved

expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Array [
    "druga.dll",
+   "podmieniona.dll",
  ]
```

# Test source

```ts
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
  1553 | /** Writes `now` over the description of an entry; for `meanwhile`. */
  1554 | const described = (id: string, now: string): string => {
  1555 |   const copy = `${ROOT}\\opis-${id}.json`
  1556 |   writeFileSync(copy, now)
  1557 |   return `[IO.File]::WriteAllBytes('${HOLD}\\${id}\\meta.json', [IO.File]::ReadAllBytes('${copy}'))`
  1558 | }
  1559 | const descriptionOf = (id: string): string => readFileSync(`${HOLD}\\${id}\\meta.json`, 'utf8')
  1560 | 
  1561 | test('nietknięty plik wraca za zgodą, także ten bez znacznika archiwum, który Windows dopisuje przy zmianie nazwy', async () => {
  1562 |   const dir = programFiles('Archiwum')
  1563 |   const paths = [file(`${dir}\\ze znacznikiem.dll`), file(`${dir}\\bez znacznika.dll`)]
  1564 |   ps(`attrib -A '${paths[1]}'`)
  1565 |   const before = paths.map(snap)
  1566 |   for (const [i, id] of (await taken(...paths)).entries()) expect.soft(returned(id)).toEqual({ id, path: paths[i] })
  1567 |   expect(paths.map(snap)).toEqual(before)
  1568 | })
  1569 | 
  1570 | test('opis jednej nazwy pliku zmieniony, gdy przenosi się druga, nie dostaje pieczęci', async () => {
  1571 |   const dir = programFiles('Cudzy opis')
  1572 |   for (const point of ['put.moved', 'restore.moved']) {
  1573 |     const names = [`${dir}\\pierwsza.dll`, `${dir}\\druga.dll`] as const
  1574 |     linkSync(file(names[0], 9000), names[1])
  1575 |     const [first] = (await taken(names[0])) as [string]
  1576 |     const other = descriptionOf(first).replace('pierwsza.dll', 'podmieniona.dll')
  1577 |     expect(other).toContain('podmieniona.dll')
  1578 |     let done = async (): Promise<void> => {}
  1579 |     if (point === 'put.moved') done = meanwhile(point, described(first, other))
  1580 |     const [r] = await takenAs([names[1]])
  1581 |     expect(r!.error).toBeUndefined()
  1582 |     const second = r!.id!
  1583 |     if (point === 'put.moved') await done()
  1584 |     const t = asOwner('q.allowBack', { ids: [second] }) as Back
  1585 |     expect(consent(t)).toBe(0)
  1586 |     if (point === 'restore.moved') done = meanwhile(point, described(first, other))
  1587 |     expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual([{ id: second, path: names[1] }])
  1588 |     if (point === 'restore.moved') await done()
  1589 |     expect.soft(returned(first), point).toEqual({ id: first, code: 'odmowa', error: `${dir}\\podmieniona.dll: ${TOUCHED}` })
> 1590 |     expect.soft(readdirSync(dir), point).toEqual(['druga.dll'])
       |                                          ^ Error: restore.moved
  1591 |     for (const n of readdirSync(dir)) rmSync(`${dir}\\${n}`)
  1592 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1593 |   }
  1594 | })
  1595 | 
  1596 | test('opis podmieniony między ustaleniem drogi powrotnej a sprawdzeniem pieczęci: zgoda nie pokazuje innej ścieżki niż ta, którą rzecz wraca', async () => {
  1597 |   const dir = programFiles('Inna droga')
  1598 |   const path = file(`${dir}\\prawdziwa.dll`)
  1599 |   const [id] = (await taken(path)) as [string]
  1600 |   const genuine = descriptionOf(id)
  1601 |   const other = genuine.replace('prawdziwa.dll', 'podmieniona.dll')
  1602 |   expect(other).not.toBe(genuine)
  1603 |   for (const [what, before, after] of [['cudzy opis, potem prawdziwy', other, genuine], ['prawdziwy opis, potem cudzy', genuine, other]] as const) {
  1604 |     writeFileSync(`${HOLD}\\${id}\\meta.json`, before)
  1605 |     const done = meanwhile('back.check', described(id, after))
  1606 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1607 |     await done()
  1608 |     let r: { code?: string } = t
  1609 |     if (t.ok) {
  1610 |       expect.soft(t.summary, what).toContain(path)
  1611 |       expect(consent(t)).toBe(0)
  1612 |       r = (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  1613 |     }
  1614 |     expect.soft(r.code, `${what}: ${JSON.stringify(r)}`).toBe('odmowa')
  1615 |     expect.soft(readdirSync(dir), what).toEqual([])
  1616 |     if (!held().includes(id)) return
  1617 |   }
  1618 |   // The thing itself was never touched, so with its own description it goes back.
  1619 |   writeFileSync(`${HOLD}\\${id}\\meta.json`, genuine)
  1620 |   expect(returned(id)).toEqual({ id, path })
  1621 | })
  1622 | 
  1623 | test('gdy rzeczy nie da się policzyć po powrocie, program próbuje jeszcze raz, a potem nie mówi, że ktoś miał do niej dostęp', async () => {
  1624 |   const dir = programFiles('Bez liczenia')
  1625 |   const path = file(`${dir}\\a.dll`)
  1626 |   for (const times of [1, 1000]) {
  1627 |     const [id] = (await taken(path)) as [string]
  1628 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1629 |     expect(consent(t)).toBe(0)
  1630 |     writeFileSync(POINT, JSON.stringify({ fail: 'restore.count', passes: 0, times }))
  1631 |     const [r] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1632 |     rmSync(POINT)
  1633 |     if (times === 1) {
  1634 |       expect.soft(r).toEqual({ id, path })
  1635 |       if (r!.error) for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1636 |       if (!existsSync(path)) file(path)
  1637 |       continue
  1638 |     }
  1639 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/odczyt przerwany przez test.*wróciła do kwarantanny/) })
  1640 |     expect.soft(existsSync(path)).toBe(false)
  1641 |     expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: `${path}: Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz,${NOT_BACK}` })
  1642 |     expect(purge(await ticket(id))).toBe(0)
  1643 |   }
  1644 | })
  1645 | 
  1646 | test('rzecz cofnięta zaraz po przeniesieniu wraca na swoje miejsce, choćby ktoś zmienił jej opis na dysku', async () => {
  1647 |   const dir = programFiles('Cofnięta')
  1648 |   const path = `${dir}\\Folder`
  1649 |   mkdirSync(path)
  1650 |   file(`${path}\\a.dll`)
  1651 |   // An administrator: everything is their own, so a change in the quarantine still lets it go back.
  1652 |   const [m] = await measure(path)
  1653 |   const done = meanwhile('put.count', `$f = (Split-Path $item) + '\\meta.json'; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('Folder"', 'Obcy"')); [IO.File]::WriteAllText("$item\\a.dll", 'nowe')`)
  1654 |   const [r] = await putAs([exact(m!)])
  1655 |   await done()
  1656 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining(`wszystko wróciło na miejsce: ${path}`) })
  1657 |   expect.soft(readdirSync(dir)).toEqual(['Folder'])
  1658 |   expect.soft(held()).toEqual([])
  1659 | })
  1660 | 
  1661 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1662 |   const dir = programFiles('Druga nazwa')
  1663 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1664 |     mkdirSync(`${dir}\\${n}`)
  1665 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1666 |     return `${dir}\\${n}\\druga nazwa.dll`
  1667 |   })
  1668 |   const lone = file(`${dir}\\sam.dll`)
  1669 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1670 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1671 |   expect((await allow(lone)).warning).toBeUndefined()
  1672 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1673 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1674 |   rmSync(`${dir}\\Znika\\a.dll`)
  1675 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1676 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1677 |     const r = returned(id)
  1678 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1679 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1680 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1681 |   }
  1682 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1683 |   const shown = (await list()).find((i) => i.id === gone)!
  1684 |   const t = await ticket(gone)
  1685 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1686 |   expect.soft(t.files).toBe(1)
  1687 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1688 | })
  1689 | 
  1690 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
```