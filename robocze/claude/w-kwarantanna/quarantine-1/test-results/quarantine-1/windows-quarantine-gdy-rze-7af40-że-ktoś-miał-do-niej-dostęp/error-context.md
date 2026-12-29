# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> gdy rzeczy nie da się policzyć po powrocie, program próbuje jeszcze raz, a potem nie mówi, że ktoś miał do niej dostęp
- Location: tests\windows\quarantine.spec.ts:1623:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "Po przywróceniu nie udało się sprawdzić, czy to nadal ta sama rzecz (odczyt przerwany przez test), więc wróciła do kwarantanny.",
    "id": "7467e625d320417aa8834c19e28d62b7",
-   "path": "T:\\Bez liczenia\\a.dll",
  }
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": "T:\\Bez liczenia\\a.dll: Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
+   "error": "T:\\Bez liczenia\\a.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "d3b8b581d38c42e3b3406a0e3b2535f6",
  }
```

# Test source

```ts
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
  1590 |     expect.soft(readdirSync(dir), point).toEqual(['druga.dll'])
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
> 1641 |     expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: `${path}: Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz,${NOT_BACK}` })
       |                               ^ Error: expect(received).toEqual(expected) // deep equality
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
  1691 |   const dir = programFiles('Bez pieczęci')
  1692 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1693 |   mkdirSync(paths[1]!)
  1694 |   file(`${paths[1]}\\b.dll`)
  1695 |   for (const [i, path] of paths.entries())
  1696 |     for (const point of ['seal.begin', 'seal.write']) {
  1697 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1698 |       const [r] = await takenAs([path])
  1699 |       rmSync(POINT)
  1700 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1701 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1702 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1703 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1704 |     }
  1705 |   // As when the power goes between the rename and the seal.
  1706 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1707 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1708 |   expect(consent(t)).toBe(0)
  1709 |   asOwner('q.put', { ticketId: t.ticketId })
  1710 |   expect(existsSync(paths[0]!)).toBe(false)
  1711 |   await ready()
  1712 |   const [kept] = await list()
  1713 |   expect(kept).toMatchObject({ path: paths[0] })
  1714 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1715 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1716 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1717 | })
  1718 | 
  1719 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1720 |   const dir = programFiles('W trakcie')
  1721 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1722 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1723 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1724 |   const make = (n: number, folder: boolean): string => {
  1725 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1726 |     mkdirSync(`${dir}\\${n}`)
  1727 |     file(`${dir}\\${n}\\w.dll`)
  1728 |     return `${dir}\\${n}`
  1729 |   }
  1730 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1731 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1732 |   let n = 0
  1733 |   for (const [what, folder, work] of [
  1734 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1735 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1736 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1737 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1738 |   ] as const) {
  1739 |     const path = make(n++, folder)
  1740 |     let done = meanwhile('put.count', work)
  1741 |     const [r] = await takenAs([path])
```