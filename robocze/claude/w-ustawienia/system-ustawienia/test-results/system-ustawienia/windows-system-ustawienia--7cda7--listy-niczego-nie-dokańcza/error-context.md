# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> hibernacja na podstawionym stanie: włączenie bez znanego rodzaju pliku, „Cofnij” z rodzajem, a odczyt listy niczego nie dokańcza
- Location: tests\windows\system-ustawienia.spec.ts:256:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 1

  Object {
-   "state": "active",
-   "trouble": StringContaining "Kliknij „Cofnij” jeszcze raz",
+   "state": "undone",
  }
```

# Test source

```ts
  189 |   no(await ask('system.set', { ...wish, break: 'refuse-part1' }), 'blad', 'Poprzednia zmiana zostaje w mocy.')
  190 |   expect(plan()).toBe(first)
  191 |   expect((await told(c.id)).state).toBe('active')
  192 | 
  193 |   await cut('system.set', wish, 'journal')
  194 |   expect(plan()).toBe(first)
  195 |   expect((await newest()).state).toBe('undone')
  196 |   expect((await told(c.id)).state).toBe('active')
  197 | 
  198 |   await cut('system.set', wish, 'part1')
  199 |   expect(plan()).toBe(second)
  200 |   const d = await newest()
  201 |   expect(d).toMatchObject({ target: 'power:plan', state: 'active' })
  202 |   expect((await told(c.id)).state).toBe('undone')
  203 |   await undo(d.id)
  204 |   expect(plan()).toBe(before)
  205 | })
  206 | 
  207 | test('tryb zasilania: tylko ten, który teraz działa, i z powrotem; bez planu „Zrównoważony” odmowa', async () => {
  208 |   const before = plan()
  209 |   usePlan(BALANCED)
  210 |   try {
  211 |     const was = modes()
  212 |     expect(was).toEqual([NO_MODE, NO_MODE])
  213 |     // The window saw the mode of the battery; the computer works from the mains, and that one has a mode of its own.
  214 |     no(await ask('system.set', { what: 'mode', mode: 'wydajny', source: 'bateria' }), 'zmienione', 'zasilanie z prądu')
  215 |     expect(modes()).toEqual(was)
  216 |     const c = await set({ what: 'mode', mode: 'wydajny', source: null })
  217 |     expect(c).toMatchObject({ what: 'power', target: 'power:mode:prad', summary: 'Tryb zasilania: wydajny zamiast: zrównoważony.' })
  218 |     expect(modes()).toEqual([BEST, NO_MODE])
  219 |     expect((await settings()).mode).toMatchObject({ now: 'wydajny' })
  220 |     no(await ask('system.set', { what: 'mode', mode: 'wydajny' }), 'odmowa', 'już włączony')
  221 |     no(await ask('system.set', { what: 'mode', mode: 'oszczedny', source: 'prad', break: 'refuse-part1' }), 'blad', 'Poprzednia zmiana zostaje w mocy.')
  222 |     expect(modes()).toEqual([BEST, NO_MODE])
  223 |     const d = await set({ what: 'mode', mode: 'oszczedny', source: 'prad' })
  224 |     expect(d.summary).toBe('Tryb zasilania: oszczędny zamiast: zrównoważony.')
  225 |     expect((await told(c.id)).state).toBe('undone')
  226 |     await undo(d.id)
  227 |     expect(modes()).toEqual(was)
  228 |     no(await ask('system.set', { what: 'mode', mode: 'gra' }), 'argument', 'Nie ma takiego trybu')
  229 |     usePlan(FAST)
  230 |     expect((await settings()).mode).toMatchObject({ now: null, choices: [] })
  231 |     no(await ask('system.set', { what: 'mode', mode: 'oszczedny' }), 'odmowa', 'Zrównoważony')
  232 |     expect(modes()).toEqual(was)
  233 |   } finally {
  234 |     usePlan(before)
  235 |   }
  236 | })
  237 | 
  238 | test('hibernacja na maszynie, która jej nie ma: odmowa, nic się nie zmienia, a powodem nie jest brak uprawnienia', async () => {
  239 |   const before = hibernation()
  240 |   const s = (await settings()).hibernation!
  241 |   console.log(before, JSON.stringify(s))
  242 |   console.log('ta maszyna nie ma hibernacji: wyłączenie i „Cofnij” z rodzajem pliku zostają do odbioru')
  243 |   expect(s).toEqual({ on: false, possible: false, fileBytes: null, fastStart: false, file: null })
  244 |   no(await ask('system.set', { what: 'hibernation', on: true }), 'odmowa', 'nie obsługuje hibernacji')
  245 |   no(await ask('system.set', { what: 'hibernation', on: false }), 'odmowa', 'już wyłączona')
  246 |   no(await ask('system.set', { what: 'hibernation' }), 'argument', 'Nie wiadomo')
  247 |   expect(hibernation()).toBe(before)
  248 |   // Past the first question Windows itself refuses, and writes the switch down all the same: it has to be put back.
  249 |   no(await ask('system.set', { what: 'hibernation', on: true, anyway: true }), 'blad', 'Windows nie włączył hibernacji')
  250 |   expect(hibernation()).toContain('on=0')
  251 |   expect(await newest()).toMatchObject({ target: 'hibernation', state: 'undone' })
  252 |   // Not for lack of a right: STATUS_NOT_SUPPORTED, not STATUS_PRIVILEGE_NOT_HELD.
  253 |   expect(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toContain('hibernacja, on: 0xC00000BB')
  254 | })
  255 | 
  256 | test('hibernacja na podstawionym stanie: włączenie bez znanego rodzaju pliku, „Cofnij” z rodzajem, a odczyt listy niczego nie dokańcza', async () => {
  257 |   try {
  258 |     // Windows does not say what file it has: „on” is all that is meant, and the way back is „off”.
  259 |     stand('0 0 0 0')
  260 |     const c = await set({ what: 'hibernation', on: true })
  261 |     expect(stood()).toBe('1 0 0 0')
  262 |     expect(await told(c.id)).not.toHaveProperty('trouble')
  263 |     no(await ask('system.set', { what: 'hibernation', on: true }), 'odmowa', 'już włączona')
  264 |     await undo(c.id)
  265 |     expect(stood()).toBe('0 0 0 0')
  266 |     // Off is another matter: such a file could not be brought back.
  267 |     stand('1 0 0 0')
  268 |     no(await ask('system.set', { what: 'hibernation', on: false }), 'odmowa', 'nie podał')
  269 |     expect(stood()).toBe('1 0 0 0')
  270 | 
  271 |     // „Cofnij” gets half way: hibernation is on, but Windows does not take the small file it had.
  272 |     stand('1 1 0 0')
  273 |     const d = await set({ what: 'hibernation', on: false })
  274 |     expect(stood()).toBe('0 1 0 0')
  275 |     stand('0 2 0 1')
  276 |     no(await ask('change.undo', { changeId: d.id }), 'blad', 'rodzaju')
  277 |     stand('1 2 0 0')
  278 |     expect(await told(d.id)).toMatchObject({ state: 'active', trouble: expect.stringContaining('Kliknij „Cofnij” jeszcze raz') as unknown })
  279 |     expect(stood()).toBe('1 2 0 0')
  280 |     await undo(d.id)
  281 |     expect(stood()).toBe('1 1 0 0')
  282 |     expect((await told(d.id)).state).toBe('undone')
  283 | 
  284 |     // Broken off before it did anything, and then somebody has switched hibernation on with the other kind of file. The start of
  285 |     // the service cannot know that „Cofnij” is still wanted.
  286 |     const e = await set({ what: 'hibernation', on: false })
  287 |     await cut('change.undo', { changeId: e.id }, 'undo-journal')
  288 |     stand('1 2 0 0')
> 289 |     expect(await told(e.id)).toMatchObject({ state: 'active', trouble: expect.stringContaining('Kliknij „Cofnij” jeszcze raz') as unknown })
      |                              ^ Error: expect(received).toMatchObject(expected)
  290 |     expect(stood()).toBe('1 2 0 0')
  291 |     await undo(e.id)
  292 |     expect(stood()).toBe('1 1 0 0')
  293 |   } finally {
  294 |     rmSync(STAND)
  295 |   }
  296 | })
  297 | 
  298 | test('„Cofnij” hibernacji przerwane między włączeniem a rodzajem pliku: start usługi kończy tylko to, czego nikt po nim nie zmienił', async () => {
  299 |   try {
  300 |     stand('1 1 0 0')
  301 |     for (const [meanwhile, end, state] of [[null, '1 1 0 0', 'undone'], ['1 2 50 0', '1 2 50 0', 'active']] as const) {
  302 |       const c = await set({ what: 'hibernation', on: false })
  303 |       // Windows makes a full file when it is switched on again.
  304 |       stand('0 2 0 0')
  305 |       await cut('change.undo', { changeId: c.id }, 'undo-step')
  306 |       expect(stood()).toBe('1 2 0 0')
  307 |       if (meanwhile) stand(meanwhile)
  308 |       expect((await told(c.id)).state).toBe(state)
  309 |       expect(stood()).toBe(end)
  310 |       if (state === 'active') await undo(c.id)
  311 |       expect(stood()).toBe('1 1 0 0')
  312 |     }
  313 |   } finally {
  314 |     rmSync(STAND)
  315 |   }
  316 | })
  317 | 
  318 | test('obecnego planu nie ma na liście Windowsa: odmowa, bo „Cofnij” nie miałoby do czego wrócić', async () => {
  319 |   const before = plan()
  320 |   no(await ask('system.set', { what: 'plan', plan: before === BALANCED ? FAST : BALANCED, hide: before }), 'odmowa', 'nie miałoby do czego wrócić')
  321 |   expect(plan()).toBe(before)
  322 |   expect((await newest())?.state).not.toBe('active')
  323 | })
  324 | 
  325 | test('urządzenie: zmienia się tylko wskazane, „Cofnij” przywraca, a odłączone to nie błąd listy', async () => {
  326 |   const before = switches()
  327 |   const list = (await settings()).wake!
  328 |   console.log(JSON.stringify(list))
  329 |   expect(Object.fromEntries(list.map((d) => [d.id.toUpperCase(), d.armed]))).toEqual(before)
  330 |   no(await ask('system.set', { what: 'wake', device: 'USB\\VID_0000&PID_0000\\1', on: false }), 'brak', 'Nie ma teraz takiego urządzenia')
  331 |   no(await ask('system.set', { what: 'wake', device: list[0]?.id ?? 'x', on: true }), 'argument', 'tylko wyłączyć')
  332 |   const armed = list.filter((d) => d.armed)
  333 |   if (!armed.length) console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zmiana urządzenia zostaje do odbioru')
  334 |   for (const d of armed) {
  335 |     const r = await ask('system.set', { what: 'wake', device: d.id, on: false })
  336 |     if (!r.ok) {
  337 |       console.log(`${d.name}: sterownik nie przyjął zmiany: ${r.error}`)
  338 |       expect(r.error).toMatch(sentence)
  339 |       expect(switches()).toEqual(before)
  340 |       continue
  341 |     }
  342 |     expect(r.change).toMatchObject({ what: 'wake', target: `wake:${d.id}`, name: d.name, state: 'active' })
  343 |     expect(switches()).toEqual({ ...before, [d.id.toUpperCase()]: false })
  344 |     await undo(r.change!.id)
  345 |     expect(switches()).toEqual(before)
  346 |   }
  347 | })
  348 | 
  349 | test('Windows milczy o urządzeniach: po kilku sekundach „nie wiadomo”, nikt inny nie czeka; urządzenia z dziennika już nie ma', async () => {
  350 |   const before = switches(), was = plan()
  351 |   const device = (await settings()).wake!.find((d) => d.armed)
  352 |   if (!device) {
  353 |     console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
  354 |     return
  355 |   }
  356 |   // The change itself waits for Windows outside the thread of the one who asked, so other questions are answered meanwhile.
  357 |   const change = ask('system.set', { what: 'wake', device: device.id, on: false, stall: 1500 })
  358 |   const from = Date.now()
  359 |   expect(await ask('hello')).toMatchObject({ ok: true })
  360 |   expect(Date.now() - from).toBeLessThan(1200)
  361 |   const c = (await change).change!
  362 |   expect(c).toMatchObject({ what: 'wake', state: 'active' })
  363 | 
  364 |   const second = Agent.open('helper-test')
  365 |   await second.service('hello')
  366 |   const asked = Date.now()
  367 |   const list = told(c.id, { stall: 9000 })
  368 |   await sleep(500)
  369 |   const p = (await second.service('system.set', { what: 'plan', plan: was === BALANCED ? FAST : BALANCED })) as Did
  370 |   expect(p, JSON.stringify(p)).toMatchObject({ ok: true })
  371 |   expect(Date.now() - asked).toBeLessThan(3500)
  372 |   await second.close()
  373 |   expect(await list).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie wiadomo') as unknown })
  374 |   expect(Date.now() - asked).toBeLessThan(6500)
  375 |   // That question still hangs: no other one is put behind it.
  376 |   const again = Date.now()
  377 |   expect(await told(c.id)).toMatchObject({ trouble: expect.stringContaining('nie wiadomo') as unknown })
  378 |   expect(Date.now() - again).toBeLessThan(2000)
  379 |   await sleep(asked + 10_000 - Date.now())
  380 |   expect(await told(c.id)).not.toHaveProperty('trouble')
  381 |   await undo(p.change!.id)
  382 |   expect(plan()).toBe(was)
  383 | 
  384 |   // Pulled out: the list still opens, and says it of this one alone.
  385 |   expect(await told(c.id, { away: device.id })).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie ma teraz w komputerze') as unknown })
  386 |   expect(await told(p.change!.id, { away: device.id })).not.toHaveProperty('trouble')
  387 |   no(await ask('change.undo', { changeId: c.id, away: device.id }), 'zmienione', 'nie ma teraz w komputerze')
  388 |   await undo(c.id)
  389 |   expect(switches()).toEqual(before)
```