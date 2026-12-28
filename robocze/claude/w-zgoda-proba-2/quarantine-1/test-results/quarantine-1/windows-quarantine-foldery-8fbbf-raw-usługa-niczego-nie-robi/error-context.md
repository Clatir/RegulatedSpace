# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi
- Location: tests\windows\quarantine.spec.ts:1272:1

# Error details

```
Error: C:\ProgramData\RegulatedSpace Test\scans

expect(received).toThrow(expected)

Expected pattern: /EPERM|EBUSY|EACCES/

Received function did not throw
```

# Test source

```ts
  1177 | }
  1178 | 
  1179 | test('rzecz administratora: bez zgody Windowsa zwykły program jej nie zabierze, ze zgodą tylko tę i tylko raz', async () => {
  1180 |   const dir = shared('Wspolne')
  1181 |   const vendor = `${dir}\\Dostawca`
  1182 |   mkdirSync(vendor)
  1183 |   file(`${vendor}\\aktualizacja.exe`, 9000)
  1184 |   file(`${vendor}\\dane.txt`, 'dane')
  1185 |   expect(psAs(owner, `Rename-Item '${vendor}' 'Zabrany'; Say 'zmieniona'`)).toMatch(/^BŁĄD/)
  1186 |   const [m] = await measure(vendor)
  1187 |   const items = [exact(m!)]
  1188 |   const refusal = { path: vendor, code: 'uprawnienia', error: 'To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.' }
  1189 |   expect(ownerPuts(items)).toEqual([refusal])
  1190 |   expect(readdirSync(vendor).sort()).toEqual(['aktualizacja.exe', 'dane.txt'])
  1191 |   expect(existsSync(HOLD)).toBe(false)
  1192 | 
  1193 |   // His own needs no consent: made by him in the same folder, or by an administrator in a folder of his.
  1194 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${dir}\\Moj') | Out-Null; [IO.File]::WriteAllText('${dir}\\Moj\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1195 |   ps(`icacls '${dir}\\Moj' /inheritance:r /grant '*${owner.sid}:F' '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null`)
  1196 |   const theirs = file(`${dir}\\Moj\\administratora.txt`, 'x')
  1197 |   ps(`icacls '${theirs}' /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null`)
  1198 |   const own = (await measure(theirs, `${dir}\\Moj`)).map(exact)
  1199 |   const [first] = ownerPuts(own.slice(0, 1))
  1200 |   expect(first!.error).toBeUndefined()
  1201 |   await back(first!.id!)
  1202 |   const [second] = ownerPuts([exact((await measure(`${dir}\\Moj`))[0]!)])
  1203 |   expect(second!.error).toBeUndefined()
  1204 |   await back(second!.id!)
  1205 | 
  1206 |   const allow = (what = items): Line & TicketLine => asOwner('q.allow', { items: what, reason: 'Test', keep: [] }) as Line & TicketLine
  1207 |   const put = (id: string): Line => asOwner('q.put', { ticketId: id })
  1208 |   const t = allow()
  1209 |   expect(t).toMatchObject({ ok: true, files: 2, bytes: m!.bytes })
  1210 |   expect(t.paths).toEqual([vendor])
  1211 |   expect(t.summary).toBe(`Do kwarantanny: 2\u00a0pliki, ${(m!.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB: ${vendor}`)
  1212 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1213 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1214 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1215 |   const t2 = allow()
  1216 |   expect(consent(t2)).toBe(0)
  1217 |   expect(existsSync(vendor)).toBe(true)
  1218 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1219 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1220 |   // Consented to for one account of Windows, asked for by another one.
  1221 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1222 |   expect(existsSync(consentOf(t2))).toBe(false)
  1223 | 
  1224 |   const late = allow()
  1225 |   expect(consent(late)).toBe(0)
  1226 |   aged(late)
  1227 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1228 | 
  1229 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1230 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1231 |     const f = allow()
  1232 |     expect(consent(f)).toBe(0)
  1233 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1234 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1235 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1236 |   }
  1237 |   // The ticket of the service itself under the name of a consent: its owner and rights are all right, but nobody has agreed.
  1238 |   const unasked = allow()
  1239 |   renameSync(`${TEST.data}\\tickets\\${unasked.ticketId}.json`, consentOf(unasked))
  1240 |   expect(put(unasked.ticketId)).toMatchObject({ ok: false, code: 'odmowa' })
  1241 |   expect(readdirSync(vendor).length).toBeGreaterThan(0)
  1242 |   const other = allow()
  1243 |   expect(consent(other)).toBe(0)
  1244 |   const name = 'e'.repeat(32)
  1245 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1246 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1247 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1248 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1249 | 
  1250 |   // Changed after the consent: what was consented to is not there any more.
  1251 |   const stale = allow()
  1252 |   expect(consent(stale)).toBe(0)
  1253 |   file(`${vendor}\\dane.txt`, 'DANE')
  1254 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1255 |   expect(readdirSync(vendor)).toHaveLength(2)
  1256 |   // Nor is a consent asked for something that would be refused anyway.
  1257 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1258 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1259 |   expect(held()).toEqual([])
  1260 | 
  1261 |   const last = allow([exact((await measure(vendor))[0]!)])
  1262 |   expect(consent(last)).toBe(0)
  1263 |   const [gone] = put(last.ticketId).results as PutResult[]
  1264 |   expect(gone!.error).toBeUndefined()
  1265 |   expect(existsSync(vendor)).toBe(false)
  1266 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1267 |   await back(gone!.id!)
  1268 |   expect(readdirSync(vendor)).toHaveLength(2)
  1269 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1270 | })
  1271 | 
  1272 | test('foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi', async () => {
  1273 |   const dir = fresh('Podmiana folderu')
  1274 |   const [moved] = await put(file(`${dir}\\a.txt`))
  1275 |   const id = moved!.id!
  1276 |   for (const f of ['scans', 'tickets', 'journal', 'seals', 'log'].map((n) => `${TEST.data}\\${n}`).concat(TEST.data)) {
> 1277 |     expect(() => renameSync(f, `${f}-obok`), f).toThrow(/EPERM|EBUSY|EACCES/)
       |                                                 ^ Error: C:\ProgramData\RegulatedSpace Test\scans
  1278 |     expect(existsSync(f), f).toBe(true)
  1279 |   }
  1280 |   const refused = { ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown }
  1281 |   for (const f of ['seals', 'tickets', 'journal'].map((n) => `${TEST.data}\\${n}`)) {
  1282 |     // „Kontynuuj” in the Explorer while the program is open.
  1283 |     ps(`icacls '${f}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  1284 |     try {
  1285 |       expect(await pipe.ask('q.restore', { ids: [id] }, LONG), f).toMatchObject(refused)
  1286 |       expect(await pipe.ask('q.list', { offset: 0 }, LONG), f).toMatchObject(refused)
  1287 |     } finally {
  1288 |       ps(`icacls '${f}' /remove '*${owner.sid}' /T | Out-Null`)
  1289 |     }
  1290 |     expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  1291 |   }
  1292 |   await back(id)
  1293 |   expect(readdirSync(dir)).toEqual(['a.txt'])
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
```