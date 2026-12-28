# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> what the window should say before the start: other accounts and a cloud
- Location: tests\windows\system-przenoszenie.spec.ts:235:1

# Error details

```
Error: C:\rs-test\przenoszenie\tylko moje\Mój dysk

expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 1

  Object {
-   "code": "odmowa",
-   "error": StringContaining "synchronizowany",
-   "ok": false,
+   "ok": true,
  }
```

# Test source

```ts
  158 | test('a copy has everything the original has, and the original is as it was', async () => {
  159 |   const path = tree('Wszystko', 64)
  160 |   const before = exact(path)
  161 |   const was = picture(path)
  162 |   await fresh()
  163 |   const from = Date.now()
  164 |   const end = await move(path, `${DISK}Wszystko`)
  165 |   console.log(`przeniesienie: ${Date.now() - from} ms`, JSON.stringify(end))
  166 |   expect(end).toMatchObject({ type: 'move.done', path, to: `${DISK}Wszystko`, shared: false })
  167 |   same(picture(`${DISK}Wszystko`), was, 'kopia różni się od oryginału')
  168 |   untouched(path, before, 'oryginał się zmienił')
  169 |   expect(leftovers()).toEqual([])
  170 |   const record = BigInt(ps(`(fsutil file queryFileID '${path}') -replace '.*0x','0x' -replace '\\s',''`).trim())
  171 |   const done = end as unknown as MoveDone
  172 |   expect(BigInt(done.record) | (BigInt(done.seq) << 48n)).toBe(record & 0xffffffffffffffffn)
  173 |   const progress = agent.lines.filter((l) => l.type === 'move.progress')
  174 |   expect(new Set(progress.map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  175 |   for (let i = 1; i < progress.length; i++) expect(Number(progress[i]!.done)).toBeGreaterThanOrEqual(Number(progress[i - 1]!.done))
  176 |   // move.json holds nothing once everything has ended.
  177 |   expect(statSync(`${process.env.LOCALAPPDATA}\\RegulatedSpace Test\\move.json`).size).toBe(0)
  178 | })
  179 | 
  180 | test('a single file moves too, to a folder and under a new name', async () => {
  181 |   const path = `${FROM}\\jeden plik.bin`
  182 |   proba('tree', `${FROM}\\Do pliku`, '8')
  183 |   renameSync(`${FROM}\\Do pliku\\ze strumieniem.txt`, path)
  184 |   mkdirSync(`${DISK}Archiwum`, { recursive: true })
  185 |   const before = exact(path)
  186 |   await fresh()
  187 |   expect(await move(path, `${DISK}Archiwum\\Nowa nazwa.bin`)).toMatchObject({ type: 'move.done', files: 1 })
  188 |   same(picture(`${DISK}Archiwum\\Nowa nazwa.bin`), picture(path), 'kopia pliku')
  189 |   untouched(path, before, 'oryginał')
  190 | })
  191 | 
  192 | test('what cannot be moved is refused before anything is written', async () => {
  193 |   await fresh()
  194 |   const make = (name: string, script = ''): string => {
  195 |     const p = `${FROM}\\odmowy\\${name}`
  196 |     mkdirSync(p, { recursive: true })
  197 |     writeFileSync(`${p}\\plik.txt`, 'treść')
  198 |     if (script) ps(script.replaceAll('$p', p))
  199 |     return p
  200 |   }
  201 |   const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
  202 |     const r = await move(path, to)
  203 |     expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
  204 |     expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  205 |   }
  206 |   const plain = make('zwykły')
  207 |   mkdirSync(`${DISK}zajęte`, { recursive: true })
  208 |   await refused(plain, `${DISK}zajęte`, 'odmowa', 'jest już coś o nazwie')
  209 |   await refused(plain, `${DISK}nie ma\\x`, 'brak', 'Nie ma takiego')
  210 |   await refused(`${FROM}\\nie ma`, `${DISK}x`, 'brak', 'Nie ma takiego')
  211 |   await refused(plain, `${DISK}nul`, 'odmowa', 'zastrzeżona')
  212 |   await refused(plain, 'x', 'argument', 'pełną ścieżką')
  213 |   await refused('C:\\Windows\\System32\\drivers', `${DISK}x`, 'odmowa', 'folder Windowsa')
  214 |   await refused(make('junction', "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  215 |   await refused(make('symlink', "New-Item -ItemType SymbolicLink '$p\\link.txt' -Target '$p\\plik.txt' | Out-Null"), `${DISK}x`, 'odmowa', 'dowiązanie')
  216 |   await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), `${DISK}x`, 'odmowa', 'repozytorium')
  217 |   await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, `${DISK}x`, 'odmowa', 'repozytorium')
  218 |   writeFileSync(`${make('maszyna', "New-Item -ItemType Directory '$p\\w środku' | Out-Null")}\\w środku\\dysk.vhdx`, 'x')
  219 |   await refused(`${FROM}\\odmowy\\maszyna`, `${DISK}x`, 'odmowa', 'maszyny wirtualnej')
  220 |   await refused(`${FROM}\\odmowy\\maszyna`, `${DISK}x`, 'odmowa', '(maszyna\\w środku\\dysk.vhdx)')
  221 |   await refused(`${FROM}\\odmowy\\maszyna\\w środku\\dysk.vhdx`, `${DISK}x`, 'odmowa', 'maszyny wirtualnej')
  222 |   await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), `${DISK}x`, 'odmowa', 'zaszyfrowane')
  223 |   const open = openSync(`${plain}\\plik.txt`, 'r+')
  224 |   await refused(plain, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  225 |   await refused(`${plain}\\plik.txt`, `${DISK}x`, 'uzywane', 'otwarty w innym programie')
  226 |   closeSync(open)
  227 |   const small = Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 60 * 1024 * 1024
  228 |   ps(`fsutil file createnew '${DISK}zapchaj.bin' ${small} | Out-Null`)
  229 |   await refused(plain, `${DISK}x`, 'odmowa', 'za mało miejsca')
  230 |   rmSync(`${DISK}zapchaj.bin`)
  231 |   expect(readdirSync(DISK).filter((n) => n === 'x')).toEqual([])
  232 |   expect(leftovers()).toEqual([])
  233 | })
  234 | 
  235 | test('what the window should say before the start: other accounts and a cloud', async () => {
  236 |   await fresh()
  237 |   const notes = async (path: string, to: string): Promise<string[]> => {
  238 |     const r = await agent.ask('move.check', { path, to, test: LIMITS })
  239 |     expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
  240 |     return r.notes as string[]
  241 |   }
  242 |   // As in the folder of an account: nobody but it, Windows and the administrators, and everything inside takes that over.
  243 |   const mine = `${FROM}\\tylko moje`
  244 |   mkdirSync(mine, { recursive: true })
  245 |   ps(`icacls '${mine}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "$([Security.Principal.WindowsIdentity]::GetCurrent().User.Value | ForEach-Object { "*$_" }):(OI)(CI)F" | Out-Null`)
  246 |   mkdirSync(`${mine}\\Umowy`)
  247 |   writeFileSync(`${mine}\\umowa.pdf`, 'x')
  248 |   for (const path of [`${mine}\\umowa.pdf`, `${mine}\\Umowy`]) expect(await notes(path, `${DISK}x`), path).toEqual([expect.stringContaining('inne konta tego komputera')])
  249 |   // This one keeps its closed list of rights also on the new disk.
  250 |   expect(await notes(mine, `${DISK}x`)).toEqual([])
  251 |   ps(`icacls '${mine}' /grant '*S-1-5-32-545:(OI)(CI)R' | Out-Null`)
  252 |   expect(await notes(`${mine}\\umowa.pdf`, `${DISK}x`)).toEqual([])
  253 | 
  254 |   // Only a name that looks like a cloud's: a warning.
  255 |   mkdirSync(`${mine}\\Dysk Google`)
  256 |   expect(await notes(`${mine}\\Dysk Google`, `${DISK}x`)).toEqual([expect.stringContaining('znikną też z chmury')])
  257 |   // Where the quarantine would not take the original from, it says so now and not after the copying.
> 258 |   const no = async (path: string, why: string): Promise<void> => expect(await agent.ask('move.check', { path, to: `${DISK}x`, test: LIMITS }), path).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining(why) })
      |                                                                                                                                                      ^ Error: C:\rs-test\przenoszenie\tylko moje\Mój dysk
  259 |   mkdirSync(`${mine}\\Mój dysk`)
  260 |   await no(`${mine}\\Mój dysk`, 'synchronizowany')
  261 |   for (const mark of ['.tmp.driveupload', '.tmp.drivedownload', '.sync']) {
  262 |     mkdirSync(`${mine}\\Kopia${mark}\\${mark}`, { recursive: true })
  263 |     writeFileSync(`${mine}\\Kopia${mark}\\umowa.pdf`, 'x')
  264 |     for (const path of [`${mine}\\Kopia${mark}`, `${mine}\\Kopia${mark}\\umowa.pdf`]) await no(path, 'synchronizowany')
  265 |   }
  266 |   for (const n of ['objects', 'refs']) mkdirSync(`${mine}\\gołe\\${n}`, { recursive: true })
  267 |   writeFileSync(`${mine}\\gołe\\opis.txt`, 'x')
  268 |   expect(await agent.ask('move.check', { path: `${mine}\\gołe\\opis.txt`, to: `${DISK}x`, test: LIMITS })).toMatchObject({ ok: true })
  269 |   writeFileSync(`${mine}\\gołe\\HEAD`, 'ref: refs/heads/main')
  270 |   await no(`${mine}\\gołe\\opis.txt`, 'repozytorium')
  271 |   mkdirSync(`${DISK}Inna chmura\\.tmp.driveupload`, { recursive: true })
  272 |   expect(await notes(`${mine}\\Umowy`, `${DISK}Inna chmura\\x`)).toEqual([expect.stringContaining('zostaną tam wysłane')])
  273 |   expect(await agent.ask('move.check', { path: `${mine}\\Umowy`, to: `${DISK}Inna chmura`, test: LIMITS })).toMatchObject({ ok: false, code: 'odmowa' })
  274 |   expect(readdirSync(`${DISK}Inna chmura`)).toEqual(['.tmp.driveupload'])
  275 | })
  276 | 
  277 | test('the ordinary build follows its rules on places and moves a file', async () => {
  278 |   agent = Agent.open('helper')
  279 |   await agent.ask('init')
  280 |   const start = (path: string, to: string): Promise<Line> => agent.ask('move.start', { path, to })
  281 |   const path = `${FROM}\\zwykła wersja.txt`
  282 |   writeFileSync(path, 'treść')
  283 |   for (const [from, to, code, why] of [
  284 |     ['C:\\Program Files\\Common Files', `${DISK}x`, 'odmowa', 'zainstalowanych programów'],
  285 |     ['C:\\ProgramData\\Microsoft', `${DISK}x`, 'odmowa', 'wspólne dla całego komputera'],
  286 |     [process.env.USERPROFILE!, `${DISK}x`, 'odmowa', 'pliki programu RegulatedSpace'],
  287 |     [`${process.env.USERPROFILE}\\Desktop`, `${DISK}x`, 'odmowa', 'Windows i programy oczekują'],
  288 |     [`${process.env.LOCALAPPDATA}\\Temp`, `${DISK}x`, 'odmowa', 'dane programów'],
  289 |     [PROGRAMS, `${DISK}x`, 'odmowa', 'Stąd działa'],
  290 |     [path, `${ROOT}\\x.txt`, 'odmowa', 'ten sam dysk'],
  291 |     [path, 'C:\\Windows\\x.txt', 'odmowa', 'Windows'],
  292 |     [path, `\\\\localhost\\c$\\x.txt`, 'argument', 'pełną ścieżką']
  293 |   ] as const) {
  294 |     const r = await start(from, to)
  295 |     expect.soft(r, `${from} → ${to}`).toMatchObject({ ok: false, code })
  296 |     expect.soft(String(r.error), `${from} → ${to}`).toContain(why)
  297 |   }
  298 |   const from = Date.now()
  299 |   const started = await start(path, `${DISK}zwykła wersja.txt`)
  300 |   console.log(`odpowiedź na move.start: ${Date.now() - from} ms`)
  301 |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  302 |   expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done' })
  303 |   same(picture(`${DISK}zwykła wersja.txt`), picture(path), 'kopia')
  304 | })
  305 | 
  306 | test('an ordinary account moves its own files', () => {
  307 |   const account = makeAccount('rsprzenosi')
  308 |   const place = `${SHARED}\\przenoszenie`
  309 |   mkdirSync(place, { recursive: true })
  310 |   mkdirSync(`${DISK}cel konta`, { recursive: true })
  311 |   ps(`icacls '${DISK}cel konta' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  312 |   const path = `${place}\\Moje`
  313 |   proba('tree', path, '8')
  314 |   const before = exact(path)
  315 |   const { lines } = agentAs(account, 'helper-test', [{ send: { cmd: 'init' } }, { send: { cmd: 'move.start', path, to: `${DISK}cel konta\\Moje`, test: { from: SHARED, to: DISK } }, wait: 'move.done' }])
  316 |   console.log(JSON.stringify(lines.at(-1)))
  317 |   same(picture(`${DISK}cel konta\\Moje`), picture(path), 'kopia')
  318 |   untouched(path, before, 'oryginał')
  319 | })
  320 | 
  321 | test('trouble on the way leaves the original whole and no half of a copy', async () => {
  322 |   const path = tree('Kłopoty', 40)
  323 |   const before = exact(path)
  324 |   const target = `${DISK}Kłopoty`
  325 |   await fresh()
  326 |   const temporary = (): string => join(DISK, leftovers()[0]!)
  327 |   const clean = (what: string): void => {
  328 |     untouched(path, before, `${what}: oryginał się zmienił`)
  329 |     expect(leftovers(), what).toEqual([])
  330 |   }
  331 | 
  332 |   await test.step('a full disk', async () => {
  333 |     const r = await move(path, target, { at: 'checked', then: () => void ps(`fsutil file createnew '${DISK}zapchaj.bin' ${Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 20 * 1024 * 1024} | Out-Null`) })
  334 |     rmSync(`${DISK}zapchaj.bin`)
  335 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('skończyło się miejsce') })
  336 |     expect(r.error).toContain('Oryginał leży tam, gdzie leżał.')
  337 |     expect(existsSync(target)).toBe(false)
  338 |     clean('pełny dysk')
  339 |   })
  340 |   await test.step('a damaged copy', async () => {
  341 |     const r = await move(path, target, {
  342 |       at: 'copied',
  343 |       // A failing disk changes no date.
  344 |       then: () => void ps(`$f = '${join(temporary(), 'duży 2.bin')}'; $t = [IO.File]::GetLastWriteTimeUtc($f); $s = [IO.File]::OpenWrite($f); $s.Position = 5000000; $s.WriteByte(1); $s.WriteByte(2); $s.WriteByte(3); $s.Close(); [IO.File]::SetLastWriteTimeUtc($f, $t)`)
  345 |     })
  346 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
  347 |     expect(existsSync(target)).toBe(false)
  348 |     clean('uszkodzona kopia')
  349 |   })
  350 |   await test.step('something put into the copy, and a file of it somebody worked on', async () => {
  351 |     const r = await move(path, target, {
  352 |       at: 'copied',
  353 |       then: () => {
  354 |         writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'cudze')
  355 |         appendFileSync(join(temporary(), 'duży 2.bin'), 'poprawka')
  356 |       }
  357 |     })
  358 |     console.log(r.error)
```