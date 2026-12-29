# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: okno i agent mówią jednym językiem: skan, kwarantanna, powrót, usunięcie i dziennik
- Location: tests\windows\siec.spec.ts:836:1

# Error details

```
Error: {"ok":false,"code":"czesciowo","error":"Z dysku sieciowego usunięto trwale tylko część: 1 plik, 12,0 KB. Reszta leży w kwarantannie. Części nie udało się usunąć i nadal leży w kwarantannie. To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („2.bin”)"}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "czesciowo",
-   "error": StringMatching /tylko część: 1 plik/,
+   "error": "Z dysku sieciowego usunięto trwale tylko część: 1 plik, 12,0 KB. Reszta leży w kwarantannie. Części nie udało się usunąć i nadal leży w kwarantannie. To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („2.bin”)",
    "ok": false,
  }
```

# Test source

```ts
  795 |     return { path: `N:\\${n}`, record: 0, seq: 0, bytes: view.row(i).alloc, files: 1, mtime: view.s.mtime[i]! * 1000 }
  796 |   })
  797 |   const ids: string[] = []
  798 |   for (let i = 0; i < wishes.length; i += 1000) ids.push(...(await time('przeniesienie 1000 rzeczy', () => putAs(wishes.slice(i, i + 1000)))).map((r) => r.id!))
  799 |   expect(ids.every(Boolean)).toBe(true)
  800 |   const items: QuarantineItem[] = []
  801 |   let pages = 0
  802 |   let version = ''
  803 |   await time('lista 3000 rzeczy', async () => {
  804 |     for (let total = 1; items.length < total; pages++) {
  805 |       const p = (await good('net.list', { offset: items.length })) as unknown as Page
  806 |       expect(p.items.length).toBeGreaterThan(0)
  807 |       if (pages) expect(p.version).toBe(version)
  808 |       ;({ total, version } = p)
  809 |       items.push(...p.items)
  810 |     }
  811 |   })
  812 |   expect(pages).toBeGreaterThan(1)
  813 |   expect(new Set(items.map((i) => i.id))).toEqual(new Set(ids))
  814 |   const w = await time('ważenie 3000 rzeczy', () => weigh(...ids))
  815 |   expect(w).toMatchObject({ files: 3000, bytes: items.reduce((a, i) => a + i.bytes, 0) })
  816 |   expect(w.paths.length + (w.morePaths ?? 0)).toBe(3000)
  817 |   const t = await ticket(w, ids.length)
  818 |   expect(consent(t)).toBe(0)
  819 |   const r = await time('usunięcie 3000 rzeczy', () => purge(t.ticketId, ...ids))
  820 |   expect(r).toMatchObject({ ok: true, files: 3000 })
  821 |   expect(r.results.filter((x) => x.code)).toEqual([])
  822 |   expect(existsSync(HOLD)).toBe(false)
  823 | })
  824 | 
  825 | // ------------------------------------------------------------------ the window
  826 | 
  827 | /** The window's own side. It is no part of the tests' project (tsconfig.e2e.json), so only what is used here is described. */
  828 | interface Main {
  829 |   createBin(d: Record<string, unknown>): BinApi & { dispose(): void }
  830 |   createNetBooks(o: { journal: string; bins: string; log: (level: string, text: string, e?: unknown) => void }): { entries(): JournalEntry[] }
  831 |   ScanEngine: new (dir: string) => { take(id: string, file: string): unknown; items(id: string, nodes: number[]): unknown[]; bin(list: unknown): void; row(id: string, node: number): { files: number; alloc: number } }
  832 | }
  833 | // Loaded with this file: later Playwright does not know „@shared” any more.
  834 | const { createBin, createNetBooks, ScanEngine } = Object.assign({}, ...['quarantine', 'quarantine/netBooks', 'scan/engine'].map((f): unknown => createRequire(__filename)(`../../src/main/${f}`))) as Main
  835 | 
  836 | test('sieć: okno i agent mówią jednym językiem: skan, kwarantanna, powrót, usunięcie i dziennik', async () => {
  837 |   lay({ ...FILM, 'raport.txt': 'Raport', 'zbędne\\a.bin': 20_000, 'zbędne\\b.bin': 30_000 })
  838 |   const dir = `${ROOT}\\okno`
  839 |   rmSync(dir, { recursive: true, force: true })
  840 |   mkdirSync(dir, { recursive: true })
  841 |   const engine = new ScanEngine(dir)
  842 |   const books = createNetBooks({ journal: `${dir}\\net-journal.json`, bins: `${dir}\\net-bins.json`, log: (_, m, e) => say(`${m} ${String(e)}`) })
  843 |   let agree = true
  844 |   const bin = createBin({
  845 |     link: {
  846 |       service: (cmd: string, args?: Record<string, unknown>) => agent.service(cmd, args),
  847 |       agent: (cmd: string, args?: Record<string, unknown>, ms?: number) => agent.ask(cmd, args, ms),
  848 |       consent: async (ticketId: string, summary: string) => (agree && consent({ ticketId, summary }) === 0 ? { ok: true } : { ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' })
  849 |     },
  850 |     books,
  851 |     engine: { items: async (id: string, nodes: number[]) => engine.items(id, nodes), bin: async (list: unknown) => engine.bin(list) },
  852 |     settings: () => ({ keep: [] }),
  853 |     awake: (work: () => Promise<unknown>) => work(),
  854 |     log: (_: string, m: string, e?: unknown) => say(`okno: ${m} ${e === undefined ? '' : String(e)}`)
  855 |   })
  856 |   const { view, file } = await scan('N:\\', '0123456789abcdef0123456789abcdef')
  857 |   engine.take(view.id, file)
  858 |   const nodes = (...paths: string[]): number[] => paths.map((p) => at(view, p))
  859 |   const before = tree(DISK, true)
  860 | 
  861 |   const put = await bin.put(view.id, nodes('N:\\Filmy', 'N:\\raport.txt'))
  862 |   expect(put, JSON.stringify(put)).toMatchObject({ ok: true, value: [{ path: 'N:\\Filmy', id: expect.any(String) }, { path: 'N:\\raport.txt', id: expect.any(String) }] })
  863 |   const content = await bin.list()
  864 |   if (!content.ok) throw new Error(content.error)
  865 |   expect(content.value.gaps).toEqual([])
  866 |   expect(content.value.items.map((i) => i.path).sort()).toEqual(['N:\\Filmy', 'N:\\raport.txt'])
  867 |   expect(JSON.parse(readFileSync(`${dir}\\net-bins.json`, 'utf8'))).toEqual([{ letter: 'N', count: 2, share: SHARE }])
  868 |   const back = await bin.restore(content.value.items.map((i) => i.id))
  869 |   expect(back, JSON.stringify(back)).toMatchObject({ ok: true })
  870 |   expect(tree(DISK, true)).toEqual(before)
  871 | 
  872 |   // „Usuń trwale” of what the scan saw: without the consent everything goes back, with it only that goes.
  873 |   const [node] = nodes('N:\\zbędne') as [number]
  874 |   const row = engine.row(view.id, node)
  875 |   agree = false
  876 |   const no = await bin.erase(view.id, [node], { files: row.files, bytes: row.alloc })
  877 |   expect(no, JSON.stringify(no)).toMatchObject({ ok: false, code: 'zgoda', error: expect.stringContaining('Pliki wróciły na swoje miejsce') })
  878 |   expect(tree(DISK, true)).toEqual(before)
  879 |   agree = true
  880 |   const yes = await bin.erase(view.id, [node], { files: row.files, bytes: row.alloc })
  881 |   expect(yes, JSON.stringify(yes)).toMatchObject({ ok: true, value: { removed: { files: 2, bytes: row.alloc, places: 1 }, refused: [] } })
  882 |   expect(Object.keys(tree(DISK)).filter((p) => p.startsWith('zbędne'))).toEqual([])
  883 |   expect(existsSync(HOLD)).toBe(false)
  884 | 
  885 |   // A part that cannot go: the window says so and the rest waits in the quarantine.
  886 |   lay({ 'nowe\\1.bin': 10_000, 'nowe\\2.bin': 10_000 })
  887 |   const [m] = await measure('N:\\nowe')
  888 |   const moved = await bin.putMeasured([wish(m!)], 'Test')
  889 |   if (!moved.ok) throw new Error(moved.error)
  890 |   const id = moved.value[0]!.id!
  891 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(id)}\\item\\2.bin', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  892 |   await new Promise((r) => hold.stdout!.once('data', r))
  893 |   const part = await bin.purge([id], { files: m!.files, bytes: m!.bytes })
  894 |   hold.kill()
> 895 |   expect(part, JSON.stringify(part)).toMatchObject({ ok: false, code: 'czesciowo', error: expect.stringMatching(/tylko część: 1 plik/) })
      |                                      ^ Error: {"ok":false,"code":"czesciowo","error":"Z dysku sieciowego usunięto trwale tylko część: 1 plik, 12,0 KB. Reszta leży w kwarantannie. Części nie udało się usunąć i nadal leży w kwarantannie. To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („2.bin”)"}
  896 |   expect(await bin.list()).toMatchObject({ ok: true, value: { items: [{ id, partial: true, files: 1 }] } })
  897 |   // A service that cannot be asked: nothing has gone, and the window does not say that it does not know.
  898 |   await sleep(500)
  899 |   const rest = await weigh(id)
  900 |   const journal = books.entries().map((e) => `${e.what} ${e.path} ${e.ok}`)
  901 |   expect(journal[0]).toBe('usuniecie N:\\nowe false')
  902 |   expect(journal).toContain('przywrocenie N:\\Filmy true')
  903 |   expect(journal).toContain('usuniecie N:\\zbędne true')
  904 |   expect(await bin.purge([id], { files: rest.files, bytes: rest.bytes })).toMatchObject({ ok: true })
  905 |   expect(existsSync(HOLD)).toBe(false)
  906 |   bin.dispose()
  907 | })
  908 | 
  909 | // ------------------------------------------------------------------ a disk of this computer
  910 | 
  911 | // The last one: it ends with the helper uninstalled.
  912 | test('sieć: udział całego dysku tego komputera: kwarantanna usługi i ta z sieci leżą obok siebie', async () => {
  913 |   for (const f of readdirSync(PLACE)) if (!f.startsWith('$')) rmSync(raw(`${PLACE}\\${f}`), { recursive: true, force: true })
  914 |   share('rs-miejsce', PLACE)
  915 |   connect('P', '\\\\localhost\\rs-miejsce')
  916 |   lay({ 'z sieci.txt': 'sieć', 'stąd.txt': 'stąd', 'potem.txt': 'potem' }, PLACE)
  917 |   const before = tree(PLACE, true)
  918 |   const local = async (name: string): Promise<string> => {
  919 |     const [m] = await measure(`${PLACE}\\${name}`)
  920 |     const r = await agent.service('q.put', { items: [{ path: m!.path, record: m!.record, seq: m!.seq, bytes: m!.bytes, files: m!.files, stamp: m!.stamp }], reason: 'Test', keep: [] })
  921 |     const [one] = r.results as PutResult[]
  922 |     expect(one!.id, JSON.stringify(r)).toEqual(expect.any(String))
  923 |     return one!.id!
  924 |   }
  925 |   // In both orders: the service comes to a disk where the other one is, and the other way round.
  926 |   const [far] = (await put('P:\\z sieci.txt')) as [string]
  927 |   const here = await local('stąd.txt')
  928 |   const [late] = (await put('P:\\potem.txt')) as [string]
  929 |   const kept = async (): Promise<string[]> => ((await agent.service('q.list', { offset: 0 })).items as QuarantineItem[]).map((i) => i.id)
  930 |   expect(await kept()).toEqual([here])
  931 |   const p = await page()
  932 |   expect([p.items.map((i) => i.id).sort(), p.gaps]).toEqual([[far, late].sort(), []])
  933 |   expect(readdirSync(PLACE).filter((f) => f.startsWith('$')).sort()).toEqual([FOLDER, '$RegulatedSpace.Quarantine Test'].sort())
  934 |   // What lies in either is nobody's to move once more.
  935 |   const inside = `${PLACE}\\${FOLDER}\\${far.slice(5)}\\item`
  936 |   expect((await good('files.measure', { paths: [`P:\\${FOLDER}`, 'P:\\$RegulatedSpace.Quarantine Test'], leaving: true })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  937 |   expect((await agent.service('q.put', { items: [{ path: inside, record: Number(lstatSync(inside, { bigint: true }).ino & 0xffffffffffffn), seq: Number(lstatSync(inside, { bigint: true }).ino >> 48n), bytes: 0, files: 1 }], reason: 'Test', keep: [] })).results).toMatchObject([{ code: 'odmowa' }])
  938 | 
  939 |   const uninstall = (): Ran => run(exe('helper-test', 'rs-setup'), ['remove'])
  940 |   expect((await agent.service('q.restore', { ids: [here] })).results).toMatchObject([{ id: here, path: `${PLACE}\\stąd.txt` }])
  941 |   const metas = [far, late].map((i) => `${PLACE}\\${FOLDER}\\${i.slice(5)}\\meta.json`)
  942 |   const own = metas.map((f) => readFileSync(f, 'utf8'))
  943 |   // Things of the account the helper serves: without it nobody could remove them any more, so it stays and says where they are.
  944 |   writeFileSync(metas[1]!, own[1]!.replace(me, owner.sid))
  945 |   expect(uninstall().code).toBe(53)
  946 |   expect(service(TEST).exists).toBe(true)
  947 |   // Those of others, perhaps on other computers, have programs of their own.
  948 |   writeFileSync(metas[1]!, own[1]!)
  949 |   await agent.close()
  950 |   expect(uninstall().code).toBe(0)
  951 |   expect(service(TEST).exists).toBe(false)
  952 |   // The things of the share need no service to come back.
  953 |   await fresh()
  954 |   expect((await restore(far, late)).map((r) => r.path)).toEqual(['P:\\z sieci.txt', 'P:\\potem.txt'])
  955 |   expect(tree(PLACE, true)).toEqual(before)
  956 |   expect(readdirSync(PLACE).filter((f) => f.startsWith('$'))).toEqual([])
  957 |   disconnect('P')
  958 |   unshare('rs-miejsce')
  959 | })
  960 | 
```