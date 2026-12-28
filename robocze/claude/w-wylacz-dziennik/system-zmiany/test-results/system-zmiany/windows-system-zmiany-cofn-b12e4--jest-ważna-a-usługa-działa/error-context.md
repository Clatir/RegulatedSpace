# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-cofnij.spec.ts >> „Cofnij” przygotowane, gdy poprzednia zgoda jeszcze zatrzymuje usługę: zgoda jest ważna, a usługa działa
- Location: tests\windows\system-zmiany-cofnij.spec.ts:276:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
    "DISABLED",
-   false,
+   true,
  ]
```

# Test source

```ts
  187 |     const c = await done('service.set', { target: id, ...OFF })
  188 |     expect(now(PLAIN)).toEqual(GONE)
  189 |     await cut('change.undo', { changeId: c.id }, at)
  190 |     return c.id
  191 |   }
  192 |   // Before anything was put back: it is in force as it was.
  193 |   const early = await cutBack('undo-journal')
  194 |   says(await told(early), 'active', null)
  195 |   says(await done('change.undo', { changeId: early }), 'undone', null)
  196 |   expect(now(PLAIN)).toEqual(ON)
  197 | 
  198 |   const first = await cutBack('undo-part1')
  199 |   says(await told(first), 'undone', NOT_YET)
  200 |   expect(now(PLAIN)).toEqual(STANDS)
  201 |   says(await done('change.undo', { changeId: first }), 'undone', null)
  202 |   expect(now(PLAIN)).toEqual(ON)
  203 |   says(await told(first), 'undone', null)
  204 |   await refused('change.undo', { changeId: first }, 'brak', 'już cofnięta')
  205 | 
  206 |   // Started by somebody else: what was left is done, and its next stop is nothing of ours.
  207 |   const second = await cutBack('undo-part1')
  208 |   says(await told(second), 'undone', NOT_YET)
  209 |   await begin(PLAIN)
  210 |   says(await told(second), 'undone', null)
  211 |   await halt(PLAIN)
  212 |   says(await told(second), 'undone', null)
  213 |   await refused('change.undo', { changeId: second }, 'brak', 'już cofnięta')
  214 | 
  215 |   // One that did not run before the change is owed nothing.
  216 |   const idle = await done('service.set', { target: id, start: 'manual', stopNow: true })
  217 |   await cut('change.undo', { changeId: idle.id }, 'undo-part1')
  218 |   says(await told(idle.id), 'undone', null)
  219 |   expect(now(PLAIN)).toEqual(STANDS)
  220 | })
  221 | 
  222 | test('przerwane „Cofnij” za zgodą Windowsa: to samo zdanie, a reszta znowu za zgodą', async () => {
  223 |   const id = await make(GUARD)
  224 |   await begin(GUARD)
  225 |   const t = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  226 |   expect(await consent(t)).toMatchObject({ ok: true })
  227 |   expect(now(GUARD)).toEqual(GONE)
  228 | 
  229 |   // rs-admin put the start back and was gone before it started the service.
  230 |   await stopService(TEST)
  231 |   const file = `${TEST.data}\\journal\\changes\\${t.changeId}.json`
  232 |   const { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  233 |   expect(signature).toBeTruthy()
  234 |   const body = JSON.stringify({ ...entry, state: 'undoing', startDue: true, touchedAt: Date.now() - 120_000 }).slice(0, -1)
  235 |   const key = Buffer.from(raw('get', 'HKLM', `${HELPER_KEY}\\Signature`, 'Key').slice(2), 'hex')
  236 |   writeFileSync(file, `${body},"signature":"${createHmac('sha256', key).update(`changes\n${body}`).digest('hex')}"}\n`)
  237 |   giveBack(GUARD)
  238 | 
  239 |   says(await told(t.changeId), 'undone', NOT_YET)
  240 |   const rest = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zmianę usługi ${WORDS}: uruchomienie teraz`)
  241 |   expect(now(GUARD)).toEqual(STANDS)
  242 |   expect(await consent(rest)).toMatchObject({ ok: true })
  243 |   says(await told(t.changeId), 'undone', null)
  244 |   expect(now(GUARD)).toEqual(ON)
  245 | })
  246 | 
  247 | test('„Cofnij” w trakcie zatrzymywania: usługa na końcu działa, a obie odpowiedzi mówią to samo', async () => {
  248 |   // It takes the order only once it has started: by then nobody wants it stopped any more, and it is the same process.
  249 |   const slow = await make(SLOW, 'slow 10000'), pid = starting(SLOW)
  250 |   const set = ask('service.set', { target: slow, ...OFF })
  251 |   const c = await inForce(slow)
  252 |   says(await done('change.undo', { changeId: c.id }), 'undone', null)
  253 |   const answer = await set
  254 |   expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true, change: { id: c.id } })
  255 |   says(answer.change, 'undone', null)
  256 |   await sleep(1000)
  257 |   expect(service(named(SLOW))).toMatchObject({ state: 4, pid })
  258 |   says(await told(c.id), 'undone', null)
  259 | })
  260 | 
  261 | test('„Cofnij”, gdy usługa przyjęła już polecenie zatrzymania: staje i rusza znowu', async () => {
  262 |   const hangs = await make(HANGS, 'hang 6000')
  263 |   await begin(HANGS)
  264 |   for (const [cmd, args] of [['service.set', OFF], ['service.stop', {}]] as const) {
  265 |     const stopping = ask(cmd, { target: hangs, ...args })
  266 |     expect((await untilState(named(HANGS), 3, 10_000)).state).toBe(3)
  267 |     const c = await inForce(hangs)
  268 |     says(await done('change.undo', { changeId: c.id }), 'undone', null)
  269 |     says((await stopping).change, 'undone', null)
  270 |     await sleep(1000)
  271 |     expect(now(HANGS)).toEqual(ON)
  272 |     says(await told(c.id), 'undone', null)
  273 |   }
  274 | })
  275 | 
  276 | test('„Cofnij” przygotowane, gdy poprzednia zgoda jeszcze zatrzymuje usługę: zgoda jest ważna, a usługa działa', async () => {
  277 |   const id = await make(GUARD, 'slow 15000')
  278 |   for (const wait of [true, false]) {
  279 |     await halt(GUARD)
  280 |     const pid = starting(GUARD)
  281 |     const t = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  282 |     const stopping = consent(t)
  283 |     expect((await inForce(id)).id).toBe(t.changeId)
  284 |     const back = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
  285 |     if (wait) {
  286 |       expect(await stopping).toMatchObject({ ok: true })
> 287 |       expect(now(GUARD)).toEqual(GONE)
      |                          ^ Error: expect(received).toEqual(expected) // deep equality
  288 |     }
  289 |     expect(await consent(back)).toMatchObject({ ok: true })
  290 |     expect(await stopping).toMatchObject({ ok: true })
  291 |     await sleep(1000)
  292 |     expect(now(GUARD)).toEqual(ON)
  293 |     says(await told(t.changeId), 'undone', null)
  294 |     if (!wait) expect(service(named(GUARD)).pid).toBe(pid)
  295 |   }
  296 | })
  297 | 
  298 | test('usługa, która wymaga zgody: bez niej „Cofnij” nie uruchomi jej także wtedy, gdy start przywrócił już ktoś inny', async () => {
  299 |   const id = await make(GUARD)
  300 |   await begin(GUARD)
  301 |   const before = dump(GUARD)
  302 |   const off = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  303 |   expect(await consent(off)).toMatchObject({ ok: true })
  304 |   const all = await ticket('change.undo', { changeId: off.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
  305 |   giveBack(GUARD)
  306 |   expect(dump(GUARD)).toBe(before)
  307 |   const rest = await ticket('change.undo', { changeId: off.changeId }, `Cofnij zmianę usługi ${WORDS}: uruchomienie teraz`)
  308 |   expect(now(GUARD)).toEqual(STANDS)
  309 |   expect(await consent(all)).toMatchObject({ ok: false, code: 'brak' })
  310 |   expect(now(GUARD)).toEqual(STANDS)
  311 |   expect(await consent(rest)).toMatchObject({ ok: true })
  312 |   expect(now(GUARD)).toEqual(ON)
  313 |   says(await told(off.changeId), 'undone', null)
  314 | 
  315 |   // One that did not run: nobody is told of a start, and with its start back there is nothing to consent to.
  316 |   await halt(GUARD)
  317 |   const later = await ticket('service.set', { target: id, start: 'manual', ack: true }, `Zmień usługę ${WORDS}: start ręczny`)
  318 |   expect(await consent(later)).toMatchObject({ ok: true })
  319 |   await ticket('change.undo', { changeId: later.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny`)
  320 |   giveBack(GUARD)
  321 |   says(await done('change.undo', { changeId: later.changeId }), 'undone', null)
  322 |   expect(now(GUARD)).toEqual(STANDS)
  323 | })
  324 | 
  325 | test('usługa, która przyjmuje polecenie i wisi: po 30 sekundach zdanie, które znika, gdy usługa stanie', async () => {
  326 |   const id = await make(HANGS, 'hang 45000')
  327 |   await begin(HANGS)
  328 |   const from = Date.now()
  329 |   const c = await done('service.set', { target: id, ...OFF })
  330 |   expect(Date.now() - from).toBeGreaterThan(29_000)
  331 |   says(c, 'active', 'po 30 sekundach nadal działa')
  332 |   expect(service(named(HANGS)).state).toBe(3)
  333 |   says(await told(c.id), 'active', c.trouble!)
  334 |   expect((await untilState(named(HANGS), 1)).state).toBe(1)
  335 |   says(await told(c.id), 'active', null)
  336 |   says(await done('change.undo', { changeId: c.id }), 'undone', null)
  337 |   expect(now(HANGS)).toEqual(ON)
  338 | })
  339 | 
  340 | // ------------------------------------------------------------------ stopped only now, with the start as it is
  341 | 
  342 | async function stopped(id: string): Promise<Change> {
  343 |   const r = await ask('service.stop', { target: id })
  344 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, running: false, trouble: null, change: { what: 'stop', target: id } })
  345 |   says(r.change, 'active', null)
  346 |   return r.change!
  347 | }
  348 | 
  349 | test('samo zatrzymanie usługi jest na liście zmian: „Cofnij” uruchamia ją znowu, a gdy nie ma czego cofać, mówi to', async () => {
  350 |   const id = await make(PLAIN)
  351 |   await begin(PLAIN)
  352 |   const before = dump(PLAIN), a = await stopped(id)
  353 |   expect(a.summary).toContain(`„RS usługa ${PLAIN}”`)
  354 |   says(await told(a.id), 'active', null)
  355 |   expect(now(PLAIN)).toEqual(STANDS)
  356 |   // Not running, so there is nothing to stop and nothing to write down.
  357 |   const count = (await changes()).length
  358 |   expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null, change: null })
  359 |   expect(await changes()).toHaveLength(count)
  360 |   says(await done('change.undo', { changeId: a.id }), 'undone', null)
  361 |   expect(now(PLAIN)).toEqual(ON)
  362 |   await refused('change.undo', { changeId: a.id }, 'brak', 'już cofnięta')
  363 | 
  364 |   // It runs again without „Cofnij”.
  365 |   const b = await stopped(id)
  366 |   await begin(PLAIN)
  367 |   says(await told(b.id), 'changed-elsewhere', OVER)
  368 |   await refused('change.undo', { changeId: b.id }, 'zmienione', OVER)
  369 |   await halt(PLAIN)
  370 |   says(await told(b.id), 'changed-elsewhere', OVER)
  371 | 
  372 |   // The computer was started anew: what tells one run of Windows from another is gone.
  373 |   await begin(PLAIN)
  374 |   const c = await stopped(id)
  375 |   raw('remove', 'HKLM', `${HELPER_KEY}\\Session`)
  376 |   says(await told(c.id), 'changed-elsewhere', 'uruchomiono ponownie')
  377 |   await refused('change.undo', { changeId: c.id }, 'zmienione', OVER)
  378 |   expect(now(PLAIN)).toEqual(STANDS)
  379 | 
  380 |   // Stopped and then switched off: two changes, each with a way back of its own. While it is off, Windows starts it for nobody.
  381 |   await begin(PLAIN)
  382 |   const d = await stopped(id), e = await done('service.set', { target: id, start: 'disabled' })
  383 |   await refused('change.undo', { changeId: d.id }, 'zmienione', 'jest teraz wyłączona')
  384 |   says(await done('change.undo', { changeId: e.id }), 'undone', null)
  385 |   expect(now(PLAIN)).toEqual(STANDS)
  386 |   says(await told(d.id), 'active', null)
  387 |   says(await done('change.undo', { changeId: d.id }), 'undone', null)
```