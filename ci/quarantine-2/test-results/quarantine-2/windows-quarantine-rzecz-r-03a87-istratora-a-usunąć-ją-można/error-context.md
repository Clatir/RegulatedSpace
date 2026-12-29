# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można
- Location: tests\windows\quarantine.spec.ts:1488:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1396 | })
  1397 | 
  1398 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1399 |   const dir = programFiles('Programy admina')
  1400 |   const app = `${dir}\\Stary program`
  1401 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1402 |   file(`${app}\\dane\\a.txt`, 'a')
  1403 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1404 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1405 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1406 |   const ids = await taken(`${app}\\dane`, loose)
  1407 |   const [data, text] = ids as [string, string]
  1408 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1409 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1410 |   // The folder it lay in is gone as well.
  1411 |   rmSync(app, { recursive: true })
  1412 |   const allow = (what = ids): Back => {
  1413 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1414 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1415 |     return t
  1416 |   }
  1417 |   const consented = (what = ids): Back => {
  1418 |     const t = allow(what)
  1419 |     expect(consent(t)).toBe(0)
  1420 |     return t
  1421 |   }
  1422 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1423 |   const nothing = (): void => {
  1424 |     expect(readdirSync(dir)).toEqual([])
  1425 |     expect(held().sort()).toEqual([...ids].sort())
  1426 |   }
  1427 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1428 |   nothing()
  1429 | 
  1430 |   const first = allow()
  1431 |   expect(first).toMatchObject({ ids, files: 3 })
  1432 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1433 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1434 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1435 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1436 |   const second = consented()
  1437 |   nothing()
  1438 |   // For one account of Windows, asked for by another one.
  1439 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1440 |   expect(existsSync(consentOf(second))).toBe(false)
  1441 |   const late = consented()
  1442 |   aged(late)
  1443 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1444 |   // A consent to put back takes nothing, and the other way round.
  1445 |   const turned = consented()
  1446 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1447 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1448 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1449 |   nothing()
  1450 | 
  1451 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1452 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1453 |   const occupied = consented([text])
  1454 |   file(loose, 'nowy')
  1455 |   changed(answer(occupied), text)
  1456 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1457 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1458 |   const beside = allow([text])
  1459 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1460 |   rmSync(loose)
  1461 | 
  1462 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1463 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1464 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1465 |   await new Promise((go, fail) => {
  1466 |     holder.stdout!.once('data', go)
  1467 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1468 |   })
  1469 |   const open = consented([text])
  1470 |   const [busy] = answer(open).results as RestoreResult[]
  1471 |   const ended = new Promise((go) => holder.once('exit', go))
  1472 |   holder.kill()
  1473 |   await ended
  1474 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1475 |   nothing()
  1476 | 
  1477 |   const last = consented()
  1478 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1479 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1480 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1481 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1482 |   expect(existsSync(HOLD)).toBe(false)
  1483 |   expect(seals()).toEqual([])
  1484 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1485 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1486 | })
  1487 | 
  1488 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1489 |   const dir = programFiles('Po zgodzie')
  1490 |   const app = `${dir}\\Program`
  1491 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1492 |   file(`${app}\\sub\\a.dll`, 'a')
  1493 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1494 |   const ids = await taken(app, other)
  1495 |   const t = asOwner('q.allowBack', { ids }) as Back
> 1496 |   expect(consent(t)).toBe(0)
       |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  1497 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1498 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1499 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1500 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1501 |   expect(readdirSync(dir)).toEqual([])
  1502 |   expect(purge(await ticket(...ids))).toBe(0)
  1503 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1504 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1505 | })
  1506 | 
  1507 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1508 | 
  1509 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1510 | const dates = (path: string, work: string): void => void ps(`
  1511 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1512 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1513 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1514 |   ${work}
  1515 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1516 | 
  1517 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1518 |   const dir = programFiles('Miejsce administratora')
  1519 |   const target = fresh('Folder konta')
  1520 |   const program = (name: string): string => {
  1521 |     const app = `${dir}\\${name}`
  1522 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1523 |     file(`${app}\\program.exe`, 'program')
  1524 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1525 |     return app
  1526 |   }
  1527 |   const lone = (name: string): string => {
  1528 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1529 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1530 |   }
  1531 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1532 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1533 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1534 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1535 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1536 |   }
  1537 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1538 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1539 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1540 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1541 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1542 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1543 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1544 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1545 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1546 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1547 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1548 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1549 |   ]
  1550 |   const ids = await taken(...cases.map(([, path]) => path))
  1551 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1552 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1553 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1554 |     if (spoil) spoil(entry)
  1555 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1556 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1557 |     const beside = readdirSync(above)
  1558 |     const r = returned(id)
  1559 |     if (!spoil) {
  1560 |       expect.soft(r, what).toEqual({ id, path })
  1561 |       continue
  1562 |     }
  1563 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1564 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1565 |     expect.soft(held(), what).toContain(id)
  1566 |   }
  1567 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1568 | })
  1569 | 
  1570 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1571 | 
  1572 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1573 |   const dir = programFiles('Podrobiona pieczęć')
  1574 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1575 |   // The account can make the mark itself: it is no secret.
  1576 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1577 |   const [id, other] = (await taken(path, second)) as [string, string]
  1578 |   const seals = `${TEST.data}\\seals`
  1579 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1580 |   const genuine = readFileSync(seal, 'utf8')
  1581 |   enter(entry)
  1582 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1583 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1584 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1585 |   const write = (text: string): void => {
  1586 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1587 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1588 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1589 |   }
  1590 |   const refused = (what: string): void => {
  1591 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1592 |     expect.soft(readdirSync(dir), what).toEqual([])
  1593 |   }
  1594 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1595 |   refused('nowy znacznik')
  1596 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
```