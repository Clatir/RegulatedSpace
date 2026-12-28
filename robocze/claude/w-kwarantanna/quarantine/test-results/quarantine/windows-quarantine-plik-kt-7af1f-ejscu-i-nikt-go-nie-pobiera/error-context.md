# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera
- Location: tests\windows\quarantine.spec.ts:1151:1

# Error details

```
Error: C:\rs-test\miejsce\Kopie\chmura

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "zmienione",
  }
```

# Test source

```ts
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
  1157 |   }
  1158 |   script('-Zbuduj')
  1159 |   try {
  1160 |     const only = `${cloud}\\tylko w chmurze.bin`
  1161 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${only}')`))
  1162 |     const before = attributes()
  1163 |     expect(before & 0x400000).toBeTruthy()
  1164 |     for (const p of [only, cloud, `${PLACE}\\Kopie`]) {
  1165 |       const r = await attempt(p)
> 1166 |       expect(r, p).toMatchObject({ code: 'odmowa' })
       |                    ^ Error: C:\rs-test\miejsce\Kopie\chmura
  1167 |       say(`chmura: ${p.slice(PLACE.length)}: ${r.error}`)
  1168 |     }
  1169 |     expect(attributes()).toBe(before)
  1170 |     expect(await list()).toEqual([])
  1171 |   } finally {
  1172 |     script('-Sprzatnij')
  1173 |   }
  1174 | })
  1175 | 
```