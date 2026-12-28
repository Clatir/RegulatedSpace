# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu
- Location: tests\windows\quarantine.spec.ts:1512:1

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
+     "path": "T:\\Dwie nazwy\\Razem\\dłuższa nazwa folderu\\b.dll",
+   },
+ ]
```

# Test source

```ts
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
  181 |   code?: string
  182 |   error?: string
  183 | }
  184 | 
  185 | const LONG = 5 * 60_000
  186 | async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  187 |   const r = await pipe.ask(cmd, args, LONG)
  188 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  189 |   return r
  190 | }
  191 | const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
  192 | const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
  193 | /** And nothing in it may have changed since it was measured. */
  194 | const exact = (m: Measured): Record<string, unknown> => ({ ...wish(m), stamp: m.stamp })
  195 | 
  196 | async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  197 |   return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
  198 | }
  199 | /** Every one has to succeed: a test that removes the old place next would otherwise remove the thing itself. */
  200 | async function moved(items: Record<string, unknown>[]): Promise<PutResult[]> {
  201 |   const results = await putAs(items)
  202 |   expect(results.filter((r) => !r.id)).toEqual([])
  203 |   return results
  204 | }
  205 | /** Measured and moved. */
  206 | async function put(...paths: string[]): Promise<PutResult[]> {
  207 |   const items = await measure(...paths)
  208 |   expect(items.filter((i) => i.code)).toEqual([])
  209 |   return moved(items.map(exact))
  210 | }
  211 | /** The code of the refusal for a path nothing may be done with. */
  212 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  213 | /** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
  214 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  215 |   const [m] = await measure(path)
  216 |   const { ino } = lstatSync(path, { bigint: true })
  217 |   return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  218 | }
  219 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  220 | /** Everything has to come back. */
  221 | async function back(...ids: string[]): Promise<void> {
  222 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  223 | }
  224 | interface Page {
  225 |   items: QuarantineItem[]
  226 |   total: number
  227 |   version: string
  228 |   gaps: string[]
  229 | }
  230 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  231 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  232 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  233 | 
  234 | interface TicketLine {
  235 |   ticketId: string
  236 |   files: number
  237 |   bytes: number
  238 |   paths: string[]
  239 |   summary: string
  240 | }
  241 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  242 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  243 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  244 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  245 | 
  246 | /** One command of the service, sent by the agent on the ordinary account the helper works for. */
  247 | const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!
  248 | 
  249 | const ownerRestores = (...ids: string[]): RestoreResult[] => asOwner('q.restore', { ids }).results as RestoreResult[]
  250 | /** Where only an administrator may write, nothing goes without the consent of Windows. */
  251 | const needsConsent = (id: string): RestoreResult => ({ id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' })
  252 | /** The consent of Windows itself, as the window has it asked for. */
  253 | const consent = (t: { ticketId: string; summary: string }): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
  254 | const consentOf = (t: { ticketId: string }): string => `${TEST.data}\\tickets\\${t.ticketId}.allowed`
  255 | 
  256 | const ownerPuts = (items: Record<string, unknown>[]): PutResult[] => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[]
  257 | /** Things of an administrator, taken by the ordinary account with as many consents of Windows as it needs. */
  258 | async function taken(...paths: string[]): Promise<string[]> {
  259 |   const items = (await measure(...paths)).map(exact)
  260 |   expect(ownerPuts(items).map((r) => r.code)).toEqual(paths.map(() => 'uprawnienia'))
  261 |   const ids = new Map<string, string>()
  262 |   while (ids.size < items.length) {
  263 |     const before = ids.size
  264 |     const t = asOwner('q.allow', { items: items.filter((i) => !ids.has(i.path as string)), reason: 'Test', keep: [] }) as Line & TicketLine
  265 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  266 |     expect(consent(t)).toBe(0)
  267 |     const results = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
> 268 |     expect(results.filter((r) => r.error)).toEqual([])
      |                                            ^ Error: expect(received).toEqual(expected) // deep equality
  269 |     expect(results.map((r) => r.path)).toEqual(t.paths)
  270 |     for (const r of results) ids.set(r.path, r.id!)
  271 |     expect(ids.size).toBeGreaterThan(before)
  272 |   }
  273 |   return paths.map((p) => ids.get(p)!)
  274 | }
  275 | type Back = Line & { ticketId: string; ids: string[]; summary: string; files: number; bytes: number }
  276 | /** Asked for by the account and agreed to by Windows. */
  277 | function returned(id: string): RestoreResult {
  278 |   const t = asOwner('q.allowBack', { ids: [id] }) as Back
  279 |   if (!t.ok) return { id, code: t.code, error: t.error }
  280 |   expect(consent(t)).toBe(0)
  281 |   return (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  282 | }
  283 | const TOUCHED = 'Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  284 | 
  285 | /** A fresh folder on the test disk. */
  286 | function fresh(name: string): string {
  287 |   const path = DRIVE + name
  288 |   rmSync(raw(path), { recursive: true, force: true })
  289 |   mkdirSync(path, { recursive: true })
  290 |   return path
  291 | }
  292 | function file(path: string, size: number | string = 5000): string {
  293 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  294 |   return path
  295 | }
  296 | /** The entries on the disk, also those the list does not show. */
  297 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  298 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  299 | /** The mark of one file as the service makes it, here without the service. */
  300 | const stampOf = (path: string): string => run(TOOL, ['stamp', path]).out.trim()
  301 | /** The log of changes Windows keeps of the test disk; what is not ended here ends with the test. */
  302 | function log(how: 'createjournal' | 'deletejournal'): void {
  303 |   const r = run('fsutil.exe', ['usn', how, ...(how === 'createjournal' ? ['m=8388608', 'a=1048576'] : ['/n']), 'T:'])
  304 |   if (r.code !== 0) throw new Error(r.out)
  305 | }
  306 | /** Works beside a command another account waits for: `work` (PowerShell of an administrator) as soon as the service stands at `point`. */
  307 | function meanwhile(point: string, work: string, ms = 8000): () => Promise<void> {
  308 |   writeFileSync(POINT, JSON.stringify({ pause: point, ms }))
  309 |   const helper = spawn('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; for ($i = 0; $i -lt 1200 -and -not (Test-Path -LiteralPath '${POINT}.here'); $i++) { Start-Sleep -Milliseconds 100 }; if ($i -eq 1200) { throw 'usługa nie stanęła' }; $item = @(Get-ChildItem -LiteralPath '${HOLD}' -Force)[0].FullName + '\\item'; ${work}; 'zrobione'`], { stdio: ['ignore', 'pipe', 'inherit'] })
  310 |   let said = ''
  311 |   helper.stdout!.on('data', (b) => (said += String(b)))
  312 |   const ended = new Promise<void>((go) => helper.once('exit', () => go()))
  313 |   return async () => {
  314 |     await ended
  315 |     rmSync(POINT, { force: true })
  316 |     rmSync(`${POINT}.here`, { force: true })
  317 |     expect(said).toContain('zrobione')
  318 |   }
  319 | }
  320 | /** Taken with one consent, with whatever happens on the way: the answers of the service. */
  321 | async function takenAs(paths: string[]): Promise<PutResult[]> {
  322 |   const t = asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  323 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, paths })
  324 |   expect(consent(t)).toBe(0)
  325 |   return asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  326 | }
  327 | 
  328 | // ------------------------------------------------------------------ there and back
  329 | 
  330 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  331 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  332 |   mkdirSync(top)
  333 |   file(`${top}\\zwykły plik.txt`)
  334 |   file(`${top}\\strumień.bin`)
  335 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  336 |   writeFileSync(`${top}:na folderze`, 'x')
  337 |   file(`${top}\\tylko do odczytu.txt`)
  338 |   file(`${top}\\ukryty.txt`)
  339 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  340 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  341 |   file(`${top}\\kropka na końcu.`)
  342 |   file(`${top}\\spacja na końcu `)
  343 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  344 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  345 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  346 |   let deep = top
  347 |   for (let i = 0; i < 12; i++) {
  348 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  349 |     mkdirSync(raw(deep))
  350 |   }
  351 |   expect(deep.length).toBeGreaterThan(400)
  352 |   file(`${deep}\\na dnie.txt`)
  353 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  354 |   ps(`
  355 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  356 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  357 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  358 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  359 |   const before = snap(top)
  360 |   expect(before.length).toBeGreaterThan(22)
  361 |   expect(before[0]).toMatch(/~1/)
  362 | 
  363 |   const [moved] = await put(top)
  364 |   expect(existsSync(top)).toBe(false)
  365 |   // The same things, down to their numbers in the file table: moved, not copied.
  366 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  367 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  368 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
```