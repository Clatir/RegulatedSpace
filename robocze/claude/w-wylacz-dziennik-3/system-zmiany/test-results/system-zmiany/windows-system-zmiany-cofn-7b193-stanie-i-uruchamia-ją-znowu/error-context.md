# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-cofnij.spec.ts >> zatrzymanie usługi, która nie odpowiada Windowsowi: wpis zostaje, a „Cofnij” czeka, aż stanie, i uruchamia ją znowu
- Location: tests\windows\system-zmiany-cofnij.spec.ts:418:1

# Error details

```
Error: {"re":95,"ok":true,"running":false,"trouble":null,"change":{"id":"61117983986a4e7fb950d443a2f433a7","at":1798505761804,"what":"stop","target":"service:RsCofWisi","name":"RS usługa RsCofWisi","summary":"Zatrzymanie usługi „RS usługa RsCofWisi” (RsCofWisi). Jej start się nie zmienił.","delayMinutes":null,"state":"active"}}

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

@@ -2,8 +2,8 @@
    "change": Object {
      "target": "service:RsCofWisi",
      "what": "stop",
    },
    "ok": true,
-   "running": true,
-   "trouble": StringContaining "nie odpowiada",
+   "running": false,
+   "trouble": null,
  }
```

# Test source

```ts
  326 |   expect(now(GUARD)).toEqual(ON)
  327 |   says(await told(off.changeId), 'undone', null)
  328 | 
  329 |   // One that did not run: nobody is told of a start, and with its start back there is nothing to consent to.
  330 |   await halt(GUARD)
  331 |   const later = await ticket('service.set', { target: id, start: 'manual', ack: true }, `Zmień usługę ${WORDS}: start ręczny`)
  332 |   expect(await consent(later)).toMatchObject({ ok: true })
  333 |   await ticket('change.undo', { changeId: later.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny`)
  334 |   giveBack(GUARD)
  335 |   says(await done('change.undo', { changeId: later.changeId }), 'undone', null)
  336 |   expect(now(GUARD)).toEqual(STANDS)
  337 | })
  338 | 
  339 | test('usługa, która przyjmuje polecenie i wisi: po 30 sekundach zdanie, które znika, gdy usługa stanie', async () => {
  340 |   const id = await make(HANGS, 'hang 45000')
  341 |   await begin(HANGS)
  342 |   const from = Date.now()
  343 |   const c = await done('service.set', { target: id, ...OFF })
  344 |   expect(Date.now() - from).toBeGreaterThan(29_000)
  345 |   says(c, 'active', 'po 30 sekundach nadal działa')
  346 |   expect(service(named(HANGS)).state).toBe(3)
  347 |   says(await told(c.id), 'active', c.trouble!)
  348 |   expect((await untilState(named(HANGS), 1)).state).toBe(1)
  349 |   says(await told(c.id), 'active', null)
  350 |   says(await done('change.undo', { changeId: c.id }), 'undone', null)
  351 |   expect(now(HANGS)).toEqual(ON)
  352 | })
  353 | 
  354 | // ------------------------------------------------------------------ stopped only now, with the start as it is
  355 | 
  356 | async function stopped(id: string): Promise<Change> {
  357 |   const r = await ask('service.stop', { target: id })
  358 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, running: false, trouble: null, change: { what: 'stop', target: id } })
  359 |   says(r.change, 'active', null)
  360 |   return r.change!
  361 | }
  362 | 
  363 | test('samo zatrzymanie usługi jest na liście zmian: „Cofnij” uruchamia ją znowu, a gdy nie ma czego cofać, mówi to', async () => {
  364 |   const id = await make(PLAIN)
  365 |   await begin(PLAIN)
  366 |   const before = dump(PLAIN), a = await stopped(id)
  367 |   expect(a.summary).toBe(`Zatrzymanie usługi „RS usługa ${PLAIN}” (${PLAIN}). Jej start się nie zmienił.`)
  368 |   says(await told(a.id), 'active', null)
  369 |   expect(now(PLAIN)).toEqual(STANDS)
  370 |   // Not running, so there is nothing to stop and nothing to write down.
  371 |   const count = (await changes()).length
  372 |   expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null, change: null })
  373 |   expect(await changes()).toHaveLength(count)
  374 |   says(await done('change.undo', { changeId: a.id }), 'undone', null)
  375 |   expect(now(PLAIN)).toEqual(ON)
  376 |   await refused('change.undo', { changeId: a.id }, 'brak', 'już cofnięta')
  377 | 
  378 |   // It runs again without „Cofnij”.
  379 |   const b = await stopped(id)
  380 |   await begin(PLAIN)
  381 |   says(await told(b.id), 'changed-elsewhere', OVER)
  382 |   await refused('change.undo', { changeId: b.id }, 'zmienione', OVER)
  383 |   await halt(PLAIN)
  384 |   says(await told(b.id), 'changed-elsewhere', OVER)
  385 | 
  386 |   // The computer was started anew: what tells one run of Windows from another is gone.
  387 |   await begin(PLAIN)
  388 |   const c = await stopped(id)
  389 |   raw('remove', 'HKLM', `${HELPER_KEY}\\Session`)
  390 |   says(await told(c.id), 'changed-elsewhere', 'uruchomiono ponownie')
  391 |   await refused('change.undo', { changeId: c.id }, 'zmienione', OVER)
  392 |   expect(now(PLAIN)).toEqual(STANDS)
  393 | 
  394 |   // Stopped and then switched off: two changes, each with a way back of its own. While it is off, Windows starts it for nobody.
  395 |   await begin(PLAIN)
  396 |   const d = await stopped(id), e = await done('service.set', { target: id, start: 'disabled' })
  397 |   await refused('change.undo', { changeId: d.id }, 'zmienione', 'jest teraz wyłączona')
  398 |   says(await done('change.undo', { changeId: e.id }), 'undone', null)
  399 |   expect(now(PLAIN)).toEqual(STANDS)
  400 |   says(await told(d.id), 'active', null)
  401 |   says(await done('change.undo', { changeId: d.id }), 'undone', null)
  402 |   expect(now(PLAIN)).toEqual(ON)
  403 |   // The other way round it was running when it was switched off, so that „Cofnij” starts it too.
  404 |   const f = await done('service.set', { target: id, start: 'disabled' }), g = await stopped(id)
  405 |   says(await done('change.undo', { changeId: f.id }), 'undone', null)
  406 |   expect(now(PLAIN)).toEqual(ON)
  407 |   says(await told(g.id), 'changed-elsewhere', OVER)
  408 |   expect(dump(PLAIN)).toBe(before)
  409 | 
  410 |   // Refused by the program: nothing has happened.
  411 |   const stubborn = await make(SLOW, 'stubborn')
  412 |   await begin(SLOW)
  413 |   const all = (await changes()).length
  414 |   expect(await ask('service.stop', { target: stubborn })).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('nie przyjmuje polecenia') as unknown, change: null })
  415 |   expect(await changes()).toHaveLength(all)
  416 | })
  417 | 
  418 | test('zatrzymanie usługi, która nie odpowiada Windowsowi: wpis zostaje, a „Cofnij” czeka, aż stanie, i uruchamia ją znowu', async () => {
  419 |   // How long Windows waits for an answer is a setting of the computer: 30 seconds unless it says otherwise, and CI does.
  420 |   const set = /^4:(..)(..)(..)(..)$/.exec(raw('get', 'HKLM', 'SYSTEM\\CurrentControlSet\\Control', 'ServicesPipeTimeout'))
  421 |   const waits = set ? parseInt(set.slice(1).reverse().join(''), 16) : 30_000
  422 |   const id = await make(HANGS, `deaf ${waits + 5000} 15000`)
  423 |   await begin(HANGS)
  424 |   const { pid } = service(named(HANGS))
  425 |   const r = (await agent.ask('svc', { call: { cmd: 'service.stop', target: id } }, waits + 60_000)) as Did
> 426 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('nie odpowiada') as unknown, change: { what: 'stop', target: id } })
      |                                ^ Error: {"re":95,"ok":true,"running":false,"trouble":null,"change":{"id":"61117983986a4e7fb950d443a2f433a7","at":1798505761804,"what":"stop","target":"service:RsCofWisi","name":"RS usługa RsCofWisi","summary":"Zatrzymanie usługi „RS usługa RsCofWisi” (RsCofWisi). Jej start się nie zmienił.","delayMinutes":null,"state":"active"}}
  427 |   says(r.change, 'active', 'nie odpowiada')
  428 |   // For Windows it runs, but it still has the order.
  429 |   expect(service(named(HANGS))).toMatchObject({ state: 4, pid })
  430 |   says(await done('change.undo', { changeId: r.change!.id }), 'undone', null)
  431 |   await sleep(20_000)
  432 |   expect(now(HANGS)).toEqual(ON)
  433 |   expect(service(named(HANGS)).pid).not.toBe(pid)
  434 |   says(await told(r.change!.id), 'undone', null)
  435 |   run('taskkill.exe', ['/f', '/pid', String(service(named(HANGS)).pid)])
  436 | })
  437 | 
  438 | test('zatrzymanie usługi, która wymaga zgody: wpis jest dopiero po zgodzie, a „Cofnij” pyta znowu', async () => {
  439 |   const id = await make(GUARD)
  440 |   await begin(GUARD)
  441 |   const t = await ticket('service.stop', { target: id, ack: true }, `Zatrzymaj usługę ${WORDS}`)
  442 |   expect(await told(t.changeId)).toBeUndefined()
  443 |   expect(now(GUARD)).toEqual(ON)
  444 |   expect(await consent(t)).toMatchObject({ ok: true })
  445 |   says(await told(t.changeId), 'active', null)
  446 |   expect(now(GUARD)).toEqual(STANDS)
  447 |   const back = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zatrzymanie usługi ${WORDS}: uruchomienie teraz`)
  448 |   says(await told(t.changeId), 'active', null)
  449 |   expect(now(GUARD)).toEqual(STANDS)
  450 |   expect(await consent(back)).toMatchObject({ ok: true })
  451 |   expect(now(GUARD)).toEqual(ON)
  452 |   says(await told(t.changeId), 'undone', null)
  453 | })
  454 | 
  455 | test('dwie zmiany naraz, z usługi i za zgodą: druga czeka na swoją kolej, a gdy się nie doczeka, mówi to i niczego nie rusza', async () => {
  456 |   // Another program is in the middle of a change: it has the file both of them take first.
  457 |   const lockFile = (ms: number): Promise<ChildProcess> => holding('hold', `${TEST.data}\\journal\\changes.lock`, String(ms), 'alone')
  458 |   const id = await make(PLAIN), guarded = await make(GUARD)
  459 |   await begin(PLAIN)
  460 |   await begin(GUARD)
  461 |   await lockFile(3000)
  462 |   const from = Date.now(), c = await done('service.set', { target: id, ...OFF })
  463 |   expect(Date.now() - from).toBeGreaterThan(1000)
  464 |   says(await done('change.undo', { changeId: c.id }), 'undone', null)
  465 | 
  466 |   const t = await ticket('service.set', { target: guarded, ...OFF, ack: true }, CONSENT_OFF)
  467 |   const holder = await lockFile(60_000)
  468 |   try {
  469 |     await refused('service.set', { target: id, ...OFF }, 'zajete', 'Trwa inna zmiana')
  470 |     expect(await consent(t)).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('Nic nie zostało zmienione') as unknown })
  471 |   } finally {
  472 |     await letGo(holder)
  473 |   }
  474 |   expect([now(PLAIN), now(GUARD)]).toEqual([ON, ON])
  475 |   says(await newest(), 'undone', null)
  476 | })
  477 | 
  478 | for (const [what, cmd, args, summary] of [['zmianę usługi', 'service.set', { start: 'manual' }, `Zmień usługę ${WORDS}: start ręczny`], ['zatrzymanie usługi', 'service.stop', {}, `Zatrzymaj usługę ${WORDS}`]] as const)
  479 |   test(`zgoda na ${what}, która czeka na plik trzymany przez obcy program, nie wstrzymuje innych zmian`, async () => {
  480 |     const id = await make(PLAIN), guarded = await make(GUARD)
  481 |     await begin(PLAIN)
  482 |     if (cmd === 'service.stop') await begin(GUARD)
  483 |     const t = await ticket(cmd, { target: guarded, ...args, ack: true }, summary)
  484 |     // Whoever opens the file of the service waits until this program is gone.
  485 |     const holder = await holding('oplock', GUARDED), waits = consent(t)
  486 |     try {
  487 |       await expect(() => expect(readFileSync(`${TEST.data}\\log\\admin.log`, 'utf8')).toContain(String(t.ticketId))).toPass({ timeout: 20_000, intervals: [100] })
  488 |       await sleep(1000)
  489 |       const from = Date.now(), c = await done('service.set', { target: id, ...OFF })
  490 |       says(await done('change.undo', { changeId: c.id }), 'undone', null)
  491 |       expect(Date.now() - from).toBeLessThan(10_000)
  492 |       // It has really been waiting all the time.
  493 |       expect(await told(t.changeId)).toBeUndefined()
  494 |     } finally {
  495 |       await letGo(holder)
  496 |     }
  497 |     expect(await waits).toMatchObject({ ok: true })
  498 |     says(await told(t.changeId), 'active', null)
  499 |     expect(await consent(await ask('change.undo', { changeId: t.changeId }))).toMatchObject({ ok: true })
  500 |     says(await told(t.changeId), 'undone', null)
  501 |   })
  502 | 
  503 | test('usunięcie pomocnika: zatrzymana usługa nie jest zmianą, która zostaje', async () => {
  504 |   const id = await make(PLAIN)
  505 |   await begin(PLAIN)
  506 |   await stopped(id)
  507 |   expect((await changes()).filter((c) => c.state === 'active')).toMatchObject([{ what: 'stop', target: id }])
  508 |   await agent.close()
  509 |   expect(run(exe('helper-test', 'rs-setup'), ['remove'])).toMatchObject({ code: 0 })
  510 |   expect(existsSync(TEST.data)).toBe(false)
  511 | })
  512 | 
```