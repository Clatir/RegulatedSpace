# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> milczące połączenie nie trzyma usługi bez końca, a okno po długim czekaniu dalej ma pomocnika
- Location: tests\windows\helper.spec.ts:271:1

# Error details

```
Error: milczący

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  186 |   await ready()
  187 |   const pipe = await Pipe.open(TEST)
  188 |   const second = `$s = New-Object IO.Pipes.NamedPipeServerStream('${TEST.pipe}', 'InOut', 254); Say 'utworzony'`
  189 |   expect(psAs(owner, second)).toMatch(/BŁĄD/)
  190 |   expect(psAs(stranger, second)).toMatch(/BŁĄD/)
  191 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  192 |   pipe.close()
  193 | })
  194 | 
  195 | test('śmieci w potoku: odmowa, a usługa działa dalej', async () => {
  196 |   await ready()
  197 |   const before = service(TEST).pid
  198 |   const pipe = await Pipe.open(TEST)
  199 |   const bad = async (raw: string | Buffer): Promise<Line> => {
  200 |     const from = pipe.lines.length
  201 |     pipe.raw(raw)
  202 |     return pipe.until((l) => pipe.lines.indexOf(l) >= from)
  203 |   }
  204 |   expect(await bad('nie json\n')).toMatchObject({ re: 0, ok: false, code: 'argument' })
  205 |   expect(await bad('[]\n')).toMatchObject({ code: 'argument' })
  206 |   expect(await bad(`${'['.repeat(500_000)}\n`)).toMatchObject({ code: 'argument' })
  207 |   expect(await bad(`{"id":5,"cmd":"hello","a":${'{"a":'.repeat(100_000)}\n`)).toMatchObject({ code: 'argument' })
  208 |   expect(await bad(Buffer.from([0x7b, 0xff, 0xfe, 0x7d, 0x0a]))).toMatchObject({ code: 'argument' })
  209 |   expect(await bad('{"id":5}\n')).toMatchObject({ re: 5, code: 'nieznane' })
  210 |   expect(await bad('{"id":6,"cmd":["hello"]}\n')).toMatchObject({ re: 6, code: 'nieznane' })
  211 |   expect(await bad('{"id":7,"id":8,"cmd":"hello"}\n')).toMatchObject({ code: 'argument' })
  212 |   for (const cmd of ['Hello', 'hello ', 'run', 'svc', 'admin.run', 'scan.start\0']) expect(await pipe.ask(cmd), cmd).toMatchObject({ ok: false, code: 'nieznane' })
  213 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true, pid: before })
  214 |   pipe.close()
  215 | })
  216 | 
  217 | test('linia dłuższa niż 1 MB zamyka tylko to połączenie', async () => {
  218 |   await ready()
  219 |   const good = await Pipe.open(TEST)
  220 |   const long = await Pipe.open(TEST)
  221 |   long.raw(`{"id":1,"cmd":"hello","x":"${'a'.repeat(1024 * 1024)}"}\n`)
  222 |   expect(await long.gone()).toBe(true)
  223 |   expect(long.lines.filter((l) => l.ok)).toEqual([])
  224 |   const edge = `{"id":77,"cmd":"hello","x":"`
  225 |   good.raw(`${edge}${'a'.repeat(1024 * 1024 - edge.length - 2)}"}\n`)
  226 |   expect(await good.until((l) => l.re === 77)).toMatchObject({ ok: true })
  227 |   good.close()
  228 | })
  229 | 
  230 | test('milczący, urwany i nieczytający klient nie wstrzymuje innych', async () => {
  231 |   await ready()
  232 |   const silent = await Pipe.open(TEST)
  233 |   const half = await Pipe.open(TEST)
  234 |   half.raw('{"id":1,"cmd":"he')
  235 |   const deaf = await Pipe.open(TEST)
  236 |   deaf.socket.pause()
  237 |   for (let i = 0; i < 4000; i++) deaf.raw(`{"id":${i},"cmd":"hello"}\n`)
  238 |   const good = await Pipe.open(TEST)
  239 |   for (let i = 0; i < 20; i++) expect(await good.ask('hello', {}, 2000)).toMatchObject({ ok: true })
  240 |   // More clients than places: the newest always gets in, one of the silent ones goes.
  241 |   const crowd: Pipe[] = []
  242 |   for (let i = 0; i < 12; i++) {
  243 |     crowd.push(await Pipe.open(TEST))
  244 |     expect(await crowd[i]!.ask('hello', {}, 5000)).toMatchObject({ ok: true })
  245 |   }
  246 |   expect(await silent.gone()).toBe(true)
  247 |   for (const p of [silent, half, deaf, good, ...crowd]) p.close()
  248 | })
  249 | 
  250 | /** A question the service answers after 10 s: the disk of the test says nothing. */
  251 | const slowAnswer = (pipe: Pipe): Promise<Line> => pipe.ask('disks.health', { silent: 0 }, 30_000)
  252 | 
  253 | test('tłok w trakcie długiego polecenia: wypada milczący, a nie ten, kto czeka na odpowiedź', async () => {
  254 |   await ready()
  255 |   const waiting = await Pipe.open(TEST)
  256 |   const answer = slowAnswer(waiting).catch((e: Error) => ({ ok: false, error: e.message }) as Line)
  257 |   await sleep(500)
  258 |   // Heard of later than the one that waits, so by silence alone it would be the last to go.
  259 |   const silent = await Pipe.open(TEST)
  260 |   await silent.ask('hello')
  261 |   const crowd: Pipe[] = []
  262 |   for (let i = 0; i < 10; i++) {
  263 |     crowd.push(await Pipe.open(TEST))
  264 |     expect(await crowd[i]!.ask('hello', {}, 5000)).toMatchObject({ ok: true })
  265 |   }
  266 |   expect(await answer).toMatchObject({ ok: true })
  267 |   expect(await silent.gone()).toBe(true)
  268 |   for (const p of [waiting, silent, ...crowd]) p.close()
  269 | })
  270 | 
  271 | test('milczące połączenie nie trzyma usługi bez końca, a okno po długim czekaniu dalej ma pomocnika', async () => {
  272 |   await ready()
  273 |   await stopService(TEST)
  274 |   const short = `${TEST.data}\\krotkie-milczenie`
  275 |   writeFileSync(short, '')
  276 |   try {
  277 |     await startService(TEST)
  278 |     const window = Agent.open('helper-test')
  279 |     const first = await window.service('hello')
  280 |     expect(first).toMatchObject({ ok: true })
  281 |     const silent = await Pipe.open(TEST)
  282 |     const half = await Pipe.open(TEST)
  283 |     half.raw('{"id":1,"cmd":"he')
  284 |     const waiting = await Pipe.open(TEST)
  285 |     const answer = slowAnswer(waiting)
> 286 |     expect(await silent.gone(15_000), 'milczący').toBe(true)
      |                                                   ^ Error: milczący
  287 |     expect(await half.gone(5000), 'urwany').toBe(true)
  288 |     // Longer than anybody may be silent, but it is the service that is at work.
  289 |     expect(await answer).toMatchObject({ ok: true })
  290 |     expect(await untilState(TEST, 1, 30_000)).toMatchObject({ state: 1, win32: 0 })
  291 |     const later = await window.service('hello')
  292 |     expect(later).toMatchObject({ ok: true })
  293 |     expect(later.pid).not.toBe(first.pid)
  294 |     await window.close()
  295 |     for (const p of [silent, half, waiting]) p.close()
  296 |   } finally {
  297 |     ps(`Remove-Item '${short}' -Force -ErrorAction SilentlyContinue`)
  298 |     await stopService(TEST)
  299 |   }
  300 | })
  301 | 
  302 | test('scan.start przyjmuje tylko literę wewnętrznego dysku NTFS', async () => {
  303 |   await ready()
  304 |   const pipe = await Pipe.open(TEST)
  305 |   for (const letter of ['c', 'C:', 'C:\\', '', '..', '\\\\.\\PhysicalDrive0', 'CD', 7, null]) expect(await pipe.ask('scan.start', { letter }), String(letter)).toMatchObject({ ok: false, code: 'argument' })
  306 |   expect(await pipe.ask('scan.start', { letter: 'Q' })).toMatchObject({ ok: false, code: 'brak' })
  307 |   ps(`subst X: '${ROOT}'`)
  308 |   ps(`$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value; New-SmbShare -Name rs-test -Path '${ROOT}' -ReadAccess $all | Out-Null; net use Y: \\\\localhost\\rs-test | Out-Null`)
  309 |   try {
  310 |     for (const letter of ['X', 'Y']) expect((await pipe.ask('scan.start', { letter })).code, letter).toMatch(/^(brak|odmowa)$/)
  311 |     const agent = Agent.open('helper-test')
  312 |     const list = (await agent.ask('volumes')).volumes as Line[]
  313 |     expect(list.map((v) => v.letter)).not.toContain('X')
  314 |     expect(list.find((v) => v.letter === 'Y')).toMatchObject({ kind: 'network', method: 'walk', path: 'Y:\\' })
  315 |     await agent.close()
  316 |   } finally {
  317 |     ps(`subst X: /d; net use Y: /delete /y | Out-Null; Remove-SmbShare rs-test -Force`)
  318 |   }
  319 |   if (existsSync('D:\\')) expect(await pipe.ask('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'odmowa-test' })
  320 |   pipe.close()
  321 | })
  322 | 
  323 | test('skan: jeden naraz, przerwanie, rozłączenie klienta i cudze numery', async () => {
  324 |   const files = (): string[] => readdirSync(`${TEST.data}\\scans`)
  325 |   await ready()
  326 |   const pipe = await Pipe.open(TEST)
  327 |   const first = await pipe.ask('scan.start', { letter: 'C' })
  328 |   expect(first).toMatchObject({ ok: true })
  329 |   await pipe.until((l) => l.type === 'scan.progress')
  330 |   const other = await Pipe.open(TEST)
  331 |   expect(await other.ask('scan.start', { letter: 'C' })).toMatchObject({ ok: false, code: 'zajete' })
  332 |   expect(await other.ask('scan.cancel', { scanId: '0'.repeat(32) })).toMatchObject({ ok: false, code: 'brak' })
  333 |   expect(await pipe.ask('scan.cancel', { scanId: first.scanId })).toMatchObject({ ok: true })
  334 |   await pipe.until((l) => l.type === 'scan.cancelled' && l.scanId === first.scanId)
  335 |   expect(files()).toEqual([])
  336 |   for (const scanId of ['..\\config', '..\\..\\config.json', 'C:\\Windows\\win.ini', '', null, 5]) expect(await pipe.ask('scan.release', { scanId })).toMatchObject({ ok: false, code: 'argument' })
  337 |   expect(existsSync(`${TEST.data}\\config.json`)).toBe(true)
  338 | 
  339 |   await other.ask('scan.start', { letter: 'C' })
  340 |   await other.until((l) => l.type === 'scan.progress')
  341 |   other.close()
  342 |   let again = await pipe.ask('scan.start', { letter: 'C' })
  343 |   for (let i = 0; i < 40 && !again.ok; i++) {
  344 |     await sleep(500)
  345 |     again = await pipe.ask('scan.start', { letter: 'C' })
  346 |   }
  347 |   expect(again).toMatchObject({ ok: true })
  348 |   await pipe.ask('scan.cancel', { scanId: again.scanId })
  349 |   await pipe.until((l) => l.type === 'scan.cancelled' && l.scanId === again.scanId)
  350 |   expect(files()).toEqual([])
  351 |   pipe.close()
  352 | })
  353 | 
  354 | test('usługa zabita w trakcie skanu: agent sam kończy skan, a następne polecenie uruchamia ją od nowa', async () => {
  355 |   await ready()
  356 |   const agent = Agent.open('helper-test')
  357 |   const started = await agent.service('scan.start', { letter: 'C' })
  358 |   await agent.until((l) => l.type === 'scan.progress')
  359 |   const { pid } = service(TEST)
  360 |   run('taskkill.exe', ['/F', '/PID', String(pid)])
  361 |   expect(await agent.until((l) => l.type === 'scan.failed')).toMatchObject({ scanId: started.scanId, code: 'blad' })
  362 |   const hello = await agent.service('hello')
  363 |   expect(hello).toMatchObject({ ok: true })
  364 |   expect(hello.pid).not.toBe(pid)
  365 |   // What the killed one left is cleaned by the new one.
  366 |   expect(readdirSync(`${TEST.data}\\scans`)).toEqual([])
  367 |   await agent.close()
  368 | })
  369 | 
  370 | test('podstawiony potok: agent nic do niego nie mówi, a usługa nie rusza', async () => {
  371 |   await ready()
  372 |   await stopService(TEST)
  373 |   const done = `${SHARED}\\koniec`
  374 |   const heard = psAs(owner, `
  375 |     $s = New-Object IO.Pipes.NamedPipeServerStream('${TEST.pipe}', 'InOut', 1, 'Byte', 'Asynchronous'); Say 'czeka'
  376 |     $w = $s.WaitForConnectionAsync()
  377 |     while (-not (Test-Path '${done}')) { if ($w.IsCompleted) { $b = New-Object byte[] 100; $r = $s.ReadAsync($b, 0, 100); if ($r.Wait(2000)) { Say "bajty $($r.Result)" }; break }; Start-Sleep -Milliseconds 100 }
  378 |     while (-not (Test-Path '${done}')) { Start-Sleep -Milliseconds 100 }; $s.Dispose(); Say 'koniec'`, false)
  379 |   const said = (): string => (existsSync(heard) ? readFileSync(heard, 'utf8') : '')
  380 |   for (let i = 0; i < 100 && !said().includes('czeka'); i++) await sleep(200)
  381 |   expect(said()).toContain('czeka')
  382 |   const agent = Agent.open('helper-test')
  383 |   const r = await agent.service('hello')
  384 |   expect(r).toMatchObject({ ok: false })
  385 |   expect(r.error).toContain('Inny program zajął połączenie')
  386 |   expect(service(TEST)).toMatchObject({ state: 1, win32: 1066, specific: 42 })
```