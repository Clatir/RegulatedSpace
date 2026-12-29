# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> autostart i zadania: nieodczytany wydawca wstrzymuje zmianę, a brak pliku i aplikacja ze Sklepu nie
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:364:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
    "protected": Object {
-     "id": "zabezpieczenia",
+     "id": "nie-wiadomo",
    },
-   "publisher": "Heimdal Security A/S",
+   "publisher": null,
  }
```

# Test source

```ts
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
  344 |       expect(await listed(id), program).toMatchObject({ windows: true, changeable: 'nie', why: expect.stringContaining('spoza sprawdzonej listy') as unknown })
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
  390 |     // Open for writing in another program it can still be read, and what is no program at all has no maker to look for.
  391 |     const quiet = `${HERE}\\rs cichy.exe`, script = `${HERE}\\rs polecenie.cmd`
  392 |     copyFileSync(RAW, quiet)
  393 |     writeFileSync(script, '@exit')
  394 |     starts(HEIMDAL)
  395 |     await held(HEIMDAL, async () => {
> 396 |       expect(await entry()).toMatchObject({ publisher: 'Heimdal Security A/S', protected: { id: 'zabezpieczenia' } })
      |                             ^ Error: expect(received).toMatchObject(expected)
  397 |       await refused('startup.set', { target, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  398 |     }, 'pisze')
  399 |     for (const program of [quiet, script]) {
  400 |       starts(program)
  401 |       await held(program, async () => {
  402 |         expect(await entry(), program).toMatchObject({ program, protected: null })
  403 |         await done('change.undo', { changeId: (await done('startup.set', { target, state: 'off' })).id })
  404 |       }, 'pisze')
  405 |     }
  406 | 
  407 |     expect(await task(HEIMDAL)).toMatchObject({ protected: { id: 'zabezpieczenia' } })
  408 |     const t = `task:${TASKS}\\wydawca`
  409 |     await refused('task.set', { target: t, enabled: false, ack: true }, 'odmowa', 'zabezpieczeń')
  410 |     await held(HEIMDAL, async () => {
  411 |       expect(((await agent.ask('tasks.list')).entries as TaskEntry[]).find((x) => x.id === t)).toMatchObject({ protected: { id: 'nie-wiadomo' } })
  412 |       await refused('task.set', { target: t, enabled: false, ack: true }, 'zajete', UNKNOWN)
  413 |     })
  414 |     expect(await task(PROGRAM)).toMatchObject({ protected: null })
  415 |     await done('change.undo', { changeId: (await done('task.set', { target: t, enabled: false })).id })
  416 |   } finally {
  417 |     raw('set', 'HKCU', RUN, 'RS wyłączanie', '-')
  418 |     raw('tasks-drop', TASKS)
  419 |     rmSync(alias, { force: true })
  420 |   }
  421 | })
  422 | 
  423 | // ------------------------------------------------------------------ processes
  424 | 
  425 | const rows = async (): Promise<ProcessRow[]> => {
  426 |   const r = await agent.ask('processes.sample', { ms: 500 })
  427 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  428 |   return r.rows as ProcessRow[]
  429 | }
  430 | async function rowOf(what: (r: ProcessRow) => boolean): Promise<ProcessRow> {
  431 |   let found: ProcessRow | undefined
  432 |   await expect(async () => expect((found = (await rows()).find(what))).toBeTruthy()).toPass({ timeout: 30_000 })
  433 |   return found!
  434 | }
  435 | function alive(pid: number): boolean {
  436 |   try {
  437 |     return process.kill(pid, 0)
  438 |   } catch (e) {
  439 |     return (e as NodeJS.ErrnoException).code === 'EPERM'
  440 |   }
  441 | }
  442 | async function openWindows(file: string, ...args: string[]): Promise<ProcessRow> {
  443 |   const { pid } = spawn(file, args, { stdio: 'ignore' })
  444 |   return rowOf((r) => r.pid === pid && r.windows === 2)
  445 | }
  446 | const at = ({ pid, born }: ProcessRow): { pid: number; born: string } => ({ pid, born })
  447 | 
  448 | test('proces z oknami: poproszony o zamknięcie zamyka się albo mówi, że nadal jest; zakończony znika sam jeden', async () => {
  449 |   dropPrograms()
  450 |   const row = await openWindows(WINDOWS)
  451 |   expect(row).toMatchObject({ program: WINDOWS, born: expect.stringMatching(/^\d{18}$/) as unknown, endable: 'tak', why: null, protected: null, service: null, windows: 2 })
  452 |   // An old number with another birth is another process.
  453 |   for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
  454 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
  455 |     await refused('process.ticket', { pid: row.pid, born }, 'brak')
  456 |   }
  457 |   expect(alive(row.pid)).toBe(true)
  458 |   const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  459 |   expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  460 |   expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  461 |   expect(alive(row.pid)).toBe(false)
  462 |   for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, at(row)), 'brak')
  463 | 
  464 |   no(await agent.ask('process.close', at(below[0]!)), 'brak', 'nie ma teraz okna')
  465 |   expect(await agent.ask('process.kill', at(below[0]!))).toMatchObject({ ok: true })
  466 |   expect(alive(below[0]!.pid)).toBe(false)
  467 | 
  468 |   const stays = await openWindows(WINDOWS, 'nie')
  469 |   expect(await agent.ask('process.close', at(stays))).toMatchObject({ ok: true, closed: false })
  470 |   expect(alive(stays.pid)).toBe(true)
  471 |   const child = (await rows()).find((r) => r.program === WINDOWS && r.pid !== stays.pid)!
  472 |   expect(await agent.ask('process.kill', at(stays))).toMatchObject({ ok: true })
  473 |   expect([alive(stays.pid), alive(child.pid)]).toEqual([false, true])
  474 |   dropPrograms()
  475 | })
  476 | 
  477 | test('program Windowsa uruchomiony przez użytkownika można zakończyć', async () => {
  478 |   for (const [file, args] of [['powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600']], ['C:\\Windows\\System32\\wscript.exe', ['//B', `${HERE}\\czekaj.vbs`]]] as const) {
  479 |     writeFileSync(`${HERE}\\czekaj.vbs`, 'WScript.Sleep 600000')
  480 |     const child = spawn(file, args, { stdio: 'ignore' })
  481 |     const row = await rowOf((r) => r.pid === child.pid)
  482 |     expect(row).toMatchObject({ endable: 'tak', why: null })
  483 |     expect(row.program!.toLowerCase()).toContain('c:\\windows\\')
  484 |     expect(await agent.ask('process.kill', at(row))).toMatchObject({ ok: true })
  485 |     expect(alive(row.pid)).toBe(false)
  486 |   }
  487 | })
  488 | 
  489 | test('program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza', async () => {
  490 |   dropPrograms()
  491 |   const row = await openWindows(GUARDED_WINDOWS)
  492 |   expect(row).toMatchObject({ endable: 'nie', protected: { id: 'tailscale' }, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
  493 |   no(await agent.ask('process.kill', at(row)), 'odmowa', 'poprosić o zamknięcie')
  494 |   await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  495 |   no(await agent.ask('process.close', at(row)), 'ostrzezenie', 'Tailscale')
  496 |   no(await agent.ask('process.close', { ...at(row), ack: 'true' }), 'ostrzezenie')
```