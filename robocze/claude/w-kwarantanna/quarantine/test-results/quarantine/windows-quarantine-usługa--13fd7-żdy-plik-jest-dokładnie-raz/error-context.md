# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz
- Location: tests\windows\quarantine.spec.ts:1024:1

# Error details

```
Error: expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 50
Received:    31
```

# Test source

```ts
  956  |   await pipe.gone()
  957  | }
  958  | 
  959  | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  960  |   test.setTimeout(20 * 60_000)
  961  |   let points = 0
  962  |   for (const what of ['q.put', 'q.restore'] as const) {
  963  |     for (let n = 1; ; n++) {
  964  |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  965  |       const items = (await measure(...v.paths)).map(wish)
  966  |       const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  967  |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  968  |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  969  |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  970  |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  971  |       await ready()
  972  |       const kept = await list()
  973  |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  974  |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  975  |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  976  |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  977  |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  978  |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  979  |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  980  |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  981  |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  982  |       if (r) break
  983  |       points++
  984  |     }
  985  |   }
  986  |   say(`przerwania w punktach: ${points}`)
  987  |   expect(points).toBeGreaterThanOrEqual(12)
  988  | })
  989  | 
  990  | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  991  |   test.setTimeout(20 * 60_000)
  992  |   let points = 0
  993  |   for (let n = 1; ; n++) {
  994  |     const v = victims('Punkty', 2, 3, `purge${n}`)
  995  |     const beside = victims('Obok', 3, 2, `obok${n}`)
  996  |     const moved = await put(...v.paths, ...beside.paths)
  997  |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  998  |     const t = await ticket(...ids)
  999  |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  1000 |     const code = purge(t)
  1001 |     rmSync(POINT)
  1002 |     const kept = await list()
  1003 |     const texts = textsKept()
  1004 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  1005 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  1006 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  1007 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  1008 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  1009 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  1010 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  1011 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  1012 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  1013 |     const rest = await list()
  1014 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  1015 |     await back(...rest.map((i) => i.id))
  1016 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  1017 |     if (code === 0) break
  1018 |     points++
  1019 |   }
  1020 |   say(`przerwania usuwania w punktach: ${points}`)
  1021 |   expect(points).toBeGreaterThanOrEqual(10)
  1022 | })
  1023 | 
  1024 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  1025 |   test.setTimeout(30 * 60_000)
  1026 |   const random = chance(SEED)
  1027 |   let cut = 0
  1028 |   let half = 0
  1029 |   let took = { 'q.put': 1500, 'q.restore': 1500 }
  1030 |   for (let n = 0; n < 60; n++) {
  1031 |     const what = n % 2 ? 'q.restore' : 'q.put'
  1032 |     const v = victims('Losowe', 24, 3, `los${n}`)
  1033 |     const items = (await measure(...v.paths)).map(wish)
  1034 |     const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  1035 |     const from = Date.now()
  1036 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  1037 |     // The first two only measure the time.
  1038 |     const delay = n < 2 ? -1 : Math.floor(random() * took[what] * 1.05)
  1039 |     if (delay >= 0) {
  1040 |       await sleep(delay)
  1041 |       await killService()
  1042 |     }
  1043 |     const ms = await answer
  1044 |     if (delay < 0) took = { ...took, [what]: ms }
  1045 |     else if (!ms) cut++
  1046 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  1047 |     await ready()
  1048 |     const kept = await list()
  1049 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  1050 |     if (kept.length && kept.length < v.paths.length) half++
  1051 |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
  1052 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  1053 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  1054 |   }
  1055 |   say(`usługa zabita ${cut} razy w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
> 1056 |   expect(cut).toBeGreaterThanOrEqual(50)
       |               ^ Error: expect(received).toBeGreaterThanOrEqual(expected)
  1057 | })
  1058 | 
  1059 | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  1060 |   test.setTimeout(30 * 60_000)
  1061 |   const random = chance(SEED + 1)
  1062 |   let cut = 0
  1063 |   let half = 0
  1064 |   let took = 1500
  1065 |   for (let n = 0; n < 56; n++) {
  1066 |     const v = victims('Losowe', 15, 6, `adm${n}`)
  1067 |     const beside = victims('Obok', 2, 2, `ob${n}`)
  1068 |     const moved = await put(...v.paths, ...beside.paths)
  1069 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  1070 |     const t = await ticket(...ids)
  1071 |     const from = Date.now()
  1072 |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  1073 |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  1074 |     const delay = n < 1 ? -1 : Math.floor(random() * took * 1.05)
  1075 |     if (delay >= 0) {
  1076 |       await sleep(delay)
  1077 |       child.kill()
  1078 |     }
  1079 |     const code = await end
  1080 |     if (delay < 0) took = Date.now() - from
  1081 |     else if (code !== 0) cut++
  1082 |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  1083 |     expect(textsBelow(v.dir), why).toEqual([])
  1084 |     const kept = await list()
  1085 |     const texts = textsKept()
  1086 |     expect(new Set(texts).size, why).toBe(texts.length)
  1087 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  1088 |     const left = kept.filter((i) => ids.includes(i.id))
  1089 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  1090 |     // One time it is finished, the other time what is left comes back.
  1091 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  1092 |     const rest = await list()
  1093 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  1094 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  1095 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  1096 |     expect(held(), why).toEqual([])
  1097 |   }
  1098 |   say(`rs-admin zabity ${cut} razy (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
  1099 |   expect(cut).toBeGreaterThanOrEqual(45)
  1100 | })
  1101 | 
  1102 | // ------------------------------------------------------------------ the journal, the system disk
  1103 | 
  1104 | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  1105 |   const dir = fresh('Dziennik')
  1106 |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  1107 |   const [a] = await put(file(`${dir}\\a`))
  1108 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  1109 |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  1110 |   const [b] = await put(file(`${dir}\\b`))
  1111 |   await back(a!.id!)
  1112 |   const page = await good('journal.list', { offset: 0, limit: 2 })
  1113 |   expect(page.total).toBe(Number(total) + 3)
  1114 |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  1115 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  1116 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  1117 |   await back(b!.id!)
  1118 | })
  1119 | 
  1120 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  1121 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  1122 |   await ready(PLACE)
  1123 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  1124 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  1125 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  1126 |   const before = outside.map((p) => snap(p))
  1127 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  1128 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  1129 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  1130 |   }
  1131 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  1132 |   expect(outside.map((p) => snap(p))).toEqual(before)
  1133 |   // The quarantine of the other disk does not exist for it either.
  1134 |   expect(await list()).toEqual([])
  1135 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1136 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1137 |   // Inside it works, on the disk Windows runs from.
  1138 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1139 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1140 |   const t = await ticket(near!.id!)
  1141 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1142 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1143 |   expect(purge(t)).toBe(50)
  1144 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1145 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1146 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1147 |   await ready()
  1148 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1149 | })
  1150 | 
  1151 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  1152 |   await ready(PLACE)
  1153 |   const cloud = `${PLACE}\\Kopie\\chmura`
  1154 |   const script = (...args: string[]): void => {
  1155 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
  1156 |     if (r.code !== 0) throw new Error(r.out)
```