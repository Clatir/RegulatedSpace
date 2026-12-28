# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca
- Location: tests\windows\quarantine.spec.ts:1693:1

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
  1602 |   expect(existsSync(paths[0]!)).toBe(false)
  1603 |   await ready()
  1604 |   const [kept] = await list()
  1605 |   expect(kept).toMatchObject({ path: paths[0] })
  1606 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1607 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1608 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1609 | })
  1610 | 
  1611 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1612 |   const dir = programFiles('W trakcie')
  1613 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1614 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1615 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1616 |   const make = (n: number, folder: boolean): string => {
  1617 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1618 |     mkdirSync(`${dir}\\${n}`)
  1619 |     file(`${dir}\\${n}\\w.dll`)
  1620 |     return `${dir}\\${n}`
  1621 |   }
  1622 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1623 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1624 |   let n = 0
  1625 |   for (const [what, folder, work] of [
  1626 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1627 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1628 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1629 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1630 |   ] as const) {
  1631 |     const path = make(n++, folder)
  1632 |     let done = meanwhile('put.count', work)
  1633 |     const [r] = await takenAs([path])
  1634 |     await done()
  1635 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1636 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1637 |     expect.soft(existsSync(path), what).toBe(false)
  1638 |     if (r!.id) {
  1639 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1640 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1641 |     }
  1642 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1643 | 
  1644 |     const away = make(n++, folder)
  1645 |     const [id] = (await taken(away)) as [string]
  1646 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1647 |     expect(consent(t)).toBe(0)
  1648 |     done = meanwhile('restore.sealed', work)
  1649 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1650 |     await done()
  1651 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1652 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1653 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1654 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1655 |   }
  1656 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1657 |   const path = make(n++, true)
  1658 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1659 |   const [r] = await takenAs([path])
  1660 |   await done()
  1661 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1662 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1663 |   expect.soft(held()).toEqual([])
  1664 | })
  1665 | 
  1666 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1667 |   const dir = programFiles('Antywirus')
  1668 |   const app = `${dir}\\Program`
  1669 |   mkdirSync(app)
  1670 |   file(`${app}\\w.dll`)
  1671 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1672 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1673 |     const done = meanwhile('put.count', look, 300)
  1674 |     const [r] = await takenAs([path])
  1675 |     await done()
  1676 |     expect(r!.error).toBeUndefined()
  1677 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  1678 |   }
  1679 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1680 | })
  1681 | 
  1682 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1683 |   const dir = programFiles('Powtórzone')
  1684 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1685 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1686 |   const beside = file(`${dir}\\App.txt`)
  1687 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1688 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1689 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1690 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1691 | })
  1692 | 
  1693 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1694 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1695 |   mkdirSync(raw(dir), { recursive: true })
  1696 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1697 |   const ids: string[] = []
  1698 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1699 |   let rounds = 0
  1700 |   for (let rest = ids; rest.length; rounds++) {
  1701 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
> 1702 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
       |                                                ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Długie\\dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\\eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\\0.tmp: Ktoś miał dostęp do tej rzeczy w 
  1703 |     expect(consent(t)).toBe(0)
  1704 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1705 |     expect(results.map((r) => r.id)).toEqual(t.ids)
  1706 |     expect(results.filter((r) => r.error)).toEqual([])
  1707 |     rest = rest.filter((id) => !t.ids.includes(id))
  1708 |   }
  1709 |   expect(rounds).toBeGreaterThan(1)
  1710 |   expect(held()).toEqual([])
  1711 | })
  1712 | 
  1713 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1714 |   const dir = programFiles('Tysiąc')
  1715 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1716 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1717 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1718 |   const items: Record<string, unknown>[] = []
  1719 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1720 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1721 | 
  1722 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1723 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1724 |   expect(t.paths).toEqual(paths)
  1725 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1726 |   expect(consent(t)).toBe(0)
  1727 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1728 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1729 |   expect(paths.filter(existsSync)).toEqual([])
  1730 | 
  1731 |   const ids = put.map((r) => r.id!)
  1732 |   const b = asOwner('q.allowBack', { ids }) as Back
  1733 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1734 |   expect(b.ids).toEqual(ids)
  1735 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1736 |   expect(consent(b)).toBe(0)
  1737 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1738 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1739 | })
  1740 | 
  1741 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1742 |   const dir = programFiles('Każdy folder')
  1743 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1744 |   for (const f of folders) mkdirSync(f)
  1745 |   // Two of each folder, but not one after another.
  1746 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1747 |   const items = (await measure(...paths)).map(exact)
  1748 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1749 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1750 |     expect(covered.length).toBeGreaterThan(0)
  1751 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1752 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1753 |   }
  1754 |   const ids = new Map<string, string>()
  1755 |   let rounds = 0
  1756 |   for (let rest = items; rest.length; rounds++) {
  1757 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1758 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1759 |     expect(consent(t)).toBe(0)
  1760 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1761 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1762 |   }
  1763 |   expect(rounds).toBeGreaterThan(1)
  1764 |   expect(paths.filter(existsSync)).toEqual([])
  1765 |   for (let rest = paths; rest.length;) {
  1766 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1767 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1768 |     whole(t, some, rest)
  1769 |     expect(consent(t)).toBe(0)
  1770 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1771 |     rest = rest.filter((p) => !some.includes(p))
  1772 |   }
  1773 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1774 | })
  1775 | 
  1776 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1777 |   const dir = shared('Kopie i zadania')
  1778 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1779 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1780 |   for (const f of files) file(`${dir}\\${f}`)
  1781 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1782 |   ps([
  1783 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1784 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1785 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1786 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1787 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1788 |   ].join('\n'))
  1789 |   try {
  1790 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1791 |       const r = await attempt(`${dir}\\${path}`)
  1792 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1793 |     }
  1794 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1795 |       const r = await attempt(`${dir}\\${path}`)
  1796 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1797 |       if (r.id) await back(r.id)
  1798 |     }
  1799 |   } finally {
  1800 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1801 |   }
  1802 | })
```