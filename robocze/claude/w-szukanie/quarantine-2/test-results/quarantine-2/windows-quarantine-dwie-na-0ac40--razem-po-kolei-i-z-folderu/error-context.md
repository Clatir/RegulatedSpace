# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu
- Location: tests\windows\quarantine.spec.ts:1566:1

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
  189 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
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
> 277 |     expect(results.filter((r) => r.error)).toEqual([])
      |                                            ^ Error: expect(received).toEqual(expected) // deep equality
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
  290 |   return (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  291 | }
  292 | const TOUCHED = 'Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  293 | 
  294 | /** A fresh folder on the test disk. */
  295 | function fresh(name: string): string {
  296 |   const path = DRIVE + name
  297 |   rmSync(raw(path), { recursive: true, force: true })
  298 |   mkdirSync(path, { recursive: true })
  299 |   return path
  300 | }
  301 | function file(path: string, size: number | string = 5000): string {
  302 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  303 |   return path
  304 | }
  305 | /** The entries on the disk, also those the list does not show. */
  306 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  307 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  308 | /** The mark of one file as the service makes it, here without the service. */
  309 | const stampOf = (path: string): string => run(TOOL, ['stamp', path]).out.trim()
  310 | /** The log of changes Windows keeps of the test disk; what is not ended here ends with the test. */
  311 | function log(how: 'createjournal' | 'deletejournal'): void {
  312 |   const r = run('fsutil.exe', ['usn', how, ...(how === 'createjournal' ? ['m=8388608', 'a=1048576'] : ['/n']), 'T:'])
  313 |   if (r.code !== 0) throw new Error(r.out)
  314 | }
  315 | /** Works beside a command another account waits for: `work` (PowerShell of an administrator) as soon as the service stands at `point`. */
  316 | function meanwhile(point: string, work: string, ms = 8000): () => Promise<void> {
  317 |   writeFileSync(POINT, JSON.stringify({ pause: point, ms }))
  318 |   const helper = spawn('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; for ($i = 0; $i -lt 1200 -and -not (Test-Path -LiteralPath '${POINT}.here'); $i++) { Start-Sleep -Milliseconds 100 }; if ($i -eq 1200) { throw 'usługa nie stanęła' }; $item = @(Get-ChildItem -LiteralPath '${HOLD}' -Force)[0].FullName + '\\item'; ${work}; 'zrobione'`], { stdio: ['ignore', 'pipe', 'inherit'] })
  319 |   let said = ''
  320 |   helper.stdout!.on('data', (b) => (said += String(b)))
  321 |   const ended = new Promise<void>((go) => helper.once('exit', () => go()))
  322 |   return async () => {
  323 |     await ended
  324 |     rmSync(POINT, { force: true })
  325 |     rmSync(`${POINT}.here`, { force: true })
  326 |     expect(said).toContain('zrobione')
  327 |   }
  328 | }
  329 | /** Taken with one consent, with whatever happens on the way: the answers of the service. */
  330 | async function takenAs(paths: string[]): Promise<PutResult[]> {
  331 |   const t = asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  332 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, paths })
  333 |   expect(consent(t)).toBe(0)
  334 |   return asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  335 | }
  336 | 
  337 | // ------------------------------------------------------------------ there and back
  338 | 
  339 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  340 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  341 |   mkdirSync(top)
  342 |   file(`${top}\\zwykły plik.txt`)
  343 |   file(`${top}\\strumień.bin`)
  344 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  345 |   writeFileSync(`${top}:na folderze`, 'x')
  346 |   file(`${top}\\tylko do odczytu.txt`)
  347 |   file(`${top}\\ukryty.txt`)
  348 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  349 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  350 |   file(`${top}\\kropka na końcu.`)
  351 |   file(`${top}\\spacja na końcu `)
  352 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  353 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  354 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  355 |   let deep = top
  356 |   for (let i = 0; i < 12; i++) {
  357 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  358 |     mkdirSync(raw(deep))
  359 |   }
  360 |   expect(deep.length).toBeGreaterThan(400)
  361 |   file(`${deep}\\na dnie.txt`)
  362 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  363 |   ps(`
  364 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  365 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  366 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  367 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  368 |   const before = snap(top)
  369 |   expect(before.length).toBeGreaterThan(22)
  370 |   expect(before[0]).toMatch(/~1/)
  371 | 
  372 |   const [moved] = await put(top)
  373 |   expect(existsSync(top)).toBe(false)
  374 |   // The same things, down to their numbers in the file table: moved, not copied.
  375 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  376 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  377 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
```