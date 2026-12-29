# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można
- Location: tests\windows\quarantine.spec.ts:1403:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1311 | })
  1312 | 
  1313 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1314 |   const dir = programFiles('Programy admina')
  1315 |   const app = `${dir}\\Stary program`
  1316 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1317 |   file(`${app}\\dane\\a.txt`, 'a')
  1318 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1319 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1320 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1321 |   const ids = await taken(`${app}\\dane`, loose)
  1322 |   const [data, text] = ids as [string, string]
  1323 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1324 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1325 |   // The folder it lay in is gone as well.
  1326 |   rmSync(app, { recursive: true })
  1327 |   const allow = (what = ids): Back => {
  1328 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1329 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1330 |     return t
  1331 |   }
  1332 |   const consented = (what = ids): Back => {
  1333 |     const t = allow(what)
  1334 |     expect(consent(t)).toBe(0)
  1335 |     return t
  1336 |   }
  1337 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1338 |   const nothing = (): void => {
  1339 |     expect(readdirSync(dir)).toEqual([])
  1340 |     expect(held().sort()).toEqual([...ids].sort())
  1341 |   }
  1342 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1343 |   nothing()
  1344 | 
  1345 |   const first = allow()
  1346 |   expect(first).toMatchObject({ ids, files: 3 })
  1347 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1348 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1349 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1350 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1351 |   const second = consented()
  1352 |   nothing()
  1353 |   // For one account of Windows, asked for by another one.
  1354 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1355 |   expect(existsSync(consentOf(second))).toBe(false)
  1356 |   const late = consented()
  1357 |   aged(late)
  1358 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1359 |   // A consent to put back takes nothing, and the other way round.
  1360 |   const turned = consented()
  1361 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1362 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1363 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1364 |   nothing()
  1365 | 
  1366 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1367 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1368 |   const occupied = consented([text])
  1369 |   file(loose, 'nowy')
  1370 |   changed(answer(occupied), text)
  1371 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1372 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1373 |   const beside = allow([text])
  1374 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1375 |   rmSync(loose)
  1376 | 
  1377 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1378 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1379 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1380 |   await new Promise((go, fail) => {
  1381 |     holder.stdout!.once('data', go)
  1382 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1383 |   })
  1384 |   const open = consented([text])
  1385 |   const [busy] = answer(open).results as RestoreResult[]
  1386 |   const ended = new Promise((go) => holder.once('exit', go))
  1387 |   holder.kill()
  1388 |   await ended
  1389 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1390 |   nothing()
  1391 | 
  1392 |   const last = consented()
  1393 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1394 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1395 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1396 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1397 |   expect(existsSync(HOLD)).toBe(false)
  1398 |   expect(seals()).toEqual([])
  1399 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1400 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1401 | })
  1402 | 
  1403 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1404 |   const dir = programFiles('Po zgodzie')
  1405 |   const app = `${dir}\\Program`
  1406 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1407 |   file(`${app}\\sub\\a.dll`, 'a')
  1408 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1409 |   const ids = await taken(app, other)
  1410 |   const t = asOwner('q.allowBack', { ids }) as Back
> 1411 |   expect(consent(t)).toBe(0)
       |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  1412 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1413 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1414 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1415 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1416 |   expect(readdirSync(dir)).toEqual([])
  1417 |   expect(purge(await ticket(...ids))).toBe(0)
  1418 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1419 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1420 | })
  1421 | 
  1422 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1423 | 
  1424 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1425 | const dates = (path: string, work: string): void => void ps(`
  1426 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1427 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1428 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1429 |   ${work}
  1430 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1431 | 
  1432 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1433 |   const dir = programFiles('Miejsce administratora')
  1434 |   const target = fresh('Folder konta')
  1435 |   const program = (name: string): string => {
  1436 |     const app = `${dir}\\${name}`
  1437 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1438 |     file(`${app}\\program.exe`, 'program')
  1439 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1440 |     return app
  1441 |   }
  1442 |   const lone = (name: string): string => {
  1443 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1444 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1445 |   }
  1446 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1447 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1448 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1449 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1450 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1451 |   }
  1452 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1453 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1454 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1455 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1456 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1457 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1458 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1459 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1460 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1461 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1462 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1463 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1464 |   ]
  1465 |   const ids = await taken(...cases.map(([, path]) => path))
  1466 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1467 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1468 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1469 |     if (spoil) spoil(entry)
  1470 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1471 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1472 |     const beside = readdirSync(above)
  1473 |     const r = returned(id)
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
```