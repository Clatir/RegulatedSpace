# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna
- Location: tests\windows\quarantine.spec.ts:1682:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 2
Received: 4
```

# Test source

```ts
  1614 |     expect(textsBelow(v.dir), why).toEqual([])
  1615 |     const kept = await list()
  1616 |     const texts = textsKept()
  1617 |     expect(new Set(texts).size, why).toBe(texts.length)
  1618 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  1619 |     const left = kept.filter((i) => ids.includes(i.id))
  1620 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  1621 |     // One time it is finished, the other time what is left comes back.
  1622 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  1623 |     const rest = await list()
  1624 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  1625 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  1626 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  1627 |     expect(held(), why).toEqual([])
  1628 |   }
  1629 |   say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
  1630 |   expect(cut).toBe(CUTS)
  1631 | })
  1632 | 
  1633 | // ------------------------------------------------------------------ the journal, the system disk
  1634 | 
  1635 | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  1636 |   const dir = fresh('Dziennik')
  1637 |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  1638 |   const [a] = await put(file(`${dir}\\a`))
  1639 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  1640 |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  1641 |   const [b] = await put(file(`${dir}\\b`))
  1642 |   await back(a!.id!)
  1643 |   const page = await good('journal.list', { offset: 0, limit: 2 })
  1644 |   expect(page.total).toBe(Number(total) + 3)
  1645 |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  1646 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  1647 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  1648 |   await back(b!.id!)
  1649 | })
  1650 | 
  1651 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  1652 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  1653 |   await ready(PLACE)
  1654 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  1655 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  1656 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  1657 |   const before = outside.map((p) => snap(p))
  1658 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  1659 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  1660 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  1661 |   }
  1662 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  1663 |   expect(outside.map((p) => snap(p))).toEqual(before)
  1664 |   // The quarantine of the other disk does not exist for it either.
  1665 |   expect(await list()).toEqual([])
  1666 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1667 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1668 |   // Inside it works, on the disk Windows runs from.
  1669 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1670 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1671 |   const t = await ticket(near!.id!)
  1672 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1673 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1674 |   expect(purge(t)).toBe(50)
  1675 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1676 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1677 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1678 |   await ready()
  1679 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1680 | })
  1681 | 
  1682 | test('zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna', async () => {
  1683 |   const dir = fresh('Zwykla')
  1684 |   const plain = `${DRIVE}$RegulatedSpace.Quarantine`
  1685 |   const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  1686 |   expect(setup('install')).toBe(0)
  1687 |   const agent = Agent.open('helper')
  1688 |   try {
  1689 |     mkdirSync(`${dir}\\Folder`)
  1690 |     file(`${dir}\\Folder\\w środku`, 'w środku')
  1691 |     const paths = [`${dir}\\Folder`, file(`${dir}\\plik.txt`, 'plik')]
  1692 |     const before = snap(dir)
  1693 |     const { items } = (await agent.ask('files.measure', { paths })) as unknown as { items: Measured[] }
  1694 |     const { results } = (await agent.service('q.put', { items: items.map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1695 |     expect(results.map((r) => r.error)).toEqual([undefined, undefined])
  1696 |     const [folder, alone] = results.map((r) => r.id!)
  1697 |     expect(readdirSync(plain).sort()).toEqual([folder, alone].sort())
  1698 |     expect(sddl(plain)).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1699 |     // The two versions do not see each other's things.
  1700 |     expect(await list()).toEqual([])
  1701 |     expect(await agent.service('q.list')).toMatchObject({ ok: true, total: 2, gaps: [] })
  1702 |     // With a number no file has: were the rules not there, this would still not move anything.
  1703 |     const system = ['C:\\Windows', 'C:\\Windows\\notepad.exe', 'C:\\Program Files', 'C:\\Users', 'C:\\ProgramData\\Microsoft', `${REAL.programs}\\rs-service.exe`]
  1704 |     const no = (await agent.service('q.put', { items: system.map((path) => ({ path, record: 5, seq: 9999, bytes: 0, files: 0 })), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1705 |     expect(no.results.map((r) => r.code)).toEqual(system.map(() => 'odmowa'))
  1706 |     expect(setup('remove')).toBe(19)
  1707 |     // A copy of the whole disk, as after moving to a bigger one: the same things twice.
  1708 |     const copy = 'C:\\$RegulatedSpace.Quarantine'
  1709 |     expect(existsSync(copy)).toBe(false)
  1710 |     try {
  1711 |       const r = run('robocopy.exe', [plain, copy, '/E', '/COPYALL', '/DCOPY:DAT', '/B', '/R:0'])
  1712 |       expect(r.code, r.out).toBeLessThan(8)
  1713 |       const twice = (await agent.service('q.list')) as unknown as Page
> 1714 |       expect(twice.total).toBe(2)
       |                           ^ Error: expect(received).toBe(expected) // Object.is equality
  1715 |       expect(twice.items.map((i) => i.path[0])).toEqual(['C', 'C'])
  1716 |       expect(twice.gaps).toEqual(['Dysk T: ma kopię kwarantanny z dysku C:. Odłącz jeden z nich.'])
  1717 |       expect((await agent.service('q.restore', { ids: [alone] })).results).toMatchObject([{ id: alone, code: 'odmowa', error: expect.stringMatching(/C:.*T:/) }])
  1718 |       expect(await agent.service('q.ticket', { ids: [alone] })).toMatchObject({ ok: false, code: 'odmowa' })
  1719 |     } finally {
  1720 |       rmSync(copy, { recursive: true, force: true })
  1721 |     }
  1722 |     expect((await agent.service('q.restore', { ids: [folder, alone] })).results).toEqual([{ id: folder, path: paths[0] }, { id: alone, path: paths[1] }])
  1723 |     expect(snap(dir).slice(1)).toEqual(before.slice(1))
  1724 |     const again = (await agent.service('q.put', { items: items.slice(0, 1).map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1725 |     const t = await agent.service('q.ticket', { ids: [again.results[0]!.id] })
  1726 |     expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  1727 |     expect(existsSync(plain)).toBe(false)
  1728 |     expect(readdirSync(dir)).toEqual(['plik.txt'])
  1729 |   } finally {
  1730 |     await agent.close()
  1731 |   }
  1732 |   expect(setup('remove')).toBe(0)
  1733 |   expect(service(REAL).exists).toBe(false)
  1734 | })
  1735 | 
  1736 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  1737 |   await ready(PLACE)
  1738 |   const cloud = `${PLACE}\\Kopie\\chmura`
  1739 |   const script = (...args: string[]): void => {
  1740 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
  1741 |     if (r.code !== 0) throw new Error(r.out)
  1742 |   }
  1743 |   script('-Zbuduj')
  1744 |   try {
  1745 |     const only = `${cloud}\\tylko w chmurze.bin`
  1746 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${only}')`))
  1747 |     const before = attributes()
  1748 |     expect(before & 0x400000).toBeTruthy()
  1749 |     for (const p of [only, cloud, `${PLACE}\\Kopie`]) {
  1750 |       const r = await attempt(p)
  1751 |       expect(r, p).toMatchObject({ code: 'odmowa' })
  1752 |       say(`chmura: ${p.slice(PLACE.length)}: ${r.error}`)
  1753 |     }
  1754 |     expect(attributes()).toBe(before)
  1755 |     expect(await list()).toEqual([])
  1756 |   } finally {
  1757 |     script('-Sprzatnij')
  1758 |   }
  1759 | })
  1760 | 
```