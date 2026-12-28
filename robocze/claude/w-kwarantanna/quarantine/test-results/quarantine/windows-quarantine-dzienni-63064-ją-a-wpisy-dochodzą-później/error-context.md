# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> dziennik, do którego nie da się pisać (pełny dysk): lista, przywracanie i usuwanie działają, a wpisy dochodzą później
- Location: tests\windows\quarantine.spec.ts:891:1

# Error details

```
Error: {"re":6,"ok":false,"code":"blad","error":"Pomocnik nie wykonał polecenia: The process cannot access the file 'C:\\ProgramData\\RegulatedSpace Test\\journal\\operations.jsonl' because it is being used by another process."}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  65  |   static void One(string full, string shown, string shortName) {
  66  |     using (SafeFileHandle h = CreateFileW(full, 0x20080, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero)) {
  67  |       if (h.IsInvalid) { Console.WriteLine(Plain(shown) + " | BŁĄD " + Marshal.GetLastWin32Error()); return; }
  68  |       byte[] basic = new byte[40], standard = new byte[24], id = new byte[24], streams = new byte[65536], sd = new byte[65536]; int n;
  69  |       GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24); GetKernelObjectSecurity(h, 7, sd, sd.Length, out n);
  70  |       List<string> all = new List<string>();
  71  |       if (GetFileInformationByHandleEx(h, 7, streams, streams.Length)) for (int at = 0; ; ) { all.Add(Encoding.Unicode.GetString(streams, at + 24, BitConverter.ToInt32(streams, at + 4)) + "=" + BitConverter.ToInt64(streams, at + 8) + "/" + BitConverter.ToInt64(streams, at + 16)); int step = BitConverter.ToInt32(streams, at); if (step == 0) break; at += step; }
  72  |       all.Sort(StringComparer.Ordinal);
  73  |       Console.WriteLine(Plain(shown + " | " + BitConverter.ToUInt32(basic, 32).ToString("x") + " | " + BitConverter.ToInt64(basic, 0) + " " + BitConverter.ToInt64(basic, 16) + " " + BitConverter.ToInt64(basic, 24) + " | " + shortName + " | " + BitConverter.ToUInt32(standard, 16) + " | " + BitConverter.ToString(id, 8).Replace("-", "") + " | " + new RawSecurityDescriptor(sd, 0).GetSddlForm(AccessControlSections.Access | AccessControlSections.Owner | AccessControlSections.Group) + " | " + string.Join(" ", all.ToArray())));
  74  |     }
  75  |   }
  76  |   static void Walk(string folder, string shown) {
  77  |     byte[] d = new byte[592]; IntPtr h = FindFirstFileW(folder + "\\*", d); if (h == new IntPtr(-1)) return;
  78  |     List<string[]> below = new List<string[]>();
  79  |     do { string name = Text(d, 44, 260); if (name == "." || name == "..") continue; uint a = BitConverter.ToUInt32(d, 0); below.Add(new[] { name, Text(d, 564, 14), (a & 0x10) != 0 && (a & 0x400) == 0 ? "d" : "" }); } while (FindNextFileW(h, d));
  80  |     FindClose(h); below.Sort(delegate(string[] x, string[] y) { return string.CompareOrdinal(x[0], y[0]); });
  81  |     foreach (string[] b in below) { One(folder + "\\" + b[0], shown + "\\" + b[0], b[1]); if (b[2] == "d") Walk(folder + "\\" + b[0], shown + "\\" + b[0]); }
  82  |   }
  83  |   static int Main(string[] a) {
  84  |     // Backup: also what an administrator has no right to look at.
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
  117 |   }
  118 |   await startService(TEST)
  119 |   if (changed || pipe.closed) pipe = await Pipe.open(TEST)
  120 | }
  121 | 
  122 | test.beforeAll(async () => {
  123 |   prepare()
  124 |   buildTool()
  125 |   owner = makeAccount('rs-wlasciciel')
  126 |   // His first sign-in makes his folder.
  127 |   psAs(owner, `Say 'jestem'`)
  128 |   attach(DISK, 'T', 'ntfs')
  129 |   run('fsutil.exe', ['8dot3name', 'set', 'T:', '0'])
  130 |   await ready()
  131 | })
  132 | 
  133 | test.afterAll(async () => {
  134 |   pipe?.close()
  135 |   mkdirSync('wyniki', { recursive: true })
  136 |   for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\${test.info().workerIndex}-${f}`)
  137 |   await stopService(TEST)
  138 |   // A failed test may have left things in the quarantine, and with them the helper would stay. Without its disk they are gone.
  139 |   detach(DISK)
  140 |   rmSync(`${PLACE}\\$RegulatedSpace.Quarantine Test`, { recursive: true, force: true })
  141 |   for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) run(exe(build, 'rs-setup'), ['remove'])
  142 | })
  143 | 
  144 | test.beforeEach(async () => {
  145 |   await ready()
  146 | })
  147 | 
  148 | // ------------------------------------------------------------------ the commands
  149 | 
  150 | interface Measured {
  151 |   path: string
  152 |   dir: boolean
  153 |   record: number
  154 |   seq: number
  155 |   bytes: number
  156 |   files: number
  157 |   stamp?: string
  158 |   code?: string
  159 |   error?: string
  160 | }
  161 | 
  162 | const LONG = 5 * 60_000
  163 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  164 |   const r = await pipe.ask(cmd, args, LONG)
> 165 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
      |                                ^ Error: {"re":6,"ok":false,"code":"blad","error":"Pomocnik nie wykonał polecenia: The process cannot access the file 'C:\\ProgramData\\RegulatedSpace Test\\journal\\operations.jsonl' because it is being used by another process."}
  166 |   return r
  167 | }
  168 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  169 | const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
  170 | /** And nothing in it may have changed since it was measured. */
  171 | const exact = (m: Measured): Record<string, unknown> => ({ ...wish(m), stamp: m.stamp })
  172 | 
  173 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  174 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  175 | }
  176 | /** Every one has to succeed: a test that removes the old place next would otherwise remove the thing itself. */
  177 | async function moved(items: Record<string, unknown>[]): Promise<PutResult[]> {
  178 |   const results = await putAs(items)
  179 |   expect(results.filter((r) => !r.id)).toEqual([])
  180 |   return results
  181 | }
  182 | /** Measured and moved. */
  183 | async function put(...paths: string[]): Promise<PutResult[]> {
  184 |   const items = await measure(...paths)
  185 |   expect(items.filter((i) => i.code)).toEqual([])
  186 |   return moved(items.map(exact))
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
```