# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz administratora cofana zaraz po przeniesieniu: antywirus jej nie zatrzymuje, a ruszona po policzeniu nie wraca
- Location: tests\windows\quarantine.spec.ts:1698:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 3

  Object {
-   "code": "blad",
-   "error": StringMatching /odczyt przerwany przez test.*wszystko wróciło na miejsce/,
+   "code": "zmienione",
+   "error": "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (odczyt przerwany przez test). Rzecz leży w kwarantannie i można ją stamtąd przywrócić. Nie wróciła sama: Inny program ma to otwarte. Zamknij go i spróbuj jeszcze raz.",
+   "id": "e9250fdc33a248269d29130a359560b8",
    "path": "T:\\Cofana\\skanowana.dll",
  }
```

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Cofana\ruszona.dll

expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 2

  Object {
-   "code": "zmienione",
-   "error": StringContaining "Ktoś miał dostęp",
-   "id": Any<String>,
+   "code": "blad",
+   "error": "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (odczyt przerwany przez test), więc wszystko wróciło na miejsce: T:\\Cofana\\ruszona.dll",
    "path": "T:\\Cofana\\ruszona.dll",
  }
```

```
Error: T:\Cofana\ruszona.dll

expect(received).toBe(expected) // Object.is equality

Expected: false
Received: true
```

```
Error: T:\Cofana\Program

expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 2

  Object {
-   "code": "zmienione",
-   "error": StringContaining "Ktoś miał dostęp",
-   "id": Any<String>,
+   "code": "blad",
+   "error": "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (odczyt przerwany przez test), więc wszystko wróciło na miejsce: T:\\Cofana\\Program",
    "path": "T:\\Cofana\\Program",
  }
```

```
Error: T:\Cofana\Program

expect(received).toBe(expected) // Object.is equality

Expected: false
Received: true
```

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "zmienione",
-   "error": StringContaining "nie wstawi jej w miejsce administratora",
+   "error": "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (odczyt przerwany przez test). Rzecz leży w kwarantannie i można ją stamtąd przywrócić. Nie wróciła sama: Na tej ścieżce jest dowiązanie do innego miejsca („Miejsce”).",
    "id": Any<String>,
    "path": "T:\\Cofana\\Miejsce\\a.dll",
  }
```

```
Error: expect(received).not.toContain(expected) // indexOf

Expected substring: not "można ją stamtąd przywrócić"
Received string:        "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (odczyt przerwany przez test). Rzecz leży w kwarantannie i można ją stamtąd przywrócić. Nie wróciła sama: Na tej ścieżce jest dowiązanie do innego miejsca („Miejsce”)."
```

# Test source

```ts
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
  1652 |     expect.soft(readdirSync(dir), what).toEqual([])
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
> 1735 |   expect.soft(stays!.error).not.toContain('można ją stamtąd przywrócić')
       |                                 ^ Error: expect(received).not.toContain(expected) // indexOf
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
  1753 |   rmSync(`${dir}\\Znika\\a.dll`)
  1754 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1755 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1756 |     const r = returned(id)
  1757 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1758 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1759 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1760 |   }
  1761 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1762 |   const shown = (await list()).find((i) => i.id === gone)!
  1763 |   const t = await ticket(gone)
  1764 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1765 |   expect.soft(t.files).toBe(1)
  1766 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1767 | })
  1768 | 
  1769 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1770 |   const dir = programFiles('Bez pieczęci')
  1771 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1772 |   mkdirSync(paths[1]!)
  1773 |   file(`${paths[1]}\\b.dll`)
  1774 |   for (const [i, path] of paths.entries())
  1775 |     for (const point of ['seal.begin', 'seal.write']) {
  1776 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1777 |       const [r] = await takenAs([path])
  1778 |       rmSync(POINT)
  1779 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1780 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1781 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1782 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1783 |     }
  1784 |   // As when the power goes between the rename and the seal.
  1785 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1786 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1787 |   expect(consent(t)).toBe(0)
  1788 |   asOwner('q.put', { ticketId: t.ticketId })
  1789 |   expect(existsSync(paths[0]!)).toBe(false)
  1790 |   await ready()
  1791 |   const [kept] = await list()
  1792 |   expect(kept).toMatchObject({ path: paths[0] })
  1793 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1794 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1795 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1796 | })
  1797 | 
  1798 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1799 |   const dir = programFiles('W trakcie')
  1800 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1801 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1802 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1803 |   const make = (n: number, folder: boolean): string => {
  1804 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1805 |     mkdirSync(`${dir}\\${n}`)
  1806 |     file(`${dir}\\${n}\\w.dll`)
  1807 |     return `${dir}\\${n}`
  1808 |   }
  1809 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1810 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1811 |   let n = 0
  1812 |   for (const [what, folder, work] of [
  1813 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1814 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1815 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1816 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1817 |   ] as const) {
  1818 |     const path = make(n++, folder)
  1819 |     let done = meanwhile('put.count', work)
  1820 |     const [r] = await takenAs([path])
  1821 |     await done()
  1822 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1823 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1824 |     expect.soft(existsSync(path), what).toBe(false)
  1825 |     if (r!.id) {
  1826 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1827 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1828 |     }
  1829 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1830 | 
  1831 |     const away = make(n++, folder)
  1832 |     const [id] = (await taken(away)) as [string]
  1833 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1834 |     expect(consent(t)).toBe(0)
  1835 |     done = meanwhile('restore.sealed', work)
```