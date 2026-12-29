# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-start.spec.ts >> pomiar startu: zegar przestawiony w trakcie odbiera wynikowi zalogowanie, a nie resztę
- Location: tests\windows\system-start.spec.ts:246:1

# Error details

```
Error: Windows sam cofnął zegar, więc ten test niczego nie sprawdził

expect(received).toBeGreaterThan(expected)

Expected: > 5000
Received:   -0.103271484375
```

# Test source

```ts
  158 |   expect(r.startKind).toBe('pelny')
  159 |   expect(r.at + r.firstMs).toBeGreaterThan(Date.now() - 120_000)
  160 |   expect(r.at).toBeGreaterThan(started - 5000)
  161 |   expect(Math.abs(r.startedAt! - started)).toBeLessThan(60_000)
  162 | 
  163 |   const mine = r.rows.find((x) => x.pid === busy.pid)!
  164 |   expect(mine, 'program, który skończył się przed końcem pomiaru').toMatchObject({ ended: true, program: expect.stringMatching(/powershell\.exe$/i) as unknown, services: [] })
  165 |   expect(mine.cpuMs).toBeGreaterThan(1000)
  166 |   expect(mine.readBytes).toBeGreaterThan(50e6)
  167 |   expect(mine.startedMs).toBeGreaterThan(r.firstMs)
  168 |   expect(r.rows.map((x) => x.cpuMs)).toEqual(r.rows.map((x) => x.cpuMs).sort((a, b) => b - a))
  169 |   // What the measurement itself takes: less than 2% of the processor.
  170 |   const self = r.rows.find((x) => x.program?.toLowerCase() === PROGRAM.toLowerCase())
  171 |   expect(self, 'wiersz samego pomiaru').toBeDefined()
  172 |   console.log(`sam pomiar: ${self!.cpuMs} ms procesora, ${self!.memory} B pamięci`)
  173 |   expect(self!.cpuMs / (r.lengthMs - r.firstMs) / r.cores).toBeLessThan(0.02)
  174 | 
  175 |   // Its number is spent: nobody measures by it a second time.
  176 |   const again = run(PROGRAM, ['boot-run', file!.replace('.json', '')])
  177 |   expect(again.code).toBe(0)
  178 |   expect(results()).toEqual([file])
  179 | })
  180 | 
  181 | test('pomiar startu: przerwany jest rozliczony przy następnym starcie usługi i nie mierzy drugi raz', async () => {
  182 |   await begun()
  183 |   for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  184 |   await stopService(TEST)
  185 |   await startService(TEST)
  186 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  187 |   const cut = await ask('state')
  188 |   expect(cut).toMatchObject({ ok: true, armed: false, armedAt: null, running: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  189 |   // The sentence stays until the person asks for another one or closes it.
  190 |   await stopService(TEST)
  191 |   expect(await ask('state')).toMatchObject({ trouble: cut.trouble })
  192 | 
  193 |   // The next sign-in comes before anybody opens the program.
  194 |   rmSync(RESULTS, { recursive: true, force: true })
  195 |   await begun()
  196 |   await stopService(TEST)
  197 |   for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  198 |   await until('zadanie dalej działa', () => ps(`(Get-ScheduledTask -TaskPath '\\RegulatedSpace Test\\').State`), (s) => s === 'Ready')
  199 |   signIn()
  200 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  201 |   expect(await ask('state')).toMatchObject({ armed: false, running: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  202 |   expect(results()).toEqual([])
  203 |   expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  204 | })
  205 | 
  206 | test('pomiar startu: gdy usługi nie było przy końcu, zadanie znika przy jej starcie, a wynik zostaje', async () => {
  207 |   await begun()
  208 |   await stopService(TEST)
  209 |   run('sc.exe', ['config', TEST.service, 'start=', 'disabled'])
  210 |   try {
  211 |     await until('brak wyniku', () => results(), (f) => f.length === 1)
  212 |     await until('agent został', measuring, (p) => p.length === 0, 90_000)
  213 |     expect(tasks()).toHaveLength(1)
  214 |   } finally {
  215 |     run('sc.exe', ['config', TEST.service, 'start=', 'demand'])
  216 |   }
  217 |   await startService(TEST)
  218 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  219 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  220 |   expect(results()).toHaveLength(1)
  221 | })
  222 | 
  223 | test('pomiar startu: „Anuluj” w trakcie kończy pomiar i usuwa zadanie', async () => {
  224 |   await begun()
  225 |   expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  226 |   expect(existsSync(TASKS)).toBe(false)
  227 |   await until('agent został', measuring, (p) => p.length === 0)
  228 |   expect(results()).toEqual([])
  229 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  230 | })
  231 | 
  232 | test('pomiar startu: spokojny komputer kończy pomiar przed czasem', async () => {
  233 |   // Machines of CI are never calm: with this file the test build takes any load for calm, and ten seconds for enough.
  234 |   mkdirSync(RESULTS, { recursive: true })
  235 |   writeFileSync(`${RESULTS}\\cisza`, '')
  236 |   await begun()
  237 |   const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  238 |   const r = resultOf(file!)
  239 |   expect(r).toMatchObject({ calmMs: r.firstMs, gaps: [] })
  240 |   expect(r.lengthMs - r.firstMs).toBeGreaterThanOrEqual(10_000)
  241 |   expect(r.lengthMs - r.firstMs).toBeLessThan(18_000)
  242 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  243 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  244 | })
  245 | 
  246 | test('pomiar startu: zegar przestawiony w trakcie odbiera wynikowi zalogowanie, a nie resztę', async () => {
  247 |   await begun()
  248 |   const clock = (): number => Date.now() - performance.now()
  249 |   const before = clock()
  250 |   ps(`Set-Date -Adjust '00:00:10' | Out-Null`)
  251 |   let moved = 0
  252 |   try {
  253 |     await until('brak wyniku', () => results(), (f) => f.length === 1)
  254 |     moved = clock() - before
  255 |   } finally {
  256 |     if (clock() - before > 5000) ps(`Set-Date -Adjust '-00:00:10' | Out-Null`)
  257 |   }
> 258 |   expect(moved, 'Windows sam cofnął zegar, więc ten test niczego nie sprawdził').toBeGreaterThan(5000)
      |                                                                                  ^ Error: Windows sam cofnął zegar, więc ten test niczego nie sprawdził
  259 |   const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
  260 |   expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('przestawiono zegar')] })
  261 |   expect(r.points[0]!.t).toBeLessThan(5000)
  262 |   expect(r.lengthMs).toBeGreaterThanOrEqual(20_000)
  263 |   expect(r.rows.length).toBeGreaterThan(5)
  264 |   for (const x of r.rows) expect(x.startedMs === null || (x.startedMs > 0 && x.startedMs <= r.lengthMs), JSON.stringify(x)).toBe(true)
  265 | })
  266 | 
  267 | test('pomiar startu: gdy Windows nie uruchomił programu, mówi to z kodem', async () => {
  268 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  269 |   renameSync(PROGRAM, `${PROGRAM}.na-bok`)
  270 |   try {
  271 |     ps(`Start-ScheduledTask -TaskPath '\\RegulatedSpace Test\\' -TaskName '${tasks()[0]!.name}' -ErrorAction SilentlyContinue`)
  272 |     const said = await until('nic nie powiedział', () => ask('state'), (r) => r.trouble !== null)
  273 |     expect(said).toMatchObject({ armed: false, running: false, left: false, trouble: expect.stringContaining('Windows nie uruchomił programu, który mierzy start (0x80070002)') as unknown })
  274 |   } finally {
  275 |     renameSync(`${PROGRAM}.na-bok`, PROGRAM)
  276 |   }
  277 |   expect(existsSync(TASKS)).toBe(false)
  278 | })
  279 | 
  280 | test('pomiar startu: zadania, którego Windows nie oddaje, nikt nie gubi, także po odinstalowaniu pomocnika', async () => {
  281 |   await begun()
  282 |   for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  283 |   writeFileSync(HOLDS, '')
  284 |   const left = await until('pomiar dalej trwa', () => ask('state'), (r) => r.running === false)
  285 |   expect(left).toMatchObject({ ok: true, armed: false, left: true, trouble: expect.stringContaining('nie udało się usunąć') as unknown })
  286 |   expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad' })
  287 |   expect(await ask('disarm')).toMatchObject({ ok: false, code: 'blad' })
  288 |   expect(tasks()).toHaveLength(1)
  289 |   rmSync(HOLDS)
  290 |   expect(await ask('state')).toMatchObject({ ok: true, left: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  291 |   expect(existsSync(TASKS)).toBe(false)
  292 | 
  293 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  294 |   writeFileSync(HOLDS, '')
  295 |   const removed = setup('helper-test', 'remove')
  296 |   // The exit code the window turns into a sentence: gone, but its task is still in the scheduler.
  297 |   expect(removed.code, removed.out).toBe(28)
  298 |   expect(service(TEST).exists).toBe(false)
  299 |   expect(existsSync(TEST.data)).toBe(false)
  300 |   expect(tasks()).toHaveLength(1)
  301 |   // Nobody remembers this one any more, and the next helper removes it as soon as it runs.
  302 |   expect(install().code).toBe(0)
  303 |   await startService(TEST)
  304 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  305 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  306 | })
  307 | 
  308 | test('pomiar startu: zamówiony przed aktualizacją pomocnika mierzy już nowa wersja', async () => {
  309 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  310 |   const updated = install('helper-test-next')
  311 |   expect(updated.code, updated.out).toBe(0)
  312 |   const next = Agent.open('helper-test-next')
  313 |   try {
  314 |     expect(versionOf(PROGRAM)).toBe('9.9.9')
  315 |     expect(await next.service('bootrun.state')).toMatchObject({ ok: true, armed: true })
  316 |     signIn()
  317 |     const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  318 |     expect(resultOf(file!)).toMatchObject({ format: 1, gaps: [] })
  319 |     await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  320 |     expect(await next.service('bootrun.state')).toMatchObject({ ok: true, ...NONE })
  321 |   } finally {
  322 |     await next.close()
  323 |     setup('helper-test-next', 'remove')
  324 |     expect(install().code).toBe(0)
  325 |   }
  326 | })
  327 | 
  328 | test('pomiar startu: aktualizacja pomocnika go nie przerywa, a odinstalowanie zabiera zadanie', async () => {
  329 |   await begun()
  330 |   const updated = install()
  331 |   expect(updated.code, updated.out).toBe(0)
  332 |   await until('brak wyniku', () => results(), (f) => f.length === 1)
  333 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  334 |   await until('agent został', measuring, (p) => p.length === 0)
  335 | 
  336 |   // A helper from before the measurement has no such program: it says so, and an update that fails leaves it as it was.
  337 |   await stopService(TEST)
  338 |   ps(`Get-ChildItem '${TEST.programs}' -Filter 'rs-agent.exe*' | Remove-Item -Force`)
  339 |   expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Zainstaluj pomocnika jeszcze raz') as unknown })
  340 |   const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  341 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  342 |   expect(failed.code, failed.out).toBe(18)
  343 |   expect(programs()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  344 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  345 |   expect(install().code).toBe(0)
  346 |   expect(programs()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  347 | 
  348 |   // Removed while it waits, and while it measures.
  349 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  350 |   let removed = setup('helper-test', 'remove')
  351 |   expect(removed.code, removed.out).toBe(0)
  352 |   expect(existsSync(TASKS)).toBe(false)
  353 |   expect(existsSync(TEST.data)).toBe(false)
  354 |   expect(install().code).toBe(0)
  355 |   rmSync(RESULTS, { recursive: true, force: true })
  356 |   await begun()
  357 |   removed = setup('helper-test', 'remove')
  358 |   expect(removed.code, removed.out).toBe(0)
```