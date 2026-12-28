# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca
- Location: tests\windows\quarantine.spec.ts:1730:1

# Error details

```
Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Długie\\dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\\eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\\0.tmp: Ktoś miał dostęp do tej rzeczy w 

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  1639 |   expect(existsSync(paths[0]!)).toBe(false)
  1640 |   await ready()
  1641 |   const [kept] = await list()
  1642 |   expect(kept).toMatchObject({ path: paths[0] })
  1643 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1644 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1645 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1646 | })
  1647 | 
  1648 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1649 |   const dir = programFiles('W trakcie')
  1650 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1651 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1652 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1653 |   const make = (n: number, folder: boolean): string => {
  1654 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1655 |     mkdirSync(`${dir}\\${n}`)
  1656 |     file(`${dir}\\${n}\\w.dll`)
  1657 |     return `${dir}\\${n}`
  1658 |   }
  1659 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1660 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1661 |   let n = 0
  1662 |   for (const [what, folder, work] of [
  1663 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1664 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1665 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1666 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1667 |   ] as const) {
  1668 |     const path = make(n++, folder)
  1669 |     let done = meanwhile('put.count', work)
  1670 |     const [r] = await takenAs([path])
  1671 |     await done()
  1672 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1673 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1674 |     expect.soft(existsSync(path), what).toBe(false)
  1675 |     if (r!.id) {
  1676 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1677 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1678 |     }
  1679 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1680 | 
  1681 |     const away = make(n++, folder)
  1682 |     const [id] = (await taken(away)) as [string]
  1683 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1684 |     expect(consent(t)).toBe(0)
  1685 |     done = meanwhile('restore.sealed', work)
  1686 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1687 |     await done()
  1688 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1689 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1690 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1691 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1692 |   }
  1693 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1694 |   const path = make(n++, true)
  1695 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1696 |   const [r] = await takenAs([path])
  1697 |   await done()
  1698 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1699 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1700 |   expect.soft(held()).toEqual([])
  1701 | })
  1702 | 
  1703 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1704 |   const dir = programFiles('Antywirus')
  1705 |   const app = `${dir}\\Program`
  1706 |   mkdirSync(app)
  1707 |   file(`${app}\\w.dll`)
  1708 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1709 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1710 |     const done = meanwhile('put.count', look, 300)
  1711 |     const [r] = await takenAs([path])
  1712 |     await done()
  1713 |     expect(r!.error).toBeUndefined()
  1714 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  1715 |   }
  1716 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1717 | })
  1718 | 
  1719 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1720 |   const dir = programFiles('Powtórzone')
  1721 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1722 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1723 |   const beside = file(`${dir}\\App.txt`)
  1724 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1725 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1726 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1727 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1728 | })
  1729 | 
  1730 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1731 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1732 |   mkdirSync(raw(dir), { recursive: true })
  1733 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1734 |   const ids: string[] = []
  1735 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1736 |   let rounds = 0
  1737 |   for (let rest = ids; rest.length; rounds++) {
  1738 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
> 1739 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
       |                                                ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Długie\\dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\\eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\\0.tmp: Ktoś miał dostęp do tej rzeczy w 
  1740 |     expect(consent(t)).toBe(0)
  1741 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1742 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1743 |     expect(results.filter((r) => r.error)).toEqual([])
  1744 |     rest = rest.filter((id) => !t.ids.includes(id))
  1745 |   }
  1746 |   expect(rounds).toBeGreaterThan(1)
  1747 |   expect(held()).toEqual([])
  1748 | })
  1749 | 
  1750 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1751 |   const dir = programFiles('Tysiąc')
  1752 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1753 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1754 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1755 |   const items: Record<string, unknown>[] = []
  1756 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1757 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1758 | 
  1759 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1760 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1761 |   expect(t.paths).toEqual(paths)
  1762 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1763 |   expect(consent(t)).toBe(0)
  1764 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1765 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1766 |   expect(paths.filter(existsSync)).toEqual([])
  1767 | 
  1768 |   const ids = put.map((r) => r.id!)
  1769 |   const b = asOwner('q.allowBack', { ids }) as Back
  1770 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1771 |   expect(b.ids).toEqual(ids)
  1772 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1773 |   expect(consent(b)).toBe(0)
  1774 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1775 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1776 | })
  1777 | 
  1778 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1779 |   const dir = programFiles('Każdy folder')
  1780 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1781 |   for (const f of folders) mkdirSync(f)
  1782 |   // Two of each folder, but not one after another.
  1783 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1784 |   const items = (await measure(...paths)).map(exact)
  1785 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1786 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1787 |     expect(covered.length).toBeGreaterThan(0)
  1788 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1789 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1790 |   }
  1791 |   const ids = new Map<string, string>()
  1792 |   let rounds = 0
  1793 |   for (let rest = items; rest.length; rounds++) {
  1794 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1795 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1796 |     expect(consent(t)).toBe(0)
  1797 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1798 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1799 |   }
  1800 |   expect(rounds).toBeGreaterThan(1)
  1801 |   expect(paths.filter(existsSync)).toEqual([])
  1802 |   for (let rest = paths; rest.length;) {
  1803 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1804 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1805 |     whole(t, some, rest)
  1806 |     expect(consent(t)).toBe(0)
  1807 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1808 |     rest = rest.filter((p) => !some.includes(p))
  1809 |   }
  1810 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1811 | })
  1812 | 
  1813 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1814 |   const dir = shared('Kopie i zadania')
  1815 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1816 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1817 |   for (const f of files) file(`${dir}\\${f}`)
  1818 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1819 |   ps([
  1820 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1821 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1822 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1823 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1824 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1825 |   ].join('\n'))
  1826 |   try {
  1827 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1828 |       const r = await attempt(`${dir}\\${path}`)
  1829 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1830 |     }
  1831 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1832 |       const r = await attempt(`${dir}\\${path}`)
  1833 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1834 |       if (r.id) await back(r.id)
  1835 |     }
  1836 |   } finally {
  1837 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1838 |   }
  1839 | })
```