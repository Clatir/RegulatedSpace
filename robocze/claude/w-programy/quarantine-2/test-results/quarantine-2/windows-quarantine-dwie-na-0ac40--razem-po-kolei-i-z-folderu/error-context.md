# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu
- Location: tests\windows\quarantine.spec.ts:1549:1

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
  255 | /** The same consent as if it had been given 11 minutes ago, signed as rs-admin signs it. */
  256 | function aged(t: { ticketId: string }): void {
  257 |   const given = JSON.parse(readFileSync(consentOf(t), 'utf8')) as { ticket: string }
  258 |   const body = JSON.stringify({ ticket: given.ticket.replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`) }).slice(0, -1)
  259 |   const key = Buffer.from(ps(`[BitConverter]::ToString((Get-ItemProperty 'HKLM:\\SOFTWARE\\RegulatedSpace Test\\Signature').Key).Replace('-', '')`).trim(), 'hex')
  260 |   expect(key).toHaveLength(32)
  261 |   writeFileSync(consentOf(t), `${body},"signature":"${createHmac('sha256', key).update(`zgoda\n${body}`).digest('hex')}"}\n`)
  262 | }
  263 | 
  264 | const ownerPuts = (items: Record<string, unknown>[]): PutResult[] => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[]
  265 | /** Things of an administrator, taken by the ordinary account with as many consents of Windows as it needs. */
  266 | async function taken(...paths: string[]): Promise<string[]> {
  267 |   const items = (await measure(...paths)).map(exact)
  268 |   expect(ownerPuts(items).map((r) => r.code)).toEqual(paths.map(() => 'uprawnienia'))
  269 |   const ids = new Map<string, string>()
  270 |   while (ids.size < items.length) {
  271 |     const before = ids.size
  272 |     const t = asOwner('q.allow', { items: items.filter((i) => !ids.has(i.path as string)), reason: 'Test', keep: [] }) as Line & TicketLine
  273 |     expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
  274 |     expect(consent(t)).toBe(0)
  275 |     const results = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
> 276 |     expect(results.filter((r) => r.error)).toEqual([])
      |                                            ^ Error: expect(received).toEqual(expected) // deep equality
  277 |     expect(results.map((r) => r.path)).toEqual(t.paths)
  278 |     for (const r of results) ids.set(r.path, r.id!)
  279 |     expect(ids.size).toBeGreaterThan(before)
  280 |   }
  281 |   return paths.map((p) => ids.get(p)!)
  282 | }
  283 | type Back = Line & { ticketId: string; ids: string[]; summary: string; files: number; bytes: number }
  284 | /** Asked for by the account and agreed to by Windows. */
  285 | function returned(id: string): RestoreResult {
  286 |   const t = asOwner('q.allowBack', { ids: [id] }) as Back
  287 |   if (!t.ok) return { id, code: t.code, error: t.error }
  288 |   expect(consent(t)).toBe(0)
  289 |   return (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
  290 | }
  291 | const TOUCHED = 'Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'
  292 | 
  293 | /** A fresh folder on the test disk. */
  294 | function fresh(name: string): string {
  295 |   const path = DRIVE + name
  296 |   rmSync(raw(path), { recursive: true, force: true })
  297 |   mkdirSync(path, { recursive: true })
  298 |   return path
  299 | }
  300 | function file(path: string, size: number | string = 5000): string {
  301 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  302 |   return path
  303 | }
  304 | /** The entries on the disk, also those the list does not show. */
  305 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  306 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  307 | /** The mark of one file as the service makes it, here without the service. */
  308 | const stampOf = (path: string): string => run(TOOL, ['stamp', path]).out.trim()
  309 | /** The log of changes Windows keeps of the test disk; what is not ended here ends with the test. */
  310 | function log(how: 'createjournal' | 'deletejournal'): void {
  311 |   const r = run('fsutil.exe', ['usn', how, ...(how === 'createjournal' ? ['m=8388608', 'a=1048576'] : ['/n']), 'T:'])
  312 |   if (r.code !== 0) throw new Error(r.out)
  313 | }
  314 | /** Works beside a command another account waits for: `work` (PowerShell of an administrator) as soon as the service stands at `point`. */
  315 | function meanwhile(point: string, work: string, ms = 8000): () => Promise<void> {
  316 |   writeFileSync(POINT, JSON.stringify({ pause: point, ms }))
  317 |   const helper = spawn('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; for ($i = 0; $i -lt 1200 -and -not (Test-Path -LiteralPath '${POINT}.here'); $i++) { Start-Sleep -Milliseconds 100 }; if ($i -eq 1200) { throw 'usługa nie stanęła' }; $item = @(Get-ChildItem -LiteralPath '${HOLD}' -Force)[0].FullName + '\\item'; ${work}; 'zrobione'`], { stdio: ['ignore', 'pipe', 'inherit'] })
  318 |   let said = ''
  319 |   helper.stdout!.on('data', (b) => (said += String(b)))
  320 |   const ended = new Promise<void>((go) => helper.once('exit', () => go()))
  321 |   return async () => {
  322 |     await ended
  323 |     rmSync(POINT, { force: true })
  324 |     rmSync(`${POINT}.here`, { force: true })
  325 |     expect(said).toContain('zrobione')
  326 |   }
  327 | }
  328 | /** Taken with one consent, with whatever happens on the way: the answers of the service. */
  329 | async function takenAs(paths: string[]): Promise<PutResult[]> {
  330 |   const t = asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  331 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, paths })
  332 |   expect(consent(t)).toBe(0)
  333 |   return asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  334 | }
  335 | 
  336 | // ------------------------------------------------------------------ there and back
  337 | 
  338 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  339 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  340 |   mkdirSync(top)
  341 |   file(`${top}\\zwykły plik.txt`)
  342 |   file(`${top}\\strumień.bin`)
  343 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  344 |   writeFileSync(`${top}:na folderze`, 'x')
  345 |   file(`${top}\\tylko do odczytu.txt`)
  346 |   file(`${top}\\ukryty.txt`)
  347 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  348 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  349 |   file(`${top}\\kropka na końcu.`)
  350 |   file(`${top}\\spacja na końcu `)
  351 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  352 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  353 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  354 |   let deep = top
  355 |   for (let i = 0; i < 12; i++) {
  356 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  357 |     mkdirSync(raw(deep))
  358 |   }
  359 |   expect(deep.length).toBeGreaterThan(400)
  360 |   file(`${deep}\\na dnie.txt`)
  361 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  362 |   ps(`
  363 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  364 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  365 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  366 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  367 |   const before = snap(top)
  368 |   expect(before.length).toBeGreaterThan(22)
  369 |   expect(before[0]).toMatch(/~1/)
  370 | 
  371 |   const [moved] = await put(top)
  372 |   expect(existsSync(top)).toBe(false)
  373 |   // The same things, down to their numbers in the file table: moved, not copied.
  374 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  375 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  376 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
```