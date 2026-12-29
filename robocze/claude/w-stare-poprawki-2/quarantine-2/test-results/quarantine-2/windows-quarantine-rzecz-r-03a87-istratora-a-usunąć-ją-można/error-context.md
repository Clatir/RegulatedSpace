# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można
- Location: tests\windows\quarantine.spec.ts:1521:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1429 | })
  1430 | 
  1431 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1432 |   const dir = programFiles('Programy admina')
  1433 |   const app = `${dir}\\Stary program`
  1434 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1435 |   file(`${app}\\dane\\a.txt`, 'a')
  1436 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1437 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1438 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1439 |   const ids = await taken(`${app}\\dane`, loose)
  1440 |   const [data, text] = ids as [string, string]
  1441 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1442 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1443 |   // The folder it lay in is gone as well.
  1444 |   rmSync(app, { recursive: true })
  1445 |   const allow = (what = ids): Back => {
  1446 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1447 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1448 |     return t
  1449 |   }
  1450 |   const consented = (what = ids): Back => {
  1451 |     const t = allow(what)
  1452 |     expect(consent(t)).toBe(0)
  1453 |     return t
  1454 |   }
  1455 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1456 |   const nothing = (): void => {
  1457 |     expect(readdirSync(dir)).toEqual([])
  1458 |     expect(held().sort()).toEqual([...ids].sort())
  1459 |   }
  1460 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1461 |   nothing()
  1462 | 
  1463 |   const first = allow()
  1464 |   expect(first).toMatchObject({ ids, files: 3 })
  1465 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1466 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1467 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1468 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1469 |   const second = consented()
  1470 |   nothing()
  1471 |   // For one account of Windows, asked for by another one.
  1472 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1473 |   expect(existsSync(consentOf(second))).toBe(false)
  1474 |   const late = consented()
  1475 |   aged(late)
  1476 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1477 |   // A consent to put back takes nothing, and the other way round.
  1478 |   const turned = consented()
  1479 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1480 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1481 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1482 |   nothing()
  1483 | 
  1484 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1485 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1486 |   const occupied = consented([text])
  1487 |   file(loose, 'nowy')
  1488 |   changed(answer(occupied), text)
  1489 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1490 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1491 |   const beside = allow([text])
  1492 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1493 |   rmSync(loose)
  1494 | 
  1495 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1496 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1497 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1498 |   await new Promise((go, fail) => {
  1499 |     holder.stdout!.once('data', go)
  1500 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1501 |   })
  1502 |   const open = consented([text])
  1503 |   const [busy] = answer(open).results as RestoreResult[]
  1504 |   const ended = new Promise((go) => holder.once('exit', go))
  1505 |   holder.kill()
  1506 |   await ended
  1507 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1508 |   nothing()
  1509 | 
  1510 |   const last = consented()
  1511 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1512 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1513 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1514 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1515 |   expect(existsSync(HOLD)).toBe(false)
  1516 |   expect(seals()).toEqual([])
  1517 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1518 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1519 | })
  1520 | 
  1521 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1522 |   const dir = programFiles('Po zgodzie')
  1523 |   const app = `${dir}\\Program`
  1524 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1525 |   file(`${app}\\sub\\a.dll`, 'a')
  1526 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1527 |   const ids = await taken(app, other)
  1528 |   const t = asOwner('q.allowBack', { ids }) as Back
> 1529 |   expect(consent(t)).toBe(0)
       |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  1530 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1531 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1532 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1533 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1534 |   expect(readdirSync(dir)).toEqual([])
  1535 |   expect(purge(await ticket(...ids))).toBe(0)
  1536 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1537 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1538 | })
  1539 | 
  1540 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1541 | 
  1542 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1543 | const dates = (path: string, work: string): void => void ps(`
  1544 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1545 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1546 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1547 |   ${work}
  1548 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1549 | 
  1550 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1551 |   const dir = programFiles('Miejsce administratora')
  1552 |   const target = fresh('Folder konta')
  1553 |   const program = (name: string): string => {
  1554 |     const app = `${dir}\\${name}`
  1555 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1556 |     file(`${app}\\program.exe`, 'program')
  1557 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1558 |     return app
  1559 |   }
  1560 |   const lone = (name: string): string => {
  1561 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1562 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1563 |   }
  1564 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1565 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1566 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1567 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1568 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1569 |   }
  1570 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1571 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1572 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1573 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1574 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1575 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1576 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1577 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1578 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1579 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1580 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1581 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1582 |   ]
  1583 |   const ids = await taken(...cases.map(([, path]) => path))
  1584 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1585 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1586 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1587 |     if (spoil) spoil(entry)
  1588 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1589 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1590 |     const beside = readdirSync(above)
  1591 |     const r = returned(id)
  1592 |     if (!spoil) {
  1593 |       expect.soft(r, what).toEqual({ id, path })
  1594 |       continue
  1595 |     }
  1596 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1597 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1598 |     expect.soft(held(), what).toContain(id)
  1599 |   }
  1600 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1601 | })
  1602 | 
  1603 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1604 | 
  1605 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1606 |   const dir = programFiles('Podrobiona pieczęć')
  1607 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1608 |   // The account can make the mark itself: it is no secret.
  1609 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1610 |   const [id, other] = (await taken(path, second)) as [string, string]
  1611 |   const seals = `${TEST.data}\\seals`
  1612 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1613 |   const genuine = readFileSync(seal, 'utf8')
  1614 |   enter(entry)
  1615 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1616 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1617 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1618 |   const write = (text: string): void => {
  1619 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1620 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1621 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1622 |   }
  1623 |   const refused = (what: string): void => {
  1624 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1625 |     expect.soft(readdirSync(dir), what).toEqual([])
  1626 |   }
  1627 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1628 |   refused('nowy znacznik')
  1629 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
```