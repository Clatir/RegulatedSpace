# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\samba.spec.ts >> samba: a file that grows past 4 GB on its way is tried in a folder of a new name
- Location: tests\windows\samba.spec.ts:506:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "type": "move.done",
+   "type": "move.failed",
  }
```

# Test source

```ts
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
  518 |   console.log(`ponad 4 GB: ${Date.now() - from} ms`, JSON.stringify(r))
  519 |   linux(s, 'touch /tmp/koniec')
  520 |   watch.kill()
> 521 |   expect(r).toMatchObject({ type: 'move.done' })
      |             ^ Error: expect(received).toMatchObject(expected)
  522 |   expect(linux(s, 'stat -c %s /dane/pelny/rosnie.bin')).toBe(String(4 * 1024 * MB + 5))
  523 |   // The first one may still be on its way out when the second one is made.
  524 |   const names = linux(s, 'cat /tmp/proby').split('\n')
  525 |   expect(names, names.join('\n')).toHaveLength(2)
  526 |   expect(leftovers(s, 'pelny')).toEqual([])
  527 |   linux(s, 'rm /dane/pelny/rosnie.bin')
  528 |   rmSync(file)
  529 | })
  530 | 
```