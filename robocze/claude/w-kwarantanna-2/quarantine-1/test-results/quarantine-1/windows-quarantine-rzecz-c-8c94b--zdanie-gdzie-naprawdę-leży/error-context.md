# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz cofnięta i zmieniona, której Windows nie daje zabrać z powrotem: jedno zdanie, gdzie naprawdę leży
- Location: tests\windows\quarantine.spec.ts:1757:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
    "code": "zmienione",
-   "error": StringMatching /^Nie wiadomo, czy ta rzecz .* Leży w „[^”]+”: sprawdź ją albo usuń\.$/,
+   "error": "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (odczyt przerwany przez test). Rzecz leży w kwarantannie. Nie wróciła sama: Nie wiadomo, czy ta rzecz jest po przywróceniu taka sama, a Windows nie pozwolił jej zabrać z powrotem (zmiana nazwy: 0xC0000022). Leży w „T:\\Nie do zabrania\\Program”: sprawdź ją albo usuń. Nie ma zapisu, jaka tu trafiła, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
+   "id": "50b81b899c1a4301b630861dcff66866",
    "path": "T:\\Nie do zabrania\\Program",
  }
```

# Test source

```ts
  1665 |       expect(consent(t)).toBe(0)
  1666 |       r = (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  1667 |     }
  1668 |     expect.soft(r.code, `${what}: ${JSON.stringify(r)}`).toBe('odmowa')
  1669 |     expect.soft(readdirSync(dir), what).toEqual([])
  1670 |     if (!held().includes(id)) return
  1671 |   }
  1672 |   // The thing itself was never touched, so with its own description it goes back.
  1673 |   writeFileSync(`${HOLD}\\${id}\\meta.json`, genuine)
  1674 |   expect(returned(id)).toEqual({ id, path })
  1675 | })
  1676 | 
  1677 | test('gdy rzeczy nie da się policzyć po powrocie, program próbuje jeszcze raz, a potem nie mówi, że ktoś miał do niej dostęp', async () => {
  1678 |   const dir = programFiles('Bez liczenia')
  1679 |   const path = file(`${dir}\\a.dll`)
  1680 |   for (const times of [1, 1000]) {
  1681 |     const [id] = (await taken(path)) as [string]
  1682 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1683 |     expect(consent(t)).toBe(0)
  1684 |     writeFileSync(POINT, JSON.stringify({ fail: 'restore.count', passes: 0, times }))
  1685 |     const [r] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1686 |     rmSync(POINT)
  1687 |     if (times === 1) {
  1688 |       expect.soft(r).toEqual({ id, path })
  1689 |       if (r!.error) for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1690 |       if (!existsSync(path)) file(path)
  1691 |       continue
  1692 |     }
  1693 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/odczyt przerwany przez test.*wróciła do kwarantanny/) })
  1694 |     expect.soft(existsSync(path)).toBe(false)
  1695 |     expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: `${path}: Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz,${NOT_BACK}` })
  1696 |     expect(purge(await ticket(id))).toBe(0)
  1697 |   }
  1698 | })
  1699 | 
  1700 | test('rzecz cofnięta zaraz po przeniesieniu wraca na swoje miejsce, choćby ktoś zmienił jej opis na dysku', async () => {
  1701 |   const dir = programFiles('Cofnięta')
  1702 |   const path = `${dir}\\Folder`
  1703 |   mkdirSync(path)
  1704 |   file(`${path}\\a.dll`)
  1705 |   // An administrator: everything is their own, so a change in the quarantine still lets it go back.
  1706 |   const [m] = await measure(path)
  1707 |   const done = meanwhile('put.count', `$f = (Split-Path $item) + '\\meta.json'; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('Folder"', 'Obcy"')); [IO.File]::WriteAllText("$item\\a.dll", 'nowe')`)
  1708 |   const [r] = await putAs([exact(m!)])
  1709 |   await done()
  1710 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining(`wszystko wróciło na miejsce: ${path}`) })
  1711 |   expect.soft(readdirSync(dir)).toEqual(['Folder'])
  1712 |   expect.soft(held()).toEqual([])
  1713 | })
  1714 | 
  1715 | test('rzecz administratora cofana zaraz po przeniesieniu: antywirus jej nie zatrzymuje, a ruszona po policzeniu nie wraca', async () => {
  1716 |   const dir = programFiles('Cofana')
  1717 |   // Without a seal it has to go back, and that is where these are looked at.
  1718 |   const unsealed = { fail: 'seal.write', passes: 0 }
  1719 |   const scanned = file(`${dir}\\skanowana.dll`)
  1720 |   let done = meanwhile('put.count', `$h = $null; try { $h = [IO.File]::Open($item, 'Open', 'Read', 'ReadWrite, Delete') } catch { }; Start-Sleep 8; if ($h) { $h.Dispose() }`, 3000, unsealed)
  1721 |   const [first] = await takenAs([scanned])
  1722 |   await done()
  1723 |   expect.soft(first).toEqual({ path: scanned, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test.*wszystko wróciło na miejsce/) })
  1724 |   expect.soft(existsSync(scanned)).toBe(true)
  1725 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1726 | 
  1727 |   const folder = `${dir}\\Program`
  1728 |   mkdirSync(folder)
  1729 |   file(`${folder}\\w.dll`)
  1730 |   for (const [path, touched] of [[file(`${dir}\\ruszona.dll`), '$item'], [folder, '"$item\\w.dll"']] as const) {
  1731 |     done = meanwhile('put.journal', `icacls ${touched} /grant '*${owner.sid}:F' | Out-Null`, 8000, unsealed)
  1732 |     const [r] = await takenAs([path])
  1733 |     await done()
  1734 |     expect.soft(r, path).toMatchObject({ path, code: 'zmienione', id: expect.any(String), error: expect.stringContaining('Ktoś miał dostęp') })
  1735 |     expect.soft(r!.error, path).not.toContain('można ją stamtąd przywrócić')
  1736 |     expect.soft(existsSync(path), path).toBe(false)
  1737 |     if (r!.id) expect.soft(returned(r!.id), path).toMatchObject({ code: 'odmowa' })
  1738 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1739 |   }
  1740 | 
  1741 |   // Its place leads elsewhere now, so it stays, and without a seal for good.
  1742 |   const place = `${dir}\\Miejsce`
  1743 |   mkdirSync(place)
  1744 |   const path = file(`${place}\\a.dll`)
  1745 |   const target = fresh('Cel')
  1746 |   done = meanwhile('put.journal', `Rename-Item -LiteralPath '${place}' 'Miejsce inne'; New-Item -ItemType Junction -Path '${place}' -Target '${target}' | Out-Null`, 8000, unsealed)
  1747 |   const [stays] = await takenAs([path])
  1748 |   await done()
  1749 |   rmSync(place)
  1750 |   renameSync(`${place} inne`, place)
  1751 |   expect.soft(stays).toMatchObject({ path, code: 'zmienione', id: expect.any(String), error: expect.stringContaining('nie wstawi jej w miejsce administratora') })
  1752 |   expect.soft(stays!.error).not.toContain('można ją stamtąd przywrócić')
  1753 |   expect.soft(returned(stays!.id!)).toMatchObject({ code: 'odmowa' })
  1754 |   expect(purge(await ticket(stays!.id!))).toBe(0)
  1755 | })
  1756 | 
  1757 | test('rzecz cofnięta i zmieniona, której Windows nie daje zabrać z powrotem: jedno zdanie, gdzie naprawdę leży', async () => {
  1758 |   const path = `${programFiles('Nie do zabrania')}\\Program`
  1759 |   mkdirSync(path)
  1760 |   const inner = file(`${path}\\w.dll`)
  1761 |   // Windows moves no folder with a file open in it.
  1762 |   const done = meanwhile('restore.moved', `$h = [IO.File]::Open('${inner}', 'Open', 'Read', 'ReadWrite, Delete'); icacls '${inner}' /grant '*${owner.sid}:F' | Out-Null; Start-Sleep 15; $h.Dispose()`, 6000, { fail: 'seal.write', passes: 0 })
  1763 |   const [r] = await takenAs([path])
  1764 |   await done()
> 1765 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringMatching(/^Nie wiadomo, czy ta rzecz .* Leży w „[^”]+”: sprawdź ją albo usuń\.$/) })
       |                  ^ Error: expect(received).toEqual(expected) // deep equality
  1766 |   expect.soft(r!.error).toContain(`Leży w „${path}”`)
  1767 |   expect.soft(existsSync(inner)).toBe(true)
  1768 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1769 | })
  1770 | 
  1771 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1772 |   const dir = programFiles('Druga nazwa')
  1773 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1774 |     mkdirSync(`${dir}\\${n}`)
  1775 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1776 |     return `${dir}\\${n}\\druga nazwa.dll`
  1777 |   })
  1778 |   const lone = file(`${dir}\\sam.dll`)
  1779 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1780 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1781 |   expect((await allow(lone)).warning).toBeUndefined()
  1782 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1783 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1784 |   rmSync(`${dir}\\Znika\\a.dll`)
  1785 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1786 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1787 |     const r = returned(id)
  1788 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1789 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1790 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1791 |   }
  1792 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1793 |   const shown = (await list()).find((i) => i.id === gone)!
  1794 |   const t = await ticket(gone)
  1795 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1796 |   expect.soft(t.files).toBe(1)
  1797 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1798 | })
  1799 | 
  1800 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1801 |   const dir = programFiles('Bez pieczęci')
  1802 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1803 |   mkdirSync(paths[1]!)
  1804 |   file(`${paths[1]}\\b.dll`)
  1805 |   for (const [i, path] of paths.entries())
  1806 |     for (const point of ['seal.begin', 'seal.write']) {
  1807 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1808 |       const [r] = await takenAs([path])
  1809 |       rmSync(POINT)
  1810 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1811 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1812 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1813 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1814 |     }
  1815 |   // As when the power goes between the rename and the seal.
  1816 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1817 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1818 |   expect(consent(t)).toBe(0)
  1819 |   asOwner('q.put', { ticketId: t.ticketId })
  1820 |   expect(existsSync(paths[0]!)).toBe(false)
  1821 |   await ready()
  1822 |   const [kept] = await list()
  1823 |   expect(kept).toMatchObject({ path: paths[0] })
  1824 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1825 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1826 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1827 | })
  1828 | 
  1829 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1830 |   const dir = programFiles('W trakcie')
  1831 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1832 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1833 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1834 |   const make = (n: number, folder: boolean): string => {
  1835 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1836 |     mkdirSync(`${dir}\\${n}`)
  1837 |     file(`${dir}\\${n}\\w.dll`)
  1838 |     return `${dir}\\${n}`
  1839 |   }
  1840 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1841 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1842 |   let n = 0
  1843 |   for (const [what, folder, work] of [
  1844 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1845 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1846 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1847 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1848 |   ] as const) {
  1849 |     const path = make(n++, folder)
  1850 |     let done = meanwhile('put.count', work)
  1851 |     const [r] = await takenAs([path])
  1852 |     await done()
  1853 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1854 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1855 |     expect.soft(existsSync(path), what).toBe(false)
  1856 |     if (r!.id) {
  1857 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1858 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1859 |     }
  1860 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1861 | 
  1862 |     const away = make(n++, folder)
  1863 |     const [id] = (await taken(away)) as [string]
  1864 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1865 |     expect(consent(t)).toBe(0)
```