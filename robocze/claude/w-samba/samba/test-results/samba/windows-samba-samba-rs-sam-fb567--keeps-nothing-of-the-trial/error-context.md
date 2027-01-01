# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\samba.spec.ts >> samba: rs-samba-nowa: a folder where one may add and not remove is refused, and keeps nothing of the trial
- Location: tests\windows\samba.spec.ts:411:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Array [
    "nie zniknie",
+   "~RegulatedSpace proba f09c1e21ad3c407db1d247f0344a19b8.tmp",
  ]

Call Log:
- Timeout 60000ms exceeded while waiting on the predicate
```

# Test source

```ts
  324 |       linux(s, `rm -rf /dane/${share}/Album "/dane/${share}/jeden plik.bin"`)
  325 |       rmSync(BACK, { recursive: true })
  326 |       mkdirSync(BACK)
  327 |     })
  328 | 
  329 | for (const s of SERVERS) {
  330 |   test(`samba: ${s.name}: a server that goes silent during the trial keeps no folder of it once it answers`, async () => {
  331 |     connect(s, 'pelny')
  332 |     const file = `${HERE}\\do próby.txt`
  333 |     writeFileSync(file, 'x')
  334 |     // Stopped the moment the folder of the trial appears.
  335 |     const caught = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'while :; do for f in /dane/pelny/~*; do [ -e "$f" ] && killall -STOP smbd && exit 0; done; done'], { stdio: 'ignore', windowsHide: true })
  336 |     await sleep(2000)
  337 |     const from = Date.now()
  338 |     const r = await check(file, `${LETTER}\\do próby.txt`)
  339 |     console.log(`cisza w próbie: ${Date.now() - from} ms`, JSON.stringify(r))
  340 |     caught.kill()
  341 |     expect(r).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('nie odpowiada') })
  342 |     // src/main/helper/client.ts gives move.check 30 seconds.
  343 |     expect(Date.now() - from).toBeLessThan(30_000)
  344 |     const [stayed] = leftovers(s, 'pelny')
  345 |     expect(stayed, 'test niczego nie złapał').toBeTruthy()
  346 |     // Where it lies, for whoever wonders what it is.
  347 |     await agent.until((l) => l.type === 'log' && String(l.message).includes(`${LETTER}\\${stayed!.slice(2)}`), 5000)
  348 |     speak(s)
  349 |     await expect.poll(() => leftovers(s, 'pelny'), { timeout: 2 * MINUTE, intervals: [1000] }).toEqual([])
  350 |     console.log(`zniknął po ${Date.now() - from} ms`)
  351 |     await done(file, `${LETTER}\\do próby.txt`)
  352 |     linux(s, `rm '/dane/pelny/do próby.txt'`)
  353 |   })
  354 | 
  355 |   test(`samba: ${s.name}: of a trial whose server was killed nothing stays once it is back`, async () => {
  356 |     connect(s, 'pelny')
  357 |     const [file, to] = [`${HERE}\\do próby.txt`, `${LETTER}\\do próby.txt`]
  358 |     writeFileSync(file, 'x')
  359 |     for (const who of ['ten sam program', 'następna próba'])
  360 |       await test.step(who, async () => {
  361 |         // Killed while the things of the trial lie in its folder: no server is left to take them away.
  362 |         const caught = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'while :; do for f in /dane/pelny/~*/a; do [ -e "$f" ] && killall -KILL smbd && exit 0; done; done'], { stdio: 'ignore', windowsHide: true })
  363 |         await sleep(2000)
  364 |         const r = await check(file, to)
  365 |         caught.kill()
  366 |         expect(r, JSON.stringify(r)).toMatchObject({ ok: false, code: 'blad' })
  367 |         console.log(`zabity w próbie (${who}): ${String(r.error)}\n${linux(s, 'cd /dane/pelny; find . -mindepth 2')}`)
  368 |         expect(leftovers(s, 'pelny'), 'test niczego nie złapał').toHaveLength(1)
  369 |         if (who === 'następna próba') {
  370 |           agent.child.kill('SIGKILL')
  371 |           await agent.gone()
  372 |           agent = Agent.open('helper-test')
  373 |           expect(await agent.ask('init')).toMatchObject({ ok: true })
  374 |         }
  375 |         running.get(s.name)!.stdin!.end()
  376 |         await start(s)
  377 |         if (who === 'następna próba') await expect.poll(async () => (await check(file, to)).ok, { timeout: 1.5 * MINUTE, intervals: [2000] }).toBe(true)
  378 |         await expect.poll(() => leftovers(s, 'pelny'), { timeout: 2 * MINUTE, intervals: [1000] }).toEqual([])
  379 |       })
  380 |   })
  381 | 
  382 |   test(`samba: ${s.name}: the folder of the trial goes with the connection and with the program`, async () => {
  383 |     connect(s, 'pelny')
  384 |     const [file, to] = [`${HERE}\\do próby.txt`, `${LETTER}\\do próby.txt`]
  385 |     writeFileSync(file, 'x')
  386 |     const looked = async (): Promise<Line> => {
  387 |       const started = await good('move.start', { path: file, to, test: limits(file, to, 'looked') })
  388 |       await agent.until((l) => l.moveId === started.moveId && l.type === 'move.test')
  389 |       expect(leftovers(s, 'pelny')).toHaveLength(1)
  390 |       return started
  391 |     }
  392 |     const started = await looked()
  393 |     away()
  394 |     // By itself: the program is still waiting for the test.
  395 |     await expect.poll(() => leftovers(s, 'pelny'), { timeout: 10_000 }).toEqual([])
  396 |     await agent.ask('move.test.go')
  397 |     const r = await agent.until((l) => l.moveId === started.moveId && ended(l), MINUTE)
  398 |     console.log(JSON.stringify(r))
  399 |     // Whole or not at all, and the original is still here.
  400 |     expect(linux(s, 'ls -A /dane/pelny')).toBe(r.type === 'move.done' ? 'do próby.txt' : '')
  401 |     expect(existsSync(file)).toBe(true)
  402 |     linux(s, "rm -f '/dane/pelny/do próby.txt'")
  403 |     connect(s, 'pelny')
  404 |     await looked()
  405 |     agent.child.kill('SIGKILL')
  406 |     await agent.gone()
  407 |     await expect.poll(() => leftovers(s, 'pelny'), { timeout: 10_000 }).toEqual([])
  408 |     expect(linux(s, 'ls -A /dane/pelny')).toBe('')
  409 |   })
  410 | 
  411 |   test(`samba: ${s.name}: a folder where one may add and not remove is refused, and keeps nothing of the trial`, async () => {
  412 |     connect(s, 'prawa')
  413 |     const [file, shut] = [`${HERE}\\do próby.txt`, `${LETTER}\\Tylko dodawanie`]
  414 |     writeFileSync(file, 'x')
  415 |     mkdirSync(shut)
  416 |     // Reading, writing and adding for everybody, and nothing else: icacls would leave the owner the full right Samba gave.
  417 |     ps(`$s = New-Object Security.AccessControl.DirectorySecurity; $s.SetSecurityDescriptorSddlForm('D:P(A;OICI;0x1201bf;;;WD)', 'Access'); [IO.Directory]::SetAccessControl('${shut}', $s)`)
  418 |     mkdirSync(`${shut}\\nie zniknie`)
  419 |     expect(() => rmdirSync(`${shut}\\nie zniknie`), 'prawa nie działają').toThrow()
  420 |     const r = await check(file, `${shut}\\do próby.txt`)
  421 |     const since = Date.now()
  422 |     const rest = (): string[] => linux(s, 'ls -AR "/dane/prawa/Tylko dodawanie"').split('\n').filter((l) => l && !l.endsWith(':'))
  423 |     console.log(JSON.stringify(r), rest().join(' | '), linux(s, 'smbstatus -L 2>&1 | tail -n +4 || true'))
> 424 |     await expect.poll(rest, { timeout: MINUTE, intervals: [500] }).toEqual(['nie zniknie'])
      |                                                                    ^ Error: expect(received).toEqual(expected) // deep equality
  425 |     console.log(`po ${Date.now() - since} ms`)
  426 |     expect(r).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie pozwala Twojemu kontu tworzyć i usuwać plików') })
  427 |     linux(s, 'rm -r /dane/prawa/*')
  428 |   })
  429 | 
  430 |   test(`samba: ${s.name}: what leaves the quarantine for good is gone from the server, and the rest stays`, async () => {
  431 |     connect(s, 'pelny')
  432 |     const listed = here(album('Album'))
  433 |     for (const n of ['Album', 'Drugi']) cpSync(album('Album'), `${LETTER}\\${n}`, { recursive: true, preserveTimestamps: true })
  434 |     const [gone, stays] = (await put([`${LETTER}\\Album`, `${LETTER}\\Drugi`])) as [string, string]
  435 |     const w = (await good('net.weigh', { ids: [gone] })) as unknown as NetWeighed
  436 |     expect(w).toMatchObject({ files: 47, paths: [`${LETTER}\\Album`] })
  437 |     const t = await agent.service('net.ticket', { count: 1, files: w.files, bytes: w.bytes, paths: w.paths, proof: w.proof })
  438 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  439 |     const purge = (): Promise<Line> => agent.ask('net.purge', { ticketId: t.ticketId, ids: [gone] }, MINUTE)
  440 |     expect(await purge()).toMatchObject({ ok: false, code: 'zgoda' })
  441 |     // The account of CI is an administrator, so nobody has to click.
  442 |     expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(t.ticketId), '--summary', String(t.summary)])).toMatchObject({ code: 0 })
  443 |     const r = (await purge()) as Line & NetPurged
  444 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 47, bytes: w.bytes, results: [{ id: gone }] })
  445 |     expect(linux(s, `ls -A '/dane/pelny/${KEPT}'`)).toBe(stays.slice(5))
  446 |     expect((await good('net.restore', { ids: [stays] })).results).toEqual([{ id: stays, path: `${LETTER}\\Drugi` }])
  447 |     expect(behind(s, 'pelny', 'Drugi').filter((l) => !l.includes(' | folder | '))).toEqual(listed.filter((l) => !l.includes(' | folder | ')))
  448 |     linux(s, 'rm -r /dane/pelny/*')
  449 |   })
  450 | 
  451 |   test(`samba: ${s.name}: a move that was called off, or whose server went away, leaves the original and nothing half done`, async () => {
  452 |     connect(s, 'pelny')
  453 |     const folder = album('Album')
  454 |     const before = proba('picture', folder, 'exact')
  455 |     await test.step('przerwane', async () => {
  456 |       const r = await move(folder, `${LETTER}\\Album`, 'copied', (moveId) => agent.ask('move.cancel', { moveId }))
  457 |       expect(r, JSON.stringify(r)).toMatchObject({ type: 'move.cancelled' })
  458 |       expect(linux(s, 'ls -A /dane/pelny')).toBe('')
  459 |     })
  460 |     await test.step('serwer zamilkł i wrócił', async () => {
  461 |       let from = 0
  462 |       const r = await move(folder, `${LETTER}\\Album`, 'copied', () => {
  463 |         silence(s)
  464 |         from = Date.now()
  465 |       })
  466 |       console.log(`cisza: ${Date.now() - from} ms`, JSON.stringify(r))
  467 |       expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  468 |       expect(Date.now() - from).toBeLessThan(1.5 * MINUTE)
  469 |       speak(s)
  470 |       const copies = leftovers(s, 'pelny')
  471 |       // What stays is said by name.
  472 |       for (const c of copies) expect(String(r.error)).toContain(c.slice(2))
  473 |       linux(s, 'rm -rf /dane/pelny/~*')
  474 |     })
  475 |     await test.step('serwer wyłączony i włączony', async () => {
  476 |       let from = 0
  477 |       const r = await move(folder, `${LETTER}\\Album`, 'copied', () => {
  478 |         running.get(s.name)!.stdin!.end()
  479 |         linux(s, 'killall -KILL smbd; sleep 1')
  480 |         from = Date.now()
  481 |       })
  482 |       console.log(`wyłączony: ${Date.now() - from} ms`, JSON.stringify(r))
  483 |       expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  484 |       await start(s)
  485 |       linux(s, 'rm -rf /dane/pelny/~*')
  486 |       await expect.poll(async () => (await check(folder, `${LETTER}\\Album`)).ok, { timeout: 1.5 * MINUTE, intervals: [2000] }).toBe(true)
  487 |       await done(folder, `${LETTER}\\Album`)
  488 |       linux(s, 'rm -rf /dane/pelny/Album')
  489 |     })
  490 |     expect(proba('picture', folder, 'exact'), 'oryginał').toBe(before)
  491 |   })
  492 | 
  493 |   test(`samba: ${s.name}: a full server says that it is full`, async () => {
  494 |     connect(s, 'maly')
  495 |     const [big, small] = [`${HERE}\\duży.bin`, `${HERE}\\średni.bin`]
  496 |     writeFileSync(big, Buffer.alloc(150 * MB, 1))
  497 |     writeFileSync(small, Buffer.alloc(50 * MB, 2))
  498 |     const said: string[] = []
  499 |     const no = (r: Line): void => void said.push(`${r.type ?? r.code}: ${String(r.error)}`)
  500 |     no(await move(big, `${LETTER}\\duży.bin`))
  501 |     // It fills up while the file is on its way.
  502 |     no(await move(small, `${LETTER}\\średni.bin`, 'checked', () => linux(s, 'dd if=/dev/zero of=/dane/maly/cudzy bs=1M 2>/dev/null || true')))
  503 |     expect(linux(s, 'ls -A /dane/maly')).toBe('cudzy')
  504 |     // There is no room even for the folder of the trial.
  505 |     linux(s, 'mkdir /dane/maly/cudze; cd /dane/maly/cudze; i=0; while mkdir $i 2>/dev/null; do i=$((i + 1)); done')
  506 |     no(await check(small, `${LETTER}\\średni.bin`))
  507 |     console.log(said.join('\n'))
  508 |     for (const t of said) expect.soft(t).toMatch(/miejsc/)
  509 |     expect(linux(s, 'ls -A /dane/maly')).toBe('cudze\ncudzy')
  510 |     linux(s, 'rm -r /dane/maly/cud*')
  511 |   })
  512 | }
  513 | 
  514 | test('samba: a file that grows past 4 GB on its way is tried in a folder of a new name', async () => {
  515 |   const s = SERVERS[1]!
  516 |   connect(s, 'pelny')
  517 |   // In a folder: a file that moves alone and has changed is not copied again.
  518 |   const folder = `${HERE}\\Rosnący`
  519 |   const file = `${folder}\\rosnie.bin`
  520 |   mkdirSync(folder)
  521 |   writeFileSync(file, 'x')
  522 |   // Without it the whole length would be written on both sides.
  523 |   expect(run('fsutil.exe', ['sparse', 'setflag', file])).toMatchObject({ code: 0 })
  524 |   linux(s, 'rm -f /tmp/koniec; : > /tmp/proby')
```