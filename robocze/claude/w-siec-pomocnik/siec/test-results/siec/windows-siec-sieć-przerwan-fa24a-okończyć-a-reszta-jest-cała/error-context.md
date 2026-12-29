# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: przerwane w każdym punkcie trwałe usuwanie da się dokończyć, a reszta jest cała
- Location: tests\windows\siec.spec.ts:478:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 7

- Array []
+ Array [
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "N:\\Filmy",
+   },
+ ]
```

# Test source

```ts
  27  | const LONG = 5 * 60_000
  28  | const ME = (): string => ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  29  | 
  30  | let owner: Account
  31  | let me: string
  32  | let pipe: Pipe
  33  | let agent: Agent
  34  | 
  35  | const say = (text: string): void => {
  36  |   console.log(text)
  37  |   if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`)
  38  | }
  39  | /** A path Win32 leaves alone: longer than 260 characters, a name that ends with a dot or a space. */
  40  | const raw = (path: string): string => `\\\\?\\${path}`
  41  | 
  42  | // ------------------------------------------------------------------ the machine
  43  | 
  44  | const everyone = `$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value`
  45  | const share = (name: string, path: string, right = 'FullAccess'): string => ps(`${everyone}; New-SmbShare -Name ${name} -Path '${path}' -${right} $all | Out-Null`)
  46  | const unshare = (name: string): string => ps(`Get-SmbShare ${name} -ErrorAction SilentlyContinue | Remove-SmbShare -Force`)
  47  | const connect = (letter: string, address: string, more = ''): string => ps(`net use ${letter}: '${address}' ${more} /persistent:no | Out-Null; if ($LASTEXITCODE) { throw 'net use' }`)
  48  | const disconnect = (letter: string): string => ps(`if (Test-Path ${letter}:) { net use ${letter}: /delete /y | Out-Null }; exit 0`)
  49  | 
  50  | test.beforeAll(async () => {
  51  |   prepare()
  52  |   me = ME()
  53  |   owner = makeAccount('rs-wlasciciel')
  54  |   // His first sign-in makes his folder.
  55  |   psAs(owner, `Say 'jestem'`)
  56  |   const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  57  |   if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  58  |   pipe = await holdService(TEST)
  59  |   mkdirSync(DISK, { recursive: true })
  60  |   for (const n of ['rs-dane', 'rs-drugi', 'rs-system', 'rs-czytanie', 'rs-miejsce']) unshare(n)
  61  |   share('rs-dane', DISK)
  62  |   connect('N', SHARE)
  63  | })
  64  | 
  65  | test.afterAll(async () => {
  66  |   await agent?.close()
  67  |   pipe?.close()
  68  |   mkdirSync('wyniki', { recursive: true })
  69  |   for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\siec-${test.info().workerIndex}-${f}`)
  70  |   for (const l of ['N', 'M', 'P', 'F']) disconnect(l)
  71  |   for (const n of ['rs-dane', 'rs-drugi', 'rs-system', 'rs-czytanie', 'rs-miejsce']) unshare(n)
  72  |   await stopService(TEST)
  73  |   if (service(TEST).exists) run(exe('helper-test', 'rs-setup'), ['remove'])
  74  | })
  75  | 
  76  | const point = (what: object | null): void => {
  77  |   for (const f of [POINT, `${POINT}.here`]) rmSync(f, { force: true })
  78  |   if (what) writeFileSync(POINT, JSON.stringify(what))
  79  | }
  80  | async function fresh(): Promise<void> {
  81  |   if (agent && !agent.closed) await agent.close()
  82  |   agent = Agent.open('helper-test')
  83  | }
  84  | 
  85  | test.beforeEach(async () => {
  86  |   point(null)
  87  |   for (const f of readdirSync(DISK)) rmSync(raw(`${DISK}\\${f}`), { recursive: true, force: true, maxRetries: 5 })
  88  |   await fresh()
  89  | })
  90  | 
  91  | // ------------------------------------------------------------------ the commands
  92  | 
  93  | interface Measured {
  94  |   path: string
  95  |   dir: boolean
  96  |   record: number
  97  |   seq: number
  98  |   bytes: number
  99  |   files: number
  100 |   stamp?: string
  101 |   newest?: number
  102 |   code?: string
  103 |   error?: string
  104 | }
  105 | interface Page {
  106 |   items: QuarantineItem[]
  107 |   total: number
  108 |   version: string
  109 |   gaps: string[]
  110 |   gapsOf: { share: string; text: string }[]
  111 | }
  112 | 
  113 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  114 |   const r = await agent.ask(cmd, args, LONG)
  115 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  116 |   return r
  117 | }
  118 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  119 | const putAs = async (items: Partial<PutItem>[], keep: string[] = []): Promise<PutResult[]> => (await good('net.put', { items, reason: 'Test', keep })).results as PutResult[]
  120 | /** As the window sends what it has just measured. */
  121 | const wish = ({ path, bytes, files, stamp }: Measured): PutItem => ({ path, record: 0, seq: 0, bytes, files, ...(stamp && { stamp }) })
  122 | /** Measured and moved; everything has to succeed. */
  123 | async function put(...paths: string[]): Promise<string[]> {
  124 |   const items = await measure(...paths)
  125 |   expect(items.filter((i) => i.code)).toEqual([])
  126 |   const results = await putAs(items.map(wish))
> 127 |   expect(results.filter((r) => !r.id)).toEqual([])
      |                                        ^ Error: expect(received).toEqual(expected) // deep equality
  128 |   return results.map((r) => r.id!)
  129 | }
  130 | async function page(): Promise<Page> {
  131 |   const p = (await good('net.list', { offset: 0 })) as unknown as Page
  132 |   expect(p.gapsOf.map((g) => g.text)).toEqual(p.gaps)
  133 |   return p
  134 | }
  135 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  136 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('net.restore', { ids })).results as RestoreResult[]
  137 | const weigh = async (...ids: string[]): Promise<NetWeighed> => (await good('net.weigh', { ids })) as unknown as NetWeighed
  138 | 
  139 | interface Asked {
  140 |   ticketId: string
  141 |   summary: string
  142 | }
  143 | async function ticket(w: NetWeighed, count = 1): Promise<Asked> {
  144 |   const r = await agent.service('net.ticket', { count, files: w.files, bytes: w.bytes, paths: w.paths, proof: w.proof })
  145 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  146 |   return r as unknown as Asked
  147 | }
  148 | /** The consent of Windows itself, as the window has it asked for: the account of CI is an administrator, so nobody has to click. */
  149 | const consent = (t: Asked): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
  150 | /** Weighed, asked about and agreed to. */
  151 | async function allowed(...ids: string[]): Promise<string> {
  152 |   const t = await ticket(await weigh(...ids), ids.length)
  153 |   expect(consent(t)).toBe(0)
  154 |   return t.ticketId
  155 | }
  156 | const purge = (ticketId: string, ...ids: string[]): Promise<Line & NetPurged> => agent.ask('net.purge', { ticketId, ids }, LONG) as Promise<Line & NetPurged>
  157 | 
  158 | // ------------------------------------------------------------------ what lies there
  159 | 
  160 | const hash = (b: Buffer): string => createHash('sha256').update(b).digest('hex').slice(0, 12)
  161 | /** Everything under a folder of this computer, without the quarantine: path → content; `ids` adds the number of the file on the disk. */
  162 | function tree(top: string, ids = false): Record<string, string> {
  163 |   const all: Record<string, string> = {}
  164 |   const walk = (folder: string, shown: string): void => {
  165 |     for (const name of readdirSync(raw(folder))) {
  166 |       if (!shown && name === FOLDER) continue
  167 |       const path = `${folder}\\${name}`
  168 |       const s = lstatSync(raw(path), { bigint: true })
  169 |       const what = s.isSymbolicLink() ? `→ ${readlinkSync(raw(path))}` : s.isDirectory() ? 'folder' : hash(readFileSync(raw(path)))
  170 |       all[`${shown}${name}`] = ids ? `${what} ${s.ino} ${s.isDirectory() ? '' : s.mtimeNs}` : what
  171 |       if (s.isDirectory()) walk(path, `${shown}${name}\\`)
  172 |     }
  173 |   }
  174 |   if (existsSync(raw(top))) walk(top, '')
  175 |   return all
  176 | }
  177 | function lay(files: Record<string, string | number>, root = DISK): void {
  178 |   for (const [f, what] of Object.entries(files)) {
  179 |     const path = `${root}\\${f}`
  180 |     mkdirSync(raw(path.slice(0, path.lastIndexOf('\\'))), { recursive: true })
  181 |     writeFileSync(raw(path), typeof what === 'number' ? Buffer.alloc(what, f) : what)
  182 |   }
  183 | }
  184 | const held = (id: string): string => `${HOLD}\\${id.slice(5)}`
  185 | const FILM = { 'Filmy\\urlop.mkv': 3_000_000, 'Filmy\\napisy\\urlop.txt': 'Dzień dobry', 'Filmy\\napisy\\pusty.txt': '', 'Filmy\\zażółć gęślą.bin': 70_000 }
  186 | 
  187 | async function scan(path: string, name: string): Promise<{ view: ScanView; file: string }> {
  188 |   const out = `${ROOT}\\${name}.rss`
  189 |   const started = await good('walk.start', { path, out, scanId: name })
  190 |   await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), LONG)
  191 |   await good('walk.write', { scanId: name })
  192 |   const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), LONG)
  193 |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  194 |   return { view: new ScanView(name, readFileSync(out)), file: out }
  195 | }
  196 | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  197 | 
  198 | // ------------------------------------------------------------------ S.1
  199 | 
  200 | test('sieć: rzecz idzie do kwarantanny na tym samym dysku i wraca, a nic nie jest kopiowane', async () => {
  201 |   lay({ ...FILM, 'stary raport.txt': 'Raport', 'zostaje.txt': 'x' })
  202 |   utimesSync(`${DISK}\\stary raport.txt`, 1_600_000_000.75, 1_600_000_000.75)
  203 |   const before = tree(DISK, true)
  204 |   const { view } = await scan('N:\\', 'siec-1')
  205 |   const [film, raport] = await measure('N:\\Filmy', 'N:\\stary raport.txt')
  206 |   // One counter: the window compares the numbers of the scan with those of the measurement.
  207 |   for (const m of [film!, raport!]) expect(view.row(at(view, m.path)), m.path).toMatchObject({ alloc: m.bytes, files: m.files })
  208 |   expect(film).toMatchObject({ dir: true, record: 0, seq: 0, files: 4 })
  209 |   expect(film!.stamp).toMatch(/^[0-9a-f]{48}$/)
  210 |   // As from a scan: without the mark, and the date of a single file instead.
  211 |   const node = at(view, 'N:\\stary raport.txt')
  212 |   expect(view.s.mtime[node]).toBe(1_600_000_000)
  213 |   const results = await putAs([wish(film!), { path: raport!.path, record: 0, seq: 0, bytes: view.row(node).alloc, files: 1, mtime: view.s.mtime[node]! * 1000 }])
  214 |   expect(results).toEqual([{ path: 'N:\\Filmy', id: expect.stringMatching(/^siec-[0-9a-f]{32}$/) }, { path: 'N:\\stary raport.txt', id: expect.stringMatching(/^siec-[0-9a-f]{32}$/) }])
  215 |   const [a, b] = results.map((r) => r.id!) as [string, string]
  216 | 
  217 |   expect(Object.keys(tree(DISK))).toEqual(['zostaje.txt'])
  218 |   // The very same files under another name.
  219 |   expect(Object.values(tree(`${held(a)}\\item`, true))).toEqual(Object.entries(before).filter(([p]) => p.startsWith('Filmy\\')).map(([, v]) => v))
  220 |   expect(`${hash(readFileSync(`${held(b)}\\item`))} ${lstatSync(`${held(b)}\\item`, { bigint: true }).ino} ${lstatSync(`${held(b)}\\item`, { bigint: true }).mtimeNs}`).toBe(before['stary raport.txt'])
  221 |   expect(Number(ps(`[int](Get-Item -LiteralPath '${HOLD}' -Force).Attributes`)) & 2, 'folder kwarantanny jest ukryty').toBe(2)
  222 |   const meta = JSON.parse(readFileSync(`${held(a)}\\meta.json`, 'utf8')) as Record<string, unknown>
  223 |   expect(meta).toMatchObject({ format: 1, owner: me, rel: 'Filmy', share: SHARE, reason: 'Test', files: 4, bytes: film!.bytes, stamp: film!.stamp, dir: true })
  224 | 
  225 |   const p = await page()
  226 |   expect(p).toMatchObject({ total: 2, gaps: [], version: expect.stringMatching(/^[0-9a-f]+$/) })
  227 |   const shown = { reason: 'Test', expired: false, share: SHARE, movedAt: expect.any(Number) }
```