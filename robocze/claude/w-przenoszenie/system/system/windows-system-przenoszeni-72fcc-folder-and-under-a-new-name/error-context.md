# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> a single file moves too, to a folder and under a new name
- Location: tests\windows\system-przenoszenie.spec.ts:130:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 4

  Object {
-   "files": 1,
-   "type": "move.done",
+   "code": "zajete",
+   "error": "Program sprząta po przerwanym przenoszeniu. Spróbuj za chwilę.",
+   "ok": false,
+   "re": 2,
  }
```

# Test source

```ts
  37  |   const lines = [...a.filter((l) => !b.includes(l)).map((l) => `jest: ${l}`), ...b.filter((l) => !a.includes(l)).map((l) => `było: ${l}`)].slice(0, 12)
  38  |   throw new Error(`${what}:\n${lines.map((l) => l.slice(0, 1500)).join('\n')}`)
  39  | }
  40  | const diskpart = (...lines: string[]): void => {
  41  |   const file = `${ROOT}\\diskpart.txt`
  42  |   writeFileSync(file, lines.join('\r\n'))
  43  |   const r = run('diskpart.exe', ['/s', file])
  44  |   if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
  45  | }
  46  | const attach = (): void => {
  47  |   diskpart(`select vdisk file=${VHD}`, 'attach vdisk')
  48  |   for (let i = 0; i < 100 && !existsSync(DISK); i++) ps('Start-Sleep -Milliseconds 100')
  49  | }
  50  | const detach = (): void => diskpart(`select vdisk file=${VHD}`, 'detach vdisk')
  51  | const leftovers = (): string[] => readdirSync(DISK).filter((n) => n.startsWith('~RegulatedSpace'))
  52  | const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
  53  | 
  54  | test.beforeAll(() => {
  55  |   prepare()
  56  |   const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  57  |   if (csc.code !== 0) throw new Error(csc.out)
  58  |   // The disk should note every opening of a file, so that one left behind by reading would be seen.
  59  |   console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out, run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)
  60  |   run('reg.exe', ['add', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'NtfsEnableDirCaseSensitivity', '/t', 'REG_DWORD', '/d', '1', '/f'])
  61  |   // A failed test starts this file anew.
  62  |   if (existsSync(VHD)) {
  63  |     if (!existsSync(DISK)) attach()
  64  |     return
  65  |   }
  66  |   mkdirSync(FROM, { recursive: true })
  67  |   diskpart(`create vdisk file=${VHD} maximum=1200 type=expandable`, `select vdisk file=${VHD}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick label=RSCEL', `assign letter=${LETTER}`)
  68  | })
  69  | test.afterAll(() => {
  70  |   if (existsSync(DISK)) detach()
  71  | })
  72  | 
  73  | let agent: Agent
  74  | /** The build with the limits of a test, after it has cleaned up. */
  75  | async function fresh(): Promise<Agent> {
  76  |   agent = Agent.open('helper-test')
  77  |   expect(await agent.ask('init')).toMatchObject({ ok: true })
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
> 137 |   expect(await move(path, `${DISK}Archiwum\\Nowa nazwa.bin`)).toMatchObject({ type: 'move.done', files: 1 })
      |                                                               ^ Error: expect(received).toMatchObject(expected)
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
  178 |   expect(leftovers()).toEqual([])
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
```