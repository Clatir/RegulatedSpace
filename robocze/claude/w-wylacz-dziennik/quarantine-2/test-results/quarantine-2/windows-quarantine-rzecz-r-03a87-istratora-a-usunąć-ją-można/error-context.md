# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można
- Location: tests\windows\quarantine.spec.ts:1366:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1274 | })
  1275 | 
  1276 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1277 |   const dir = programFiles('Programy admina')
  1278 |   const app = `${dir}\\Stary program`
  1279 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1280 |   file(`${app}\\dane\\a.txt`, 'a')
  1281 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1282 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1283 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1284 |   const ids = await taken(`${app}\\dane`, loose)
  1285 |   const [data, text] = ids as [string, string]
  1286 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1287 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1288 |   // The folder it lay in is gone as well.
  1289 |   rmSync(app, { recursive: true })
  1290 |   const allow = (what = ids): Back => {
  1291 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1292 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1293 |     return t
  1294 |   }
  1295 |   const consented = (what = ids): Back => {
  1296 |     const t = allow(what)
  1297 |     expect(consent(t)).toBe(0)
  1298 |     return t
  1299 |   }
  1300 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1301 |   const nothing = (): void => {
  1302 |     expect(readdirSync(dir)).toEqual([])
  1303 |     expect(held().sort()).toEqual([...ids].sort())
  1304 |   }
  1305 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1306 |   nothing()
  1307 | 
  1308 |   const first = allow()
  1309 |   expect(first).toMatchObject({ ids, files: 3 })
  1310 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1311 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1312 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1313 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1314 |   const second = consented()
  1315 |   nothing()
  1316 |   // For one account of Windows, asked for by another one.
  1317 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1318 |   expect(existsSync(consentOf(second))).toBe(false)
  1319 |   const late = consented()
  1320 |   writeFileSync(consentOf(late), readFileSync(consentOf(late), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  1321 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1322 |   // A consent to put back takes nothing, and the other way round.
  1323 |   const turned = consented()
  1324 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1325 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1326 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1327 |   nothing()
  1328 | 
  1329 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1330 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1331 |   const occupied = consented([text])
  1332 |   file(loose, 'nowy')
  1333 |   changed(answer(occupied), text)
  1334 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1335 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1336 |   const beside = allow([text])
  1337 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1338 |   rmSync(loose)
  1339 | 
  1340 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1341 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1342 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1343 |   await new Promise((go, fail) => {
  1344 |     holder.stdout!.once('data', go)
  1345 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1346 |   })
  1347 |   const open = consented([text])
  1348 |   const [busy] = answer(open).results as RestoreResult[]
  1349 |   const ended = new Promise((go) => holder.once('exit', go))
  1350 |   holder.kill()
  1351 |   await ended
  1352 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1353 |   nothing()
  1354 | 
  1355 |   const last = consented()
  1356 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1357 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1358 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1359 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1360 |   expect(existsSync(HOLD)).toBe(false)
  1361 |   expect(seals()).toEqual([])
  1362 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1363 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1364 | })
  1365 | 
  1366 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1367 |   const dir = programFiles('Po zgodzie')
  1368 |   const app = `${dir}\\Program`
  1369 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1370 |   file(`${app}\\sub\\a.dll`, 'a')
  1371 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1372 |   const ids = await taken(app, other)
  1373 |   const t = asOwner('q.allowBack', { ids }) as Back
> 1374 |   expect(consent(t)).toBe(0)
       |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  1375 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1376 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1377 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1378 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1379 |   expect(readdirSync(dir)).toEqual([])
  1380 |   expect(purge(await ticket(...ids))).toBe(0)
  1381 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1382 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1383 | })
  1384 | 
  1385 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1386 | 
  1387 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1388 | const dates = (path: string, work: string): void => void ps(`
  1389 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1390 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1391 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1392 |   ${work}
  1393 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1394 | 
  1395 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1396 |   const dir = programFiles('Miejsce administratora')
  1397 |   const target = fresh('Folder konta')
  1398 |   const program = (name: string): string => {
  1399 |     const app = `${dir}\\${name}`
  1400 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1401 |     file(`${app}\\program.exe`, 'program')
  1402 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1403 |     return app
  1404 |   }
  1405 |   const lone = (name: string): string => {
  1406 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1407 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1408 |   }
  1409 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1410 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1411 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1412 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1413 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1414 |   }
  1415 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1416 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1417 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1418 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1419 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1420 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1421 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1422 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1423 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1424 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1425 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1426 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1427 |   ]
  1428 |   const ids = await taken(...cases.map(([, path]) => path))
  1429 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1430 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1431 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1432 |     if (spoil) spoil(entry)
  1433 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1434 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1435 |     const beside = readdirSync(above)
  1436 |     const r = returned(id)
  1437 |     if (!spoil) {
  1438 |       expect.soft(r, what).toEqual({ id, path })
  1439 |       continue
  1440 |     }
  1441 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1442 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1443 |     expect.soft(held(), what).toContain(id)
  1444 |   }
  1445 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1446 | })
  1447 | 
  1448 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1449 | 
  1450 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1451 |   const dir = programFiles('Podrobiona pieczęć')
  1452 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1453 |   // The account can make the mark itself: it is no secret.
  1454 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1455 |   const [id, other] = (await taken(path, second)) as [string, string]
  1456 |   const seals = `${TEST.data}\\seals`
  1457 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1458 |   const genuine = readFileSync(seal, 'utf8')
  1459 |   enter(entry)
  1460 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1461 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1462 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1463 |   const write = (text: string): void => {
  1464 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1465 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1466 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1467 |   }
  1468 |   const refused = (what: string): void => {
  1469 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1470 |     expect.soft(readdirSync(dir), what).toEqual([])
  1471 |   }
  1472 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1473 |   refused('nowy znacznik')
  1474 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
```