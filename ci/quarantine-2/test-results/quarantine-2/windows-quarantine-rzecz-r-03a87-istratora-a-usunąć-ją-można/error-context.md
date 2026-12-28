# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można
- Location: tests\windows\quarantine.spec.ts:1349:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 11
```

# Test source

```ts
  1257 | })
  1258 | 
  1259 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1260 |   const dir = programFiles('Programy admina')
  1261 |   const app = `${dir}\\Stary program`
  1262 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1263 |   file(`${app}\\dane\\a.txt`, 'a')
  1264 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1265 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1266 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1267 |   const ids = await taken(`${app}\\dane`, loose)
  1268 |   const [data, text] = ids as [string, string]
  1269 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1270 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1271 |   // The folder it lay in is gone as well.
  1272 |   rmSync(app, { recursive: true })
  1273 |   const allow = (what = ids): Back => {
  1274 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1275 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1276 |     return t
  1277 |   }
  1278 |   const consented = (what = ids): Back => {
  1279 |     const t = allow(what)
  1280 |     expect(consent(t)).toBe(0)
  1281 |     return t
  1282 |   }
  1283 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1284 |   const nothing = (): void => {
  1285 |     expect(readdirSync(dir)).toEqual([])
  1286 |     expect(held().sort()).toEqual([...ids].sort())
  1287 |   }
  1288 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1289 |   nothing()
  1290 | 
  1291 |   const first = allow()
  1292 |   expect(first).toMatchObject({ ids, files: 3 })
  1293 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1294 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1295 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1296 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1297 |   const second = consented()
  1298 |   nothing()
  1299 |   // For one account of Windows, asked for by another one.
  1300 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1301 |   expect(existsSync(consentOf(second))).toBe(false)
  1302 |   const late = consented()
  1303 |   writeFileSync(consentOf(late), readFileSync(consentOf(late), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  1304 |   expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1305 |   // A consent to put back takes nothing, and the other way round.
  1306 |   const turned = consented()
  1307 |   expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  1308 |   expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  1309 |   for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  1310 |   nothing()
  1311 | 
  1312 |   const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  1313 |   // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  1314 |   const occupied = consented([text])
  1315 |   file(loose, 'nowy')
  1316 |   changed(answer(occupied), text)
  1317 |   expect(readdirSync(dir)).toEqual(['luzem.txt'])
  1318 |   expect(readFileSync(loose, 'utf8')).toBe('nowy')
  1319 |   const beside = allow([text])
  1320 |   expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  1321 |   rmSync(loose)
  1322 | 
  1323 |   // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  1324 |   const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  1325 |   const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  1326 |   await new Promise((go, fail) => {
  1327 |     holder.stdout!.once('data', go)
  1328 |     holder.once('exit', () => fail(new Error('uchwyt')))
  1329 |   })
  1330 |   const open = consented([text])
  1331 |   const [busy] = answer(open).results as RestoreResult[]
  1332 |   const ended = new Promise((go) => holder.once('exit', go))
  1333 |   holder.kill()
  1334 |   await ended
  1335 |   expect(busy).toMatchObject({ id: text, code: 'uzywane' })
  1336 |   nothing()
  1337 | 
  1338 |   const last = consented()
  1339 |   expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  1340 |   expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  1341 |   expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  1342 |   expect(readFileSync(loose, 'utf8')).toBe('luzem')
  1343 |   expect(existsSync(HOLD)).toBe(false)
  1344 |   expect(seals()).toEqual([])
  1345 |   expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  1346 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1347 | })
  1348 | 
  1349 | test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  1350 |   const dir = programFiles('Po zgodzie')
  1351 |   const app = `${dir}\\Program`
  1352 |   mkdirSync(`${app}\\sub`, { recursive: true })
  1353 |   file(`${app}\\sub\\a.dll`, 'a')
  1354 |   const other = file(`${dir}\\luzem.txt`, 'luzem')
  1355 |   const ids = await taken(app, other)
  1356 |   const t = asOwner('q.allowBack', { ids }) as Back
> 1357 |   expect(consent(t)).toBe(0)
       |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  1358 |   writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  1359 |   const meta = `${HOLD}\\${ids[1]}\\meta.json`
  1360 |   writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  1361 |   expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  1362 |   expect(readdirSync(dir)).toEqual([])
  1363 |   expect(purge(await ticket(...ids))).toBe(0)
  1364 |   expect(await page()).toMatchObject({ total: 0, gaps: [] })
  1365 |   expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
  1366 | })
  1367 | 
  1368 | // ------------------------------------------------------------------ what comes back to a place of an administrator
  1369 | 
  1370 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1371 | const dates = (path: string, work: string): void => void ps(`
  1372 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1373 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1374 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1375 |   ${work}
  1376 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1377 | 
  1378 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1379 |   const dir = programFiles('Miejsce administratora')
  1380 |   const target = fresh('Folder konta')
  1381 |   const program = (name: string): string => {
  1382 |     const app = `${dir}\\${name}`
  1383 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1384 |     file(`${app}\\program.exe`, 'program')
  1385 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1386 |     return app
  1387 |   }
  1388 |   const lone = (name: string): string => {
  1389 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1390 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1391 |   }
  1392 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1393 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1394 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1395 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1396 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1397 |   }
  1398 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1399 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1400 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1401 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1402 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1403 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1404 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1405 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1406 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1407 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1408 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1409 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1410 |   ]
  1411 |   const ids = await taken(...cases.map(([, path]) => path))
  1412 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1413 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1414 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1415 |     if (spoil) spoil(entry)
  1416 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1417 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1418 |     const beside = readdirSync(above)
  1419 |     const r = returned(id)
  1420 |     if (!spoil) {
  1421 |       expect.soft(r, what).toEqual({ id, path })
  1422 |       continue
  1423 |     }
  1424 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1425 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1426 |     expect.soft(held(), what).toContain(id)
  1427 |   }
  1428 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1429 | })
  1430 | 
  1431 | const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1432 | 
  1433 | test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  1434 |   const dir = programFiles('Podrobiona pieczęć')
  1435 |   const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  1436 |   // The account can make the mark itself: it is no secret.
  1437 |   expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  1438 |   const [id, other] = (await taken(path, second)) as [string, string]
  1439 |   const seals = `${TEST.data}\\seals`
  1440 |   const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  1441 |   const genuine = readFileSync(seal, 'utf8')
  1442 |   enter(entry)
  1443 |   expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  1444 |   ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  1445 |   const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  1446 |   const write = (text: string): void => {
  1447 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
  1448 |     expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
  1449 |     ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  1450 |   }
  1451 |   const refused = (what: string): void => {
  1452 |     expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
  1453 |     expect.soft(readdirSync(dir), what).toEqual([])
  1454 |   }
  1455 |   write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  1456 |   refused('nowy znacznik')
  1457 |   write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
```