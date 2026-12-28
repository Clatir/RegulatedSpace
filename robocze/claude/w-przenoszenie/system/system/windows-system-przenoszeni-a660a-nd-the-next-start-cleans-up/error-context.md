# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> the program ended at any moment leaves the original whole, and the next start cleans up
- Location: tests\windows\system-przenoszenie.spec.ts:318:1

# Error details

```
Error: EPERM, Permission denied: \\?\V:\Zabijany '\\?\V:\Zabijany'
```

# Test source

```ts
  227 |   same(exact(path), before, 'oryginał')
  228 | })
  229 | 
  230 | test('trouble on the way leaves the original whole and no half of a copy', async () => {
  231 |   const path = tree('Kłopoty', 40)
  232 |   const before = exact(path)
  233 |   const target = `${DISK}Kłopoty`
  234 |   await fresh()
  235 |   const temporary = (): string => join(DISK, leftovers()[0]!)
  236 |   const clean = (what: string): void => {
  237 |     same(exact(path), before, `${what}: oryginał się zmienił`)
  238 |     expect(leftovers(), what).toEqual([])
  239 |   }
  240 | 
  241 |   await test.step('a full disk', async () => {
  242 |     const r = await move(path, target, { at: 'checked', then: () => void ps(`fsutil file createnew '${DISK}zapchaj.bin' ${Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 20 * 1024 * 1024} | Out-Null`) })
  243 |     rmSync(`${DISK}zapchaj.bin`)
  244 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('skończyło się miejsce') })
  245 |     expect(r.error).toContain('Oryginał leży tam, gdzie leżał.')
  246 |     expect(existsSync(target)).toBe(false)
  247 |     clean('pełny dysk')
  248 |   })
  249 |   await test.step('a damaged copy', async () => {
  250 |     const r = await move(path, target, {
  251 |       at: 'copied',
  252 |       then: () => {
  253 |         const file = openSync(join(temporary(), 'duży 2.bin'), 'r+')
  254 |         writeSync(file, Buffer.from([1, 2, 3, 4]), 0, 4, 5_000_000)
  255 |         closeSync(file)
  256 |       }
  257 |     })
  258 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
  259 |     expect(existsSync(target)).toBe(false)
  260 |     clean('uszkodzona kopia')
  261 |   })
  262 |   await test.step('something put into the copy', async () => {
  263 |     const r = await move(path, target, { at: 'copied', then: () => writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'x') })
  264 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining('nie ma w oryginale') })
  265 |     clean('obcy plik')
  266 |   })
  267 |   await test.step('cancelling', async () => {
  268 |     const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: 'copied' } })
  269 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  270 |     const second = await agent.ask('move.start', { path, to: target, test: LIMITS })
  271 |     expect(second).toMatchObject({ ok: false, code: 'zajete' })
  272 |     const other = Agent.open('helper-test')
  273 |     await other.ask('init')
  274 |     expect(await other.ask('move.start', { path, to: `${DISK}drugie okno`, test: LIMITS })).toMatchObject({ ok: false, code: 'zajete' })
  275 |     await other.close()
  276 |     expect(leftovers(), 'drugie okno posprzątało cudzą pracę').toHaveLength(1)
  277 |     expect(await agent.ask('move.cancel', { moveId: started.moveId })).toMatchObject({ ok: true })
  278 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.cancelled' })
  279 |     clean('przerwanie')
  280 |   })
  281 |   await test.step('the name taken in the last moment', async () => {
  282 |     const r = await move(path, target, { at: 'ready', then: () => writeFileSync(target, 'cudze') })
  283 |     expect(r).toMatchObject({ type: 'move.failed', code: 'odmowa' })
  284 |     expect(statSync(target).size).toBe(5)
  285 |     rmSync(target)
  286 |     clean('zajęta nazwa')
  287 |   })
  288 |   await test.step('the disk goes away', async () => {
  289 |     const r = await move(path, target, { at: 'copied', then: detach })
  290 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  291 |     console.log(r.error)
  292 |     same(exact(path), before, 'odłączony dysk: oryginał się zmienił')
  293 |     await agent.close()
  294 |     attach()
  295 |     expect(leftovers()).toHaveLength(1)
  296 |     await fresh()
  297 |     for (let i = 0; i < 100 && leftovers().length > 0; i++) await sleep(100)
  298 |     clean('odłączony dysk')
  299 |     expect(existsSync(target)).toBe(false)
  300 |   })
  301 | })
  302 | 
  303 | test('a change of the original on the way is noticed', async () => {
  304 |   const path = tree('Zmieniany', 8)
  305 |   await fresh()
  306 |   const file = `${path}\\plik 65536.bin`
  307 |   // The same length and the same date: only the content and the moment of the change tell.
  308 |   const secretly = (): void => {
  309 |     ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  310 |   }
  311 |   for (const [at, what] of [['checked', secretly], ['copied', secretly], ['compared', secretly], ['compared', () => writeFileSync(`${path}\\Pusty\\nowy.txt`, 'x')], ['copied', () => rmSync(`${path}\\Pusty\\nowy.txt`)]] as const) {
  312 |     expect(await move(path, `${DISK}Zmieniany`, { at, then: what }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał zmienił się') })
  313 |     expect(leftovers()).toEqual([])
  314 |     expect(existsSync(`${DISK}Zmieniany`)).toBe(false)
  315 |   }
  316 | })
  317 | 
  318 | test('the program ended at any moment leaves the original whole, and the next start cleans up', async () => {
  319 |   const path = tree('Zabijany', 48)
  320 |   const before = exact(path)
  321 |   const was = picture(path)
  322 |   const target = `${DISK}Zabijany`
  323 |   await fresh()
  324 |   const from = Date.now()
  325 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  326 |   const whole = Date.now() - from
> 327 |   rmSync(target, { recursive: true, force: true })
      |   ^ Error: EPERM, Permission denied: \\?\V:\Zabijany '\\?\V:\Zabijany'
  328 |   await agent.close()
  329 | 
  330 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  331 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  332 |   let state = seed
  333 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  334 |   const seen: Record<string, number> = {}
  335 |   for (let i = 0; i < 36; i++) {
  336 |     const wait = Math.round(random() * whole * 1.05)
  337 |     const killed = Agent.open('helper-test')
  338 |     await killed.ask('init')
  339 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path, to: target, test: LIMITS })}\n`)
  340 |     await sleep(wait)
  341 |     killed.child.kill('SIGKILL')
  342 |     await killed.gone()
  343 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
  344 |     const left = leftovers().length
  345 |     const done = existsSync(target)
  346 |     const key = `${phase}${left ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
  347 |     seen[key] = (seen[key] ?? 0) + 1
  348 |     const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
  349 |     same(exact(path), before, `${what}: oryginał się zmienił`)
  350 |     expect(left + Number(done), what).toBeLessThanOrEqual(1)
  351 |     if (done) {
  352 |       // The name comes last; only the mark „to be archived” of the folder itself may still wait.
  353 |       same(picture(target), was, `${what}: niecała kopia pod nazwą docelową`)
  354 |       rmSync(target, { recursive: true, force: true })
  355 |     }
  356 |     const next = Agent.open('helper-test')
  357 |     await next.ask('init')
  358 |     for (let k = 0; k < 200 && leftovers().length > 0; k++) await sleep(50)
  359 |     expect(leftovers(), `${what}: nie posprzątane`).toEqual([])
  360 |     await next.close()
  361 |   }
  362 |   console.log('zabicia:', JSON.stringify(seen))
  363 |   expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
  364 |   await fresh()
  365 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  366 |   same(picture(target), was, 'kopia po 36 przerwanych próbach')
  367 | })
  368 | 
  369 | test('cleaning takes only its own copy', async () => {
  370 |   const path = tree('Zmieniany', 8)
  371 |   await fresh()
  372 |   const started = await agent.ask('move.start', { path, to: `${DISK}cudze`, test: { ...LIMITS, pause: 'copied' } })
  373 |   await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  374 |   agent.child.kill('SIGKILL')
  375 |   await agent.gone()
  376 |   const [name] = leftovers()
  377 |   expect(name).toMatch(TEMPORARY)
  378 |   // Somebody's own folder under the very name written down.
  379 |   renameSync(join(DISK, name!), `${DISK}odsunięta`)
  380 |   mkdirSync(join(DISK, name!))
  381 |   writeFileSync(join(DISK, name!, 'cudzy.txt'), 'cudze')
  382 |   await fresh()
  383 |   await agent.ask('move.start', { path: `${FROM}\\nie ma`, to: `${DISK}x`, test: LIMITS })
  384 |   await sleep(2000)
  385 |   expect(statSync(join(DISK, name!, 'cudzy.txt')).size).toBe(5)
  386 |   expect(existsSync(`${DISK}odsunięta`)).toBe(true)
  387 |   rmSync(join(DISK, name!), { recursive: true })
  388 | })
  389 | 
  390 | test('only in the cloud: asks the cloud, refuses what it does not have yet, downloads nothing', async () => {
  391 |   const cloud = `${FROM}\\chmura`
  392 |   proba('cloud-make', cloud)
  393 |   try {
  394 |     interface One { state: number; here: number; pin: string; recall: boolean }
  395 |     const states = (): Record<string, One> =>
  396 |       Object.fromEntries(proba('cloud-state', cloud).trim().split(/\r?\n/).map((l) => l.split('|')).map(([n, s, h, p, r]) => [n!, { state: Number(s), here: Number(h), pin: p!, recall: r === 'recall' }]))
  397 |     const before = states()
  398 |     console.log(JSON.stringify(before))
  399 |     await fresh()
  400 |     const free = (path: string): Promise<Line> => agent.ask('cloud.free', { path, test: LIMITS })
  401 |     const refused = async (name: string, why: string): Promise<void> => {
  402 |       const r = await free(`${cloud}\\${name}`)
  403 |       expect.soft(r, name).toMatchObject({ ok: false, code: 'odmowa' })
  404 |       expect.soft(String(r.error), name).toContain(why)
  405 |       expect.soft(states()[name], name).toEqual(before[name])
  406 |     }
  407 |     await refused('niezsynchronizowany.bin', 'ostatnich zmian')
  408 |     await refused('nowy.bin', 'nie ma jeszcze tego pliku')
  409 |     writeFileSync(`${FROM}\\zwykły poza chmurą.txt`, 'x')
  410 |     const outside = await free(`${FROM}\\zwykły poza chmurą.txt`)
  411 |     expect(outside).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('jedyna kopia') })
  412 |     expect(await free(tree('Zmieniany', 8))).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie ma plików z chmury') })
  413 | 
  414 |     expect(await free(`${cloud}\\zsynchronizowany.bin`)).toMatchObject({ ok: true, freed: 1, skipped: 0 })
  415 |     expect(await free(`${cloud}\\przypięty.bin`)).toMatchObject({ ok: true, freed: 1 })
  416 |     expect(await free(`${cloud}\\tylko w chmurze.bin`)).toMatchObject({ ok: true, freed: 0, already: 1, bytes: 0 })
  417 |     let now = states()
  418 |     expect(now['zsynchronizowany.bin']!.pin).toBe('unpinned')
  419 |     expect(now['przypięty.bin']!.pin).toBe('unpinned')
  420 | 
  421 |     const all = (await free(`${cloud}\\Folder`)) as unknown as CloudFreed & Line
  422 |     console.log(JSON.stringify(all))
  423 |     expect(all).toMatchObject({ ok: true, freed: 2, already: 1, skipped: 2 })
  424 |     expect(all.reasons.map((r) => r.count)).toEqual([1, 1])
  425 |     expect(all.bytes).toBeGreaterThanOrEqual(600_000)
  426 |     now = states()
  427 |     expect(now['Folder\\Głębiej']!.pin).not.toBe('pinned')
```