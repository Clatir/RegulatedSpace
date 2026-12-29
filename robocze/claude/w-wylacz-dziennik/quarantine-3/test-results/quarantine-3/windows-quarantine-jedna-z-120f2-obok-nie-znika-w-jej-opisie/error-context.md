# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie
- Location: tests\windows\quarantine.spec.ts:1730:1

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
  1650 |     const [r] = await takenAs([path])
  1651 |     await done()
  1652 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1653 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1654 |     expect.soft(existsSync(path), what).toBe(false)
  1655 |     if (r!.id) {
  1656 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1657 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1658 |     }
  1659 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1660 | 
  1661 |     const away = make(n++, folder)
  1662 |     const [id] = (await taken(away)) as [string]
  1663 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1664 |     expect(consent(t)).toBe(0)
  1665 |     done = meanwhile('restore.sealed', work)
  1666 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1667 |     await done()
  1668 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1669 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1670 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1671 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1672 |   }
  1673 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1674 |   const path = make(n++, true)
  1675 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1676 |   const [r] = await takenAs([path])
  1677 |   await done()
  1678 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1679 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1680 |   expect.soft(held()).toEqual([])
  1681 | })
  1682 | 
  1683 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1684 |   const dir = programFiles('Antywirus')
  1685 |   const app = `${dir}\\Program`
  1686 |   mkdirSync(app)
  1687 |   file(`${app}\\w.dll`)
  1688 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1689 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1690 |     const done = meanwhile('put.count', look, 300)
  1691 |     const [r] = await takenAs([path])
  1692 |     await done()
  1693 |     expect(r!.error).toBeUndefined()
  1694 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  1695 |   }
  1696 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1697 | })
  1698 | 
  1699 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1700 |   const dir = programFiles('Powtórzone')
  1701 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1702 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1703 |   const beside = file(`${dir}\\App.txt`)
  1704 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1705 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1706 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1707 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1708 | })
  1709 | 
  1710 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1711 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1712 |   mkdirSync(raw(dir), { recursive: true })
  1713 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1714 |   const ids: string[] = []
  1715 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1716 |   let rounds = 0
  1717 |   for (let rest = ids; rest.length; rounds++) {
  1718 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1719 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1720 |     expect(consent(t)).toBe(0)
  1721 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1722 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1723 |     expect(results.filter((r) => r.error)).toEqual([])
  1724 |     rest = rest.filter((id) => !t.ids.includes(id))
  1725 |   }
  1726 |   expect(rounds).toBeGreaterThan(1)
  1727 |   expect(held()).toEqual([])
  1728 | })
  1729 | 
  1730 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1731 |   const dir = programFiles('Tysiąc')
  1732 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1733 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1734 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1735 |   const items: Record<string, unknown>[] = []
  1736 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1737 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1738 | 
  1739 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1740 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1741 |   expect(t.paths).toEqual(paths)
  1742 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1743 |   expect(consent(t)).toBe(0)
  1744 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1745 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1746 |   expect(paths.filter(existsSync)).toEqual([])
  1747 | 
  1748 |   const ids = put.map((r) => r.id!)
  1749 |   const b = asOwner('q.allowBack', { ids }) as Back
> 1750 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
       |                                              ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Tysiąc\\Temp\\0.tmp: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
  1751 |   expect(b.ids).toEqual(ids)
  1752 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1753 |   expect(consent(b)).toBe(0)
  1754 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1755 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1756 | })
  1757 | 
  1758 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1759 |   const dir = programFiles('Każdy folder')
  1760 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1761 |   for (const f of folders) mkdirSync(f)
  1762 |   // Two of each folder, but not one after another.
  1763 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1764 |   const items = (await measure(...paths)).map(exact)
  1765 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1766 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1767 |     expect(covered.length).toBeGreaterThan(0)
  1768 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1769 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1770 |   }
  1771 |   const ids = new Map<string, string>()
  1772 |   let rounds = 0
  1773 |   for (let rest = items; rest.length; rounds++) {
  1774 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1775 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1776 |     expect(consent(t)).toBe(0)
  1777 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1778 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1779 |   }
  1780 |   expect(rounds).toBeGreaterThan(1)
  1781 |   expect(paths.filter(existsSync)).toEqual([])
  1782 |   for (let rest = paths; rest.length;) {
  1783 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1784 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1785 |     whole(t, some, rest)
  1786 |     expect(consent(t)).toBe(0)
  1787 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1788 |     rest = rest.filter((p) => !some.includes(p))
  1789 |   }
  1790 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1791 | })
  1792 | 
  1793 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1794 |   const dir = shared('Kopie i zadania')
  1795 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1796 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1797 |   for (const f of files) file(`${dir}\\${f}`)
  1798 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1799 |   ps([
  1800 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1801 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1802 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1803 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1804 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1805 |   ].join('\n'))
  1806 |   try {
  1807 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1808 |       const r = await attempt(`${dir}\\${path}`)
  1809 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1810 |     }
  1811 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1812 |       const r = await attempt(`${dir}\\${path}`)
  1813 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1814 |       if (r.id) await back(r.id)
  1815 |     }
  1816 |   } finally {
  1817 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1818 |   }
  1819 | })
  1820 | 
  1821 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1822 |   const dir = shared('Założył instalator')
  1823 |   const folder = `${dir}\\Instalator\\dane`
  1824 |   mkdirSync(folder, { recursive: true })
  1825 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1826 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1827 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1828 |   expect(r!.error).toBeUndefined()
  1829 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1830 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1831 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1832 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1833 |   const own = `${dir}\\Zwykły`
  1834 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1835 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1836 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1837 | })
  1838 | 
  1839 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1840 |   const dir = fresh('Inna litera')
  1841 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1842 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1843 |   // As the journal is when the disk was Q: at the time.
  1844 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1845 |   const lines = readFileSync(log, 'utf8')
  1846 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1847 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1848 |   take(owner.sid)
  1849 |   const [no] = await putAs(other)
  1850 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
```