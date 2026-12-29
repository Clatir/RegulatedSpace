# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora
- Location: tests\windows\quarantine.spec.ts:1665:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1601 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1602 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1603 |   both(third)
  1604 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1605 | })
  1606 | 
  1607 | test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  1608 |   const dir = programFiles('Druga nazwa')
  1609 |   const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
  1610 |     mkdirSync(`${dir}\\${n}`)
  1611 |     linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
  1612 |     return `${dir}\\${n}\\druga nazwa.dll`
  1613 |   })
  1614 |   const lone = file(`${dir}\\sam.dll`)
  1615 |   const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  1616 |   expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  1617 |   expect((await allow(lone)).warning).toBeUndefined()
  1618 |   const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  1619 |   expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  1620 |   rmSync(`${dir}\\Znika\\a.dll`)
  1621 |   writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  1622 |   for (const [i, id] of [[1, gone], [2, changed]] as const) {
  1623 |     const r = returned(id)
  1624 |     expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
  1625 |     expect.soft(r.error).not.toContain('Ktoś miał dostęp')
  1626 |     expect.soft(existsSync(names[i]!)).toBe(false)
  1627 |   }
  1628 |   // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  1629 |   const shown = (await list()).find((i) => i.id === gone)!
  1630 |   const t = await ticket(gone)
  1631 |   expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  1632 |   expect.soft(t.files).toBe(1)
  1633 |   for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
  1634 | })
  1635 | 
  1636 | test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  1637 |   const dir = programFiles('Bez pieczęci')
  1638 |   const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  1639 |   mkdirSync(paths[1]!)
  1640 |   file(`${paths[1]}\\b.dll`)
  1641 |   for (const [i, path] of paths.entries())
  1642 |     for (const point of ['seal.begin', 'seal.write']) {
  1643 |       writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
  1644 |       const [r] = await takenAs([path])
  1645 |       rmSync(POINT)
  1646 |       expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
  1647 |       expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
  1648 |       expect.soft(held(), `${point} ${i}`).toEqual([])
  1649 |       if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
  1650 |     }
  1651 |   // As when the power goes between the rename and the seal.
  1652 |   writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  1653 |   const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  1654 |   expect(consent(t)).toBe(0)
  1655 |   asOwner('q.put', { ticketId: t.ticketId })
  1656 |   expect(existsSync(paths[0]!)).toBe(false)
  1657 |   await ready()
  1658 |   const [kept] = await list()
  1659 |   expect(kept).toMatchObject({ path: paths[0] })
  1660 |   expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  1661 |   expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  1662 |   expect(purge(await ticket(kept!.id))).toBe(0)
  1663 | })
  1664 | 
  1665 | test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  1666 |   const dir = programFiles('W trakcie')
  1667 |   const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  1668 |   /** Windows may not let it be written now, and then there is nothing to tell. */
  1669 |   const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  1670 |   const make = (n: number, folder: boolean): string => {
  1671 |     if (!folder) return file(`${dir}\\${n}.dll`)
  1672 |     mkdirSync(`${dir}\\${n}`)
  1673 |     file(`${dir}\\${n}\\w.dll`)
  1674 |     return `${dir}\\${n}`
  1675 |   }
  1676 |   const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  1677 |   const real = Buffer.alloc(5000, 7).toString('latin1')
  1678 |   let n = 0
  1679 |   for (const [what, folder, work] of [
  1680 |     ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
  1681 |     ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
  1682 |     ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
  1683 |     ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  1684 |   ] as const) {
  1685 |     const path = make(n++, folder)
  1686 |     let done = meanwhile('put.count', work)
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
> 1701 |     expect(consent(t)).toBe(0)
       |                        ^ Error: expect(received).toBe(expected) // Object.is equality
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
  1787 |   expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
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
```