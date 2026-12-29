# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu
- Location: tests\windows\quarantine.spec.ts:1805:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Antywirus\\sam.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "7f20952172c5424d990b9cec4e15a975",
-   "path": "T:\\Antywirus\\sam.dll",
  }
```

# Test source

```ts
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
  1747 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1748 | })
  1749 | 
  1750 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1751 |   const dir = programFiles('W trakcie')
  1752 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1753 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1754 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1755 |   const make = (n: number, folder: boolean): string => {
  1756 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1757 |     mkdirSync(`${dir}\\${n}`)
  1758 |     file(`${dir}\\${n}\\w.dll`)
  1759 |     return `${dir}\\${n}`
  1760 |   }
  1761 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1762 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1763 |   let n = 0
  1764 |   for (const [what, folder, work] of [
  1765 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1766 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1767 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1768 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1769 |   ] as const) {
  1770 |     const path = make(n++, folder)
  1771 |     let done = meanwhile('put.count', work)
  1772 |     const [r] = await takenAs([path])
  1773 |     await done()
  1774 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1775 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1776 |     expect.soft(existsSync(path), what).toBe(false)
  1777 |     if (r!.id) {
  1778 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1779 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1780 |     }
  1781 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1782 | 
  1783 |     const away = make(n++, folder)
  1784 |     const [id] = (await taken(away)) as [string]
  1785 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1786 |     expect(consent(t)).toBe(0)
  1787 |     done = meanwhile('restore.sealed', work)
  1788 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1789 |     await done()
  1790 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1791 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1792 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1793 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1794 |   }
  1795 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1796 |   const path = make(n++, true)
  1797 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1798 |   const [r] = await takenAs([path])
  1799 |   await done()
  1800 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1801 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1802 |   expect.soft(held()).toEqual([])
  1803 | })
  1804 | 
  1805 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1806 |   const dir = programFiles('Antywirus')
  1807 |   const app = `${dir}\\Program`
  1808 |   mkdirSync(app)
  1809 |   file(`${app}\\w.dll`)
  1810 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1811 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1812 |     const done = meanwhile('put.count', look, 300)
  1813 |     const [r] = await takenAs([path])
  1814 |     await done()
  1815 |     expect(r!.error).toBeUndefined()
> 1816 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
       |                                   ^ Error: expect(received).toEqual(expected) // deep equality
  1817 |   }
  1818 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1819 | })
  1820 | 
  1821 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1822 |   const dir = programFiles('Powtórzone')
  1823 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1824 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1825 |   const beside = file(`${dir}\\App.txt`)
  1826 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1827 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1828 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1829 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1830 | })
  1831 | 
  1832 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1833 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1834 |   mkdirSync(raw(dir), { recursive: true })
  1835 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1836 |   const ids: string[] = []
  1837 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1838 |   let rounds = 0
  1839 |   for (let rest = ids; rest.length; rounds++) {
  1840 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1841 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1842 |     expect(consent(t)).toBe(0)
  1843 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1844 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1845 |     expect(results.filter((r) => r.error)).toEqual([])
  1846 |     rest = rest.filter((id) => !t.ids.includes(id))
  1847 |   }
  1848 |   expect(rounds).toBeGreaterThan(1)
  1849 |   expect(held()).toEqual([])
  1850 | })
  1851 | 
  1852 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1853 |   const dir = programFiles('Tysiąc')
  1854 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1855 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1856 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1857 |   const items: Record<string, unknown>[] = []
  1858 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1859 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1860 | 
  1861 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1862 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1863 |   expect(t.paths).toEqual(paths)
  1864 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1865 |   expect(consent(t)).toBe(0)
  1866 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1867 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1868 |   expect(paths.filter(existsSync)).toEqual([])
  1869 | 
  1870 |   const ids = put.map((r) => r.id!)
  1871 |   const b = asOwner('q.allowBack', { ids }) as Back
  1872 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1873 |   expect(b.ids).toEqual(ids)
  1874 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1875 |   expect(consent(b)).toBe(0)
  1876 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1877 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1878 | })
  1879 | 
  1880 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1881 |   const dir = programFiles('Każdy folder')
  1882 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1883 |   for (const f of folders) mkdirSync(f)
  1884 |   // Two of each folder, but not one after another.
  1885 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1886 |   const items = (await measure(...paths)).map(exact)
  1887 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1888 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1889 |     expect(covered.length).toBeGreaterThan(0)
  1890 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1891 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1892 |   }
  1893 |   const ids = new Map<string, string>()
  1894 |   let rounds = 0
  1895 |   for (let rest = items; rest.length; rounds++) {
  1896 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1897 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1898 |     expect(consent(t)).toBe(0)
  1899 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1900 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1901 |   }
  1902 |   expect(rounds).toBeGreaterThan(1)
  1903 |   expect(paths.filter(existsSync)).toEqual([])
  1904 |   for (let rest = paths; rest.length;) {
  1905 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1906 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1907 |     whole(t, some, rest)
  1908 |     expect(consent(t)).toBe(0)
  1909 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1910 |     rest = rest.filter((p) => !some.includes(p))
  1911 |   }
  1912 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1913 | })
  1914 | 
  1915 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1916 |   const dir = shared('Kopie i zadania')
```