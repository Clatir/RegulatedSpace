# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zapis do pliku, który program wciąż trzyma otwarty, zmienia znacznik od razu, także bez dziennika zmian
- Location: tests\windows\quarantine.spec.ts:1553:1

# Error details

```
Error: z dziennikiem: zapis

expect(received).not.toBe(expected) // Object.is equality

Expected: not "19b5349290156592e3b0c44298fc1c149afbf4c8996fb924"
```

```
Error: z dziennikiem: drugi zapis

expect(received).not.toBe(expected) // Object.is equality

Expected: not "19b5349290156592e3b0c44298fc1c149afbf4c8996fb924"
```

```
Error: bez dziennika: zapis

expect(received).not.toBe(expected) // Object.is equality

Expected: not "438ebb6c72ad9225e3b0c44298fc1c149afbf4c8996fb924"
```

```
Error: bez dziennika: drugi zapis

expect(received).not.toBe(expected) // Object.is equality

Expected: not "438ebb6c72ad9225e3b0c44298fc1c149afbf4c8996fb924"
```

# Test source

```ts
  1474 |     if (!spoil) {
  1475 |       expect.soft(r, what).toEqual({ id, path })
  1476 |       continue
  1477 |     }
  1478 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1479 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1480 |     expect.soft(held(), what).toContain(id)
  1481 |   }
  1482 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1483 | })
  1484 | 
  1485 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1486 | 
  1487 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1488 |   const dir = programFiles('Podrobiona pieczęć')
  1489 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1490 |   // The account can make the mark itself: it is no secret.
  1491 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1492 |   const [id, other] = (await taken(path, second)) as [string, string]
  1493 |   const seals = `${TEST.data}\\seals`
  1494 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1495 |   const genuine = readFileSync(seal, 'utf8')
  1496 |   enter(entry)
  1497 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1498 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1499 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1500 |   const write = (text: string): void => {
  1501 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1502 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1503 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1504 |   }
  1505 |   const refused = (what: string): void => {
  1506 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1507 |     expect.soft(readdirSync(dir), what).toEqual([])
  1508 |   }
  1509 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1510 |   refused('nowy znacznik')
  1511 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  1512 |   refused('prawdziwa pieczęć innej rzeczy')
  1513 |   write(genuine)
  1514 |   refused('jej własna pieczęć')
  1515 |   expect(returned(other)).toEqual({ id: other, path: second })
  1516 |   if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
  1517 | })
  1518 | 
  1519 | test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  1520 |   const dir = programFiles('Bez dziennika')
  1521 |   const mine = fresh('Moje bez dziennika')
  1522 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1523 |   const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  1524 |   const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  1525 |   const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  1526 |   expect(consent(before)).toBe(0)
  1527 |   const own = file(`${mine}\\moje.txt`)
  1528 |   let ownId = ''
  1529 |   log('deletejournal')
  1530 |   try {
  1531 |     const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
  1532 |     expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
  1533 |     expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
  1534 |     expect.soft(existsSync(paths[2]!)).toBe(true)
  1535 |     // What the account may move itself goes as before.
  1536 |     const [r] = ownerPuts((await measure(own)).map(exact))
  1537 |     expect(r!.error).toBeUndefined()
  1538 |     expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
  1539 |     ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
  1540 |     expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1541 |   } finally {
  1542 |     log('createjournal')
  1543 |   }
  1544 |   // The same bytes and the dates put back leave nothing to see now.
  1545 |   dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  1546 |   for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  1547 |   // Taken when nothing was noted, and its place has become one of an administrator since.
  1548 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1549 |   expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  1550 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1551 | })
  1552 | 
  1553 | test('zapis do pliku, który program wciąż trzyma otwarty, zmienia znacznik od razu, także bez dziennika zmian', async () => {
  1554 |   const path = file(`${fresh('Otwarte do zapisu')}\\zostaje.bin`, 65536)
  1555 |   const stamp = async (): Promise<string> => (await measure(path))[0]!.stamp!
  1556 |   const look = async (where: string): Promise<void> => {
  1557 |     const quiet = await stamp()
  1558 |     const open = openSync(raw(path), 'r+')
  1559 |     const seen = [quiet, await stamp()]
  1560 |     try {
  1561 |       // The second time too: the log of changes notes only the first of the kind until the file is closed.
  1562 |       for (const byte of [1, 2]) {
  1563 |         await new Promise((go) => setTimeout(go, 100))
  1564 |         writeSync(open, Buffer.alloc(65536, byte), 0, 65536, 0)
  1565 |         seen.push(await stamp())
  1566 |       }
  1567 |     } finally {
  1568 |       closeSync(open)
  1569 |     }
  1570 |     seen.push(await stamp())
  1571 |     say(`${where}: spokojny, otwarty, zapis, drugi zapis, zamknięty: ${seen.join(' ')}`)
  1572 |     expect.soft(seen[1], `${where}: samo otwarcie nic nie zmienia`).toBe(quiet)
  1573 |     expect.soft(seen[2], `${where}: zapis`).not.toBe(seen[1])
> 1574 |     expect.soft(seen[3], `${where}: drugi zapis`).not.toBe(seen[2])
       |                                                       ^ Error: bez dziennika: drugi zapis
  1575 |     expect.soft(seen[4], `${where}: po zamknięciu`).not.toBe(quiet)
  1576 |   }
  1577 |   await look('z dziennikiem')
  1578 |   log('deletejournal')
  1579 |   try {
  1580 |     await look('bez dziennika')
  1581 |   } finally {
  1582 |     log('createjournal')
  1583 |   }
  1584 | })
  1585 | 
  1586 | test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  1587 |   const mine = fresh('Moje do oddania')
  1588 |   ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  1589 |   const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  1590 |   const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  1591 |   ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  1592 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1593 |   enter(`${HOLD}\\${ids[1]}`)
  1594 |   expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  1595 |   expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  1596 |   for (const id of held()) expect(purge(await ticket(id))).toBe(0)
  1597 | })
  1598 | 
  1599 | test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  1600 |   const dir = programFiles('Dwie nazwy')
  1601 |   const pair = (name: string): [string, string] => {
  1602 |     mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
  1603 |     const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
  1604 |     linkSync(file(names[0], 9000), names[1])
  1605 |     return names
  1606 |   }
  1607 |   const both = (names: string[]): void => {
  1608 |     for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  1609 |   }
  1610 |   const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)
  1611 | 
  1612 |   const first = pair('Razem')
  1613 |   expect(await sums(first)).toBe(1)
  1614 |   const ids = await taken(...first)
  1615 |   // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  1616 |   const shown = (await list()).filter((i) => ids.includes(i.id))
  1617 |   expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  1618 |   expect.soft((await ticket(...ids)).files).toBe(1)
  1619 |   const t = asOwner('q.allowBack', { ids }) as Back
  1620 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  1621 |   expect(consent(t)).toBe(0)
  1622 |   expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  1623 |   both(first)
  1624 | 
  1625 |   // The other way round, and each with a consent of its own.
  1626 |   const second = pair('Po kolei').reverse()
  1627 |   for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  1628 |   both(second)
  1629 | 
  1630 |   // One of them deep in a folder that lies in the quarantine already.
  1631 |   const third = pair('Z folderem')
  1632 |   const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  1633 |   const [whole, single] = (await taken(folder, third[0])) as [string, string]
  1634 |   expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  1635 |   expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  1636 |   both(third)
  1637 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1638 | })
  1639 | 
  1640 | /** Writes `now` over the description of an entry; for `meanwhile`. */
  1641 | const described = (id: string, now: string): string => {
  1642 |   const copy = `${ROOT}\\opis-${id}.json`
  1643 |   writeFileSync(copy, now)
  1644 |   return `[IO.File]::WriteAllBytes('${HOLD}\\${id}\\meta.json', [IO.File]::ReadAllBytes('${copy}'))`
  1645 | }
  1646 | const descriptionOf = (id: string): string => readFileSync(`${HOLD}\\${id}\\meta.json`, 'utf8')
  1647 | 
  1648 | test('nietknięty plik wraca za zgodą, także ten bez znacznika archiwum, który Windows dopisuje przy zmianie nazwy', async () => {
  1649 |   const dir = programFiles('Archiwum')
  1650 |   const paths = [file(`${dir}\\ze znacznikiem.dll`), file(`${dir}\\bez znacznika.dll`)]
  1651 |   ps(`attrib -A '${paths[1]}'`)
  1652 |   const before = paths.map(snap)
  1653 |   for (const [i, id] of (await taken(...paths)).entries()) expect.soft(returned(id)).toEqual({ id, path: paths[i] })
  1654 |   expect(paths.map(snap)).toEqual(before)
  1655 | })
  1656 | 
  1657 | test('opis jednej nazwy pliku zmieniony, gdy przenosi się druga, nie dostaje pieczęci', async () => {
  1658 |   const dir = programFiles('Cudzy opis')
  1659 |   for (const point of ['put.moved', 'restore.moved']) {
  1660 |     const names = [`${dir}\\pierwsza.dll`, `${dir}\\druga.dll`] as const
  1661 |     linkSync(file(names[0], 9000), names[1])
  1662 |     const [first] = (await taken(names[0])) as [string]
  1663 |     const other = descriptionOf(first).replace('pierwsza.dll', 'podmieniona.dll')
  1664 |     expect(other).toContain('podmieniona.dll')
  1665 |     let done = async (): Promise<void> => {}
  1666 |     if (point === 'put.moved') done = meanwhile(point, described(first, other))
  1667 |     const [r] = await takenAs([names[1]])
  1668 |     expect(r!.error).toBeUndefined()
  1669 |     const second = r!.id!
  1670 |     if (point === 'put.moved') await done()
  1671 |     const t = asOwner('q.allowBack', { ids: [second] }) as Back
  1672 |     expect(consent(t)).toBe(0)
  1673 |     if (point === 'restore.moved') done = meanwhile(point, described(first, other))
  1674 |     expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual([{ id: second, path: names[1] }])
```