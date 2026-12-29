# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz
- Location: tests\windows\quarantine.spec.ts:1313:1

# Error details

```
Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  1229 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1230 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1231 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1232 |   const t2 = allow()
  1233 |   expect(consent(t2)).toBe(0)
  1234 |   expect(existsSync(vendor)).toBe(true)
  1235 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1236 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1237 |   // Consented to for one account of Windows, asked for by another one.
  1238 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1239 |   expect(existsSync(consentOf(t2))).toBe(false)
  1240 | 
  1241 |   const late = allow()
  1242 |   expect(consent(late)).toBe(0)
  1243 |   aged(late)
  1244 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1245 | 
  1246 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1247 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1248 |     const f = allow()
  1249 |     expect(consent(f)).toBe(0)
  1250 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1251 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1252 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1253 |   }
  1254 |   // The ticket of the service itself under the name of a consent: its owner and rights are all right, but nobody has agreed.
  1255 |   const unasked = allow()
  1256 |   renameSync(`${TEST.data}\\tickets\\${unasked.ticketId}.json`, consentOf(unasked))
  1257 |   expect(put(unasked.ticketId)).toMatchObject({ ok: false, code: 'odmowa' })
  1258 |   expect(readdirSync(vendor).length).toBeGreaterThan(0)
  1259 |   const other = allow()
  1260 |   expect(consent(other)).toBe(0)
  1261 |   const name = 'e'.repeat(32)
  1262 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1263 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1264 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1265 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1266 | 
  1267 |   // Changed after the consent: what was consented to is not there any more.
  1268 |   const stale = allow()
  1269 |   expect(consent(stale)).toBe(0)
  1270 |   file(`${vendor}\\dane.txt`, 'DANE')
  1271 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1272 |   expect(readdirSync(vendor)).toHaveLength(2)
  1273 |   // Nor is a consent asked for something that would be refused anyway.
  1274 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1275 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1276 |   expect(held()).toEqual([])
  1277 | 
  1278 |   const last = allow([exact((await measure(vendor))[0]!)])
  1279 |   expect(consent(last)).toBe(0)
  1280 |   const [gone] = put(last.ticketId).results as PutResult[]
  1281 |   expect(gone!.error).toBeUndefined()
  1282 |   expect(existsSync(vendor)).toBe(false)
  1283 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1284 |   await back(gone!.id!)
  1285 |   expect(readdirSync(vendor)).toHaveLength(2)
  1286 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1287 | })
  1288 | 
  1289 | test('foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi', async () => {
  1290 |   const dir = fresh('Podmiana folderu')
  1291 |   const [moved] = await put(file(`${dir}\\a.txt`))
  1292 |   const id = moved!.id!
  1293 |   for (const f of ['scans', 'tickets', 'journal', 'seals', 'log'].map((n) => `${TEST.data}\\${n}`).concat(TEST.data)) {
  1294 |     expect(() => renameSync(f, `${f}-obok`), f).toThrow(/EPERM|EBUSY|EACCES/)
  1295 |     expect(existsSync(f), f).toBe(true)
  1296 |   }
  1297 |   const refused = { ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown }
  1298 |   for (const f of ['seals', 'tickets', 'journal'].map((n) => `${TEST.data}\\${n}`)) {
  1299 |     // „Kontynuuj” in the Explorer while the program is open.
  1300 |     ps(`icacls '${f}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  1301 |     try {
  1302 |       expect(await pipe.ask('q.restore', { ids: [id] }, LONG), f).toMatchObject(refused)
  1303 |       expect(await pipe.ask('q.list', { offset: 0 }, LONG), f).toMatchObject(refused)
  1304 |     } finally {
  1305 |       ps(`icacls '${f}' /remove '*${owner.sid}' /T | Out-Null`)
  1306 |     }
  1307 |     expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  1308 |   }
  1309 |   await back(id)
  1310 |   expect(readdirSync(dir)).toEqual(['a.txt'])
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
> 1329 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
       |                                  ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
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
  1411 |   expect(consent(t)).toBe(0)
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
```