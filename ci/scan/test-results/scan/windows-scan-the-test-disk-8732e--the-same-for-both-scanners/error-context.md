# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> the test disk with clusters of 4096 B is the same for both scanners
- Location: tests\windows\scan.spec.ts:121:3

# Error details

```
Error: \System Volume Information\EDP\Recovery
    główny skaner: 0 B, długość 0, nazwa główna
    drugi skaner:  nie ma
\System Volume Information\EDP
    główny skaner: 0 B, długość 0, nazwa główna
    drugi skaner:  nie ma
folder \System Volume Information\EDP\Recovery
    główny skaner: 0 B, plików 0
    drugi skaner:  nie ma
folder \System Volume Information\EDP
    główny skaner: 0 B, plików 0
    drugi skaner:  nie ma
Różnice: 4, błędy formatu: 0


expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 1
```

# Test source

```ts
  33  |   for (const d of [ROOT, OUT, PROGRAMS]) mkdirSync(d, { recursive: true })
  34  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  35  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  36  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  37  |   agent = Agent.open('helper')
  38  | })
  39  | test.afterAll(async () => {
  40  |   await agent?.close()
  41  |   await stopService(REAL)
  42  |   run(exe('helper', 'rs-setup'), ['remove'])
  43  | })
  44  | 
  45  | interface Done { view: ScanView; file: string; ms: number; second: number | null; log: string[] }
  46  | 
  47  | /** The bar of a phase never goes back, and one with an end reaches it. */
  48  | function wrongBar(lines: readonly Line[]): string[] {
  49  |   const last = new Map<string, { done: number; total: number }>()
  50  |   const wrong: string[] = []
  51  |   for (const l of lines) {
  52  |     const now = { done: Number(l.done), total: Number(l.total) }
  53  |     const before = last.get(String(l.phase))
  54  |     if (!now.total) continue
  55  |     if (before && now.done < before.done) wrong.push(`${l.phase}: z ${before.done} do ${now.done}`)
  56  |     last.set(String(l.phase), now)
  57  |   }
  58  |   for (const [phase, { done, total }] of last) if (done < total) wrong.push(`${phase}: koniec na ${done} z ${total}`)
  59  |   return wrong
  60  | }
  61  | 
  62  | /** The scan by the service: the finished event, the file as the window would open it and what the service wrote about it. */
  63  | async function scan(letter: string, during?: (id: string) => void): Promise<Done> {
  64  |   const from = Date.now()
  65  |   const started = await agent.service('scan.start', { letter })
  66  |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  67  |   const id = started.scanId!
  68  |   // When each phase began: looking for changes after the names is the second reading, with the waiting before it.
  69  |   const steps: { phase: unknown; at: number }[] = []
  70  |   const watch = setInterval(() => {
  71  |     const phase = agent.lines.findLast((l) => l.scanId === id && l.type === 'scan.progress')?.phase
  72  |     if (phase !== undefined && phase !== steps.at(-1)?.phase) steps.push({ phase, at: Date.now() })
  73  |   }, 20)
  74  |   during?.(id)
  75  |   const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  76  |   clearInterval(watch)
  77  |   const again = steps.findIndex((x, i) => x.phase === 'changes' && steps[i - 1]?.phase === 'names')
  78  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  79  |   expect(wrongBar(agent.lines.filter((l) => l.scanId === id && l.type === 'scan.progress')), 'pasek postępu').toEqual([])
  80  |   const file = String(end.file)
  81  |   // Every line begins with its time.
  82  |   const log = readFileSync(`${REAL.data}\\log\\service.log`, 'utf8').split(/\r?\n/).filter((l) => l.includes(' skan: ') && l >= new Date(from).toISOString())
  83  |   return { view: new ScanView(id, readFileSync(file)), file, log, ms: Date.now() - from, second: again < 0 ? null : (steps.slice(again).find((x) => x.phase === 'write')?.at ?? Date.now()) - steps[again]!.at }
  84  | }
  85  | 
  86  | const report = (what: string, v: ScanView, ms: number): void => {
  87  |   const s = v.summary()
  88  |   const b = s.balance
  89  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  90  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  91  | }
  92  | 
  93  | /** The node of a path, or -1. */
  94  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  95  | 
  96  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  97  |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  98  |   try {
  99  |     const file = `${CLOUD}\\tylko w chmurze.bin`
  100 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  101 |     const before = attributes()
  102 |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  103 |     const { view, ms } = await scan('C')
  104 |     report('C:', view, ms)
  105 |     const b = view.summary().balance
  106 |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  107 |     expect(view.s.header.skipped).toEqual([])
  108 |     expect(b.complete).toBe(true)
  109 |     const node = at(view, file)
  110 |     expect(node).toBeGreaterThan(0)
  111 |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  112 |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  113 |     expect(attributes()).toBe(before)
  114 |     expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  115 |   } finally {
  116 |     pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
  117 |   }
  118 | })
  119 | 
  120 | for (const { cluster, file } of DISKS) {
  121 |   test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
  122 |     pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
  123 |     try {
  124 |       const json = `${OUT}\\drugi-${cluster}.json`
  125 |       say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
  126 |       const { view, file: result, ms } = await scan('X')
  127 |       report(`X: ${cluster}`, view, ms)
  128 |       // Windows changes its reservation by itself, also between the two scanners; that ours is right shows in the balance.
  129 |       const second = JSON.parse(readFileSync(json, 'utf8')) as { konta: Record<string, { bajty: number | null }> }
  130 |       second.konta.reserved!.bajty = null
  131 |       writeFileSync(json, JSON.stringify(second))
  132 |       const same = run('python', [resolve('tests/ntfs/drugi/porownaj.py'), result, json])
> 133 |       expect(same.code, same.out).toBe(0)
      |                                   ^ Error: \System Volume Information\EDP\Recovery
  134 |       say(same.out.trim())
  135 |       // Not „≤ 0,1 %”: nothing writes to this disk, so not a byte may be left.
  136 |       expect(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  137 |     } finally {
  138 |       pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', file)
  139 |     }
  140 |   })
  141 | }
  142 | 
  143 | test('what was deleted just before the scan is not counted: Windows writes its table down with a delay', async () => {
  144 |   const image = DISKS[0]!.file
  145 |   pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', '4096', '-Plik', image)
  146 |   try {
  147 |     // Three times, because the writing down can fall on any moment.
  148 |     for (let i = 1; i <= 3; i++) {
  149 |       mkdirSync('X:\\do usunięcia')
  150 |       writeFileSync('X:\\do usunięcia\\duży.bin', Buffer.alloc(200 * 1024 * 1024, i))
  151 |       for (let k = 0; k < 2000; k++) writeFileSync(`X:\\do usunięcia\\${k}.bin`, Buffer.alloc(20_000, i))
  152 |       await new Promise((r) => setTimeout(r, 10_000))
  153 |       rmSync('X:\\do usunięcia', { recursive: true })
  154 |       const { view, ms, log } = await scan('X')
  155 |       report(`X: zaraz po usunięciu (${i})`, view, ms)
  156 |       say(log.map((l) => `  ${l}`).join('\n'))
  157 |       expect.soft(at(view, 'X:\\do usunięcia')).toBe(-1)
  158 |       expect.soft(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  159 |     }
  160 |   } finally {
  161 |     pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', image)
  162 |   }
  163 | })
  164 | 
  165 | /** Does the work when the scan of C: has read most of the table: its records then show what is no longer true. */
  166 | async function scanWhile(what: string, work: () => void): Promise<Done> {
  167 |   let done = false
  168 |   const result = await scan('C', (id) => {
  169 |     const wait = agent.until((l: Line) => l.scanId === id && l.phase === 'mft' && Number(l.done) > Number(l.total) * 0.9, 5 * 60_000)
  170 |     void wait.then(() => {
  171 |       work()
  172 |       done = true
  173 |     })
  174 |   })
  175 |   expect(done).toBe(true)
  176 |   report(`C: ${what}`, result.view, result.ms)
  177 |   say([`  drugi odczyt: ${result.second === null ? 'nie' : `${result.second} ms`}`, ...result.log].join('\n  '))
  178 |   // Reading the disk alone may give the right sum by luck, so the answer of Windows has to be seen: once before the table is
  179 |   // read, to know that there is a journal, and at least once after that.
  180 |   expect(result.log.filter((l) => l.includes('drugi odczyt pyta Windowsa')).length > 1).toBe(result.second !== null)
  181 |   expect(result.log.filter((l) => l.includes('Windows nie podał'))).toEqual([])
  182 |   return result
  183 | }
  184 | const addsUp = (view: ScanView): void => {
  185 |   const b = view.summary().balance
  186 |   expect(view.s.header.skipped).toEqual([])
  187 |   expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  188 |   expect(b.complete).toBe(true)
  189 | }
  190 | /** Takes its place on the disk at once, without the writing. */
  191 | const big = (file: string): void => {
  192 |   writeFileSync(file, '')
  193 |   truncateSync(file, 512 * 1024 * 1024)
  194 | }
  195 | 
  196 | test('a big file deleted while the disk is read does not spoil the sum: the disk is read once more', async () => {
  197 |   const file = `${ROOT}\\znika w trakcie.bin`
  198 |   // The result has to be right every time. When Windows happens to write the change down at once, the first reading is right by
  199 |   // itself and there is no second one, so the disk is given a few chances to be behind.
  200 |   for (let left = 5, seen = false; !seen; left--) {
  201 |     expect(left, 'za każdym razem wystarczył pierwszy odczyt').toBeGreaterThan(0)
  202 |     ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${file}'); for ($i = 0; $i -lt 8; $i++) { $s.Write($b, 0, $b.Length) }; $s.Flush($true); $s.Close()`)
  203 |     await new Promise((r) => setTimeout(r, 10_000))
  204 |     const { view, second } = await scanWhile('plik 512 MB usunięty w trakcie', () => rmSync(file))
  205 |     expect(at(view, file)).toBe(-1)
  206 |     addsUp(view)
  207 |     seen = second !== null
  208 |   }
  209 | })
  210 | 
  211 | test('a big file made while the disk is read is in the result', async () => {
  212 |   const file = `${ROOT}\\powstaje w trakcie.bin`
  213 |   try {
  214 |     const { view } = await scanWhile('plik 512 MB utworzony w trakcie', () => big(file))
  215 |     expect(view.row(at(view, file))).toMatchObject({ alloc: 512 * 1024 * 1024, size: 512 * 1024 * 1024 })
  216 |     addsUp(view)
  217 |   } finally {
  218 |     rmSync(file, { force: true })
  219 |   }
  220 | })
  221 | 
  222 | test('a file and a full folder moved while the disk is read are where they are now', async () => {
  223 |   const [from, to] = [`${ROOT}\\skąd`, `${ROOT}\\dokąd`]
  224 |   mkdirSync(`${from}\\folder\\głębiej`, { recursive: true })
  225 |   mkdirSync(to)
  226 |   try {
  227 |     for (const f of ['znika.bin', 'plik.bin', 'folder\\głębiej\\plik.bin']) big(`${from}\\${f}`)
  228 |     await new Promise((r) => setTimeout(r, 10_000))
  229 |     const { view } = await scanWhile('plik i folder przeniesione, inny plik usunięty', () => {
  230 |       renameSync(`${from}\\plik.bin`, `${to}\\plik.bin`)
  231 |       renameSync(`${from}\\folder`, `${to}\\inna nazwa`)
  232 |       // Moving alone does not change the sum, and only a sum that is off makes the scan look again.
  233 |       rmSync(`${from}\\znika.bin`)
```