# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała
- Location: tests\windows\quarantine.spec.ts:1199:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 50
Received: 45
```

# Test source

```ts
  1142 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  1143 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  1144 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  1145 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  1146 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  1147 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  1148 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  1149 |     const rest = await list()
  1150 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  1151 |     await back(...rest.map((i) => i.id))
  1152 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  1153 |     if (code === 0) break
  1154 |     points++
  1155 |   }
  1156 |   say(`przerwania usuwania w punktach: ${points}`)
  1157 |   expect(points).toBeGreaterThanOrEqual(10)
  1158 | })
  1159 | 
  1160 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  1161 |   test.setTimeout(30 * 60_000)
  1162 |   const random = chance(SEED)
  1163 |   let cut = 0
  1164 |   let half = 0
  1165 |   let tries = 0
  1166 |   const took = { 'q.put': 0, 'q.restore': 0 }
  1167 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  1168 |     const what = n % 2 ? 'q.restore' : 'q.put'
  1169 |     const v = victims('Losowe', 40, 3, `los${n}`)
  1170 |     const items = (await measure(...v.paths)).map(exact)
  1171 |     const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  1172 |     const { pid } = await good('hello')
  1173 |     const from = Date.now()
  1174 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  1175 |     // The first two only measure the time.
  1176 |     const delay = n < 2 ? -1 : moment(random, took[what])
  1177 |     if (delay >= 0) {
  1178 |       tries++
  1179 |       await sleep(delay)
  1180 |       run('taskkill.exe', ['/F', '/PID', String(pid)])
  1181 |       await pipe.gone()
  1182 |     }
  1183 |     const ms = await answer
  1184 |     if (delay < 0) took[what] = ms
  1185 |     else if (!ms) cut++
  1186 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  1187 |     await ready()
  1188 |     const kept = await list()
  1189 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  1190 |     if (kept.length && kept.length < v.paths.length) half++
  1191 |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
  1192 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  1193 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  1194 |   }
  1195 |   say(`usługa zabita ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  1196 |   expect(cut).toBe(CUTS)
  1197 | })
  1198 | 
  1199 | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  1200 |   test.setTimeout(30 * 60_000)
  1201 |   const random = chance(SEED + 1)
  1202 |   let cut = 0
  1203 |   let half = 0
  1204 |   let tries = 0
  1205 |   let took = 0
  1206 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  1207 |     const v = victims('Losowe', 24, 12, `adm${n}`)
  1208 |     const beside = victims('Obok', 2, 2, `ob${n}`)
  1209 |     const moved = await put(...v.paths, ...beside.paths)
  1210 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  1211 |     const t = await ticket(...ids)
  1212 |     const from = Date.now()
  1213 |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  1214 |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  1215 |     // The first start of the program is slow, the second one is measured.
  1216 |     const delay = n < 2 ? -1 : Math.floor(random() * took)
  1217 |     if (delay >= 0) {
  1218 |       tries++
  1219 |       await sleep(delay)
  1220 |       child.kill()
  1221 |     }
  1222 |     const code = await end
  1223 |     if (delay < 0) took = Date.now() - from
  1224 |     else if (code !== 0) cut++
  1225 |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  1226 |     expect(textsBelow(v.dir), why).toEqual([])
  1227 |     const kept = await list()
  1228 |     const texts = textsKept()
  1229 |     expect(new Set(texts).size, why).toBe(texts.length)
  1230 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  1231 |     const left = kept.filter((i) => ids.includes(i.id))
  1232 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  1233 |     // One time it is finished, the other time what is left comes back.
  1234 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  1235 |     const rest = await list()
  1236 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  1237 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  1238 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  1239 |     expect(held(), why).toEqual([])
  1240 |   }
  1241 |   say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
> 1242 |   expect(cut).toBe(CUTS)
       |               ^ Error: expect(received).toBe(expected) // Object.is equality
  1243 | })
  1244 | 
  1245 | // ------------------------------------------------------------------ the journal, the system disk
  1246 | 
  1247 | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  1248 |   const dir = fresh('Dziennik')
  1249 |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  1250 |   const [a] = await put(file(`${dir}\\a`))
  1251 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  1252 |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  1253 |   const [b] = await put(file(`${dir}\\b`))
  1254 |   await back(a!.id!)
  1255 |   const page = await good('journal.list', { offset: 0, limit: 2 })
  1256 |   expect(page.total).toBe(Number(total) + 3)
  1257 |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  1258 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  1259 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  1260 |   await back(b!.id!)
  1261 | })
  1262 | 
  1263 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  1264 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  1265 |   await ready(PLACE)
  1266 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  1267 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  1268 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  1269 |   const before = outside.map((p) => snap(p))
  1270 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  1271 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  1272 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  1273 |   }
  1274 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  1275 |   expect(outside.map((p) => snap(p))).toEqual(before)
  1276 |   // The quarantine of the other disk does not exist for it either.
  1277 |   expect(await list()).toEqual([])
  1278 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1279 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1280 |   // Inside it works, on the disk Windows runs from.
  1281 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1282 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1283 |   const t = await ticket(near!.id!)
  1284 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1285 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1286 |   expect(purge(t)).toBe(50)
  1287 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1288 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1289 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1290 |   await ready()
  1291 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1292 | })
  1293 | 
  1294 | test('zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna', async () => {
  1295 |   const dir = fresh('Zwykla')
  1296 |   const plain = `${DRIVE}$RegulatedSpace.Quarantine`
  1297 |   const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  1298 |   expect(setup('install')).toBe(0)
  1299 |   const agent = Agent.open('helper')
  1300 |   try {
  1301 |     mkdirSync(`${dir}\\Folder`)
  1302 |     file(`${dir}\\Folder\\w środku`, 'w środku')
  1303 |     const paths = [`${dir}\\Folder`, file(`${dir}\\plik.txt`, 'plik')]
  1304 |     const before = snap(dir)
  1305 |     const { items } = (await agent.ask('files.measure', { paths })) as unknown as { items: Measured[] }
  1306 |     const { results } = (await agent.service('q.put', { items: items.map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1307 |     expect(results.map((r) => r.error)).toEqual([undefined, undefined])
  1308 |     const [folder, alone] = results.map((r) => r.id!)
  1309 |     expect(readdirSync(plain).sort()).toEqual([folder, alone].sort())
  1310 |     expect(sddl(plain)).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  1311 |     // The two versions do not see each other's things.
  1312 |     expect(await list()).toEqual([])
  1313 |     expect(await agent.service('q.list')).toMatchObject({ ok: true, total: 2, gaps: [] })
  1314 |     // With a number no file has: were the rules not there, this would still not move anything.
  1315 |     const system = ['C:\\Windows', 'C:\\Windows\\notepad.exe', 'C:\\Program Files', 'C:\\Users', 'C:\\ProgramData\\Microsoft', `${REAL.programs}\\rs-service.exe`]
  1316 |     const no = (await agent.service('q.put', { items: system.map((path) => ({ path, record: 5, seq: 9999, bytes: 0, files: 0 })), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1317 |     expect(no.results.map((r) => r.code)).toEqual(system.map(() => 'odmowa'))
  1318 |     expect(setup('remove')).toBe(19)
  1319 |     expect((await agent.service('q.restore', { ids: [folder, alone] })).results).toEqual([{ id: folder, path: paths[0] }, { id: alone, path: paths[1] }])
  1320 |     expect(snap(dir).slice(1)).toEqual(before.slice(1))
  1321 |     const again = (await agent.service('q.put', { items: items.slice(0, 1).map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  1322 |     const t = await agent.service('q.ticket', { ids: [again.results[0]!.id] })
  1323 |     expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  1324 |     expect(readdirSync(plain)).toEqual([])
  1325 |     expect(readdirSync(dir)).toEqual(['plik.txt'])
  1326 |   } finally {
  1327 |     await agent.close()
  1328 |   }
  1329 |   expect(setup('remove')).toBe(0)
  1330 |   expect(service(REAL).exists).toBe(false)
  1331 | })
  1332 | 
  1333 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  1334 |   await ready(PLACE)
  1335 |   const cloud = `${PLACE}\\Kopie\\chmura`
  1336 |   const script = (...args: string[]): void => {
  1337 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
  1338 |     if (r.code !== 0) throw new Error(r.out)
  1339 |   }
  1340 |   script('-Zbuduj')
  1341 |   try {
  1342 |     const only = `${cloud}\\tylko w chmurze.bin`
```