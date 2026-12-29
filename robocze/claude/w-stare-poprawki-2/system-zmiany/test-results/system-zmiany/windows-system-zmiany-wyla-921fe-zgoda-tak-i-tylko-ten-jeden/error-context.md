# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> proces konta Windowsa: konto go nie zakończy, zgoda tak, i tylko ten jeden
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:395:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
-   "endable": "zgoda",
-   "why": StringContaining "zgod",
+   "endable": "tak",
+   "why": null,
    "windows": 0,
  }
```

# Test source

```ts
  305 |   for (const born of [undefined, '', '1', `${row.born.slice(0, -1)}${row.born.endsWith('0') ? 1 : 0}`]) {
  306 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { pid: row.pid, born }), 'brak')
  307 |     await refused('process.ticket', { pid: row.pid, born }, 'brak')
  308 |   }
  309 |   expect(alive(row.pid)).toBe(true)
  310 |   const below = (await rows()).filter((r) => r.program === WINDOWS && r.pid !== row.pid)
  311 |   expect(below).toMatchObject([{ windows: 0, endable: 'tak' }])
  312 |   expect(await agent.ask('process.close', at(row))).toMatchObject({ ok: true, closed: true })
  313 |   expect(alive(row.pid)).toBe(false)
  314 |   for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, at(row)), 'brak')
  315 | 
  316 |   no(await agent.ask('process.close', at(below[0]!)), 'brak', 'nie ma teraz okna')
  317 |   expect(await agent.ask('process.kill', at(below[0]!))).toMatchObject({ ok: true })
  318 |   expect(alive(below[0]!.pid)).toBe(false)
  319 | 
  320 |   const stays = await openWindows(WINDOWS, 'nie')
  321 |   expect(await agent.ask('process.close', at(stays))).toMatchObject({ ok: true, closed: false })
  322 |   expect(alive(stays.pid)).toBe(true)
  323 |   const child = (await rows()).find((r) => r.program === WINDOWS && r.pid !== stays.pid)!
  324 |   expect(await agent.ask('process.kill', at(stays))).toMatchObject({ ok: true })
  325 |   expect([alive(stays.pid), alive(child.pid)]).toEqual([false, true])
  326 |   dropPrograms()
  327 | })
  328 | 
  329 | test('program Windowsa uruchomiony przez użytkownika można zakończyć', async () => {
  330 |   for (const [file, args] of [['powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600']], ['C:\\Windows\\System32\\wscript.exe', ['//B', `${HERE}\\czekaj.vbs`]]] as const) {
  331 |     ps(`Set-Content '${HERE}\\czekaj.vbs' 'WScript.Sleep 600000'`)
  332 |     const child = spawn(file, args, { stdio: 'ignore' })
  333 |     const row = await rowOf((r) => r.pid === child.pid)
  334 |     expect(row).toMatchObject({ endable: 'tak', why: null })
  335 |     expect(row.program!.toLowerCase()).toContain('c:\\windows\\')
  336 |     expect(await agent.ask('process.kill', at(row))).toMatchObject({ ok: true })
  337 |     expect(alive(row.pid)).toBe(false)
  338 |   }
  339 | })
  340 | 
  341 | test('program z listy chronionej: tylko prośba po ostrzeżeniu; zabezpieczeń nikt nie rusza', async () => {
  342 |   dropPrograms()
  343 |   const row = await openWindows(GUARDED_WINDOWS)
  344 |   expect(row).toMatchObject({ endable: 'nie', protected: { id: 'tailscale' }, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
  345 |   no(await agent.ask('process.kill', at(row)), 'odmowa', 'poprosić o zamknięcie')
  346 |   await refused('process.ticket', at(row), 'odmowa', 'poprosić o zamknięcie')
  347 |   no(await agent.ask('process.close', at(row)), 'ostrzezenie', 'Tailscale')
  348 |   no(await agent.ask('process.close', { ...at(row), ack: 'true' }), 'ostrzezenie')
  349 |   expect(alive(row.pid)).toBe(true)
  350 |   expect(await agent.ask('process.close', { ...at(row), ack: true })).toMatchObject({ ok: true, closed: true })
  351 | 
  352 |   const security = spawn(SECURITY, ['wait'], { stdio: 'ignore' })
  353 |   const theirs = await rowOf((r) => r.pid === security.pid)
  354 |   expect(theirs).toMatchObject({ endable: 'nie', protected: { id: 'zabezpieczenia' } })
  355 |   for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(theirs), ack: true }), 'odmowa', 'zabezpieczeń')
  356 |   await refused('process.ticket', at(theirs), 'odmowa', 'zabezpieczeń')
  357 |   expect(alive(security.pid!)).toBe(true)
  358 |   dropPrograms()
  359 | })
  360 | 
  361 | test('części Windowsa, usługi i nasze programy: nikt ich nie kończy, także z biletem', async () => {
  362 |   await dropServices()
  363 |   const id = makeService('RsWylA', PROGRAM, 'demand')
  364 |   await begin('RsWylA')
  365 |   const all = await rows()
  366 |   const files = (name: string): ProcessRow[] => all.filter((r) => r.program?.toLowerCase().endsWith(`\\${name}`))
  367 |   const parts = ['csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'smss.exe', 'dwm.exe', 'fontdrvhost.exe', 'svchost.exe']
  368 |   for (const name of parts) {
  369 |     const [row] = files(name)
  370 |     expect(row, name).toMatchObject({ endable: 'nie', why: expect.stringMatching(sentence) as unknown })
  371 |     for (const cmd of ['process.close', 'process.kill']) no(await agent.ask(cmd, { ...at(row!), ack: true }), 'odmowa')
  372 |     await refused('process.ticket', at(row!), 'odmowa')
  373 |   }
  374 |   for (const r of all.filter((x) => x.pid === 4 || !x.program)) expect(r).toMatchObject({ endable: 'nie' })
  375 |   // Ours: the agent, the program that started it (here the test) and the service.
  376 |   for (const pid of [agent.child.pid!, process.pid, service(TEST).pid]) {
  377 |     const row = all.find((r) => r.pid === pid)!
  378 |     expect(row, String(pid)).toMatchObject({ endable: 'nie', why: expect.stringContaining('RegulatedSpace') as unknown })
  379 |     no(await agent.ask('process.kill', at(row)), 'odmowa', 'RegulatedSpace')
  380 |   }
  381 |   for (const pid of [agent.child.pid!, service(TEST).pid]) await refused('process.ticket', at(all.find((r) => r.pid === pid)!), 'odmowa', 'RegulatedSpace')
  382 | 
  383 |   const own = all.find((r) => r.pid === service({ ...TEST, service: 'RsWylA' }).pid)!
  384 |   expect(own).toMatchObject({ endable: 'nie', service: id, why: expect.stringContaining('„RS usługa RsWylA”') as unknown })
  385 |   no(await agent.ask('process.kill', at(own)), 'odmowa', 'RS usługa RsWylA')
  386 |   await refused('process.ticket', at(own), 'odmowa', 'RS usługa RsWylA')
  387 |   for (const r of files('svchost.exe')) expect(r.service).toBeNull()
  388 |   expect(runs('RsWylA')).toBe(true)
  389 |   // Outside the place of the test the test build prepares nothing.
  390 |   const other = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 600'], { stdio: 'ignore' })
  391 |   await refused('process.ticket', at(await rowOf((r) => r.pid === other.pid)), 'odmowa-test')
  392 |   other.kill()
  393 | })
  394 | 
  395 | test('proces konta Windowsa: konto go nie zakończy, zgoda tak, i tylko ten jeden', async () => {
  396 |   dropPrograms()
  397 |   raw('tasks-drop', TASKS)
  398 |   const system = async (): Promise<ProcessRow> => {
  399 |     ps(`$a = New-ScheduledTaskAction -Execute '${PROGRAM}' -Argument 'wait'
  400 |       Register-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka' -Action $a -User 'NT AUTHORITY\\SYSTEM' -RunLevel Highest -Force | Out-Null
  401 |       Start-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka'`)
  402 |     return rowOf((r) => r.program === PROGRAM)
  403 |   }
  404 |   const row = await system()
> 405 |   expect(row).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, windows: 0 })
      |               ^ Error: expect(received).toMatchObject(expected)
  406 |   no(await agent.ask('process.kill', at(row)), 'uprawnienia', 'zgoda Windowsa')
  407 |   expect(alive(row.pid)).toBe(true)
  408 |   const t = await ticket('process.ticket', at(row), PROGRAM)
  409 |   expect(t.summary).toContain(String(row.pid))
  410 |   expect(alive(row.pid)).toBe(true)
  411 |   expect(await consent({ ...t, summary: String(t.summary).replace('rs program', 'inny program') })).toMatchObject({ ok: false, code: 'odmowa' })
  412 |   expect(alive(row.pid)).toBe(true)
  413 |   const again = await ticket('process.ticket', at(row), PROGRAM)
  414 |   expect(await consent(again)).toMatchObject({ ok: true })
  415 |   expect(alive(row.pid)).toBe(false)
  416 |   expect(await consent(again)).toMatchObject({ ok: false, code: 'brak' })
  417 |   await refused('process.ticket', at(row), 'brak')
  418 | 
  419 |   // Ended before the consent, and by then another one may have its number.
  420 |   const second = await system()
  421 |   const late = await ticket('process.ticket', at(second), PROGRAM)
  422 |   ps(`Stop-ScheduledTask -TaskPath '${TASKS}\\' -TaskName 'czeka'`)
  423 |   await expect(() => expect(alive(second.pid)).toBe(false)).toPass({ timeout: 20_000 })
  424 |   no(await consent(late), 'brak', 'już się zakończył')
  425 |   raw('tasks-drop', TASKS)
  426 | })
  427 | 
  428 | test('zwykłe konto: cudzy proces tylko ze zgodą, nazwany także wtedy, gdy Windows nie daje go otworzyć', async () => {
  429 |   dropPrograms()
  430 |   const child = spawn(PROGRAM, ['wait'], { stdio: 'ignore' })
  431 |   const row = await rowOf((r) => r.pid === child.pid)
  432 |   const [sample, kill, bad] = agentAs(owner, 'helper-test', [
  433 |     { send: { cmd: 'processes.sample', ms: 500 } },
  434 |     { send: { cmd: 'process.kill', ...at(row) } },
  435 |     { send: { cmd: 'process.kill', pid: row.pid, born: '1' } }
  436 |   ]).answers as [Line, Line, Line]
  437 |   const theirs = sample.rows as ProcessRow[]
  438 |   expect(theirs.find((r) => r.pid === row.pid)).toMatchObject({ endable: 'zgoda', program: PROGRAM })
  439 |   no(kill, 'uprawnienia')
  440 |   no(bad, 'brak')
  441 |   expect(alive(row.pid)).toBe(true)
  442 |   for (const name of ['csrss.exe', 'lsass.exe', 'winlogon.exe']) expect(theirs.filter((r) => r.program?.toLowerCase() === `c:\\windows\\system32\\${name}`).map((r) => r.endable), name).toContain('nie')
  443 |   // Nothing of Windows looks like a program one could end.
  444 |   console.log(theirs.filter((r) => r.endable !== 'nie').map((r) => `${r.endable} ${r.program}`).join('\n'))
  445 |   expect(theirs.filter((r) => r.endable !== 'nie' && !r.program)).toEqual([])
  446 |   child.kill()
  447 | })
  448 | 
  449 | // ------------------------------------------------------------------ add-ons of Explorer
  450 | 
  451 | const [ON_FILE, ON_FOLDER] = ['{7A1F0C52-51D0-4A0E-9A53-0D5A5B0F1C01}', '{7A1F0C52-51D0-4A0E-9A53-0D5A5B0F1C02}']
  452 | const BLOCKED = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked'
  453 | const EMPTY = '1:0000'
  454 | 
  455 | /** `hive`: for all accounts or only for this one. */
  456 | function addon(hive: 'HKLM' | 'HKCU', library: string): void {
  457 |   if (!existsSync(library)) {
  458 |     mkdirSync(library.slice(0, library.lastIndexOf('\\')), { recursive: true })
  459 |     expect(run(CSC, ['/nologo', '/target:library', '/codepage:65001', `/out:${library}`, 'helper\\tests\\slow-windows\\Addon.cs'])).toMatchObject({ code: 0 })
  460 |   }
  461 |   dropAddon()
  462 |   ps(`foreach ($x in @('${ON_FILE}', 'RsAddon.OnFile', '*'), @('${ON_FOLDER}', 'RsAddon.OnFolder', 'Directory')) {
  463 |       $k = [Microsoft.Win32.Registry]::${hive === 'HKLM' ? 'LocalMachine' : 'CurrentUser'}.CreateSubKey("SOFTWARE\\Classes\\CLSID\\$($x[0])\\InprocServer32")
  464 |       $k.SetValue('', 'mscoree.dll')
  465 |       foreach ($v in @('ThreadingModel', 'Both'), @('Class', $x[1]), @('Assembly', 'RsAddon, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null'), @('RuntimeVersion', 'v4.0.30319'), @('CodeBase', 'file:///${library.replaceAll('\\', '/')}')) { $k.SetValue($v[0], $v[1]) }
  466 |       [Microsoft.Win32.Registry]::SetValue("${hive === 'HKLM' ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER'}\\SOFTWARE\\Classes\\$($x[2])\\shellex\\ContextMenuHandlers\\RsDodatek", '', $x[0]) }
  467 |     New-Item '${HERE}\\folder' -ItemType Directory -Force | Out-Null; Set-Content '${HERE}\\plik.txt' x`)
  468 | }
  469 | function dropAddon(): void {
  470 |   for (const hive of ['HKLM', 'HKCU']) {
  471 |     for (const id of [ON_FILE, ON_FOLDER]) {
  472 |       raw('remove', hive, `SOFTWARE\\Classes\\CLSID\\${id}`)
  473 |       if (ps(`Test-Path '${hive}:\\${BLOCKED}'`) === 'True') raw('set', hive, BLOCKED, id, '-')
  474 |     }
  475 |     for (const c of ['*', 'Directory']) raw('remove', hive, `SOFTWARE\\Classes\\${c}\\shellex\\ContextMenuHandlers\\RsDodatek`)
  476 |   }
  477 | }
  478 | /** What the menu of the right button has, in a new process: one that already runs goes on with what it has read. */
  479 | const menus = (): string[] =>
  480 |   ps(`$s = New-Object -ComObject Shell.Application; foreach ($n in 'plik.txt', 'folder') { $s.NameSpace('${HERE}').ParseName($n).Verbs() | % { $_.Name } | ? { $_ -like 'RS na*' } }; exit 0`).split(/\r?\n/).filter(Boolean)
  481 | const own = async (): Promise<AddonEntry | undefined> => ((await agent.ask('addons.list')).entries as AddonEntry[]).find((e) => e.name === 'RS dodatek')
  482 | const blocked = (hive = 'HKCU'): string[] => [ON_FILE, ON_FOLDER].map((id) => (ps(`Test-Path '${hive}:\\${BLOCKED}'`) === 'True' ? raw('get', hive, BLOCKED, id) : '-'))
  483 | 
  484 | for (const hive of ['HKLM', 'HKCU'] as const)
  485 |   test(`dodatek Eksploratora (${hive}): znika z menu cały, a „Cofnij” oddaje go bez śladu`, async () => {
  486 |     addon(hive, `${HERE}\\dodatek\\RsAddon.dll`)
  487 |     try {
  488 |       expect(menus()).toEqual(['RS na pliku', 'RS na folderze'])
  489 |       const e = (await own())!
  490 |       expect(e).toMatchObject({ where: 'eksplorator', enabled: true, changeable: 'tak', why: null, changeId: null, program: `${HERE}\\dodatek\\RsAddon.dll` })
  491 |       const c = await done('addon.set', { target: e.id, enabled: false })
  492 |       expect(c).toMatchObject({ what: 'addon', target: e.id, name: 'RS dodatek', state: 'active', delayMinutes: null })
  493 |       expect(c.summary).toMatch(sentence)
  494 |       expect(blocked()).toEqual([EMPTY, EMPTY])
  495 |       expect(blocked('HKLM')).toEqual(['-', '-'])
  496 |       expect(menus()).toEqual([])
  497 |       expect(await own()).toMatchObject({ id: e.id, enabled: false })
  498 |       await refused('addon.set', { target: e.id, enabled: false }, 'odmowa', 'cofnij poprzednią')
  499 | 
  500 |       // Somebody has switched on one half of it.
  501 |       raw('set', 'HKCU', BLOCKED, ON_FOLDER, '-')
  502 |       expect(await told(c.id)).toMatchObject({ state: 'active', trouble: expect.stringMatching(sentence) as unknown })
  503 |       expect(await own()).toMatchObject({ enabled: true })
  504 |       await done('change.undo', { changeId: c.id })
  505 |       expect(await told(c.id)).toMatchObject({ state: 'undone' })
```