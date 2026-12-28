# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> the program ended at any moment leaves the original whole, and the next start cleans up
- Location: tests\windows\system-przenoszenie.spec.ts:313:1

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
  220 |   console.log(JSON.stringify(lines.at(-1)))
  221 |   same(picture(`${DISK}cel konta\\Moje`), picture(path), 'kopia')
  222 |   same(exact(path), before, 'oryginał')
  223 | })
  224 | 
  225 | test('trouble on the way leaves the original whole and no half of a copy', async () => {
  226 |   const path = tree('Kłopoty', 40)
  227 |   const before = exact(path)
  228 |   const target = `${DISK}Kłopoty`
  229 |   await fresh()
  230 |   const temporary = (): string => join(DISK, leftovers()[0]!)
  231 |   const clean = (what: string): void => {
  232 |     same(exact(path), before, `${what}: oryginał się zmienił`)
  233 |     expect(leftovers(), what).toEqual([])
  234 |   }
  235 | 
  236 |   await test.step('a full disk', async () => {
  237 |     const r = await move(path, target, { at: 'checked', then: () => void ps(`fsutil file createnew '${DISK}zapchaj.bin' ${Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 20 * 1024 * 1024} | Out-Null`) })
  238 |     rmSync(`${DISK}zapchaj.bin`)
  239 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('skończyło się miejsce') })
  240 |     expect(r.error).toContain('Oryginał leży tam, gdzie leżał.')
  241 |     expect(existsSync(target)).toBe(false)
  242 |     clean('pełny dysk')
  243 |   })
  244 |   await test.step('a damaged copy', async () => {
  245 |     const r = await move(path, target, {
  246 |       at: 'copied',
  247 |       then: () => {
  248 |         const file = openSync(join(temporary(), 'duży 2.bin'), 'r+')
  249 |         writeSync(file, Buffer.from([1, 2, 3, 4]), 0, 4, 5_000_000)
  250 |         closeSync(file)
  251 |       }
  252 |     })
  253 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
  254 |     expect(existsSync(target)).toBe(false)
  255 |     clean('uszkodzona kopia')
  256 |   })
  257 |   await test.step('something put into the copy', async () => {
  258 |     const r = await move(path, target, { at: 'copied', then: () => writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'x') })
  259 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining('nie ma w oryginale') })
  260 |     clean('obcy plik')
  261 |   })
  262 |   await test.step('cancelling', async () => {
  263 |     const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: 'copied' } })
  264 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  265 |     const second = await agent.ask('move.start', { path, to: target, test: LIMITS })
  266 |     expect(second).toMatchObject({ ok: false, code: 'zajete' })
  267 |     const other = Agent.open('helper-test')
  268 |     await other.ask('init')
  269 |     expect(await other.ask('move.start', { path, to: `${DISK}drugie okno`, test: LIMITS })).toMatchObject({ ok: false, code: 'zajete' })
  270 |     await other.close()
  271 |     expect(leftovers(), 'drugie okno posprzątało cudzą pracę').toHaveLength(1)
  272 |     expect(await agent.ask('move.cancel', { moveId: started.moveId })).toMatchObject({ ok: true })
  273 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.cancelled' })
  274 |     clean('przerwanie')
  275 |   })
  276 |   await test.step('the name taken in the last moment', async () => {
  277 |     const r = await move(path, target, { at: 'ready', then: () => writeFileSync(target, 'cudze') })
  278 |     expect(r).toMatchObject({ type: 'move.failed', code: 'odmowa' })
  279 |     expect(statSync(target).size).toBe(5)
  280 |     rmSync(target)
  281 |     clean('zajęta nazwa')
  282 |   })
  283 |   await test.step('the disk goes away', async () => {
  284 |     const r = await move(path, target, { at: 'copied', then: detach })
  285 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  286 |     console.log(r.error)
  287 |     same(exact(path), before, 'odłączony dysk: oryginał się zmienił')
  288 |     await agent.close()
  289 |     attach()
  290 |     expect(leftovers()).toHaveLength(1)
  291 |     await fresh()
  292 |     for (let i = 0; i < 100 && leftovers().length > 0; i++) await sleep(100)
  293 |     clean('odłączony dysk')
  294 |     expect(existsSync(target)).toBe(false)
  295 |   })
  296 | })
  297 | 
  298 | test('a change of the original on the way is noticed', async () => {
  299 |   const path = tree('Zmieniany', 8)
  300 |   await fresh()
  301 |   const file = `${path}\\plik 65536.bin`
  302 |   // The same length and the same date: only the content and the moment of the change tell.
  303 |   const secretly = (): void => {
  304 |     ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  305 |   }
  306 |   for (const [at, what] of [['checked', secretly], ['copied', secretly], ['compared', secretly], ['compared', () => writeFileSync(`${path}\\Pusty\\nowy.txt`, 'x')], ['copied', () => rmSync(`${path}\\Pusty\\nowy.txt`)]] as const) {
  307 |     expect(await move(path, `${DISK}Zmieniany`, { at, then: what }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał zmienił się') })
  308 |     expect(leftovers()).toEqual([])
  309 |     expect(existsSync(`${DISK}Zmieniany`)).toBe(false)
  310 |   }
  311 | })
  312 | 
  313 | test('the program ended at any moment leaves the original whole, and the next start cleans up', async () => {
  314 |   const path = tree('Zabijany', 48)
  315 |   const before = exact(path)
  316 |   const was = picture(path)
  317 |   const target = `${DISK}Zabijany`
  318 |   await fresh()
  319 |   const from = Date.now()
> 320 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
      |                                    ^ Error: expect(received).toMatchObject(expected)
  321 |   const whole = Date.now() - from
  322 |   rmSync(target, { recursive: true, force: true })
  323 |   await agent.close()
  324 | 
  325 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  326 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  327 |   let state = seed
  328 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  329 |   const seen: Record<string, number> = {}
  330 |   for (let i = 0; i < 36; i++) {
  331 |     const wait = Math.round(random() * whole * 1.05)
  332 |     const killed = Agent.open('helper-test')
  333 |     await killed.ask('init')
  334 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path, to: target, test: LIMITS })}\n`)
  335 |     await sleep(wait)
  336 |     killed.child.kill('SIGKILL')
  337 |     await killed.gone()
  338 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
  339 |     const left = leftovers().length
  340 |     const done = existsSync(target)
  341 |     const key = `${phase}${left ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  342 |     seen[key] = (seen[key] ?? 0) + 1
  343 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  344 |     same(exact(path), before, `${what}: oryginał się zmienił`)
  345 |     expect(left + Number(done), what).toBeLessThanOrEqual(1)
  346 |     if (done) {
  347 |       // The name comes last; only the mark „to be archived” of the folder itself may still wait.
  348 |       same(picture(target), was, `${what}: niecała kopia pod nazwą docelową`)
  349 |       rmSync(target, { recursive: true, force: true })
  350 |     }
  351 |     const next = Agent.open('helper-test')
  352 |     await next.ask('init')
  353 |     for (let k = 0; k < 200 && leftovers().length > 0; k++) await sleep(50)
  354 |     expect(leftovers(), `${what}: nie posprzątane`).toEqual([])
  355 |     await next.close()
  356 |   }
  357 |   console.log('zabicia:', JSON.stringify(seen))
  358 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  359 |   await fresh()
  360 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  361 |   same(picture(target), was, 'kopia po 36 przerwanych próbach')
  362 | })
  363 | 
  364 | test('cleaning takes only its own copy', async () => {
  365 |   const path = tree('Zmieniany', 8)
  366 |   await fresh()
  367 |   const started = await agent.ask('move.start', { path, to: `${DISK}cudze`, test: { ...LIMITS, pause: 'copied' } })
  368 |   await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  369 |   agent.child.kill('SIGKILL')
  370 |   await agent.gone()
  371 |   const [name] = leftovers()
  372 |   expect(name).toMatch(TEMPORARY)
  373 |   // Somebody's own folder under the very name written down.
  374 |   renameSync(join(DISK, name!), `${DISK}odsunięta`)
  375 |   mkdirSync(join(DISK, name!))
  376 |   writeFileSync(join(DISK, name!, 'cudzy.txt'), 'cudze')
  377 |   await fresh()
  378 |   await agent.ask('move.start', { path: `${FROM}\\nie ma`, to: `${DISK}x`, test: LIMITS })
  379 |   await sleep(2000)
  380 |   expect(statSync(join(DISK, name!, 'cudzy.txt')).size).toBe(5)
  381 |   expect(existsSync(`${DISK}odsunięta`)).toBe(true)
  382 |   rmSync(join(DISK, name!), { recursive: true })
  383 | })
  384 | 
  385 | test('only in the cloud: asks the cloud, refuses what it does not have yet, downloads nothing', async () => {
  386 |   const cloud = `${FROM}\\chmura`
  387 |   proba('cloud-make', cloud)
  388 |   try {
  389 |     interface One { state: number; here: number; pin: string; recall: boolean }
  390 |     const states = (): Record<string, One> =>
  391 |       Object.fromEntries(proba('cloud-state', cloud).trim().split(/\r?\n/).map((l) => l.split('|')).map(([n, s, h, p, r]) => [n!, { state: Number(s), here: Number(h), pin: p!, recall: r === 'recall' }]))
  392 |     const before = states()
  393 |     console.log(JSON.stringify(before))
  394 |     await fresh()
  395 |     const free = (path: string): Promise<Line> => agent.ask('cloud.free', { path, test: LIMITS })
  396 |     const refused = async (name: string, why: string): Promise<void> => {
  397 |       const r = await free(`${cloud}\\${name}`)
  398 |       expect.soft(r, name).toMatchObject({ ok: false, code: 'odmowa' })
  399 |       expect.soft(String(r.error), name).toContain(why)
  400 |       expect.soft(states()[name], name).toEqual(before[name])
  401 |     }
  402 |     await refused('niezsynchronizowany.bin', 'ostatnich zmian')
  403 |     await refused('nowy.bin', 'nie ma jeszcze tego pliku')
  404 |     writeFileSync(`${FROM}\\zwykły poza chmurą.txt`, 'x')
  405 |     const outside = await free(`${FROM}\\zwykły poza chmurą.txt`)
  406 |     expect(outside).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('jedyna kopia') })
  407 | 
  408 |     expect(await free(`${cloud}\\zsynchronizowany.bin`)).toMatchObject({ ok: true, freed: 1, skipped: 0 })
  409 |     expect(await free(`${cloud}\\przypięty.bin`)).toMatchObject({ ok: true, freed: 1 })
  410 |     expect(await free(`${cloud}\\tylko w chmurze.bin`)).toMatchObject({ ok: true, freed: 0, already: 1, bytes: 0 })
  411 |     let now = states()
  412 |     expect(now['zsynchronizowany.bin']!.pin).toBe('unpinned')
  413 |     expect(now['przypięty.bin']!.pin).toBe('unpinned')
  414 | 
  415 |     const all = (await free(`${cloud}\\Folder`)) as unknown as CloudFreed & Line
  416 |     console.log(JSON.stringify(all))
  417 |     expect(all).toMatchObject({ ok: true, freed: 2, already: 1, skipped: 2 })
  418 |     expect(all.reasons.map((r) => r.count)).toEqual([1, 1])
  419 |     expect(all.bytes).toBeGreaterThanOrEqual(600_000)
  420 |     now = states()
```