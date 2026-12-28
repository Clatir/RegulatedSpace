# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy
- Location: tests\windows\quarantine.spec.ts:236:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Array [
    Object {
      "dir": true,
      "expired": false,
-     "files": 9,
+     "files": 10,
      "id": "c234860409824f71a670b6f0174d9231",
      "path": "T:\\Dane\\Folder z bardzo długą nazwą",
      "reason": "Test",
    },
  ]
```

# Test source

```ts
  173 | 
  174 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  175 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  176 | }
  177 | /** Measured and moved; every one has to succeed. */
  178 | async function put(...paths: string[]): Promise<PutResult[]> {
  179 |   const items = await measure(...paths)
  180 |   expect(items.filter((i) => i.code)).toEqual([])
  181 |   const results = await putAs(items.map(wish))
  182 |   expect(results.filter((r) => !r.id)).toEqual([])
  183 |   return results
  184 | }
  185 | /** The code of the refusal for a path nothing may be done with. */
  186 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  187 | /** For a thing that is there and would be moved, if not for the rules. */
  188 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  189 |   const [m] = await measure(path)
  190 |   return (await putAs([m!.code ? { path, record: 5, seq: 5, bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  191 | }
  192 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  193 | /** Everything has to come back. */
  194 | async function back(...ids: string[]): Promise<void> {
  195 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  196 | }
  197 | interface Page {
  198 |   items: QuarantineItem[]
  199 |   total: number
  200 |   version: string
  201 |   gaps: string[]
  202 | }
  203 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  204 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  205 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  206 | 
  207 | interface TicketLine {
  208 |   ticketId: string
  209 |   files: number
  210 |   bytes: number
  211 |   paths: string[]
  212 |   summary: string
  213 | }
  214 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  215 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  216 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  217 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  218 | 
  219 | /** A fresh folder on the test disk. */
  220 | function fresh(name: string): string {
  221 |   const path = DRIVE + name
  222 |   rmSync(raw(path), { recursive: true, force: true })
  223 |   mkdirSync(path, { recursive: true })
  224 |   return path
  225 | }
  226 | function file(path: string, size: number | string = 5000): string {
  227 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  228 |   return path
  229 | }
  230 | /** The entries on the disk, also those the list does not show. */
  231 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  232 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  233 | 
  234 | // ------------------------------------------------------------------ there and back
  235 | 
  236 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  237 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  238 |   mkdirSync(top)
  239 |   file(`${top}\\zwykły plik.txt`)
  240 |   file(`${top}\\strumień.bin`)
  241 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  242 |   writeFileSync(`${top}:na folderze`, 'x')
  243 |   file(`${top}\\tylko do odczytu.txt`)
  244 |   file(`${top}\\ukryty.txt`)
  245 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  246 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  247 |   file(`${top}\\kropka na końcu.`)
  248 |   file(`${top}\\spacja na końcu `)
  249 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  250 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  251 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  252 |   let deep = top
  253 |   for (let i = 0; i < 12; i++) {
  254 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  255 |     mkdirSync(raw(deep))
  256 |   }
  257 |   expect(deep.length).toBeGreaterThan(400)
  258 |   file(`${deep}\\na dnie.txt`)
  259 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  260 |   ps(`
  261 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  262 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  263 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  264 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  265 |   const before = snap(top)
  266 |   expect(before.length).toBeGreaterThan(22)
  267 |   expect(before[0]).toMatch(/~1/)
  268 | 
  269 |   const [moved] = await put(top)
  270 |   expect(existsSync(top)).toBe(false)
  271 |   // The same things, down to their numbers in the file table: moved, not copied.
  272 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
> 273 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 9 }])
      |                        ^ Error: expect(received).toMatchObject(expected)
  274 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  275 |   expect(snap(top)).toEqual(before)
  276 |   expect(await list()).toEqual([])
  277 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  278 | })
  279 | 
  280 | test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  281 |   const dir = fresh('Pliki')
  282 |   const path = file(`${dir}\\Raport o długiej nazwie.docx`, 30_000)
  283 |   writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  284 |   ps(`$i = Get-Item -LiteralPath '${path}'; $i.LastWriteTime = '2012-03-04 05:06:07'; $i.Attributes = 'ReadOnly'; icacls '${path}' /inheritance:r /grant '*${owner.sid}:RX' | Out-Null`)
  285 |   const before = snap(path)
  286 |   expect(before[0]).toMatch(/RAPORT~1/)
  287 |   const [moved] = await put(path)
  288 |   expect(moved!.shared).toBeUndefined()
  289 |   expect((await restore(moved!.id!))[0]!.path).toBe(path)
  290 |   expect(snap(path)).toEqual(before)
  291 | 
  292 |   const other = `${dir}\\x`
  293 |   linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
  294 |   // The shorter path is the main one: this name has no size of its own.
  295 |   expect((await measure(`${dir}\\dłuższa nazwa`, other)).map((m) => [m.files, m.bytes > 0])).toEqual([[0, false], [1, true]])
  296 |   const [half] = await put(other)
  297 |   expect(half!.shared).toBe(true)
  298 |   expect(statSync(`${dir}\\dłuższa nazwa`).size).toBe(30_000)
  299 |   await back(half!.id!)
  300 |   expect(statSync(other).nlink).toBe(2)
  301 | })
  302 | 
  303 | test('przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami', async () => {
  304 |   const dir = fresh('Powroty')
  305 |   const [a, b] = await put(file(`${dir}\\raport.txt`, 'stary'), file(`${dir}\\bez końcówki`, 'stary'))
  306 |   file(`${dir}\\raport.txt`, 'nowy')
  307 |   file(`${dir}\\raport (przywrócone).txt`, 'też nowy')
  308 |   file(`${dir}\\bez końcówki`, 'nowy')
  309 |   expect((await restore(a!.id!, b!.id!)).map((r) => r.path)).toEqual([`${dir}\\raport (przywrócone 2).txt`, `${dir}\\bez końcówki (przywrócone)`])
  310 |   expect(readFileSync(`${dir}\\raport.txt`, 'utf8')).toBe('nowy')
  311 |   expect(readFileSync(`${dir}\\raport (przywrócone).txt`, 'utf8')).toBe('też nowy')
  312 |   expect(readFileSync(`${dir}\\raport (przywrócone 2).txt`, 'utf8')).toBe('stary')
  313 |   expect(readFileSync(`${dir}\\bez końcówki (przywrócone)`, 'utf8')).toBe('stary')
  314 | 
  315 |   mkdirSync(`${dir}\\Zniknie\\Środek`, { recursive: true })
  316 |   ps(`icacls '${dir}\\Zniknie' /setowner '*${owner.sid}' | Out-Null; icacls '${dir}\\Zniknie' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null; icacls '${dir}\\Zniknie\\Środek' /inheritance:r /grant '*${owner.sid}:(OI)(CI)F' '*S-1-5-32-544:F' | Out-Null`)
  317 |   const deep = file(`${dir}\\Zniknie\\Środek\\plik.txt`, 'treść')
  318 |   const rights = [sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]
  319 |   const [c] = await put(deep)
  320 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
  321 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
  322 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  323 | })
  324 | 
  325 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  326 |   const dir = fresh('Otwarte')
  327 |   mkdirSync(`${dir}\\Folder`)
  328 |   const inside = file(`${dir}\\Folder\\w środku.txt`)
  329 |   const alone = file(`${dir}\\sam.txt`)
  330 |   const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  331 |   const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  332 |   try {
  333 |     for (const r of await putAs(wishes)) {
  334 |       expect(r, r.path).toMatchObject({ code: 'uzywane' })
  335 |       expect(r.detail, r.path).toMatch(/node/i)
  336 |       expect(r.id).toBeUndefined()
  337 |     }
  338 |   } finally {
  339 |     for (const h of holds) closeSync(h)
  340 |   }
  341 |   expect(existsSync(inside) && existsSync(alone)).toBe(true)
  342 |   expect(await list()).toEqual([])
  343 |   expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  344 |   await back(...(await list()).map((i) => i.id))
  345 | })
  346 | 
  347 | // ------------------------------------------------------------------ the same numbers as the scan
  348 | 
  349 | test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  350 |   const dir = fresh('Liczby')
  351 |   for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  352 |   file(`${dir}\\Strumienie\\a`, 10_000)
  353 |   for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  354 |   writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  355 |   linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  356 |   linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  357 |   linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  358 |   run('compact.exe', ['/c', `${dir}\\Kompresja`])
  359 |   file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  360 |   file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  361 |   run('fltmc.exe', ['attach', 'wof', 'T:'])
  362 |   const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  363 |   ps(`
  364 |     fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
  365 |     $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  366 |   for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  367 |   symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  368 |   symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  369 |   ps('Write-VolumeCache T')
  370 |   await sleep(1000)
  371 | 
  372 |   const started = await good('scan.start', { letter: 'T' })
  373 |   const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
```