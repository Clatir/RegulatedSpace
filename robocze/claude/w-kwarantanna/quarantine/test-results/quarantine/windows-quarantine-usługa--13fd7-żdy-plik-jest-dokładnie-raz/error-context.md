# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz
- Location: tests\windows\quarantine.spec.ts:909:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 26
+ Received  +  1

- Array [
-   "T:\\Losowe\\f0",
-   "T:\\Losowe\\f1",
-   "T:\\Losowe\\f10",
-   "T:\\Losowe\\f11",
-   "T:\\Losowe\\f12",
-   "T:\\Losowe\\f13",
-   "T:\\Losowe\\f14",
-   "T:\\Losowe\\f15",
-   "T:\\Losowe\\f16",
-   "T:\\Losowe\\f17",
-   "T:\\Losowe\\f18",
-   "T:\\Losowe\\f19",
-   "T:\\Losowe\\f2",
-   "T:\\Losowe\\f20",
-   "T:\\Losowe\\f21",
-   "T:\\Losowe\\f22",
-   "T:\\Losowe\\f23",
-   "T:\\Losowe\\f3",
-   "T:\\Losowe\\f4",
-   "T:\\Losowe\\f5",
-   "T:\\Losowe\\f6",
-   "T:\\Losowe\\f7",
-   "T:\\Losowe\\f8",
-   "T:\\Losowe\\f9",
- ]
+ Array []
```

# Test source

```ts
  836  | }
  837  | 
  838  | async function killService(): Promise<void> {
  839  |   const { pid } = service(TEST)
  840  |   run('taskkill.exe', ['/F', '/PID', String(pid)])
  841  |   await pipe.gone()
  842  | }
  843  | 
  844  | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  845  |   test.setTimeout(20 * 60_000)
  846  |   let points = 0
  847  |   for (const what of ['q.put', 'q.restore'] as const) {
  848  |     for (let n = 1; ; n++) {
  849  |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  850  |       const items = (await measure(...v.paths)).map(wish)
  851  |       const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  852  |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  853  |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  854  |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  855  |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  856  |       await ready()
  857  |       const kept = await list()
  858  |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  859  |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  860  |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  861  |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  862  |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  863  |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  864  |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  865  |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  866  |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  867  |       if (r) break
  868  |       points++
  869  |     }
  870  |   }
  871  |   say(`przerwania w punktach: ${points}`)
  872  |   expect(points).toBeGreaterThanOrEqual(12)
  873  | })
  874  | 
  875  | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  876  |   test.setTimeout(20 * 60_000)
  877  |   let points = 0
  878  |   for (let n = 1; ; n++) {
  879  |     const v = victims('Punkty', 2, 3, `purge${n}`)
  880  |     const beside = victims('Obok', 3, 2, `obok${n}`)
  881  |     const moved = await put(...v.paths, ...beside.paths)
  882  |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  883  |     const t = await ticket(...ids)
  884  |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  885  |     const code = purge(t)
  886  |     rmSync(POINT)
  887  |     const kept = await list()
  888  |     const texts = textsKept()
  889  |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  890  |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  891  |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  892  |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  893  |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  894  |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  895  |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  896  |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  897  |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  898  |     const rest = await list()
  899  |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  900  |     await restore(...rest.map((i) => i.id))
  901  |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  902  |     if (code === 0) break
  903  |     points++
  904  |   }
  905  |   say(`przerwania usuwania w punktach: ${points}`)
  906  |   expect(points).toBeGreaterThanOrEqual(10)
  907  | })
  908  | 
  909  | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  910  |   test.setTimeout(30 * 60_000)
  911  |   const random = chance(SEED)
  912  |   let cut = 0
  913  |   let half = 0
  914  |   let took = { 'q.put': 1500, 'q.restore': 1500 }
  915  |   for (let n = 0; n < 60; n++) {
  916  |     const what = n % 2 ? 'q.restore' : 'q.put'
  917  |     const v = victims('Losowe', 24, 3, `los${n}`)
  918  |     const items = (await measure(...v.paths)).map(wish)
  919  |     const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  920  |     const from = Date.now()
  921  |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  922  |     // The first two only measure the time.
  923  |     const delay = n < 2 ? -1 : Math.floor(random() * took[what] * 1.05)
  924  |     if (delay >= 0) {
  925  |       await sleep(delay)
  926  |       await killService()
  927  |     }
  928  |     const ms = await answer
  929  |     if (delay < 0) took = { ...took, [what]: ms }
  930  |     else if (!ms) cut++
  931  |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  932  |     await ready()
  933  |     const kept = await list()
  934  |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  935  |     if (kept.length && kept.length < v.paths.length) half++
> 936  |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
       |                                            ^ Error: expect(received).toEqual(expected) // deep equality
  937  |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  938  |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  939  |   }
  940  |   say(`usługa zabita ${cut} razy w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  941  |   expect(cut).toBeGreaterThanOrEqual(50)
  942  | })
  943  | 
  944  | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  945  |   test.setTimeout(30 * 60_000)
  946  |   const random = chance(SEED + 1)
  947  |   let cut = 0
  948  |   let half = 0
  949  |   let took = 1500
  950  |   for (let n = 0; n < 56; n++) {
  951  |     const v = victims('Losowe', 15, 6, `adm${n}`)
  952  |     const beside = victims('Obok', 2, 2, `ob${n}`)
  953  |     const moved = await put(...v.paths, ...beside.paths)
  954  |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  955  |     const t = await ticket(...ids)
  956  |     const from = Date.now()
  957  |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  958  |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  959  |     const delay = n < 1 ? -1 : Math.floor(random() * took * 1.05)
  960  |     if (delay >= 0) {
  961  |       await sleep(delay)
  962  |       child.kill()
  963  |     }
  964  |     const code = await end
  965  |     if (delay < 0) took = Date.now() - from
  966  |     else if (code !== 0) cut++
  967  |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  968  |     expect(textsBelow(v.dir), why).toEqual([])
  969  |     const kept = await list()
  970  |     const texts = textsKept()
  971  |     expect(new Set(texts).size, why).toBe(texts.length)
  972  |     for (const x of beside.texts) expect(texts, why).toContain(x)
  973  |     const left = kept.filter((i) => ids.includes(i.id))
  974  |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  975  |     // One time it is finished, the other time what is left comes back.
  976  |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  977  |     const rest = await list()
  978  |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  979  |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  980  |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  981  |     expect(held(), why).toEqual([])
  982  |   }
  983  |   say(`rs-admin zabity ${cut} razy (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
  984  |   expect(cut).toBeGreaterThanOrEqual(45)
  985  | })
  986  | 
  987  | // ------------------------------------------------------------------ the journal, the system disk
  988  | 
  989  | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  990  |   const dir = fresh('Dziennik')
  991  |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  992  |   const [a] = await put(file(`${dir}\\a`))
  993  |   const book = `${TEST.data}\\journal\\operations.jsonl`
  994  |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  995  |   const [b] = await put(file(`${dir}\\b`))
  996  |   await restore(a!.id!)
  997  |   const page = await good('journal.list', { offset: 0, limit: 2 })
  998  |   expect(page.total).toBe(Number(total) + 3)
  999  |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  1000 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  1001 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  1002 |   await restore(b!.id!)
  1003 | })
  1004 | 
  1005 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  1006 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  1007 |   await ready(PLACE)
  1008 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  1009 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  1010 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  1011 |   const before = outside.map((p) => snap(p))
  1012 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  1013 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  1014 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  1015 |   }
  1016 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  1017 |   expect(outside.map((p) => snap(p))).toEqual(before)
  1018 |   // The quarantine of the other disk does not exist for it either.
  1019 |   expect(await list()).toEqual([])
  1020 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1021 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1022 |   // Inside it works, on the disk Windows runs from.
  1023 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1024 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1025 |   const t = await ticket(near!.id!)
  1026 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1027 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1028 |   expect(purge(t)).toBe(50)
  1029 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1030 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1031 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1032 |   await ready()
  1033 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1034 | })
  1035 | 
  1036 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
```