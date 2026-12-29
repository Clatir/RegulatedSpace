# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę
- Location: tests\windows\quarantine.spec.ts:1725:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Druga nazwa\\Zostaje\\druga nazwa.dll: Pliki tej rzeczy mają albo miały też inne nazwy. Od przeniesienia coś się zmieniło i nie wiadomo, czy tutaj, czy pod tamtą nazwą, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "0b5f6a4880c249469af0cab17d4fdf2c",
-   "path": "T:\\Druga nazwa\\Zostaje\\druga nazwa.dll",
  }
```

# Test source

```ts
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
  1734 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1735 |   expect((await allow(lone)).warning).toBeUndefined()
  1736 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
> 1737 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
       |                           ^ Error: expect(received).toEqual(expected) // deep equality
  1738 |   rmSync(`${dir}\\Znika\\a.dll`)
  1739 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1740 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1741 |     const r = returned(id)
  1742 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1743 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1744 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1745 |   }
  1746 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1747 |   const shown = (await list()).find((i) => i.id === gone)!
  1748 |   const t = await ticket(gone)
  1749 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1750 |   expect.soft(t.files).toBe(1)
  1751 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1752 | })
  1753 | 
  1754 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1755 |   const dir = programFiles('Bez pieczęci')
  1756 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1757 |   mkdirSync(paths[1]!)
  1758 |   file(`${paths[1]}\\b.dll`)
  1759 |   for (const [i, path] of paths.entries())
  1760 |     for (const point of ['seal.begin', 'seal.write']) {
  1761 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1762 |       const [r] = await takenAs([path])
  1763 |       rmSync(POINT)
  1764 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1765 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1766 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1767 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1768 |     }
  1769 |   // As when the power goes between the rename and the seal.
  1770 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1771 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1772 |   expect(consent(t)).toBe(0)
  1773 |   asOwner('q.put', { ticketId: t.ticketId })
  1774 |   expect(existsSync(paths[0]!)).toBe(false)
  1775 |   await ready()
  1776 |   const [kept] = await list()
  1777 |   expect(kept).toMatchObject({ path: paths[0] })
  1778 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1779 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1780 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1781 | })
  1782 | 
  1783 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1784 |   const dir = programFiles('W trakcie')
  1785 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1786 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1787 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1788 |   const make = (n: number, folder: boolean): string => {
  1789 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1790 |     mkdirSync(`${dir}\\${n}`)
  1791 |     file(`${dir}\\${n}\\w.dll`)
  1792 |     return `${dir}\\${n}`
  1793 |   }
  1794 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1795 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1796 |   let n = 0
  1797 |   for (const [what, folder, work] of [
  1798 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1799 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1800 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1801 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1802 |   ] as const) {
  1803 |     const path = make(n++, folder)
  1804 |     let done = meanwhile('put.count', work)
  1805 |     const [r] = await takenAs([path])
  1806 |     await done()
  1807 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1808 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1809 |     expect.soft(existsSync(path), what).toBe(false)
  1810 |     if (r!.id) {
  1811 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1812 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1813 |     }
  1814 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1815 | 
  1816 |     const away = make(n++, folder)
  1817 |     const [id] = (await taken(away)) as [string]
  1818 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1819 |     expect(consent(t)).toBe(0)
  1820 |     done = meanwhile('restore.sealed', work)
  1821 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1822 |     await done()
  1823 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1824 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1825 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1826 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1827 |   }
  1828 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1829 |   const path = make(n++, true)
  1830 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1831 |   const [r] = await takenAs([path])
  1832 |   await done()
  1833 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1834 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1835 |   expect.soft(held()).toEqual([])
  1836 | })
  1837 | 
```