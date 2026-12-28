# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rzecz administratora: bez zgody Windowsa zwykły program jej nie zabierze, ze zgodą tylko tę i tylko raz
- Location: tests\windows\quarantine.spec.ts:1180:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 1

  Object {
-   "code": "odmowa",
-   "ok": false,
+   "ok": true,
  }
```

# Test source

```ts
  1141 | test('dziennik, do którego nie da się pisać (pełny dysk): lista, przywracanie i usuwanie działają, a wpisy dochodzą później', async () => {
  1142 |   const dir = fresh('Pelny')
  1143 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  1144 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  1145 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${book}', 'Open', 'ReadWrite', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  1146 |   await new Promise((go) => hold.stdout!.once('data', go))
  1147 |   let ids: string[] = []
  1148 |   try {
  1149 |     const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  1150 |     ids = results.map((r) => r.id!)
  1151 |     expect(await page()).toMatchObject({ total: 3, gaps: [] })
  1152 |     await back(ids[0]!)
  1153 |     expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  1154 |     expect(purge(await ticket(ids[1]!))).toBe(0)
  1155 |     expect((await list()).map((i) => i.id)).toEqual([ids[2]])
  1156 |     await stopService(TEST)
  1157 |     await ready()
  1158 |     expect(await page()).toMatchObject({ total: 1, gaps: [] })
  1159 |   } finally {
  1160 |     hold.kill()
  1161 |     await new Promise((go) => hold.once('exit', go))
  1162 |   }
  1163 |   await list()
  1164 |   const said = (await journal()).filter((e) => e.path?.startsWith(dir)).map((e) => `${e.what} ${e.path!.slice(dir.length + 1)}`)
  1165 |   for (const line of ['przywrocenie a.txt', 'usuniecie b.txt', 'przeniesienie c.txt']) expect(said.filter((s) => s === line), line).toHaveLength(1)
  1166 |   await back(ids[2]!)
  1167 |   expect(existsSync(HOLD)).toBe(false)
  1168 | })
  1169 | 
  1170 | // ------------------------------------------------------------------ what the client itself may not move
  1171 | 
  1172 | 
  1173 | /** As ProgramData: everybody makes folders in it and nobody touches those of the others. */
  1174 | function shared(name: string): string {
  1175 |   const dir = fresh(name)
  1176 |   ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-3-0:(OI)(CI)(IO)F' '*S-1-5-32-545:(OI)(CI)RX' '*S-1-5-32-545:(CI)(WD,AD,WEA,WA)' | Out-Null`)
  1177 |   return dir
  1178 | }
  1179 | 
  1180 | test('rzecz administratora: bez zgody Windowsa zwykły program jej nie zabierze, ze zgodą tylko tę i tylko raz', async () => {
  1181 |   const dir = shared('Wspolne')
  1182 |   const vendor = `${dir}\\Dostawca`
  1183 |   mkdirSync(vendor)
  1184 |   file(`${vendor}\\aktualizacja.exe`, 9000)
  1185 |   file(`${vendor}\\dane.txt`, 'dane')
  1186 |   expect(psAs(owner, `Rename-Item '${vendor}' 'Zabrany'; Say 'zmieniona'`)).toMatch(/^BŁĄD/)
  1187 |   const [m] = await measure(vendor)
  1188 |   const items = [exact(m!)]
  1189 |   const refusal = { path: vendor, code: 'uprawnienia', error: 'To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.' }
  1190 |   expect(ownerPuts(items)).toEqual([refusal])
  1191 |   expect(readdirSync(vendor).sort()).toEqual(['aktualizacja.exe', 'dane.txt'])
  1192 |   expect(existsSync(HOLD)).toBe(false)
  1193 | 
  1194 |   // His own needs no consent: made by him in the same folder, or by an administrator in a folder of his.
  1195 |   expect(psAs(owner, `[IO.Directory]::CreateDirectory('${dir}\\Moj') | Out-Null; [IO.File]::WriteAllText('${dir}\\Moj\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  1196 |   ps(`icacls '${dir}\\Moj' /inheritance:r /grant '*${owner.sid}:F' '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null`)
  1197 |   const theirs = file(`${dir}\\Moj\\administratora.txt`, 'x')
  1198 |   ps(`icacls '${theirs}' /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null`)
  1199 |   const own = (await measure(theirs, `${dir}\\Moj`)).map(exact)
  1200 |   const [first] = ownerPuts(own.slice(0, 1))
  1201 |   expect(first!.error).toBeUndefined()
  1202 |   await back(first!.id!)
  1203 |   const [second] = ownerPuts([exact((await measure(`${dir}\\Moj`))[0]!)])
  1204 |   expect(second!.error).toBeUndefined()
  1205 |   await back(second!.id!)
  1206 | 
  1207 |   const allow = (what = items): Line & TicketLine => asOwner('q.allow', { items: what, reason: 'Test', keep: [] }) as Line & TicketLine
  1208 |   const put = (id: string): Line => asOwner('q.put', { ticketId: id })
  1209 |   const t = allow()
  1210 |   expect(t).toMatchObject({ ok: true, files: 2, bytes: m!.bytes })
  1211 |   expect(t.paths).toEqual([vendor])
  1212 |   expect(t.summary).toBe(`Do kwarantanny: 2\u00a0pliki, ${(m!.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB: ${vendor}`)
  1213 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1214 |   expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1215 |   expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  1216 |   const t2 = allow()
  1217 |   expect(consent(t2)).toBe(0)
  1218 |   expect(existsSync(vendor)).toBe(true)
  1219 |   expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  1220 |   expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  1221 |   // Consented to for one account of Windows, asked for by another one.
  1222 |   expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1223 |   expect(existsSync(consentOf(t2))).toBe(false)
  1224 | 
  1225 |   const late = allow()
  1226 |   expect(consent(late)).toBe(0)
  1227 |   aged(late)
  1228 |   expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  1229 | 
  1230 |   // A forged consent: the text is right, but not who wrote it or who could have changed it.
  1231 |   for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
  1232 |     const f = allow()
  1233 |     expect(consent(f)).toBe(0)
  1234 |     ps(`$f = '${consentOf(f)}'; ${forge}`)
  1235 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
  1236 |     expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  1237 |   }
  1238 |   // The ticket of the service itself under the name of a consent: its owner and rights are all right, but nobody has agreed.
  1239 |   const unasked = allow()
  1240 |   renameSync(`${TEST.data}\\tickets\\${unasked.ticketId}.json`, consentOf(unasked))
> 1241 |   expect(put(unasked.ticketId)).toMatchObject({ ok: false, code: 'odmowa' })
       |                                 ^ Error: expect(received).toMatchObject(expected)
  1242 |   expect(readdirSync(vendor).length).toBeGreaterThan(0)
  1243 |   const other = allow()
  1244 |   expect(consent(other)).toBe(0)
  1245 |   const name = 'e'.repeat(32)
  1246 |   renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  1247 |   expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  1248 |   expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  1249 |   expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })
  1250 | 
  1251 |   // Changed after the consent: what was consented to is not there any more.
  1252 |   const stale = allow()
  1253 |   expect(consent(stale)).toBe(0)
  1254 |   file(`${vendor}\\dane.txt`, 'DANE')
  1255 |   expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  1256 |   expect(readdirSync(vendor)).toHaveLength(2)
  1257 |   // Nor is a consent asked for something that would be refused anyway.
  1258 |   expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  1259 |   expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  1260 |   expect(held()).toEqual([])
  1261 | 
  1262 |   const last = allow([exact((await measure(vendor))[0]!)])
  1263 |   expect(consent(last)).toBe(0)
  1264 |   const [gone] = put(last.ticketId).results as PutResult[]
  1265 |   expect(gone!.error).toBeUndefined()
  1266 |   expect(existsSync(vendor)).toBe(false)
  1267 |   expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  1268 |   await back(gone!.id!)
  1269 |   expect(readdirSync(vendor)).toHaveLength(2)
  1270 |   expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
  1271 | })
  1272 | 
  1273 | test('foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi', async () => {
  1274 |   const dir = fresh('Podmiana folderu')
  1275 |   const [moved] = await put(file(`${dir}\\a.txt`))
  1276 |   const id = moved!.id!
  1277 |   for (const f of ['scans', 'tickets', 'journal', 'seals', 'log'].map((n) => `${TEST.data}\\${n}`).concat(TEST.data)) {
  1278 |     expect(() => renameSync(f, `${f}-obok`), f).toThrow(/EPERM|EBUSY|EACCES/)
  1279 |     expect(existsSync(f), f).toBe(true)
  1280 |   }
  1281 |   const refused = { ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown }
  1282 |   for (const f of ['seals', 'tickets', 'journal'].map((n) => `${TEST.data}\\${n}`)) {
  1283 |     // „Kontynuuj” in the Explorer while the program is open.
  1284 |     ps(`icacls '${f}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  1285 |     try {
  1286 |       expect(await pipe.ask('q.restore', { ids: [id] }, LONG), f).toMatchObject(refused)
  1287 |       expect(await pipe.ask('q.list', { offset: 0 }, LONG), f).toMatchObject(refused)
  1288 |     } finally {
  1289 |       ps(`icacls '${f}' /remove '*${owner.sid}' /T | Out-Null`)
  1290 |     }
  1291 |     expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  1292 |   }
  1293 |   await back(id)
  1294 |   expect(readdirSync(dir)).toEqual(['a.txt'])
  1295 | })
  1296 | 
  1297 | test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  1298 |   const dir = programFiles('Programy admina')
  1299 |   const app = `${dir}\\Stary program`
  1300 |   mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  1301 |   file(`${app}\\dane\\a.txt`, 'a')
  1302 |   file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  1303 |   const loose = file(`${dir}\\luzem.txt`, 'luzem')
  1304 |   const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  1305 |   const ids = await taken(`${app}\\dane`, loose)
  1306 |   const [data, text] = ids as [string, string]
  1307 |   const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  1308 |   expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  1309 |   // The folder it lay in is gone as well.
  1310 |   rmSync(app, { recursive: true })
  1311 |   const allow = (what = ids): Back => {
  1312 |     const t = asOwner('q.allowBack', { ids: what }) as Back
  1313 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1314 |     return t
  1315 |   }
  1316 |   const consented = (what = ids): Back => {
  1317 |     const t = allow(what)
  1318 |     expect(consent(t)).toBe(0)
  1319 |     return t
  1320 |   }
  1321 |   const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  1322 |   const nothing = (): void => {
  1323 |     expect(readdirSync(dir)).toEqual([])
  1324 |     expect(held().sort()).toEqual([...ids].sort())
  1325 |   }
  1326 |   expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  1327 |   nothing()
  1328 | 
  1329 |   const first = allow()
  1330 |   expect(first).toMatchObject({ ids, files: 3 })
  1331 |   expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  1332 |   expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  1333 |   // The ticket alone is no consent, and rs-admin moves nothing.
  1334 |   expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  1335 |   const second = consented()
  1336 |   nothing()
  1337 |   // For one account of Windows, asked for by another one.
  1338 |   expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  1339 |   expect(existsSync(consentOf(second))).toBe(false)
  1340 |   const late = consented()
  1341 |   aged(late)
```