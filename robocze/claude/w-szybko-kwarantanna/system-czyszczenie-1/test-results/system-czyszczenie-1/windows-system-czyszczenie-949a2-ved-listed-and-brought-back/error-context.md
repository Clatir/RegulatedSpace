# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie-czas.spec.ts >> how long it takes: many small files are counted, moved, listed and brought back
- Location: tests\windows\system-czyszczenie-czas.spec.ts:61:1

# Error details

```
Error: expect(received).toBeLessThan(expected)

Expected: < 60.083900000000085
Received:   94.17399999999907
```

# Test source

```ts
  27  |   await agent?.close()
  28  |   await stopService(REAL)
  29  |   run(exe('helper', 'rs-setup'), ['remove'])
  30  | })
  31  | 
  32  | const say = (text: string): void => {
  33  |   console.log(text)
  34  |   if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`)
  35  | }
  36  | async function timed(cmd: string, args: Record<string, unknown> = {}): Promise<{ ms: number; r: Line }> {
  37  |   const from = performance.now()
  38  |   const r = await agent.ask(cmd, args, 5 * 60_000)
  39  |   return { ms: performance.now() - from, r }
  40  | }
  41  | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<{ ms: number; r: Line }> {
  42  |   const done = await timed(cmd, args)
  43  |   expect(done.r, JSON.stringify(done.r).slice(0, 500)).toMatchObject({ ok: true })
  44  |   return done
  45  | }
  46  | const service = (cmd: string, args: Record<string, unknown> = {}): Promise<{ ms: number; r: Line }> => good('svc', { call: { ...args, cmd } })
  47  | const middle = (all: number[]): number => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!
  48  | const shown = (all: number[]): string => all.map((ms) => ms.toFixed(0)).join(' ')
  49  | const parts = <T>(all: T[], size: number): T[][] => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size))
  50  | 
  51  | interface Item {
  52  |   path: string
  53  |   record: number
  54  |   seq: number
  55  |   bytes: number
  56  |   files: number
  57  |   stamp: string
  58  |   code?: string
  59  | }
  60  | 
  61  | test('how long it takes: many small files are counted, moved, listed and brought back', async () => {
  62  |   test.setTimeout(20 * 60_000)
  63  |   mkdirSync(HERE, { recursive: true })
  64  |   const files = Array.from({ length: 1200 }, (_, i) => `${HERE}\\plik ${i}.tmp`)
  65  |   for (const f of files) writeFileSync(f, f)
  66  | 
  67  |   const one = [(await good('files.measure', { paths: [files[0]!] })).ms]
  68  |   for (let i = 1; i < 6; i++) one.push((await good('files.measure', { paths: [files[i]!] })).ms)
  69  |   say(`czas: files.measure z jednym plikiem: ${shown(one)} ms`)
  70  |   const leaving: number[] = []
  71  |   for (let i = 6; i < 10; i++) leaving.push((await good('files.measure', { paths: [files[i]!], leaving: true })).ms)
  72  |   say(`czas: to samo z pytaniem, kto tego używa: ${shown(leaving)} ms`)
  73  |   // Who uses a thing is looked for only when it is about to go: 1.1.1 did half of it for every hundred names, and with thousands of
  74  |   // temporary files the question before the cleaning took a quarter of an hour.
  75  |   expect(middle(one) * 10).toBeLessThan(middle(leaving))
  76  | 
  77  |   // As the window asked in 1.1.1: each file with the three names a database has beside it, a hundred paths at a time.
  78  |   const four = parts(files.slice(0, 200).flatMap((f) => ['', '-wal', '-shm', '-journal'].map((end) => f + end)), 100)
  79  |   const asked: number[] = []
  80  |   for (const paths of four) asked.push((await good('files.measure', { paths })).ms)
  81  |   say(`czas: files.measure po 100 ścieżek (25 plików i 75 nazw, których nie ma): ${shown(asked)} ms`)
  82  | 
  83  |   // As it asks now: each file once, and its folder once for the names that a database has beside it. The folder is no thing of
  84  |   // its own here, and only the service may list it.
  85  |   writeFileSync(`${HERE}\\dane.db-wal`, 'x')
  86  |   const around = await good('files.measure', { paths: files.slice(0, 200), beside: [files[0]!, `${HERE} nie ma\\x.tmp`, 'C:\\Windows\\System32\\x.tmp'] })
  87  |   say(`czas: files.measure 200 plików i jeden spis folderu: ${around.ms.toFixed(0)} ms`)
  88  |   expect(around.r.beside).toMatchObject([{ path: files[0], names: ['dane.db-wal'] }, { code: 'brak' }, { code: 'odmowa' }])
  89  |   rmSync(`${HERE}\\dane.db-wal`)
  90  | 
  91  |   const items: Item[] = []
  92  |   const counted: number[] = []
  93  |   for (const paths of parts(files, 200)) {
  94  |     const { ms, r } = await good('files.measure', { paths })
  95  |     counted.push(ms)
  96  |     items.push(...(r.items as Item[]))
  97  |   }
  98  |   expect(items.filter((i) => i.code)).toEqual([])
  99  |   say(`czas: files.measure po 200 plików: ${shown(counted)} ms`)
  100 | 
  101 |   const moving: number[] = []
  102 |   const ids: string[] = []
  103 |   for (const some of parts(items, PART)) {
  104 |     const { ms, r } = await service('q.put', { items: some.map(({ path, record, seq, bytes, files: n, stamp }) => ({ path, record, seq, bytes, files: n, stamp })), reason: 'x'.repeat(1000), keep: [] })
  105 |     moving.push(ms)
  106 |     const results = r.results as { id?: string; error?: string }[]
  107 |     expect(results.filter((x) => !x.id)).toEqual([])
  108 |     ids.push(...results.map((x) => x.id!))
  109 |   }
  110 |   say(`czas: q.put po ${PART} plików, ${files.length} razem: ${shown(moving)} ms`)
  111 |   expect(files.filter(existsSync)).toEqual([])
  112 | 
  113 |   const pages: number[] = []
  114 |   for (let got = 0, total = 1; got < total; ) {
  115 |     const { ms, r } = await service('q.list', { offset: got })
  116 |     pages.push(ms)
  117 |     got += (r.items as unknown[]).length
  118 |     total = r.total as number
  119 |   }
  120 |   say(`czas: q.list, ${files.length} rzeczy, strona po stronie: ${shown(pages)} ms`)
  121 |   // Only the first page opens every entry. The later ones and the journal did it too, so the time grew with the square of the number.
  122 |   expect(pages.length).toBeGreaterThan(3)
  123 |   expect(middle(pages.slice(1)) * 4).toBeLessThan(pages[0]!)
  124 |   const lines: number[] = []
  125 |   for (let offset = 0; offset < 1500; offset += 500) lines.push((await service('journal.list', { offset, limit: 500 })).ms)
  126 |   say(`czas: journal.list po 500: ${shown(lines)} ms`)
> 127 |   expect(middle(lines) * 4).toBeLessThan(pages[0]!)
      |                             ^ Error: expect(received).toBeLessThan(expected)
  128 | 
  129 |   const back: number[] = []
  130 |   for (const some of parts(ids, PART)) {
  131 |     const { ms, r } = await service('q.restore', { ids: some })
  132 |     back.push(ms)
  133 |     expect((r.results as { error?: string }[]).filter((x) => x.error)).toEqual([])
  134 |   }
  135 |   say(`czas: q.restore po ${PART}: ${shown(back)} ms`)
  136 |   for (const f of files) expect(readFileSync(f, 'utf8')).toBe(f)
  137 | 
  138 |   const again = (await good('files.measure', { paths: files.slice(0, 200) })).r.items as Item[]
  139 |   const put = await service('q.put', { items: again.map(({ path, record, seq, bytes, files: n, stamp }) => ({ path, record, seq, bytes, files: n, stamp })), reason: 'Test', keep: [] })
  140 |   const t = await service('q.ticket', { ids: (put.r.results as { id: string }[]).map((x) => x.id) })
  141 |   const from = performance.now()
  142 |   expect(run(exe('helper', 'rs-admin'), ['purge', '--ticket', String(t.r.ticketId), '--files', String(t.r.files), '--bytes', String(t.r.bytes)]).code).toBe(0)
  143 |   say(`czas: q.ticket i trwałe usunięcie 200 plików: ${shown([t.ms, performance.now() - from])} ms`)
  144 | })
  145 | 
  146 | test('how long it takes: one folder with many files', async () => {
  147 |   test.setTimeout(20 * 60_000)
  148 |   const top = `${HERE}-folder`
  149 |   for (let i = 0; i < 100; i++) {
  150 |     mkdirSync(`${top}\\${i}`, { recursive: true })
  151 |     for (let k = 0; k < 200; k++) writeFileSync(`${top}\\${i}\\${k}`, 'x')
  152 |   }
  153 |   const counted: number[] = []
  154 |   for (let i = 0; i < 3; i++) counted.push((await good('files.measure', { paths: [top] })).ms)
  155 |   say(`czas: files.measure folderu z 20 000 plików: ${shown(counted)} ms`)
  156 |   const measureId = 'a'.repeat(32)
  157 |   const from = performance.now()
  158 |   const stopped = timed('files.measure', { paths: [top], measureId })
  159 |   await new Promise((done) => setTimeout(done, 20))
  160 |   const list = await service('q.list')
  161 |   await service('files.measureStop', { measureId })
  162 |   expect((await stopped).r.items).toMatchObject([{ path: top, code: 'przerwane' }])
  163 |   // Neither the list nor the word to stop waits for the end of the counting.
  164 |   say(`czas: q.list w trakcie liczenia ${list.ms.toFixed(0)} ms, przerwane po ${(performance.now() - from).toFixed(0)} ms`)
  165 |   expect((await good('files.measure', { paths: [top], measureId })).r.items).toMatchObject([{ code: 'przerwane' }])
  166 |   const [item] = (await good('files.measure', { paths: [top] })).r.items as Item[]
  167 |   const put = await service('q.put', { items: [{ path: top, record: item!.record, seq: item!.seq, bytes: item!.bytes, files: item!.files, stamp: item!.stamp }], reason: 'Test', keep: [] })
  168 |   const [moved] = put.r.results as { id?: string; error?: string }[]
  169 |   expect(moved!.error).toBeUndefined()
  170 |   const back = await service('q.restore', { ids: [moved!.id] })
  171 |   say(`czas: q.put i q.restore tego folderu: ${shown([put.ms, back.ms])} ms`)
  172 |   rmSync(top, { recursive: true })
  173 | })
  174 | 
  175 | const asItem = ({ path, record, seq, bytes, files, stamp }: Item): Record<string, unknown> => ({ path, record, seq, bytes, files, stamp })
  176 | /** Through the ticket and rs-admin, as after „Tak” in Windows' window. */
  177 | async function removed(ids: string[], what: string): Promise<{ ticket: number; admin: number }> {
  178 |   const t = await service('q.ticket', { ids })
  179 |   const from = performance.now()
  180 |   const r = run(exe('helper', 'rs-admin'), ['purge', '--ticket', String(t.r.ticketId), '--files', String(t.r.files), '--bytes', String(t.r.bytes)])
  181 |   const admin = performance.now() - from
  182 |   expect(r.code, r.out).toBe(0)
  183 |   say(`czas: trwałe usunięcie, ${what}: q.ticket ${t.ms.toFixed(0)} ms, rs-admin ${admin.toFixed(0)} ms`)
  184 |   return { ticket: t.ms, admin }
  185 | }
  186 | 
  187 | test('how long it takes: removing for good many things and one big folder', async () => {
  188 |   test.setTimeout(20 * 60_000)
  189 |   mkdirSync(HERE, { recursive: true })
  190 |   const files = Array.from({ length: 3000 }, (_, i) => `${HERE}\\duzo ${i}.tmp`)
  191 |   for (const f of files) writeFileSync(f, f)
  192 |   const items: Item[] = []
  193 |   for (const paths of parts(files, 200)) items.push(...((await good('files.measure', { paths })).r.items as Item[]))
  194 |   const ids: string[] = []
  195 |   for (const some of parts(items, PART)) ids.push(...((await service('q.put', { items: some.map(asItem), reason: 'Test', keep: [] })).r.results as { id: string }[]).map((x) => x.id))
  196 |   expect(ids.filter(Boolean)).toHaveLength(files.length)
  197 |   await removed(ids, '3000 osobnych plików')
  198 | 
  199 |   const top = `${HERE}-duzy`
  200 |   for (let i = 0; i < 150; i++) {
  201 |     mkdirSync(`${top}\\${i}`, { recursive: true })
  202 |     for (let k = 0; k < 200; k++) writeFileSync(`${top}\\${i}\\${k}`, 'x')
  203 |   }
  204 |   const [folder] = (await good('files.measure', { paths: [top] })).r.items as Item[]
  205 |   const [moved] = (await service('q.put', { items: [asItem(folder!)], reason: 'Test', keep: [] })).r.results as { id: string }[]
  206 |   await removed([moved!.id], 'folder z 30 000 plików')
  207 | })
  208 | 
  209 | test('how long it takes: a bin with thousands of things is checked by one listing of its folder', async () => {
  210 |   test.setTimeout(10 * 60_000)
  211 |   const account = (await agent.ask('app.list', { names: [] })).account as string
  212 |   const bin = `C:\\$Recycle.Bin\\${account}`
  213 |   mkdirSync(bin, { recursive: true })
  214 |   const mine = (n: string | number): string => `${bin}\\$Irsczas${n}.txt`
  215 |   const count = 20_000
  216 |   try {
  217 |     for (let i = 0; i < count; i++) writeFileSync(mine(i), 'x')
  218 |     const seenAt = Date.now() + 1000
  219 |     await new Promise((done) => setTimeout(done, 1500))
  220 |     const calm = await good('bin.check', { bins: [{ letter: 'C', seenAt }] })
  221 |     say(`czas: bin.check, ${count} rzeczy w Koszu: ${calm.ms.toFixed(0)} ms`)
  222 |     expect(calm.ms).toBeLessThan(5000)
  223 |     // The date in the listing is that of the file, also of one thrown away a moment ago.
  224 |     writeFileSync(mine('nowy'), 'x')
  225 |     expect((await timed('bin.check', { bins: [{ letter: 'C', seenAt }] })).r).toMatchObject({ ok: false, code: 'odmowa' })
  226 |   } finally {
  227 |     for (let i = 0; i < count; i++) rmSync(mine(i), { force: true })
```