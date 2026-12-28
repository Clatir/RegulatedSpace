# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu
- Location: tests\windows\quarantine.spec.ts:1778:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Antywirus\\sam.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "eb797f9a00884948829c2056e1283b9e",
-   "path": "T:\\Antywirus\\sam.dll",
  }
```

# Test source

```ts
  1689 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1690 |   expect.soft(t.files).toBe(1)
  1691 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1692 | })
  1693 | 
  1694 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1695 |   const dir = programFiles('Bez pieczęci')
  1696 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1697 |   mkdirSync(paths[1]!)
  1698 |   file(`${paths[1]}\\b.dll`)
  1699 |   for (const [i, path] of paths.entries())
  1700 |     for (const point of ['seal.begin', 'seal.write']) {
  1701 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1702 |       const [r] = await takenAs([path])
  1703 |       rmSync(POINT)
  1704 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1705 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1706 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1707 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1708 |     }
  1709 |   // As when the power goes between the rename and the seal.
  1710 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1711 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1712 |   expect(consent(t)).toBe(0)
  1713 |   asOwner('q.put', { ticketId: t.ticketId })
  1714 |   expect(existsSync(paths[0]!)).toBe(false)
  1715 |   await ready()
  1716 |   const [kept] = await list()
  1717 |   expect(kept).toMatchObject({ path: paths[0] })
  1718 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1719 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1720 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1721 | })
  1722 | 
  1723 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1724 |   const dir = programFiles('W trakcie')
  1725 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1726 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1727 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1728 |   const make = (n: number, folder: boolean): string => {
  1729 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1730 |     mkdirSync(`${dir}\\${n}`)
  1731 |     file(`${dir}\\${n}\\w.dll`)
  1732 |     return `${dir}\\${n}`
  1733 |   }
  1734 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1735 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1736 |   let n = 0
  1737 |   for (const [what, folder, work] of [
  1738 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1739 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1740 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1741 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1742 |   ] as const) {
  1743 |     const path = make(n++, folder)
  1744 |     let done = meanwhile('put.count', work)
  1745 |     const [r] = await takenAs([path])
  1746 |     await done()
  1747 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1748 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1749 |     expect.soft(existsSync(path), what).toBe(false)
  1750 |     if (r!.id) {
  1751 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1752 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1753 |     }
  1754 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1755 | 
  1756 |     const away = make(n++, folder)
  1757 |     const [id] = (await taken(away)) as [string]
  1758 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1759 |     expect(consent(t)).toBe(0)
  1760 |     done = meanwhile('restore.sealed', work)
  1761 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1762 |     await done()
  1763 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1764 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1765 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1766 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1767 |   }
  1768 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1769 |   const path = make(n++, true)
  1770 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1771 |   const [r] = await takenAs([path])
  1772 |   await done()
  1773 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1774 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1775 |   expect.soft(held()).toEqual([])
  1776 | })
  1777 | 
  1778 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1779 |   const dir = programFiles('Antywirus')
  1780 |   const app = `${dir}\\Program`
  1781 |   mkdirSync(app)
  1782 |   file(`${app}\\w.dll`)
  1783 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1784 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1785 |     const done = meanwhile('put.count', look, 300)
  1786 |     const [r] = await takenAs([path])
  1787 |     await done()
  1788 |     expect(r!.error).toBeUndefined()
> 1789 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
       |                                   ^ Error: expect(received).toEqual(expected) // deep equality
  1790 |   }
  1791 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1792 | })
  1793 | 
  1794 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1795 |   const dir = programFiles('Powtórzone')
  1796 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1797 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1798 |   const beside = file(`${dir}\\App.txt`)
  1799 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1800 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1801 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1802 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1803 | })
  1804 | 
  1805 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1806 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1807 |   mkdirSync(raw(dir), { recursive: true })
  1808 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1809 |   const ids: string[] = []
  1810 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1811 |   let rounds = 0
  1812 |   for (let rest = ids; rest.length; rounds++) {
  1813 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1814 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1815 |     expect(consent(t)).toBe(0)
  1816 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1817 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1818 |     expect(results.filter((r) => r.error)).toEqual([])
  1819 |     rest = rest.filter((id) => !t.ids.includes(id))
  1820 |   }
  1821 |   expect(rounds).toBeGreaterThan(1)
  1822 |   expect(held()).toEqual([])
  1823 | })
  1824 | 
  1825 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1826 |   const dir = programFiles('Tysiąc')
  1827 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1828 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1829 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1830 |   const items: Record<string, unknown>[] = []
  1831 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1832 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1833 | 
  1834 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1835 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1836 |   expect(t.paths).toEqual(paths)
  1837 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1838 |   expect(consent(t)).toBe(0)
  1839 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1840 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1841 |   expect(paths.filter(existsSync)).toEqual([])
  1842 | 
  1843 |   const ids = put.map((r) => r.id!)
  1844 |   const b = asOwner('q.allowBack', { ids }) as Back
  1845 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1846 |   expect(b.ids).toEqual(ids)
  1847 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1848 |   expect(consent(b)).toBe(0)
  1849 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1850 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1851 | })
  1852 | 
  1853 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1854 |   const dir = programFiles('Każdy folder')
  1855 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1856 |   for (const f of folders) mkdirSync(f)
  1857 |   // Two of each folder, but not one after another.
  1858 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1859 |   const items = (await measure(...paths)).map(exact)
  1860 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1861 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1862 |     expect(covered.length).toBeGreaterThan(0)
  1863 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1864 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1865 |   }
  1866 |   const ids = new Map<string, string>()
  1867 |   let rounds = 0
  1868 |   for (let rest = items; rest.length; rounds++) {
  1869 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1870 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1871 |     expect(consent(t)).toBe(0)
  1872 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1873 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1874 |   }
  1875 |   expect(rounds).toBeGreaterThan(1)
  1876 |   expect(paths.filter(existsSync)).toEqual([])
  1877 |   for (let rest = paths; rest.length;) {
  1878 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1879 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1880 |     whole(t, some, rest)
  1881 |     expect(consent(t)).toBe(0)
  1882 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1883 |     rest = rest.filter((p) => !some.includes(p))
  1884 |   }
  1885 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1886 | })
  1887 | 
  1888 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1889 |   const dir = shared('Kopie i zadania')
```