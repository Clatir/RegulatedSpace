# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: trwałe usunięcie tylko po zgodzie Windowsa, raz i tylko tego, o co pytał
- Location: tests\windows\siec.spec.ts:524:1

# Error details

```
Error: bilet bez zgody: {"re":6,"ok":false,"code":"brak","error":"Nie ma takiej operacji albo została już wykonana."}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "zgoda",
+   "code": "brak",
    "ok": false,
  }
```

# Test source

```ts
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
  475 |   say(`przerwane przenoszenie: ${puts} punktów, przywracanie: ${backs}`)
  476 | })
  477 | 
  478 | test('sieć: przerwane w każdym punkcie trwałe usuwanie da się dokończyć, a reszta jest cała', async () => {
  479 |   test.setTimeout(20 * 60_000)
  480 |   let points = 0
  481 |   for (let n = 1; ; n++) {
  482 |     lay({ ...FILM, 'zostaje.txt': 'x', 'drugi.txt': 'y', 'trzeci.txt': 'z' })
  483 |     const [film, second, third] = (await put('N:\\Filmy', 'N:\\drugi.txt', 'N:\\trzeci.txt')) as [string, string, string]
  484 |     const ticketId = await allowed(film, second)
  485 |     const whole = tree(`${held(film)}\\item`)
  486 |     const ended = await cut(n, 'net.purge', { ticketId, ids: [film, second] })
  487 |     const p = await page()
  488 |     expect(p.gaps, `punkt ${n}`).toEqual([])
  489 |     expect(tree(DISK), `punkt ${n}`).toEqual({ 'zostaje.txt': expect.any(String) })
  490 |     expect(p.items.map((i) => i.id), `punkt ${n}`).toContain(third)
  491 |     const left = p.items.filter((i) => i.id !== third)
  492 |     const rest = existsSync(`${held(film)}\\item`) ? tree(`${held(film)}\\item`) : {}
  493 |     for (const [f, what] of Object.entries(rest)) expect(whole[f], f).toBe(what)
  494 |     const seen = left.find((i) => i.id === film)
  495 |     if (seen) expect(seen.files, `punkt ${n}`).toBe(Object.values(rest).filter((v) => v !== 'folder').length)
  496 |     if (seen && seen.files < 4) expect(seen.partial).toBe(true)
  497 |     // The old consent is used up, or it is about something else by now.
  498 |     if (left.length) {
  499 |       expect(await purge(ticketId, ...left.map((i) => i.id))).toMatchObject({ ok: false })
  500 |       const r = await purge(await allowed(...left.map((i) => i.id)), ...left.map((i) => i.id))
  501 |       expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: left.reduce((a, i) => a + i.files, 0), bytes: left.reduce((a, i) => a + i.bytes, 0) })
  502 |     }
  503 |     expect(await restore(third)).toEqual([{ id: third, path: 'N:\\trzeci.txt' }])
  504 |     expect(existsSync(HOLD), `punkt ${n}: resztki`).toBe(false)
  505 |     if (ended) break
  506 |     points = n
  507 |   }
  508 |   expect(points).toBeGreaterThan(12)
  509 |   say(`przerwane usuwanie: ${points} punktów`)
  510 | })
  511 | 
  512 | // ------------------------------------------------------------------ S.2
  513 | 
  514 | const consentOf = (id: string): string => `${TEST.data}\\tickets\\${id}.allowed`
  515 | /** The same consent as if it had been given 11 minutes ago, signed as rs-admin signs it. */
  516 | function aged(id: string): void {
  517 |   const given = JSON.parse(readFileSync(consentOf(id), 'utf8')) as { ticket: string }
  518 |   const body = JSON.stringify({ ticket: given.ticket.replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`) }).slice(0, -1)
  519 |   const key = Buffer.from(ps(`[BitConverter]::ToString((Get-ItemProperty 'HKLM:\\SOFTWARE\\RegulatedSpace Test\\Signature').Key).Replace('-', '')`).trim(), 'hex')
  520 |   expect(key).toHaveLength(32)
  521 |   writeFileSync(consentOf(id), `${body},"signature":"${createHmac('sha256', key).update(`zgoda\n${body}`).digest('hex')}"}\n`)
  522 | }
  523 | 
  524 | test('sieć: trwałe usunięcie tylko po zgodzie Windowsa, raz i tylko tego, o co pytał', async () => {
  525 |   lay({ ...FILM, 'drugi.txt': 'y' })
  526 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  527 |   const w = await weigh(film)
  528 |   expect(w).toMatchObject({ files: 4, paths: ['N:\\Filmy'], proof: expect.stringMatching(/^[0-9a-f]{64}$/) })
  529 |   const [item] = (await list()).filter((i) => i.id === film)
  530 |   expect([w.files, w.bytes]).toEqual([item!.files, item!.bytes])
  531 |   const whole = tree(HOLD, true)
  532 |   const stays = async (why: string, code: string, ticketId: string, ...ids: string[]): Promise<void> => {
  533 |     const r = await purge(ticketId, ...ids)
> 534 |     expect(r, `${why}: ${JSON.stringify(r)}`).toMatchObject({ ok: false, code })
      |                                               ^ Error: bilet bez zgody: {"re":6,"ok":false,"code":"brak","error":"Nie ma takiej operacji albo została już wykonana."}
  535 |     expect(tree(HOLD, true), why).toEqual(whole)
  536 |   }
  537 |   const t = await ticket(w)
  538 |   expect(t.summary).toMatch(/^Usuń trwale z dysku sieciowego: 4.pliki, 2,9.MB$/)
  539 |   await stays('bilet bez zgody', 'zgoda', t.ticketId, film)
  540 |   await stays('zmyślony numer', 'zgoda', '0'.repeat(32), film)
  541 |   await stays('nie numer', 'argument', '..\\x', film)
  542 |   expect(consent(t)).toBe(0)
  543 |   // rs-admin itself removes nothing.
  544 |   expect(tree(HOLD, true)).toEqual(whole)
  545 |   await stays('zgoda na inną rzecz', 'zmienione', t.ticketId, second)
  546 |   await stays('ta zgoda jest już zużyta', 'zgoda', t.ticketId, film)
  547 |   const old = await allowed(film)
  548 |   aged(old)
  549 |   await stays('zgoda sprzed 11 minut', 'zgoda', old, film)
  550 |   // A consent for the quarantine of this computer is none for the network, and the other way round.
  551 |   expect(await agent.service('q.restore', { ticketId: await allowed(film) })).toMatchObject({ ok: false })
  552 |   expect(await pipe.ask('net.consent', { ticketId: await allowed(film), proof: '0'.repeat(64) })).toMatchObject({ ok: false, code: 'zmienione' })
  553 |   for (const args of [{}, { ticketId: 'x', proof: w.proof }, { ticketId: '0'.repeat(32), proof: 'x' }]) expect(await pipe.ask('net.consent', args)).toMatchObject({ ok: false, code: 'argument' })
  554 |   for (const args of [{}, { ...w, count: 0 }, { ...w, count: 1, files: -1 }, { ...w, count: 1, proof: 'x' }]) expect(await pipe.ask('net.ticket', args as unknown as Record<string, unknown>)).toMatchObject({ ok: false, code: 'argument' })
  555 | 
  556 |   const r = await purge(await allowed(film), film)
  557 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 4, bytes: w.bytes, results: [{ id: film }] })
  558 |   expect((await list()).map((i) => i.id)).toEqual([second])
  559 |   expect(readdirSync(HOLD)).toEqual([second.slice(5)])
  560 | })
  561 | 
  562 | test('sieć: rzecz zmieniona po zgodzie zostaje', async () => {
  563 |   lay({ ...FILM, 'drugi.txt': 'y' })
  564 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  565 |   const inside = `${held(film)}\\item\\napisy`
  566 |   for (const [what, change, undo] of [
  567 |     ['nowy plik', () => writeFileSync(`${inside}\\nowy.txt`, 'nowy'), () => rmSync(`${inside}\\nowy.txt`)],
  568 |     ['inna treść', () => appendFileSync(`${inside}\\urlop.txt`, '!'), () => undefined]
  569 |   ] as const) {
  570 |     const ticketId = await allowed(film, second)
  571 |     change()
  572 |     const whole = tree(HOLD)
  573 |     const r = await purge(ticketId, film, second)
  574 |     expect(r, `${what}: ${JSON.stringify(r)}`).toMatchObject({ ok: false, code: 'zmienione' })
  575 |     expect(tree(HOLD), what).toEqual(whole)
  576 |     undo()
  577 |   }
  578 |   // Nobody can tell what it is now, so it is not weighed either; the way back is open.
  579 |   expect(await agent.ask('net.weigh', { ids: [film] })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringContaining('N:\\Filmy') })
  580 |   expect(await restore(film)).toEqual([{ id: film, path: 'N:\\Filmy' }])
  581 | 
  582 |   // At the last moment: after the agent has weighed it once more and Windows' word is used up.
  583 |   lay({ 'a\\1.txt': '1', 'a\\2.txt': '2', 'a\\3.txt': '3' })
  584 |   const [a] = (await put('N:\\a')) as [string]
  585 |   const ticketId = await allowed(a, second)
  586 |   point({ pause: 'net.purge.begun', ms: 4000 })
  587 |   const asked = purge(ticketId, a, second)
  588 |   while (!existsSync(`${POINT}.here`)) await sleep(50)
  589 |   writeFileSync(`${held(a)}\\item\\2.txt`, 'zmienione w ostatniej chwili')
  590 |   writeFileSync(`${held(a)}\\item\\4.txt`, 'nowy')
  591 |   const r = await asked
  592 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: `siec-${a.slice(5)}`, code: 'czesciowo', error: expect.any(String) }, { id: second }] })
  593 |   expect(Object.keys(tree(`${held(a)}\\item`))).toEqual(['2.txt', '4.txt'])
  594 |   expect(await list()).toMatchObject([{ id: a, partial: true, files: 2 }])
  595 |   // What came after the removal began is not a rest of it.
  596 |   expect(await agent.ask('net.weigh', { ids: [a] })).toMatchObject({ ok: false, code: 'zmienione' })
  597 |   expect(await restore(a)).toEqual([{ id: a, path: 'N:\\a' }])
  598 | })
  599 | 
  600 | test('sieć: otwarty plik zostaje po zgodzie w kwarantannie, a reszta znika', async () => {
  601 |   lay(FILM)
  602 |   const [film] = (await put('N:\\Filmy')) as [string]
  603 |   const ticketId = await allowed(film)
  604 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(film)}\\item\\urlop.mkv', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  605 |   await new Promise((r) => hold.stdout!.once('data', r))
  606 |   const r = await purge(ticketId, film)
  607 |   hold.kill()
  608 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: film, code: 'czesciowo', error: expect.stringContaining('otwarte') }] })
  609 |   expect(await list()).toMatchObject([{ id: film, partial: true, files: 1, path: 'N:\\Filmy' }])
  610 |   await sleep(500)
  611 |   expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 1, results: [{ id: film }] })
  612 |   expect(existsSync(HOLD)).toBe(false)
  613 | })
  614 | 
  615 | // ------------------------------------------------------------------ S.3
  616 | 
  617 | test('sieć: cudze i nieczytelne rzeczy to zdanie, a nie pozycja, i nic ich nie rusza', async () => {
  618 |   lay({ 'moje.txt': 'm', 'cudze.txt': 'c', 'zepsute.txt': 'z', 'bez opisu.txt': 'b', 'dowiązanie.txt': 'd' })
  619 |   const [mine, other, broken, bare, link] = (await put('N:\\moje.txt', 'N:\\cudze.txt', 'N:\\zepsute.txt', 'N:\\bez opisu.txt', 'N:\\dowiązanie.txt')) as [string, string, string, string, string]
  620 |   const metaOf = (id: string): string => `${held(id)}\\meta.json`
  621 |   writeFileSync(metaOf(other), readFileSync(metaOf(other), 'utf8').replace(me, owner.sid))
  622 |   writeFileSync(metaOf(broken), readFileSync(metaOf(broken), 'utf8').replace('"rel":"zepsute.txt"', '"rel":"..\\\\..\\\\Windows"'))
  623 |   rmSync(metaOf(bare))
  624 |   rmSync(`${held(link)}\\item`)
  625 |   symlinkSync(`${ROOT}\\cudze`, `${held(link)}\\item`, 'junction')
  626 |   mkdirSync(`${HOLD}\\nie nasze`)
  627 |   const before = tree(HOLD)
  628 |   const p = await page()
  629 |   expect(p.items.map((i) => i.id)).toEqual([mine])
  630 |   expect(p.total).toBe(1)
  631 |   const words = p.gaps.join('\n')
  632 |   expect(p.gaps, words).toHaveLength(5)
  633 |   expect(words).toContain(`W „N:\\${FOLDER}” leży 1 rzecz z innego konta.`)
  634 |   expect(new Set(p.gapsOf.map((g) => g.share))).toEqual(new Set([SHARE]))
```