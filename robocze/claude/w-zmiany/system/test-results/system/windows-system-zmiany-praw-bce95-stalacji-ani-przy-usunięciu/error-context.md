# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> prawa dołożone do folderu danych („Kontynuuj” w Eksploratorze): zmiany nie giną ani przy instalacji, ani przy usunięciu
- Location: tests\windows\system-zmiany.spec.ts:967:1

# Error details

```
Error: ukryty i systemowy

expect(received).toBe(expected) // Object.is equality

Expected: 6
Received: 0
```

# Test source

```ts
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
  922  |     expect(get('HKLM', `${HELPER_KEY}\\Signature`, 'Key') !== '-').toBe(existsSync(TEST.data))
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
> 982  |       expect(Number(ps(`[int](Get-Item -Force -LiteralPath '${TEST.data}').Attributes`)) & 6, 'ukryty i systemowy').toBe(6)
       |                                                                                                                     ^ Error: ukryty i systemowy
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
  1023 |   expect((await startService(TEST)).state).toBe(4)
  1024 |   // On this account, which may take over any client that lets it: an ordinary one never could.
  1025 |   const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  1026 |   const said: string[] = []
  1027 |   createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  1028 |   const round = async (): Promise<string[]> => {
  1029 |     for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1030 |     expect(said.at(-1)).toBe('czeka')
  1031 |     return said.splice(0).slice(0, -1)
  1032 |   }
  1033 |   try {
  1034 |     await round()
  1035 |     const then = async (work: () => Promise<unknown>): Promise<string[]> => {
  1036 |       const r = await work()
  1037 |       void r
  1038 |       for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  1039 |       return said.splice(0).filter((l) => l !== 'czeka')
  1040 |     }
  1041 |     // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
  1042 |     const open = '40120000', tracked = '40160000'
  1043 |     expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
  1044 |     expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1045 |     agent = Agent.open('helper-test')
  1046 |     const answers = await then(async () => {
  1047 |       const r = await ask('changes.list')
  1048 |       expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  1049 |       expect(r.error).toContain('Inny program zajął połączenie')
  1050 |     })
  1051 |     expect(answers.length).toBeGreaterThan(0)
  1052 |     expect(answers.length % 3).toBe(0)
  1053 |     for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  1054 |   } finally {
  1055 |     fake.kill()
  1056 |     await stopService(TEST)
  1057 |   }
  1058 | })
  1059 | 
```