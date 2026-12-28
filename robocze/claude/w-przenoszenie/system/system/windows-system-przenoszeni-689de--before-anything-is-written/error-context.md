# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> what cannot be moved is refused before anything is written
- Location: tests\windows\system-przenoszenie.spec.ts:142:1

# Error details

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → V:\zajęte

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "zajete",
  }
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → V:\zajęte

expect(received).toContain(expected) // indexOf

Expected substring: "jest już coś o nazwie"
Received string:    "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę."
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → V:\nie ma\x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "brak",
+   "code": "zajete",
  }
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → V:\nie ma\x

expect(received).toContain(expected) // indexOf

Expected substring: "Nie ma takiego"
Received string:    "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę."
```

```
Error: C:\rs-test\przenoszenie\nie ma → V:\x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "brak",
+   "code": "zajete",
  }
```

```
Error: C:\rs-test\przenoszenie\nie ma → V:\x

expect(received).toContain(expected) // indexOf

Expected substring: "Nie ma takiego"
Received string:    "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę."
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → V:\nul

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "zajete",
  }
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → V:\nul

expect(received).toContain(expected) // indexOf

Expected substring: "zastrzeżona"
Received string:    "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę."
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "argument",
+   "code": "zajete",
  }
```

```
Error: C:\rs-test\przenoszenie\odmowy\zwykły → x

expect(received).toContain(expected) // indexOf

Expected substring: "pełną ścieżką"
Received string:    "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę."
```

```
Error: C:\Windows\System32\drivers → V:\x

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "zajete",
  }
```

```
Error: C:\Windows\System32\drivers → V:\x

expect(received).toContain(expected) // indexOf

Expected substring: "folder Windowsa"
Received string:    "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę."
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "~RegulatedSpace 0f366b3dac4040c68114397a86b4e327.tmp",
+ ]
```

# Test source

```ts
  78  |   return agent
  79  | }
  80  | test.afterEach(async () => agent?.close())
  81  | 
  82  | interface Pause {
  83  |   at: 'checked' | 'copied' | 'compared' | 'ready' | 'named'
  84  |   then: () => void | Promise<void>
  85  | }
  86  | /** One move to its end, with something done in a pause. */
  87  | async function move(path: string, to: string, pause?: Pause): Promise<Line> {
  88  |   const before = agent.lines.length
  89  |   const started = await agent.ask('move.start', { path, to, test: { ...LIMITS, pause: pause?.at } })
  90  |   if (!started.ok) return started
  91  |   if (pause) {
  92  |     await agent.until((l) => agent.lines.indexOf(l) >= before && l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  93  |     await pause.then()
  94  |     await agent.ask('move.test.go')
  95  |   }
  96  |   return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
  97  | }
  98  | const tree = (name: string, megabytes: number): string => {
  99  |   const path = `${FROM}\\${name}`
  100 |   if (!existsSync(path)) {
  101 |     const made = proba('tree', path, String(megabytes))
  102 |     console.log(made)
  103 |     expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  104 |   }
  105 |   return path
  106 | }
  107 | 
  108 | test('a copy has everything the original has, and the original is as it was', async () => {
  109 |   const path = tree('Wszystko', 64)
  110 |   const before = exact(path)
  111 |   const was = picture(path)
  112 |   await fresh()
  113 |   const from = Date.now()
  114 |   const end = await move(path, `${DISK}Wszystko`)
  115 |   console.log(`przeniesienie: ${Date.now() - from} ms`, JSON.stringify(end))
  116 |   expect(end).toMatchObject({ type: 'move.done', path, to: `${DISK}Wszystko`, shared: false })
  117 |   same(picture(`${DISK}Wszystko`), was, 'kopia różni się od oryginału')
  118 |   same(exact(path), before, 'oryginał się zmienił')
  119 |   expect(leftovers()).toEqual([])
  120 |   const record = BigInt(ps(`(fsutil file queryFileID '${path}') -replace '.*0x','0x' -replace '\\s',''`).trim())
  121 |   const done = end as unknown as MoveDone
  122 |   expect(BigInt(done.record) | (BigInt(done.seq) << 48n)).toBe(record & 0xffffffffffffffffn)
  123 |   const progress = agent.lines.filter((l) => l.type === 'move.progress')
  124 |   expect(new Set(progress.map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  125 |   for (let i = 1; i < progress.length; i++) expect(Number(progress[i]!.done)).toBeGreaterThanOrEqual(Number(progress[i - 1]!.done))
  126 |   // move.json holds nothing once everything has ended.
  127 |   expect(statSync(`${process.env.LOCALAPPDATA}\\RegulatedSpace Test\\move.json`).size).toBe(0)
  128 | })
  129 | 
  130 | test('a single file moves too, to a folder and under a new name', async () => {
  131 |   const path = `${FROM}\\jeden plik.bin`
  132 |   proba('tree', `${FROM}\\Do pliku`, '8')
  133 |   renameSync(`${FROM}\\Do pliku\\ze strumieniem.txt`, path)
  134 |   mkdirSync(`${DISK}Archiwum`, { recursive: true })
  135 |   const before = exact(path)
  136 |   await fresh()
  137 |   expect(await move(path, `${DISK}Archiwum\\Nowa nazwa.bin`)).toMatchObject({ type: 'move.done', files: 1 })
  138 |   same(picture(`${DISK}Archiwum\\Nowa nazwa.bin`), picture(path), 'kopia pliku')
  139 |   same(exact(path), before, 'oryginał')
  140 | })
  141 | 
  142 | test('what cannot be moved is refused before anything is written', async () => {
  143 |   await fresh()
  144 |   const make = (name: string, script = ''): string => {
  145 |     const p = `${FROM}\\odmowy\\${name}`
  146 |     mkdirSync(p, { recursive: true })
  147 |     writeFileSync(`${p}\\plik.txt`, 'treść')
  148 |     if (script) ps(script.replaceAll('$p', p))
  149 |     return p
  150 |   }
  151 |   const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
  152 |     const r = await move(path, to)
  153 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
  154 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  155 |   }
  156 |   const plain = make('zwykły')
  157 |   mkdirSync(`${DISK}zajęte`, { recursive: true })
  158 |   await refused(plain, `${DISK}zajęte`, 'odmowa', 'jest już coś o nazwie')
  159 |   await refused(plain, `${DISK}nie ma\\x`, 'brak', 'Nie ma takiego')
  160 |   await refused(`${FROM}\\nie ma`, `${DISK}x`, 'brak', 'Nie ma takiego')
  161 |   await refused(plain, `${DISK}nul`, 'odmowa', 'zastrzeżona')
  162 |   await refused(plain, 'x', 'argument', 'pełną ścieżką')
  163 |   await refused('C:\\Windows\\System32\\drivers', `${DISK}x`, 'odmowa', 'folder Windowsa')
  164 |   await refused(make('junction', "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  165 |   await refused(make('symlink', "New-Item -ItemType SymbolicLink '$p\\link.txt' -Target '$p\\plik.txt' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  166 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), `${DISK}x`, 'odmowa', 'repozytorium')
  167 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, `${DISK}x`, 'odmowa', 'repozytorium')
  168 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), `${DISK}x`, 'odmowa', 'zaszyfrowane')
  169 |   const open = openSync(`${plain}\\plik.txt`, 'r+')
  170 |   await refused(plain, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  171 |   await refused(`${plain}\\plik.txt`, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  172 |   closeSync(open)
  173 |   const small = Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 60 * 1024 * 1024
  174 |   ps(`fsutil file createnew '${DISK}zapchaj.bin' ${small} | Out-Null`)
  175 |   await refused(plain, `${DISK}x`, 'odmowa', 'za mało miejsca')
  176 |   rmSync(`${DISK}zapchaj.bin`)
  177 |   expect(readdirSync(DISK).filter((n) => n === 'x')).toEqual([])
> 178 |   expect(leftovers()).toEqual([])
      |                       ^ Error: expect(received).toEqual(expected) // deep equality
  179 | })
  180 | 
  181 | test('the ordinary build follows its rules on places and moves a file', async () => {
  182 |   agent = Agent.open('helper')
  183 |   await agent.ask('init')
  184 |   const start = (path: string, to: string): Promise<Line> => agent.ask('move.start', { path, to })
  185 |   const path = `${FROM}\\zwykła wersja.txt`
  186 |   writeFileSync(path, 'treść')
  187 |   for (const [from, to, code, why] of [
  188 |     ['C:\\Program Files\\Common Files', `${DISK}x`, 'odmowa', 'zainstalowanych programów'],
  189 |     ['C:\\ProgramData\\Microsoft', `${DISK}x`, 'odmowa', 'wspólne dla całego komputera'],
  190 |     [process.env.USERPROFILE!, `${DISK}x`, 'odmowa', 'cały folder konta'],
  191 |     [`${process.env.USERPROFILE}\\Desktop`, `${DISK}x`, 'odmowa', 'Windows i programy oczekują'],
  192 |     [`${process.env.LOCALAPPDATA}\\Temp`, `${DISK}x`, 'odmowa', 'dane programów'],
  193 |     [PROGRAMS, `${DISK}x`, 'odmowa', 'Stąd działa'],
  194 |     [path, `${ROOT}\\x.txt`, 'odmowa', 'ten sam dysk'],
  195 |     [path, 'C:\\Windows\\x.txt', 'odmowa', 'Windows'],
  196 |     [path, `\\\\localhost\\c$\\x.txt`, 'argument', 'pełną ścieżką']
  197 |   ] as const) {
  198 |     const r = await start(from, to)
  199 |     expect.soft(r, `${from} → ${to}`).toMatchObject({ ok: false, code })
  200 |     expect.soft(String(r.error), `${from} → ${to}`).toContain(why)
  201 |   }
  202 |   const from = Date.now()
  203 |   const started = await start(path, `${DISK}zwykła wersja.txt`)
  204 |   console.log(`odpowiedź na move.start: ${Date.now() - from} ms`)
  205 |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  206 |   expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done' })
  207 |   same(picture(`${DISK}zwykła wersja.txt`), picture(path), 'kopia')
  208 | })
  209 | 
  210 | test('an ordinary account moves its own files', () => {
  211 |   const account = makeAccount('rsprzenosi')
  212 |   const place = `${SHARED}\\przenoszenie`
  213 |   mkdirSync(place, { recursive: true })
  214 |   mkdirSync(`${DISK}cel konta`, { recursive: true })
  215 |   ps(`icacls '${DISK}cel konta' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  216 |   const path = `${place}\\Moje`
  217 |   proba('tree', path, '8')
  218 |   const before = exact(path)
  219 |   const { lines } = agentAs(account, 'helper-test', [{ send: { cmd: 'init' } }, { send: { cmd: 'move.start', path, to: `${DISK}cel konta\\Moje`, test: { from: SHARED, to: DISK } }, wait: 'move.done' }])
  220 |   console.log(JSON.stringify(lines.at(-1)))
  221 |   same(picture(`${DISK}cel konta\\Moje`), picture(path), 'kopia')
  222 |   same(exact(path), before, 'oryginał')
  223 | })
  224 | 
  225 | test('trouble on the way leaves the original whole and no half of a copy', async () => {
  226 |   const path = tree('Kłopoty', 40)
  227 |   const before = exact(path)
  228 |   const target = `${DISK}Kłopoty`
  229 |   await fresh()
  230 |   const temporary = (): string => join(DISK, leftovers()[0]!)
  231 |   const clean = (what: string): void => {
  232 |     same(exact(path), before, `${what}: oryginał się zmienił`)
  233 |     expect(leftovers(), what).toEqual([])
  234 |   }
  235 | 
  236 |   await test.step('a full disk', async () => {
  237 |     const r = await move(path, target, { at: 'checked', then: () => void ps(`fsutil file createnew '${DISK}zapchaj.bin' ${Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 20 * 1024 * 1024} | Out-Null`) })
  238 |     rmSync(`${DISK}zapchaj.bin`)
  239 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('skończyło się miejsce') })
  240 |     expect(r.error).toContain('Oryginał leży tam, gdzie leżał.')
  241 |     expect(existsSync(target)).toBe(false)
  242 |     clean('pełny dysk')
  243 |   })
  244 |   await test.step('a damaged copy', async () => {
  245 |     const r = await move(path, target, {
  246 |       at: 'copied',
  247 |       then: () => {
  248 |         const file = openSync(join(temporary(), 'duży 2.bin'), 'r+')
  249 |         writeSync(file, Buffer.from([1, 2, 3, 4]), 0, 4, 5_000_000)
  250 |         closeSync(file)
  251 |       }
  252 |     })
  253 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
  254 |     expect(existsSync(target)).toBe(false)
  255 |     clean('uszkodzona kopia')
  256 |   })
  257 |   await test.step('something put into the copy', async () => {
  258 |     const r = await move(path, target, { at: 'copied', then: () => writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'x') })
  259 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining('nie ma w oryginale') })
  260 |     clean('obcy plik')
  261 |   })
  262 |   await test.step('cancelling', async () => {
  263 |     const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: 'copied' } })
  264 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  265 |     const second = await agent.ask('move.start', { path, to: target, test: LIMITS })
  266 |     expect(second).toMatchObject({ ok: false, code: 'zajete' })
  267 |     const other = Agent.open('helper-test')
  268 |     await other.ask('init')
  269 |     expect(await other.ask('move.start', { path, to: `${DISK}drugie okno`, test: LIMITS })).toMatchObject({ ok: false, code: 'zajete' })
  270 |     await other.close()
  271 |     expect(leftovers(), 'drugie okno posprzątało cudzą pracę').toHaveLength(1)
  272 |     expect(await agent.ask('move.cancel', { moveId: started.moveId })).toMatchObject({ ok: true })
  273 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.cancelled' })
  274 |     clean('przerwanie')
  275 |   })
  276 |   await test.step('the name taken in the last moment', async () => {
  277 |     const r = await move(path, target, { at: 'ready', then: () => writeFileSync(target, 'cudze') })
  278 |     expect(r).toMatchObject({ type: 'move.failed', code: 'odmowa' })
```