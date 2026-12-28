# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można
- Location: tests\windows\quarantine.spec.ts:1386:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1294 | })
  1295 | 
  1296 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1297 |   const dir = programFiles('Programy admina')
  1298 |   const app = `${dir}\\Stary program`
  1299 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1300 |   file(`${app}\\dane\\a.txt`, 'a')
  1301 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1302 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1303 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1304 |   const ids = await taken(`${app}\\dane`, loose)
  1305 |   const [data, text] = ids as [string, string]
  1306 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1307 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1308 |   // The folder it lay in is gone as well.
  1309 |   rmSync(app, { recursive: true })
  1310 |   const allow = (what = ids): Back => {
  1311 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1312 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1313 |     return t
  1314 |   }
  1315 |   const consented = (what = ids): Back => {
  1316 |     const t = allow(what)
  1317 |     expect(consent(t)).toBe(0)
  1318 |     return t
  1319 |   }
  1320 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1321 |   const nothing = (): void => {
  1322 |     expect(readdirSync(dir)).toEqual([])
  1323 |     expect(held().sort()).toEqual([...ids].sort())
  1324 |   }
  1325 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1326 |   nothing()
  1327 | 
  1328 |   const first = allow()
  1329 |   expect(first).toMatchObject({ ids, files: 3 })
  1330 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1331 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1332 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1333 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1334 |   const second = consented()
  1335 |   nothing()
  1336 |   // For one account of Windows, asked for by another one.
  1337 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1338 |   expect(existsSync(consentOf(second))).toBe(false)
  1339 |   const late = consented()
  1340 |   aged(late)
  1341 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1342 |   // A consent to put back takes nothing, and the other way round.
  1343 |   const turned = consented()
  1344 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1345 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1346 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1347 |   nothing()
  1348 | 
  1349 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1350 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1351 |   const occupied = consented([text])
  1352 |   file(loose, 'nowy')
  1353 |   changed(answer(occupied), text)
  1354 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1355 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1356 |   const beside = allow([text])
  1357 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1358 |   rmSync(loose)
  1359 | 
  1360 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1361 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1362 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1363 |   await new Promise((go, fail) => {
  1364 |     holder.stdout!.once('data', go)
  1365 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1366 |   })
  1367 |   const open = consented([text])
  1368 |   const [busy] = answer(open).results as RestoreResult[]
  1369 |   const ended = new Promise((go) => holder.once('exit', go))
  1370 |   holder.kill()
  1371 |   await ended
  1372 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1373 |   nothing()
  1374 | 
  1375 |   const last = consented()
  1376 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1377 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1378 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1379 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1380 |   expect(existsSync(HOLD)).toBe(false)
  1381 |   expect(seals()).toEqual([])
  1382 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1383 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1384 | })
  1385 | 
  1386 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1387 |   const dir = programFiles('Po zgodzie')
  1388 |   const app = `${dir}\\Program`
  1389 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1390 |   file(`${app}\\sub\\a.dll`, 'a')
  1391 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1392 |   const ids = await taken(app, other)
  1393 |   const t = asOwner('q.allowBack', { ids }) as Back
> 1394 |   expect(consent(t)).toBe(0)
       |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  1395 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1396 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1397 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1398 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1399 |   expect(readdirSync(dir)).toEqual([])
  1400 |   expect(purge(await ticket(...ids))).toBe(0)
  1401 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1402 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1403 | })
  1404 | 
  1405 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1406 | 
  1407 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1408 | const dates = (path: string, work: string): void => void ps(`
  1409 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1410 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1411 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1412 |   ${work}
  1413 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1414 | 
  1415 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1416 |   const dir = programFiles('Miejsce administratora')
  1417 |   const target = fresh('Folder konta')
  1418 |   const program = (name: string): string => {
  1419 |     const app = `${dir}\\${name}`
  1420 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1421 |     file(`${app}\\program.exe`, 'program')
  1422 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1423 |     return app
  1424 |   }
  1425 |   const lone = (name: string): string => {
  1426 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1427 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1428 |   }
  1429 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1430 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1431 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1432 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1433 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1434 |   }
  1435 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1436 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1437 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1438 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1439 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1440 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1441 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1442 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1443 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1444 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1445 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1446 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1447 |   ]
  1448 |   const ids = await taken(...cases.map(([, path]) => path))
  1449 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1450 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1451 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1452 |     if (spoil) spoil(entry)
  1453 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1454 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1455 |     const beside = readdirSync(above)
  1456 |     const r = returned(id)
  1457 |     if (!spoil) {
  1458 |       expect.soft(r, what).toEqual({ id, path })
  1459 |       continue
  1460 |     }
  1461 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1462 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1463 |     expect.soft(held(), what).toContain(id)
  1464 |   }
  1465 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1466 | })
  1467 | 
  1468 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1469 | 
  1470 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1471 |   const dir = programFiles('Podrobiona pieczęć')
  1472 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1473 |   // The account can make the mark itself: it is no secret.
  1474 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1475 |   const [id, other] = (await taken(path, second)) as [string, string]
  1476 |   const seals = `${TEST.data}\\seals`
  1477 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1478 |   const genuine = readFileSync(seal, 'utf8')
  1479 |   enter(entry)
  1480 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1481 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1482 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1483 |   const write = (text: string): void => {
  1484 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1485 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1486 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1487 |   }
  1488 |   const refused = (what: string): void => {
  1489 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1490 |     expect.soft(readdirSync(dir), what).toEqual([])
  1491 |   }
  1492 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1493 |   refused('nowy znacznik')
  1494 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
```