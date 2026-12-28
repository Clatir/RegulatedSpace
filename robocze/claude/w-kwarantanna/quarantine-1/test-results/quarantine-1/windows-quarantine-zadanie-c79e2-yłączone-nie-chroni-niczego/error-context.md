# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego
- Location: tests\windows\quarantine.spec.ts:1405:1

# Error details

```
Error: Kopie

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": StringMatching /zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/,
+   "error": "Stąd działa zaplanowane zadanie „Kopia testowa”.",
  }
```

```
Error: Kopie\kopia.cmd

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": StringMatching /zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/,
+   "error": "Stąd działa zaplanowane zadanie „Kopia testowa”.",
  }
```

```
Error: Start

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": StringMatching /zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/,
+   "error": "Stąd działa zaplanowane zadanie „Nocne testowe”.",
  }
```

```
Error: Start\nocne.cmd

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "code": "odmowa",
-   "error": StringMatching /zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/,
+   "error": "To część programu z zaplanowanym zadaniem „Nocne testowe”.",
  }
```

```
Error: Skrypty

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
-   "code": "odmowa",
-   "error": StringMatching /zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/,
+   "id": "539a283ae39e4e40b67a39ab6c4ff620",
+   "path": "T:\\Kopie i zadania\\Skrypty",
  }
```

```
Error: ENOENT: no such file or directory, lstat 'T:\Kopie i zadania\Skrypty\kopia.pyw'
```

# Test source

```ts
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
  165 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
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
> 193 |   const { ino } = lstatSync(path, { bigint: true })
      |                   ^ Error: ENOENT: no such file or directory, lstat 'T:\Kopie i zadania\Skrypty\kopia.pyw'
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
  223 | /** One command of the service, sent by the agent on the ordinary account the helper works for. */
  224 | const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!
  225 | 
  226 | const ownerRestores = (...ids: string[]): RestoreResult[] => asOwner('q.restore', { ids }).results as RestoreResult[]
  227 | /** Where only an administrator may write, nothing goes without the consent of Windows. */
  228 | const needsConsent = (id: string): RestoreResult => ({ id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' })
  229 | /** The consent of Windows itself, as the window has it asked for. */
  230 | const consent = (t: { ticketId: string; summary: string }): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
  231 | const consentOf = (t: { ticketId: string }): string => `${TEST.data}\\tickets\\${t.ticketId}.allowed`
  232 | 
  233 | /** A fresh folder on the test disk. */
  234 | function fresh(name: string): string {
  235 |   const path = DRIVE + name
  236 |   rmSync(raw(path), { recursive: true, force: true })
  237 |   mkdirSync(path, { recursive: true })
  238 |   return path
  239 | }
  240 | function file(path: string, size: number | string = 5000): string {
  241 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  242 |   return path
  243 | }
  244 | /** The entries on the disk, also those the list does not show. */
  245 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  246 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  247 | 
  248 | // ------------------------------------------------------------------ there and back
  249 | 
  250 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  251 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  252 |   mkdirSync(top)
  253 |   file(`${top}\\zwykły plik.txt`)
  254 |   file(`${top}\\strumień.bin`)
  255 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  256 |   writeFileSync(`${top}:na folderze`, 'x')
  257 |   file(`${top}\\tylko do odczytu.txt`)
  258 |   file(`${top}\\ukryty.txt`)
  259 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  260 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  261 |   file(`${top}\\kropka na końcu.`)
  262 |   file(`${top}\\spacja na końcu `)
  263 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  264 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  265 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  266 |   let deep = top
  267 |   for (let i = 0; i < 12; i++) {
  268 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  269 |     mkdirSync(raw(deep))
  270 |   }
  271 |   expect(deep.length).toBeGreaterThan(400)
  272 |   file(`${deep}\\na dnie.txt`)
  273 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  274 |   ps(`
  275 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  276 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  277 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  278 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  279 |   const before = snap(top)
  280 |   expect(before.length).toBeGreaterThan(22)
  281 |   expect(before[0]).toMatch(/~1/)
  282 | 
  283 |   const [moved] = await put(top)
  284 |   expect(existsSync(top)).toBe(false)
  285 |   // The same things, down to their numbers in the file table: moved, not copied.
  286 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  287 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  288 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  289 |   expect(snap(top)).toEqual(before)
  290 |   expect(await list()).toEqual([])
  291 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  292 | })
  293 | 
```