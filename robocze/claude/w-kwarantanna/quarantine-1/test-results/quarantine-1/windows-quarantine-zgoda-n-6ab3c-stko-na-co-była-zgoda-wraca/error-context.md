# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca
- Location: tests\windows\quarantine.spec.ts:1707:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 52

- Array []
+ Array [
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "8130eb711a874c888ee752afda6a63a7",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "8b493525d8d146eb8c2638785c96e3e3",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "0699a32bdbc34d569afd38a6150d3d38",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "5c8da2b9b1534796939a419a44bf2135",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "dc7c5fbe94314335ad17645bfa893643",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "ed100c92b6434c8787116b916ef822c4",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "06a054876aef4bf198345b26c41cf374",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "b1b7681b80d745d6a0b21bacc4bc7268",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "5b81684335144a2a9f8b9982484cfddd",
+   },
+   Object {
+     "code": "zajete",
+     "error": "Za dużo rzeczy naraz. Przywróć resztę osobno.",
+     "id": "0ed4be9386df48e295980cc033531ee9",
+   },
+ ]
```

# Test source

```ts
  1620 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1621 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1622 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1623 | })
  1624 | 
  1625 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1626 |   const dir = programFiles('W trakcie')
  1627 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1628 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1629 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1630 |   const make = (n: number, folder: boolean): string => {
  1631 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1632 |     mkdirSync(`${dir}\\${n}`)
  1633 |     file(`${dir}\\${n}\\w.dll`)
  1634 |     return `${dir}\\${n}`
  1635 |   }
  1636 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1637 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1638 |   let n = 0
  1639 |   for (const [what, folder, work] of [
  1640 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1641 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1642 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1643 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1644 |   ] as const) {
  1645 |     const path = make(n++, folder)
  1646 |     let done = meanwhile('put.count', work)
  1647 |     const [r] = await takenAs([path])
  1648 |     await done()
  1649 |     // Whatever the answer is: what lies in the place of an administrator is what lay there before.
  1650 |     expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
  1651 |     expect.soft(existsSync(path), what).toBe(false)
  1652 |     if (r!.id) {
  1653 |       expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
  1654 |       if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
  1655 |     }
  1656 |     for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1657 | 
  1658 |     const away = make(n++, folder)
  1659 |     const [id] = (await taken(away)) as [string]
  1660 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1661 |     expect(consent(t)).toBe(0)
  1662 |     done = meanwhile('restore.sealed', work)
  1663 |     const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1664 |     await done()
  1665 |     expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
  1666 |     expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
  1667 |     expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
  1668 |     for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  1669 |   }
  1670 |   // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  1671 |   const path = make(n++, true)
  1672 |   const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  1673 |   const [r] = await takenAs([path])
  1674 |   await done()
  1675 |   expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  1676 |   expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  1677 |   expect.soft(held()).toEqual([])
  1678 | })
  1679 | 
  1680 | test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  1681 |   const dir = programFiles('Antywirus')
  1682 |   const app = `${dir}\\Program`
  1683 |   mkdirSync(app)
  1684 |   file(`${app}\\w.dll`)
  1685 |   for (const path of [file(`${dir}\\sam.dll`), app]) {
  1686 |     const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
  1687 |     const done = meanwhile('put.count', look, 300)
  1688 |     const [r] = await takenAs([path])
  1689 |     await done()
  1690 |     expect(r!.error).toBeUndefined()
  1691 |     expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  1692 |   }
  1693 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1694 | })
  1695 | 
  1696 | test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  1697 |   const dir = programFiles('Powtórzone')
  1698 |   mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  1699 |   const deep = file(`${dir}\\App\\sub\\a.dll`)
  1700 |   const beside = file(`${dir}\\App.txt`)
  1701 |   const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  1702 |   const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  1703 |   for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  1704 |   expect(ask(app, other)).toMatchObject({ ok: true })
  1705 | })
  1706 | 
  1707 | test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  1708 |   const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  1709 |   mkdirSync(raw(dir), { recursive: true })
  1710 |   const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  1711 |   const ids: string[] = []
  1712 |   for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  1713 |   let rounds = 0
  1714 |   for (let rest = ids; rest.length; rounds++) {
  1715 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1716 |     expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
  1717 |     expect(consent(t)).toBe(0)
  1718 |     const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
  1719 |     expect(results.map((r) => r.id)).toEqual(t.ids)
> 1720 |     expect(results.filter((r) => r.error)).toEqual([])
       |                                            ^ Error: expect(received).toEqual(expected) // deep equality
  1721 |     rest = rest.filter((id) => !t.ids.includes(id))
  1722 |   }
  1723 |   expect(rounds).toBeGreaterThan(1)
  1724 |   expect(held()).toEqual([])
  1725 | })
  1726 | 
  1727 | test('próba: numery w dzienniku zmian', async () => {
  1728 |   say(run(TOOL, ['probe', fresh('Próba')]).out)
  1729 | })
  1730 | 
  1731 | test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  1732 |   const dir = programFiles('Tysiąc')
  1733 |   for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  1734 |   const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  1735 |   paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  1736 |   const items: Record<string, unknown>[] = []
  1737 |   for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  1738 |   const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`
  1739 | 
  1740 |   const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  1741 |   expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1742 |   expect(t.paths).toEqual(paths)
  1743 |   expect(t.summary.endsWith(places), t.summary).toBe(true)
  1744 |   expect(consent(t)).toBe(0)
  1745 |   const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1746 |   expect(put.filter((r) => !r.id || r.error)).toEqual([])
  1747 |   expect(paths.filter(existsSync)).toEqual([])
  1748 | 
  1749 |   const ids = put.map((r) => r.id!)
  1750 |   const b = asOwner('q.allowBack', { ids }) as Back
  1751 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  1752 |   expect(b.ids).toEqual(ids)
  1753 |   expect(b.summary.endsWith(places), b.summary).toBe(true)
  1754 |   expect(consent(b)).toBe(0)
  1755 |   expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1756 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1757 | })
  1758 | 
  1759 | test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  1760 |   const dir = programFiles('Każdy folder')
  1761 |   const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  1762 |   for (const f of folders) mkdirSync(f)
  1763 |   // Two of each folder, but not one after another.
  1764 |   const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  1765 |   const items = (await measure(...paths)).map(exact)
  1766 |   const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
  1767 |     const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
  1768 |     expect(covered.length).toBeGreaterThan(0)
  1769 |     expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
  1770 |     for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  1771 |   }
  1772 |   const ids = new Map<string, string>()
  1773 |   let rounds = 0
  1774 |   for (let rest = items; rest.length; rounds++) {
  1775 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1776 |     whole(t, t.paths, rest.map((i) => i.path as string))
  1777 |     expect(consent(t)).toBe(0)
  1778 |     for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
  1779 |     rest = rest.filter((i) => !t.paths.includes(i.path as string))
  1780 |   }
  1781 |   expect(rounds).toBeGreaterThan(1)
  1782 |   expect(paths.filter(existsSync)).toEqual([])
  1783 |   for (let rest = paths; rest.length;) {
  1784 |     const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
  1785 |     const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
  1786 |     whole(t, some, rest)
  1787 |     expect(consent(t)).toBe(0)
  1788 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1789 |     rest = rest.filter((p) => !some.includes(p))
  1790 |   }
  1791 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1792 | })
  1793 | 
  1794 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1795 |   const dir = shared('Kopie i zadania')
  1796 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1797 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1798 |   for (const f of files) file(`${dir}\\${f}`)
  1799 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1800 |   ps([
  1801 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1802 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1803 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1804 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1805 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1806 |   ].join('\n'))
  1807 |   try {
  1808 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1809 |       const r = await attempt(`${dir}\\${path}`)
  1810 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1811 |     }
  1812 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1813 |       const r = await attempt(`${dir}\\${path}`)
  1814 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1815 |       if (r.id) await back(r.id)
  1816 |     }
  1817 |   } finally {
  1818 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1819 |   }
  1820 | })
```