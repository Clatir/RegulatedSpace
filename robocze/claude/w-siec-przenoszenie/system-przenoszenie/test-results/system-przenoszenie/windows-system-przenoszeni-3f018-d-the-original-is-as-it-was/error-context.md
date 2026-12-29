# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: to a server, from it and between two the copy is the same, and the original is as it was
- Location: tests\windows\system-przenoszenie-siec.spec.ts:191:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 4
+ Received  + 1

  Object {
-   "path": "C:\\rs-test\\przenoszenie-siec\\dysk\\Wszystko",
-   "shared": false,
-   "to": "O:\\Na dysk",
-   "type": "move.done",
+   "type": "move.failed",
  }
```

# Test source

```ts
  107 |   }
  108 |   freeze(): void {
  109 |     this.quiet = true
  110 |     for (const s of this.all) s.pause()
  111 |   }
  112 |   thaw(): void {
  113 |     this.quiet = false
  114 |     for (const s of this.all) s.resume()
  115 |   }
  116 |   close(): void {
  117 |     this.server.close()
  118 |     for (const s of this.all) s.destroy()
  119 |   }
  120 | }
  121 | 
  122 | test.beforeAll(async () => {
  123 |   prepare()
  124 |   if (!existsSync(PROBA)) {
  125 |     const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  126 |     if (csc.code !== 0) throw new Error(csc.out)
  127 |   }
  128 |   console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out)
  129 |   disk(VHD, 'ntfs', DISK[0]!)
  130 |   for (const d of [HERE, NEAR, FAR, LOCAL]) mkdirSync(d, { recursive: true })
  131 |   share('rs-near', NEAR)
  132 |   share('rs-far', FAR)
  133 |   await letter('N:', '\\\\localhost\\rs-near')
  134 |   await letter('O:', '\\\\localhost\\rs-far')
  135 | })
  136 | 
  137 | // ------------------------------------------------------------------ the agent
  138 | 
  139 | let agent: Agent
  140 | async function fresh(): Promise<Agent> {
  141 |   agent = Agent.open('helper-test')
  142 |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  143 |   return agent
  144 | }
  145 | test.afterEach(async () => agent?.close())
  146 | 
  147 | const rootOf = (path: string): string => (path.startsWith('\\\\') ? path.split('\\').slice(0, 4).join('\\') : path.startsWith('C:') ? BASE : path.slice(0, 3))
  148 | const limits = (path: string, to: string, pause?: string): object => ({ from: rootOf(path), to: rootOf(to), pause })
  149 | const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
  150 | 
  151 | interface Pause {
  152 |   at: 'checked' | 'copied' | 'compared' | 'ready' | 'named'
  153 |   then: (moveId: string) => unknown
  154 | }
  155 | async function move(path: string, to: string, pause?: Pause): Promise<Line> {
  156 |   const started = await agent.ask('move.start', { path, to, test: limits(path, to, pause?.at) }, 180_000)
  157 |   if (!started.ok) return started
  158 |   if (pause) {
  159 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 180_000)
  160 |     await pause.then(String(started.moveId))
  161 |     // Calling it off ends the pause too.
  162 |     await agent.ask('move.test.go')
  163 |   }
  164 |   return agent.until((l) => l.moveId === started.moveId && ended(l), 400_000)
  165 | }
  166 | const check = (path: string, to: string): Promise<Line> => agent.ask('move.check', { path, to, test: limits(path, to) })
  167 | const notes = async (path: string, to: string): Promise<string[]> => {
  168 |   const r = await check(path, to)
  169 |   expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
  170 |   const all = r.notes as string[]
  171 |   // The window lists them keyed by the sentence itself (MoveDialog.tsx).
  172 |   expect(new Set(all).size, all.join('\n')).toBe(all.length)
  173 |   return all
  174 | }
  175 | const left = async (): Promise<string[]> => {
  176 |   const r = await agent.ask('move.left')
  177 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  178 |   return (r.items as { path: string }[]).map((i) => i.path)
  179 | }
  180 | /** Copies without a name and folders of a trial, behind the server and on the disk here. */
  181 | const leftovers = (folder: string): string[] => readdirSync(folder).filter((n) => n.startsWith('~RegulatedSpace'))
  182 | const wipe = (path: string): void => {
  183 |   const shut = `${path}\\Tylko odczyt`
  184 |   if (existsSync(shut)) ps(`icacls '${shut}' /reset /T /Q | Out-Null`)
  185 |   // A name the server still holds for a moment after the last handle is closed.
  186 |   rmSync(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
  187 | }
  188 | 
  189 | // ------------------------------------------------------------------ the tests
  190 | 
  191 | test('network: to a server, from it and between two the copy is the same, and the original is as it was', async () => {
  192 |   const [mine, theirs] = [tree(`${HERE}\\Wszystko`, 40), tree(`${NEAR}\\Wszystko`, 40)]
  193 |   await fresh()
  194 |   for (const [what, path, to, original, copy] of [
  195 |     ['na dysk sieciowy', mine, 'O:\\Na dysk', mine, `${FAR}\\Na dysk`],
  196 |     ['na adres', mine, '\\\\localhost\\rs-far\\Na adres', mine, `${FAR}\\Na adres`],
  197 |     ['z dysku sieciowego', 'N:\\Wszystko', `${LOCAL}\\Z sieci`, theirs, `${LOCAL}\\Z sieci`],
  198 |     ['między serwerami', 'N:\\Wszystko', 'O:\\Między', theirs, `${FAR}\\Między`]
  199 |   ] as const)
  200 |     await test.step(what, async () => {
  201 |       const before = exact(original)
  202 |       const from = Date.now()
  203 |       const at = agent.lines.length
  204 |       const end = await move(path, to)
  205 |       console.log(`${what}: ${Date.now() - from} ms`, JSON.stringify(end))
  206 |       // The window takes the original to the quarantine by this path, with the numbers it had from files.measure.
> 207 |       expect(end).toMatchObject({ type: 'move.done', path, to, shared: false, ...(path.startsWith('N:') && { record: 0, seq: 0 }) })
      |                   ^ Error: expect(received).toMatchObject(expected)
  208 |       same(picture(copy, copy.startsWith(FAR)), picture(original, copy.startsWith(FAR)), `${what}: kopia różni się od oryginału`)
  209 |       untouched(original, before, what)
  210 |       for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  211 |       expect(new Set(agent.lines.slice(at).filter((l) => l.type === 'move.progress').map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  212 |       expect(await left()).toEqual([])
  213 |       wipe(copy)
  214 |     })
  215 | })
  216 | 
  217 | test('network: one file, and a file whose other name stays behind', async () => {
  218 |   await fresh()
  219 |   const file = `${NEAR}\\jeden.bin`
  220 |   writeFileSync(file, Buffer.alloc(3_000_001, 7))
  221 |   const before = exact(file)
  222 |   expect(await move('N:\\jeden.bin', 'O:\\pod nową nazwą.bin')).toMatchObject({ type: 'move.done', files: 1, shared: false, record: 0, seq: 0 })
  223 |   same(picture(`${FAR}\\pod nową nazwą.bin`, true), picture(file, true), 'kopia pliku')
  224 |   untouched(file, before, 'plik')
  225 |   linkSync(file, `${NEAR}\\ten sam plik.bin`)
  226 |   const end = (await move('N:\\jeden.bin', `${LOCAL}\\jeden.bin`)) as unknown as MoveDone
  227 |   expect(end).toMatchObject({ type: 'move.done', shared: true })
  228 |   for (const f of [`${FAR}\\pod nową nazwą.bin`, `${LOCAL}\\jeden.bin`, `${NEAR}\\ten sam plik.bin`]) rmSync(f)
  229 | })
  230 | 
  231 | test('network: before the start the window hears what the server decides, and the trial leaves nothing', async () => {
  232 |   tree(`${HERE}\\Mały`, 8)
  233 |   tree(`${NEAR}\\Mały`, 8)
  234 |   await fresh()
  235 |   const from = Date.now()
  236 |   const far = await notes(`${HERE}\\Mały`, 'O:\\Mały')
  237 |   console.log(`${Date.now() - from} ms`, far)
  238 |   expect(far).toContainEqual(expect.stringContaining('decyduje serwer'))
  239 |   expect(far.join(' '), 'serwer Windowsa przechowuje strumienie, daty i oznaczenia').not.toMatch(/strumieni|daty|oznaczeń/)
  240 |   expect(await notes('N:\\Mały', `${LOCAL}\\Mały`)).toEqual([expect.stringContaining('prawa dostępu nowego folderu')])
  241 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  242 |   for (const [path, to, code, why] of [
  243 |     [`${HERE}\\Mały`, 'O:\\nie ma\\x', 'brak', 'Nie ma takiego'],
  244 |     ['N:\\nie ma', `${LOCAL}\\x`, 'brak', 'Nie ma takiego'],
  245 |     [`${HERE}\\Mały`, 'O:\\nul', 'odmowa', 'zastrzeżona'],
  246 |     ['N:\\', `${LOCAL}\\x`, 'odmowa', 'cały dysk sieciowy']
  247 |   ] as const) {
  248 |     const r = await check(path, to)
  249 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code })
  250 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  251 |   }
  252 |   mkdirSync(`${FAR}\\zajęte`, { recursive: true })
  253 |   expect(await move(`${HERE}\\Mały`, 'O:\\zajęte')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('niczego nie nadpisuje') })
  254 |   rmSync(`${FAR}\\zajęte`, { recursive: true })
  255 | })
  256 | 
  257 | test('network: what must not move is refused before anything is written', async () => {
  258 |   await fresh()
  259 |   const make = (name: string, script = ''): string => {
  260 |     const p = `${NEAR}\\odmowy\\${name}`
  261 |     mkdirSync(p, { recursive: true })
  262 |     writeFileSync(`${p}\\plik.txt`, 'treść')
  263 |     if (script) ps(script.replaceAll('$p', p))
  264 |     return `N:\\odmowy\\${name}`
  265 |   }
  266 |   const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
  267 |     const r = await move(path, to)
  268 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
  269 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  270 |   }
  271 |   const junction = "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"
  272 |   await refused(make('junction', junction), 'O:\\x', 'odmowa', 'dowiązanie')
  273 |   // The server would follow it by itself and without a word.
  274 |   await refused(`${make('na ścieżce', junction)}\\link\\Fonts`, 'O:\\x', 'odmowa', 'dowiązanie')
  275 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), 'O:\\x', 'odmowa', 'repozytorium')
  276 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, 'O:\\x', 'odmowa', 'repozytorium')
  277 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), 'O:\\x', 'odmowa', 'zaszyfrowane')
  278 |   make('#recycle')
  279 |   await refused('N:\\odmowy\\#recycle\\plik.txt', 'O:\\x', 'odmowa', 'serwer prowadzi sam')
  280 |   const plain = make('zwykły')
  281 |   const open = openSync(`${NEAR}\\odmowy\\zwykły\\plik.txt`, 'r+')
  282 |   await refused(plain, 'O:\\x', 'uzywane', 'otwarty')
  283 |   closeSync(open)
  284 |   // A name this server does not take: known from the trial, not after an hour of copying.
  285 |   const named = `${HERE}\\nazwy`
  286 |   mkdirSync(named, { recursive: true })
  287 |   writeFileSync(`\\\\?\\${named}\\CON`, 'x')
  288 |   await refused(named, 'O:\\x', 'odmowa', 'nie przyjmuje takiej nazwy: „CON”')
  289 |   expect(readdirSync(FAR).filter((n) => n === 'x')).toEqual([])
  290 |   for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  291 | })
  292 | 
  293 | test('network: one place under two names is one place', async () => {
  294 |   tree(`${HERE}\\Mały`, 8)
  295 |   const near = tree(`${NEAR}\\Mały`, 8)
  296 |   share('rs-deep', `${near}\\Pusty`)
  297 |   await letter('P:', '\\\\localhost\\rs-near')
  298 |   await fresh()
  299 |   const [disk, itself] = ['ten sam dysk', 'trafiłaby do samej siebie']
  300 |   for (const [path, to, why] of [
  301 |     [`${HERE}\\Mały`, 'N:\\x', disk],
  302 |     [near, 'N:\\Mały\\Pusty\\x', itself],
  303 |     ['N:\\Mały', `${near}\\Pusty\\x`, itself],
  304 |     ['N:\\Mały', `${BASE}\\x`, disk],
  305 |     ['N:\\Mały', 'N:\\x', disk],
  306 |     ['N:\\Mały', 'P:\\x', disk],
  307 |     ['N:\\Mały', 'P:\\Mały\\Pusty\\x', itself],
```