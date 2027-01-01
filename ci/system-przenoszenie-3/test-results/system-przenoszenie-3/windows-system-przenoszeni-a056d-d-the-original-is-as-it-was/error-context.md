# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> a copy has everything the original has, and the original is as it was
- Location: tests\windows\system-przenoszenie.spec.ts:172:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 1043
```

# Test source

```ts
  91  | })
  92  | test.afterAll(() => {
  93  |   if (existsSync(DISK)) detach()
  94  | })
  95  | 
  96  | const FIRST = 'on a freshly formatted disk the copy has its own rights and those every new file there gets'
  97  | let marked = false
  98  | /**
  99  |  * A freshly formatted disk does not mark what a file took over from its folder, so rights from the disk look like the file's
  100 |  * own. From here on it marks them, as one whose rights somebody has once set in Windows. Each machine of the area gets its own
  101 |  * new disk, and only the first test is about one without the mark.
  102 |  */
  103 | test.beforeEach(({}, info) => {
  104 |   if (marked || info.title === FIRST) return
  105 |   ps(`icacls '${DISK}' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  106 |   expect(ps(`(Get-Acl -LiteralPath '${DISK}').GetSecurityDescriptorSddlForm('Access')`), 'dysk miał dostać znak dziedziczenia').toContain('AI')
  107 |   marked = true
  108 | })
  109 | 
  110 | let agent: Agent
  111 | /** The build with the limits of a test. */
  112 | async function fresh(): Promise<Agent> {
  113 |   agent = Agent.open('helper-test')
  114 |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  115 |   return agent
  116 | }
  117 | test.afterEach(async () => agent?.close())
  118 | 
  119 | interface Pause {
  120 |   at: 'checked' | 'copied' | 'compared' | 'ready' | 'renamed' | 'named'
  121 |   then: () => void | Promise<void>
  122 | }
  123 | /** One move to its end, with something done in a pause. */
  124 | async function move(path: string, to: string, pause?: Pause, limits: Record<string, unknown> = LIMITS): Promise<Line> {
  125 |   const before = agent.lines.length
  126 |   const started = await agent.ask('move.start', { path, to, test: { ...limits, pause: pause?.at } })
  127 |   if (!started.ok) return started
  128 |   if (pause) {
  129 |     await agent.until((l) => agent.lines.indexOf(l) >= before && l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  130 |     await pause.then()
  131 |     await agent.ask('move.test.go')
  132 |   }
  133 |   return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
  134 | }
  135 | /** A copy is as true as to have the folder nobody may write to or delete from. */
  136 | const wipe = (copy: string): void => {
  137 |   const closed = `${copy}\\Tylko odczyt`
  138 |   if (existsSync(closed)) run('icacls.exe', [closed, '/reset', '/T', '/Q'])
  139 |   rmSync(copy, { recursive: true, force: true })
  140 | }
  141 | const tree = (name: string, megabytes: number): string => {
  142 |   const path = `${FROM}\\${name}`
  143 |   if (!existsSync(path)) {
  144 |     const made = proba('tree', path, String(megabytes))
  145 |     console.log(made)
  146 |     expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  147 |   }
  148 |   return path
  149 | }
  150 | 
  151 | test(FIRST, async () => {
  152 |   // Such a disk does not mark what a file took over from its folder, and Windows then does not add it to a given list.
  153 |   const path = `${FROM}\\prawa`
  154 |   mkdirSync(path, { recursive: true })
  155 |   for (const n of ['zwykły.txt', 'własne.txt']) writeFileSync(`${path}\\${n}`, 'x')
  156 |   ps(`icacls '${path}\\własne.txt' /grant '*S-1-5-32-546:R' | Out-Null`)
  157 |   mkdirSync(`${DISK}wzór`)
  158 |   writeFileSync(`${DISK}wzór\\plik.txt`, 'x')
  159 |   await fresh()
  160 |   expect(await move(path, `${DISK}prawa`)).toMatchObject({ type: 'move.done' })
  161 |   const places = [DISK, `${DISK}prawa`, `${DISK}wzór`, `${DISK}prawa\\zwykły.txt`, `${DISK}wzór\\plik.txt`, `${DISK}prawa\\własne.txt`]
  162 |   const rights = ps(places.map((p) => `(Get-Acl -LiteralPath '${p}').GetSecurityDescriptorSddlForm('Access')`).join('; ')).split(/\r?\n/)
  163 |   console.log(places.map((p, i) => `${p} ${rights[i]}`).join('\n'))
  164 |   expect(rights).toHaveLength(places.length)
  165 |   expect(rights[0], 'dysk miał być bez znaku dziedziczenia').not.toContain('AI')
  166 |   expect(rights[1]).toBe(rights[2])
  167 |   expect(rights[3]).toBe(rights[4])
  168 |   const entries = (sddl: string): string[] => sddl.match(/\([^)]*\)/g)!.map((e) => e.replace(/^\(A;ID;/, '(A;;'))
  169 |   expect(entries(rights[5]!)).toEqual(['(A;;FR;;;BG)', ...entries(rights[4]!)])
  170 | })
  171 | 
  172 | test('a copy has everything the original has, and the original is as it was', async () => {
  173 |   const path = tree('Wszystko', 64)
  174 |   const before = exact(path)
  175 |   const was = picture(path)
  176 |   await fresh()
  177 |   const from = Date.now()
  178 |   const end = await move(path, `${DISK}Wszystko`)
  179 |   console.log(`przeniesienie: ${Date.now() - from} ms`, JSON.stringify(end))
  180 |   expect(end).toMatchObject({ type: 'move.done', path, to: `${DISK}Wszystko`, shared: false })
  181 |   same(picture(`${DISK}Wszystko`), was, 'kopia różni się od oryginału')
  182 |   untouched(path, before, 'oryginał się zmienił')
  183 |   expect(leftovers()).toEqual([])
  184 |   const record = BigInt(ps(`(fsutil file queryFileID '${path}') -replace '.*0x','0x' -replace '\\s',''`).trim())
  185 |   const done = end as unknown as MoveDone
  186 |   expect(BigInt(done.record) | (BigInt(done.seq) << 48n)).toBe(record & 0xffffffffffffffffn)
  187 |   const progress = agent.lines.filter((l) => l.type === 'move.progress')
  188 |   expect(new Set(progress.map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  189 |   for (let i = 1; i < progress.length; i++) expect(Number(progress[i]!.done)).toBeGreaterThanOrEqual(Number(progress[i - 1]!.done))
  190 |   // move.json holds nothing once everything has ended.
> 191 |   expect(statSync(`${process.env.LOCALAPPDATA}\\RegulatedSpace Test\\move.json`).size).toBe(0)
      |                                                                                        ^ Error: expect(received).toBe(expected) // Object.is equality
  192 | })
  193 | 
  194 | test('large files of any length arrive whole, written past the memory of Windows and through it', async () => {
  195 |   const path = `${FROM}\\Duże`
  196 |   mkdirSync(path, { recursive: true })
  197 |   const KB = 1024
  198 |   const MB = KB * KB
  199 |   // Past its memory Windows writes whole pages only, so the last one of each is cut off afterwards.
  200 |   for (const [i, size] of [MB - 1, MB, MB + 1, 4 * MB - 1, 4 * MB, 4 * MB + 4095, 9 * MB + 13].entries()) {
  201 |     const data = Buffer.alloc(size)
  202 |     for (let at = 0; at < size; at += 509) data[at] = (at / 509 + i * 37) % 251
  203 |     data[size - 1] = 77
  204 |     writeFileSync(`${path}\\${i}.bin`, data)
  205 |     writeFileSync(`${path}\\${i}.bin:opis`, data)
  206 |   }
  207 |   const before = exact(path)
  208 |   const was = picture(path)
  209 |   await fresh()
  210 |   for (const arm of [false, true]) {
  211 |     const what = arm ? 'przez pamięć Windowsa' : 'z pominięciem pamięci Windowsa'
  212 |     const r = await move(path, `${DISK}Duże`, undefined, { ...LIMITS, arm })
  213 |     expect(r, `${what}: ${JSON.stringify(r)}`).toMatchObject({ type: 'move.done', files: 7 })
  214 |     same(picture(`${DISK}Duże`), was, what)
  215 |     untouched(path, before, `${what}: oryginał się zmienił`)
  216 |     wipe(`${DISK}Duże`)
  217 |   }
  218 | })
  219 | 
  220 | test('a single file moves too, to a folder and under a new name', async () => {
  221 |   const path = `${FROM}\\jeden plik.bin`
  222 |   proba('tree', `${FROM}\\Do pliku`, '8')
  223 |   renameSync(`${FROM}\\Do pliku\\ze strumieniem.txt`, path)
  224 |   mkdirSync(`${DISK}Archiwum`, { recursive: true })
  225 |   const before = exact(path)
  226 |   await fresh()
  227 |   expect(await move(path, `${DISK}Archiwum\\Nowa nazwa.bin`)).toMatchObject({ type: 'move.done', files: 1 })
  228 |   same(picture(`${DISK}Archiwum\\Nowa nazwa.bin`), picture(path), 'kopia pliku')
  229 |   untouched(path, before, 'oryginał')
  230 | })
  231 | 
  232 | test('what cannot be moved is refused before anything is written', async () => {
  233 |   await fresh()
  234 |   const make = (name: string, script = ''): string => {
  235 |     const p = `${FROM}\\odmowy\\${name}`
  236 |     mkdirSync(p, { recursive: true })
  237 |     writeFileSync(`${p}\\plik.txt`, 'treść')
  238 |     if (script) ps(script.replaceAll('$p', p))
  239 |     return p
  240 |   }
  241 |   const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
  242 |     const r = await move(path, to)
  243 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
  244 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  245 |   }
  246 |   const plain = make('zwykły')
  247 |   mkdirSync(`${DISK}zajęte`, { recursive: true })
  248 |   await refused(plain, `${DISK}zajęte`, 'odmowa', 'jest już coś o nazwie')
  249 |   await refused(plain, `${DISK}nie ma\\x`, 'brak', 'Nie ma takiego')
  250 |   await refused(`${FROM}\\nie ma`, `${DISK}x`, 'brak', 'Nie ma takiego')
  251 |   await refused(plain, `${DISK}nul`, 'odmowa', 'zastrzeżona')
  252 |   await refused(plain, 'x', 'argument', 'pełną ścieżką')
  253 |   await refused('C:\\Windows\\System32\\drivers', `${DISK}x`, 'odmowa', 'folder Windowsa')
  254 |   await refused(make('junction', "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  255 |   await refused(make('symlink', "New-Item -ItemType SymbolicLink '$p\\link.txt' -Target '$p\\plik.txt' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  256 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), `${DISK}x`, 'odmowa', 'repozytorium')
  257 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, `${DISK}x`, 'odmowa', 'repozytorium')
  258 |   writeFileSync(`${make('maszyna', "New-Item -ItemType Directory '$p\\w środku' | Out-Null")}\\w środku\\dysk.vhdx`, 'x')
  259 |   await refused(`${FROM}\\odmowy\\maszyna`, `${DISK}x`, 'odmowa', 'maszyny wirtualnej')
  260 |   await refused(`${FROM}\\odmowy\\maszyna`, `${DISK}x`, 'odmowa', '(maszyna\\w środku\\dysk.vhdx)')
  261 |   await refused(`${FROM}\\odmowy\\maszyna\\w środku\\dysk.vhdx`, `${DISK}x`, 'odmowa', 'maszyny wirtualnej')
  262 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), `${DISK}x`, 'odmowa', 'zaszyfrowane')
  263 |   const open = openSync(`${plain}\\plik.txt`, 'r+')
  264 |   await refused(plain, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  265 |   await refused(`${plain}\\plik.txt`, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  266 |   closeSync(open)
  267 |   const small = Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 60 * 1024 * 1024
  268 |   ps(`fsutil file createnew '${DISK}zapchaj.bin' ${small} | Out-Null`)
  269 |   await refused(plain, `${DISK}x`, 'odmowa', 'za mało miejsca')
  270 |   rmSync(`${DISK}zapchaj.bin`)
  271 |   expect(readdirSync(DISK).filter((n) => n === 'x')).toEqual([])
  272 |   expect(leftovers()).toEqual([])
  273 | })
  274 | 
  275 | test('what the window should say before the start: other accounts and a cloud', async () => {
  276 |   await fresh()
  277 |   const notes = async (path: string, to: string): Promise<string[]> => {
  278 |     const r = await agent.ask('move.check', { path, to, test: LIMITS })
  279 |     expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
  280 |     return r.notes as string[]
  281 |   }
  282 |   // As in the folder of an account: nobody but it, Windows and the administrators, and everything inside takes that over.
  283 |   const mine = `${FROM}\\tylko moje`
  284 |   mkdirSync(mine, { recursive: true })
  285 |   ps(`icacls '${mine}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "$([Security.Principal.WindowsIdentity]::GetCurrent().User.Value | ForEach-Object { "*$_" }):(OI)(CI)F" | Out-Null`)
  286 |   mkdirSync(`${mine}\\Umowy`)
  287 |   writeFileSync(`${mine}\\umowa.pdf`, 'x')
  288 |   for (const path of [`${mine}\\umowa.pdf`, `${mine}\\Umowy`]) expect(await notes(path, `${DISK}x`), path).toEqual([expect.stringContaining('inne konta tego komputera')])
  289 |   // This one keeps its closed list of rights also on the new disk.
  290 |   expect(await notes(mine, `${DISK}x`)).toEqual([])
  291 |   ps(`icacls '${mine}' /grant '*S-1-5-32-545:(OI)(CI)R' | Out-Null`)
```