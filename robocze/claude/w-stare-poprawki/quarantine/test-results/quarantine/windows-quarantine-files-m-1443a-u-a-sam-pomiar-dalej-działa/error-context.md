# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> files.measure przed przeniesieniem: folder programu znanego tylko z ikony jest odrzucany od razu, a sam pomiar dalej działa
- Location: tests\windows\quarantine.spec.ts:720:1

# Error details

```
Error: ENOENT: no such file or directory, open 'T:\Program z ikoną\Edytor\edytor.exe'
```

# Test source

```ts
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
  180 | /** Every one has to succeed: a test that removes the old place next would otherwise remove the thing itself. */
  181 | async function moved(items: Record<string, unknown>[]): Promise<PutResult[]> {
  182 |   const results = await putAs(items)
  183 |   expect(results.filter((r) => !r.id)).toEqual([])
  184 |   return results
  185 | }
  186 | /** Measured and moved. */
  187 | async function put(...paths: string[]): Promise<PutResult[]> {
  188 |   const items = await measure(...paths)
  189 |   expect(items.filter((i) => i.code)).toEqual([])
  190 |   return moved(items.map(exact))
  191 | }
  192 | /** The code of the refusal for a path nothing may be done with. */
  193 | const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
  194 | /** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
  195 | const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  196 |   const [m] = await measure(path)
  197 |   const { ino } = lstatSync(path, { bigint: true })
  198 |   return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
  199 | }
  200 | const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
  201 | /** Everything has to come back. */
  202 | async function back(...ids: string[]): Promise<void> {
  203 |   expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
  204 | }
  205 | interface Page {
  206 |   items: QuarantineItem[]
  207 |   total: number
  208 |   version: string
  209 |   gaps: string[]
  210 | }
  211 | const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
  212 | const list = async (): Promise<QuarantineItem[]> => (await page()).items
  213 | const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]
  214 | 
  215 | interface TicketLine {
  216 |   ticketId: string
  217 |   files: number
  218 |   bytes: number
  219 |   paths: string[]
  220 |   summary: string
  221 | }
  222 | const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
  223 | const ADMIN = `${TEST.programs}\\rs-admin.exe`
  224 | const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
  225 | const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code
  226 | 
  227 | /** A fresh folder on the test disk. */
  228 | function fresh(name: string): string {
  229 |   const path = DRIVE + name
  230 |   rmSync(raw(path), { recursive: true, force: true })
  231 |   mkdirSync(path, { recursive: true })
  232 |   return path
  233 | }
  234 | function file(path: string, size: number | string = 5000): string {
> 235 |   writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
      |   ^ Error: ENOENT: no such file or directory, open 'T:\Program z ikoną\Edytor\edytor.exe'
  236 |   return path
  237 | }
  238 | /** The entries on the disk, also those the list does not show. */
  239 | const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
  240 | const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
  241 | 
  242 | // ------------------------------------------------------------------ there and back
  243 | 
  244 | test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  245 |   const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  246 |   mkdirSync(top)
  247 |   file(`${top}\\zwykły plik.txt`)
  248 |   file(`${top}\\strumień.bin`)
  249 |   writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  250 |   writeFileSync(`${top}:na folderze`, 'x')
  251 |   file(`${top}\\tylko do odczytu.txt`)
  252 |   file(`${top}\\ukryty.txt`)
  253 |   run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  254 |   run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  255 |   file(`${top}\\kropka na końcu.`)
  256 |   file(`${top}\\spacja na końcu `)
  257 |   mkdirSync(raw(`${top}\\folder z kropką.`))
  258 |   file(`${top}\\folder z kropką.\\w środku.txt`)
  259 |   expect(run(TOOL, ['half', top]).code).toBe(0)
  260 |   let deep = top
  261 |   for (let i = 0; i < 12; i++) {
  262 |     deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
  263 |     mkdirSync(raw(deep))
  264 |   }
  265 |   expect(deep.length).toBeGreaterThan(400)
  266 |   file(`${deep}\\na dnie.txt`)
  267 |   linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  268 |   ps(`
  269 |     icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
  270 |     icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
  271 |     icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
  272 |     $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  273 |   const before = snap(top)
  274 |   expect(before.length).toBeGreaterThan(22)
  275 |   expect(before[0]).toMatch(/~1/)
  276 | 
  277 |   const [moved] = await put(top)
  278 |   expect(existsSync(top)).toBe(false)
  279 |   // The same things, down to their numbers in the file table: moved, not copied.
  280 |   expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  281 |   expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  282 |   expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  283 |   expect(snap(top)).toEqual(before)
  284 |   expect(await list()).toEqual([])
  285 |   expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
  286 | })
  287 | 
  288 | test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  289 |   const dir = fresh('Pliki')
  290 |   const path = file(`${dir}\\Raport o długiej nazwie.docx`, 30_000)
  291 |   writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  292 |   ps(`$i = Get-Item -LiteralPath '${path}'; $i.LastWriteTime = '2012-03-04 05:06:07'; $i.Attributes = 'ReadOnly'; icacls '${path}' /inheritance:r /grant '*${owner.sid}:RX' | Out-Null`)
  293 |   const before = snap(path)
  294 |   expect(before[0]).toMatch(/RAPORT~1/)
  295 |   const [moved] = await put(path)
  296 |   expect(moved!.shared).toBeUndefined()
  297 |   expect((await restore(moved!.id!))[0]!.path).toBe(path)
  298 |   expect(snap(path)).toEqual(before)
  299 | 
  300 |   const other = `${dir}\\x`
  301 |   linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
  302 |   // The shorter path is the main one: this name has no size of its own.
  303 |   expect((await measure(`${dir}\\dłuższa nazwa`, other)).map((m) => [m.files, m.bytes > 0])).toEqual([[0, false], [1, true]])
  304 |   const [half] = await put(other)
  305 |   expect(half!.shared).toBe(true)
  306 |   expect(statSync(`${dir}\\dłuższa nazwa`).size).toBe(30_000)
  307 |   await back(half!.id!)
  308 |   expect(statSync(other).nlink).toBe(2)
  309 | })
  310 | 
  311 | test('przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami', async () => {
  312 |   const dir = fresh('Powroty')
  313 |   const [a, b] = await put(file(`${dir}\\raport.txt`, 'stary'), file(`${dir}\\bez końcówki`, 'stary'))
  314 |   file(`${dir}\\raport.txt`, 'nowy')
  315 |   file(`${dir}\\raport (przywrócone).txt`, 'też nowy')
  316 |   file(`${dir}\\bez końcówki`, 'nowy')
  317 |   expect((await restore(a!.id!, b!.id!)).map((r) => r.path)).toEqual([`${dir}\\raport (przywrócone 2).txt`, `${dir}\\bez końcówki (przywrócone)`])
  318 |   expect(readFileSync(`${dir}\\raport.txt`, 'utf8')).toBe('nowy')
  319 |   expect(readFileSync(`${dir}\\raport (przywrócone).txt`, 'utf8')).toBe('też nowy')
  320 |   expect(readFileSync(`${dir}\\raport (przywrócone 2).txt`, 'utf8')).toBe('stary')
  321 |   expect(readFileSync(`${dir}\\bez końcówki (przywrócone)`, 'utf8')).toBe('stary')
  322 | 
  323 |   mkdirSync(`${dir}\\Zniknie\\Środek`, { recursive: true })
  324 |   ps(`icacls '${dir}\\Zniknie' /setowner '*${owner.sid}' | Out-Null; icacls '${dir}\\Zniknie' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null; icacls '${dir}\\Zniknie\\Środek' /inheritance:r /grant '*${owner.sid}:(OI)(CI)F' '*S-1-5-32-544:F' | Out-Null`)
  325 |   const deep = file(`${dir}\\Zniknie\\Środek\\plik.txt`, 'treść')
  326 |   const rights = [sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]
  327 |   const [c] = await put(deep)
  328 |   rmSync(`${dir}\\Zniknie`, { recursive: true })
  329 |   expect((await restore(c!.id!))[0]!.path).toBe(deep)
  330 |   expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
  331 | })
  332 | 
  333 | test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  334 |   const dir = fresh('Otwarte')
  335 |   mkdirSync(`${dir}\\Folder`)
```