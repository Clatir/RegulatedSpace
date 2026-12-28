# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> trouble on the way leaves the original whole and no half of a copy
- Location: tests\windows\system-przenoszenie.spec.ts:306:1

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected substring: "Oryginał leży tam, gdzie leżał."
Received string:    "Na dysku V: skończyło się miejsce. Nie udało się sprawdzić, czy oryginał jest na swoim miejscu, więc kopia została: „V:\\~RegulatedSpace 3bcff19253b44266a6b959d8f9f714f8.tmp”."
```

# Test source

```ts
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
  254 |   mkdirSync(`${mine}\\Mój dysk`)
  255 |   expect(await notes(`${mine}\\Mój dysk`, `${DISK}x`)).toEqual([expect.stringContaining('znikną też z chmury')])
  256 |   mkdirSync(`${DISK}Inna chmura\\.tmp.driveupload`, { recursive: true })
  257 |   expect(await notes(`${mine}\\Umowy`, `${DISK}Inna chmura\\x`)).toEqual([expect.stringContaining('zostaną tam wysłane')])
  258 |   expect(await agent.ask('move.check', { path: `${mine}\\Umowy`, to: `${DISK}Inna chmura`, test: LIMITS })).toMatchObject({ ok: false, code: 'odmowa' })
  259 |   expect(readdirSync(`${DISK}Inna chmura`)).toEqual(['.tmp.driveupload'])
  260 | })
  261 | 
  262 | test('the ordinary build follows its rules on places and moves a file', async () => {
  263 |   agent = Agent.open('helper')
  264 |   await agent.ask('init')
  265 |   const start = (path: string, to: string): Promise<Line> => agent.ask('move.start', { path, to })
  266 |   const path = `${FROM}\\zwykła wersja.txt`
  267 |   writeFileSync(path, 'treść')
  268 |   for (const [from, to, code, why] of [
  269 |     ['C:\\Program Files\\Common Files', `${DISK}x`, 'odmowa', 'zainstalowanych programów'],
  270 |     ['C:\\ProgramData\\Microsoft', `${DISK}x`, 'odmowa', 'wspólne dla całego komputera'],
  271 |     [process.env.USERPROFILE!, `${DISK}x`, 'odmowa', 'pliki programu RegulatedSpace'],
  272 |     [`${process.env.USERPROFILE}\\Desktop`, `${DISK}x`, 'odmowa', 'Windows i programy oczekują'],
  273 |     [`${process.env.LOCALAPPDATA}\\Temp`, `${DISK}x`, 'odmowa', 'dane programów'],
  274 |     [PROGRAMS, `${DISK}x`, 'odmowa', 'Stąd działa'],
  275 |     [path, `${ROOT}\\x.txt`, 'odmowa', 'ten sam dysk'],
  276 |     [path, 'C:\\Windows\\x.txt', 'odmowa', 'Windows'],
  277 |     [path, `\\\\localhost\\c$\\x.txt`, 'argument', 'pełną ścieżką']
  278 |   ] as const) {
  279 |     const r = await start(from, to)
  280 |     expect.soft(r, `${from} → ${to}`).toMatchObject({ ok: false, code })
  281 |     expect.soft(String(r.error), `${from} → ${to}`).toContain(why)
  282 |   }
  283 |   const from = Date.now()
  284 |   const started = await start(path, `${DISK}zwykła wersja.txt`)
  285 |   console.log(`odpowiedź na move.start: ${Date.now() - from} ms`)
  286 |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  287 |   expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done' })
  288 |   same(picture(`${DISK}zwykła wersja.txt`), picture(path), 'kopia')
  289 | })
  290 | 
  291 | test('an ordinary account moves its own files', () => {
  292 |   const account = makeAccount('rsprzenosi')
  293 |   const place = `${SHARED}\\przenoszenie`
  294 |   mkdirSync(place, { recursive: true })
  295 |   mkdirSync(`${DISK}cel konta`, { recursive: true })
  296 |   ps(`icacls '${DISK}cel konta' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  297 |   const path = `${place}\\Moje`
  298 |   proba('tree', path, '8')
  299 |   const before = exact(path)
  300 |   const { lines } = agentAs(account, 'helper-test', [{ send: { cmd: 'init' } }, { send: { cmd: 'move.start', path, to: `${DISK}cel konta\\Moje`, test: { from: SHARED, to: DISK } }, wait: 'move.done' }])
  301 |   console.log(JSON.stringify(lines.at(-1)))
  302 |   same(picture(`${DISK}cel konta\\Moje`), picture(path), 'kopia')
  303 |   untouched(path, before, 'oryginał')
  304 | })
  305 | 
  306 | test('trouble on the way leaves the original whole and no half of a copy', async () => {
  307 |   const path = tree('Kłopoty', 40)
  308 |   const before = exact(path)
  309 |   const target = `${DISK}Kłopoty`
  310 |   await fresh()
  311 |   const temporary = (): string => join(DISK, leftovers()[0]!)
  312 |   const clean = (what: string): void => {
  313 |     untouched(path, before, `${what}: oryginał się zmienił`)
  314 |     expect(leftovers(), what).toEqual([])
  315 |   }
  316 | 
  317 |   await test.step('a full disk', async () => {
  318 |     const r = await move(path, target, { at: 'checked', then: () => void ps(`fsutil file createnew '${DISK}zapchaj.bin' ${Number(ps(`(Get-Volume ${LETTER}).SizeRemaining`)) - 20 * 1024 * 1024} | Out-Null`) })
  319 |     rmSync(`${DISK}zapchaj.bin`)
  320 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('skończyło się miejsce') })
> 321 |     expect(r.error).toContain('Oryginał leży tam, gdzie leżał.')
      |                     ^ Error: expect(received).toContain(expected) // indexOf
  322 |     expect(existsSync(target)).toBe(false)
  323 |     clean('pełny dysk')
  324 |   })
  325 |   await test.step('a damaged copy', async () => {
  326 |     const r = await move(path, target, {
  327 |       at: 'copied',
  328 |       // A failing disk changes no date.
  329 |       then: () => void ps(`$f = '${join(temporary(), 'duży 2.bin')}'; $t = [IO.File]::GetLastWriteTimeUtc($f); $s = [IO.File]::OpenWrite($f); $s.Position = 5000000; $s.WriteByte(1); $s.WriteByte(2); $s.WriteByte(3); $s.Close(); [IO.File]::SetLastWriteTimeUtc($f, $t)`)
  330 |     })
  331 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining('zapisał inne dane') })
  332 |     expect(existsSync(target)).toBe(false)
  333 |     clean('uszkodzona kopia')
  334 |   })
  335 |   await test.step('something put into the copy, and a file of it somebody worked on', async () => {
  336 |     const r = await move(path, target, {
  337 |       at: 'copied',
  338 |       then: () => {
  339 |         writeFileSync(join(temporary(), 'Pusty', 'obcy.txt'), 'cudze')
  340 |         appendFileSync(join(temporary(), 'duży 2.bin'), 'poprawka')
  341 |       }
  342 |     })
  343 |     console.log(r.error)
  344 |     expect(r).toMatchObject({ type: 'move.failed', error: expect.stringContaining('Nie cała kopia dała się usunąć, została:') })
  345 |     untouched(path, before, 'obcy plik: oryginał się zmienił')
  346 |     const stayed = temporary()
  347 |     expect(String(r.error)).toContain(stayed)
  348 |     expect(readdirSync(stayed).sort()).toEqual(['Pusty', 'duży 2.bin'].sort())
  349 |     expect(readdirSync(join(stayed, 'Pusty'))).toEqual(['obcy.txt'])
  350 |     expect(statSync(join(stayed, 'duży 2.bin')).size).toBe(statSync(`${path}\\duży 2.bin`).size + 8)
  351 |     expect(await left()).toEqual([stayed])
  352 |     rmSync(stayed, { recursive: true })
  353 |     expect(await left()).toEqual([])
  354 |     clean('obcy plik')
  355 |   })
  356 |   await test.step('a file of the ready copy open for a while', async () => {
  357 |     const r = await move(path, target, {
  358 |       at: 'ready',
  359 |       then: () => {
  360 |         const file = openSync(join(temporary(), 'duży 2.bin'), 'r')
  361 |         setTimeout(() => closeSync(file), 8000)
  362 |       }
  363 |     })
  364 |     expect(r).toMatchObject({ type: 'move.done' })
  365 |     wipe(target)
  366 |   })
  367 |   await test.step('a file of the ready copy that stays open', async () => {
  368 |     let file = 0
  369 |     const r = await move(path, target, { at: 'ready', then: () => void (file = openSync(join(temporary(), 'duży 2.bin'), 'r')) })
  370 |     closeSync(file)
  371 |     expect(r).toMatchObject({ type: 'move.failed', code: 'uzywane', error: expect.stringContaining('Kopia jest gotowa') })
  372 |     const stayed = temporary()
  373 |     expect(String(r.error)).toContain(`Kopia leży tutaj: „${stayed}”.`)
  374 |     same(picture(stayed), picture(path), 'gotowa kopia bez nazwy')
  375 |     expect(await left()).toEqual([stayed])
  376 |     wipe(stayed)
  377 |     clean('otwarta kopia')
  378 |   })
  379 |   await test.step('cancelling', async () => {
  380 |     const started = await agent.ask('move.start', { path, to: target, test: { ...LIMITS, pause: 'copied' } })
  381 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  382 |     const second = await agent.ask('move.start', { path, to: target, test: LIMITS })
  383 |     expect(second).toMatchObject({ ok: false, code: 'zajete' })
  384 |     const other = Agent.open('helper-test')
  385 |     await other.ask('init')
  386 |     expect(await other.ask('move.start', { path, to: `${DISK}drugie okno`, test: LIMITS })).toMatchObject({ ok: false, code: 'zajete' })
  387 |     // Work under way is not something left behind.
  388 |     expect(await other.ask('move.left')).toMatchObject({ ok: false, code: 'zajete' })
  389 |     await other.close()
  390 |     expect(await agent.ask('move.cancel', { moveId: started.moveId })).toMatchObject({ ok: true })
  391 |     expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.cancelled' })
  392 |     clean('przerwanie')
  393 |   })
  394 |   await test.step('the name taken in the last moment', async () => {
  395 |     const r = await move(path, target, { at: 'ready', then: () => writeFileSync(target, 'cudze') })
  396 |     expect(r).toMatchObject({ type: 'move.failed', code: 'odmowa' })
  397 |     expect(statSync(target).size).toBe(5)
  398 |     rmSync(target)
  399 |     clean('zajęta nazwa')
  400 |   })
  401 |   await test.step('the disk goes away', async () => {
  402 |     const r = await move(path, target, { at: 'copied', then: detach })
  403 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  404 |     console.log(r.error)
  405 |     untouched(path, before, 'odłączony dysk: oryginał się zmienił')
  406 |     // Remembered also while the disk is away.
  407 |     expect(await left()).toEqual([])
  408 |     await agent.close()
  409 |     attach()
  410 |     expect(leftovers()).toHaveLength(1)
  411 |     await fresh()
  412 |     expect(await left()).toEqual([temporary()])
  413 |     wipe(temporary())
  414 |     expect(existsSync(target)).toBe(false)
  415 |   })
  416 | })
  417 | 
  418 | test('a change of the original on the way is noticed', async () => {
  419 |   const path = tree('Zmieniany', 8)
  420 |   await fresh()
  421 |   const file = `${path}\\plik 65536.bin`
```