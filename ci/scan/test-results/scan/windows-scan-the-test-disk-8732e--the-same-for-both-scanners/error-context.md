# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> the test disk with clusters of 4096 B is the same for both scanners
- Location: tests\windows\scan.spec.ts:148:3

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
  60  |   }
  61  |   for (const [phase, { done, total }] of last) if (done < total) wrong.push(`${phase}: koniec na ${done} z ${total}`)
  62  |   return wrong
  63  | }
  64  | 
  65  | /** The scan by the service: the finished event, the file as the window would open it and what the service wrote about it. */
  66  | async function scan(letter: string, during?: (id: string) => void): Promise<Done> {
  67  |   const from = Date.now()
  68  |   const started = await agent.service('scan.start', { letter })
  69  |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  70  |   const id = started.scanId!
  71  |   // When each phase began: looking for changes after the names is the second reading, with the waiting before it.
  72  |   const steps: { phase: unknown; at: number }[] = []
  73  |   const watch = setInterval(() => {
  74  |     const phase = agent.lines.findLast((l) => l.scanId === id && l.type === 'scan.progress')?.phase
  75  |     if (phase !== undefined && phase !== steps.at(-1)?.phase) steps.push({ phase, at: Date.now() })
  76  |   }, 20)
  77  |   during?.(id)
  78  |   const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  79  |   clearInterval(watch)
  80  |   const again = steps.findIndex((x, i) => x.phase === 'changes' && steps[i - 1]?.phase === 'names')
  81  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  82  |   expect(wrongBar(agent.lines.filter((l) => l.scanId === id && l.type === 'scan.progress')), 'pasek postępu').toEqual([])
  83  |   const file = String(end.file)
  84  |   // Every line begins with its time.
  85  |   const log = readFileSync(`${REAL.data}\\log\\service.log`, 'utf8').split(/\r?\n/).filter((l) => l.includes(' skan: ') && l >= new Date(from).toISOString())
  86  |   return { view: new ScanView(id, readFileSync(file)), file, log, ms: Date.now() - from, second: again < 0 ? null : (steps.slice(again).find((x) => x.phase === 'write')?.at ?? Date.now()) - steps[again]!.at }
  87  | }
  88  | 
  89  | const report = (what: string, v: ScanView, ms: number): void => {
  90  |   const s = v.summary()
  91  |   const b = s.balance
  92  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  93  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  94  | }
  95  | 
  96  | /** The node of a path, or -1. */
  97  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  98  | 
  99  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  100 |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  101 |   const extra = `${ROOT}\\z atrybutem`
  102 |   mkdirSync(extra)
  103 |   writeFileSync(`${extra}\\program.exe`, 'x'.repeat(5000))
  104 |   for (const path of [extra, `${extra}\\program.exe`]) pwsh('atrybut-rozszerzony.ps1', '-Sciezka', path)
  105 |   // Downloaded long ago, one of them run since: „Czyszczenie” offers both.
  106 |   const old = ['uruchomiony.exe', 'zwykly.exe'].map((n) => `${extra}\\Downloads\\${n}`)
  107 |   mkdirSync(`${extra}\\Downloads`)
  108 |   for (const path of old) writeFileSync(path, 'x'.repeat(5000))
  109 |   pwsh('atrybut-rozszerzony.ps1', '-Sciezka', old[0]!)
  110 |   ps(old.map((path) => `$f = Get-Item '${path}'; $f.CreationTime = $f.LastWriteTime = $f.LastAccessTime = [datetime]'2024-01-02'`).join('; '))
  111 |   try {
  112 |     const file = `${CLOUD}\\tylko w chmurze.bin`
  113 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  114 |     const before = attributes()
  115 |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  116 |     const { view, ms } = await scan('C')
  117 |     report('C:', view, ms)
  118 |     const b = view.summary().balance
  119 |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  120 |     expect(view.s.header.skipped).toEqual([])
  121 |     expect(b.complete).toBe(true)
  122 |     const node = at(view, file)
  123 |     expect(node).toBeGreaterThan(0)
  124 |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  125 |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  126 |     expect(view.s.flags[node]! & F.RECALL).toBeTruthy()
  127 |     expect(attributes()).toBe(before)
  128 |     // Windows gives an extended attribute to every program it has checked; that is no cloud.
  129 |     for (const path of [extra, `${extra}\\program.exe`]) {
  130 |       expect(at(view, path), path).toBeGreaterThan(0)
  131 |       expect(view.s.flags[at(view, path)]! & (F.CLOUD | F.RECALL), path).toBe(0)
  132 |     }
  133 |     const downloads = CATALOG.find((c) => c.id === 'downloads')!
  134 |     const offered = (profile: string, places = downloads.places) => findCategory(view, { ...downloads, places }, { USERPROFILE: profile, WINDIR: 'C:\\Windows', sid: null } as Places, Date.now())
  135 |     const found = offered(extra)
  136 |     say(`Pobrane: wiek liczony od: ${found.date}, otwarcie ${old.map((path) => view.row(at(view, path)).atime).join(' i ')}, za nowe ${found.tooNew}, pominięte ${JSON.stringify(found.left)}`)
  137 |     expect(found.items.map((i) => i.path).sort()).toEqual(old)
  138 |     expect(found.left).toEqual([])
  139 |     expect(offered(CLOUD, ['%USERPROFILE%\\*'])).toMatchObject({ items: [], left: [{ path: file, why: 'chmura' }] })
  140 |     expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  141 |   } finally {
  142 |     pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
  143 |     rmSync(extra, { recursive: true, force: true })
  144 |   }
  145 | })
  146 | 
  147 | for (const { cluster, file } of DISKS) {
  148 |   test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
  149 |     pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
  150 |     try {
  151 |       const json = `${OUT}\\drugi-${cluster}.json`
  152 |       say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
  153 |       const { view, file: result, ms } = await scan('X')
  154 |       report(`X: ${cluster}`, view, ms)
  155 |       // Windows changes its reservation by itself, also between the two scanners; that ours is right shows in the balance.
  156 |       const second = JSON.parse(readFileSync(json, 'utf8')) as { konta: Record<string, { bajty: number | null }> }
  157 |       second.konta.reserved!.bajty = null
  158 |       writeFileSync(json, JSON.stringify(second))
  159 |       const same = run('python', [resolve('tests/ntfs/drugi/porownaj.py'), result, json])
> 160 |       expect(same.code, same.out).toBe(0)
      |                                   ^ Error: \System Volume Information\EDP\Recovery
  161 |       say(same.out.trim())
  162 |       // Not „≤ 0,1 %”: nothing writes to this disk, so not a byte may be left.
  163 |       expect(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  164 |     } finally {
  165 |       pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', file)
  166 |     }
  167 |   })
  168 | }
  169 | 
  170 | test('what was deleted just before the scan is not counted: Windows writes its table down with a delay', async () => {
  171 |   const image = DISKS[0]!.file
  172 |   pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', '4096', '-Plik', image)
  173 |   try {
  174 |     // Three times, because the writing down can fall on any moment.
  175 |     for (let i = 1; i <= 3; i++) {
  176 |       mkdirSync('X:\\do usunięcia')
  177 |       writeFileSync('X:\\do usunięcia\\duży.bin', Buffer.alloc(200 * 1024 * 1024, i))
  178 |       for (let k = 0; k < 2000; k++) writeFileSync(`X:\\do usunięcia\\${k}.bin`, Buffer.alloc(20_000, i))
  179 |       await new Promise((r) => setTimeout(r, 10_000))
  180 |       rmSync('X:\\do usunięcia', { recursive: true })
  181 |       const { view, ms, log } = await scan('X')
  182 |       report(`X: zaraz po usunięciu (${i})`, view, ms)
  183 |       say(log.map((l) => `  ${l}`).join('\n'))
  184 |       expect.soft(at(view, 'X:\\do usunięcia')).toBe(-1)
  185 |       expect.soft(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  186 |     }
  187 |   } finally {
  188 |     pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', image)
  189 |   }
  190 | })
  191 | 
  192 | /** Does the work when the scan of C: has read most of the table: its records then show what is no longer true. */
  193 | async function scanWhile(what: string, work: () => void): Promise<Done> {
  194 |   let done = false
  195 |   const result = await scan('C', (id) => {
  196 |     const wait = agent.until((l: Line) => l.scanId === id && l.phase === 'mft' && Number(l.done) > Number(l.total) * 0.9, 5 * 60_000)
  197 |     void wait.then(() => {
  198 |       work()
  199 |       done = true
  200 |     })
  201 |   })
  202 |   expect(done).toBe(true)
  203 |   report(`C: ${what}`, result.view, result.ms)
  204 |   say([`  drugi odczyt: ${result.second === null ? 'nie' : `${result.second} ms`}`, ...result.log].join('\n  '))
  205 |   // Reading the disk alone may give the right sum by luck, so the answer of Windows has to be seen: once before the table is
  206 |   // read, to know that there is a journal, and at least once after that.
  207 |   expect(result.log.filter((l) => l.includes('drugi odczyt pyta Windowsa')).length > 1).toBe(result.second !== null)
  208 |   expect(result.log.filter((l) => l.includes('Windows nie podał'))).toEqual([])
  209 |   return result
  210 | }
  211 | const addsUp = (view: ScanView): void => {
  212 |   const b = view.summary().balance
  213 |   expect(view.s.header.skipped).toEqual([])
  214 |   expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  215 |   expect(b.complete).toBe(true)
  216 | }
  217 | /** Takes its place on the disk at once, without the writing. */
  218 | const big = (file: string): void => {
  219 |   writeFileSync(file, '')
  220 |   truncateSync(file, 512 * 1024 * 1024)
  221 | }
  222 | 
  223 | test('a big file deleted while the disk is read does not spoil the sum: the disk is read once more', async () => {
  224 |   const file = `${ROOT}\\znika w trakcie.bin`
  225 |   // The result has to be right every time. When Windows happens to write the change down at once, the first reading is right by
  226 |   // itself and there is no second one, so the disk is given a few chances to be behind.
  227 |   for (let left = 5, seen = false; !seen; left--) {
  228 |     expect(left, 'za każdym razem wystarczył pierwszy odczyt').toBeGreaterThan(0)
  229 |     ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${file}'); for ($i = 0; $i -lt 8; $i++) { $s.Write($b, 0, $b.Length) }; $s.Flush($true); $s.Close()`)
  230 |     await new Promise((r) => setTimeout(r, 10_000))
  231 |     const { view, second } = await scanWhile('plik 512 MB usunięty w trakcie', () => rmSync(file))
  232 |     expect(at(view, file)).toBe(-1)
  233 |     addsUp(view)
  234 |     seen = second !== null
  235 |   }
  236 | })
  237 | 
  238 | test('a big file made while the disk is read is in the result', async () => {
  239 |   const file = `${ROOT}\\powstaje w trakcie.bin`
  240 |   try {
  241 |     const { view } = await scanWhile('plik 512 MB utworzony w trakcie', () => big(file))
  242 |     expect(view.row(at(view, file))).toMatchObject({ alloc: 512 * 1024 * 1024, size: 512 * 1024 * 1024 })
  243 |     addsUp(view)
  244 |   } finally {
  245 |     rmSync(file, { force: true })
  246 |   }
  247 | })
  248 | 
  249 | test('a file and a full folder moved while the disk is read are where they are now', async () => {
  250 |   const [from, to] = [`${ROOT}\\skąd`, `${ROOT}\\dokąd`]
  251 |   mkdirSync(`${from}\\folder\\głębiej`, { recursive: true })
  252 |   mkdirSync(to)
  253 |   try {
  254 |     for (const f of ['znika.bin', 'plik.bin', 'folder\\głębiej\\plik.bin']) big(`${from}\\${f}`)
  255 |     await new Promise((r) => setTimeout(r, 10_000))
  256 |     const { view } = await scanWhile('plik i folder przeniesione, inny plik usunięty', () => {
  257 |       renameSync(`${from}\\plik.bin`, `${to}\\plik.bin`)
  258 |       renameSync(`${from}\\folder`, `${to}\\inna nazwa`)
  259 |       // Moving alone does not change the sum, and only a sum that is off makes the scan look again.
  260 |       rmSync(`${from}\\znika.bin`)
```