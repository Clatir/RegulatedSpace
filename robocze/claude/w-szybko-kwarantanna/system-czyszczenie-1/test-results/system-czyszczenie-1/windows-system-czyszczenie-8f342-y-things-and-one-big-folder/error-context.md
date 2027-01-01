# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-czyszczenie-czas.spec.ts >> how long it takes: removing for good many things and one big folder
- Location: tests\windows\system-czyszczenie-czas.spec.ts:187:1

# Error details

```
Error: {"code":50,"text":"Zawartość kwarantanny zmieniła się od przygotowania operacji. Nic nie zostało usunięte. Zacznij jeszcze raz."}


expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 50
```

# Test source

```ts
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
  127 |   expect(middle(lines) * 4).toBeLessThan(pages[0]!)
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
> 182 |   expect(r.code, r.out).toBe(0)
      |                         ^ Error: {"code":50,"text":"Zawartość kwarantanny zmieniła się od przygotowania operacji. Nic nie zostało usunięte. Zacznij jeszcze raz."}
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
  228 |     rmSync(mine('nowy'), { force: true })
  229 |   }
  230 | })
  231 | 
  232 | test('how long it takes: the digest of whole files, next to the one of Node', async () => {
  233 |   test.setTimeout(10 * 60_000)
  234 |   mkdirSync(HERE, { recursive: true })
  235 |   const block = randomBytes(64 * 1024 ** 2)
  236 |   const files = ['a', 'b'].map((n) => `${HERE}\\film ${n}.bin`)
  237 |   for (const f of files) for (let i = 0; i < 8; i++) appendFileSync(f, block)
  238 |   // Read once before, so that neither of the two waits for the disk.
  239 |   const digests = files.map((f) => sha(f))
  240 |   const from = performance.now()
  241 |   for (const f of files) sha(f)
  242 |   const node = performance.now() - from
  243 |   const mine = await good('files.digest', { runId: 'czas', paths: files, whole: true })
  244 |   say(`czas: files.digest 2 × 512 MB: ${mine.ms.toFixed(0)} ms, Node ${node.toFixed(0)} ms`)
  245 |   expect((mine.r.items as { digest: string }[]).map((i) => i.digest)).toEqual(digests)
  246 |   expect(mine.ms).toBeLessThan(3 * node)
  247 | })
  248 | function sha(file: string): string {
  249 |   const hash = createHash('sha256')
  250 |   const buffer = Buffer.alloc(1 << 20)
  251 |   const fd = openSync(file, 'r')
  252 |   for (let got = readSync(fd, buffer); got > 0; got = readSync(fd, buffer)) hash.update(buffer.subarray(0, got))
  253 |   closeSync(fd)
  254 |   return hash.digest('hex')
  255 | }
  256 | 
  257 | test('how long it takes: what the screens ask the agent for', async () => {
  258 |   test.setTimeout(20 * 60_000)
  259 |   for (const cmd of ['helper.status', 'volumes', 'startup.list', 'tasks.list', 'services.list', 'addons.list', 'startup.other', 'programs.list', 'system.facts', 'diagnosis.read', 'troubles.list', 'system.settings', 'sensors.read', 'usage.user', 'app.list']) {
  260 |     const times: number[] = []
  261 |     for (let i = 0; i < 3; i++) {
  262 |       times.push((await timed(cmd, cmd === 'app.list' ? { names: [] } : {})).ms)
  263 |     }
  264 |     say(`czas: ${cmd}: ${shown(times)} ms`)
  265 |   }
  266 |   say(`czas: usage.system: ${shown([(await service('usage.system')).ms, (await service('usage.system')).ms])} ms`)
  267 | })
  268 | 
```