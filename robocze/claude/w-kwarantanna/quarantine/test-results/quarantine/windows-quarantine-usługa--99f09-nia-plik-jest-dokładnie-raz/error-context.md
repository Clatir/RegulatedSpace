# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz
- Location: tests\windows\quarantine.spec.ts:1091:1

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
  980  | test('czego nie da się odczytać, o tym lista mówi, a zmienione uprawnienia folderu kwarantanny wracają', async () => {
  981  |   const dir = fresh('Braki')
  982  |   const [whole, noText, opened] = await put(file(`${dir}\\cały`, 'cały'), file(`${dir}\\bez opisu`, 'bez opisu'), file(`${dir}\\otwarty`, 'otwarty'))
  983  |   expect((await page()).gaps).toEqual([])
  984  |   // As Explorer does it for somebody who wants to look into the folder.
  985  |   const change = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${path}' /setowner '*${owner.sid}' | Out-Null`)
  986  |   const rights = sddl(HOLD)
  987  |   change(HOLD)
  988  |   expect(sddl(HOLD)).not.toBe(rights)
  989  |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  990  |   expect(sddl(HOLD)).toBe(rights)
  991  | 
  992  |   const meta = `${HOLD}\\${noText!.id}\\meta.json`
  993  |   const text = readFileSync(meta, 'utf8')
  994  |   writeFileSync(meta, '{')
  995  |   change(`${HOLD}\\${opened!.id}`)
  996  |   const p = await page()
  997  |   expect(p.items.map((i) => i.id)).toEqual([whole!.id])
  998  |   expect(p.total).toBe(1)
  999  |   expect(p.gaps).toHaveLength(2)
  1000 |   for (const id of [noText!.id!, opened!.id!]) expect(p.gaps.find((g) => g.includes(id)), id).toMatch(/^Dysk T: .*Nadal leży w kwarantannie/)
  1001 |   for (const r of [noText!, opened!]) expect(readFileSync(itemOf(r.id!), 'utf8')).toBe(r.path.slice(dir.length + 1))
  1002 |   // Put right by hand: over the old text, so that Windows is still its owner.
  1003 |   writeFileSync(meta, text)
  1004 |   ps(`icacls '${HOLD}\\${opened!.id}' /setowner '*S-1-5-32-544' | Out-Null; icacls '${HOLD}\\${opened!.id}' /remove '*${owner.sid}' | Out-Null`)
  1005 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  1006 |   expect((await restore(whole!.id!, noText!.id!, opened!.id!)).filter((r) => r.error)).toEqual([])
  1007 | })
  1008 | 
  1009 | test('pomocnika nie da się odinstalować, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić', async () => {
  1010 |   const dir = fresh('Odinstalowanie')
  1011 |   const remove = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
  1012 |   const [r] = await put(file(`${dir}\\plik`, 'mój'))
  1013 |   expect(remove()).toBe(19)
  1014 |   const meta = `${HOLD}\\${r!.id}\\meta.json`
  1015 |   const text = readFileSync(meta, 'utf8')
  1016 |   writeFileSync(meta, '{')
  1017 |   expect(remove()).toBe(19)
  1018 |   writeFileSync(meta, text)
  1019 |   ps(`icacls '${HOLD}\\${r!.id}' /grant '*${owner.sid}:F' | Out-Null`)
  1020 |   expect(remove()).toBe(19)
  1021 |   ps(`icacls '${HOLD}\\${r!.id}' /remove '*${owner.sid}' | Out-Null`)
  1022 |   // Nothing was touched: the service is there and gives the file back.
  1023 |   expect(service(TEST).exists).toBe(true)
  1024 |   expect(await list()).toMatchObject([{ id: r!.id }])
  1025 |   expect((await restore(r!.id!))[0]!.path).toBe(`${dir}\\plik`)
  1026 |   expect(readFileSync(`${dir}\\plik`, 'utf8')).toBe('mój')
  1027 |   // What stays of the helper must not have the names of files in it. A file somebody has open makes its folder stay.
  1028 |   const busy = openSync(`${TEST.data}\\journal\\a.txt`, 'w')
  1029 |   const lines = `${TEST.data}\\journal\\operations.jsonl`
  1030 |   expect(readFileSync(lines, 'utf8')).toContain('Odinstalowanie')
  1031 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${TEST.data}\\journal\\a.txt', 'Open', 'Read', 'ReadWrite'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  1032 |   await new Promise((go) => hold.stdout!.once('data', go))
  1033 |   closeSync(busy)
  1034 |   expect(remove()).toBe(20)
  1035 |   expect(existsSync(`${TEST.data}\\journal\\a.txt`)).toBe(true)
  1036 |   expect(existsSync(lines)).toBe(false)
  1037 |   hold.kill()
  1038 |   await new Promise((go) => hold.once('exit', go))
  1039 |   expect(remove()).toBe(0)
  1040 |   expect(service(TEST).exists).toBe(false)
  1041 |   expect(existsSync(TEST.data)).toBe(false)
  1042 | })
  1043 | 
  1044 | // ------------------------------------------------------------------ cut off
  1045 | 
  1046 | /** The things of one try: each file has a text nobody else has. */
  1047 | interface Victims {
  1048 |   dir: string
  1049 |   paths: string[]
  1050 |   texts: string[]
  1051 | }
  1052 | function victims(name: string, folders: number, files: number, mark: string): Victims {
  1053 |   const dir = fresh(name)
  1054 |   const v: Victims = { dir, paths: [], texts: [] }
  1055 |   for (let i = 0; i < folders; i++) {
  1056 |     const path = `${dir}\\f${i}`
  1057 |     v.paths.push(path)
  1058 |     // Every third one is a single file.
  1059 |     if (i % 3 === 2) {
  1060 |       v.texts.push(`${mark}-${i}`)
  1061 |       writeFileSync(path, v.texts.at(-1)!)
  1062 |       continue
  1063 |     }
  1064 |     mkdirSync(`${path}\\w`, { recursive: true })
  1065 |     for (let k = 0; k < files; k++) {
  1066 |       v.texts.push(`${mark}-${i}-${k}`)
  1067 |       writeFileSync(`${path}\\${k % 2 ? 'w\\' : ''}p${k}`, v.texts.at(-1)!)
  1068 |     }
  1069 |   }
  1070 |   return v
  1071 | }
  1072 | function textsBelow(path: string): string[] {
  1073 |   if (!existsSync(path)) return []
  1074 |   if (!statSync(path).isDirectory()) return [readFileSync(path, 'utf8')]
  1075 |   return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
  1076 | }
  1077 | const textsKept = (): string[] => held().flatMap((id) => textsBelow(itemOf(id)))
  1078 | /** Every file is there exactly once, in its place or in the quarantine. */
  1079 | function once(v: Victims, why: string): void {
> 1080 |   expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
       |                                                              ^ Error: q.restore, punkt 1, zaraz po przerwaniu
  1081 | }
  1082 | 
  1083 | /** So long before the end the order to kill has to go out: taskkill needs a moment itself. */
  1084 | const KILL_MS = 80
  1085 | /** A random moment of something that takes so long. */
  1086 | const moment = (random: () => number, took: number): number => Math.max(0, Math.floor(random() * took) - KILL_MS)
  1087 | /** So many times it has to be cut off before its end, and so many tries are enough for that. */
  1088 | const CUTS = 50
  1089 | const MOST = 120
  1090 | 
  1091 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  1092 |   test.setTimeout(20 * 60_000)
  1093 |   let points = 0
  1094 |   for (const what of ['q.put', 'q.restore'] as const) {
  1095 |     for (let n = 1; ; n++) {
  1096 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  1097 |       const items = (await measure(...v.paths)).map(exact)
  1098 |       const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  1099 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  1100 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  1101 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  1102 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  1103 |       await ready()
  1104 |       const kept = await list()
  1105 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  1106 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  1107 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  1108 |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  1109 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  1110 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  1111 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  1112 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  1113 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  1114 |       if (r) break
  1115 |       points++
  1116 |     }
  1117 |   }
  1118 |   say(`przerwania w punktach: ${points}`)
  1119 |   expect(points).toBeGreaterThanOrEqual(12)
  1120 | })
  1121 | 
  1122 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  1123 |   test.setTimeout(20 * 60_000)
  1124 |   let points = 0
  1125 |   for (let n = 1; ; n++) {
  1126 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  1127 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  1128 |     const moved = await put(...v.paths, ...beside.paths)
  1129 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  1130 |     const t = await ticket(...ids)
  1131 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  1132 |     const code = purge(t)
  1133 |     rmSync(POINT)
  1134 |     const kept = await list()
  1135 |     const texts = textsKept()
  1136 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  1137 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  1138 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  1139 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  1140 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  1141 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  1142 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  1143 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  1144 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  1145 |     const rest = await list()
  1146 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  1147 |     await back(...rest.map((i) => i.id))
  1148 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  1149 |     if (code === 0) break
  1150 |     points++
  1151 |   }
  1152 |   say(`przerwania usuwania w punktach: ${points}`)
  1153 |   expect(points).toBeGreaterThanOrEqual(10)
  1154 | })
  1155 | 
  1156 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  1157 |   test.setTimeout(30 * 60_000)
  1158 |   const random = chance(SEED)
  1159 |   let cut = 0
  1160 |   let half = 0
  1161 |   let tries = 0
  1162 |   const took = { 'q.put': 0, 'q.restore': 0 }
  1163 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  1164 |     const what = n % 2 ? 'q.restore' : 'q.put'
  1165 |     const v = victims('Losowe', 40, 3, `los${n}`)
  1166 |     const items = (await measure(...v.paths)).map(exact)
  1167 |     const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  1168 |     const { pid } = await good('hello')
  1169 |     const from = Date.now()
  1170 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  1171 |     // The first two only measure the time.
  1172 |     const delay = n < 2 ? -1 : moment(random, took[what])
  1173 |     if (delay >= 0) {
  1174 |       tries++
  1175 |       await sleep(delay)
  1176 |       run('taskkill.exe', ['/F', '/PID', String(pid)])
  1177 |       await pipe.gone()
  1178 |     }
  1179 |     const ms = await answer
  1180 |     if (delay < 0) took[what] = ms
```