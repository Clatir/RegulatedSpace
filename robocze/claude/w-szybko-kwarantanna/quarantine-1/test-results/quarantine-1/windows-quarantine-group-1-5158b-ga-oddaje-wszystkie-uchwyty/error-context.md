# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine-group.spec.ts >> 1000 plików, każdy w swoim folderze: foldery są trzymane tylko w trakcie, a potem usługa oddaje wszystkie uchwyty
- Location: tests\windows\quarantine-group.spec.ts:299:1

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 1900
Received:   1892
```

# Test source

```ts
  229 |   const [group, ...more] = held()
  230 |   expect(more).toEqual([])
  231 |   expect(new Set(ids.map(groupOf))).toEqual(new Set([group]))
  232 |   expect(new Set(ids).size).toBe(303)
  233 |   // One description for all of them and nothing of its own for any.
  234 |   expect(readdirSync(`${HOLD}\\${group}`).sort()).toEqual(['item', 'meta.json', 'meta.kopia.json', 'stan.jsonl'])
  235 |   expect(readdirSync(`${HOLD}\\${group}\\item`)).toHaveLength(303)
  236 |   expect(readFileSync(`${HOLD}\\${group}\\meta.kopia.json`)).toEqual(readFileSync(`${HOLD}\\${group}\\meta.json`))
  237 |   expect(seals()).toEqual([`${group}.json`])
  238 |   // Only Windows and administrators.
  239 |   for (const f of ['', '\\meta.json', '\\meta.kopia.json', '\\stan.jsonl', '\\item']) expect(rightsOf(`${HOLD}\\${group}${f}`), f).toBe('O:SYG:SYD:(A;;FA;;;SY)(A;;FA;;;BA)')
  240 | 
  241 |   const page = await list()
  242 |   expect(page).toMatchObject({ total: 303, gaps: [] })
  243 |   const byPath = new Map(page.items.map((i) => [i.path, i]))
  244 |   for (const [i, w] of items.entries()) expect(byPath.get(w.path), w.path).toMatchObject({ id: ids[i], dir: false, files: 1, bytes: w.bytes, reason: 'Test', expired: false })
  245 |   const entries = (await journal()).filter((e) => e.what === 'przeniesienie' && paths.includes(e.path!))
  246 |   expect(entries).toHaveLength(303)
  247 |   for (const e of entries) expect(e, e.path!).toMatchObject({ ok: true, item: byPath.get(e.path!)!.id, undo: { id: byPath.get(e.path!)!.id }, files: 1, bytes: byPath.get(e.path!)!.bytes })
  248 | 
  249 |   // Some of them alone, and then the rest.
  250 |   await back([ids[4]!, ids[250]!])
  251 |   expect((await list()).total).toBe(301)
  252 |   expect((await restore([ids[4]!]))[0]).toMatchObject({ id: ids[4], code: 'brak' })
  253 |   expect((await restore(ids.filter((id) => id !== ids[4] && id !== ids[250]))).filter((r) => r.error)).toEqual([])
  254 |   expect(now()).toEqual(before)
  255 |   await nothing()
  256 |   expect(told(ids)).toEqual(ids.map(() => ['przeniesienie', 'przywrocenie']))
  257 | })
  258 | 
  259 | test('mniej niż dziesięć plików, foldery i pliki z kilkoma nazwami idą osobno, a reszta z tego samego polecenia razem', async () => {
  260 |   const dir = fresh('Mieszane')
  261 |   const few = files(`${dir}`, 9, 'mało')
  262 |   const lone = await put(few)
  263 |   expect(groups()).toEqual([])
  264 |   expect(held()).toHaveLength(9)
  265 | 
  266 |   const many = files(`${dir}\\razem`, 12, 'razem')
  267 |   mkdirSync(`${dir}\\folder`)
  268 |   writeFileSync(`${dir}\\folder\\w środku.txt`, 'w środku')
  269 |   writeFileSync(`${dir}\\dwie.txt`, 'dwie')
  270 |   linkSync(`${dir}\\dwie.txt`, `${dir}\\druga.txt`)
  271 |   const ids = await put([`${dir}\\folder`, ...many, `${dir}\\dwie.txt`])
  272 |   expect(groups()).toHaveLength(1)
  273 |   expect(ids.map(alone)).toEqual([true, ...many.map(() => false), true])
  274 |   expect((await list()).total).toBe(9 + 14)
  275 |   await back([...ids, ...lone])
  276 |   expect(textsBelow(dir).sort()).toEqual([...few.map(textOf), ...many.map(textOf), 'w środku', 'dwie', 'dwie'].sort())
  277 |   await nothing()
  278 | })
  279 | 
  280 | test('foldery, których już nie ma, powstają na nowo ze swoimi prawami, a zajęta nazwa nie jest nadpisywana', async () => {
  281 |   const dir = fresh('Powroty')
  282 |   const paths = files(`${dir}\\a\\b`, 12, 'x', 3)
  283 |   ps(`icacls '${dir}\\a\\b' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  284 |   const rights = [`${dir}\\a`, `${dir}\\a\\b`, `${dir}\\a\\b\\f1`].map(sddl)
  285 |   const ids = await put(paths)
  286 |   rmSync(`${dir}\\a`, { recursive: true })
  287 |   mkdirSync(`${dir}\\a\\b\\f0`, { recursive: true })
  288 |   for (const t of ['nowy', 'nowy drugi']) writeFileSync(`${dir}\\a\\b\\f0\\x 0${t === 'nowy' ? '' : ' (przywrócone)'}.txt`, t)
  289 |   rmSync(`${dir}\\a\\b\\f1`, { recursive: true, force: true })
  290 |   const results = await restore(ids)
  291 |   expect(results.map((r) => r.path)).toEqual(paths.map((p, i) => (i === 0 ? `${dir}\\a\\b\\f0\\x 0 (przywrócone 2).txt` : p)))
  292 |   expect(textsBelow(dir).sort()).toEqual([...paths.map(textOf), 'nowy', 'nowy drugi'].sort())
  293 |   expect(sddl(`${dir}\\a\\b\\f1`)).toBe(rights[2])
  294 |   const entry = (await journal()).find((e) => e.what === 'przywrocenie' && e.path === results[0]!.path)
  295 |   expect(entry).toMatchObject({ ok: true, files: 1 })
  296 |   await nothing()
  297 | })
  298 | 
  299 | test('1000 plików, każdy w swoim folderze: foldery są trzymane tylko w trakcie, a potem usługa oddaje wszystkie uchwyty', async () => {
  300 |   test.setTimeout(5 * 60_000)
  301 |   const dir = fresh('Tysiąc folderów')
  302 |   const warm = files(`${dir}\\najpierw`, 12)
  303 |   await back(await put(warm))
  304 |   const paths = files(dir, 1000, 'plik', 1000)
  305 |   const { pid } = await good('hello')
  306 |   const open = (): number => Number(ps(`(Get-Process -Id ${pid as number}).HandleCount`))
  307 |   const items = await wishes(paths)
  308 |   const before = open()
  309 |   /** What it holds in the middle of a command. */
  310 |   const during = async <T>(point: string, work: () => Promise<T>): Promise<[number, T]> => {
  311 |     rmSync(`${POINT}.here`, { force: true })
  312 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 4000 }))
  313 |     const asked = work()
  314 |     await waitHere()
  315 |     const held = open()
  316 |     const r = await asked
  317 |     rmSync(POINT, { force: true })
  318 |     return [held, r]
  319 |   }
  320 |   const [there, moved] = await during('group.claimed', () => putAs(items))
  321 |   expect(moved.filter((r) => r.error)).toEqual([])
  322 |   expect(groups()).toHaveLength(1)
  323 |   const [again, returned] = await during('group.back.mark', () => restore(moved.map((r) => r.id!)))
  324 |   expect(returned.filter((r) => r.error)).toEqual([])
  325 |   const after = open()
  326 |   console.log(`uchwyty usługi: ${before} przed, ${there} i ${again} w trakcie, ${after} po`)
  327 |   // A file and its folder each, and not one more of any kind.
  328 |   for (const n of [there, again]) expect(n - before).toBeLessThan(2100)
> 329 |   expect(there - before).toBeGreaterThan(1900)
      |                          ^ Error: expect(received).toBeGreaterThan(expected)
  330 |   expect(after - before).toBeLessThan(50)
  331 |   once([...paths], 'po powrocie')
  332 |   await nothing()
  333 | })
  334 | 
  335 | // ------------------------------------------------------------------ each of them is checked
  336 | 
  337 | test('w środku wielu plików odmowa jest tylko dla tego, którego dotyczy, i taka sama jak dla pojedynczego', async () => {
  338 |   const dir = fresh('Odmowy')
  339 |   ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  340 |   const plain = files(`${dir}\\zwykłe`, 15, 'zwykły')
  341 |   const [kept] = files(`${dir}\\nie ruszać`, 1, 'zostaje')
  342 |   const [code] = files(`${dir}\\projekt\\src`, 1, 'kod')
  343 |   mkdirSync(`${dir}\\projekt\\.git`)
  344 |   const [synced] = files(`${dir}\\chmura`, 1, 'z chmury')
  345 |   mkdirSync(`${dir}\\chmura\\.stfolder`)
  346 |   const [foreign, changed, other, gone, busy, grown] = files(dir, 6, 'inny')
  347 |   ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*${owner.sid}:RX' | Out-Null
  348 |     icacls '${foreign}' /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null
  349 |     foreach ($f in '${[changed, other, gone, busy, grown].join("', '")}') { icacls $f /grant '*${owner.sid}:M' | Out-Null }`)
  350 |   const odd = [kept!, code!, synced!, foreign!, changed!, other!, gone!, busy!, grown!]
  351 |   const measured = await measure([...plain, ...odd])
  352 |   const items = measured.map(({ path, record, seq, bytes, files: n, stamp }, i): Wish => {
  353 |     // The repository and the folder of a cloud are refused already when they are measured; the service must not rely on that.
  354 |     const { ino } = statSync(path, { bigint: true })
  355 |     return measured[i]!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 1 } : { path, record, seq, bytes, files: n, stamp }
  356 |   })
  357 |   // The same length at another time, another file under the same name, none at all, and more than there was.
  358 |   writeFileSync(changed!, textOf(changed!).replace('inny', 'INNY'))
  359 |   rmSync(other!)
  360 |   writeFileSync(other!, textOf(other!))
  361 |   rmSync(gone!)
  362 |   writeFileSync(grown!, Buffer.alloc(50_000, 1))
  363 |   const order = [items[0]!, ...items.slice(15, 20), ...items.slice(1, 15), ...items.slice(20)]
  364 |   const hold = openSync(busy!, 'r')
  365 |   let together: PutResult[], single: PutResult[]
  366 |   const asked = (what: Wish[]): PutResult[] => asOwner('q.put', { items: what, reason: 'Test', keep: [`${dir}\\nie ruszać`] }).results as PutResult[]
  367 |   try {
  368 |     single = items.slice(15).map((w) => asked([w])[0]!)
  369 |     together = asked(order)
  370 |   } finally {
  371 |     closeSync(hold)
  372 |   }
  373 |   const at = (path: string): PutResult => together.find((r) => r.path === path)!
  374 |   expect(together.map((r) => r.path)).toEqual(order.map((w) => w.path))
  375 |   expect(odd.map(at)).toEqual(single)
  376 |   expect(single.map((r) => r.code)).toEqual(['odmowa', 'odmowa', 'odmowa', 'uprawnienia', 'zmienione', 'zmienione', 'brak', 'uzywane', 'zmienione'])
  377 |   expect(plain.filter((p) => !at(p).id)).toEqual([])
  378 |   expect(new Set(plain.map((p) => groupOf(at(p).id!))).size).toBe(1)
  379 |   expect(held()).toEqual(groups())
  380 |   for (const p of odd.filter((x) => x !== gone)) expect(existsSync(p), p).toBe(true)
  381 |   await back(plain.map((p) => at(p).id!))
  382 |   await nothing()
  383 | })
  384 | 
  385 | test('pliki otwarte w programie nie zatrzymują pozostałych, a zwolniony w porę idzie po nich', async () => {
  386 |   const dir = fresh('Otwarte razem')
  387 |   const paths = files(dir, 40)
  388 |   const items = await wishes(paths)
  389 |   const holds = [openSync(paths[3]!, 'r'), openSync(paths[20]!, 'r')]
  390 |   const asked = putAs(items)
  391 |   // All the others are there long before anybody lets go.
  392 |   const end = Date.now() + 20_000
  393 |   while (groups().length === 0 && Date.now() < end) await sleep(5)
  394 |   while (readdirSync(dir).length > 2 && Date.now() < end) await sleep(5)
  395 |   expect(readdirSync(dir).sort()).toEqual(['plik 20.txt', 'plik 3.txt'])
  396 |   closeSync(holds[0]!)
  397 |   const results = await asked
  398 |   closeSync(holds[1]!)
  399 |   expect(results.filter((r) => r.error)).toMatchObject([{ path: paths[20], code: 'uzywane' }])
  400 |   expect(alone(results[3]!.id!)).toBe(true)
  401 |   // And on the way back: it need not be closed, because nobody else has written to it.
  402 |   const kept = results.filter((r) => r.id)
  403 |   const reading = openSync(itemOf(kept[7]!.id!), 'r')
  404 |   await back(kept.map((r) => r.id!))
  405 |   closeSync(reading)
  406 |   once(paths, 'po powrocie')
  407 |   await nothing()
  408 | })
  409 | 
  410 | test('od zajęcia do zmiany nazw nikt nie podmieni pliku ani folderu nad nim, a zmieniony tuż przedtem zostaje sam', async () => {
  411 |   const dir = fresh('Trzymane razem')
  412 |   const target = fresh('Cel')
  413 |   const paths = files(`${dir}\\a\\b`, 12)
  414 |   const items = await wishes(paths)
  415 |   writeFileSync(POINT, '{"pause":"group.claimed","ms":4000}')
  416 |   const asked = putAs(items)
  417 |   await waitHere()
  418 |   for (const what of [paths[5]!, `${dir}\\a\\b`, `${dir}\\a`]) expect(() => renameSync(what, `${what} inny`), what).toThrow(/EPERM|EBUSY|EACCES/)
  419 |   expect(() => writeFileSync(paths[5]!, 'podmiana')).toThrow(/EPERM|EBUSY|EACCES/)
  420 |   const ids = (await asked).map((r) => r.id!)
  421 |   expect(groups()).toHaveLength(1)
  422 |   await ready()
  423 | 
  424 |   // And back: the folder they go to is a link by now.
  425 |   renameSync(`${dir}\\a`, `${dir}\\prawdziwy`)
  426 |   symlinkSync(target, `${dir}\\a`, 'junction')
  427 |   const refused = await restore(ids)
  428 |   expect(new Set(refused.map((r) => r.code))).toEqual(new Set(['odmowa']))
  429 |   expect(readdirSync(target)).toEqual([])
```