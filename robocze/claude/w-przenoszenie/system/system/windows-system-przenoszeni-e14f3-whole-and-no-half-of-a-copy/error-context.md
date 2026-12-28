# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> trouble on the way leaves the original whole and no half of a copy
- Location: tests\windows\system-przenoszenie.spec.ts:225:1

# Error details

```
Error: ENOENT: no such file or directory, lstat 'V:\zapchaj.bin'
```

# Test source

```ts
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
> 238 |     rmSync(`${DISK}zapchaj.bin`)
      |     ^ Error: ENOENT: no such file or directory, lstat 'V:\zapchaj.bin'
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
  279 |     expect(statSync(target).size).toBe(5)
  280 |     rmSync(target)
  281 |     clean('zajęta nazwa')
  282 |   })
  283 |   await test.step('the disk goes away', async () => {
  284 |     const r = await move(path, target, { at: 'copied', then: detach })
  285 |     expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
  286 |     console.log(r.error)
  287 |     same(exact(path), before, 'odłączony dysk: oryginał się zmienił')
  288 |     await agent.close()
  289 |     attach()
  290 |     expect(leftovers()).toHaveLength(1)
  291 |     await fresh()
  292 |     for (let i = 0; i < 100 && leftovers().length > 0; i++) await sleep(100)
  293 |     clean('odłączony dysk')
  294 |     expect(existsSync(target)).toBe(false)
  295 |   })
  296 | })
  297 | 
  298 | test('a change of the original on the way is noticed', async () => {
  299 |   const path = tree('Zmieniany', 8)
  300 |   await fresh()
  301 |   const file = `${path}\\plik 65536.bin`
  302 |   // The same length and the same date: only the content and the moment of the change tell.
  303 |   const secretly = (): void => {
  304 |     ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  305 |   }
  306 |   for (const [at, what] of [['checked', secretly], ['copied', secretly], ['compared', secretly], ['compared', () => writeFileSync(`${path}\\Pusty\\nowy.txt`, 'x')], ['copied', () => rmSync(`${path}\\Pusty\\nowy.txt`)]] as const) {
  307 |     expect(await move(path, `${DISK}Zmieniany`, { at, then: what }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginał zmienił się') })
  308 |     expect(leftovers()).toEqual([])
  309 |     expect(existsSync(`${DISK}Zmieniany`)).toBe(false)
  310 |   }
  311 | })
  312 | 
  313 | test('the program ended at any moment leaves the original whole, and the next start cleans up', async () => {
  314 |   const path = tree('Zabijany', 48)
  315 |   const before = exact(path)
  316 |   const was = picture(path)
  317 |   const target = `${DISK}Zabijany`
  318 |   await fresh()
  319 |   const from = Date.now()
  320 |   expect(await move(path, target)).toMatchObject({ type: 'move.done' })
  321 |   const whole = Date.now() - from
  322 |   rmSync(target, { recursive: true, force: true })
  323 |   await agent.close()
  324 | 
  325 |   const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  326 |   console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  327 |   let state = seed
  328 |   const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  329 |   const seen: Record<string, number> = {}
  330 |   for (let i = 0; i < 36; i++) {
  331 |     const wait = Math.round(random() * whole * 1.05)
  332 |     const killed = Agent.open('helper-test')
  333 |     await killed.ask('init')
  334 |     killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path, to: target, test: LIMITS })}\n`)
  335 |     await sleep(wait)
  336 |     killed.child.kill('SIGKILL')
  337 |     await killed.gone()
  338 |     const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
```