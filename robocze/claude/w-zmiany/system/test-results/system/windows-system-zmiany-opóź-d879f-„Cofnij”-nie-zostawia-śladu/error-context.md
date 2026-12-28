# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> opóźniony start: zadanie na koncie użytkownika naprawdę uruchamia program, „Cofnij” nie zostawia śladu
- Location: tests\windows\system-zmiany.spec.ts:225:1

# Error details

```
Error: folder-user:RS skrót.lnk: 1 

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  154 |   const link = 'RS skrót.lnk'
  155 |   PLACES = [
  156 |     { id: 'run-user:RS wpis', hive: 'HKCU', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
  157 |     { id: 'run-machine:RS wpis', hive: 'HKLM', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
  158 |     { id: 'run-machine-32:RS wpis', hive: 'HKLM', run: RUN.replace('Software', 'Software\\WOW6432Node'), switches: `${SWITCH}\\Run32`, name: 'RS wpis' },
  159 |     { id: `folder-user:${link}`, hive: 'HKCU', file: `${mine}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link },
  160 |     { id: `folder-common:${link}`, hive: 'HKLM', file: `${common}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link }
  161 |   ]
  162 |   for (const p of PLACES) if (p.file) mkdirSync(dirname(p.file), { recursive: true })
  163 |   clean()
  164 |   makeEntries()
  165 |   await ready()
  166 |   agent = Agent.open('helper-test')
  167 | })
  168 | 
  169 | test.afterAll(async () => {
  170 |   await agent?.close()
  171 |   if (PLACES.length) clean()
  172 |   run(exe('helper-test', 'rs-setup'), ['remove'])
  173 | })
  174 | 
  175 | // ------------------------------------------------------------------ to the byte and back
  176 | 
  177 | test('autostart: wyłączony jak w Menedżerze zadań, a „Cofnij” oddaje każdy bajt', async () => {
  178 |   const wereOn = ['-', '3:020000000000000000000000', '3:0600aabbcc', '3:']
  179 |   for (const [i, p] of PLACES.entries()) {
  180 |     const before = wereOn[i % wereOn.length]!
  181 |     set(p.hive, p.switches, p.name, before)
  182 |     const starts = p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)
  183 |     const shown = (await list<StartupEntry>('startup.list')).find((e) => e.id === p.id)
  184 |     expect(shown, p.id).toMatchObject({ enabled: true, name: TITLE })
  185 | 
  186 |     const c = await done('startup.set', { target: p.id, state: 'off' })
  187 |     expect(c).toMatchObject({ what: 'startup', target: p.id, name: TITLE, state: 'active', delayMinutes: null })
  188 |     expect(Math.abs(Date.now() - c.at)).toBeLessThan(60_000)
  189 |     const off = switchOf(p)
  190 |     expect(off, p.id).toMatch(/^3:03000000[0-9a-f]{16}$/)
  191 |     const at = Number(Buffer.from(off.slice(10), 'hex').readBigUInt64LE() / 10_000n) - 11_644_473_600_000
  192 |     expect(Math.abs(Date.now() - at)).toBeLessThan(60_000)
  193 |     expect((await list<StartupEntry>('startup.list')).find((e) => e.id === p.id)).toMatchObject({ enabled: false })
  194 |     expect(await changes()).toContainEqual(c)
  195 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'cofnij poprzednią')
  196 | 
  197 |     expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  198 |     expect(switchOf(p), p.id).toBe(before)
  199 |     expect(p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)).toBe(starts)
  200 |     expect(await stateOf(c.id)).toBe('undone')
  201 |     await refused('change.undo', { changeId: c.id }, 'brak', 'już cofnięta')
  202 |   }
  203 | })
  204 | 
  205 | test('aplikacja ze Sklepu: wyłączona przez swój stan i przywrócona', async () => {
  206 |   const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  207 |   set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  208 |   set('HKCU', key, 'State', '4:02000000')
  209 |   set('HKCU', key, 'UserEnabledStartupOnce', '4:01000000')
  210 |   const before = raw('dump', 'HKCU', key)
  211 |   expect((await list<StartupEntry>('startup.list')).find((e) => e.id === id)).toMatchObject({ name: 'RS ze Sklepu', enabled: true })
  212 |   await refused('startup.set', { target: id, state: 'delay', minutes: 3 }, 'odmowa', 'Sklepu')
  213 |   const c = await done('startup.set', { target: id, state: 'off' })
  214 |   expect(c).toMatchObject({ name: 'RS ze Sklepu', target: id })
  215 |   expect(get('HKCU', key, 'State')).toBe('4:01000000')
  216 |   await done('change.undo', { changeId: c.id })
  217 |   expect(raw('dump', 'HKCU', key)).toBe(before)
  218 |   for (const [state, word] of [['00000000', 'już wyłączona'], ['01000000', 'już wyłączona'], ['03000000', 'zasady'], ['04000000', 'zasady']] as const) {
  219 |     set('HKCU', key, 'State', `4:${state}`)
  220 |     await refused('startup.set', { target: id, state: 'off' }, 'odmowa', word)
  221 |   }
  222 |   await refused('startup.set', { target: 'store:Rs.Test_abcdefghjkmnp\\Inny', state: 'off' }, 'brak')
  223 | })
  224 | 
  225 | test('opóźniony start: zadanie na koncie użytkownika naprawdę uruchamia program, „Cofnij” nie zostawia śladu', async () => {
  226 |   const wpis = PLACES[0]!, skrot = PLACES[3]!
  227 |   const file = `${HERE}\\ślad.txt`
  228 |   set('HKCU', 'Environment', 'RS_ZMIANY', text(HERE))
  229 |   try {
  230 |     for (const p of [wpis, skrot]) {
  231 |       if (p.run) set(p.hive, p.run, p.name, text(`"${PROGRAM}" touch "${file}" "a & b" <ż>`))
  232 |       else {
  233 |         rmSync(p.file!)
  234 |         shortcut(p.file!, PROGRAM, `touch "${file}" skrot`)
  235 |       }
  236 |       rmSync(file, { force: true })
  237 |       const before = switchOf(p)
  238 |       const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
  239 |       expect(c).toMatchObject({ what: 'startup', target: p.id, delayMinutes: 3, state: 'active' })
  240 |       expect(c.summary).toContain('3 min')
  241 |       expect(switchOf(p)).toMatch(/^3:03000000/)
  242 |       const made = (await list<TaskEntry>('tasks.list')).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\'))
  243 |       expect(made).toHaveLength(1)
  244 |       expect(made[0]).toMatchObject({ enabled: true, atStart: true, command: p.run ? `${PROGRAM} touch "${file}" "a & b" <ż>` : p.file })
  245 |       const xml = readFileSync(taskFile(made[0]!.path), 'utf16le')
  246 |       expect(xml).toContain('<Delay>PT3M</Delay>')
  247 |       expect(xml.match(/<UserId>[^<]*<\/UserId>/g)).toEqual([`<UserId>${me}</UserId>`, `<UserId>${me}</UserId>`])
  248 |       expect(xml).toContain('<LogonType>InteractiveToken</LogonType>')
  249 |       expect(xml).not.toContain('HighestAvailable')
  250 |       await refused('task.set', { target: made[0]!.id, enabled: false }, 'odmowa', 'na liście autostartu')
  251 | 
  252 |       raw('task-run', made[0]!.path)
  253 |       for (let i = 0; i < 60 && !existsSync(file); i++) await sleep(500)
> 254 |       expect(existsSync(file), `${p.id}: ${raw('task-result', made[0]!.path)} ${existsSync(`${PROGRAM}.txt`) ? readFileSync(`${PROGRAM}.txt`, 'utf8') : ''}`).toBe(true)
      |                                                                                                                                                               ^ Error: folder-user:RS skrót.lnk: 1 
  255 |       expect(readFileSync(file, 'utf8')).toMatch(p.run ? /^a & b\|<ż>\|/ : /^skrot\|/)
  256 | 
  257 |       expect(await done('change.undo', { changeId: c.id })).toMatchObject({ state: 'undone' })
  258 |       expect(switchOf(p)).toBe(before)
  259 |       expect(existsSync(taskFile(made[0]!.path))).toBe(false)
  260 |       expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  261 |     }
  262 |     // A text with variables is written into the task as this user's, not as the service would read it.
  263 |     set(wpis.hive, wpis.run!, wpis.name, text(`"%RS_ZMIANY%\\rs program.exe" touch %USERPROFILE%`, 2))
  264 |     const c = await done('startup.set', { target: wpis.id, state: 'delay', minutes: 10 })
  265 |     const t = (await list<TaskEntry>('tasks.list')).find((x) => x.path.startsWith('\\RegulatedSpace Test\\'))!
  266 |     expect(t.command).toBe(`${PROGRAM} touch ${process.env.USERPROFILE}`)
  267 |     await done('change.undo', { changeId: c.id })
  268 |   } finally {
  269 |     set('HKCU', 'Environment', 'RS_ZMIANY', '-')
  270 |   }
  271 |   set(wpis.hive, wpis.run!, wpis.name, text(`"${HERE}\\nie ma.exe" /x`))
  272 |   await refused('startup.set', { target: wpis.id, state: 'delay', minutes: 3 }, 'odmowa', 'Nie ma pliku')
  273 |   for (const minutes of [0, 11, 2.5, -1, '3', null, undefined]) await refused('startup.set', { target: skrot.id, state: 'delay', minutes }, 'argument')
  274 |   makeEntries()
  275 | })
  276 | 
  277 | /** Every value of a definition with the place it stands in, in no order. */
  278 | function leaves(xml: string): string[] {
  279 |   const path: string[] = [], all: string[] = []
  280 |   for (const m of xml.matchAll(/<(\/?)(\w+)[^>]*?(\/?)>([^<]*)/g)) {
  281 |     if (m[1]) { path.pop(); continue }
  282 |     path.push(m[2]!)
  283 |     if (m[3]) path.pop()
  284 |     else if (m[4]!.trim()) all.push(`${path.slice(1).join('/')}=${m[4]!.trim()}`)
  285 |   }
  286 |   return all.sort()
  287 | }
  288 | 
  289 | test('zadanie: wyłączone i przywrócone z tą samą definicją i prawami', async () => {
  290 |   const settings = [
  291 |     '<Settings><Enabled>true</Enabled><Hidden>true</Hidden></Settings>',
  292 |     '<Settings><Hidden>false</Hidden></Settings>',
  293 |     '<Settings><Priority>4</Priority><Enabled>true</Enabled><RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable></Settings>'
  294 |   ]
  295 |   for (const [i, s] of settings.entries()) {
  296 |     for (const already of [false, true]) {
  297 |       const path = makeTask(`zadanie ${i}`, PROGRAM, s), id = `task:${path}`
  298 |       if (already) settled(path)
  299 |       const before = readFileSync(taskFile(path), 'utf16le'), rights = raw('task-rights', path)
  300 |       const c = await done('task.set', { target: id, enabled: false })
  301 |       expect(c).toMatchObject({ what: 'task', target: id, name: `zadanie ${i}`, state: 'active', delayMinutes: null })
  302 |       expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: false })
  303 |       await done('change.undo', { changeId: c.id })
  304 |       expect((await list<TaskEntry>('tasks.list')).find((t) => t.id === id)).toMatchObject({ enabled: true })
  305 |       expect(raw('task-rights', path)).toBe(rights)
  306 |       const after = readFileSync(taskFile(path), 'utf16le')
  307 |       if (already) {
  308 |         expect(after).toBe(before)
  309 |         continue
  310 |       }
  311 |       // Windows switches a task by writing its definition anew: the account as a number, what was left out by its name.
  312 |       const left = ['Settings/DisallowStartIfOnBatteries=true', 'Settings/StopIfGoingOnBatteries=true', 'Settings/MultipleInstancesPolicy=IgnoreNew', 'Settings/IdleSettings/StopOnIdleEnd=true', 'Settings/IdleSettings/RestartOnIdle=false', 'Settings/Enabled=true', 'Principals/Principal/RunLevel=LeastPrivilege']
  313 |       const said = (xml: string): string[] => leaves(xml).filter((l) => !left.includes(l) && !l.startsWith('Principals/Principal/UserId='))
  314 |       expect(said(after)).toEqual(said(before))
  315 |       expect(said(after).length).toBeGreaterThan(4)
  316 |       expect(after).toContain(`<UserId>${me}</UserId>`)
  317 |       // The very words Windows' own „Wyłącz” and „Włącz” leave.
  318 |       expect(after).toBe(readFileSync(taskFile(settled(makeTask(`zadanie ${i}`, PROGRAM, s))), 'utf16le'))
  319 |     }
  320 |   }
  321 | })
  322 | 
  323 | test('usługa: start zmieniony w Windowsie i w rejestrze, przywrócony co do bajtu', async () => {
  324 |   const cases: [string, string, string, string, string][] = [
  325 |     ['RsZmianyAuto', '-', 'manual', 'DEMAND_START', 'AUTO_START'],
  326 |     ['RsZmianyAuto', '-', 'delayed', 'AUTO_START (DELAYED)', 'AUTO_START'],
  327 |     ['RsZmianyZero', '4:00000000', 'delayed', 'AUTO_START (DELAYED)', 'AUTO_START'],
  328 |     ['RsZmianyPozno', '4:01000000', 'manual', 'DEMAND_START', 'AUTO_START (DELAYED)']
  329 |   ]
  330 |   for (const [name, delayed, start, during, after] of cases) {
  331 |     const id = makeService(name, PROGRAM, name === 'RsZmianyPozno' ? 'delayed-auto' : 'auto', delayed)
  332 |     const before = raw('dump', 'HKLM', `${SERVICES}\\${name}`)
  333 |     const c = await done('service.set', { target: id, start })
  334 |     expect(c).toMatchObject({ what: 'service', target: id, name: `RS usługa ${name}`, state: 'active', delayMinutes: null })
  335 |     expect(startOf(name)).toBe(during)
  336 |     expect((await list<ServiceEntry>('services.list')).find((s) => s.id === id)).toMatchObject({ start })
  337 |     await done('change.undo', { changeId: c.id })
  338 |     expect(raw('dump', 'HKLM', `${SERVICES}\\${name}`), name).toBe(before)
  339 |     expect(startOf(name)).toBe(after)
  340 |   }
  341 |   const manual = makeService('RsZmianyReczna', PROGRAM, 'demand')
  342 |   for (const start of ['manual', 'delayed']) await refused('service.set', { target: manual, start }, 'odmowa', 'nie startuje sama')
  343 |   await refused('service.set', { target: makeService('RsZmianyPozno', PROGRAM, 'delayed-auto', '4:01000000'), start: 'delayed' }, 'odmowa', 'już startuje')
  344 | })
  345 | 
  346 | // ------------------------------------------------------------------ somebody else was here
  347 | 
  348 | test('ktoś zmienił w międzyczasie: „Cofnij” odmawia i niczego nie rusza', async () => {
  349 |   makeEntries()
  350 |   const p = PLACES[0]!
  351 |   const c = await done('startup.set', { target: p.id, state: 'off' })
  352 |   const left = switchOf(p)
  353 |   // Switched on in Task Manager; the same switch written a moment later; the value gone.
  354 |   for (const other of ['3:020000000000000000000000', '3:0300000001020304050607ff', '-']) {
```