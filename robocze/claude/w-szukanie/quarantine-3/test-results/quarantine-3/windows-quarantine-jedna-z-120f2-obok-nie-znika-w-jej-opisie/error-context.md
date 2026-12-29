# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie
- Location: tests\windows\quarantine.spec.ts:1767:1

# Error details

```
Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Tysiąc\\Temp\\0.tmp: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 1

  Object {
-   "files": 1201,
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  1687 |     const [r] = await takenAs([path])
  1688 |     await done()
  1689 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1690 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1691 |     expect.soft(existsSync(path), what).toBe(false)
  1692 |     if (r!.id) {
  1693 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1694 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1695 |     }
  1696 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1697 | 
  1698 |     const away = make(n++, folder)
  1699 |     const [id] = (await taken(away)) as [string]
  1700 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1701 |     expect(consent(t)).toBe(0)
  1702 |     done = meanwhile('restore.sealed', work)
  1703 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1704 |     await done()
  1705 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1706 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1707 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1708 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1709 |   }
  1710 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1711 |   const path = make(n++, true)
  1712 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1713 |   const [r] = await takenAs([path])
  1714 |   await done()
  1715 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1716 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1717 |   expect.soft(held()).toEqual([])
  1718 | })
  1719 | 
  1720 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1721 |   const dir = programFiles('Antywirus')
  1722 |   const app = `${dir}\\Program`
  1723 |   mkdirSync(app)
  1724 |   file(`${app}\\w.dll`)
  1725 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1726 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1727 |     const done = meanwhile('put.count', look, 300)
  1728 |     const [r] = await takenAs([path])
  1729 |     await done()
  1730 |     expect(r!.error).toBeUndefined()
  1731 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  1732 |   }
  1733 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1734 | })
  1735 | 
  1736 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1737 |   const dir = programFiles('Powtórzone')
  1738 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1739 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1740 |   const beside = file(`${dir}\\App.txt`)
  1741 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1742 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1743 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1744 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1745 | })
  1746 | 
  1747 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1748 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1749 |   mkdirSync(raw(dir), { recursive: true })
  1750 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1751 |   const ids: string[] = []
  1752 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1753 |   let rounds = 0
  1754 |   for (let rest = ids; rest.length; rounds++) {
  1755 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1756 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1757 |     expect(consent(t)).toBe(0)
  1758 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1759 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1760 |     expect(results.filter((r) => r.error)).toEqual([])
  1761 |     rest = rest.filter((id) => !t.ids.includes(id))
  1762 |   }
  1763 |   expect(rounds).toBeGreaterThan(1)
  1764 |   expect(held()).toEqual([])
  1765 | })
  1766 | 
  1767 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1768 |   const dir = programFiles('Tysiąc')
  1769 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1770 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1771 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1772 |   const items: Record<string, unknown>[] = []
  1773 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1774 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1775 | 
  1776 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1777 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1778 |   expect(t.paths).toEqual(paths)
  1779 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1780 |   expect(consent(t)).toBe(0)
  1781 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1782 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1783 |   expect(paths.filter(existsSync)).toEqual([])
  1784 | 
  1785 |   const ids = put.map((r) => r.id!)
  1786 |   const b = asOwner('q.allowBack', { ids }) as Back
> 1787 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
       |                                              ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Tysiąc\\Temp\\0.tmp: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
  1788 |   expect(b.ids).toEqual(ids)
  1789 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1790 |   expect(consent(b)).toBe(0)
  1791 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1792 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1793 | })
  1794 | 
  1795 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1796 |   const dir = programFiles('Każdy folder')
  1797 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1798 |   for (const f of folders) mkdirSync(f)
  1799 |   // Two of each folder, but not one after another.
  1800 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1801 |   const items = (await measure(...paths)).map(exact)
  1802 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1803 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1804 |     expect(covered.length).toBeGreaterThan(0)
  1805 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1806 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1807 |   }
  1808 |   const ids = new Map<string, string>()
  1809 |   let rounds = 0
  1810 |   for (let rest = items; rest.length; rounds++) {
  1811 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1812 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1813 |     expect(consent(t)).toBe(0)
  1814 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1815 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1816 |   }
  1817 |   expect(rounds).toBeGreaterThan(1)
  1818 |   expect(paths.filter(existsSync)).toEqual([])
  1819 |   for (let rest = paths; rest.length;) {
  1820 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1821 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1822 |     whole(t, some, rest)
  1823 |     expect(consent(t)).toBe(0)
  1824 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1825 |     rest = rest.filter((p) => !some.includes(p))
  1826 |   }
  1827 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1828 | })
  1829 | 
  1830 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1831 |   const dir = shared('Kopie i zadania')
  1832 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1833 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1834 |   for (const f of files) file(`${dir}\\${f}`)
  1835 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1836 |   ps([
  1837 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1838 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1839 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1840 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1841 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1842 |   ].join('\n'))
  1843 |   try {
  1844 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1845 |       const r = await attempt(`${dir}\\${path}`)
  1846 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1847 |     }
  1848 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1849 |       const r = await attempt(`${dir}\\${path}`)
  1850 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1851 |       if (r.id) await back(r.id)
  1852 |     }
  1853 |   } finally {
  1854 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1855 |   }
  1856 | })
  1857 | 
  1858 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1859 |   const dir = shared('Założył instalator')
  1860 |   const folder = `${dir}\\Instalator\\dane`
  1861 |   mkdirSync(folder, { recursive: true })
  1862 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1863 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1864 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1865 |   expect(r!.error).toBeUndefined()
  1866 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1867 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1868 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1869 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1870 |   const own = `${dir}\\Zwykły`
  1871 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1872 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1873 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1874 | })
  1875 | 
  1876 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1877 |   const dir = fresh('Inna litera')
  1878 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1879 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1880 |   // As the journal is when the disk was Q: at the time.
  1881 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1882 |   const lines = readFileSync(log, 'utf8')
  1883 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1884 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1885 |   take(owner.sid)
  1886 |   const [no] = await putAs(other)
  1887 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
```