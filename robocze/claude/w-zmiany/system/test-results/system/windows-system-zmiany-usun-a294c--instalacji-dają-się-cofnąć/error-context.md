# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć
- Location: tests\windows\system-zmiany.spec.ts:913:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  822  |     expect(value).toBe('brak')
  823  |   }
  824  | 
  825  |   const [set1, list1, value1] = asOwner('Impersonation', make, [off, seen], now)
  826  |   const change = (JSON.parse(set1!) as Did).change!
  827  |   expect(change).toMatchObject({ target: mine, name: TITLE, state: 'active' })
  828  |   expect((JSON.parse(list1!) as { entries: Change[] }).entries).toContainEqual(change)
  829  |   expect(value1).toMatch(/^03000000/)
  830  |   // The administrator who runs this test has the same entry of its own: that one is not touched, and the change is not theirs.
  831  |   expect(await stateOf(change.id)).toBeUndefined()
  832  |   await refused('change.undo', { changeId: change.id }, 'brak')
  833  |   const p = PLACES[0]!
  834  |   const own = await done('startup.set', { target: p.id, state: 'off' })
  835  |   const [other, back, after] = asOwner('Impersonation', '', [JSON.stringify({ id: 4, cmd: 'change.undo', changeId: own.id }), undo.replace('$ID', change.id)], now)
  836  |   expect(JSON.parse(other!)).toMatchObject({ ok: false, code: 'brak' })
  837  |   expect(JSON.parse(back!)).toMatchObject({ ok: true, change: { id: change.id, state: 'undone' } })
  838  |   expect(after).toBe('brak')
  839  |   await done('change.undo', { changeId: own.id })
  840  | })
  841  | 
  842  | test('zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne', async () => {
  843  |   const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`, shown = `task:${makeTask('widoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;BU)')}`
  844  |   const svc = (cmd: string, args: Record<string, unknown>): { send: Record<string, unknown> } => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  845  |   const off = (target: string): { send: Record<string, unknown> } => svc('task.set', { target, enabled: false })
  846  |   const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  847  |   expect(theirs.map((t) => t.id)).toContain(shown)
  848  |   expect(theirs.map((t) => t.id)).not.toContain(hidden)
  849  |   const others = theirs.filter((t) => t.id !== shown && !t.microsoft)
  850  |   const [no, yes, ...rest] = agentAs(owner, 'helper-test', [off(hidden), off(shown), ...others.map((t) => off(t.id))]).answers
  851  |   expect(no).toMatchObject({ ok: false, code: 'brak' })
  852  |   expect(yes).toMatchObject({ ok: true })
  853  |   for (const [i, r] of rest.entries()) expect(['odmowa-test', 'odmowa', 'ostrzezenie'], others[i]!.id).toContain(r.code)
  854  |   // Whoever may use the helper may undo what is changed for the whole computer.
  855  |   await done('change.undo', { changeId: (yes!.change as Change).id })
  856  | })
  857  | 
  858  | // ------------------------------------------------------------------ the three readings
  859  | 
  860  | test('historia startu, wpływ programów i stan dysków', async () => {
  861  |   const boots = await ask('boot.history')
  862  |   expect(boots, JSON.stringify(boots)).toMatchObject({ ok: true })
  863  |   const rows = boots.rows as BootRow[], gaps = boots.gaps as string[]
  864  |   console.log(`boot.history: ${JSON.stringify(rows.slice(0, 3))} ${JSON.stringify(gaps)}`)
  865  |   const theirs = Number(ps("@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 100 -ErrorAction SilentlyContinue).Count"))
  866  |   const last = Number(ps("$e = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 1; [long](($e.TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds)"))
  867  |   expect(theirs).toBeGreaterThan(0)
  868  |   expect(rows.length).toBeGreaterThanOrEqual(theirs)
  869  |   expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).sort((a, b) => b - a))
  870  |   expect(rows.some((r) => Math.abs(r.at - last) < 2000 && r.kind !== null)).toBe(true)
  871  |   // No time without a measurement, and then a sentence.
  872  |   expect(rows.every((r) => r.ms === null || r.ms > 0)).toBe(true)
  873  |   if (rows.every((r) => r.ms === null)) expect(gaps.join(' ')).toMatch(/pomiar|ile trwał/)
  874  | 
  875  |   const folder = 'C:\\Windows\\System32\\wdi\\LogFiles\\StartupInfo'
  876  |   const file = `${folder}\\${me}_StartupInfo9.xml`, made = !existsSync(folder)
  877  |   expect(existsSync(file)).toBe(false)
  878  |   const none = await ask('startup.impact')
  879  |   expect(none).toMatchObject({ ok: true })
  880  |   console.log(`startup.impact: ${JSON.stringify(none).slice(0, 300)}`)
  881  |   if (!(none.rows as unknown[]).length) expect((none.gaps as string[]).join(' ')).toContain('Windows nie zapisał')
  882  |   const xml = (body: string): string => `<?xml version="1.0" encoding="UTF-16"?><StartupData>${body}</StartupData>`
  883  |   const one = '<Process Name="C:\\RS\\a.exe" PID="4" StartedInTraceSec="1.0"><CommandLine><![CDATA[a <b>]]></CommandLine><DiskUsage Units="bytes">2048</DiskUsage><CpuUsage Units="us">1500</CpuUsage></Process>'
  884  |   try {
  885  |     mkdirSync(folder, { recursive: true })
  886  |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  887  |     const r = await ask('startup.impact')
  888  |     expect(r).toMatchObject({ ok: true, rows: [{ program: 'C:\\RS\\a.exe', diskBytes: 2048, cpuMs: 2 }] satisfies StartupImpactRow[], gaps: [] })
  889  |     writeFileSync(file, `\ufeff${xml(one).slice(0, 150)}`, 'utf16le')
  890  |     expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [], gaps: ['Pomiar programów przy ostatnim starcie jest nieczytelny.'] })
  891  |     // Of a start before the last one.
  892  |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  893  |     utimesSync(file, new Date('2020-01-01'), new Date('2020-01-01'))
  894  |     if (!(none.rows as unknown[]).length) expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [] })
  895  |   } finally {
  896  |     rmSync(made ? folder : file, { force: true, recursive: made })
  897  |   }
  898  | 
  899  |   const disks = await ask('disks.health')
  900  |   expect(disks).toMatchObject({ ok: true })
  901  |   console.log(`disks.health: ${JSON.stringify(disks.rows)}`)
  902  |   const health = disks.rows as (Pick<SensorRow, 'id' | 'celsius' | 'detail'> & { health: string | null })[]
  903  |   expect(health.map((d) => d.id).sort()).toEqual(ps("Get-CimInstance Win32_DiskDrive | % { 'dysk:' + $_.Index }").split(/\r?\n/).sort())
  904  |   for (const d of health) {
  905  |     expect(['dobry', 'uwaga', 'zly', null]).toContain(d.health)
  906  |     expect(d.detail).toMatch(/^[A-ZŁŚŻ].*\.$/)
  907  |     if (d.celsius !== null) expect(d.celsius).toBeGreaterThan(0)
  908  |   }
  909  | })
  910  | 
  911  | // ------------------------------------------------------------------ a pipe that is not the service's; last, because it breaks the installation
  912  | 
  913  | test('usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć', async () => {
  914  |   const p = PLACES[0]!, machine = PLACES[1]!
  915  |   const setup = (): { code: number | null } => run(exe('helper-test', 'rs-setup'), ['remove'])
  916  |   const remove = async (active: number): Promise<void> => {
  917  |     const r = await agent.ask('helper.remove', {}, 180_000)
  918  |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, exitCode: 0, activeChanges: active })
  919  |     expect(service(TEST).exists).toBe(false)
  920  |     expect(existsSync(TEST.programs)).toBe(false)
  921  |     // The key of the signatures stays as long as there is something it has signed.
> 922  |     expect(get('HKLM', `${HELPER_KEY}\\Signature`, 'Key') !== '-').toBe(existsSync(TEST.data))
       |                                                                    ^ Error: expect(received).toBe(expected) // Object.is equality
  923  |   }
  924  |   makeEntries()
  925  |   for (const c of await changes()) if (c.state === 'active') await done('change.undo', { changeId: c.id })
  926  | 
  927  |   // Somebody has switched it on again: there is nothing left to undo, so nothing is left behind.
  928  |   const gone = await done('startup.set', { target: machine.id, state: 'off' })
  929  |   set(machine.hive, machine.switches, machine.name, '3:020000000000000000000000')
  930  |   expect(await stateOf(gone.id)).toBe('changed-elsewhere')
  931  |   await remove(0)
  932  |   expect(existsSync(TEST.data)).toBe(false)
  933  | 
  934  |   await ready()
  935  |   expect(await changes()).toEqual([])
  936  |   const undone = await done('startup.set', { target: machine.id, state: 'off' })
  937  |   await done('change.undo', { changeId: undone.id })
  938  |   const kept = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  939  |   const task = (await list<TaskEntry>('tasks.list')).find((t) => t.path.startsWith('\\RegulatedSpace Test\\'))!.path
  940  |   const left = switchOf(p)
  941  |   await remove(1)
  942  |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  943  |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  944  |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  945  |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  946  |   expect(switchOf(p)).toBe(left)
  947  |   expect(existsSync(taskFile(task))).toBe(true)
  948  |   // Once more there is only the journal, and it stays again.
  949  |   expect(setup().code).toBe(1001)
  950  |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  951  | 
  952  |   await ready()
  953  |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  954  |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  955  |   expect(switchOf(p)).toBe('-')
  956  |   expect(existsSync(taskFile(task))).toBe(false)
  957  | 
  958  |   // What cannot be read may be a change in force.
  959  |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  960  |   await remove(0)
  961  |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  962  |   await ready()
  963  |   expect(await gaps()).toHaveLength(1)
  964  |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  965  | })
  966  | 
  967  | test('prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu', async () => {
  968  |   const p = PLACES[0]!, foreign = 'b'.repeat(32)
  969  |   const grant = (...folders: string[]): void => {
  970  |     for (const f of folders) {
  971  |       const r = run('icacls.exe', [f, '/grant', `*${me}:(OI)(CI)F`])
  972  |       if (r.code !== 0) throw new Error(r.out)
  973  |     }
  974  |   }
  975  |   const dropAside = (): void => {
  976  |     for (const f of aside(TEST)) rmSync(f, { recursive: true, force: true })
  977  |   }
  978  |   try {
  979  |     for (const folders of [[TEST.data], [`${TEST.data}\\journal`], [TEST.data, `${TEST.data}\\journal`]]) {
  980  |       makeEntries()
  981  |       await ready()
  982  |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
  983  |       const c = await done('startup.set', { target: p.id, state: 'off' })
  984  |       await stopService(TEST)
  985  |       grant(...folders)
  986  |       // What such rights let anybody write; its signature is another entry's.
  987  |       writeFileSync(`${JOURNAL}\\${foreign}.json`, readFileSync(`${JOURNAL}\\${c.id}.json`, 'utf8').replaceAll(c.id, foreign))
  988  |       const no = await ask('changes.list')
  989  |       expect(no).toMatchObject({ ok: false, code: 'blad' })
  990  |       expect(no.error).toContain('zmienione uprawnienia')
  991  |       install()
  992  |       expect(await told(c.id), folders.join()).toEqual(c)
  993  |       expect(await told(foreign)).toBeUndefined()
  994  |       expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu /)])
  995  |       rmSync(`${JOURNAL}\\${foreign}.json`)
  996  |       expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  997  |       expect(switchOf(p)).toBe('-')
  998  |       dropAside()
  999  |     }
  1000 | 
  1001 |     // A delayed program switched on again: its task is still there, so the change counts.
  1002 |     const late = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  1003 |     set(p.hive, p.switches, p.name, TURNED_ON)
  1004 |     expect(await stateOf(late.id)).toBe('active')
  1005 |     grant(TEST.data)
  1006 |     expect(await agent.ask('helper.remove', {}, 180_000)).toMatchObject({ ok: true, activeChanges: 1 })
  1007 |     expect(readdirSync(TEST.data)).toEqual(['journal'])
  1008 |     await ready()
  1009 |     expect(await stateOf(late.id)).toBe('active')
  1010 |     await done('change.undo', { changeId: late.id })
  1011 |     expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  1012 |   } finally {
  1013 |     dropAside()
  1014 |     await ready()
  1015 |   }
  1016 | })
  1017 | 
  1018 | test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  1019 |   await agent.close()
  1020 |   await stopService(TEST)
  1021 |   // The service „runs”, but its pipe was made by another program.
  1022 |   run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
```