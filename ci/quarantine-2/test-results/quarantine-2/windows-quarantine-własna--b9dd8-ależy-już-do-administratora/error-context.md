# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora
- Location: tests\windows\quarantine.spec.ts:1638:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Moje do oddania\\moje.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "b238bdca6c324e0fbcec6e8014d02fb0",
-   "path": "T:\\Moje do oddania\\moje.txt",
  }
```

# Test source

```ts
  1546 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1547 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1548 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1549 |   ]
  1550 |   const ids = await taken(...cases.map(([, path]) => path))
  1551 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1552 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1553 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1554 |     if (spoil) spoil(entry)
  1555 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1556 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1557 |     const beside = readdirSync(above)
  1558 |     const r = returned(id)
  1559 |     if (!spoil) {
  1560 |       expect.soft(r, what).toEqual({ id, path })
  1561 |       continue
  1562 |     }
  1563 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1564 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1565 |     expect.soft(held(), what).toContain(id)
  1566 |   }
  1567 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1568 | })
  1569 | 
  1570 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1571 | 
  1572 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1573 |   const dir = programFiles('Podrobiona pieczęć')
  1574 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1575 |   // The account can make the mark itself: it is no secret.
  1576 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1577 |   const [id, other] = (await taken(path, second)) as [string, string]
  1578 |   const seals = `${TEST.data}\\seals`
  1579 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1580 |   const genuine = readFileSync(seal, 'utf8')
  1581 |   enter(entry)
  1582 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1583 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1584 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1585 |   const write = (text: string): void => {
  1586 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1587 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1588 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1589 |   }
  1590 |   const refused = (what: string): void => {
  1591 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1592 |     expect.soft(readdirSync(dir), what).toEqual([])
  1593 |   }
  1594 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1595 |   refused('nowy znacznik')
  1596 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1597 |   refused('prawdziwa pieczęć innej rzeczy')
  1598 |   write(genuine)
  1599 |   refused('jej własna pieczęć')
  1600 |   expect(returned(other)).toEqual({ id: other, path: second })
  1601 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1602 | })
  1603 | 
  1604 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1605 |   const dir = programFiles('Bez dziennika')
  1606 |   const mine = fresh('Moje bez dziennika')
  1607 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1608 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1609 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1610 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1611 |   expect(consent(before)).toBe(0)
  1612 |   const own = file(`${mine}\\moje.txt`)
  1613 |   let ownId = ''
  1614 |   log('deletejournal')
  1615 |   try {
  1616 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1617 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1618 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1619 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1620 |     // What the account may move itself goes as before.
  1621 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1622 |     expect(r!.error).toBeUndefined()
  1623 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1624 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1625 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1626 |   } finally {
  1627 |     log('createjournal')
  1628 |   }
  1629 |   // The same bytes and the dates put back leave nothing to see now.
  1630 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1631 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1632 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1633 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1634 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1635 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1636 | })
  1637 | 
  1638 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1639 |   const mine = fresh('Moje do oddania')
  1640 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1641 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1642 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1643 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1644 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1645 |   enter(`${HOLD}\\${ids[1]}`)
> 1646 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
       |                                  ^ Error: expect(received).toEqual(expected) // deep equality
  1647 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1648 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1649 | })
  1650 | 
  1651 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1652 |   const dir = programFiles('Dwie nazwy')
  1653 |   const pair = (name: string): [string, string] => {
  1654 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1655 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1656 |     linkSync(file(names[0], 9000), names[1])
  1657 |     return names
  1658 |   }
  1659 |   const both = (names: string[]): void => {
  1660 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1661 |   }
  1662 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1663 | 
  1664 |   const first = pair('Razem')
  1665 |   expect(await sums(first)).toBe(1)
  1666 |   const ids = await taken(...first)
  1667 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1668 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1669 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1670 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1671 |   const t = asOwner('q.allowBack', { ids }) as Back
  1672 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1673 |   expect(consent(t)).toBe(0)
  1674 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1675 |   both(first)
  1676 | 
  1677 |   // The other way round, and each with a consent of its own.
  1678 |   const second = pair('Po kolei').reverse()
  1679 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1680 |   both(second)
  1681 | 
  1682 |   // One of them deep in a folder that lies in the quarantine already.
  1683 |   const third = pair('Z folderem')
  1684 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1685 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1686 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1687 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1688 |   both(third)
  1689 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1690 | })
  1691 | 
  1692 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1693 |   const dir = programFiles('Druga nazwa')
  1694 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1695 |     mkdirSync(`${dir}\\${n}`)
  1696 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1697 |     return `${dir}\\${n}\\druga nazwa.dll`
  1698 |   })
  1699 |   const lone = file(`${dir}\\sam.dll`)
  1700 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1701 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1702 |   expect((await allow(lone)).warning).toBeUndefined()
  1703 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1704 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1705 |   rmSync(`${dir}\\Znika\\a.dll`)
  1706 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1707 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1708 |     const r = returned(id)
  1709 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1710 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1711 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1712 |   }
  1713 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1714 |   const shown = (await list()).find((i) => i.id === gone)!
  1715 |   const t = await ticket(gone)
  1716 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1717 |   expect.soft(t.files).toBe(1)
  1718 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1719 | })
  1720 | 
  1721 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1722 |   const dir = programFiles('Bez pieczęci')
  1723 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1724 |   mkdirSync(paths[1]!)
  1725 |   file(`${paths[1]}\\b.dll`)
  1726 |   for (const [i, path] of paths.entries())
  1727 |     for (const point of ['seal.begin', 'seal.write']) {
  1728 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1729 |       const [r] = await takenAs([path])
  1730 |       rmSync(POINT)
  1731 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1732 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1733 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1734 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1735 |     }
  1736 |   // As when the power goes between the rename and the seal.
  1737 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1738 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1739 |   expect(consent(t)).toBe(0)
  1740 |   asOwner('q.put', { ticketId: t.ticketId })
  1741 |   expect(existsSync(paths[0]!)).toBe(false)
  1742 |   await ready()
  1743 |   const [kept] = await list()
  1744 |   expect(kept).toMatchObject({ path: paths[0] })
  1745 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1746 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
```