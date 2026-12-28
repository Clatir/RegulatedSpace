# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała
- Location: tests\windows\quarantine.spec.ts:924:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 62

- Array []
+ Array [
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f0",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f1",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f3",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f4",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f6",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f7",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f9",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f10",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f12",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Losowe\\f13",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Obok\\f0",
+   },
+   Object {
+     "code": "blad",
+     "error": "Plik nie dał się otworzyć (otwarcie: 0xC000000D).",
+     "path": "T:\\Obok\\f1",
+   },
+ ]
```

# Test source

```ts
  68  |       GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24); GetKernelObjectSecurity(h, 7, sd, sd.Length, out n);
  69  |       List<string> all = new List<string>();
  70  |       if (GetFileInformationByHandleEx(h, 7, streams, streams.Length)) for (int at = 0; ; ) { all.Add(Encoding.Unicode.GetString(streams, at + 24, BitConverter.ToInt32(streams, at + 4)) + "=" + BitConverter.ToInt64(streams, at + 8) + "/" + BitConverter.ToInt64(streams, at + 16)); int step = BitConverter.ToInt32(streams, at); if (step == 0) break; at += step; }
  71  |       all.Sort(StringComparer.Ordinal);
  72  |       Console.WriteLine(Plain(shown + " | " + BitConverter.ToUInt32(basic, 32).ToString("x") + " | " + BitConverter.ToInt64(basic, 0) + " " + BitConverter.ToInt64(basic, 16) + " " + BitConverter.ToInt64(basic, 24) + " | " + shortName + " | " + BitConverter.ToUInt32(standard, 16) + " | " + BitConverter.ToString(id, 8).Replace("-", "") + " | " + new RawSecurityDescriptor(sd, 0).GetSddlForm(AccessControlSections.Access | AccessControlSections.Owner | AccessControlSections.Group) + " | " + string.Join(" ", all.ToArray())));
  73  |     }
  74  |   }
  75  |   static void Walk(string folder, string shown) {
  76  |     byte[] d = new byte[592]; IntPtr h = FindFirstFileW(folder + "\\*", d); if (h == new IntPtr(-1)) return;
  77  |     List<string[]> below = new List<string[]>();
  78  |     do { string name = Text(d, 44, 260); if (name == "." || name == "..") continue; uint a = BitConverter.ToUInt32(d, 0); below.Add(new[] { name, Text(d, 564, 14), (a & 0x10) != 0 && (a & 0x400) == 0 ? "d" : "" }); } while (FindNextFileW(h, d));
  79  |     FindClose(h); below.Sort(delegate(string[] x, string[] y) { return string.CompareOrdinal(x[0], y[0]); });
  80  |     foreach (string[] b in below) { One(folder + "\\" + b[0], shown + "\\" + b[0], b[1]); if (b[2] == "d") Walk(folder + "\\" + b[0], shown + "\\" + b[0]); }
  81  |   }
  82  |   static int Main(string[] a) {
  83  |     if (a[0] == "half") { using (SafeFileHandle h = CreateFileW("\\\\?\\" + a[1] + "\\pol\ud800znaku.txt", 0x40000000, 0, IntPtr.Zero, 1, 0x80, IntPtr.Zero)) return h.IsInvalid ? Marshal.GetLastWin32Error() : 0; }
  84  |     string path = "\\\\?\\" + a[1]; byte[] d = new byte[592]; IntPtr f = FindFirstFileW(path, d); if (f == new IntPtr(-1)) { Console.WriteLine("nie ma"); return 0; } FindClose(f);
  85  |     One(path, ".", Text(d, 564, 14)); if ((BitConverter.ToUInt32(d, 0) & 0x410) == 0x10) Walk(path, "."); return 0;
  86  |   }
  87  | }`
  88  | 
  89  | function buildTool(): void {
  90  |   if (existsSync(TOOL)) return
  91  |   writeFileSync(`${ROOT}\\migawka.cs`, `\ufeff${SOURCE}`)
  92  |   const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/nowarn:0649,0169', `/out:${TOOL}`, `${ROOT}\\migawka.cs`])
  93  |   if (r.code !== 0) throw new Error(r.out)
  94  | }
  95  | const snap = (path: string): string[] => run(TOOL, ['snap', path]).out.trim().split(/\r?\n/)
  96  | 
  97  | /** The test helper with this place of the test, running, and an open pipe to it. */
  98  | async function ready(place = DRIVE): Promise<void> {
  99  |   rmSync(POINT, { force: true })
  100 |   rmSync(`${POINT}.here`, { force: true })
  101 |   const config = `${TEST.data}\\config.json`
  102 |   if (!service(TEST).exists || !existsSync(config) || (JSON.parse(readFileSync(config, 'utf8')) as { testRoot: string }).testRoot !== place) {
  103 |     pipe?.close()
  104 |     await stopService(TEST)
  105 |     const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', place, '--test-owner', owner.sid])
  106 |     if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  107 |     // Until rs-setup itself asks for it (docs of the package): short names and the owners of folders made again need it.
  108 |     await stopService(TEST)
  109 |     const p = run('sc.exe', ['privs', TEST.service, 'SeChangeNotifyPrivilege/SeBackupPrivilege/SeRestorePrivilege'])
  110 |     if (p.code !== 0) throw new Error(p.out)
  111 |   }
  112 |   await startService(TEST)
  113 |   if (!pipe || pipe.closed) pipe = await Pipe.open(TEST)
  114 | }
  115 | 
  116 | test.beforeAll(async () => {
  117 |   prepare()
  118 |   buildTool()
  119 |   owner = makeAccount('rs-wlasciciel')
  120 |   // His first sign-in makes his folder.
  121 |   psAs(owner, `Say 'jestem'`)
  122 |   attach(DISK, 'T', 'ntfs')
  123 |   run('fsutil.exe', ['8dot3name', 'set', 'T:', '0'])
  124 |   await ready()
  125 | })
  126 | 
  127 | test.afterAll(async () => {
  128 |   pipe?.close()
  129 |   mkdirSync('wyniki', { recursive: true })
  130 |   for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\${test.info().workerIndex}-${f}`)
  131 |   await stopService(TEST)
  132 |   run(exe('helper-test', 'rs-setup'), ['remove'])
  133 |   detach(DISK)
  134 | })
  135 | 
  136 | test.beforeEach(async () => {
  137 |   await ready()
  138 | })
  139 | 
  140 | // ------------------------------------------------------------------ the commands
  141 | 
  142 | interface Measured {
  143 |   path: string
  144 |   dir: boolean
  145 |   record: number
  146 |   seq: number
  147 |   bytes: number
  148 |   files: number
  149 |   code?: string
  150 |   error?: string
  151 | }
  152 | 
  153 | const LONG = 5 * 60_000
  154 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  155 |   const r = await pipe.ask(cmd, args, LONG)
  156 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  157 |   return r
  158 | }
  159 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  160 | const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
  161 | 
  162 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  163 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  164 | }
  165 | /** Measured and moved; every one has to succeed. */
  166 | async function put(...paths: string[]): Promise<PutResult[]> {
  167 |   const items = await measure(...paths)
> 168 |   expect(items.filter((i) => i.code)).toEqual([])
      |                                       ^ Error: expect(received).toEqual(expected) // deep equality
  169 |   const results = await putAs(items.map(wish))
  170 |   expect(results.filter((r) => !r.id)).toEqual([])
  171 |   return results
  172 | }
  173 | /** The code of the refusal for a path nothing may be done with. */
  174 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  175 | /** For a thing that is there and would be moved, if not for the rules. */
  176 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  177 |   const [m] = await measure(path)
  178 |   return (await putAs([m!.code ? { path, record: 5, seq: 5, bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  179 | }
  180 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  181 | const list = async (): Promise<QuarantineItem[]> => (await good('q.list')).items as QuarantineItem[]
  182 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  183 | 
  184 | interface TicketLine {
  185 |   ticketId: string
  186 |   files: number
  187 |   bytes: number
  188 |   paths: string[]
  189 |   summary: string
  190 | }
  191 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  192 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  193 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  194 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  195 | 
  196 | /** A fresh folder on the test disk. */
  197 | function fresh(name: string): string {
  198 |   const path = DRIVE + name
  199 |   rmSync(raw(path), { recursive: true, force: true })
  200 |   mkdirSync(path, { recursive: true })
  201 |   return path
  202 | }
  203 | function file(path: string, size: number | string = 5000): string {
  204 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  205 |   return path
  206 | }
  207 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  208 | 
  209 | // ------------------------------------------------------------------ there and back
  210 | 
  211 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  212 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  213 |   mkdirSync(top)
  214 |   file(`${top}\\zwykły plik.txt`)
  215 |   file(`${top}\\strumień.bin`)
  216 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  217 |   writeFileSync(`${top}:na folderze`, 'x')
  218 |   file(`${top}\\tylko do odczytu.txt`)
  219 |   file(`${top}\\ukryty.txt`)
  220 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  221 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  222 |   file(`${top}\\kropka na końcu.`)
  223 |   file(`${top}\\spacja na końcu `)
  224 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  225 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  226 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  227 |   let deep = top
  228 |   for (let i = 0; i < 12; i++) {
  229 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  230 |     mkdirSync(raw(deep))
  231 |   }
  232 |   expect(deep.length).toBeGreaterThan(400)
  233 |   file(`${deep}\\na dnie.txt`)
  234 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  235 |   ps(`
  236 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  237 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  238 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  239 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  240 |   const before = snap(top)
  241 |   expect(before.length).toBeGreaterThan(22)
  242 |   expect(before[0]).toMatch(/~1/)
  243 | 
  244 |   const [moved] = await put(top)
  245 |   expect(existsSync(top)).toBe(false)
  246 |   // The same things, down to their numbers in the file table: moved, not copied.
  247 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  248 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 9 }])
  249 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  250 |   expect(snap(top)).toEqual(before)
  251 |   expect(await list()).toEqual([])
  252 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  253 | })
  254 | 
  255 | test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  256 |   const dir = fresh('Pliki')
  257 |   const path = file(`${dir}\\Raport o długiej nazwie.docx`, 30_000)
  258 |   writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  259 |   ps(`icacls '${path}' /inheritance:r /grant '*${owner.sid}:RX' | Out-Null; $i = Get-Item -LiteralPath '${path}'; $i.LastWriteTime = '2012-03-04 05:06:07'; $i.Attributes = 'ReadOnly'`)
  260 |   const before = snap(path)
  261 |   expect(before[0]).toMatch(/RAPORT~1/)
  262 |   const [moved] = await put(path)
  263 |   expect(moved!.shared).toBeUndefined()
  264 |   expect((await restore(moved!.id!))[0]!.path).toBe(path)
  265 |   expect(snap(path)).toEqual(before)
  266 | 
  267 |   const other = `${dir}\\x`
  268 |   linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
```