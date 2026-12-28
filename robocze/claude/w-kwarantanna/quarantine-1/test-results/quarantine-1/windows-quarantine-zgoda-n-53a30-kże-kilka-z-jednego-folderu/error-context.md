# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zgoda na zabranie i na powrót wymienia każdą rzecz, także kilka z jednego folderu
- Location: tests\windows\quarantine.spec.ts:1370:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

Expected: ["T:\\Każda rzecz\\App\\czytaj.txt", "T:\\Każda rzecz\\App\\version.dll", "T:\\Każda rzecz\\App\\Plik o naprawdę bardzo długiej nazwie numer 1.txt", "T:\\Każda rzecz\\App\\Plik o naprawdę bardzo długiej nazwie numer 2.txt", "T:\\Każda rzecz\\App\\Plik o naprawdę bardzo długiej nazwie numer 3.txt", "T:\\Każda rzecz\\film.mkv"]
Received: undefined
```

```
Error: T:\Każda rzecz\App\czytaj.txt w „Przeniesienie do kwarantanny rzeczy należących do administratora: 6 plików, 20,0 MB: T:\Każda rzecz\film.mkv i jeszcze 5”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\version.dll w „Przeniesienie do kwarantanny rzeczy należących do administratora: 6 plików, 20,0 MB: T:\Każda rzecz\film.mkv i jeszcze 5”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 1.txt w „Przeniesienie do kwarantanny rzeczy należących do administratora: 6 plików, 20,0 MB: T:\Każda rzecz\film.mkv i jeszcze 5”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 2.txt w „Przeniesienie do kwarantanny rzeczy należących do administratora: 6 plików, 20,0 MB: T:\Każda rzecz\film.mkv i jeszcze 5”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 3.txt w „Przeniesienie do kwarantanny rzeczy należących do administratora: 6 plików, 20,0 MB: T:\Każda rzecz\film.mkv i jeszcze 5”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\czytaj.txt w „Przywrócenie z kwarantanny tam, gdzie może pisać tylko administrator: 6 plików, 20,0 MB: T:\Każda rzecz\App\ (5 rzeczy); T:\Każda rzecz\film.mkv”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\version.dll w „Przywrócenie z kwarantanny tam, gdzie może pisać tylko administrator: 6 plików, 20,0 MB: T:\Każda rzecz\App\ (5 rzeczy); T:\Każda rzecz\film.mkv”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 1.txt w „Przywrócenie z kwarantanny tam, gdzie może pisać tylko administrator: 6 plików, 20,0 MB: T:\Każda rzecz\App\ (5 rzeczy); T:\Każda rzecz\film.mkv”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 2.txt w „Przywrócenie z kwarantanny tam, gdzie może pisać tylko administrator: 6 plików, 20,0 MB: T:\Każda rzecz\App\ (5 rzeczy); T:\Każda rzecz\film.mkv”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 3.txt w „Przywrócenie z kwarantanny tam, gdzie może pisać tylko administrator: 6 plików, 20,0 MB: T:\Każda rzecz\App\ (5 rzeczy); T:\Każda rzecz\film.mkv”

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1280 |   const items = (await measure(...paths)).map(exact)
  1281 |   expect(ownerPuts(items).map((r) => r.code)).toEqual(paths.map(() => 'uprawnienia'))
  1282 |   const ids: string[] = []
  1283 |   while (ids.length < items.length) {
  1284 |     const t = asOwner('q.allow', { items: items.slice(ids.length), reason: 'Test', keep: [] }) as Line & TicketLine
  1285 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  1286 |     expect(consent(t)).toBe(0)
  1287 |     const results = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  1288 |     expect(results.filter((r) => r.error)).toEqual([])
  1289 |     ids.push(...results.map((r) => r.id!))
  1290 |   }
  1291 |   return ids
  1292 | }
  1293 | type Back = Line & { ticketId: string; ids: string[]; summary: string; files: number; bytes: number }
  1294 | /** Asked for by the account and agreed to by Windows. */
  1295 | function returned(id: string): RestoreResult {
  1296 |   const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1297 |   if (!t.ok) return { id, code: t.code, error: t.error }
  1298 |   expect(consent(t)).toBe(0)
  1299 |   return (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  1300 | }
  1301 | const TOUCHED = 'Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  1302 | /** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
  1303 | const dates = (path: string, work: string): void => void ps(`
  1304 |   Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  1305 |   function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  1306 |   $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  1307 |   ${work}
  1308 |   $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)
  1309 | 
  1310 | test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  1311 |   const dir = programFiles('Miejsce administratora')
  1312 |   const target = fresh('Folder konta')
  1313 |   const program = (name: string): string => {
  1314 |     const app = `${dir}\\${name}`
  1315 |     mkdirSync(`${app}\\sub`, { recursive: true })
  1316 |     file(`${app}\\program.exe`, 'program')
  1317 |     file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
  1318 |     return app
  1319 |   }
  1320 |   const lone = (name: string): string => {
  1321 |     mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1322 |     return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  1323 |   }
  1324 |   const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  1325 |   /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  1326 |   const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
  1327 |     const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
  1328 |     writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  1329 |   }
  1330 |   const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  1331 |   const cases: [string, string, ((entry: string) => void) | null][] = [
  1332 |     ['nietknięta, choć ktoś ją czytał', program('A'), null],
  1333 |     ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
  1334 |     ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
  1335 |     ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
  1336 |     ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
  1337 |     ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
  1338 |     ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
  1339 |     ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
  1340 |     ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
  1341 |     ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  1342 |   ]
  1343 |   for (const letter of ['C:', 'D:', 'T:']) say(`dziennik zmian ${letter} ${run('fsutil.exe', ['usn', 'queryjournal', letter]).out.trim().split(/\r?\n/)[0]}`)
  1344 |   const ids = await taken(...cases.map(([, path]) => path))
  1345 |   for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  1346 |   const mark = (id: string): string => {
  1347 |     const t = asOwner('q.allowBack', { ids: [id] }) as Back
  1348 |     return t.ok ? /"stamp":"(\w+)"/.exec(readFileSync(`${TEST.data}\\tickets\\${t.ticketId}.json`, 'utf8'))![1]! : String(t.error)
  1349 |   }
  1350 |   for (const [i, [what, path, spoil]] of cases.entries()) {
  1351 |     const id = ids[i]!, entry = `${HOLD}\\${id}`
  1352 |     const before = mark(id)
  1353 |     if (spoil) spoil(entry)
  1354 |     else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
  1355 |     say(`znacznik po „${what}”: ${before === mark(id) ? 'TEN SAM' : 'inny'}`)
  1356 |     const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
  1357 |     const beside = readdirSync(above)
  1358 |     const r = returned(id)
  1359 |     if (!spoil) {
  1360 |       expect.soft(r, what).toEqual({ id, path })
  1361 |       continue
  1362 |     }
  1363 |     expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
  1364 |     expect.soft(readdirSync(above), what).toEqual(beside)
  1365 |     expect.soft(held(), what).toContain(id)
  1366 |   }
  1367 |   for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  1368 | })
  1369 | 
  1370 | test('zgoda na zabranie i na powrót wymienia każdą rzecz, także kilka z jednego folderu', async () => {
  1371 |   const dir = programFiles('Każda rzecz')
  1372 |   const app = `${dir}\\App`
  1373 |   mkdirSync(app)
  1374 |   const paths = ['czytaj.txt', 'version.dll', ...[1, 2, 3].map((n) => `Plik o naprawdę bardzo długiej nazwie numer ${n}.txt`)].map((n) => file(`${app}\\${n}`))
  1375 |   // The largest must not hide the others.
  1376 |   paths.push(file(`${dir}\\film.mkv`, 20 * 2 ** 20))
  1377 |   const items = (await measure(...paths)).map(exact)
  1378 |   const named = (summary: string, some: string[]): void => {
  1379 |     expect(summary.length).toBeLessThanOrEqual(200)
> 1380 |     for (const p of paths) expect.soft(summary.includes(p.slice(p.lastIndexOf('\\') + 1)), `${p} w „${summary}”`).toBe(some.includes(p))
       |                                                                                                                   ^ Error: T:\Każda rzecz\App\Plik o naprawdę bardzo długiej nazwie numer 3.txt w „Przywrócenie z kwarantanny tam, gdzie może pisać tylko administrator: 6 plików, 20,0 MB: T:\Każda rzecz\App\ (5 rzeczy); T:\Każda rzecz\film.mkv”
  1381 |   }
  1382 |   const ids: string[] = []
  1383 |   for (let rest = items, rounds = 0; rest.length; rounds++) {
  1384 |     expect(rounds).toBeLessThan(5)
  1385 |     const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
  1386 |     const covered = t.paths ?? rest.map((i) => i.path as string)
  1387 |     expect.soft(t.paths).toEqual(rest.slice(0, covered.length).map((i) => i.path))
  1388 |     named(t.summary, covered)
  1389 |     if (!rounds) expect(covered.length).toBeGreaterThan(1)
  1390 |     expect(consent(t)).toBe(0)
  1391 |     ids.push(...(asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]).map((r) => r.id!))
  1392 |     rest = rest.slice(covered.length)
  1393 |   }
  1394 |   expect(paths.filter(existsSync)).toEqual([])
  1395 |   for (let rest = ids; rest.length;) {
  1396 |     const t = asOwner('q.allowBack', { ids: rest }) as Back
  1397 |     named(t.summary, t.ids.map((id) => paths[ids.indexOf(id)]!))
  1398 |     expect(consent(t)).toBe(0)
  1399 |     expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  1400 |     rest = rest.slice(t.ids.length)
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
```