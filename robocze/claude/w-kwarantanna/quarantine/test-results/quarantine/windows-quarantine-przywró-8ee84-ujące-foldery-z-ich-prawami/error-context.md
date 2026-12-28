# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami
- Location: tests\windows\quarantine.spec.ts:307:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "T:\\Powroty\\Zniknie\\Środek\\plik.txt"
Received: undefined
```

# Test source

```ts
  225 |   const path = DRIVE + name
  226 |   rmSync(raw(path), { recursive: true, force: true })
  227 |   mkdirSync(path, { recursive: true })
  228 |   return path
  229 | }
  230 | function file(path: string, size: number | string = 5000): string {
  231 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  232 |   return path
  233 | }
  234 | /** The entries on the disk, also those the list does not show. */
  235 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  236 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  237 | 
  238 | // ------------------------------------------------------------------ there and back
  239 | 
  240 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  241 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  242 |   mkdirSync(top)
  243 |   file(`${top}\\zwykły plik.txt`)
  244 |   file(`${top}\\strumień.bin`)
  245 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  246 |   writeFileSync(`${top}:na folderze`, 'x')
  247 |   file(`${top}\\tylko do odczytu.txt`)
  248 |   file(`${top}\\ukryty.txt`)
  249 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  250 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  251 |   file(`${top}\\kropka na końcu.`)
  252 |   file(`${top}\\spacja na końcu `)
  253 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  254 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  255 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  256 |   let deep = top
  257 |   for (let i = 0; i < 12; i++) {
  258 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  259 |     mkdirSync(raw(deep))
  260 |   }
  261 |   expect(deep.length).toBeGreaterThan(400)
  262 |   file(`${deep}\\na dnie.txt`)
  263 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  264 |   ps(`
  265 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  266 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  267 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  268 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  269 |   const before = snap(top)
  270 |   expect(before.length).toBeGreaterThan(22)
  271 |   expect(before[0]).toMatch(/~1/)
  272 | 
  273 |   const [moved] = await put(top)
  274 |   expect(existsSync(top)).toBe(false)
  275 |   // The same things, down to their numbers in the file table: moved, not copied.
  276 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  277 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  278 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  279 |   expect(snap(top)).toEqual(before)
  280 |   expect(await list()).toEqual([])
  281 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  282 | })
  283 | 
  284 | test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  285 |   const dir = fresh('Pliki')
  286 |   const path = file(`${dir}\\Raport o długiej nazwie.docx`, 30_000)
  287 |   writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  288 |   ps(`$i = Get-Item -LiteralPath '${path}'; $i.LastWriteTime = '2012-03-04 05:06:07'; $i.Attributes = 'ReadOnly'; icacls '${path}' /inheritance:r /grant '*${owner.sid}:RX' | Out-Null`)
  289 |   const before = snap(path)
  290 |   expect(before[0]).toMatch(/RAPORT~1/)
  291 |   const [moved] = await put(path)
  292 |   expect(moved!.shared).toBeUndefined()
  293 |   expect((await restore(moved!.id!))[0]!.path).toBe(path)
  294 |   expect(snap(path)).toEqual(before)
  295 | 
  296 |   const other = `${dir}\\x`
  297 |   linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
  298 |   // The shorter path is the main one: this name has no size of its own.
  299 |   expect((await measure(`${dir}\\dłuższa nazwa`, other)).map((m) => [m.files, m.bytes > 0])).toEqual([[0, false], [1, true]])
  300 |   const [half] = await put(other)
  301 |   expect(half!.shared).toBe(true)
  302 |   expect(statSync(`${dir}\\dłuższa nazwa`).size).toBe(30_000)
  303 |   await back(half!.id!)
  304 |   expect(statSync(other).nlink).toBe(2)
  305 | })
  306 | 
  307 | test('przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami', async () => {
  308 |   const dir = fresh('Powroty')
  309 |   const [a, b] = await put(file(`${dir}\\raport.txt`, 'stary'), file(`${dir}\\bez końcówki`, 'stary'))
  310 |   file(`${dir}\\raport.txt`, 'nowy')
  311 |   file(`${dir}\\raport (przywrócone).txt`, 'też nowy')
  312 |   file(`${dir}\\bez końcówki`, 'nowy')
  313 |   expect((await restore(a!.id!, b!.id!)).map((r) => r.path)).toEqual([`${dir}\\raport (przywrócone 2).txt`, `${dir}\\bez końcówki (przywrócone)`])
  314 |   expect(readFileSync(`${dir}\\raport.txt`, 'utf8')).toBe('nowy')
  315 |   expect(readFileSync(`${dir}\\raport (przywrócone).txt`, 'utf8')).toBe('też nowy')
  316 |   expect(readFileSync(`${dir}\\raport (przywrócone 2).txt`, 'utf8')).toBe('stary')
  317 |   expect(readFileSync(`${dir}\\bez końcówki (przywrócone)`, 'utf8')).toBe('stary')
  318 | 
  319 |   mkdirSync(`${dir}\\Zniknie\\Środek`, { recursive: true })
  320 |   ps(`icacls '${dir}\\Zniknie' /setowner '*${owner.sid}' | Out-Null; icacls '${dir}\\Zniknie' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null; icacls '${dir}\\Zniknie\\Środek' /inheritance:r /grant '*${owner.sid}:(OI)(CI)F' '*S-1-5-32-544:F' | Out-Null`)
  321 |   const deep = file(`${dir}\\Zniknie\\Środek\\plik.txt`, 'treść')
  322 |   const rights = [sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]
  323 |   const [c] = await put(deep)
  324 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
> 325 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
      |                                            ^ Error: expect(received).toBe(expected) // Object.is equality
  326 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  327 | })
  328 | 
  329 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  330 |   const dir = fresh('Otwarte')
  331 |   mkdirSync(`${dir}\\Folder`)
  332 |   const inside = file(`${dir}\\Folder\\w środku.txt`)
  333 |   const alone = file(`${dir}\\sam.txt`)
  334 |   const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  335 |   const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  336 |   try {
  337 |     for (const r of await putAs(wishes)) {
  338 |       expect(r, r.path).toMatchObject({ code: 'uzywane' })
  339 |       expect(r.detail, r.path).toMatch(/node/i)
  340 |       expect(r.id).toBeUndefined()
  341 |     }
  342 |   } finally {
  343 |     for (const h of holds) closeSync(h)
  344 |   }
  345 |   expect(existsSync(inside) && existsSync(alone)).toBe(true)
  346 |   expect(await list()).toEqual([])
  347 |   expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  348 |   await back(...(await list()).map((i) => i.id))
  349 | })
  350 | 
  351 | // ------------------------------------------------------------------ the same numbers as the scan
  352 | 
  353 | test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  354 |   const dir = fresh('Liczby')
  355 |   for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  356 |   file(`${dir}\\Strumienie\\a`, 10_000)
  357 |   for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  358 |   writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  359 |   linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  360 |   linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  361 |   linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  362 |   run('compact.exe', ['/c', `${dir}\\Kompresja`])
  363 |   file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  364 |   file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  365 |   run('fltmc.exe', ['attach', 'wof', 'T:'])
  366 |   const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  367 |   ps(`
  368 |     fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
  369 |     $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  370 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  371 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  372 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  373 |   ps('Write-VolumeCache T')
  374 |   await sleep(1000)
  375 | 
  376 |   const started = await good('scan.start', { letter: 'T' })
  377 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  378 |   expect(done.type, JSON.stringify(done)).toBe('scan.done')
  379 |   const view = new ScanView('t', readFileSync(String(done.file)))
  380 |   await good('scan.release', { scanId: started.scanId })
  381 |   const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  382 |   expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()
  383 | 
  384 |   const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  385 |   const measured = await measure(...paths)
  386 |   const scanned = paths.map((path) => {
  387 |     const i = findPath(view.s, view.t, path)
  388 |     const r = view.row(i)
  389 |     return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  390 |   })
  391 |   expect(measured.map(({ stamp: _, ...m }) => m)).toEqual(scanned)
  392 |   say(`files.measure = skan: ${measured.map((m) => `${m.path.slice(dir.length) || '\\'} ${m.files}/${m.bytes}`).join(', ')}`)
  393 | 
  394 |   // Through the agent, as the window asks; what cannot be counted says why.
  395 |   const agent = Agent.open('helper-test')
  396 |   expect((await agent.ask('files.measure', { paths: [dir, `${dir}\\nie ma`, `${dir}\\Dowiązania\\folder`, 'T:\\Windows'] })).items).toMatchObject([scanned[0], { code: 'brak' }, { code: 'odmowa' }, { code: 'brak' }])
  397 |   await agent.close()
  398 | 
  399 |   // And what the scan says is enough to move the thing: no measuring in between.
  400 |   const [whole] = await putAs([wish(scanned[0] as Measured)])
  401 |   expect(whole!.error).toBeUndefined()
  402 |   await back(whole!.id!)
  403 | })
  404 | 
  405 | // ------------------------------------------------------------------ the guard
  406 | 
  407 | test('straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają', async () => {
  408 |   const dir = fresh('Straz')
  409 |   mkdirSync(`${dir}\\Folder o długiej nazwie`)
  410 |   const path = file(`${dir}\\Folder o długiej nazwie\\Plik.txt`)
  411 |   const target = fresh('Cel')
  412 |   file(`${target}\\cenne.txt`, 'cenne')
  413 |   symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  414 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
  415 |   const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  416 |   // So that there is something in the quarantine to ask for.
  417 |   const [kept] = await put(file(`${dir}\\w kwarantannie.txt`))
  418 |   const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  419 |   for (const p of [
  420 |     `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
  421 |     `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
  422 |     `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\${kept!.id}`, itemOf(kept!.id!), `${HOLD}\\${kept!.id}\\meta.json`
  423 |   ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  424 |   // Names that are only not there.
  425 |   for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
```