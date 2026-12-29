# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu
- Location: tests\windows\quarantine.spec.ts:1838:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 2

  Object {
+   "code": "odmowa",
+   "error": "T:\\Antywirus\\sam.dll: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.",
    "id": "4130cbc3ee384130a37a064299fe537e",
-   "path": "T:\\Antywirus\\sam.dll",
  }
```

# Test source

```ts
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
  1838 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1839 |   const dir = programFiles('Antywirus')
  1840 |   const app = `${dir}\\Program`
  1841 |   mkdirSync(app)
  1842 |   file(`${app}\\w.dll`)
  1843 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1844 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1845 |     const done = meanwhile('put.count', look, 300)
  1846 |     const [r] = await takenAs([path])
  1847 |     await done()
  1848 |     expect(r!.error).toBeUndefined()
> 1849 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
       |                                   ^ Error: expect(received).toEqual(expected) // deep equality
  1850 |   }
  1851 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1852 | })
  1853 | 
  1854 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1855 |   const dir = programFiles('Powtórzone')
  1856 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1857 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1858 |   const beside = file(`${dir}\\App.txt`)
  1859 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1860 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1861 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1862 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1863 | })
  1864 | 
  1865 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1866 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1867 |   mkdirSync(raw(dir), { recursive: true })
  1868 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1869 |   const ids: string[] = []
  1870 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1871 |   let rounds = 0
  1872 |   for (let rest = ids; rest.length; rounds++) {
  1873 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1874 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1875 |     expect(consent(t)).toBe(0)
  1876 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1877 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1878 |     expect(results.filter((r) => r.error)).toEqual([])
  1879 |     rest = rest.filter((id) => !t.ids.includes(id))
  1880 |   }
  1881 |   expect(rounds).toBeGreaterThan(1)
  1882 |   expect(held()).toEqual([])
  1883 | })
  1884 | 
  1885 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1886 |   const dir = programFiles('Tysiąc')
  1887 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1888 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1889 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1890 |   const items: Record<string, unknown>[] = []
  1891 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1892 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1893 | 
  1894 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1895 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1896 |   expect(t.paths).toEqual(paths)
  1897 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1898 |   expect(consent(t)).toBe(0)
  1899 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1900 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1901 |   expect(paths.filter(existsSync)).toEqual([])
  1902 | 
  1903 |   const ids = put.map((r) => r.id!)
  1904 |   const b = asOwner('q.allowBack', { ids }) as Back
  1905 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1906 |   expect(b.ids).toEqual(ids)
  1907 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1908 |   expect(consent(b)).toBe(0)
  1909 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1910 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1911 | })
  1912 | 
  1913 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1914 |   const dir = programFiles('Każdy folder')
  1915 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1916 |   for (const f of folders) mkdirSync(f)
  1917 |   // Two of each folder, but not one after another.
  1918 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1919 |   const items = (await measure(...paths)).map(exact)
  1920 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1921 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1922 |     expect(covered.length).toBeGreaterThan(0)
  1923 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1924 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1925 |   }
  1926 |   const ids = new Map<string, string>()
  1927 |   let rounds = 0
  1928 |   for (let rest = items; rest.length; rounds++) {
  1929 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1930 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1931 |     expect(consent(t)).toBe(0)
  1932 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1933 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1934 |   }
  1935 |   expect(rounds).toBeGreaterThan(1)
  1936 |   expect(paths.filter(existsSync)).toEqual([])
  1937 |   for (let rest = paths; rest.length;) {
  1938 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1939 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1940 |     whole(t, some, rest)
  1941 |     expect(consent(t)).toBe(0)
  1942 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1943 |     rest = rest.filter((p) => !some.includes(p))
  1944 |   }
  1945 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1946 | })
  1947 | 
  1948 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1949 |   const dir = shared('Kopie i zadania')
```