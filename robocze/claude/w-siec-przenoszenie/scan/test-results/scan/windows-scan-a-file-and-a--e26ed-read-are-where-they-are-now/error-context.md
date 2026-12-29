# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> a file and a full folder moved while the disk is read are where they are now
- Location: tests\windows\scan.spec.ts:201:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  64  |   const file = String(end.file)
  65  |   // Every line begins with its time.
  66  |   const log = readFileSync(`${REAL.data}\\log\\service.log`, 'utf8').split(/\r?\n/).filter((l) => l.includes(' skan: ') && l >= new Date(from).toISOString())
  67  |   return { view: new ScanView(id, readFileSync(file)), file, log, ms: Date.now() - from, second: again < 0 ? null : (steps.slice(again).find((x) => x.phase === 'write')?.at ?? Date.now()) - steps[again]!.at }
  68  | }
  69  | 
  70  | const report = (what: string, v: ScanView, ms: number): void => {
  71  |   const s = v.summary()
  72  |   const b = s.balance
  73  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  74  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  75  | }
  76  | 
  77  | /** The node of a path, or -1. */
  78  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  79  | 
  80  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  81  |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  82  |   try {
  83  |     const file = `${CLOUD}\\tylko w chmurze.bin`
  84  |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  85  |     const before = attributes()
  86  |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  87  |     const { view, ms } = await scan('C')
  88  |     report('C:', view, ms)
  89  |     const b = view.summary().balance
  90  |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  91  |     expect(view.s.header.skipped).toEqual([])
  92  |     expect(b.complete).toBe(true)
  93  |     const node = at(view, file)
  94  |     expect(node).toBeGreaterThan(0)
  95  |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  96  |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  97  |     expect(attributes()).toBe(before)
  98  |     expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  99  |   } finally {
  100 |     pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
  101 |   }
  102 | })
  103 | 
  104 | for (const { cluster, file } of DISKS) {
  105 |   test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
  106 |     pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
  107 |     try {
  108 |       const json = `${OUT}\\drugi-${cluster}.json`
  109 |       say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
  110 |       const { view, file: result, ms } = await scan('X')
  111 |       report(`X: ${cluster}`, view, ms)
  112 |       // Windows changes its reservation by itself, also between the two scanners; that ours is right shows in the balance.
  113 |       const second = JSON.parse(readFileSync(json, 'utf8')) as { konta: Record<string, { bajty: number | null }> }
  114 |       second.konta.reserved!.bajty = null
  115 |       writeFileSync(json, JSON.stringify(second))
  116 |       const same = run('python', [resolve('tests/ntfs/drugi/porownaj.py'), result, json])
  117 |       expect(same.code, same.out).toBe(0)
  118 |       say(same.out.trim())
  119 |       // Not „≤ 0,1 %”: nothing writes to this disk, so not a byte may be left.
  120 |       expect(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  121 |     } finally {
  122 |       pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', file)
  123 |     }
  124 |   })
  125 | }
  126 | 
  127 | test('what was deleted just before the scan is not counted: Windows writes its table down with a delay', async () => {
  128 |   const image = DISKS[0]!.file
  129 |   pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', '4096', '-Plik', image)
  130 |   try {
  131 |     // Three times, because the writing down can fall on any moment.
  132 |     for (let i = 1; i <= 3; i++) {
  133 |       mkdirSync('X:\\do usunięcia')
  134 |       writeFileSync('X:\\do usunięcia\\duży.bin', Buffer.alloc(200 * 1024 * 1024, i))
  135 |       for (let k = 0; k < 2000; k++) writeFileSync(`X:\\do usunięcia\\${k}.bin`, Buffer.alloc(20_000, i))
  136 |       await new Promise((r) => setTimeout(r, 10_000))
  137 |       rmSync('X:\\do usunięcia', { recursive: true })
  138 |       const { view, ms, log } = await scan('X')
  139 |       report(`X: zaraz po usunięciu (${i})`, view, ms)
  140 |       say(log.map((l) => `  ${l}`).join('\n'))
  141 |       expect.soft(at(view, 'X:\\do usunięcia')).toBe(-1)
  142 |       expect.soft(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  143 |     }
  144 |   } finally {
  145 |     pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', image)
  146 |   }
  147 | })
  148 | 
  149 | /** Does the work when the scan of C: has read most of the table: its records then show what is no longer true. */
  150 | async function scanWhile(what: string, work: () => void): Promise<Done> {
  151 |   let done = false
  152 |   const result = await scan('C', (id) => {
  153 |     const wait = agent.until((l: Line) => l.scanId === id && l.phase === 'mft' && Number(l.done) > Number(l.total) * 0.9, 5 * 60_000)
  154 |     void wait.then(() => {
  155 |       work()
  156 |       done = true
  157 |     })
  158 |   })
  159 |   expect(done).toBe(true)
  160 |   report(`C: ${what}`, result.view, result.ms)
  161 |   say([`  drugi odczyt: ${result.second === null ? 'nie' : `${result.second} ms`}`, ...result.log].join('\n  '))
  162 |   // Reading the disk alone may give the right sum by luck, so the answer of Windows has to be seen: once before the table is
  163 |   // read, to know that there is a journal, and at least once after that.
> 164 |   expect(result.log.filter((l) => l.includes('drugi odczyt pyta Windowsa')).length > 1).toBe(result.second !== null)
      |                                                                                         ^ Error: expect(received).toBe(expected) // Object.is equality
  165 |   expect(result.log.filter((l) => l.includes('Windows nie podał'))).toEqual([])
  166 |   return result
  167 | }
  168 | const addsUp = (view: ScanView): void => {
  169 |   const b = view.summary().balance
  170 |   expect(view.s.header.skipped).toEqual([])
  171 |   expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  172 |   expect(b.complete).toBe(true)
  173 | }
  174 | /** Takes its place on the disk at once, without the writing. */
  175 | const big = (file: string): void => {
  176 |   writeFileSync(file, '')
  177 |   truncateSync(file, 512 * 1024 * 1024)
  178 | }
  179 | 
  180 | test('a big file deleted while the disk is read does not spoil the sum: the disk is read once more', async () => {
  181 |   const file = `${ROOT}\\znika w trakcie.bin`
  182 |   ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${file}'); for ($i = 0; $i -lt 8; $i++) { $s.Write($b, 0, $b.Length) }; $s.Flush($true); $s.Close()`)
  183 |   await new Promise((r) => setTimeout(r, 10_000))
  184 |   const { view, second } = await scanWhile('plik 512 MB usunięty w trakcie', () => rmSync(file))
  185 |   expect(second).not.toBeNull()
  186 |   expect(at(view, file)).toBe(-1)
  187 |   addsUp(view)
  188 | })
  189 | 
  190 | test('a big file made while the disk is read is in the result', async () => {
  191 |   const file = `${ROOT}\\powstaje w trakcie.bin`
  192 |   try {
  193 |     const { view } = await scanWhile('plik 512 MB utworzony w trakcie', () => big(file))
  194 |     expect(view.row(at(view, file))).toMatchObject({ alloc: 512 * 1024 * 1024, size: 512 * 1024 * 1024 })
  195 |     addsUp(view)
  196 |   } finally {
  197 |     rmSync(file, { force: true })
  198 |   }
  199 | })
  200 | 
  201 | test('a file and a full folder moved while the disk is read are where they are now', async () => {
  202 |   const [from, to] = [`${ROOT}\\skąd`, `${ROOT}\\dokąd`]
  203 |   mkdirSync(`${from}\\folder\\głębiej`, { recursive: true })
  204 |   mkdirSync(to)
  205 |   try {
  206 |     for (const f of ['znika.bin', 'plik.bin', 'folder\\głębiej\\plik.bin']) big(`${from}\\${f}`)
  207 |     await new Promise((r) => setTimeout(r, 10_000))
  208 |     const { view } = await scanWhile('plik i folder przeniesione, inny plik usunięty', () => {
  209 |       renameSync(`${from}\\plik.bin`, `${to}\\plik.bin`)
  210 |       renameSync(`${from}\\folder`, `${to}\\inna nazwa`)
  211 |       // Moving alone does not change the sum, and only a sum that is off makes the scan look again.
  212 |       rmSync(`${from}\\znika.bin`)
  213 |     })
  214 |     expect(view.row(at(view, from))).toMatchObject({ files: 0 })
  215 |     expect(at(view, `${from}\\folder`)).toBe(-1)
  216 |     for (const f of ['plik.bin', 'inna nazwa\\głębiej\\plik.bin']) expect(view.row(at(view, `${to}\\${f}`)), f).toMatchObject({ alloc: 512 * 1024 * 1024 })
  217 |     addsUp(view)
  218 |   } finally {
  219 |     for (const f of [from, to]) rmSync(f, { recursive: true, force: true })
  220 |   }
  221 | })
  222 | 
  223 | /** A scan through folders by the agent. */
  224 | async function walk(path: string, name: string): Promise<{ view: ScanView; ms: number }> {
  225 |   const out = `${OUT}\\${name}.rss`
  226 |   const from = Date.now()
  227 |   const started = await agent.ask('walk.start', { path, out, scanId: name })
  228 |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  229 |   // The result waits for the window's word: until then its file is empty.
  230 |   await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), 5 * 60_000)
  231 |   expect(statSync(out).size).toBe(0)
  232 |   expect(await agent.ask('walk.write', { scanId: name })).toMatchObject({ ok: true })
  233 |   const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 5 * 60_000)
  234 |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done', file: out })
  235 |   return { view: new ScanView(name, readFileSync(out)), ms: Date.now() - from }
  236 | }
  237 | 
  238 | const FILES: [string, number][] = [['duży.bin', 3_000_000], ['a\\mały.txt', 10], ['a\\b\\pusty', 0], ['a\\b\\zażółć gęślą.bin', 70_000]]
  239 | const put = (root: string): void => {
  240 |   mkdirSync(`${root}a\\b`, { recursive: true })
  241 |   for (const [f, n] of FILES) writeFileSync(root + f, Buffer.alloc(n, 7))
  242 | }
  243 | const bytes = FILES.reduce((s, [, n]) => s + n, 0)
  244 | 
  245 | /** A disk of its own as Y:, with another file system; it takes only the place that is used. */
  246 | async function onDisk(fs: string, megabytes: number, work: () => Promise<void>): Promise<void> {
  247 |   const image = `D:\\rs-${fs}.vhdx`
  248 |   const diskpart = (lines: string[]): void => {
  249 |     writeFileSync(`${OUT}\\diskpart.txt`, lines.join('\r\n'))
  250 |     const r = run('diskpart.exe', ['/s', `${OUT}\\diskpart.txt`])
  251 |     if (r.code !== 0) throw new Error(r.out)
  252 |   }
  253 |   diskpart([`create vdisk file=${image} maximum=${megabytes} type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RS${fs.toUpperCase()}`, 'assign letter=Y'])
  254 |   try {
  255 |     await work()
  256 |   } finally {
  257 |     diskpart([`select vdisk file=${image}`, 'detach vdisk'])
  258 |     rmSync(image, { force: true })
  259 |   }
  260 | }
  261 | 
  262 | test('an internal disk with exFAT is scanned through its folders', async () => {
  263 |   await onDisk('exfat', 500, async () => {
  264 |     put('Y:\\')
```