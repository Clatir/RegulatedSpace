# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-cofnij.spec.ts >> samo zatrzymanie usługi jest na liście zmian: „Cofnij” uruchamia ją znowu, a gdy nie ma czego cofać, mówi to
- Location: tests\windows\system-zmiany-cofnij.spec.ts:363:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "Zatrzymanie usługi „RS usługa RsCofZwykla” (RsCofZwykla). Jej start się nie zmienił."
Received: "Usługa „RS usługa RsCofZwykla” (RsCofZwykla) została zatrzymana, a jej start się nie zmienił."
```

# Test source

```ts
  267 |   const answer = await set
  268 |   expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true, change: { id: c.id } })
  269 |   says(answer.change, 'undone', null)
  270 |   await sleep(1000)
  271 |   expect(service(named(SLOW))).toMatchObject({ state: 4, pid })
  272 |   says(await told(c.id), 'undone', null)
  273 | })
  274 | 
  275 | test('„Cofnij”, gdy usługa przyjęła już polecenie zatrzymania: staje i rusza znowu', async () => {
  276 |   const hangs = await make(HANGS, 'hang 6000')
  277 |   await begin(HANGS)
  278 |   for (const [cmd, args] of [['service.set', OFF], ['service.stop', {}]] as const) {
  279 |     const stopping = ask(cmd, { target: hangs, ...args })
  280 |     expect((await untilState(named(HANGS), 3, 10_000)).state).toBe(3)
  281 |     const c = await inForce(hangs)
  282 |     says(await done('change.undo', { changeId: c.id }), 'undone', null)
  283 |     says((await stopping).change, 'undone', null)
  284 |     await sleep(1000)
  285 |     expect(now(HANGS)).toEqual(ON)
  286 |     says(await told(c.id), 'undone', null)
  287 |   }
  288 | })
  289 | 
  290 | test('„Cofnij” przygotowane, gdy poprzednia zgoda jeszcze zatrzymuje usługę: zgoda jest ważna, a usługa działa', async () => {
  291 |   const id = await make(GUARD, 'slow 15000')
  292 |   for (const wait of [true, false]) {
  293 |     await halt(GUARD)
  294 |     const pid = starting(GUARD)
  295 |     const t = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  296 |     const stopping = consent(t)
  297 |     expect((await inForce(id)).id).toBe(t.changeId)
  298 |     const back = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
  299 |     if (wait) {
  300 |       expect(await stopping).toMatchObject({ ok: true })
  301 |       expect(now(GUARD)).toEqual(GONE)
  302 |     }
  303 |     expect(await consent(back)).toMatchObject({ ok: true })
  304 |     expect(await stopping).toMatchObject({ ok: true })
  305 |     await sleep(1000)
  306 |     expect(now(GUARD)).toEqual(ON)
  307 |     says(await told(t.changeId), 'undone', null)
  308 |     if (!wait) expect(service(named(GUARD)).pid).toBe(pid)
  309 |   }
  310 | })
  311 | 
  312 | test('usługa, która wymaga zgody: bez niej „Cofnij” nie uruchomi jej także wtedy, gdy start przywrócił już ktoś inny', async () => {
  313 |   const id = await make(GUARD)
  314 |   await begin(GUARD)
  315 |   const before = dump(GUARD)
  316 |   const off = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  317 |   expect(await consent(off)).toMatchObject({ ok: true })
  318 |   const all = await ticket('change.undo', { changeId: off.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
  319 |   giveBack(GUARD)
  320 |   expect(dump(GUARD)).toBe(before)
  321 |   const rest = await ticket('change.undo', { changeId: off.changeId }, `Cofnij zmianę usługi ${WORDS}: uruchomienie teraz`)
  322 |   expect(now(GUARD)).toEqual(STANDS)
  323 |   expect(await consent(all)).toMatchObject({ ok: false, code: 'brak' })
  324 |   expect(now(GUARD)).toEqual(STANDS)
  325 |   expect(await consent(rest)).toMatchObject({ ok: true })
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
> 367 |   expect(a.summary).toBe(`Zatrzymanie usługi „RS usługa ${PLAIN}” (${PLAIN}). Jej start się nie zmienił.`)
      |                     ^ Error: expect(received).toBe(expected) // Object.is equality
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
  418 | test('zatrzymanie usługi, która nie odpowiada Windowsowi: wpis zostaje, bo usługa może jeszcze stanąć', async () => {
  419 |   const id = await make(HANGS, 'deaf 40000')
  420 |   await begin(HANGS)
  421 |   const r = await ask('service.stop', { target: id })
  422 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('nie odpowiada') as unknown, change: { what: 'stop', target: id } })
  423 |   says(r.change, 'active', 'nie odpowiada')
  424 |   expect((await untilState(named(HANGS), 1)).state).toBe(1)
  425 |   says(await told(r.change!.id), 'active', null)
  426 |   says(await done('change.undo', { changeId: r.change!.id }), 'undone', null)
  427 |   expect(now(HANGS)).toEqual(ON)
  428 |   run('taskkill.exe', ['/f', '/pid', String(service(named(HANGS)).pid)])
  429 | })
  430 | 
  431 | test('zatrzymanie usługi, która wymaga zgody: wpis jest dopiero po zgodzie, a „Cofnij” pyta znowu', async () => {
  432 |   const id = await make(GUARD)
  433 |   await begin(GUARD)
  434 |   const t = await ticket('service.stop', { target: id, ack: true }, `Zatrzymaj usługę ${WORDS}`)
  435 |   expect(await told(t.changeId)).toBeUndefined()
  436 |   expect(now(GUARD)).toEqual(ON)
  437 |   expect(await consent(t)).toMatchObject({ ok: true })
  438 |   says(await told(t.changeId), 'active', null)
  439 |   expect(now(GUARD)).toEqual(STANDS)
  440 |   const back = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zatrzymanie usługi ${WORDS}: uruchomienie teraz`)
  441 |   says(await told(t.changeId), 'active', null)
  442 |   expect(now(GUARD)).toEqual(STANDS)
  443 |   expect(await consent(back)).toMatchObject({ ok: true })
  444 |   expect(now(GUARD)).toEqual(ON)
  445 |   says(await told(t.changeId), 'undone', null)
  446 | })
  447 | 
  448 | test('dwie zmiany naraz, z usługi i za zgodą: druga czeka na swoją kolej, a gdy się nie doczeka, mówi to i niczego nie rusza', async () => {
  449 |   // Another program is in the middle of a change: it has the file both of them take first.
  450 |   const lockFile = (ms: number): Promise<ChildProcess> => holding('hold', `${TEST.data}\\journal\\changes.lock`, String(ms), 'alone')
  451 |   const id = await make(PLAIN), guarded = await make(GUARD)
  452 |   await begin(PLAIN)
  453 |   await begin(GUARD)
  454 |   await lockFile(3000)
  455 |   const from = Date.now(), c = await done('service.set', { target: id, ...OFF })
  456 |   expect(Date.now() - from).toBeGreaterThan(1000)
  457 |   says(await done('change.undo', { changeId: c.id }), 'undone', null)
  458 | 
  459 |   const t = await ticket('service.set', { target: guarded, ...OFF, ack: true }, CONSENT_OFF)
  460 |   const holder = await lockFile(60_000)
  461 |   try {
  462 |     await refused('service.set', { target: id, ...OFF }, 'zajete', 'Trwa inna zmiana')
  463 |     expect(await consent(t)).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('Nic nie zostało zmienione') as unknown })
  464 |   } finally {
  465 |     await letGo(holder)
  466 |   }
  467 |   expect([now(PLAIN), now(GUARD)]).toEqual([ON, ON])
```