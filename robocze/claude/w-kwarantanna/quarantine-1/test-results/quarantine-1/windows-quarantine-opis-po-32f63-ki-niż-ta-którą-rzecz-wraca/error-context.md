# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> opis podmieniony między ustaleniem drogi powrotnej a sprawdzeniem pieczęci: zgoda nie pokazuje innej ścieżki niż ta, którą rzecz wraca
- Location: tests\windows\quarantine.spec.ts:1633:1

# Error details

```
Error: cudzy opis, potem prawdziwy

expect(received).toContain(expected) // indexOf

Expected substring: "T:\\Inna droga\\prawdziwa.dll"
Received string:    "Powrót z kwarantanny: 1 plik, 8,0 KB: T:\\Inna droga\\podmieniona.dll"
```

```
Error: cudzy opis, potem prawdziwy: {"id":"f3611f94948b419aa0baa57bf4d367c2","path":"T:\\Inna droga\\podmieniona.dll"}

expect(received).toBe(expected) // Object.is equality

Expected: "odmowa"
Received: undefined
```

```
Error: cudzy opis, potem prawdziwy

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "podmieniona.dll",
+ ]
```

# Test source

```ts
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
  1590 | /** Writes `now` over the description of an entry; for `meanwhile`. */
  1591 | const described = (id: string, now: string): string => {
  1592 |   const copy = `${ROOT}\\opis-${id}.json`
  1593 |   writeFileSync(copy, now)
  1594 |   return `[IO.File]::WriteAllBytes('${HOLD}\\${id}\\meta.json', [IO.File]::ReadAllBytes('${copy}'))`
  1595 | }
  1596 | const descriptionOf = (id: string): string => readFileSync(`${HOLD}\\${id}\\meta.json`, 'utf8')
  1597 | 
  1598 | test('nietknięty plik wraca za zgodą, także ten bez znacznika archiwum, który Windows dopisuje przy zmianie nazwy', async () => {
  1599 |   const dir = programFiles('Archiwum')
  1600 |   const paths = [file(`${dir}\\ze znacznikiem.dll`), file(`${dir}\\bez znacznika.dll`)]
  1601 |   ps(`attrib -A '${paths[1]}'`)
  1602 |   const before = paths.map(snap)
  1603 |   for (const [i, id] of (await taken(...paths)).entries()) expect.soft(returned(id)).toEqual({ id, path: paths[i] })
  1604 |   expect(paths.map(snap)).toEqual(before)
  1605 | })
  1606 | 
  1607 | test('opis jednej nazwy pliku zmieniony, gdy przenosi się druga, nie dostaje pieczęci', async () => {
  1608 |   const dir = programFiles('Cudzy opis')
  1609 |   for (const point of ['put.moved', 'restore.moved']) {
  1610 |     const names = [`${dir}\\pierwsza.dll`, `${dir}\\druga.dll`] as const
  1611 |     linkSync(file(names[0], 9000), names[1])
  1612 |     const [first] = (await taken(names[0])) as [string]
  1613 |     const other = descriptionOf(first).replace('pierwsza.dll', 'podmieniona.dll')
  1614 |     expect(other).toContain('podmieniona.dll')
  1615 |     let done = async (): Promise<void> => {}
  1616 |     if (point === 'put.moved') done = meanwhile(point, described(first, other))
  1617 |     const [r] = await takenAs([names[1]])
  1618 |     expect(r!.error).toBeUndefined()
  1619 |     const second = r!.id!
  1620 |     if (point === 'put.moved') await done()
  1621 |     const t = asOwner('q.allowBack', { ids: [second] }) as Back
  1622 |     expect(consent(t)).toBe(0)
  1623 |     if (point === 'restore.moved') done = meanwhile(point, described(first, other))
  1624 |     expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual([{ id: second, path: names[1] }])
  1625 |     if (point === 'restore.moved') await done()
  1626 |     expect.soft(returned(first), point).toEqual({ id: first, code: 'odmowa', error: `${dir}\\podmieniona.dll: ${TOUCHED}` })
  1627 |     expect.soft(readdirSync(dir), point).toEqual(['druga.dll'])
  1628 |     for (const n of readdirSync(dir)) rmSync(`${dir}\\${n}`)
  1629 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1630 |   }
  1631 | })
  1632 | 
  1633 | test('opis podmieniony między ustaleniem drogi powrotnej a sprawdzeniem pieczęci: zgoda nie pokazuje innej ścieżki niż ta, którą rzecz wraca', async () => {
  1634 |   const dir = programFiles('Inna droga')
  1635 |   const path = file(`${dir}\\prawdziwa.dll`)
  1636 |   const [id] = (await taken(path)) as [string]
  1637 |   const genuine = descriptionOf(id)
  1638 |   const other = genuine.replace('prawdziwa.dll', 'podmieniona.dll')
  1639 |   expect(other).not.toBe(genuine)
  1640 |   for (const [what, before, after] of [['cudzy opis, potem prawdziwy', other, genuine], ['prawdziwy opis, potem cudzy', genuine, other]] as const) {
  1641 |     writeFileSync(`${HOLD}\\${id}\\meta.json`, before)
  1642 |     const done = meanwhile('back.way', described(id, after))
  1643 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1644 |     await done()
  1645 |     let r: { code?: string } = t
  1646 |     if (t.ok) {
  1647 |       expect.soft(t.summary, what).toContain(path)
  1648 |       expect(consent(t)).toBe(0)
  1649 |       r = (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  1650 |     }
  1651 |     expect.soft(r.code, `${what}: ${JSON.stringify(r)}`).toBe('odmowa')
> 1652 |     expect.soft(readdirSync(dir), what).toEqual([])
       |                                         ^ Error: cudzy opis, potem prawdziwy
  1653 |     if (!held().includes(id)) return
  1654 |   }
  1655 |   // The thing itself was never touched, so with its own description it goes back.
  1656 |   writeFileSync(`${HOLD}\\${id}\\meta.json`, genuine)
  1657 |   expect(returned(id)).toEqual({ id, path })
  1658 | })
  1659 | 
  1660 | test('gdy rzeczy nie da się policzyć po powrocie, program próbuje jeszcze raz, a potem nie mówi, że ktoś miał do niej dostęp', async () => {
  1661 |   const dir = programFiles('Bez liczenia')
  1662 |   const path = file(`${dir}\\a.dll`)
  1663 |   for (const times of [1, 1000]) {
  1664 |     const [id] = (await taken(path)) as [string]
  1665 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1666 |     expect(consent(t)).toBe(0)
  1667 |     writeFileSync(POINT, JSON.stringify({ fail: 'restore.count', passes: 0, times }))
  1668 |     const [r] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1669 |     rmSync(POINT)
  1670 |     if (times === 1) {
  1671 |       expect.soft(r).toEqual({ id, path })
  1672 |       if (r!.error) for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1673 |       if (!existsSync(path)) file(path)
  1674 |       continue
  1675 |     }
  1676 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/odczyt przerwany przez test.*wróciła do kwarantanny/) })
  1677 |     expect.soft(existsSync(path)).toBe(false)
  1678 |     expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: `${path}: Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz,${NOT_BACK}` })
  1679 |     expect(purge(await ticket(id))).toBe(0)
  1680 |   }
  1681 | })
  1682 | 
  1683 | test('rzecz cofnięta zaraz po przeniesieniu wraca na swoje miejsce, choćby ktoś zmienił jej opis na dysku', async () => {
  1684 |   const dir = programFiles('Cofnięta')
  1685 |   const path = `${dir}\\Folder`
  1686 |   mkdirSync(path)
  1687 |   file(`${path}\\a.dll`)
  1688 |   // An administrator: everything is their own, so a change in the quarantine still lets it go back.
  1689 |   const [m] = await measure(path)
  1690 |   const done = meanwhile('put.count', `$f = (Split-Path $item) + '\\meta.json'; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('Folder"', 'Obcy"')); [IO.File]::WriteAllText("$item\\a.dll", 'nowe')`)
  1691 |   const [r] = await putAs([exact(m!)])
  1692 |   await done()
  1693 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining(`wszystko wróciło na miejsce: ${path}`) })
  1694 |   expect.soft(readdirSync(dir)).toEqual(['Folder'])
  1695 |   expect.soft(held()).toEqual([])
  1696 | })
  1697 | 
  1698 | test('rzecz administratora cofana zaraz po przeniesieniu: antywirus jej nie zatrzymuje, a ruszona po policzeniu nie wraca', async () => {
  1699 |   const dir = programFiles('Cofana')
  1700 |   // Without a seal it has to go back, and that is where these are looked at.
  1701 |   const unsealed = { fail: 'seal.write', passes: 0 }
  1702 |   const scanned = file(`${dir}\\skanowana.dll`)
  1703 |   let done = meanwhile('put.count', `$h = $null; try { $h = [IO.File]::Open($item, 'Open', 'Read', 'ReadWrite, Delete') } catch { }; Start-Sleep 8; if ($h) { $h.Dispose() }`, 3000, unsealed)
  1704 |   const [first] = await takenAs([scanned])
  1705 |   await done()
  1706 |   expect.soft(first).toEqual({ path: scanned, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test.*wszystko wróciło na miejsce/) })
  1707 |   expect.soft(existsSync(scanned)).toBe(true)
  1708 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1709 | 
  1710 |   const folder = `${dir}\\Program`
  1711 |   mkdirSync(folder)
  1712 |   file(`${folder}\\w.dll`)
  1713 |   for (const [path, touched] of [[file(`${dir}\\ruszona.dll`), '$item'], [folder, '"$item\\w.dll"']] as const) {
  1714 |     done = meanwhile('put.journal', `icacls ${touched} /grant '*${owner.sid}:F' | Out-Null`, 8000, unsealed)
  1715 |     const [r] = await takenAs([path])
  1716 |     await done()
  1717 |     expect.soft(r, path).toMatchObject({ path, code: 'zmienione', id: expect.any(String), error: expect.stringContaining('Ktoś miał dostęp') })
  1718 |     expect.soft(r!.error, path).not.toContain('można ją stamtąd przywrócić')
  1719 |     expect.soft(existsSync(path), path).toBe(false)
  1720 |     if (r!.id) expect.soft(returned(r!.id), path).toMatchObject({ code: 'odmowa' })
  1721 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1722 |   }
  1723 | 
  1724 |   // Its place leads elsewhere now, so it stays, and without a seal for good.
  1725 |   const place = `${dir}\\Miejsce`
  1726 |   mkdirSync(place)
  1727 |   const path = file(`${place}\\a.dll`)
  1728 |   const target = fresh('Cel')
  1729 |   done = meanwhile('put.journal', `Rename-Item -LiteralPath '${place}' 'Miejsce inne'; New-Item -ItemType Junction -Path '${place}' -Target '${target}' | Out-Null`, 8000, unsealed)
  1730 |   const [stays] = await takenAs([path])
  1731 |   await done()
  1732 |   rmSync(place)
  1733 |   renameSync(`${place} inne`, place)
  1734 |   expect.soft(stays).toMatchObject({ path, code: 'zmienione', id: expect.any(String), error: expect.stringContaining('nie wstawi jej w miejsce administratora') })
  1735 |   expect.soft(stays!.error).not.toContain('można ją stamtąd przywrócić')
  1736 |   expect.soft(returned(stays!.id!)).toMatchObject({ code: 'odmowa' })
  1737 |   expect(purge(await ticket(stays!.id!))).toBe(0)
  1738 | })
  1739 | 
  1740 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1741 |   const dir = programFiles('Druga nazwa')
  1742 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1743 |     mkdirSync(`${dir}\\${n}`)
  1744 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1745 |     return `${dir}\\${n}\\druga nazwa.dll`
  1746 |   })
  1747 |   const lone = file(`${dir}\\sam.dll`)
  1748 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1749 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1750 |   expect((await allow(lone)).warning).toBeUndefined()
  1751 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1752 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
```