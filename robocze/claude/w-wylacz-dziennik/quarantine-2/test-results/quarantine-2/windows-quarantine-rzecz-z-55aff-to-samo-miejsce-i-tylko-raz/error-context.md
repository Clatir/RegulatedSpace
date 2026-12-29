# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz
- Location: tests\windows\quarantine.spec.ts:1276:1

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
  1192 |   file(`${vendor}\\aktualizacja.exe`, 9000)
  1193 |   file(`${vendor}\\dane.txt`, 'dane')
  1194 |   expect(psAs(owner, `Rename-Item '${vendor}' 'Zabrany'; Say 'zmieniona'`)).toMatch(/^BŁĄD/)
  1195 |   const [m] = await measure(vendor)
  1196 |   const items = [exact(m!)]
  1197 |   const refusal = { path: vendor, code: 'uprawnienia', error: 'To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.' }
  1198 |   expect(ownerPuts(items)).toEqual([refusal])
  1199 |   expect(readdirSync(vendor).sort()).toEqual(['aktualizacja.exe', 'dane.txt'])
  1200 |   expect(existsSync(HOLD)).toBe(false)
  1201 | 
  1202 |   // His own needs no consent: made by him in the same folder, or by an administrator in a folder of his.
  1203 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${dir}\\Moj') | Out-Null; [IO.File]::WriteAllText('${dir}\\Moj\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1204 |   ps(`icacls '${dir}\\Moj' /inheritance:r /grant '*${owner.sid}:F' '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null`)
  1205 |   const theirs = file(`${dir}\\Moj\\administratora.txt`, 'x')
  1206 |   ps(`icacls '${theirs}' /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null`)
  1207 |   const own = (await measure(theirs, `${dir}\\Moj`)).map(exact)
  1208 |   const [first] = ownerPuts(own.slice(0, 1))
  1209 |   expect(first!.error).toBeUndefined()
  1210 |   await back(first!.id!)
  1211 |   const [second] = ownerPuts([exact((await measure(`${dir}\\Moj`))[0]!)])
  1212 |   expect(second!.error).toBeUndefined()
  1213 |   await back(second!.id!)
  1214 | 
  1215 |   const allow = (what = items): Line & TicketLine => asOwner('q.allow', { items: what, reason: 'Test', keep: [] }) as Line & TicketLine
  1216 |   const put = (id: string): Line => asOwner('q.put', { ticketId: id })
  1217 |   const t = allow()
  1218 |   expect(t).toMatchObject({ ok: true, files: 2, bytes: m!.bytes })
  1219 |   expect(t.paths).toEqual([vendor])
  1220 |   expect(t.summary).toBe(`Do kwarantanny: 2\u00a0pliki, ${(m!.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB: ${vendor}`)
  1221 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1222 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1223 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1224 |   const t2 = allow()
  1225 |   expect(consent(t2)).toBe(0)
  1226 |   expect(existsSync(vendor)).toBe(true)
  1227 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1228 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1229 |   // Consented to for one account of Windows, asked for by another one.
  1230 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1231 |   expect(existsSync(consentOf(t2))).toBe(false)
  1232 | 
  1233 |   const late = allow()
  1234 |   expect(consent(late)).toBe(0)
  1235 |   writeFileSync(consentOf(late), readFileSync(consentOf(late), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  1236 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1237 | 
  1238 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1239 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1240 |     const f = allow()
  1241 |     expect(consent(f)).toBe(0)
  1242 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1243 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1244 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1245 |   }
  1246 |   const other = allow()
  1247 |   expect(consent(other)).toBe(0)
  1248 |   const name = 'e'.repeat(32)
  1249 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1250 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1251 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1252 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1253 | 
  1254 |   // Changed after the consent: what was consented to is not there any more.
  1255 |   const stale = allow()
  1256 |   expect(consent(stale)).toBe(0)
  1257 |   file(`${vendor}\\dane.txt`, 'DANE')
  1258 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1259 |   expect(readdirSync(vendor)).toHaveLength(2)
  1260 |   // Nor is a consent asked for something that would be refused anyway.
  1261 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1262 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1263 |   expect(held()).toEqual([])
  1264 | 
  1265 |   const last = allow([exact((await measure(vendor))[0]!)])
  1266 |   expect(consent(last)).toBe(0)
  1267 |   const [gone] = put(last.ticketId).results as PutResult[]
  1268 |   expect(gone!.error).toBeUndefined()
  1269 |   expect(existsSync(vendor)).toBe(false)
  1270 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1271 |   await back(gone!.id!)
  1272 |   expect(readdirSync(vendor)).toHaveLength(2)
  1273 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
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
> 1292 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
       |                                  ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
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
  1374 |   expect(consent(t)).toBe(0)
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
```