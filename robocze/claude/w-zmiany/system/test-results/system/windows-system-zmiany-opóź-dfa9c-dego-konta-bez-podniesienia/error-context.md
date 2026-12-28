# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> opóźniony wpis wspólny: zadanie dla każdego konta, bez podniesienia
- Location: tests\windows\system-zmiany.spec.ts:322:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "delayMinutes": 3,
    "state": "active",
-   "summary": StringMatching /3 min .*dla wszystkich kont/,
+   "summary": "Program „RS program testowy” uruchamia się 3 min po zalogowaniu zamiast od razu.",
    "target": "run-machine:RS wpis",
  }
```

# Test source

```ts
  231 | 
  232 |     expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  233 |     expect(switchOf(p), p.id).toBe(before)
  234 |     expect(p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)).toBe(starts)
  235 |     expect(await stateOf(c.id)).toBe('undone')
  236 |     await refused('change.undo', { changeId: c.id }, 'brak', 'już cofnięta')
  237 |   }
  238 | })
  239 | 
  240 | test('aplikacja ze Sklepu: wyłączona przez swój stan i przywrócona', async () => {
  241 |   const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  242 |   set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  243 |   set('HKCU', key, 'State', '4:02000000')
  244 |   set('HKCU', key, 'UserEnabledStartupOnce', '4:01000000')
  245 |   const before = raw('dump', 'HKCU', key)
  246 |   expect((await list<StartupEntry>('startup.list')).find((e) => e.id === id)).toMatchObject({ name: 'RS ze Sklepu', enabled: true })
  247 |   await refused('startup.set', { target: id, state: 'delay', minutes: 3 }, 'odmowa', 'Sklepu')
  248 |   const c = await done('startup.set', { target: id, state: 'off' })
  249 |   expect(c).toMatchObject({ name: 'RS ze Sklepu', target: id })
  250 |   expect(get('HKCU', key, 'State')).toBe('4:01000000')
  251 |   await done('change.undo', { changeId: c.id })
  252 |   expect(raw('dump', 'HKCU', key)).toBe(before)
  253 |   for (const [state, word] of [['00000000', 'już wyłączona'], ['01000000', 'już wyłączona'], ['03000000', 'zasady'], ['04000000', 'zasady']] as const) {
  254 |     set('HKCU', key, 'State', `4:${state}`)
  255 |     await refused('startup.set', { target: id, state: 'off' }, 'odmowa', word)
  256 |   }
  257 |   await refused('startup.set', { target: 'store:Rs.Test_abcdefghjkmnp\\Inny', state: 'off' }, 'brak')
  258 | })
  259 | 
  260 | test('opóźniony start: zadanie na koncie użytkownika naprawdę uruchamia program, „Cofnij” nie zostawia śladu', async () => {
  261 |   const wpis = PLACES[0]!, skrot = PLACES[3]!
  262 |   const file = `${HERE}\\slad.txt`, script = `${HERE}\\skrypt a.bat`
  263 |   writeFileSync(script, `@"${PROGRAM}" touch "${file}" %1 ze-skryptu\r\n`)
  264 |   set('HKCU', 'Environment', 'RS_ZMIANY', text(HERE))
  265 |   // What starts, how the task names it, and what the program then had: its words and its folder.
  266 |   const starts: [Place, () => unknown, string, string][] = [
  267 |     [wpis, () => set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "${file}" "a & b" <ż>`)), `${PROGRAM} touch "${file}" "a & b" <ż>`, 'a & b|<ż>|C:\\Windows\\system32'],
  268 |     [skrot, () => shortcut(skrot.file!, PROGRAM, `touch "${file}" "ze skrótu"`), `${PROGRAM} touch "${file}" "ze skrótu"`, `ze skrótu|${HERE}`],
  269 |     [skrot, () => shortcut(skrot.file!, script, 'x'), `${script} x`, `x|ze-skryptu|${HERE}`]
  270 |   ]
  271 |   try {
  272 |     for (const [p, make, shown, had] of starts) {
  273 |       if (p.file) rmSync(p.file)
  274 |       make()
  275 |       rmSync(file, { force: true })
  276 |       const before = switchOf(p)
  277 |       const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
  278 |       expect(c).toMatchObject({ what: 'startup', target: p.id, delayMinutes: 3, state: 'active' })
  279 |       expect(c.summary).toContain('3 min')
  280 |       expect(switchOf(p)).toMatch(/^3:03000000/)
  281 |       const made = await ownTasks()
  282 |       expect(made).toHaveLength(1)
  283 |       expect(made[0]).toMatchObject({ enabled: true, atStart: true, command: shown })
  284 |       const xml = readFileSync(taskFile(made[0]!.path), 'utf16le')
  285 |       expect(xml).toContain('<Delay>PT3M</Delay>')
  286 |       expect(xml.match(/<UserId>[^<]*<\/UserId>/g)).toEqual([`<UserId>${me}</UserId>`, `<UserId>${me}</UserId>`])
  287 |       expect(xml).toContain('<LogonType>InteractiveToken</LogonType>')
  288 |       expect(xml).not.toContain('HighestAvailable')
  289 |       await refused('task.set', { target: made[0]!.id, enabled: false }, 'odmowa', 'na liście autostartu')
  290 | 
  291 |       raw('task-run', made[0]!.path)
  292 |       const found = (): string => (existsSync(file) ? readFileSync(file, 'utf8') : '')
  293 |       for (let i = 0; i < 60 && !found(); i++) await sleep(500)
  294 |       expect(found().toLowerCase(), `${p.id}: ${raw('task-result', made[0]!.path)}`).toBe(had.toLowerCase())
  295 | 
  296 |       expect(await done('change.undo', { changeId: c.id })).toMatchObject({ state: 'undone' })
  297 |       expect(switchOf(p)).toBe(before)
  298 |       expect(existsSync(taskFile(made[0]!.path))).toBe(false)
  299 |       expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  300 |     }
  301 |     // A text with variables is written into the task as this user's, not as the service would read it.
  302 |     set(wpis.hive, wpis.run!, wpis.name, text(`"%RS_ZMIANY%\\rs program.exe" touch %USERPROFILE%`, 2))
  303 |     const c = await done('startup.set', { target: wpis.id, state: 'delay', minutes: 10 })
  304 |     const t = (await list<TaskEntry>('tasks.list')).find((x) => x.path.startsWith('\\RegulatedSpace Test\\'))!
  305 |     expect(t.command).toBe(`${PROGRAM} touch ${process.env.USERPROFILE}`)
  306 |     await done('change.undo', { changeId: c.id })
  307 |   } finally {
  308 |     set('HKCU', 'Environment', 'RS_ZMIANY', '-')
  309 |   }
  310 |   set(wpis.hive, wpis.run!, wpis.name, text(`"${HERE}\\nie ma.exe" /x`))
  311 |   await refused('startup.set', { target: wpis.id, state: 'delay', minutes: 3 }, 'odmowa', 'Nie ma pliku')
  312 |   for (const [target, word] of [[`${HERE}\\list.txt`, 'otwiera inny program'], [`${HERE}\\nie ma.exe`, 'nie da się go opóźnić']] as const) {
  313 |     writeFileSync(`${HERE}\\list.txt`, 'x')
  314 |     rmSync(skrot.file!)
  315 |     shortcut(skrot.file!, target, '')
  316 |     await refused('startup.set', { target: skrot.id, state: 'delay', minutes: 3 }, 'odmowa', word)
  317 |   }
  318 |   for (const minutes of [0, 11, 2.5, -1, '3', null, undefined]) await refused('startup.set', { target: skrot.id, state: 'delay', minutes }, 'argument')
  319 |   makeEntries()
  320 | })
  321 | 
  322 | test('opóźniony wpis wspólny: zadanie dla każdego konta, bez podniesienia', async () => {
  323 |   const wpis = PLACES[1]!, skrot = PLACES[4]!, file = `${HERE}\\slad.txt`
  324 |   try {
  325 |     set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "${file}" wspólny`))
  326 |     rmSync(skrot.file!)
  327 |     shortcut(skrot.file!, PROGRAM, `touch "${file}" wspólny`)
  328 |     for (const p of [wpis, skrot]) {
  329 |       rmSync(file, { force: true })
  330 |       const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
> 331 |       expect(c).toMatchObject({ target: p.id, delayMinutes: 3, state: 'active', summary: expect.stringMatching(/3 min .*dla wszystkich kont/) as unknown })
      |                 ^ Error: expect(received).toMatchObject(expected)
  332 |       const [t, ...more] = await ownTasks()
  333 |       expect(more).toEqual([])
  334 |       const xml = readFileSync(taskFile(t!.path), 'utf16le')
  335 |       expect(xml).toContain('<GroupId>S-1-5-32-545</GroupId>')
  336 |       expect(xml).toContain('<Delay>PT3M</Delay>')
  337 |       // Another person may be signed in while the program of the first one still works.
  338 |       expect(xml).toContain('<MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>')
  339 |       expect(xml).not.toMatch(/<UserId>|HighestAvailable/)
  340 |       const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  341 |       expect(theirs.map((x) => x.path)).toContain(t!.path)
  342 | 
  343 |       raw('task-run', t!.path)
  344 |       const found = (): string => (existsSync(file) ? readFileSync(file, 'utf8') : '')
  345 |       for (let i = 0; i < 60 && !found(); i++) await sleep(500)
  346 |       expect(found(), `${p.id}: ${raw('task-result', t!.path)}`).toMatch(/^wspólny\|/)
  347 |       expect(await done('change.undo', { changeId: c.id })).toMatchObject({ state: 'undone' })
  348 |       expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  349 |     }
  350 |     // What it starts depends on who signs in: it can only be switched off.
  351 |     set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "%USERPROFILE%\\x"`, 2))
  352 |     await refused('startup.set', { target: wpis.id, state: 'delay', minutes: 3 }, 'odmowa', 'wszystkich kont')
  353 |     const off = await done('startup.set', { target: wpis.id, state: 'off' })
  354 |     expect(off.summary).toContain('dla wszystkich kont')
  355 |     await done('change.undo', { changeId: off.id })
  356 |     // Of this account alone: nothing about the others.
  357 |     const own = await done('startup.set', { target: PLACES[0]!.id, state: 'off' })
  358 |     expect(own.summary).not.toContain('kont')
  359 |     await done('change.undo', { changeId: own.id })
  360 |   } finally {
  361 |     makeEntries()
  362 |   }
  363 | })
  364 | 
  365 | test('opóźniony start, który nie uruchamia już tego, co wpis, mówi o tym, a „Cofnij” działa', async () => {
  366 |   makeEntries()
  367 |   const old = `${HERE}\\wersja 1.exe`, fresh = `${HERE}\\wersja 2.exe`
  368 |   copyFileSync(PROGRAM, fresh)
  369 |   const point = (p: Place, program: string): void => {
  370 |     if (p.run) { set(p.hive, p.run, p.name, text(`"${program}" /x`)); return }
  371 |     rmSync(p.file!, { force: true })
  372 |     shortcut(p.file!, program, '/x')
  373 |   }
  374 |   const drop = (p: Place): unknown => (p.run ? set(p.hive, p.run, p.name, '-') : rmSync(p.file!))
  375 |   for (const p of [PLACES[0]!, PLACES[1]!, PLACES[3]!, PLACES[4]!]) {
  376 |     // Program i jego wpis zmienione · sam plik usunięty · wpis usunięty
  377 |     for (const [change, word] of [[() => point(p, fresh), 'inne polecenie'], [() => rmSync(old), 'wersja 1.exe'], [() => drop(p), 'Nie ma już tego programu w autostarcie']] as const) {
  378 |       copyFileSync(PROGRAM, old)
  379 |       point(p, old)
  380 |       const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  381 |       expect(await told(c.id), p.id).toEqual(c)
  382 |       change()
  383 |       expect(await told(c.id), `${p.id} ${word}`).toEqual({ ...c, trouble: expect.stringContaining(word) as unknown })
  384 |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  385 |       expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  386 |     }
  387 |   }
  388 |   makeEntries()
  389 | })
  390 | 
  391 | /** Every value of a definition with the place it stands in, in no order. */
  392 | function leaves(xml: string): string[] {
  393 |   const path: string[] = [], all: string[] = []
  394 |   for (const m of xml.matchAll(/<(\/?)(\w+)[^>]*?(\/?)>([^<]*)/g)) {
  395 |     if (m[1]) { path.pop(); continue }
  396 |     path.push(m[2]!)
  397 |     if (m[3]) path.pop()
  398 |     else if (m[4]!.trim()) all.push(`${path.slice(1).join('/')}=${m[4]!.trim()}`)
  399 |   }
  400 |   return all.sort()
  401 | }
  402 | 
  403 | test('zadanie: wyłączone i przywrócone z tą samą definicją i prawami', async () => {
  404 |   const settings = [
  405 |     '<Settings><Enabled>true</Enabled><Hidden>true</Hidden></Settings>',
  406 |     '<Settings><Hidden>false</Hidden></Settings>',
  407 |     '<Settings><Priority>4</Priority><Enabled>true</Enabled><RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable></Settings>'
  408 |   ]
  409 |   for (const [i, s] of settings.entries()) {
  410 |     for (const already of [false, true]) {
  411 |       const path = makeTask(`zadanie ${i}`, PROGRAM, s), id = `task:${path}`
  412 |       if (already) settled(path)
  413 |       const before = readFileSync(taskFile(path), 'utf16le'), rights = raw('task-rights', path)
  414 |       const c = await done('task.set', { target: id, enabled: false })
  415 |       expect(c).toMatchObject({ what: 'task', target: id, name: `zadanie ${i}`, state: 'active', delayMinutes: null })
  416 |       expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: false })
  417 |       await done('change.undo', { changeId: c.id })
  418 |       expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: true })
  419 |       expect(raw('task-rights', path)).toBe(rights)
  420 |       const after = readFileSync(taskFile(path), 'utf16le')
  421 |       if (already) {
  422 |         expect(after).toBe(before)
  423 |         continue
  424 |       }
  425 |       // Windows switches a task by writing its definition anew: the account as a number, what was left out by its name.
  426 |       const left = ['Settings/DisallowStartIfOnBatteries=true', 'Settings/StopIfGoingOnBatteries=true', 'Settings/MultipleInstancesPolicy=IgnoreNew', 'Settings/IdleSettings/StopOnIdleEnd=true', 'Settings/IdleSettings/RestartOnIdle=false', 'Settings/Enabled=true', 'Settings/Hidden=false', 'Principals/Principal/RunLevel=LeastPrivilege']
  427 |       const said = (xml: string): string[] => leaves(xml).filter((l) => !left.includes(l) && !l.startsWith('Principals/Principal/UserId='))
  428 |       expect(said(after)).toEqual(said(before))
  429 |       expect(said(after).length).toBeGreaterThan(3)
  430 |       expect(after).toContain(`<UserId>${me}</UserId>`)
  431 |       // The very words Windows' own „Wyłącz” and „Włącz” leave.
```