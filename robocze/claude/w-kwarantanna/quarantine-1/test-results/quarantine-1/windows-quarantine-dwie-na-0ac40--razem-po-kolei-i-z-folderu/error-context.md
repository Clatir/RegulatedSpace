# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu
- Location: tests\windows\quarantine.spec.ts:1526:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 7

- Array []
+ Array [
+   Object {
+     "code": "zmienione",
+     "error": "Zawartość jest inna niż podczas skanu. Zeskanuj dysk jeszcze raz.",
+     "path": "T:\\Dwie nazwy\\Razem\\dłuższa nazwa folderu\\b.dll",
+   },
+ ]
```

# Test source

```ts
  182 |   await ready()
  183 | })
  184 | 
  185 | // ------------------------------------------------------------------ the commands
  186 | 
  187 | interface Measured {
  188 |   path: string
  189 |   dir: boolean
  190 |   record: number
  191 |   seq: number
  192 |   bytes: number
  193 |   files: number
  194 |   stamp?: string
  195 |   code?: string
  196 |   error?: string
  197 | }
  198 | 
  199 | const LONG = 5 * 60_000
  200 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  201 |   const r = await pipe.ask(cmd, args, LONG)
  202 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  203 |   return r
  204 | }
  205 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  206 | const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
  207 | /** And nothing in it may have changed since it was measured. */
  208 | const exact = (m: Measured): Record<string, unknown> => ({ ...wish(m), stamp: m.stamp })
  209 | 
  210 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  211 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  212 | }
  213 | /** Every one has to succeed: a test that removes the old place next would otherwise remove the thing itself. */
  214 | async function moved(items: Record<string, unknown>[]): Promise<PutResult[]> {
  215 |   const results = await putAs(items)
  216 |   expect(results.filter((r) => !r.id)).toEqual([])
  217 |   return results
  218 | }
  219 | /** Measured and moved. */
  220 | async function put(...paths: string[]): Promise<PutResult[]> {
  221 |   const items = await measure(...paths)
  222 |   expect(items.filter((i) => i.code)).toEqual([])
  223 |   return moved(items.map(exact))
  224 | }
  225 | /** The code of the refusal for a path nothing may be done with. */
  226 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  227 | /** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
  228 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  229 |   const [m] = await measure(path)
  230 |   const { ino } = lstatSync(path, { bigint: true })
  231 |   return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  232 | }
  233 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  234 | /** Everything has to come back. */
  235 | async function back(...ids: string[]): Promise<void> {
  236 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  237 | }
  238 | interface Page {
  239 |   items: QuarantineItem[]
  240 |   total: number
  241 |   version: string
  242 |   gaps: string[]
  243 | }
  244 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  245 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  246 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  247 | 
  248 | interface TicketLine {
  249 |   ticketId: string
  250 |   files: number
  251 |   bytes: number
  252 |   paths: string[]
  253 |   summary: string
  254 | }
  255 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  256 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  257 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  258 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  259 | 
  260 | /** One command of the service, sent by the agent on the ordinary account the helper works for. */
  261 | const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!
  262 | 
  263 | const ownerRestores = (...ids: string[]): RestoreResult[] => asOwner('q.restore', { ids }).results as RestoreResult[]
  264 | /** Where only an administrator may write, nothing goes without the consent of Windows. */
  265 | const needsConsent = (id: string): RestoreResult => ({ id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' })
  266 | /** The consent of Windows itself, as the window has it asked for. */
  267 | const consent = (t: { ticketId: string; summary: string }): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
  268 | const consentOf = (t: { ticketId: string }): string => `${TEST.data}\\tickets\\${t.ticketId}.allowed`
  269 | 
  270 | const ownerPuts = (items: Record<string, unknown>[]): PutResult[] => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[]
  271 | /** Things of an administrator, taken by the ordinary account with as many consents of Windows as it needs. */
  272 | async function taken(...paths: string[]): Promise<string[]> {
  273 |   const items = (await measure(...paths)).map(exact)
  274 |   expect(ownerPuts(items).map((r) => r.code)).toEqual(paths.map(() => 'uprawnienia'))
  275 |   const ids = new Map<string, string>()
  276 |   while (ids.size < items.length) {
  277 |     const before = ids.size
  278 |     const t = asOwner('q.allow', { items: items.filter((i) => !ids.has(i.path as string)), reason: 'Test', keep: [] }) as Line & TicketLine
  279 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  280 |     expect(consent(t)).toBe(0)
  281 |     const results = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
> 282 |     expect(results.filter((r) => r.error)).toEqual([])
      |                                            ^ Error: expect(received).toEqual(expected) // deep equality
  283 |     expect(results.map((r) => r.path)).toEqual(t.paths)
  284 |     for (const r of results) ids.set(r.path, r.id!)
  285 |     expect(ids.size).toBeGreaterThan(before)
  286 |   }
  287 |   return paths.map((p) => ids.get(p)!)
  288 | }
  289 | type Back = Line & { ticketId: string; ids: string[]; summary: string; files: number; bytes: number }
  290 | /** Asked for by the account and agreed to by Windows. */
  291 | function returned(id: string): RestoreResult {
  292 |   const t = asOwner('q.allowBack', { ids: [id] }) as Back
  293 |   if (!t.ok) return { id, code: t.code, error: t.error }
  294 |   expect(consent(t)).toBe(0)
  295 |   return (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  296 | }
  297 | const TOUCHED = 'Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  298 | 
  299 | /** A fresh folder on the test disk. */
  300 | function fresh(name: string): string {
  301 |   const path = DRIVE + name
  302 |   rmSync(raw(path), { recursive: true, force: true })
  303 |   mkdirSync(path, { recursive: true })
  304 |   return path
  305 | }
  306 | function file(path: string, size: number | string = 5000): string {
  307 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  308 |   return path
  309 | }
  310 | /** The entries on the disk, also those the list does not show. */
  311 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  312 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  313 | /** The mark of one file as the service makes it, here without the service. */
  314 | const stampOf = (path: string): string => run(TOOL, ['stamp', path]).out.trim()
  315 | /** The log of changes Windows keeps of the test disk; what is not ended here ends with the test. */
  316 | function log(how: 'createjournal' | 'deletejournal'): void {
  317 |   const r = run('fsutil.exe', ['usn', how, ...(how === 'createjournal' ? ['m=8388608', 'a=1048576'] : ['/n']), 'T:'])
  318 |   if (r.code !== 0) throw new Error(r.out)
  319 | }
  320 | /** Works beside a command another account waits for: `work` (PowerShell of an administrator) as soon as the service stands at `point`. */
  321 | function meanwhile(point: string, work: string, ms = 8000): () => Promise<void> {
  322 |   writeFileSync(POINT, JSON.stringify({ pause: point, ms }))
  323 |   const helper = spawn('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; for ($i = 0; $i -lt 1200 -and -not (Test-Path -LiteralPath '${POINT}.here'); $i++) { Start-Sleep -Milliseconds 100 }; if ($i -eq 1200) { throw 'usługa nie stanęła' }; $item = @(Get-ChildItem -LiteralPath '${HOLD}' -Force)[0].FullName + '\\item'; ${work}; 'zrobione'`], { stdio: ['ignore', 'pipe', 'inherit'] })
  324 |   let said = ''
  325 |   helper.stdout!.on('data', (b) => (said += String(b)))
  326 |   const ended = new Promise<void>((go) => helper.once('exit', () => go()))
  327 |   return async () => {
  328 |     await ended
  329 |     rmSync(POINT, { force: true })
  330 |     rmSync(`${POINT}.here`, { force: true })
  331 |     expect(said).toContain('zrobione')
  332 |   }
  333 | }
  334 | /** Taken with one consent, with whatever happens on the way: the answers of the service. */
  335 | async function takenAs(paths: string[]): Promise<PutResult[]> {
  336 |   const t = asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  337 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, paths })
  338 |   expect(consent(t)).toBe(0)
  339 |   return asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  340 | }
  341 | 
  342 | // ------------------------------------------------------------------ there and back
  343 | 
  344 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  345 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  346 |   mkdirSync(top)
  347 |   file(`${top}\\zwykły plik.txt`)
  348 |   file(`${top}\\strumień.bin`)
  349 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  350 |   writeFileSync(`${top}:na folderze`, 'x')
  351 |   file(`${top}\\tylko do odczytu.txt`)
  352 |   file(`${top}\\ukryty.txt`)
  353 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  354 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  355 |   file(`${top}\\kropka na końcu.`)
  356 |   file(`${top}\\spacja na końcu `)
  357 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  358 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  359 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  360 |   let deep = top
  361 |   for (let i = 0; i < 12; i++) {
  362 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  363 |     mkdirSync(raw(deep))
  364 |   }
  365 |   expect(deep.length).toBeGreaterThan(400)
  366 |   file(`${deep}\\na dnie.txt`)
  367 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  368 |   ps(`
  369 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  370 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  371 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  372 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  373 |   const before = snap(top)
  374 |   expect(before.length).toBeGreaterThan(22)
  375 |   expect(before[0]).toMatch(/~1/)
  376 | 
  377 |   const [moved] = await put(top)
  378 |   expect(existsSync(top)).toBe(false)
  379 |   // The same things, down to their numbers in the file table: moved, not copied.
  380 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  381 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  382 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
```