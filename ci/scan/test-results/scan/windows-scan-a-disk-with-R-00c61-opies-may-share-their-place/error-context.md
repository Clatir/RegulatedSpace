# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> a disk with ReFS: two names of one file count once, and copies may share their place
- Location: tests\windows\scan.spec.ts:215:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 7

@@ -1,7 +1,13 @@
  Object {
-   "skipped": Array [],
+   "skipped": Array [
+     Object {
+       "detail": "Access is denied",
+       "path": "Y:\\System Volume Information\\",
+       "reason": "denied",
+     },
+   ],
    "source": "walk",
    "volume": Object {
      "fs": "ReFS",
      "kind": "internal",
    },
```

# Test source

```ts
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
  217 |     const size = 64 * 1024 * 1024
  218 |     mkdirSync('Y:\\biblioteka')
  219 |     writeFileSync('Y:\\film.bin', Buffer.alloc(size, 7))
  220 |     linkSync('Y:\\film.bin', 'Y:\\biblioteka\\film.bin')
  221 |     // The lower half of the number starts anew in every folder: these are three files, not one.
  222 |     for (const k of [1, 2, 3]) {
  223 |       mkdirSync(`Y:\\f${k}`)
  224 |       writeFileSync(`Y:\\f${k}\\plik.bin`, Buffer.alloc(1024 * 1024, k))
  225 |       copyFileSync('Y:\\film.bin', `Y:\\f${k}\\kopia.bin`)
  226 |     }
  227 |     const { view, ms } = await walk('Y:\\', 'refs')
  228 |     report('Y: ReFS', view, ms)
> 229 |     expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'ReFS', kind: 'internal' }, skipped: [] })
      |                           ^ Error: expect(received).toMatchObject(expected)
  230 |     expect(view.row(at(view, 'Y:\\film.bin'))).toMatchObject({ alloc: size, otherNames: 1 })
  231 |     expect(view.row(at(view, 'Y:\\biblioteka'))).toMatchObject({ alloc: 0, files: 0 })
  232 |     for (const k of [1, 2, 3]) expect(view.row(at(view, `Y:\\f${k}`))).toMatchObject({ alloc: size + 1024 * 1024, files: 2 })
  233 |     const b = view.summary().balance
  234 |     if (b.unexplained < 0) expect(b.reasons.join(' ')).toContain('mogą mieć wspólne miejsce')
  235 |   })
  236 | })
  237 | 
  238 | test('a network disk is scanned with the rights of the account', async () => {
  239 |   const folder = `${ROOT}\\udział`
  240 |   mkdirSync(folder)
  241 |   ps(`New-SmbShare -Name rs-test -Path '${folder}' -FullAccess (whoami) | Out-Null; net use N: \\\\localhost\\rs-test | Out-Null`)
  242 |   try {
  243 |     put('N:\\')
  244 |     const listed = await agent.ask('volumes')
  245 |     expect(listed.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ letter: 'N', kind: 'network', method: 'walk' }), expect.objectContaining({ letter: 'C', kind: 'internal', system: true, method: 'mft' })]))
  246 |     const { view, ms } = await walk('N:\\', 'siec')
  247 |     report('N: sieć', view, ms)
  248 |     expect(view.summary()).toMatchObject({ files: FILES.length, folders: 2, balance: { complete: true }, volume: { kind: 'network' } })
  249 |     expect(view.row(0).size).toBe(bytes)
  250 |     for (const [f, n] of FILES) expect(view.row(at(view, `N:\\${f}`)).size, f).toBe(n)
  251 |     expect(existsSync(`N:\\${FILES[0]![0]}`)).toBe(true)
  252 |   } finally {
  253 |     ps('net use N: /delete /y | Out-Null; Remove-SmbShare rs-test -Force')
  254 |   }
  255 | })
  256 | 
  257 | test('two disks are scanned side by side, and the disk of Windows still adds up', async () => {
  258 |   const from = Date.now()
  259 |   const first = await agent.service('scan.start', { letter: 'C' })
  260 |   const second = await agent.service('scan.start', { letter: 'D' })
  261 |   expect([first, second], JSON.stringify([first, second])).toMatchObject([{ ok: true }, { ok: true }])
  262 |   expect(await agent.service('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'zajete' })
  263 |   for (const [letter, started] of [['C', first], ['D', second]] as const) {
  264 |     const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 9 * 60_000)
  265 |     expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  266 |     const v = new ScanView(String(started.scanId), readFileSync(String(end.file)))
  267 |     report(`${letter}: obok drugiego`, v, Date.now() - from)
  268 |     const b = v.summary().balance
  269 |     expect(v.s.header.volume.letter).toBe(letter)
  270 |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  271 |     expect(await agent.service('scan.release', { scanId: started.scanId })).toMatchObject({ ok: true })
  272 |   }
  273 | })
  274 | 
  275 | test('a cancelled scan says so and leaves the way free for the next one', async () => {
  276 |   const started = await agent.service('scan.start', { letter: 'C' })
  277 |   expect(started.ok).toBe(true)
  278 |   const second = await agent.service('scan.start', { letter: 'C' })
  279 |   expect(second).toMatchObject({ ok: false, code: 'zajete' })
  280 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  281 |   await agent.until((l) => l.scanId === started.scanId && l.type === 'scan.cancelled')
  282 |   expect(existsSync(`${REAL.data}\\scans\\${started.scanId}.rss`)).toBe(false)
  283 | })
  284 | 
```