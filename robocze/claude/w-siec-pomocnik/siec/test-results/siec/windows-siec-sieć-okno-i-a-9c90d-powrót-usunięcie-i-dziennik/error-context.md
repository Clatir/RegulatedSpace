# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: okno i agent mówią jednym językiem: skan, kwarantanna, powrót, usunięcie i dziennik
- Location: tests\windows\siec.spec.ts:987:1

# Error details

```
Error: {"ok":false,"code":"czesciowo","error":"Z dysku sieciowego usunięto trwale: 1 plik, 12,0 KB. Z reszty mogła zniknąć część: sprawdź to na ekranie „Kwarantanna”. To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („2.bin”)"}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "czesciowo",
-   "error": StringMatching /tylko część: 1\splik/,
+   "error": "Z dysku sieciowego usunięto trwale: 1 plik, 12,0 KB. Z reszty mogła zniknąć część: sprawdź to na ekranie „Kwarantanna”. To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („2.bin”)",
    "ok": false,
  }
```

# Test source

```ts
  946  |     return { path: `N:\\${n}`, record: 0, seq: 0, bytes: view.row(i).alloc, files: 1, mtime: view.s.mtime[i]! * 1000 }
  947  |   })
  948  |   const ids: string[] = []
  949  |   for (let i = 0; i < wishes.length; i += 1000) ids.push(...(await time('przeniesienie 1000 rzeczy', () => putAs(wishes.slice(i, i + 1000)))).map((r) => r.id!))
  950  |   expect(ids.every(Boolean)).toBe(true)
  951  |   const items: QuarantineItem[] = []
  952  |   let pages = 0
  953  |   let version: unknown
  954  |   await time('lista 3000 rzeczy', async () => {
  955  |     for (let total = 1; items.length < total; pages++) {
  956  |       const p = (await good('net.list', { offset: items.length })) as unknown as Page
  957  |       expect(p.items.length).toBeGreaterThan(0)
  958  |       if (pages) expect(p.version).toBe(version)
  959  |       ;({ total, version } = p)
  960  |       items.push(...p.items)
  961  |     }
  962  |   })
  963  |   expect(pages).toBeGreaterThan(1)
  964  |   expect(new Set(items.map((i) => i.id))).toEqual(new Set(ids))
  965  |   const w = await time('ważenie 3000 rzeczy', () => weigh(...ids))
  966  |   expect(w).toMatchObject({ files: 3000, bytes: items.reduce((a, i) => a + i.bytes, 0) })
  967  |   expect(w.paths.length + (w.morePaths ?? 0)).toBe(3000)
  968  |   const t = await ticket(w, ids.length)
  969  |   expect(consent(t)).toBe(0)
  970  |   const r = await time('usunięcie 3000 rzeczy', () => purge(t.ticketId, ...ids))
  971  |   expect(r).toMatchObject({ ok: true, files: 3000 })
  972  |   expect(r.results.filter((x) => x.code)).toEqual([])
  973  |   expect(existsSync(HOLD)).toBe(false)
  974  | })
  975  | 
  976  | // ------------------------------------------------------------------ the window
  977  | 
  978  | /** The window's own side. It is no part of the tests' project (tsconfig.e2e.json), so only what is used here is described. */
  979  | interface Main {
  980  |   createBin(d: Record<string, unknown>): BinApi & { dispose(): void }
  981  |   createNetBooks(o: { journal: string; bins: string; purges: string; moves: string; log: (level: string, text: string, e?: unknown) => void }): { entries(): JournalEntry[] }
  982  |   ScanEngine: new (dir: string) => { take(id: string, file: string): unknown; items(id: string, nodes: number[]): unknown[]; bin(list: unknown): void; row(id: string, node: number): { files: number; alloc: number } }
  983  | }
  984  | // Loaded with this file: later Playwright does not know „@shared” any more.
  985  | const { createBin, createNetBooks, ScanEngine } = Object.assign({}, ...['quarantine', 'quarantine/netBooks', 'scan/engine'].map((f): unknown => createRequire(__filename)(`../../src/main/${f}`))) as Main
  986  | 
  987  | test('sieć: okno i agent mówią jednym językiem: skan, kwarantanna, powrót, usunięcie i dziennik', async () => {
  988  |   lay({ ...FILM, 'raport.txt': 'Raport', 'zbędne\\a.bin': 20_000, 'zbędne\\b.bin': 30_000 })
  989  |   const dir = `${ROOT}\\okno`
  990  |   rmSync(dir, { recursive: true, force: true })
  991  |   mkdirSync(dir, { recursive: true })
  992  |   const engine = new ScanEngine(dir)
  993  |   const books = createNetBooks({ journal: `${dir}\\net-journal.json`, bins: `${dir}\\net-bins.json`, purges: `${dir}\\net-purges.json`, moves: `${dir}\\net-moves.json`, log: (_, m, e) => say(`${m} ${String(e)}`) })
  994  |   let agree = true
  995  |   const bin = createBin({
  996  |     link: {
  997  |       service: (cmd: string, args?: Record<string, unknown>) => agent.service(cmd, args),
  998  |       agent: (cmd: string, args?: Record<string, unknown>, ms?: number) => agent.ask(cmd, args, ms),
  999  |       consent: async (ticketId: string, summary: string) => (agree && consent({ ticketId, summary }) === 0 ? { ok: true } : { ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' })
  1000 |     },
  1001 |     books,
  1002 |     engine: { items: async (id: string, nodes: number[]) => engine.items(id, nodes), bin: async (list: unknown) => engine.bin(list) },
  1003 |     settings: () => ({ keep: [] }),
  1004 |     awake: (work: () => Promise<unknown>) => work(),
  1005 |     log: (_: string, m: string, e?: unknown) => say(`okno: ${m} ${e === undefined ? '' : String(e)}`)
  1006 |   })
  1007 |   const { view, file } = await scan('N:\\', '0123456789abcdef0123456789abcdef')
  1008 |   engine.take(view.id, file)
  1009 |   const nodes = (...paths: string[]): number[] => paths.map((p) => at(view, p))
  1010 |   const before = tree(DISK, true)
  1011 | 
  1012 |   const put = await bin.put(view.id, nodes('N:\\Filmy', 'N:\\raport.txt'))
  1013 |   expect(put, JSON.stringify(put)).toMatchObject({ ok: true, value: [{ path: 'N:\\Filmy', id: expect.any(String) }, { path: 'N:\\raport.txt', id: expect.any(String) }] })
  1014 |   const content = await bin.list()
  1015 |   if (!content.ok) throw new Error(content.error)
  1016 |   expect(content.value.gaps).toEqual([])
  1017 |   expect(content.value.items.map((i) => i.path).sort()).toEqual(['N:\\Filmy', 'N:\\raport.txt'])
  1018 |   expect(JSON.parse(readFileSync(`${dir}\\net-bins.json`, 'utf8'))).toMatchObject([{ letter: 'N', count: 2, share: SHARE }])
  1019 |   const back = await bin.restore(content.value.items.map((i) => i.id))
  1020 |   expect(back, JSON.stringify(back)).toMatchObject({ ok: true })
  1021 |   expect(tree(DISK, true)).toEqual(before)
  1022 | 
  1023 |   // „Usuń trwale” of what the scan saw: without the consent everything goes back, with it only that goes.
  1024 |   const [node] = nodes('N:\\zbędne') as [number]
  1025 |   const row = engine.row(view.id, node)
  1026 |   agree = false
  1027 |   const no = await bin.erase(view.id, [node], { files: row.files, bytes: row.alloc })
  1028 |   expect(no, JSON.stringify(no)).toMatchObject({ ok: false, code: 'zgoda', error: expect.stringContaining('Pliki wróciły na swoje miejsce') })
  1029 |   expect(tree(DISK, true)).toEqual(before)
  1030 |   agree = true
  1031 |   const yes = await bin.erase(view.id, [node], { files: row.files, bytes: row.alloc })
  1032 |   expect(yes, JSON.stringify(yes)).toMatchObject({ ok: true, value: { removed: { files: 2, bytes: row.alloc, places: 1 }, refused: [] } })
  1033 |   expect(Object.keys(tree(DISK)).filter((p) => p.startsWith('zbędne'))).toEqual([])
  1034 |   expect(existsSync(HOLD)).toBe(false)
  1035 | 
  1036 |   // A part that cannot go: the window says so and the rest waits in the quarantine.
  1037 |   lay({ 'nowe\\1.bin': 10_000, 'nowe\\2.bin': 10_000 })
  1038 |   const [m] = await measure('N:\\nowe')
  1039 |   const moved = await bin.putMeasured([wish(m!)], 'Test')
  1040 |   if (!moved.ok) throw new Error(moved.error)
  1041 |   const id = moved.value[0]!.id!
  1042 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(id)}\\item\\2.bin', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  1043 |   await new Promise((r) => hold.stdout!.once('data', r))
  1044 |   const part = await bin.purge([id], { files: m!.files, bytes: m!.bytes })
  1045 |   hold.kill()
> 1046 |   expect(part, JSON.stringify(part)).toMatchObject({ ok: false, code: 'czesciowo', error: expect.stringMatching(/tylko część: 1\splik/) })
       |                                      ^ Error: {"ok":false,"code":"czesciowo","error":"Z dysku sieciowego usunięto trwale: 1 plik, 12,0 KB. Z reszty mogła zniknąć część: sprawdź to na ekranie „Kwarantanna”. To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („2.bin”)"}
  1047 |   expect(await bin.list()).toMatchObject({ ok: true, value: { items: [{ id, partial: true, files: 1 }] } })
  1048 |   // A service that cannot be asked: nothing has gone, and the window does not say that it does not know.
  1049 |   await sleep(500)
  1050 |   const rest = await weigh(id)
  1051 |   const journal = books.entries().map((e) => `${e.what} ${e.path} ${e.ok}`)
  1052 |   expect(journal[0]).toBe('usuniecie N:\\nowe false')
  1053 |   expect(journal).toContain('przywrocenie N:\\Filmy true')
  1054 |   expect(journal).toContain('usuniecie N:\\zbędne true')
  1055 |   expect(await bin.purge([id], { files: rest.files, bytes: rest.bytes })).toMatchObject({ ok: true })
  1056 |   expect(existsSync(HOLD)).toBe(false)
  1057 |   bin.dispose()
  1058 | })
  1059 | 
  1060 | /** The program itself with the real agent and service. Windows' consent is given by the account of CI, as in every test here. */
  1061 | test('sieć: pełna droga w prawdziwym oknie: skan, kwarantanna, powrót i trwałe usunięcie za zgodą', async () => {
  1062 |   lay({ ...FILM, 'raport.txt': 'Raport' })
  1063 |   const before = tree(DISK, true)
  1064 |   const [film] = await measure('N:\\Filmy')
  1065 |   const size = `4 pliki, ${formatSize(film!.bytes)}`
  1066 |   if (!existsSync('out/main/index.js')) {
  1067 |     const built = run(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build'])
  1068 |     if (built.code !== 0) throw new Error(`okno: ${built.code} ${built.out}`)
  1069 |   }
  1070 |   const { app, page, errors } = await launch({ env: { RS_AGENT_PATH: exe('helper-test', 'rs-agent') } })
  1071 |   const dialog = page.getByTestId('remove-dialog')
  1072 |   const lying = page.getByTestId('bin-table').getByTestId('table-row')
  1073 |   const folder = page.getByTestId('folders-table').getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText('Filmy', { exact: true }) })
  1074 |   try {
  1075 |     await page.getByTestId('nav-disk').click()
  1076 |     await page.getByTestId('disk-N').getByTestId('scan-start').click()
  1077 |     await expect(page.getByTestId('scan-state')).toHaveText('✓ Skan pełny', { timeout: 120_000 })
  1078 |     await expect(page.getByTestId('own-share')).toBeVisible()
  1079 | 
  1080 |     await folder.click()
  1081 |     await expect(page.getByTestId('detail-path')).toHaveText('N:\\Filmy')
  1082 |     await page.getByTestId('detail-remove').click()
  1083 |     await dialog.getByTestId('remove-move').click()
  1084 |     await expect(folder).toContainText('w kwarantannie')
  1085 |     expect(Object.keys(tree(DISK))).toEqual(['raport.txt'])
  1086 |     expect(readdirSync(HOLD)).toHaveLength(1)
  1087 | 
  1088 |     await page.getByTestId('nav-quarantine').click()
  1089 |     await expect(page.getByTestId('bin-sum')).toHaveText(`W kwarantannie: 1 pozycja, ${size}.`)
  1090 |     await expect(page.getByTestId('bin-gaps')).toHaveCount(0)
  1091 |     await lying.click()
  1092 |     await page.getByTestId('row-restore').click()
  1093 |     await expect(page.getByTestId('bin-empty')).toBeVisible()
  1094 |     // The same files, not copies of them.
  1095 |     expect(tree(DISK, true)).toEqual(before)
  1096 |     expect(existsSync(HOLD)).toBe(false)
  1097 | 
  1098 |     // Again, from the same scan, and this time for good.
  1099 |     await page.getByTestId('nav-disk').click()
  1100 |     await expect(folder).not.toContainText('w kwarantannie')
  1101 |     await folder.click()
  1102 |     await page.getByTestId('detail-remove').click()
  1103 |     await dialog.getByTestId('remove-move').click()
  1104 |     await expect(folder).toContainText('w kwarantannie')
  1105 |     await page.getByTestId('nav-quarantine').click()
  1106 |     await lying.click()
  1107 |     await page.getByTestId('row-purge').click()
  1108 |     await expect(page.getByTestId('purge-consent')).toHaveText('Tego nie da się cofnąć. Windows zapyta o zgodę.')
  1109 |     expect(readdirSync(HOLD)).toHaveLength(1)
  1110 |     await page.getByTestId('purge-confirm').click()
  1111 |     await expect(page.getByTestId('toast').last()).toContainText(`Usunięto trwale: ${size}.`, { timeout: 120_000 })
  1112 |     await expect(page.getByTestId('bin-empty')).toBeVisible()
  1113 |     expect(Object.keys(tree(DISK))).toEqual(['raport.txt'])
  1114 |     expect(existsSync(HOLD)).toBe(false)
  1115 | 
  1116 |     await page.getByTestId('nav-disk').click()
  1117 |     await expect(folder).toContainText('usunięte')
  1118 |     await page.getByTestId('nav-quarantine').click()
  1119 |     await page.getByRole('radio', { name: 'Dziennik' }).click()
  1120 |     await expect(page.getByTestId('journal-table').getByTestId('table-row')).toHaveCount(4)
  1121 |     expect(errors).toEqual([])
  1122 |   } catch (e) {
  1123 |     await page.screenshot({ path: test.info().outputPath('okno.png') }).catch(() => undefined)
  1124 |     throw e
  1125 |   } finally {
  1126 |     await app.close()
  1127 |   }
  1128 | })
  1129 | 
  1130 | // ------------------------------------------------------------------ a disk of this computer
  1131 | 
  1132 | // The last one: it ends with the helper uninstalled.
  1133 | test('sieć: udział całego dysku tego komputera: kwarantanna usługi i ta z sieci leżą obok siebie', async () => {
  1134 |   for (const f of readdirSync(PLACE)) if (!f.startsWith('$')) rmSync(raw(`${PLACE}\\${f}`), { recursive: true, force: true })
  1135 |   share('rs-miejsce', PLACE)
  1136 |   connect('P', '\\\\localhost\\rs-miejsce')
  1137 |   lay({ 'z sieci.txt': 'sieć', 'stąd.txt': 'stąd', 'potem.txt': 'potem' }, PLACE)
  1138 |   const before = tree(PLACE, true)
  1139 |   const local = async (name: string): Promise<string> => {
  1140 |     const [m] = await measure(`${PLACE}\\${name}`)
  1141 |     const r = await agent.service('q.put', { items: [{ path: m!.path, record: m!.record, seq: m!.seq, bytes: m!.bytes, files: m!.files, stamp: m!.stamp }], reason: 'Test', keep: [] })
  1142 |     const [one] = r.results as PutResult[]
  1143 |     expect(one!.id, JSON.stringify(r)).toEqual(expect.any(String))
  1144 |     return one!.id!
  1145 |   }
  1146 |   // „Nie ruszać” and the programs of this computer are known by their ordinary paths.
```