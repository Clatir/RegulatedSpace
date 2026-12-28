# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała
- Location: tests\windows\quarantine.spec.ts:1195:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 37

- Array []
+ Array [
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Losowe\\f15",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Losowe\\f16",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Losowe\\f18",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Losowe\\f21",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Losowe\\f22",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Obok\\f0",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Obok\\f1",
+   },
+ ]
```

# Test source

```ts
  85  |     bool before; RtlAdjustPrivilege(17, true, false, out before);
  86  |     if (a[0] == "half") { using (SafeFileHandle h = CreateFileW("\\\\?\\" + a[1] + "\\pol\ud800znaku.txt", 0x40000000, 0, IntPtr.Zero, 1, 0x80, IntPtr.Zero)) return h.IsInvalid ? Marshal.GetLastWin32Error() : 0; }
  87  |     string path = "\\\\?\\" + a[1]; byte[] d = new byte[592]; IntPtr f = FindFirstFileW(path, d); if (f == new IntPtr(-1)) { Console.WriteLine("nie ma"); return 0; } FindClose(f);
  88  |     One(path, ".", Text(d, 564, 14)); if ((BitConverter.ToUInt32(d, 0) & 0x410) == 0x10) Walk(path, "."); return 0;
  89  |   }
  90  | }`
  91  | 
  92  | function buildTool(): void {
  93  |   if (existsSync(TOOL)) return
  94  |   writeFileSync(`${ROOT}\\migawka.cs`, `\ufeff${SOURCE}`)
  95  |   const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/nowarn:0649,0169', `/out:${TOOL}`, `${ROOT}\\migawka.cs`])
  96  |   if (r.code !== 0) throw new Error(r.out)
  97  | }
  98  | function snap(path: string): string[] {
  99  |   const { out } = run(TOOL, ['snap', path])
  100 |   // Two equal errors would look like two equal files.
  101 |   if (/\| B.{1,2}D \d+/.test(out)) throw new Error(out)
  102 |   return out.trim().split(/\r?\n/)
  103 | }
  104 | 
  105 | /** The test helper with this place of the test, running, and an open pipe to it. */
  106 | async function ready(place = DRIVE): Promise<void> {
  107 |   rmSync(POINT, { force: true })
  108 |   rmSync(`${POINT}.here`, { force: true })
  109 |   const config = `${TEST.data}\\config.json`
  110 |   let changed = !pipe
  111 |   if (!service(TEST).exists || !existsSync(config) || (JSON.parse(readFileSync(config, 'utf8')) as { testRoot: string }).testRoot !== place) {
  112 |     pipe?.close()
  113 |     changed = true
  114 |     await stopService(TEST)
  115 |     const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', place, '--test-owner', owner.sid])
  116 |     if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  117 |     // Until rs-setup itself asks for it (docs of the package): short names and the owners of folders made again need it.
  118 |     await stopService(TEST)
  119 |     const p = run('sc.exe', ['privs', TEST.service, 'SeChangeNotifyPrivilege/SeBackupPrivilege/SeRestorePrivilege'])
  120 |     if (p.code !== 0) throw new Error(p.out)
  121 |   }
  122 |   await startService(TEST)
  123 |   if (changed || pipe.closed) pipe = await Pipe.open(TEST)
  124 | }
  125 | 
  126 | test.beforeAll(async () => {
  127 |   prepare()
  128 |   buildTool()
  129 |   owner = makeAccount('rs-wlasciciel')
  130 |   // His first sign-in makes his folder.
  131 |   psAs(owner, `Say 'jestem'`)
  132 |   attach(DISK, 'T', 'ntfs')
  133 |   run('fsutil.exe', ['8dot3name', 'set', 'T:', '0'])
  134 |   await ready()
  135 | })
  136 | 
  137 | test.afterAll(async () => {
  138 |   pipe?.close()
  139 |   mkdirSync('wyniki', { recursive: true })
  140 |   for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\${test.info().workerIndex}-${f}`)
  141 |   await stopService(TEST)
  142 |   // A failed test may have left things in the quarantine, and with them the helper would stay. Without its disk they are gone.
  143 |   detach(DISK)
  144 |   rmSync(`${PLACE}\\$RegulatedSpace.Quarantine Test`, { recursive: true, force: true })
  145 |   for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) run(exe(build, 'rs-setup'), ['remove'])
  146 | })
  147 | 
  148 | test.beforeEach(async () => {
  149 |   await ready()
  150 | })
  151 | 
  152 | // ------------------------------------------------------------------ the commands
  153 | 
  154 | interface Measured {
  155 |   path: string
  156 |   dir: boolean
  157 |   record: number
  158 |   seq: number
  159 |   bytes: number
  160 |   files: number
  161 |   stamp?: string
  162 |   code?: string
  163 |   error?: string
  164 | }
  165 | 
  166 | const LONG = 5 * 60_000
  167 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  168 |   const r = await pipe.ask(cmd, args, LONG)
  169 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  170 |   return r
  171 | }
  172 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  173 | const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
  174 | /** And nothing in it may have changed since it was measured. */
  175 | const exact = (m: Measured): Record<string, unknown> => ({ ...wish(m), stamp: m.stamp })
  176 | 
  177 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  178 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  179 | }
  180 | /** Measured and moved; every one has to succeed. */
  181 | async function put(...paths: string[]): Promise<PutResult[]> {
  182 |   const items = await measure(...paths)
  183 |   expect(items.filter((i) => i.code)).toEqual([])
  184 |   const results = await putAs(items.map(exact))
> 185 |   expect(results.filter((r) => !r.id)).toEqual([])
      |                                        ^ Error: expect(received).toEqual(expected) // deep equality
  186 |   return results
  187 | }
  188 | test('tymczasowy: co samo się zmienia w tablicy plików', async () => {
  189 |   const dir = fresh('Slady')
  190 |   const paths = Array.from({ length: 100 }, (_, i) => `${dir}\\f${i}`)
  191 |   for (const p of paths) {
  192 |     mkdirSync(`${p}\\w`, { recursive: true })
  193 |     for (const n of ['p0', 'w\\p1', 'p2']) writeFileSync(`${p}\\${n}`, n)
  194 |   }
  195 |   let last = (await measure(...paths)).map((m) => m.stamp)
  196 |   for (const ms of [0, 200, 1000, 5000, 12000]) {
  197 |     await sleep(ms)
  198 |     const now = (await measure(...paths)).map((m) => m.stamp)
  199 |     say(`po ${ms} ms: inne ${now.filter((s, i) => s !== last[i]).length}`)
  200 |     last = now
  201 |   }
  202 |   const lines = readFileSync(`${TEST.data}\\log\\service.log`, 'utf8').split('\n').filter((l) => l.includes('slad '))
  203 |   say(`${lines.length} zmian\n${lines.slice(0, 25).join('\n')}\n...\n${lines.slice(-15).join('\n')}`)
  204 | })
  205 | 
  206 | /** The code of the refusal for a path nothing may be done with. */
  207 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  208 | /** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
  209 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  210 |   const [m] = await measure(path)
  211 |   const { ino } = lstatSync(path, { bigint: true })
  212 |   return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  213 | }
  214 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  215 | /** Everything has to come back. */
  216 | async function back(...ids: string[]): Promise<void> {
  217 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  218 | }
  219 | interface Page {
  220 |   items: QuarantineItem[]
  221 |   total: number
  222 |   version: string
  223 |   gaps: string[]
  224 | }
  225 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  226 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  227 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  228 | 
  229 | interface TicketLine {
  230 |   ticketId: string
  231 |   files: number
  232 |   bytes: number
  233 |   paths: string[]
  234 |   summary: string
  235 | }
  236 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  237 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  238 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  239 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  240 | 
  241 | /** A fresh folder on the test disk. */
  242 | function fresh(name: string): string {
  243 |   const path = DRIVE + name
  244 |   rmSync(raw(path), { recursive: true, force: true })
  245 |   mkdirSync(path, { recursive: true })
  246 |   return path
  247 | }
  248 | function file(path: string, size: number | string = 5000): string {
  249 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  250 |   return path
  251 | }
  252 | /** The entries on the disk, also those the list does not show. */
  253 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  254 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  255 | 
  256 | // ------------------------------------------------------------------ there and back
  257 | 
  258 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  259 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  260 |   mkdirSync(top)
  261 |   file(`${top}\\zwykły plik.txt`)
  262 |   file(`${top}\\strumień.bin`)
  263 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  264 |   writeFileSync(`${top}:na folderze`, 'x')
  265 |   file(`${top}\\tylko do odczytu.txt`)
  266 |   file(`${top}\\ukryty.txt`)
  267 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  268 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  269 |   file(`${top}\\kropka na końcu.`)
  270 |   file(`${top}\\spacja na końcu `)
  271 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  272 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  273 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  274 |   let deep = top
  275 |   for (let i = 0; i < 12; i++) {
  276 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  277 |     mkdirSync(raw(deep))
  278 |   }
  279 |   expect(deep.length).toBeGreaterThan(400)
  280 |   file(`${deep}\\na dnie.txt`)
  281 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  282 |   ps(`
  283 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  284 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  285 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
```