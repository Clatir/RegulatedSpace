# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\samba.spec.ts >> samba: rs-samba-nowa: a folder where one may add and not remove is refused, and keeps nothing of the trial
- Location: tests\windows\samba.spec.ts:406:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Array [
    "nie zniknie",
+   "~RegulatedSpace proba 425135e1b1364df68942160e634bc0a4.tmp",
  ]
```

# Test source

```ts
  317 |         expect(behind(s, share, `\\${KEPT}/${ids[0]!.slice(5)}/item`)).toEqual(listed)
  318 |         expect(((await good('net.list', { offset: 0 })).items as QuarantineItem[]).map((i) => i.path).sort()).toEqual(paths)
  319 |         expect((await good('net.restore', { ids })).results).toEqual(ids.map((id, i) => ({ id, path: paths[i] })))
  320 |         expect(linux(s, `cd /dane/${share}; ls -A`).split('\n')).toEqual(['Album', 'jeden plik.bin'])
  321 |         expect(behind(s, share, 'Album')).toEqual(listed)
  322 |       })
  323 |       expect(leftovers(s, share)).toEqual([])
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
  397 |     await agent.until((l) => l.moveId === started.moveId && ended(l), MINUTE)
  398 |     connect(s, 'pelny')
  399 |     await looked()
  400 |     agent.child.kill('SIGKILL')
  401 |     await agent.gone()
  402 |     await expect.poll(() => leftovers(s, 'pelny'), { timeout: 10_000 }).toEqual([])
  403 |     expect(linux(s, 'ls -A /dane/pelny')).toBe('')
  404 |   })
  405 | 
  406 |   test(`samba: ${s.name}: a folder where one may add and not remove is refused, and keeps nothing of the trial`, async () => {
  407 |     connect(s, 'prawa')
  408 |     const [file, shut] = [`${HERE}\\do próby.txt`, `${LETTER}\\Tylko dodawanie`]
  409 |     writeFileSync(file, 'x')
  410 |     mkdirSync(shut)
  411 |     // Reading, writing and adding for everybody, and nothing else: icacls would leave the owner the full right Samba gave.
  412 |     ps(`$s = New-Object Security.AccessControl.DirectorySecurity; $s.SetSecurityDescriptorSddlForm('D:P(A;OICI;0x1201bf;;;WD)', 'Access'); [IO.Directory]::SetAccessControl('${shut}', $s)`)
  413 |     mkdirSync(`${shut}\\nie zniknie`)
  414 |     expect(() => rmdirSync(`${shut}\\nie zniknie`), 'prawa nie działają').toThrow()
  415 |     const r = await check(file, `${shut}\\do próby.txt`)
  416 |     console.log(JSON.stringify(r))
> 417 |     expect(linux(s, 'ls -AR "/dane/prawa/Tylko dodawanie"').split('\n').filter((l) => l && !l.endsWith(':'))).toEqual(['nie zniknie'])
      |                                                                                                               ^ Error: expect(received).toEqual(expected) // deep equality
  418 |     expect(r).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie pozwala Twojemu kontu tworzyć i usuwać plików') })
  419 |     linux(s, 'rm -r /dane/prawa/*')
  420 |   })
  421 | 
  422 |   test(`samba: ${s.name}: what leaves the quarantine for good is gone from the server, and the rest stays`, async () => {
  423 |     connect(s, 'pelny')
  424 |     const listed = here(album('Album'))
  425 |     for (const n of ['Album', 'Drugi']) cpSync(album('Album'), `${LETTER}\\${n}`, { recursive: true, preserveTimestamps: true })
  426 |     const [gone, stays] = (await put([`${LETTER}\\Album`, `${LETTER}\\Drugi`])) as [string, string]
  427 |     const w = (await good('net.weigh', { ids: [gone] })) as unknown as NetWeighed
  428 |     expect(w).toMatchObject({ files: 47, paths: [`${LETTER}\\Album`] })
  429 |     const t = await agent.service('net.ticket', { count: 1, files: w.files, bytes: w.bytes, paths: w.paths, proof: w.proof })
  430 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  431 |     const purge = (): Promise<Line> => agent.ask('net.purge', { ticketId: t.ticketId, ids: [gone] }, MINUTE)
  432 |     expect(await purge()).toMatchObject({ ok: false, code: 'zgoda' })
  433 |     // The account of CI is an administrator, so nobody has to click.
  434 |     expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(t.ticketId), '--summary', String(t.summary)])).toMatchObject({ code: 0 })
  435 |     const r = (await purge()) as Line & NetPurged
  436 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 47, bytes: w.bytes, results: [{ id: gone }] })
  437 |     expect(linux(s, `ls -A '/dane/pelny/${KEPT}'`)).toBe(stays.slice(5))
  438 |     expect((await good('net.restore', { ids: [stays] })).results).toEqual([{ id: stays, path: `${LETTER}\\Drugi` }])
  439 |     expect(behind(s, 'pelny', 'Drugi').filter((l) => !l.includes(' | folder | '))).toEqual(listed.filter((l) => !l.includes(' | folder | ')))
  440 |     linux(s, 'rm -r /dane/pelny/*')
  441 |   })
  442 | 
  443 |   test(`samba: ${s.name}: a move that was called off, or whose server went away, leaves the original and nothing half done`, async () => {
  444 |     connect(s, 'pelny')
  445 |     const folder = album('Album')
  446 |     const before = proba('picture', folder, 'exact')
  447 |     await test.step('przerwane', async () => {
  448 |       const r = await move(folder, `${LETTER}\\Album`, 'copied', (moveId) => agent.ask('move.cancel', { moveId }))
  449 |       expect(r, JSON.stringify(r)).toMatchObject({ type: 'move.cancelled' })
  450 |       expect(linux(s, 'ls -A /dane/pelny')).toBe('')
  451 |     })
  452 |     await test.step('serwer zamilkł i wrócił', async () => {
  453 |       let from = 0
  454 |       const r = await move(folder, `${LETTER}\\Album`, 'copied', () => {
  455 |         silence(s)
  456 |         from = Date.now()
  457 |       })
  458 |       console.log(`cisza: ${Date.now() - from} ms`, JSON.stringify(r))
  459 |       expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  460 |       expect(Date.now() - from).toBeLessThan(1.5 * MINUTE)
  461 |       speak(s)
  462 |       const copies = leftovers(s, 'pelny')
  463 |       // What stays is said by name.
  464 |       for (const c of copies) expect(String(r.error)).toContain(c.slice(2))
  465 |       linux(s, 'rm -rf /dane/pelny/~*')
  466 |     })
  467 |     await test.step('serwer wyłączony i włączony', async () => {
  468 |       let from = 0
  469 |       const r = await move(folder, `${LETTER}\\Album`, 'copied', () => {
  470 |         running.get(s.name)!.stdin!.end()
  471 |         linux(s, 'killall -KILL smbd; sleep 1')
  472 |         from = Date.now()
  473 |       })
  474 |       console.log(`wyłączony: ${Date.now() - from} ms`, JSON.stringify(r))
  475 |       expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
  476 |       await start(s)
  477 |       linux(s, 'rm -rf /dane/pelny/~*')
  478 |       await expect.poll(async () => (await check(folder, `${LETTER}\\Album`)).ok, { timeout: 1.5 * MINUTE, intervals: [2000] }).toBe(true)
  479 |       await done(folder, `${LETTER}\\Album`)
  480 |       linux(s, 'rm -rf /dane/pelny/Album')
  481 |     })
  482 |     expect(proba('picture', folder, 'exact'), 'oryginał').toBe(before)
  483 |   })
  484 | 
  485 |   test(`samba: ${s.name}: a full server says that it is full`, async () => {
  486 |     connect(s, 'maly')
  487 |     const [big, small] = [`${HERE}\\duży.bin`, `${HERE}\\średni.bin`]
  488 |     writeFileSync(big, Buffer.alloc(150 * MB, 1))
  489 |     writeFileSync(small, Buffer.alloc(50 * MB, 2))
  490 |     const said: string[] = []
  491 |     const no = (r: Line): void => void said.push(`${r.type ?? r.code}: ${String(r.error)}`)
  492 |     no(await move(big, `${LETTER}\\duży.bin`))
  493 |     // It fills up while the file is on its way.
  494 |     no(await move(small, `${LETTER}\\średni.bin`, 'checked', () => linux(s, 'dd if=/dev/zero of=/dane/maly/cudzy bs=1M 2>/dev/null || true')))
  495 |     expect(linux(s, 'ls -A /dane/maly')).toBe('cudzy')
  496 |     // There is no room even for the folder of the trial.
  497 |     linux(s, 'mkdir /dane/maly/cudze; cd /dane/maly/cudze; i=0; while mkdir $i 2>/dev/null; do i=$((i + 1)); done')
  498 |     no(await check(small, `${LETTER}\\średni.bin`))
  499 |     console.log(said.join('\n'))
  500 |     for (const t of said) expect.soft(t).toMatch(/miejsc/)
  501 |     expect(linux(s, 'ls -A /dane/maly')).toBe('cudze\ncudzy')
  502 |     linux(s, 'rm -r /dane/maly/cud*')
  503 |   })
  504 | }
  505 | 
  506 | test('samba: a file that grows past 4 GB on its way is tried in a folder of a new name', async () => {
  507 |   const s = SERVERS[1]!
  508 |   connect(s, 'pelny')
  509 |   const file = `${HERE}\\rosnie.bin`
  510 |   writeFileSync(file, 'x')
  511 |   // Without it the whole length would be written on both sides.
  512 |   expect(run('fsutil.exe', ['sparse', 'setflag', file])).toMatchObject({ code: 0 })
  513 |   linux(s, 'rm -f /tmp/koniec; : > /tmp/proby')
  514 |   const watch = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'while [ ! -e /tmp/koniec ]; do for f in /dane/pelny/~*proba*; do [ -e "$f" ] || continue; grep -qxF "$f" /tmp/proby || echo "$f" >> /tmp/proby; done; done'], { stdio: 'ignore', windowsHide: true })
  515 |   await sleep(2000)
  516 |   const from = Date.now()
  517 |   const r = await move(file, `${LETTER}\\rosnie.bin`, 'copied', () => truncateSync(file, 4 * 1024 * MB + 5))
```