# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej
- Location: tests\windows\quarantine.spec.ts:257:1

# Error details

```
Error: expect(received).toMatch(expected)

Expected pattern: /RAPORT~1/
Received string:  ". | BLAD 5"
```

# Test source

```ts
  163 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  164 | }
  165 | /** Measured and moved; every one has to succeed. */
  166 | async function put(...paths: string[]): Promise<PutResult[]> {
  167 |   const items = await measure(...paths)
  168 |   expect(items.filter((i) => i.code)).toEqual([])
  169 |   const results = await putAs(items.map(wish))
  170 |   expect(results.filter((r) => !r.id)).toEqual([])
  171 |   return results
  172 | }
  173 | /** The code of the refusal for a path nothing may be done with. */
  174 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  175 | /** For a thing that is there and would be moved, if not for the rules. */
  176 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  177 |   const [m] = await measure(path)
  178 |   return (await putAs([m!.code ? { path, record: 5, seq: 5, bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  179 | }
  180 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  181 | const list = async (): Promise<QuarantineItem[]> => (await good('q.list')).items as QuarantineItem[]
  182 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  183 | 
  184 | interface TicketLine {
  185 |   ticketId: string
  186 |   files: number
  187 |   bytes: number
  188 |   paths: string[]
  189 |   summary: string
  190 | }
  191 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  192 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  193 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  194 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  195 | 
  196 | /** A fresh folder on the test disk. */
  197 | function fresh(name: string): string {
  198 |   const path = DRIVE + name
  199 |   rmSync(raw(path), { recursive: true, force: true })
  200 |   mkdirSync(path, { recursive: true })
  201 |   return path
  202 | }
  203 | function file(path: string, size: number | string = 5000): string {
  204 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  205 |   return path
  206 | }
  207 | /** The entries on the disk, also those the list does not show. */
  208 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  209 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  210 | 
  211 | // ------------------------------------------------------------------ there and back
  212 | 
  213 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  214 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  215 |   mkdirSync(top)
  216 |   file(`${top}\\zwykły plik.txt`)
  217 |   file(`${top}\\strumień.bin`)
  218 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  219 |   writeFileSync(`${top}:na folderze`, 'x')
  220 |   file(`${top}\\tylko do odczytu.txt`)
  221 |   file(`${top}\\ukryty.txt`)
  222 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  223 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  224 |   file(`${top}\\kropka na końcu.`)
  225 |   file(`${top}\\spacja na końcu `)
  226 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  227 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  228 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  229 |   let deep = top
  230 |   for (let i = 0; i < 12; i++) {
  231 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  232 |     mkdirSync(raw(deep))
  233 |   }
  234 |   expect(deep.length).toBeGreaterThan(400)
  235 |   file(`${deep}\\na dnie.txt`)
  236 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  237 |   ps(`
  238 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  239 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  240 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  241 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  242 |   const before = snap(top)
  243 |   expect(before.length).toBeGreaterThan(22)
  244 |   expect(before[0]).toMatch(/~1/)
  245 | 
  246 |   const [moved] = await put(top)
  247 |   expect(existsSync(top)).toBe(false)
  248 |   // The same things, down to their numbers in the file table: moved, not copied.
  249 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  250 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 9 }])
  251 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  252 |   expect(snap(top)).toEqual(before)
  253 |   expect(await list()).toEqual([])
  254 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  255 | })
  256 | 
  257 | test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  258 |   const dir = fresh('Pliki')
  259 |   const path = file(`${dir}\\Raport o długiej nazwie.docx`, 30_000)
  260 |   writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  261 |   ps(`$i = Get-Item -LiteralPath '${path}'; $i.LastWriteTime = '2012-03-04 05:06:07'; $i.Attributes = 'ReadOnly'; icacls '${path}' /inheritance:r /grant '*${owner.sid}:RX' | Out-Null`)
  262 |   const before = snap(path)
> 263 |   expect(before[0]).toMatch(/RAPORT~1/)
      |                     ^ Error: expect(received).toMatch(expected)
  264 |   const [moved] = await put(path)
  265 |   expect(moved!.shared).toBeUndefined()
  266 |   expect((await restore(moved!.id!))[0]!.path).toBe(path)
  267 |   expect(snap(path)).toEqual(before)
  268 | 
  269 |   const other = `${dir}\\x`
  270 |   linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
  271 |   // The shorter path is the main one: this name has no size of its own.
  272 |   expect((await measure(`${dir}\\dłuższa nazwa`, other)).map((m) => [m.files, m.bytes > 0])).toEqual([[0, false], [1, true]])
  273 |   const [half] = await put(other)
  274 |   expect(half!.shared).toBe(true)
  275 |   expect(statSync(`${dir}\\dłuższa nazwa`).size).toBe(30_000)
  276 |   await restore(half!.id!)
  277 |   expect(statSync(other).nlink).toBe(2)
  278 | })
  279 | 
  280 | test('przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami', async () => {
  281 |   const dir = fresh('Powroty')
  282 |   const [a, b] = await put(file(`${dir}\\raport.txt`, 'stary'), file(`${dir}\\bez końcówki`, 'stary'))
  283 |   file(`${dir}\\raport.txt`, 'nowy')
  284 |   file(`${dir}\\raport (przywrócone).txt`, 'też nowy')
  285 |   file(`${dir}\\bez końcówki`, 'nowy')
  286 |   expect((await restore(a!.id!, b!.id!)).map((r) => r.path)).toEqual([`${dir}\\raport (przywrócone 2).txt`, `${dir}\\bez końcówki (przywrócone)`])
  287 |   expect(readFileSync(`${dir}\\raport.txt`, 'utf8')).toBe('nowy')
  288 |   expect(readFileSync(`${dir}\\raport (przywrócone).txt`, 'utf8')).toBe('też nowy')
  289 |   expect(readFileSync(`${dir}\\raport (przywrócone 2).txt`, 'utf8')).toBe('stary')
  290 |   expect(readFileSync(`${dir}\\bez końcówki (przywrócone)`, 'utf8')).toBe('stary')
  291 | 
  292 |   mkdirSync(`${dir}\\Zniknie\\Środek`, { recursive: true })
  293 |   ps(`icacls '${dir}\\Zniknie' /setowner '*${owner.sid}' | Out-Null; icacls '${dir}\\Zniknie' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null; icacls '${dir}\\Zniknie\\Środek' /inheritance:r /grant '*${owner.sid}:(OI)(CI)F' '*S-1-5-32-544:F' | Out-Null`)
  294 |   const deep = file(`${dir}\\Zniknie\\Środek\\plik.txt`, 'treść')
  295 |   const rights = [sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]
  296 |   const [c] = await put(deep)
  297 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
  298 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
  299 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  300 | })
  301 | 
  302 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  303 |   const dir = fresh('Otwarte')
  304 |   mkdirSync(`${dir}\\Folder`)
  305 |   const inside = file(`${dir}\\Folder\\w środku.txt`)
  306 |   const alone = file(`${dir}\\sam.txt`)
  307 |   const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  308 |   const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  309 |   try {
  310 |     for (const r of await putAs(wishes)) {
  311 |       expect(r, r.path).toMatchObject({ code: 'uzywane' })
  312 |       expect(r.detail, r.path).toMatch(/node/i)
  313 |       expect(r.id).toBeUndefined()
  314 |     }
  315 |   } finally {
  316 |     for (const h of holds) closeSync(h)
  317 |   }
  318 |   expect(existsSync(inside) && existsSync(alone)).toBe(true)
  319 |   expect(await list()).toEqual([])
  320 |   expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  321 |   await restore(...(await list()).map((i) => i.id))
  322 | })
  323 | 
  324 | // ------------------------------------------------------------------ the same numbers as the scan
  325 | 
  326 | test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  327 |   const dir = fresh('Liczby')
  328 |   for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  329 |   file(`${dir}\\Strumienie\\a`, 10_000)
  330 |   for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  331 |   writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  332 |   linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  333 |   linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  334 |   linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  335 |   run('compact.exe', ['/c', `${dir}\\Kompresja`])
  336 |   file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  337 |   file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  338 |   run('fltmc.exe', ['attach', 'wof', 'T:'])
  339 |   const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  340 |   ps(`
  341 |     fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
  342 |     $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  343 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  344 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  345 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  346 |   ps('Write-VolumeCache T')
  347 |   await sleep(1000)
  348 | 
  349 |   const started = await good('scan.start', { letter: 'T' })
  350 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  351 |   expect(done.type, JSON.stringify(done)).toBe('scan.done')
  352 |   const view = new ScanView('t', readFileSync(String(done.file)))
  353 |   await good('scan.release', { scanId: started.scanId })
  354 |   const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  355 |   expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()
  356 | 
  357 |   const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  358 |   const measured = await measure(...paths)
  359 |   const scanned = paths.map((path) => {
  360 |     const i = findPath(view.s, view.t, path)
  361 |     const r = view.row(i)
  362 |     return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  363 |   })
```