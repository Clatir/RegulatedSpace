# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego
- Location: tests\windows\quarantine.spec.ts:2098:1

# Error details

```
Error: {"re":35,"ok":false,"code":"blad","error":"Pomocnik nie wykonał polecenia: No more data is available.\r\n"}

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
  89  |   [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] sd);
  90  |   static SafeFileHandle Open(string path, uint access) { SafeFileHandle h = CreateFileW("\\\\?\\" + path, access, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero); if (h.IsInvalid) throw new System.ComponentModel.Win32Exception(); return h; }
  91  |   static long Asked(SafeFileHandle h, uint code, int at) { byte[] b = new byte[1024]; int n; if (!DeviceIoControl(h, code, null, 0, b, b.Length, out n, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(); return BitConverter.ToInt64(b, at); }
  92  |   static long Usn(SafeFileHandle h) { return Asked(h, 0x900eb, 24); }
  93  |   static string Hash(byte[] b, int most) { using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create()) return BitConverter.ToString(h.ComputeHash(b)).Replace("-", "").ToLowerInvariant().Substring(0, most); }
  94  |   // The mark of one file as the helper counts it (QuarantineContent.Trace): anybody can.
  95  |   static string Stamp(string path) {
  96  |     using (SafeFileHandle h = Open(path, 0x80)) {
  97  |       byte[] basic = new byte[40], standard = new byte[24], id = new byte[24];
  98  |       GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24);
  99  |       long[] numbers = { BitConverter.ToInt64(id, 8), BitConverter.ToInt64(basic, 0), BitConverter.ToInt64(basic, 16), BitConverter.ToInt64(basic, 24), Usn(h), BitConverter.ToUInt32(basic, 32), 0, BitConverter.ToInt64(standard, 0), BitConverter.ToUInt32(standard, 16), 0 };
  100 |       List<byte> all = new List<byte>(); foreach (long n in numbers) all.AddRange(BitConverter.GetBytes(n));
  101 |       return Hash(all.ToArray(), 16) + Hash(new byte[0], 32);
  102 |     }
  103 |   }
  104 |   static void Rights(SafeFileHandle h, string sddl) { RawSecurityDescriptor sd = new RawSecurityDescriptor(sddl); byte[] b = new byte[sd.BinaryLength]; sd.GetBinaryForm(b, 0); if (!SetKernelObjectSecurity(h, 4, b)) throw new System.ComponentModel.Win32Exception(); }
  105 |   static int Main(string[] a) {
  106 |     if (a[0] == "stamp") { Console.WriteLine(Stamp(a[1])); return 0; }
  107 |     // Backup: also what an administrator has no right to look at.
  108 |     bool before; RtlAdjustPrivilege(17, true, false, out before);
  109 |     if (a[0] == "half") { using (SafeFileHandle h = CreateFileW("\\\\?\\" + a[1] + "\\pol\ud800znaku.txt", 0x40000000, 0, IntPtr.Zero, 1, 0x80, IntPtr.Zero)) return h.IsInvalid ? Marshal.GetLastWin32Error() : 0; }
  110 |     string path = "\\\\?\\" + a[1]; byte[] d = new byte[592]; IntPtr f = FindFirstFileW(path, d); if (f == new IntPtr(-1)) { Console.WriteLine("nie ma"); return 0; } FindClose(f);
  111 |     One(path, ".", Text(d, 564, 14)); if ((BitConverter.ToUInt32(d, 0) & 0x410) == 0x10) Walk(path, "."); return 0;
  112 |   }
  113 | }`
  114 | 
  115 | function buildTool(): void {
  116 |   if (existsSync(TOOL)) return
  117 |   writeFileSync(`${ROOT}\\migawka.cs`, `\ufeff${SOURCE}`)
  118 |   const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/nowarn:0649,0169', `/out:${TOOL}`, `${ROOT}\\migawka.cs`])
  119 |   if (r.code !== 0) throw new Error(r.out)
  120 | }
  121 | function snap(path: string): string[] {
  122 |   const { out } = run(TOOL, ['snap', path])
  123 |   // Two equal errors would look like two equal files.
  124 |   if (/\| B.{1,2}D \d+/.test(out)) throw new Error(out)
  125 |   return out.trim().split(/\r?\n/)
  126 | }
  127 | 
  128 | /** The test helper with this place of the test, running, and an open pipe to it. */
  129 | async function ready(place = DRIVE): Promise<void> {
  130 |   rmSync(POINT, { force: true })
  131 |   rmSync(`${POINT}.here`, { force: true })
  132 |   const config = `${TEST.data}\\config.json`
  133 |   let changed = !pipe
  134 |   if (!service(TEST).exists || !existsSync(config) || (JSON.parse(readFileSync(config, 'utf8')) as { testRoot: string }).testRoot !== place) {
  135 |     pipe?.close()
  136 |     changed = true
  137 |     await stopService(TEST)
  138 |     const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', place, '--test-owner', owner.sid])
  139 |     if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  140 |   }
  141 |   await startService(TEST)
  142 |   if (changed || pipe.closed) pipe = await Pipe.open(TEST)
  143 | }
  144 | 
  145 | test.beforeAll(async () => {
  146 |   prepare()
  147 |   buildTool()
  148 |   owner = makeAccount('rs-wlasciciel')
  149 |   // His first sign-in makes his folder.
  150 |   psAs(owner, `Say 'jestem'`)
  151 |   attach(DISK, 'T', 'ntfs')
  152 |   run('fsutil.exe', ['8dot3name', 'set', 'T:', '0'])
  153 |   await ready()
  154 | })
  155 | 
  156 | test.afterAll(async () => {
  157 |   pipe?.close()
  158 |   mkdirSync('wyniki', { recursive: true })
  159 |   for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\${test.info().workerIndex}-${f}`)
  160 |   await stopService(TEST)
  161 |   // A failed test may have left things in the quarantine, and with them the helper would stay. Without its disk they are gone.
  162 |   detach(DISK)
  163 |   rmSync(`${PLACE}\\$RegulatedSpace.Quarantine Test`, { recursive: true, force: true })
  164 |   for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) run(exe(build, 'rs-setup'), ['remove'])
  165 | })
  166 | 
  167 | test.beforeEach(async () => {
  168 |   await ready()
  169 | })
  170 | 
  171 | // ------------------------------------------------------------------ the commands
  172 | 
  173 | interface Measured {
  174 |   path: string
  175 |   dir: boolean
  176 |   record: number
  177 |   seq: number
  178 |   bytes: number
  179 |   files: number
  180 |   stamp?: string
  181 |   newest?: number
  182 |   code?: string
  183 |   error?: string
  184 | }
  185 | 
  186 | const LONG = 5 * 60_000
  187 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  188 |   const r = await pipe.ask(cmd, args, LONG)
> 189 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
      |                                ^ Error: {"re":35,"ok":false,"code":"blad","error":"Pomocnik nie wykonał polecenia: No more data is available.\r\n"}
  190 |   return r
  191 | }
  192 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  193 | const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
  194 | /** And nothing in it may have changed since it was measured. */
  195 | const exact = (m: Measured): Record<string, unknown> => ({ ...wish(m), stamp: m.stamp })
  196 | 
  197 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  198 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  199 | }
  200 | /** Every one has to succeed: a test that removes the old place next would otherwise remove the thing itself. */
  201 | async function moved(items: Record<string, unknown>[]): Promise<PutResult[]> {
  202 |   const results = await putAs(items)
  203 |   expect(results.filter((r) => !r.id)).toEqual([])
  204 |   return results
  205 | }
  206 | /** Measured and moved. */
  207 | async function put(...paths: string[]): Promise<PutResult[]> {
  208 |   const items = await measure(...paths)
  209 |   expect(items.filter((i) => i.code)).toEqual([])
  210 |   return moved(items.map(exact))
  211 | }
  212 | /** The code of the refusal for a path nothing may be done with. */
  213 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  214 | /** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
  215 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  216 |   const [m] = await measure(path)
  217 |   const { ino } = lstatSync(path, { bigint: true })
  218 |   return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  219 | }
  220 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  221 | /** Everything has to come back. */
  222 | async function back(...ids: string[]): Promise<void> {
  223 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  224 | }
  225 | interface Page {
  226 |   items: QuarantineItem[]
  227 |   total: number
  228 |   version: string
  229 |   gaps: string[]
  230 | }
  231 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  232 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  233 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  234 | 
  235 | interface TicketLine {
  236 |   ticketId: string
  237 |   files: number
  238 |   bytes: number
  239 |   paths: string[]
  240 |   summary: string
  241 | }
  242 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  243 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  244 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  245 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  246 | 
  247 | /** One command of the service, sent by the agent on the ordinary account the helper works for. */
  248 | const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!
  249 | 
  250 | const ownerRestores = (...ids: string[]): RestoreResult[] => asOwner('q.restore', { ids }).results as RestoreResult[]
  251 | /** Where only an administrator may write, nothing goes without the consent of Windows. */
  252 | const needsConsent = (id: string): RestoreResult => ({ id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' })
  253 | /** The consent of Windows itself, as the window has it asked for. */
  254 | const consent = (t: { ticketId: string; summary: string }): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
  255 | const consentOf = (t: { ticketId: string }): string => `${TEST.data}\\tickets\\${t.ticketId}.allowed`
  256 | /** The same consent as if it had been given 11 minutes ago, signed as rs-admin signs it. */
  257 | function aged(t: { ticketId: string }): void {
  258 |   const given = JSON.parse(readFileSync(consentOf(t), 'utf8')) as { ticket: string }
  259 |   const body = JSON.stringify({ ticket: given.ticket.replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`) }).slice(0, -1)
  260 |   const key = Buffer.from(ps(`[BitConverter]::ToString((Get-ItemProperty 'HKLM:\\SOFTWARE\\RegulatedSpace Test\\Signature').Key).Replace('-', '')`).trim(), 'hex')
  261 |   expect(key).toHaveLength(32)
  262 |   writeFileSync(consentOf(t), `${body},"signature":"${createHmac('sha256', key).update(`zgoda\n${body}`).digest('hex')}"}\n`)
  263 | }
  264 | 
  265 | const ownerPuts = (items: Record<string, unknown>[]): PutResult[] => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[]
  266 | /** Things of an administrator, taken by the ordinary account with as many consents of Windows as it needs. */
  267 | async function taken(...paths: string[]): Promise<string[]> {
  268 |   const items = (await measure(...paths)).map(exact)
  269 |   expect(ownerPuts(items).map((r) => r.code)).toEqual(paths.map(() => 'uprawnienia'))
  270 |   const ids = new Map<string, string>()
  271 |   while (ids.size < items.length) {
  272 |     const before = ids.size
  273 |     const t = asOwner('q.allow', { items: items.filter((i) => !ids.has(i.path as string)), reason: 'Test', keep: [] }) as Line & TicketLine
  274 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  275 |     expect(consent(t)).toBe(0)
  276 |     const results = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  277 |     expect(results.filter((r) => r.error)).toEqual([])
  278 |     expect(results.map((r) => r.path)).toEqual(t.paths)
  279 |     for (const r of results) ids.set(r.path, r.id!)
  280 |     expect(ids.size).toBeGreaterThan(before)
  281 |   }
  282 |   return paths.map((p) => ids.get(p)!)
  283 | }
  284 | type Back = Line & { ticketId: string; ids: string[]; summary: string; files: number; bytes: number }
  285 | /** Asked for by the account and agreed to by Windows. */
  286 | function returned(id: string): RestoreResult {
  287 |   const t = asOwner('q.allowBack', { ids: [id] }) as Back
  288 |   if (!t.ok) return { id, code: t.code, error: t.error }
  289 |   expect(consent(t)).toBe(0)
```