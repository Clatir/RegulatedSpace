# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> a big file deleted while the disk is read does not spoil the sum: the disk is read once more
- Location: tests\windows\scan.spec.ts:136:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: -1
Received: 1454169
```

# Test source

```ts
  53  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  54  |   const file = String(end.file)
  55  |   return { view: new ScanView(id, readFileSync(file)), file, ms: Date.now() - from }
  56  | }
  57  | 
  58  | const report = (what: string, v: ScanView, ms: number): void => {
  59  |   const s = v.summary()
  60  |   const b = s.balance
  61  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  62  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  63  | }
  64  | 
  65  | /** The node of a path, or -1. */
  66  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  67  | 
  68  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  69  |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  70  |   try {
  71  |     const file = `${CLOUD}\\tylko w chmurze.bin`
  72  |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  73  |     const before = attributes()
  74  |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  75  |     const { view, ms } = await scan('C')
  76  |     report('C:', view, ms)
  77  |     const b = view.summary().balance
  78  |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  79  |     expect(view.s.header.skipped).toEqual([])
  80  |     expect(b.complete).toBe(true)
  81  |     const node = at(view, file)
  82  |     expect(node).toBeGreaterThan(0)
  83  |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  84  |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  85  |     expect(attributes()).toBe(before)
  86  |     expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  87  |   } finally {
  88  |     pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
  89  |   }
  90  | })
  91  | 
  92  | for (const { cluster, file } of DISKS) {
  93  |   test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
  94  |     pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
  95  |     try {
  96  |       const json = `${OUT}\\drugi-${cluster}.json`
  97  |       say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
  98  |       const { view, file: result, ms } = await scan('X')
  99  |       report(`X: ${cluster}`, view, ms)
  100 |       // Windows changes its reservation by itself, also between the two scanners; that ours is right shows in the balance.
  101 |       const second = JSON.parse(readFileSync(json, 'utf8')) as { konta: Record<string, { bajty: number | null }> }
  102 |       second.konta.reserved!.bajty = null
  103 |       writeFileSync(json, JSON.stringify(second))
  104 |       const same = run('python', [resolve('tests/ntfs/drugi/porownaj.py'), result, json])
  105 |       expect(same.code, same.out).toBe(0)
  106 |       say(same.out.trim())
  107 |       // Not „≤ 0,1 %”: nothing writes to this disk, so not a byte may be left.
  108 |       expect(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  109 |     } finally {
  110 |       pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', file)
  111 |     }
  112 |   })
  113 | }
  114 | 
  115 | test('what was deleted just before the scan is not counted: Windows writes its table down with a delay', async () => {
  116 |   const image = DISKS[0]!.file
  117 |   pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', '4096', '-Plik', image)
  118 |   try {
  119 |     // Three times, because the writing down can fall on any moment.
  120 |     for (let i = 1; i <= 3; i++) {
  121 |       mkdirSync('X:\\do usunięcia')
  122 |       writeFileSync('X:\\do usunięcia\\duży.bin', Buffer.alloc(200 * 1024 * 1024, i))
  123 |       for (let k = 0; k < 2000; k++) writeFileSync(`X:\\do usunięcia\\${k}.bin`, Buffer.alloc(20_000, i))
  124 |       await new Promise((r) => setTimeout(r, 10_000))
  125 |       rmSync('X:\\do usunięcia', { recursive: true })
  126 |       const { view, ms } = await scan('X')
  127 |       report(`X: zaraz po usunięciu (${i})`, view, ms)
  128 |       expect.soft(at(view, 'X:\\do usunięcia')).toBe(-1)
  129 |       expect.soft(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  130 |     }
  131 |   } finally {
  132 |     pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', image)
  133 |   }
  134 | })
  135 | 
  136 | test('a big file deleted while the disk is read does not spoil the sum: the disk is read once more', async () => {
  137 |   const file = `${ROOT}\\znika w trakcie.bin`
  138 |   ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${file}'); for ($i = 0; $i -lt 8; $i++) { $s.Write($b, 0, $b.Length) }; $s.Flush($true); $s.Close()`)
  139 |   await new Promise((r) => setTimeout(r, 10_000))
  140 |   let gone = false
  141 |   const { view, ms } = await scan('C', (id) => {
  142 |     const wait = agent.until((l: Line) => l.scanId === id && l.phase === 'mft' && Number(l.done) > Number(l.total) * 0.9, 5 * 60_000)
  143 |     void wait.then(() => {
  144 |       rmSync(file)
  145 |       gone = true
  146 |     })
  147 |   })
  148 |   expect(gone).toBe(true)
  149 |   report('C: plik 512 MB usunięty w trakcie', view, ms)
  150 |   const phases = agent.lines.filter((l) => l.scanId === view.id && l.type === 'scan.progress').map((l) => l.phase)
  151 |   say(`  drugi odczyt: ${phases.lastIndexOf('mft') > phases.indexOf('names') ? 'tak' : 'nie'}`)
  152 |   const b = view.summary().balance
> 153 |   expect(at(view, file)).toBe(-1)
      |                          ^ Error: expect(received).toBe(expected) // Object.is equality
  154 |   expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  155 |   expect(b.complete).toBe(true)
  156 | })
  157 | 
  158 | /** A scan through folders by the agent. */
  159 | async function walk(path: string, name: string): Promise<{ view: ScanView; ms: number }> {
  160 |   const out = `${OUT}\\${name}.rss`
  161 |   const from = Date.now()
  162 |   const started = await agent.ask('walk.start', { path, out, scanId: name })
  163 |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  164 |   // The result waits for the window's word: until then its file is empty.
  165 |   await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), 5 * 60_000)
  166 |   expect(statSync(out).size).toBe(0)
  167 |   expect(await agent.ask('walk.write', { scanId: name })).toMatchObject({ ok: true })
  168 |   const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 5 * 60_000)
  169 |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done', file: out })
  170 |   return { view: new ScanView(name, readFileSync(out)), ms: Date.now() - from }
  171 | }
  172 | 
  173 | const FILES: [string, number][] = [['duży.bin', 3_000_000], ['a\\mały.txt', 10], ['a\\b\\pusty', 0], ['a\\b\\zażółć gęślą.bin', 70_000]]
  174 | const put = (root: string): void => {
  175 |   mkdirSync(`${root}a\\b`, { recursive: true })
  176 |   for (const [f, n] of FILES) writeFileSync(root + f, Buffer.alloc(n, 7))
  177 | }
  178 | const bytes = FILES.reduce((s, [, n]) => s + n, 0)
  179 | 
  180 | test('an internal disk with exFAT is scanned through its folders', async () => {
  181 |   const image = 'D:\\rs-exfat.vhdx'
  182 |   const diskpart = (lines: string[]): void => {
  183 |     writeFileSync(`${OUT}\\diskpart.txt`, lines.join('\r\n'))
  184 |     const r = run('diskpart.exe', ['/s', `${OUT}\\diskpart.txt`])
  185 |     if (r.code !== 0) throw new Error(r.out)
  186 |   }
  187 |   diskpart([`create vdisk file=${image} maximum=500 type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', 'format fs=exfat quick label=RSEXFAT', 'assign letter=Y'])
  188 |   try {
  189 |     put('Y:\\')
  190 |     const refused = await agent.service('scan.start', { letter: 'Y' })
  191 |     expect(refused).toMatchObject({ ok: false, code: 'odmowa' })
  192 |     const { view, ms } = await walk('Y:\\', 'exfat')
  193 |     report('Y: exFAT', view, ms)
  194 |     expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'exFAT', kind: 'internal', label: 'RSEXFAT' }, skipped: [] })
  195 |     expect(view.row(0).size).toBeGreaterThanOrEqual(bytes)
  196 |     const cluster = view.s.header.volume.clusterBytes
  197 |     for (const [f, n] of FILES) expect(view.row(at(view, `Y:\\${f}`)), f).toMatchObject({ size: n, alloc: Math.ceil(n / cluster) * cluster })
  198 |     // What is left is the disk's own lists of folders and its map: a few clusters.
  199 |     const b = view.summary().balance
  200 |     expect(b.unexplained).toBeGreaterThanOrEqual(0)
  201 |     expect(b.unexplained).toBeLessThan(16 * cluster)
  202 |   } finally {
  203 |     diskpart([`select vdisk file=${image}`, 'detach vdisk'])
  204 |     rmSync(image, { force: true })
  205 |   }
  206 | })
  207 | 
  208 | test('a network disk is scanned with the rights of the account', async () => {
  209 |   const folder = `${ROOT}\\udział`
  210 |   mkdirSync(folder)
  211 |   ps(`New-SmbShare -Name rs-test -Path '${folder}' -FullAccess (whoami) | Out-Null; net use N: \\\\localhost\\rs-test | Out-Null`)
  212 |   try {
  213 |     put('N:\\')
  214 |     const listed = await agent.ask('volumes')
  215 |     expect(listed.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ letter: 'N', kind: 'network', method: 'walk' }), expect.objectContaining({ letter: 'C', kind: 'internal', system: true, method: 'mft' })]))
  216 |     const { view, ms } = await walk('N:\\', 'siec')
  217 |     report('N: sieć', view, ms)
  218 |     expect(view.summary()).toMatchObject({ files: FILES.length, folders: 2, balance: { complete: true }, volume: { kind: 'network' } })
  219 |     expect(view.row(0).size).toBe(bytes)
  220 |     for (const [f, n] of FILES) expect(view.row(at(view, `N:\\${f}`)).size, f).toBe(n)
  221 |     expect(existsSync(`N:\\${FILES[0]![0]}`)).toBe(true)
  222 |   } finally {
  223 |     ps('net use N: /delete /y | Out-Null; Remove-SmbShare rs-test -Force')
  224 |   }
  225 | })
  226 | 
  227 | test('two disks are scanned side by side, and the disk of Windows still adds up', async () => {
  228 |   const from = Date.now()
  229 |   const first = await agent.service('scan.start', { letter: 'C' })
  230 |   const second = await agent.service('scan.start', { letter: 'D' })
  231 |   expect([first, second], JSON.stringify([first, second])).toMatchObject([{ ok: true }, { ok: true }])
  232 |   expect(await agent.service('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'zajete' })
  233 |   for (const [letter, started] of [['C', first], ['D', second]] as const) {
  234 |     const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 9 * 60_000)
  235 |     expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  236 |     const v = new ScanView(String(started.scanId), readFileSync(String(end.file)))
  237 |     report(`${letter}: obok drugiego`, v, Date.now() - from)
  238 |     const b = v.summary().balance
  239 |     expect(v.s.header.volume.letter).toBe(letter)
  240 |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  241 |     expect(await agent.service('scan.release', { scanId: started.scanId })).toMatchObject({ ok: true })
  242 |   }
  243 | })
  244 | 
  245 | test('a cancelled scan says so and leaves the way free for the next one', async () => {
  246 |   const started = await agent.service('scan.start', { letter: 'C' })
  247 |   expect(started.ok).toBe(true)
  248 |   const second = await agent.service('scan.start', { letter: 'C' })
  249 |   expect(second).toMatchObject({ ok: false, code: 'zajete' })
  250 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  251 |   await agent.until((l) => l.scanId === started.scanId && l.type === 'scan.cancelled')
  252 |   expect(existsSync(`${REAL.data}\\scans\\${started.scanId}.rss`)).toBe(false)
  253 | })
```