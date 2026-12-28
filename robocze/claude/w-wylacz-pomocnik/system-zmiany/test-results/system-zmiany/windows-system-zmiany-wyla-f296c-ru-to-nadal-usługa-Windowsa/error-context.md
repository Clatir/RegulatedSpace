# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> usługa Windowsa spoza jego folderu to nadal usługa Windowsa
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:333:1

# Error details

```
Error: C:\rs-test\miejsce\wylaczanie\rs skladnik.exe

expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 3

  Object {
-   "changeable": "nie",
-   "why": StringContaining "spoza sprawdzonej listy",
-   "windows": true,
+   "changeable": "tak",
+   "why": null,
+   "windows": false,
  }
```

# Test source

```ts
  244 |   expect(back.trouble).toMatch(sentence)
  245 |   expect(startOf('RsWylA')).toBe('AUTO_START')
  246 |   expect(await told(gone.id)).toMatchObject({ state: 'undone', trouble: back.trouble })
  247 |   rmSync(`${own}.bak`, { force: true })
  248 | })
  249 | 
  250 | test('usługa z listy chronionej: jeden bilet na start razem z zatrzymaniem i jeden na cofnięcie', async () => {
  251 |   await dropServices()
  252 |   const id = makeService('RsWylStraz', GUARDED, 'auto')
  253 |   await begin('RsWylStraz')
  254 |   await refused('service.stop', { target: id }, 'ostrzezenie', 'Tailscale')
  255 |   await refused('service.set', { target: id, start: 'disabled', stopNow: true }, 'ostrzezenie', 'Tailscale')
  256 |   const t = await ticket('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'wyłączenie i zatrzymanie teraz')
  257 |   expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['AUTO_START', true])
  258 |   expect(await consent(t)).toMatchObject({ ok: true })
  259 |   expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['DISABLED', false])
  260 |   const c = (await told(String(t.changeId)))!
  261 |   expect(c).toMatchObject({ state: 'active' })
  262 |   expect(c).not.toHaveProperty('trouble')
  263 |   expect(await consent(await ticket('change.undo', { changeId: c.id }, 'Cofnij zmianę usługi'))).toMatchObject({ ok: true })
  264 |   expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['AUTO_START', true])
  265 | 
  266 |   const stop = await ticket('service.stop', { target: id, ack: true }, 'Zatrzymaj usługę RS usługa RsWylStraz (RsWylStraz)')
  267 |   expect(stop).not.toHaveProperty('changeId')
  268 |   expect(runs('RsWylStraz')).toBe(true)
  269 |   expect(await consent(stop)).toMatchObject({ ok: true })
  270 |   expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['AUTO_START', false])
  271 |   expect(await consent(stop)).toMatchObject({ ok: false, code: 'brak' })
  272 | 
  273 |   // Another service needs it: nobody is asked for a consent to stop it, and the change with a consent keeps the sentence.
  274 |   makeService('RsWylB', PROGRAM, 'demand', 'service', 'RsWylStraz')
  275 |   await begin('RsWylB')
  276 |   const needed = await ask('service.stop', { target: id, ack: true })
  277 |   expect(needed).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  278 |   expect(needed).not.toHaveProperty('ticketId')
  279 |   const kept = await ticket('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'RsWylStraz')
  280 |   expect(await consent(kept)).toMatchObject({ ok: true })
  281 |   expect(await told(String(kept.changeId))).toMatchObject({ state: 'active', trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  282 |   expect([startOf('RsWylStraz'), runs('RsWylStraz')]).toEqual(['DISABLED', true])
  283 |   expect(await consent(await ticket('change.undo', { changeId: kept.changeId }, 'Cofnij'))).toMatchObject({ ok: true })
  284 |   expect(await told(String(kept.changeId))).not.toHaveProperty('trouble')
  285 | })
  286 | 
  287 | test('odmowy przy usługach: sterownik, Windows, zabezpieczenia, pomocnik, złe argumenty', async () => {
  288 |   await dropServices()
  289 |   for (const target of ['', 'service:', 'service:a\\b', 'task:\\x', null, 5]) await refused('service.stop', { target }, 'argument')
  290 |   await refused('service.stop', { target: 'service:NieMaTakiej' }, 'brak')
  291 |   for (const [key, word] of [['Tcpip', 'sterownik'], ['WinDefend', 'zabezpieczeń'], ['Dhcp', 'spoza sprawdzonej listy'], ['Spooler', 'czeka na zatwierdzenie'], [TEST.service, 'pomocnik']] as const) {
  292 |     await refused('service.stop', { target: `service:${key}`, ack: true }, 'odmowa', word)
  293 |     await refused('service.set', { target: `service:${key}`, start: 'disabled', stopNow: true, ack: true }, 'odmowa', word)
  294 |   }
  295 |   const id = makeService('RsWylA', SECURITY, 'auto')
  296 |   await begin('RsWylA')
  297 |   for (const [cmd, more] of [['service.stop', {}], ['service.set', { start: 'disabled', stopNow: true }]] as const) await refused(cmd, { target: id, ack: true, ...more }, 'odmowa', 'zabezpieczeń')
  298 |   expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', true])
  299 |   await dropServices()
  300 |   const plain = makeService('RsWylA', PROGRAM, 'auto')
  301 |   for (const stopNow of ['true', 1, null]) await refused('service.set', { target: plain, start: 'disabled', stopNow }, 'argument')
  302 |   expect(startOf('RsWylA')).toBe('AUTO_START')
  303 | })
  304 | 
  305 | test('usługa, którą zdradza tylko wydawca, to zabezpieczenia; nieodczytany wydawca nie znaczy „nie chroniona”', async () => {
  306 |   await dropServices()
  307 |   const id = makeService('RsWylA', HEIMDAL, 'auto')
  308 |   await begin('RsWylA')
  309 |   const both = async (code: string, word: string): Promise<void> => {
  310 |     for (const ack of [false, true]) {
  311 |       await refused('service.stop', { target: id, ack }, code, word)
  312 |       await refused('service.set', { target: id, start: 'disabled', stopNow: true, ack }, code, word)
  313 |     }
  314 |   }
  315 |   await both('odmowa', 'zabezpieczeń')
  316 |   expect(await listed(id)).toMatchObject({ publisher: 'Heimdal Security A/S', changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  317 |   await held(HEIMDAL, async () => {
  318 |     await both('zajete', UNKNOWN)
  319 |     expect(await listed(id)).toMatchObject({ publisher: null, changeable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown, protected: { id: 'nie-wiadomo' } })
  320 |   })
  321 |   expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', true])
  322 | 
  323 |   // An ordinary one waits only as long as its file is held.
  324 |   await dropServices()
  325 |   makeService('RsWylA', PROGRAM, 'auto')
  326 |   await begin('RsWylA')
  327 |   await held(PROGRAM, () => both('zajete', UNKNOWN))
  328 |   expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', true])
  329 |   expect(await listed(id)).toMatchObject({ changeable: 'tak', protected: null })
  330 |   expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
  331 | })
  332 | 
  333 | test('usługa Windowsa spoza jego folderu to nadal usługa Windowsa', async () => {
  334 |   const folders = ['C:\\Program Files\\Windows RS', 'C:\\Program Files (x86)\\Windows RS']
  335 |   try {
  336 |     for (const program of [BUILT, ...folders.map((d) => `${d}\\rs program.exe`)]) {
  337 |       await dropServices()
  338 |       if (program !== BUILT) {
  339 |         mkdirSync(program.slice(0, program.lastIndexOf('\\')), { recursive: true })
  340 |         copyFileSync(RAW, program)
  341 |       }
  342 |       const id = makeService('RsWylA', program, 'auto'), running = program !== BUILT
  343 |       if (running) await begin('RsWylA')
> 344 |       expect(await listed(id), program).toMatchObject({ windows: true, changeable: 'nie', why: expect.stringContaining('spoza sprawdzonej listy') as unknown })
      |                                         ^ Error: C:\rs-test\miejsce\wylaczanie\rs skladnik.exe
  345 |       await refused('service.stop', { target: id, ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  346 |       await refused('service.set', { target: id, start: 'disabled', stopNow: true, ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  347 |       expect([startOf('RsWylA'), runs('RsWylA')]).toEqual(['AUTO_START', running])
  348 |     }
  349 |   } finally {
  350 |     await dropServices()
  351 |     for (const d of folders) rmSync(d, { recursive: true, force: true })
  352 |   }
  353 | 
  354 |   // The real ones of this machine, read by Windows' own tools.
  355 |   const outside = ((await agent.ask('services.list')).entries as ServiceEntry[]).filter((s) => s.program && !s.program.toLowerCase().startsWith('c:\\windows\\'))
  356 |   writeFileSync(`${HERE}\\pliki.json`, JSON.stringify(outside.map((s) => s.program)))
  357 |   const versions = JSON.parse(ps(`ConvertTo-Json -Compress @(Get-Content '${HERE}\\pliki.json' -Raw -Encoding UTF8 | ConvertFrom-Json | % { $_ } | % { $v = (Get-Item -LiteralPath $_).VersionInfo; "$($v.CompanyName)|$($v.FileVersion)" })`)) as string[]
  358 |   expect(versions.length).toBe(outside.length)
  359 |   const ofMicrosoft = outside.map((s, i) => ({ ...s, says: versions[i]! })).filter((s) => s.says.startsWith('Microsoft'))
  360 |   console.log(ofMicrosoft.map((s) => `${s.windows ? 'Windows' : 'program'} ${s.changeable} ${s.key}: ${s.program} [${s.says}]`).join('\n'))
  361 |   for (const s of ofMicrosoft) expect(s.windows, `${s.key} ${s.program}`).toBe(/WinBuild/i.test(s.says) || /^c:\\program files( \(x86\))?\\windows /i.test(s.program!))
  362 | })
  363 | 
  364 | test('autostart i zadania: nieodczytany wydawca wstrzymuje zmianę, a brak pliku i aplikacja ze Sklepu nie', async () => {
  365 |   const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', target = 'run-user:RS wyłączanie', alias = `${HERE}\\WindowsApps\\rs sklep.exe`
  366 |   const entry = async (): Promise<StartupEntry> => ((await agent.ask('startup.list')).entries as StartupEntry[]).find((e) => e.id === target)!
  367 |   const starts = (program: string): string => raw('set', 'HKCU', RUN, 'RS wyłączanie', `1:${Buffer.from(`"${program}"\0`, 'utf16le').toString('hex')}`)
  368 |   const task = async (program: string): Promise<TaskEntry> => {
  369 |     ps(`Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'wydawca' -Action (New-ScheduledTaskAction -Execute '${program}') -Force | Out-Null`)
  370 |     return ((await agent.ask('tasks.list')).entries as TaskEntry[]).find((t) => t.path === `${TASKS}\\wydawca`)!
  371 |   }
  372 |   mkdirSync(`${HERE}\\WindowsApps`, { recursive: true })
  373 |   rmSync(alias, { force: true })
  374 |   raw('alias', alias)
  375 |   try {
  376 |     starts(HEIMDAL)
  377 |     expect(await entry()).toMatchObject({ program: HEIMDAL, protected: { id: 'zabezpieczenia' } })
  378 |     await refused('startup.set', { target, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  379 |     await held(HEIMDAL, async () => {
  380 |       expect(await entry()).toMatchObject({ protected: { id: 'nie-wiadomo', warning: expect.stringContaining(UNKNOWN) as unknown } })
  381 |       await refused('startup.set', { target, state: 'off', ack: true }, 'zajete', UNKNOWN)
  382 |       await refused('startup.set', { target, state: 'delay', minutes: 2, ack: true }, 'zajete', UNKNOWN)
  383 |     })
  384 |     for (const program of [PROGRAM, alias, `${HERE}\\nie ma takiego.exe`]) {
  385 |       starts(program)
  386 |       expect(await entry(), program).toMatchObject({ protected: null })
  387 |       await done('change.undo', { changeId: (await done('startup.set', { target, state: 'off' })).id })
  388 |     }
  389 | 
  390 |     expect(await task(HEIMDAL)).toMatchObject({ protected: { id: 'zabezpieczenia' } })
  391 |     const t = `task:${TASKS}\\wydawca`
  392 |     await refused('task.set', { target: t, enabled: false, ack: true }, 'odmowa', 'zabezpieczeń')
  393 |     await held(HEIMDAL, async () => {
  394 |       expect(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((x) => x.id === t)).toMatchObject({ protected: { id: 'nie-wiadomo' } })
  395 |       await refused('task.set', { target: t, enabled: false, ack: true }, 'zajete', UNKNOWN)
  396 |     })
  397 |     expect(await task(PROGRAM)).toMatchObject({ protected: null })
  398 |     await done('change.undo', { changeId: (await done('task.set', { target: t, enabled: false })).id })
  399 |   } finally {
  400 |     raw('set', 'HKCU', RUN, 'RS wyłączanie', '-')
  401 |     raw('tasks-drop', TASKS)
  402 |     rmSync(alias, { force: true })
  403 |   }
  404 | })
  405 | 
  406 | // ------------------------------------------------------------------ processes
  407 | 
  408 | const rows = async (): Promise<ProcessRow[]> => {
  409 |   const r = await agent.ask('processes.sample', { ms: 500 })
  410 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  411 |   return r.rows as ProcessRow[]
  412 | }
  413 | async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  414 |   let found: ProcessRow | undefined
  415 |   await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  416 |   return found!
  417 | }
  418 | function alive(pid: number): boolean {
  419 |   try {
  420 |     return process.kill(pid, 0)
  421 |   } catch (e) {
  422 |     return (e as NodeJS.ErrnoException).code === 'EPERM'
  423 |   }
  424 | }
  425 | async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  426 |   const { pid } = spawn(file, args, { stdio: 'ignore' })
  427 |   return rowOf((r) => r.pid === pid && r.windows === 2)
  428 | }
  429 | const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })
  430 | 
  431 | test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
  432 |   dropPrograms()
  433 |   const row = await openWindows(WINDOWS)
  434 |   expect(row).toMatchObject({ program: WINDOWS, born: expect.stringMatching(/^\d{18}$/) as unknown, endable: 'tak', why: null, protected: null, service: null, windows: 2 })
  435 |   // An old number with another birth is another process.
  436 |   for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
  437 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
  438 |     await refused('process.ticket', { pid: row.pid, born }, 'brak')
  439 |   }
  440 |   expect(alive(row.pid)).toBe(true)
  441 |   const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  442 |   expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  443 |   expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  444 |   expect(alive(row.pid)).toBe(false)
```