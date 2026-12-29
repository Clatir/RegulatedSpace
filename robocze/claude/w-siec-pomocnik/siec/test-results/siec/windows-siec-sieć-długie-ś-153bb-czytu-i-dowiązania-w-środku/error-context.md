# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: długie ścieżki, nazwy z kropką i spacją na końcu, tylko do odczytu i dowiązania w środku
- Location: tests\windows\siec.spec.ts:255:1

# Error details

```
Error: {"re":12,"ok":true,"files":4,"bytes":40,"results":[{"id":"siec-7823797e0b1d4e0eb938c78f7fcf2be8"}]}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

@@ -1,7 +1,7 @@
  Object {
-   "files": 5,
+   "files": 4,
    "ok": true,
    "results": Array [
      Object {
        "id": "siec-7823797e0b1d4e0eb938c78f7fcf2be8",
      },
```

# Test source

```ts
  172 |     }
  173 |   }
  174 |   if (existsSync(raw(top))) walk(top, '')
  175 |   return all
  176 | }
  177 | function lay(files: Record<string, string | number>, root = DISK): void {
  178 |   for (const [f, what] of Object.entries(files)) {
  179 |     const path = `${root}\\${f}`
  180 |     mkdirSync(raw(path.slice(0, path.lastIndexOf('\\'))), { recursive: true })
  181 |     writeFileSync(raw(path), typeof what === 'number' ? Buffer.alloc(what, f) : what)
  182 |   }
  183 | }
  184 | const held = (id: string): string => `${HOLD}\\${id.slice(5)}`
  185 | const FILM = { 'Filmy\\urlop.mkv': 3_000_000, 'Filmy\\napisy\\urlop.txt': 'Dzień dobry', 'Filmy\\napisy\\pusty.txt': '', 'Filmy\\zażółć gęślą.bin': 70_000 }
  186 | 
  187 | async function scan(path: string, name: string): Promise<{ view: ScanView; file: string }> {
  188 |   const out = `${ROOT}\\${name}.rss`
  189 |   const started = await good('walk.start', { path, out, scanId: name })
  190 |   await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), LONG)
  191 |   await good('walk.write', { scanId: name })
  192 |   const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), LONG)
  193 |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  194 |   return { view: new ScanView(name, readFileSync(out)), file: out }
  195 | }
  196 | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  197 | 
  198 | // ------------------------------------------------------------------ S.1
  199 | 
  200 | test('sieć: rzecz idzie do kwarantanny na tym samym dysku i wraca, a nic nie jest kopiowane', async () => {
  201 |   lay({ ...FILM, 'stary raport.txt': 'Raport', 'zostaje.txt': 'x' })
  202 |   utimesSync(`${DISK}\\stary raport.txt`, 1_600_000_000.75, 1_600_000_000.75)
  203 |   const before = tree(DISK, true)
  204 |   const { view } = await scan('N:\\', 'siec-1')
  205 |   const [film, raport] = await measure('N:\\Filmy', 'N:\\stary raport.txt')
  206 |   // One counter: the window compares the numbers of the scan with those of the measurement.
  207 |   for (const m of [film!, raport!]) expect(view.row(at(view, m.path)), m.path).toMatchObject({ alloc: m.bytes, files: m.files })
  208 |   expect(film).toMatchObject({ dir: true, record: 0, seq: 0, files: 4 })
  209 |   expect(film!.stamp).toMatch(/^[0-9a-f]{48}$/)
  210 |   // As from a scan: without the mark, and the date of a single file instead.
  211 |   const node = at(view, 'N:\\stary raport.txt')
  212 |   expect(view.s.mtime[node]).toBe(1_600_000_000)
  213 |   const results = await putAs([wish(film!), { path: raport!.path, record: 0, seq: 0, bytes: view.row(node).alloc, files: 1, mtime: view.s.mtime[node]! * 1000 }])
  214 |   expect(results).toEqual([{ path: 'N:\\Filmy', id: expect.stringMatching(/^siec-[0-9a-f]{32}$/) }, { path: 'N:\\stary raport.txt', id: expect.stringMatching(/^siec-[0-9a-f]{32}$/) }])
  215 |   const [a, b] = results.map((r) => r.id!) as [string, string]
  216 | 
  217 |   expect(Object.keys(tree(DISK))).toEqual(['zostaje.txt'])
  218 |   // The very same files under another name.
  219 |   expect(Object.values(tree(`${held(a)}\\item`, true))).toEqual(Object.entries(before).filter(([p]) => p.startsWith('Filmy\\')).map(([, v]) => v))
  220 |   expect(`${hash(readFileSync(`${held(b)}\\item`))} ${lstatSync(`${held(b)}\\item`, { bigint: true }).ino} ${lstatSync(`${held(b)}\\item`, { bigint: true }).mtimeNs}`).toBe(before['stary raport.txt'])
  221 |   expect(Number(ps(`[int](Get-Item -LiteralPath '${HOLD}' -Force).Attributes`)) & 2, 'folder kwarantanny jest ukryty').toBe(2)
  222 |   const meta = JSON.parse(readFileSync(`${held(a)}\\meta.json`, 'utf8')) as Record<string, unknown>
  223 |   expect(meta).toMatchObject({ format: 1, owner: me, rel: 'Filmy', share: SHARE, reason: 'Test', files: 4, bytes: film!.bytes, stamp: film!.stamp, dir: true })
  224 | 
  225 |   const p = await page()
  226 |   expect(p).toMatchObject({ total: 2, gaps: [], version: expect.stringMatching(/^[0-9a-f]+$/) })
  227 |   const shown = { reason: 'Test', expired: false, share: SHARE, movedAt: expect.any(Number) }
  228 |   expect([...p.items].sort((x, y) => x.path.localeCompare(y.path))).toEqual([
  229 |     { ...shown, id: a, path: 'N:\\Filmy', dir: true, bytes: film!.bytes, files: 4 },
  230 |     { ...shown, id: b, path: 'N:\\stary raport.txt', dir: false, bytes: raport!.bytes, files: 1 }
  231 |   ])
  232 |   // The scan and the list say the same number of one thing.
  233 |   const { view: after } = await scan('N:\\', 'siec-2')
  234 |   for (const i of p.items) expect(after.row(at(after, `N:\\${FOLDER}\\${i.id.slice(5)}\\item`)), i.path).toMatchObject({ alloc: i.bytes, files: i.files })
  235 | 
  236 |   expect(await restore(a, b)).toEqual([{ id: a, path: 'N:\\Filmy' }, { id: b, path: 'N:\\stary raport.txt' }])
  237 |   expect(tree(DISK, true)).toEqual(before)
  238 |   expect(existsSync(HOLD), 'kwarantanna znika z ostatnią rzeczą').toBe(false)
  239 |   expect(await page()).toMatchObject({ items: [], total: 0, gaps: [] })
  240 |   expect(await restore(a)).toEqual([{ id: a, code: 'brak', error: expect.any(String) }])
  241 | })
  242 | 
  243 | test('sieć: zajęta nazwa dostaje dopisek, brakujący folder powstaje na nowo', async () => {
  244 |   lay({ 'a\\b\\raport.txt': 'pierwszy', 'a\\b\\folder.1\\x': 'x' })
  245 |   const [file, folder] = (await put('N:\\a\\b\\raport.txt', 'N:\\a\\b\\folder.1')) as [string, string]
  246 |   lay({ 'a\\b\\raport.txt': 'drugi', 'a\\b\\folder.1\\y': 'y' })
  247 |   expect(await restore(file, folder)).toEqual([{ id: file, path: 'N:\\a\\b\\raport (przywrócone).txt', renamed: true }, { id: folder, path: 'N:\\a\\b\\folder.1 (przywrócone)', renamed: true }])
  248 |   expect(tree(DISK)).toMatchObject({ 'a\\b\\raport.txt': hash(Buffer.from('drugi')), 'a\\b\\raport (przywrócone).txt': hash(Buffer.from('pierwszy')), 'a\\b\\folder.1 (przywrócone)\\x': expect.any(String) })
  249 |   const [again] = (await put('N:\\a\\b\\raport.txt')) as [string]
  250 |   rmSync(`${DISK}\\a`, { recursive: true })
  251 |   expect(await restore(again)).toEqual([{ id: again, path: 'N:\\a\\b\\raport.txt' }])
  252 |   expect(tree(DISK)).toEqual({ a: 'folder', 'a\\b': 'folder', 'a\\b\\raport.txt': hash(Buffer.from('drugi')) })
  253 | })
  254 | 
  255 | test('sieć: długie ścieżki, nazwy z kropką i spacją na końcu, tylko do odczytu i dowiązania w środku', async () => {
  256 |   const deep = `${'długi folder numer '.repeat(6)}x\\`.repeat(4)
  257 |   lay({ [`dziwne\\${deep}plik.txt`]: 'daleko', 'dziwne\\kropka.': 'kropka', 'dziwne\\spacja ': 'spacja', 'dziwne\\zamknięty.txt': 'tylko do odczytu' }, DISK)
  258 |   lay({ 'cudze\\ważne.txt': 'nie moje' }, ROOT)
  259 |   symlinkSync(`${ROOT}\\cudze`, `${DISK}\\dziwne\\łącze`, 'junction')
  260 |   ps(`Set-ItemProperty -LiteralPath '${DISK}\\dziwne\\zamknięty.txt' IsReadOnly $true`)
  261 |   const before = tree(DISK, true)
  262 |   expect(await measure('N:\\dziwne\\łącze')).toMatchObject([{ code: 'odmowa' }])
  263 |   const [dot, space] = (await put('N:\\dziwne\\kropka.', 'N:\\dziwne\\spacja ')) as [string, string]
  264 |   expect((await restore(dot, space)).map((r) => r.path)).toEqual(['N:\\dziwne\\kropka.', 'N:\\dziwne\\spacja '])
  265 |   const [id] = (await put('N:\\dziwne')) as [string]
  266 |   expect(tree(DISK)).toEqual({})
  267 |   expect(await restore(id)).toEqual([{ id, path: 'N:\\dziwne' }])
  268 |   expect(tree(DISK, true)).toEqual(before)
  269 |   // Removed for good it goes whole, and what a link in it leads to stays.
  270 |   const [gone] = (await put('N:\\dziwne')) as [string]
  271 |   const r = await purge(await allowed(gone), gone)
> 272 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 5, results: [{ id: gone }] })
      |                                ^ Error: {"re":12,"ok":true,"files":4,"bytes":40,"results":[{"id":"siec-7823797e0b1d4e0eb938c78f7fcf2be8"}]}
  273 |   expect(tree(DISK)).toEqual({})
  274 |   expect(existsSync(HOLD)).toBe(false)
  275 |   expect(readFileSync(`${ROOT}\\cudze\\ważne.txt`, 'utf8')).toBe('nie moje')
  276 | })
  277 | 
  278 | test('sieć: litera i adres, dwie litery jednego udziału, litera do folderu w udziale', async () => {
  279 |   lay({ 'pod\\a.txt': 'a', 'pod\\b.txt': 'b', 'c.txt': 'c' })
  280 |   connect('M', SHARE)
  281 |   connect('P', `${SHARE}\\pod`)
  282 |   const [byAddress, byOther] = (await put(`${SHARE}\\c.txt`, 'M:\\pod\\a.txt')) as [string, string]
  283 |   const [below] = (await put('P:\\b.txt')) as [string]
  284 |   expect(existsSync(`${DISK}\\pod\\${FOLDER}\\${below.slice(5)}\\item`)).toBe(true)
  285 |   const p = await page()
  286 |   expect(p.gapsOf).toEqual([])
  287 |   // Once each, though the share has two letters.
  288 |   expect(p.items.map((i) => i.id).sort()).toEqual([byAddress, byOther, below].sort())
  289 |   expect(new Set(p.items.map((i) => i.share))).toEqual(new Set([SHARE, `${SHARE}\\pod`]))
  290 |   expect((await restore(byAddress, byOther, below)).map((r) => r.path?.slice(1))).toEqual([':\\c.txt', ':\\pod\\a.txt', ':\\b.txt'])
  291 |   expect(Object.keys(tree(DISK)).sort()).toEqual(['c.txt', 'pod', 'pod\\a.txt', 'pod\\b.txt'])
  292 |   // What lies on no letter would not be found again.
  293 |   share('rs-drugi', DISK)
  294 |   const [m] = await measure('\\\\localhost\\rs-drugi\\c.txt')
  295 |   expect(m).toMatchObject({ files: 1 })
  296 |   expect(await putAs([wish(m!)])).toEqual([{ path: '\\\\localhost\\rs-drugi\\c.txt', code: 'odmowa', error: expect.stringContaining('literą') }])
  297 |   for (const l of ['M', 'P']) disconnect(l)
  298 |   unshare('rs-drugi')
  299 | })
  300 | 
  301 | test('sieć: pomiar plików z sieci i z tego komputera w jednym pytaniu, w kolejności pytania', async () => {
  302 |   lay({ 'x.bin': 10_000 })
  303 |   lay({ 'tutejszy.bin': 5000 }, PLACE)
  304 |   const items = await measure('N:\\nie ma', `${PLACE}\\tutejszy.bin`, 'N:\\x.bin', `${PLACE}\\brak.bin`)
  305 |   expect(items).toMatchObject([{ path: 'N:\\nie ma', code: 'brak' }, { files: 1, stamp: expect.any(String) }, { files: 1, record: 0, seq: 0 }, { path: `${PLACE}\\brak.bin`, code: 'brak' }])
  306 |   expect(items[1]!.record).toBeGreaterThan(0)
  307 |   expect(items[2]!.newest).toBeGreaterThan(Date.now() - 60 * 60_000)
  308 |   rmSync(`${PLACE}\\tutejszy.bin`)
  309 | })
  310 | 
  311 | // ------------------------------------------------------------------ what stays
  312 | 
  313 | test('sieć: czego nie wolno ruszać, zostaje, a pomiar przed zabraniem odmawia tak samo', async () => {
  314 |   lay({ '#recycle\\a': 'a', 'x\\@eaDir\\b': 'b', 'kod\\.git\\HEAD': 'ref', 'kod\\src\\a.ts': 'a', 'w środku\\repo\\.git\\HEAD': 'ref', 'moje\\ważne\\c': 'c', 'Dropbox\\.dropbox.cache\\x': 'x', 'Dropbox\\plik': 'p', 'System Volume Information\\x': 'x' })
  315 |   symlinkSync(`${ROOT}\\cudze`, `${DISK}\\łącze`, 'junction')
  316 |   const before = tree(DISK)
  317 |   const refused = ['N:\\', 'N:\\#recycle', 'N:\\#recycle\\a', 'N:\\x\\@eaDir\\b', 'N:\\kod', 'N:\\kod\\.git', 'N:\\kod\\src', 'N:\\kod\\src\\a.ts', 'N:\\w środku', 'N:\\łącze', 'N:\\Dropbox\\plik', 'N:\\System Volume Information', 'N:\\x\\..\\kod', 'N:\\x:y', `N:\\${FOLDER}`]
  318 |   const leaving = (await good('files.measure', { paths: refused, leaving: true })).items as Measured[]
  319 |   const puts = await putAs(refused.map((path) => ({ path, record: 0, seq: 0, bytes: 0, files: 0, mtime: 0 })))
  320 |   for (const [i, path] of refused.entries()) {
  321 |     expect(leaving[i], path).toMatchObject({ path, code: 'odmowa' })
  322 |     expect(puts[i], path).toEqual({ path, code: 'odmowa', error: leaving[i]!.error })
  323 |   }
  324 |   const [mine, inside] = await measure('N:\\moje', 'N:\\moje\\ważne\\c')
  325 |   for (const keep of ['N:\\moje\\ważne', `${SHARE}\\moje`]) expect(await putAs([wish(mine!), wish(inside!)], [keep]), keep).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  326 |   expect(tree(DISK)).toEqual(before)
  327 |   expect(existsSync(HOLD)).toBe(false)
  328 |   // Outside the shares of the tests the test build does nothing at all.
  329 |   expect(await putAs([{ path: '\\\\localhost\\C$\\Windows\\win.ini', record: 0, seq: 0, bytes: 1, files: 1, mtime: 0 }])).toMatchObject([{ code: 'odmowa-test' }])
  330 | })
  331 | 
  332 | test('sieć: udostępniony dysk z Windowsem ma nietykalne te same foldery co dysk tego komputera', async () => {
  333 |   share('rs-system', 'C:\\')
  334 |   connect('P', '\\\\localhost\\rs-system')
  335 |   const places = ['Windows', 'Windows\\System32\\drivers\\etc\\hosts', 'Program Files', 'Program Files\\Common Files', 'ProgramData', 'Users', 'Users\\Public', 'Users\\Default\\NTUSER.DAT', '$Recycle.Bin', 'pagefile.sys', 'System Volume Information']
  336 |   const there = (await good('files.measure', { paths: places.map((p) => `P:\\${p}`), leaving: true })).items as Measured[]
  337 |   for (const [i, m] of there.entries()) expect(m.code, `${places[i]}: ${JSON.stringify(m)}`).toMatch(/^(odmowa|brak)$/)
  338 |   expect(there.filter((m) => m.code === 'brak').length).toBeLessThan(3)
  339 |   // The same through a letter that begins in the middle of that disk.
  340 |   disconnect('P')
  341 |   connect('P', '\\\\localhost\\rs-system\\Windows')
  342 |   expect(await measure('P:\\System32\\drivers\\etc\\hosts')).toMatchObject([{ code: 'odmowa' }])
  343 |   disconnect('P')
  344 |   unshare('rs-system')
  345 | })
  346 | 
  347 | test('sieć: rzecz inna niż w skanie zostaje na miejscu', async () => {
  348 |   lay({ ...FILM, 'plik.txt': 'jeden' })
  349 |   const [film, plik] = await measure('N:\\Filmy', 'N:\\plik.txt')
  350 |   const time = Math.floor(lstatSync(`${DISK}\\plik.txt`).mtimeMs / 1000) * 1000
  351 |   const { stamp: _, ...bare } = wish(plik!)
  352 |   const no = async (items: Partial<PutItem>[], code: string): Promise<void> => {
  353 |     const before = tree(DISK, true)
  354 |     expect(await putAs(items)).toEqual(items.map((i) => ({ path: i.path, code, error: expect.any(String) })))
  355 |     expect(tree(DISK, true)).toEqual(before)
  356 |     expect(existsSync(HOLD)).toBe(false)
  357 |   }
  358 |   await no([{ ...bare, mtime: time - 1000 }, { ...bare, bytes: bare.bytes + 4096, mtime: time }, { ...bare, files: 2, mtime: time }, { ...wish(film!), stamp: '0'.repeat(48) }], 'zmienione')
  359 |   await no([bare], 'argument')
  360 |   // As long as before and with the date of before: only the mark of the whole knows.
  361 |   utimesSync(`${DISK}\\Filmy\\napisy\\urlop.txt`, new Date(), new Date(Date.now() - 60_000))
  362 |   await no([wish(film!)], 'zmienione')
  363 |   writeFileSync('N:\\plik.txt', 'dwa!!')
  364 |   await no([wish(plik!)], 'zmienione')
  365 | })
  366 | 
  367 | test('sieć: otwarte pliki nie dają się zabrać, a po zamknięciu tak', async () => {
  368 |   lay({ ...FILM, 'plik.txt': 'jeden' })
  369 |   const items = await measure('N:\\Filmy', 'N:\\plik.txt')
  370 |   const before = tree(DISK)
  371 |   for (const from of [DISK, 'N:']) {
  372 |     // Node opens with every sharing, .NET with none: a program that lets others delete still keeps the folder where it is.
```