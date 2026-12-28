# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> a big file deleted while the disk is read does not spoil the sum: the disk is read once more
- Location: tests\windows\scan.spec.ts:136:1

# Error details

```
Error: expect(received).toBeLessThanOrEqual(expected)

Expected: <= 0.001
Received:    0.0010699282213142507
```

# Test source

```ts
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
  153 |   expect(at(view, file)).toBe(-1)
> 154 |   expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
      |                                                     ^ Error: expect(received).toBeLessThanOrEqual(expected)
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
  180 | /** A disk of its own as Y:, with another file system; it takes only the place that is used. */
  181 | async function onDisk(fs: string, megabytes: number, work: () => Promise<void>): Promise<void> {
  182 |   const image = `D:\\rs-${fs}.vhdx`
  183 |   const diskpart = (lines: string[]): void => {
  184 |     writeFileSync(`${OUT}\\diskpart.txt`, lines.join('\r\n'))
  185 |     const r = run('diskpart.exe', ['/s', `${OUT}\\diskpart.txt`])
  186 |     if (r.code !== 0) throw new Error(r.out)
  187 |   }
  188 |   diskpart([`create vdisk file=${image} maximum=${megabytes} type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RS${fs.toUpperCase()}`, 'assign letter=Y'])
  189 |   try {
  190 |     await work()
  191 |   } finally {
  192 |     diskpart([`select vdisk file=${image}`, 'detach vdisk'])
  193 |     rmSync(image, { force: true })
  194 |   }
  195 | }
  196 | 
  197 | test('an internal disk with exFAT is scanned through its folders', async () => {
  198 |   await onDisk('exfat', 500, async () => {
  199 |     put('Y:\\')
  200 |     const refused = await agent.service('scan.start', { letter: 'Y' })
  201 |     expect(refused).toMatchObject({ ok: false, code: 'odmowa' })
  202 |     const { view, ms } = await walk('Y:\\', 'exfat')
  203 |     report('Y: exFAT', view, ms)
  204 |     expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'exFAT', kind: 'internal', label: 'RSEXFAT' }, skipped: [] })
  205 |     expect(view.row(0).size).toBeGreaterThanOrEqual(bytes)
  206 |     const cluster = view.s.header.volume.clusterBytes
  207 |     for (const [f, n] of FILES) expect(view.row(at(view, `Y:\\${f}`)), f).toMatchObject({ size: n, alloc: Math.ceil(n / cluster) * cluster })
  208 |     // What is left is the disk's own lists of folders and its map: a few clusters.
  209 |     const b = view.summary().balance
  210 |     expect(b.unexplained).toBeGreaterThanOrEqual(0)
  211 |     expect(b.unexplained).toBeLessThan(16 * cluster)
  212 |   })
  213 | })
  214 | 
  215 | test('a disk with ReFS: two names of one file count once, and copies may share their place', async () => {
  216 |   await onDisk('refs', 10_000, async () => {
  217 |     // More than ReFS keeps for itself, so that place shared by the copies shows in the balance.
  218 |     const size = 700 * 1024 * 1024
  219 |     mkdirSync('Y:\\biblioteka')
  220 |     writeFileSync('Y:\\film.bin', Buffer.alloc(size, 7))
  221 |     linkSync('Y:\\film.bin', 'Y:\\biblioteka\\film.bin')
  222 |     // The lower half of the number starts anew in every folder: these are three files, not one.
  223 |     for (const k of [1, 2, 3]) {
  224 |       mkdirSync(`Y:\\f${k}`)
  225 |       writeFileSync(`Y:\\f${k}\\plik.bin`, Buffer.alloc(1024 * 1024, k))
  226 |       copyFileSync('Y:\\film.bin', `Y:\\f${k}\\kopia.bin`)
  227 |     }
  228 |     const { view, ms } = await walk('Y:\\', 'refs')
  229 |     report('Y: ReFS', view, ms)
  230 |     expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'ReFS', kind: 'internal' } })
  231 |     // An account without raised rights is not let in there; nothing else may be missing.
  232 |     expect(view.s.header.skipped.filter((s) => s.path !== 'Y:\\System Volume Information\\')).toEqual([])
  233 |     expect(view.row(at(view, 'Y:\\film.bin'))).toMatchObject({ alloc: size, otherNames: 1 })
  234 |     expect(view.row(at(view, 'Y:\\biblioteka'))).toMatchObject({ alloc: 0, files: 0 })
  235 |     for (const k of [1, 2, 3]) expect(view.row(at(view, `Y:\\f${k}`))).toMatchObject({ alloc: size + 1024 * 1024, files: 2 })
  236 |     const b = view.summary().balance
  237 |     if (b.unexplained < 0) expect(b.reasons.join(' ')).toContain('mogą mieć wspólne miejsce')
  238 |   })
  239 | })
  240 | 
  241 | test('a network disk is scanned with the rights of the account', async () => {
  242 |   const folder = `${ROOT}\\udział`
  243 |   mkdirSync(folder)
  244 |   ps(`New-SmbShare -Name rs-test -Path '${folder}' -FullAccess (whoami) | Out-Null; net use N: \\\\localhost\\rs-test | Out-Null`)
  245 |   try {
  246 |     put('N:\\')
  247 |     const listed = await agent.ask('volumes')
  248 |     expect(listed.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ letter: 'N', kind: 'network', method: 'walk' }), expect.objectContaining({ letter: 'C', kind: 'internal', system: true, method: 'mft' })]))
  249 |     const { view, ms } = await walk('N:\\', 'siec')
  250 |     report('N: sieć', view, ms)
  251 |     expect(view.summary()).toMatchObject({ files: FILES.length, folders: 2, balance: { complete: true }, volume: { kind: 'network' } })
  252 |     expect(view.row(0).size).toBe(bytes)
  253 |     for (const [f, n] of FILES) expect(view.row(at(view, `N:\\${f}`)).size, f).toBe(n)
  254 |     expect(existsSync(`N:\\${FILES[0]![0]}`)).toBe(true)
```