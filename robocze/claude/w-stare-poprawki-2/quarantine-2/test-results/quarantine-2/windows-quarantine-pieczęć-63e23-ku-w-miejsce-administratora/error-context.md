# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora
- Location: tests\windows\quarantine.spec.ts:1605:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Podrobiona pieczęć\\druga.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "f38d7e0b228d48efb0404f3bf6eca88b",
-   "path": "T:\\Podrobiona pieczęć\\druga.dll",
  }
```

# Test source

```ts
  1533 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1534 |   expect(readdirSync(dir)).toEqual([])
  1535 |   expect(purge(await ticket(...ids))).toBe(0)
  1536 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1537 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1538 | })
  1539 | 
  1540 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1541 | 
  1542 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1543 | const dates = (path: string, work: string): void => void ps(`
  1544 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1545 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1546 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1547 |   ${work}
  1548 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1549 | 
  1550 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1551 |   const dir = programFiles('Miejsce administratora')
  1552 |   const target = fresh('Folder konta')
  1553 |   const program = (name: string): string => {
  1554 |     const app = `${dir}\\${name}`
  1555 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1556 |     file(`${app}\\program.exe`, 'program')
  1557 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1558 |     return app
  1559 |   }
  1560 |   const lone = (name: string): string => {
  1561 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1562 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1563 |   }
  1564 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1565 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1566 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1567 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1568 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1569 |   }
  1570 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1571 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1572 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1573 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1574 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1575 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1576 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1577 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1578 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1579 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1580 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1581 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1582 |   ]
  1583 |   const ids = await taken(...cases.map(([, path]) => path))
  1584 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1585 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1586 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1587 |     if (spoil) spoil(entry)
  1588 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1589 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1590 |     const beside = readdirSync(above)
  1591 |     const r = returned(id)
  1592 |     if (!spoil) {
  1593 |       expect.soft(r, what).toEqual({ id, path })
  1594 |       continue
  1595 |     }
  1596 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1597 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1598 |     expect.soft(held(), what).toContain(id)
  1599 |   }
  1600 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1601 | })
  1602 | 
  1603 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1604 | 
  1605 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1606 |   const dir = programFiles('Podrobiona pieczęć')
  1607 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1608 |   // The account can make the mark itself: it is no secret.
  1609 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1610 |   const [id, other] = (await taken(path, second)) as [string, string]
  1611 |   const seals = `${TEST.data}\\seals`
  1612 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1613 |   const genuine = readFileSync(seal, 'utf8')
  1614 |   enter(entry)
  1615 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1616 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1617 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1618 |   const write = (text: string): void => {
  1619 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1620 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1621 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1622 |   }
  1623 |   const refused = (what: string): void => {
  1624 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1625 |     expect.soft(readdirSync(dir), what).toEqual([])
  1626 |   }
  1627 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1628 |   refused('nowy znacznik')
  1629 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1630 |   refused('prawdziwa pieczęć innej rzeczy')
  1631 |   write(genuine)
  1632 |   refused('jej własna pieczęć')
> 1633 |   expect(returned(other)).toEqual({ id: other, path: second })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
  1634 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1635 | })
  1636 | 
  1637 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1638 |   const dir = programFiles('Bez dziennika')
  1639 |   const mine = fresh('Moje bez dziennika')
  1640 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1641 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1642 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1643 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1644 |   expect(consent(before)).toBe(0)
  1645 |   const own = file(`${mine}\\moje.txt`)
  1646 |   let ownId = ''
  1647 |   log('deletejournal')
  1648 |   try {
  1649 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1650 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1651 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1652 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1653 |     // What the account may move itself goes as before.
  1654 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1655 |     expect(r!.error).toBeUndefined()
  1656 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1657 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1658 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1659 |   } finally {
  1660 |     log('createjournal')
  1661 |   }
  1662 |   // The same bytes and the dates put back leave nothing to see now.
  1663 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1664 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1665 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1666 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1667 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1668 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1669 | })
  1670 | 
  1671 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1672 |   const mine = fresh('Moje do oddania')
  1673 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1674 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1675 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1676 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1677 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1678 |   enter(`${HOLD}\\${ids[1]}`)
  1679 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  1680 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1681 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1682 | })
  1683 | 
  1684 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1685 |   const dir = programFiles('Dwie nazwy')
  1686 |   const pair = (name: string): [string, string] => {
  1687 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1688 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1689 |     linkSync(file(names[0], 9000), names[1])
  1690 |     return names
  1691 |   }
  1692 |   const both = (names: string[]): void => {
  1693 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1694 |   }
  1695 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1696 | 
  1697 |   const first = pair('Razem')
  1698 |   expect(await sums(first)).toBe(1)
  1699 |   const ids = await taken(...first)
  1700 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1701 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1702 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1703 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1704 |   const t = asOwner('q.allowBack', { ids }) as Back
  1705 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1706 |   expect(consent(t)).toBe(0)
  1707 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1708 |   both(first)
  1709 | 
  1710 |   // The other way round, and each with a consent of its own.
  1711 |   const second = pair('Po kolei').reverse()
  1712 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1713 |   both(second)
  1714 | 
  1715 |   // One of them deep in a folder that lies in the quarantine already.
  1716 |   const third = pair('Z folderem')
  1717 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1718 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1719 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1720 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1721 |   both(third)
  1722 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1723 | })
  1724 | 
  1725 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1726 |   const dir = programFiles('Druga nazwa')
  1727 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1728 |     mkdirSync(`${dir}\\${n}`)
  1729 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1730 |     return `${dir}\\${n}\\druga nazwa.dll`
  1731 |   })
  1732 |   const lone = file(`${dir}\\sam.dll`)
  1733 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
```