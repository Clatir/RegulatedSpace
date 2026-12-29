# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> the test disk with clusters of 4096 B is the same for both scanners
- Location: tests\windows\scan.spec.ts:105:3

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
  17  |   { cluster: 65536, file: 'D:\\rs-65536.vhdx' },
  18  |   { cluster: 512, file: 'D:\\rs-512.vhd' }
  19  | ]
  20  | const say = (text: string): void => {
  21  |   console.log(text)
  22  |   if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
  23  | }
  24  | const pwsh = (file: string, ...args: string[]): string => {
  25  |   const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows', file), ...args], {}, 900_000)
  26  |   if (r.code !== 0) throw new Error(`${file} ${args.join(' ')} (${r.code}):\n${r.out}`)
  27  |   return r.out
  28  | }
  29  | 
  30  | let agent: Agent
  31  | test.beforeAll(() => {
  32  |   rmSync(ROOT, { recursive: true, force: true })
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
  47  | /** The scan by the service: the finished event, the file as the window would open it and what the service wrote about it. */
  48  | async function scan(letter: string, during?: (id: string) => void): Promise<Done> {
  49  |   const from = Date.now()
  50  |   const started = await agent.service('scan.start', { letter })
  51  |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  52  |   const id = started.scanId!
  53  |   // When each phase began: a table read after the names is the second reading.
  54  |   const steps: { phase: unknown; at: number }[] = []
  55  |   const watch = setInterval(() => {
  56  |     const phase = agent.lines.findLast((l) => l.scanId === id && l.type === 'scan.progress')?.phase
  57  |     if (phase !== undefined && phase !== steps.at(-1)?.phase) steps.push({ phase, at: Date.now() })
  58  |   }, 20)
  59  |   during?.(id)
  60  |   const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  61  |   clearInterval(watch)
  62  |   const again = steps.findIndex((x, i) => x.phase === 'mft' && steps[i - 1]?.phase === 'names')
  63  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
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
> 117 |       expect(same.code, same.out).toBe(0)
      |                                   ^ Error: \System Volume Information\EDP\Recovery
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
  164 |   expect(result.log.filter((l) => l.includes('drugi odczyt pyta Windowsa')).length > 1).toBe(result.second !== null)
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
  182 |   // The result has to be right every time. When Windows happens to write the change down at once, the first reading is right by
  183 |   // itself and there is no second one, so the disk is given a few chances to be behind.
  184 |   for (let left = 5, seen = false; !seen; left--) {
  185 |     expect(left, 'za każdym razem wystarczył pierwszy odczyt').toBeGreaterThan(0)
  186 |     ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${file}'); for ($i = 0; $i -lt 8; $i++) { $s.Write($b, 0, $b.Length) }; $s.Flush($true); $s.Close()`)
  187 |     await new Promise((r) => setTimeout(r, 10_000))
  188 |     const { view, second } = await scanWhile('plik 512 MB usunięty w trakcie', () => rmSync(file))
  189 |     expect(at(view, file)).toBe(-1)
  190 |     addsUp(view)
  191 |     seen = second !== null
  192 |   }
  193 | })
  194 | 
  195 | test('a big file made while the disk is read is in the result', async () => {
  196 |   const file = `${ROOT}\\powstaje w trakcie.bin`
  197 |   try {
  198 |     const { view } = await scanWhile('plik 512 MB utworzony w trakcie', () => big(file))
  199 |     expect(view.row(at(view, file))).toMatchObject({ alloc: 512 * 1024 * 1024, size: 512 * 1024 * 1024 })
  200 |     addsUp(view)
  201 |   } finally {
  202 |     rmSync(file, { force: true })
  203 |   }
  204 | })
  205 | 
  206 | test('a file and a full folder moved while the disk is read are where they are now', async () => {
  207 |   const [from, to] = [`${ROOT}\\skąd`, `${ROOT}\\dokąd`]
  208 |   mkdirSync(`${from}\\folder\\głębiej`, { recursive: true })
  209 |   mkdirSync(to)
  210 |   try {
  211 |     for (const f of ['znika.bin', 'plik.bin', 'folder\\głębiej\\plik.bin']) big(`${from}\\${f}`)
  212 |     await new Promise((r) => setTimeout(r, 10_000))
  213 |     const { view } = await scanWhile('plik i folder przeniesione, inny plik usunięty', () => {
  214 |       renameSync(`${from}\\plik.bin`, `${to}\\plik.bin`)
  215 |       renameSync(`${from}\\folder`, `${to}\\inna nazwa`)
  216 |       // Moving alone does not change the sum, and only a sum that is off makes the scan look again.
  217 |       rmSync(`${from}\\znika.bin`)
```