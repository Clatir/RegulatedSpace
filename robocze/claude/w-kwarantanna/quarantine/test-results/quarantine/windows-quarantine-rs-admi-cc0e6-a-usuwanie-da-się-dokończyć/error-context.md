# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć
- Location: tests\windows\quarantine.spec.ts:1104:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 22

- Array []
+ Array [
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Punkty\\f0",
+   },
+   Object {
+     "code": "zmienione",
+     "error": "Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.",
+     "path": "T:\\Punkty\\f1",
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
  188 | /** The code of the refusal for a path nothing may be done with. */
  189 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  190 | /** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
  191 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  192 |   const [m] = await measure(path)
  193 |   const { ino } = lstatSync(path, { bigint: true })
  194 |   return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  195 | }
  196 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  197 | /** Everything has to come back. */
  198 | async function back(...ids: string[]): Promise<void> {
  199 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  200 | }
  201 | interface Page {
  202 |   items: QuarantineItem[]
  203 |   total: number
  204 |   version: string
  205 |   gaps: string[]
  206 | }
  207 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  208 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  209 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  210 | 
  211 | interface TicketLine {
  212 |   ticketId: string
  213 |   files: number
  214 |   bytes: number
  215 |   paths: string[]
  216 |   summary: string
  217 | }
  218 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  219 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  220 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  221 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  222 | 
  223 | /** A fresh folder on the test disk. */
  224 | function fresh(name: string): string {
  225 |   const path = DRIVE + name
  226 |   rmSync(raw(path), { recursive: true, force: true })
  227 |   mkdirSync(path, { recursive: true })
  228 |   return path
  229 | }
  230 | function file(path: string, size: number | string = 5000): string {
  231 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  232 |   return path
  233 | }
  234 | /** The entries on the disk, also those the list does not show. */
  235 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  236 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  237 | 
  238 | // ------------------------------------------------------------------ there and back
  239 | 
  240 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  241 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  242 |   mkdirSync(top)
  243 |   file(`${top}\\zwykły plik.txt`)
  244 |   file(`${top}\\strumień.bin`)
  245 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  246 |   writeFileSync(`${top}:na folderze`, 'x')
  247 |   file(`${top}\\tylko do odczytu.txt`)
  248 |   file(`${top}\\ukryty.txt`)
  249 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  250 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  251 |   file(`${top}\\kropka na końcu.`)
  252 |   file(`${top}\\spacja na końcu `)
  253 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  254 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  255 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  256 |   let deep = top
  257 |   for (let i = 0; i < 12; i++) {
  258 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  259 |     mkdirSync(raw(deep))
  260 |   }
  261 |   expect(deep.length).toBeGreaterThan(400)
  262 |   file(`${deep}\\na dnie.txt`)
  263 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  264 |   ps(`
  265 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  266 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  267 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  268 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  269 |   const before = snap(top)
  270 |   expect(before.length).toBeGreaterThan(22)
  271 |   expect(before[0]).toMatch(/~1/)
  272 | 
  273 |   const [moved] = await put(top)
  274 |   expect(existsSync(top)).toBe(false)
  275 |   // The same things, down to their numbers in the file table: moved, not copied.
  276 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  277 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  278 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  279 |   expect(snap(top)).toEqual(before)
  280 |   expect(await list()).toEqual([])
  281 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  282 | })
  283 | 
  284 | test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  285 |   const dir = fresh('Pliki')
```