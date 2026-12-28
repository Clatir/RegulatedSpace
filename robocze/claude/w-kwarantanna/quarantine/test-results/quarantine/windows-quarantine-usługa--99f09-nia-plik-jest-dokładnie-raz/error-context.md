# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz
- Location: tests\windows\quarantine.spec.ts:1073:1

# Error details

```
Error: q.restore, punkt 1, zaraz po przerwaniu

expect(received).toEqual(expected) // deep equality

- Expected  - 5
+ Received  + 1

- Array [
-   "q.restore1-0-0",
-   "q.restore1-0-1",
-   "q.restore1-0-2",
- ]
+ Array []
```

# Test source

```ts
  962  | test('czego nie da się odczytać, o tym lista mówi, a zmienione uprawnienia folderu kwarantanny wracają', async () => {
  963  |   const dir = fresh('Braki')
  964  |   const [whole, noText, opened] = await put(file(`${dir}\\cały`, 'cały'), file(`${dir}\\bez opisu`, 'bez opisu'), file(`${dir}\\otwarty`, 'otwarty'))
  965  |   expect((await page()).gaps).toEqual([])
  966  |   // As Explorer does it for somebody who wants to look into the folder.
  967  |   const change = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${path}' /setowner '*${owner.sid}' | Out-Null`)
  968  |   const rights = sddl(HOLD)
  969  |   change(HOLD)
  970  |   expect(sddl(HOLD)).not.toBe(rights)
  971  |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  972  |   expect(sddl(HOLD)).toBe(rights)
  973  | 
  974  |   const meta = `${HOLD}\\${noText!.id}\\meta.json`
  975  |   const text = readFileSync(meta, 'utf8')
  976  |   writeFileSync(meta, '{')
  977  |   change(`${HOLD}\\${opened!.id}`)
  978  |   const p = await page()
  979  |   expect(p.items.map((i) => i.id)).toEqual([whole!.id])
  980  |   expect(p.total).toBe(1)
  981  |   expect(p.gaps).toHaveLength(2)
  982  |   for (const id of [noText!.id!, opened!.id!]) expect(p.gaps.find((g) => g.includes(id)), id).toMatch(/^Dysk T: .*Nadal leży w kwarantannie/)
  983  |   for (const r of [noText!, opened!]) expect(readFileSync(itemOf(r.id!), 'utf8')).toBe(r.path.slice(dir.length + 1))
  984  |   // Put right by hand: over the old text, so that Windows is still its owner.
  985  |   writeFileSync(meta, text)
  986  |   ps(`icacls '${HOLD}\\${opened!.id}' /setowner '*S-1-5-32-544' | Out-Null; icacls '${HOLD}\\${opened!.id}' /remove '*${owner.sid}' | Out-Null`)
  987  |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  988  |   expect((await restore(whole!.id!, noText!.id!, opened!.id!)).filter((r) => r.error)).toEqual([])
  989  | })
  990  | 
  991  | test('pomocnika nie da się odinstalować, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić', async () => {
  992  |   const dir = fresh('Odinstalowanie')
  993  |   const remove = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
  994  |   const [r] = await put(file(`${dir}\\plik`, 'mój'))
  995  |   expect(remove()).toBe(19)
  996  |   const meta = `${HOLD}\\${r!.id}\\meta.json`
  997  |   const text = readFileSync(meta, 'utf8')
  998  |   writeFileSync(meta, '{')
  999  |   expect(remove()).toBe(19)
  1000 |   writeFileSync(meta, text)
  1001 |   ps(`icacls '${HOLD}\\${r!.id}' /grant '*${owner.sid}:F' | Out-Null`)
  1002 |   expect(remove()).toBe(19)
  1003 |   ps(`icacls '${HOLD}\\${r!.id}' /remove '*${owner.sid}' | Out-Null`)
  1004 |   // Nothing was touched: the service is there and gives the file back.
  1005 |   expect(service(TEST).exists).toBe(true)
  1006 |   expect(await list()).toMatchObject([{ id: r!.id }])
  1007 |   expect((await restore(r!.id!))[0]!.path).toBe(`${dir}\\plik`)
  1008 |   expect(readFileSync(`${dir}\\plik`, 'utf8')).toBe('mój')
  1009 |   // What stays of the helper must not have the names of files in it. A file somebody has open makes its folder stay.
  1010 |   const busy = openSync(`${TEST.data}\\journal\\a.txt`, 'w')
  1011 |   const lines = `${TEST.data}\\journal\\operations.jsonl`
  1012 |   expect(readFileSync(lines, 'utf8')).toContain('Odinstalowanie')
  1013 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${TEST.data}\\journal\\a.txt', 'Open', 'Read', 'ReadWrite'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  1014 |   await new Promise((go) => hold.stdout!.once('data', go))
  1015 |   closeSync(busy)
  1016 |   expect(remove()).toBe(20)
  1017 |   expect(existsSync(`${TEST.data}\\journal\\a.txt`)).toBe(true)
  1018 |   expect(existsSync(lines)).toBe(false)
  1019 |   hold.kill()
  1020 |   await new Promise((go) => hold.once('exit', go))
  1021 |   expect(remove()).toBe(0)
  1022 |   expect(service(TEST).exists).toBe(false)
  1023 |   expect(existsSync(TEST.data)).toBe(false)
  1024 | })
  1025 | 
  1026 | // ------------------------------------------------------------------ cut off
  1027 | 
  1028 | /** The things of one try: each file has a text nobody else has. */
  1029 | interface Victims {
  1030 |   dir: string
  1031 |   paths: string[]
  1032 |   texts: string[]
  1033 | }
  1034 | function victims(name: string, folders: number, files: number, mark: string): Victims {
  1035 |   const dir = fresh(name)
  1036 |   const v: Victims = { dir, paths: [], texts: [] }
  1037 |   for (let i = 0; i < folders; i++) {
  1038 |     const path = `${dir}\\f${i}`
  1039 |     v.paths.push(path)
  1040 |     // Every third one is a single file.
  1041 |     if (i % 3 === 2) {
  1042 |       v.texts.push(`${mark}-${i}`)
  1043 |       writeFileSync(path, v.texts.at(-1)!)
  1044 |       continue
  1045 |     }
  1046 |     mkdirSync(`${path}\\w`, { recursive: true })
  1047 |     for (let k = 0; k < files; k++) {
  1048 |       v.texts.push(`${mark}-${i}-${k}`)
  1049 |       writeFileSync(`${path}\\${k % 2 ? 'w\\' : ''}p${k}`, v.texts.at(-1)!)
  1050 |     }
  1051 |   }
  1052 |   return v
  1053 | }
  1054 | function textsBelow(path: string): string[] {
  1055 |   if (!existsSync(path)) return []
  1056 |   if (!statSync(path).isDirectory()) return [readFileSync(path, 'utf8')]
  1057 |   return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
  1058 | }
  1059 | const textsKept = (): string[] => held().flatMap((id) => textsBelow(itemOf(id)))
  1060 | /** Every file is there exactly once, in its place or in the quarantine. */
  1061 | function once(v: Victims, why: string): void {
> 1062 |   expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
       |                                                              ^ Error: q.restore, punkt 1, zaraz po przerwaniu
  1063 | }
  1064 | 
  1065 | /** So long before the end the order to kill has to go out: taskkill needs a moment itself. */
  1066 | const KILL_MS = 80
  1067 | /** A random moment of something that takes so long. */
  1068 | const moment = (random: () => number, took: number): number => Math.max(0, Math.floor(random() * took) - KILL_MS)
  1069 | /** So many times it has to be cut off before its end, and so many tries are enough for that. */
  1070 | const CUTS = 50
  1071 | const MOST = 120
  1072 | 
  1073 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  1074 |   test.setTimeout(20 * 60_000)
  1075 |   let points = 0
  1076 |   for (const what of ['q.put', 'q.restore'] as const) {
  1077 |     for (let n = 1; ; n++) {
  1078 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  1079 |       const items = (await measure(...v.paths)).map(exact)
  1080 |       const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  1081 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  1082 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  1083 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  1084 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  1085 |       await ready()
  1086 |       const kept = await list()
  1087 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  1088 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  1089 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  1090 |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  1091 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  1092 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  1093 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  1094 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  1095 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  1096 |       if (r) break
  1097 |       points++
  1098 |     }
  1099 |   }
  1100 |   say(`przerwania w punktach: ${points}`)
  1101 |   expect(points).toBeGreaterThanOrEqual(12)
  1102 | })
  1103 | 
  1104 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  1105 |   test.setTimeout(20 * 60_000)
  1106 |   let points = 0
  1107 |   for (let n = 1; ; n++) {
  1108 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  1109 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  1110 |     const moved = await put(...v.paths, ...beside.paths)
  1111 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  1112 |     const t = await ticket(...ids)
  1113 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  1114 |     const code = purge(t)
  1115 |     rmSync(POINT)
  1116 |     const kept = await list()
  1117 |     const texts = textsKept()
  1118 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  1119 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  1120 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  1121 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  1122 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  1123 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  1124 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  1125 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  1126 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  1127 |     const rest = await list()
  1128 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  1129 |     await back(...rest.map((i) => i.id))
  1130 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  1131 |     if (code === 0) break
  1132 |     points++
  1133 |   }
  1134 |   say(`przerwania usuwania w punktach: ${points}`)
  1135 |   expect(points).toBeGreaterThanOrEqual(10)
  1136 | })
  1137 | 
  1138 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  1139 |   test.setTimeout(30 * 60_000)
  1140 |   const random = chance(SEED)
  1141 |   let cut = 0
  1142 |   let half = 0
  1143 |   let tries = 0
  1144 |   const took = { 'q.put': 0, 'q.restore': 0 }
  1145 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  1146 |     const what = n % 2 ? 'q.restore' : 'q.put'
  1147 |     const v = victims('Losowe', 40, 3, `los${n}`)
  1148 |     const items = (await measure(...v.paths)).map(exact)
  1149 |     const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  1150 |     const { pid } = await good('hello')
  1151 |     const from = Date.now()
  1152 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  1153 |     // The first two only measure the time.
  1154 |     const delay = n < 2 ? -1 : moment(random, took[what])
  1155 |     if (delay >= 0) {
  1156 |       tries++
  1157 |       await sleep(delay)
  1158 |       run('taskkill.exe', ['/F', '/PID', String(pid)])
  1159 |       await pipe.gone()
  1160 |     }
  1161 |     const ms = await answer
  1162 |     if (delay < 0) took[what] = ms
```