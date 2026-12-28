# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać
- Location: tests\windows\quarantine.spec.ts:1491:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "blad",
-   "error": StringMatching /zepsuta\.txt: Nie udało się: /,
+   "error": "Pomocnik nie wykonał polecenia: odczyt przerwany przez test",
    "ok": false,
  }
```

# Test source

```ts
  1401 |   }
  1402 |   expect(paths.filter((p) => !existsSync(p))).toEqual([])
  1403 | })
  1404 | 
  1405 | test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  1406 |   const dir = shared('Kopie i zadania')
  1407 |   for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1408 |   const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  1409 |   for (const f of files) file(`${dir}\\${f}`)
  1410 |   const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  1411 |   ps([
  1412 |     task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
  1413 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
  1414 |     task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
  1415 |     task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
  1416 |     `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  1417 |   ].join('\n'))
  1418 |   try {
  1419 |     for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
  1420 |       const r = await attempt(`${dir}\\${path}`)
  1421 |       expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
  1422 |     }
  1423 |     for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
  1424 |       const r = await attempt(`${dir}\\${path}`)
  1425 |       expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
  1426 |       if (r.id) await back(r.id)
  1427 |     }
  1428 |   } finally {
  1429 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1430 |   }
  1431 | })
  1432 | 
  1433 | test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  1434 |   const dir = shared('Założył instalator')
  1435 |   const folder = `${dir}\\Instalator\\dane`
  1436 |   mkdirSync(folder, { recursive: true })
  1437 |   const path = file(`${folder}\\zapis.txt`, 'mój')
  1438 |   ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  1439 |   const [r] = ownerPuts([exact((await measure(path))[0]!)])
  1440 |   expect(r!.error).toBeUndefined()
  1441 |   rmSync(`${dir}\\Instalator`, { recursive: true })
  1442 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  1443 |   expect(readFileSync(path, 'utf8')).toBe('mój')
  1444 |   // As if made by the account itself just now: its own, with what the folder above gives.
  1445 |   const own = `${dir}\\Zwykły`
  1446 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  1447 |   expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  1448 |   expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
  1449 | })
  1450 | 
  1451 | test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  1452 |   const dir = fresh('Inna litera')
  1453 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  1454 |   const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  1455 |   // As the journal is when the disk was Q: at the time.
  1456 |   const log = `${TEST.data}\\journal\\operations.jsonl`
  1457 |   const lines = readFileSync(log, 'utf8')
  1458 |   writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  1459 |   const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  1460 |   take(owner.sid)
  1461 |   const [no] = await putAs(other)
  1462 |   expect.soft(no).toMatchObject({ code: 'odmowa' })
  1463 |   expect(strange()).toEqual([])
  1464 |   expect(uninstall()).toBe(19)
  1465 |   take('S-1-5-18')
  1466 |   writeFileSync(log, lines)
  1467 |   await back(r!.id!)
  1468 | })
  1469 | 
  1470 | test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  1471 |   const many = 200
  1472 |   const old = `${HOLD}.obcy-01234567`
  1473 |   mkdirSync(old)
  1474 |   const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  1475 |   for (let i = 0; i < many; i++) {
  1476 |     const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
  1477 |     mkdirSync(entry)
  1478 |     linkSync(big, `${entry}\\meta.json`)
  1479 |   }
  1480 |   const from = Date.now()
  1481 |   const { gaps } = await page()
  1482 |   const took = Date.now() - from
  1483 |   say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  1484 |   rmSync(old, { recursive: true })
  1485 |   expect(took).toBeLessThan(10_000)
  1486 |   expect(gaps.length).toBeLessThanOrEqual(51)
  1487 |   // Each of them and the folder itself.
  1488 |   expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
  1489 | })
  1490 | 
  1491 | test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  1492 |   const dir = programFiles('Jedna zepsuta')
  1493 |   const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  1494 |   const ids = await taken(...paths)
  1495 |   writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  1496 |   const no = asOwner('q.allowBack', { ids })
  1497 |   rmSync(POINT)
  1498 |   const good = returned(ids[0]!)
  1499 |   expect(good).toEqual({ id: ids[0], path: paths[0] })
  1500 |   expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
> 1501 |   expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
       |              ^ Error: expect(received).toMatchObject(expected)
  1502 |   expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
  1503 | })
  1504 | 
  1505 | test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  1506 |   const dir = shared('Własne konta')
  1507 |   const mine = `${dir}\\Moj`
  1508 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1509 |   const rights = [mine, `${mine}\\głębiej`].map(sddl)
  1510 |   const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  1511 |   expect(r!.error).toBeUndefined()
  1512 |   expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  1513 |   expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  1514 |   expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  1515 |   expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
  1516 | })
  1517 | 
  1518 | test('jedna zgoda obejmuje tyle rzeczy, ile miejsc zmieści jej opis', async () => {
  1519 |   const dir = programFiles('Dużo miejsc')
  1520 |   const places = [1, 2, 3].map((n) => `${dir}\\Folder o długiej nazwie numer ${n}`)
  1521 |   for (const p of places) mkdirSync(p)
  1522 |   const ids = (await put(...places.map((p) => file(`${p}\\plik.txt`)))).map((r) => r.id!)
  1523 |   const paths: string[] = []
  1524 |   for (let rest = ids, rounds = 0; rest.length; rounds++) {
  1525 |     expect(rounds).toBeLessThan(3)
  1526 |     const t = asOwner('q.allowBack', { ids: rest }) as Line & { ticketId: string; ids: string[]; summary: string }
  1527 |     expect(t.ids.length).toBeGreaterThan(0)
  1528 |     if (!rounds) expect(t.ids.length).toBeLessThan(3)
  1529 |     expect(t.ids).toEqual(rest.slice(0, t.ids.length))
  1530 |     expect(t.summary.length).toBeLessThanOrEqual(200)
  1531 |     for (const id of t.ids) expect(t.summary).toContain(places[ids.indexOf(id)]!)
  1532 |     expect(consent(t)).toBe(0)
  1533 |     paths.push(...(asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).map((r) => r.path!))
  1534 |     rest = rest.slice(t.ids.length)
  1535 |   }
  1536 |   expect(paths).toEqual(places.map((p) => `${p}\\plik.txt`))
  1537 | })
  1538 | 
  1539 | test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  1540 |   const dir = shared('Zadania')
  1541 |   for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  1542 |   for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  1543 |   const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  1544 |   ps([
  1545 |     task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
  1546 |     task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
  1547 |     task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  1548 |   ].join('\n'))
  1549 |   try {
  1550 |     const from = Date.now()
  1551 |     for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
  1552 |       const r = await attempt(`${dir}\\${path}`)
  1553 |       expect(r, path).toMatchObject({ code: 'odmowa' })
  1554 |       expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
  1555 |       expect(existsSync(`${dir}\\${path}`), path).toBe(true)
  1556 |     }
  1557 |     say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
  1558 |     // No consent of Windows is asked for it either.
  1559 |     const [m] = await measure(`${dir}\\Dostawca`)
  1560 |     expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
  1561 |     await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  1562 |   } finally {
  1563 |     ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  1564 |   }
  1565 | })
  1566 | 
  1567 | test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  1568 |   const dir = fresh('Podstawiony')
  1569 |   const entry = `${HOLD}\\${'a1'.repeat(16)}`
  1570 |   expect(existsSync(HOLD)).toBe(false)
  1571 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  1572 |   const before = await page()
  1573 |   expect(before.total).toBe(0)
  1574 |   expect(before.gaps.join('\n')).toContain(HOLD)
  1575 |   // A look changes nothing.
  1576 |   expect(strange()).toEqual([])
  1577 |   expect(uninstall()).toBe(0)
  1578 |   expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  1579 |   await ready()
  1580 | 
  1581 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  1582 |   expect(r!.error).toBeUndefined()
  1583 |   const [aside] = strange()
  1584 |   expect(strange()).toHaveLength(1)
  1585 |   expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  1586 |   const after = await page()
  1587 |   expect(after.items.map((i) => i.id)).toEqual([r!.id])
  1588 |   expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  1589 |   expect(uninstall()).toBe(19)
  1590 |   await back(r!.id!)
  1591 |   // What is ours is out of it, and what is not does not keep the helper here.
  1592 |   expect(uninstall()).toBe(0)
  1593 |   rmSync(DRIVE + aside!, { recursive: true })
  1594 | })
  1595 | 
  1596 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  1597 |   const dir = fresh('Obce')
  1598 |   const target = fresh('Cel')
  1599 |   file(`${target}\\cenne.txt`, 'cenne')
  1600 |   for (const [what, make] of [
  1601 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
```