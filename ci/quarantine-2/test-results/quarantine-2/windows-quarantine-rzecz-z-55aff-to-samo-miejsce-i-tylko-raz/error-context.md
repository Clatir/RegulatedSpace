# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz
- Location: tests\windows\quarantine.spec.ts:1259:1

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
  1175 |   file(`${vendor}\\aktualizacja.exe`, 9000)
  1176 |   file(`${vendor}\\dane.txt`, 'dane')
  1177 |   expect(psAs(owner, `Rename-Item '${vendor}' 'Zabrany'; Say 'zmieniona'`)).toMatch(/^BŁĄD/)
  1178 |   const [m] = await measure(vendor)
  1179 |   const items = [exact(m!)]
  1180 |   const refusal = { path: vendor, code: 'uprawnienia', error: 'To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.' }
  1181 |   expect(ownerPuts(items)).toEqual([refusal])
  1182 |   expect(readdirSync(vendor).sort()).toEqual(['aktualizacja.exe', 'dane.txt'])
  1183 |   expect(existsSync(HOLD)).toBe(false)
  1184 | 
  1185 |   // His own needs no consent: made by him in the same folder, or by an administrator in a folder of his.
  1186 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${dir}\\Moj') | Out-Null; [IO.File]::WriteAllText('${dir}\\Moj\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1187 |   ps(`icacls '${dir}\\Moj' /inheritance:r /grant '*${owner.sid}:F' '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null`)
  1188 |   const theirs = file(`${dir}\\Moj\\administratora.txt`, 'x')
  1189 |   ps(`icacls '${theirs}' /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null`)
  1190 |   const own = (await measure(theirs, `${dir}\\Moj`)).map(exact)
  1191 |   const [first] = ownerPuts(own.slice(0, 1))
  1192 |   expect(first!.error).toBeUndefined()
  1193 |   await back(first!.id!)
  1194 |   const [second] = ownerPuts([exact((await measure(`${dir}\\Moj`))[0]!)])
  1195 |   expect(second!.error).toBeUndefined()
  1196 |   await back(second!.id!)
  1197 | 
  1198 |   const allow = (what = items): Line & TicketLine => asOwner('q.allow', { items: what, reason: 'Test', keep: [] }) as Line & TicketLine
  1199 |   const put = (id: string): Line => asOwner('q.put', { ticketId: id })
  1200 |   const t = allow()
  1201 |   expect(t).toMatchObject({ ok: true, files: 2, bytes: m!.bytes })
  1202 |   expect(t.paths).toEqual([vendor])
  1203 |   expect(t.summary).toBe(`Do kwarantanny: 2\u00a0pliki, ${(m!.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB: ${vendor}`)
  1204 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1205 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1206 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1207 |   const t2 = allow()
  1208 |   expect(consent(t2)).toBe(0)
  1209 |   expect(existsSync(vendor)).toBe(true)
  1210 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1211 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1212 |   // Consented to for one account of Windows, asked for by another one.
  1213 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1214 |   expect(existsSync(consentOf(t2))).toBe(false)
  1215 | 
  1216 |   const late = allow()
  1217 |   expect(consent(late)).toBe(0)
  1218 |   writeFileSync(consentOf(late), readFileSync(consentOf(late), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  1219 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1220 | 
  1221 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1222 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1223 |     const f = allow()
  1224 |     expect(consent(f)).toBe(0)
  1225 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1226 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1227 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1228 |   }
  1229 |   const other = allow()
  1230 |   expect(consent(other)).toBe(0)
  1231 |   const name = 'e'.repeat(32)
  1232 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1233 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1234 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1235 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1236 | 
  1237 |   // Changed after the consent: what was consented to is not there any more.
  1238 |   const stale = allow()
  1239 |   expect(consent(stale)).toBe(0)
  1240 |   file(`${vendor}\\dane.txt`, 'DANE')
  1241 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1242 |   expect(readdirSync(vendor)).toHaveLength(2)
  1243 |   // Nor is a consent asked for something that would be refused anyway.
  1244 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1245 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1246 |   expect(held()).toEqual([])
  1247 | 
  1248 |   const last = allow([exact((await measure(vendor))[0]!)])
  1249 |   expect(consent(last)).toBe(0)
  1250 |   const [gone] = put(last.ticketId).results as PutResult[]
  1251 |   expect(gone!.error).toBeUndefined()
  1252 |   expect(existsSync(vendor)).toBe(false)
  1253 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1254 |   await back(gone!.id!)
  1255 |   expect(readdirSync(vendor)).toHaveLength(2)
  1256 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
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
> 1275 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
       |                                  ^ Error: {"re":1,"ok":false,"code":"odmowa","error":"T:\\Programy admina\\luzem.txt: Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator."}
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
  1357 |   expect(consent(t)).toBe(0)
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
```