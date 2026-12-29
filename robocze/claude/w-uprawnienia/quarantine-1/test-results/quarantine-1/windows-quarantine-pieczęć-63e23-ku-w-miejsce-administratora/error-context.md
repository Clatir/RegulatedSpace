# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora
- Location: tests\windows\quarantine.spec.ts:1572:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Podrobiona pieczęć\\druga.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "523148c172f3401da918c7904c799c08",
-   "path": "T:\\Podrobiona pieczęć\\druga.dll",
  }
```

# Test source

```ts
  1500 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1501 |   expect(readdirSync(dir)).toEqual([])
  1502 |   expect(purge(await ticket(...ids))).toBe(0)
  1503 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1504 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1505 | })
  1506 | 
  1507 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1508 | 
  1509 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1510 | const dates = (path: string, work: string): void => void ps(`
  1511 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1512 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1513 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1514 |   ${work}
  1515 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1516 | 
  1517 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1518 |   const dir = programFiles('Miejsce administratora')
  1519 |   const target = fresh('Folder konta')
  1520 |   const program = (name: string): string => {
  1521 |     const app = `${dir}\\${name}`
  1522 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1523 |     file(`${app}\\program.exe`, 'program')
  1524 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1525 |     return app
  1526 |   }
  1527 |   const lone = (name: string): string => {
  1528 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1529 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1530 |   }
  1531 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1532 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1533 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1534 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1535 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1536 |   }
  1537 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1538 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1539 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1540 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1541 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1542 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1543 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1544 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1545 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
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
> 1600 |   expect(returned(other)).toEqual({ id: other, path: second })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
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
  1646 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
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
```