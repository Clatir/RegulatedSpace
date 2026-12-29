# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: otwarte pliki nie dają się zabrać, a po zamknięciu tak
- Location: tests\windows\siec.spec.ts:367:1

# Error details

```
Error: C:\rs-test\siec

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Array [
    Object {
-     "code": "uzywane",
-     "error": StringContaining "otwarte",
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
      "path": "N:\\Filmy",
    },
  ]
```

# Test source

```ts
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
  373 |     const inside = openSync(`${from}\\Filmy\\napisy\\urlop.txt`, 'r')
> 374 |     expect(await putAs([wish(items[0]!)]), from).toEqual([{ path: 'N:\\Filmy', code: 'uzywane', error: expect.stringContaining('otwarte') }])
      |                                                  ^ Error: C:\rs-test\siec
  375 |     closeSync(inside)
  376 |     const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${from}\\plik.txt', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  377 |     await new Promise((r) => hold.stdout!.once('data', r))
  378 |     expect(await putAs([wish(items[1]!)]), from).toEqual([{ path: 'N:\\plik.txt', code: 'uzywane', error: expect.stringContaining('otwarte') }])
  379 |     hold.kill()
  380 |     await sleep(500)
  381 |     expect(tree(DISK)).toEqual(before)
  382 |     expect(existsSync(HOLD)).toBe(false)
  383 |   }
  384 |   const ids = (await putAs(items.map(wish))).map((r) => r.id!)
  385 |   expect(ids.every(Boolean)).toBe(true)
  386 |   // The place it goes back to is held by its own name, and the thing in the quarantine is open.
  387 |   const f = openSync(`${held(ids[0]!)}\\item\\napisy\\urlop.txt`, 'r')
  388 |   expect(await restore(...ids)).toEqual([{ id: ids[0], code: 'uzywane', error: expect.any(String) }, { id: ids[1], path: 'N:\\plik.txt' }])
  389 |   closeSync(f)
  390 |   expect(await restore(ids[0]!)).toEqual([{ id: ids[0], path: 'N:\\Filmy' }])
  391 |   expect(tree(DISK)).toEqual(before)
  392 | })
  393 | 
  394 | test('sieć: dysk tylko do odczytu odmawia zdaniem o serwerze, a nie zgodą Windowsa', async () => {
  395 |   lay({ 'plik.txt': 'jeden' })
  396 |   share('rs-czytanie', DISK, 'ReadAccess')
  397 |   connect('P', '\\\\localhost\\rs-czytanie')
  398 |   const [m] = await measure('P:\\plik.txt')
  399 |   expect(m).toMatchObject({ files: 1 })
  400 |   expect(await putAs([wish(m!)])).toEqual([{ path: 'P:\\plik.txt', code: 'odmowa', error: expect.stringMatching(/serwer nie pozwala/i) }])
  401 |   expect(tree(DISK)).toEqual({ 'plik.txt': expect.any(String) })
  402 |   expect(existsSync(HOLD)).toBe(false)
  403 |   expect((await page()).gaps).toEqual([])
  404 |   disconnect('P')
  405 |   unshare('rs-czytanie')
  406 | })
  407 | 
  408 | test('sieć: plik z drugą nazwą poza folderem jest policzony jak w skanie', async () => {
  409 |   lay({ 'a\\film.bin': 500_000, 'b\\inny.txt': 'x' })
  410 |   linkSync(`${DISK}\\a\\film.bin`, `${DISK}\\b\\film.bin`)
  411 |   const { view } = await scan('N:\\', 'siec-nazwy')
  412 |   const b = view.row(at(view, 'N:\\b'))
  413 |   const a = view.row(at(view, 'N:\\a'))
  414 |   // The scan counts it in one of the two folders only.
  415 |   expect(a.files + b.files).toBe(2)
  416 |   const results = await putAs([a, b].map((r) => ({ path: r.path, record: 0, seq: 0, bytes: r.alloc, files: r.files })))
  417 |   expect(results.filter((r) => !r.id), JSON.stringify(results)).toEqual([])
  418 |   expect(results.filter((r) => r.shared)).toHaveLength(1)
  419 |   expect((await restore(...results.map((r) => r.id!))).filter((r) => r.error)).toEqual([])
  420 | })
  421 | 
  422 | // ------------------------------------------------------------------ cut off
  423 | 
  424 | /** Asks and dies at the point; true = the operation had no such point any more and ended by itself. */
  425 | async function cut(crash: number | string, cmd: string, args: Record<string, unknown>): Promise<boolean> {
  426 |   point({ crash })
  427 |   const answer = await agent.ask(cmd, args, LONG).catch(() => null)
  428 |   point(null)
  429 |   if (answer) {
  430 |     expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true })
  431 |     return true
  432 |   }
  433 |   expect(agent.closed).toBe(true)
  434 |   await fresh()
  435 |   return false
  436 | }
  437 | 
  438 | test('sieć: przerwane w każdym punkcie przenoszenie i przywracanie nie gubi niczego', async () => {
  439 |   test.setTimeout(20 * 60_000)
  440 |   const all = { ...FILM, 'a\\raport.txt': 'Raport' }
  441 |   lay(all)
  442 |   const before = tree(DISK, true)
  443 |   const items = (await measure('N:\\Filmy', 'N:\\a\\raport.txt')).map(wish)
  444 |   let puts = 0
  445 |   for (let n = 1; ; n++) {
  446 |     const ended = await cut(n, 'net.put', { items, reason: 'Test', keep: [] })
  447 |     // Each thing whole in exactly one of its two places, and the list knows which.
  448 |     const kept = await page()
  449 |     expect(kept.gaps, `punkt ${n}`).toEqual([])
  450 |     const lying = kept.items.map((i) => i.path)
  451 |     const here = tree(DISK, true)
  452 |     for (const [path, name] of [['N:\\Filmy', 'Filmy'], ['N:\\a\\raport.txt', 'a\\raport.txt']] as const) expect(Object.hasOwn(here, name), `punkt ${n}: ${path}`).toBe(!lying.includes(path))
  453 |     if (!lying.length) expect(existsSync(HOLD), `punkt ${n}: resztki`).toBe(false)
  454 |     else expect(readdirSync(HOLD), `punkt ${n}`).toHaveLength(lying.length)
  455 |     if (lying.length) expect((await restore(...kept.items.map((i) => i.id))).filter((r) => r.error), `punkt ${n}`).toEqual([])
  456 |     expect(tree(DISK, true), `punkt ${n}`).toEqual(before)
  457 |     if (ended) break
  458 |     puts = n
  459 |   }
  460 |   expect(puts).toBeGreaterThan(10)
  461 |   let backs = 0
  462 |   for (let n = 1; ; n++) {
  463 |     const ids = await put('N:\\Filmy', 'N:\\a\\raport.txt')
  464 |     rmSync(`${DISK}\\a`, { recursive: true })
  465 |     const ended = await cut(n, 'net.restore', { ids })
  466 |     const kept = await list()
  467 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error), `punkt ${n}`).toEqual([])
  468 |     const now = tree(DISK)
  469 |     expect(now, `punkt ${n}`).toEqual(Object.fromEntries(Object.entries(before).map(([p, v]) => [p, v.split(' ')[0]])))
  470 |     expect(existsSync(HOLD), `punkt ${n}: resztki`).toBe(false)
  471 |     if (ended) break
  472 |     backs = n
  473 |   }
  474 |   expect(backs).toBeGreaterThan(8)
```