# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> wpis dziennika: dowiązanie pod nazwą pliku roboczego nie prowadzi zapisu gdzie indziej
- Location: tests\windows\system-zmiany.spec.ts:911:1

# Error details

```
Error: druga nazwa pliku

expect(received).toBe(expected) // Object.is equality

- Expected  - 1
+ Received  + 2

- cudze
+ {"id":"aebce5a91d8940c4a036490676efac6d","at":1798504230049,"touchedAt":1798504230138,"account":"S-1-5-21-1326781838-1725453237-3268527573-500","what":"startup","target":"run-machine:RS wpis","name":"RS program testowy","summary":"Program „RS program testowy” nie uruchamia się już razem z Windowsem (dla wszystkich kont).","firstPartSummary":null,"delay":0,"state":"undoing","seen":null,"written":null,"program":null,"consent":false,"ticket":null,"stopNow":false,"stopPid":0,"stopWhy":null,"startDue":false,"startWhy":null,"run":null,"parts":[{"kind":"value","place":"machine","key":"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run","name":"RS wpis","before":null,"after":"3:03000000ebbbd5ce2b97dd01","running":false}],"signature":"286f3d6e99d19e2f0ea72c9a239d4b20e88147479b265f955abaae577ea6cc16"}
+
```

```
Error: dowiązanie

expect(received).toBe(expected) // Object.is equality

- Expected  - 1
+ Received  + 2

- cudze
+ {"id":"58237bbe35cd42c3978e8a434096f279","at":1798504230203,"touchedAt":1798504230240,"account":"S-1-5-21-1326781838-1725453237-3268527573-500","what":"startup","target":"run-machine:RS wpis","name":"RS program testowy","summary":"Program „RS program testowy” nie uruchamia się już razem z Windowsem (dla wszystkich kont).","firstPartSummary":null,"delay":0,"state":"undoing","seen":null,"written":null,"program":null,"consent":false,"ticket":null,"stopNow":false,"stopPid":0,"stopWhy":null,"startDue":false,"startWhy":null,"run":null,"parts":[{"kind":"value","place":"machine","key":"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run","name":"RS wpis","before":null,"after":"3:030000003d70edce2b97dd01","running":false}],"signature":"57e7141065a0cfab49fbe933af254c107d4b5a78f32949a69fdbc635c0a3161c"}
+
```

# Test source

```ts
  820  | test('przerwane między dziennikiem a systemem: wpis dostaje prawdziwy stan', async () => {
  821  |   makeEntries()
  822  |   const p = PLACES[0]!, machine = PLACES[1]!
  823  |   const newest = async (): Promise<Change> => (await changes())[0]!
  824  |   for (const x of [p, machine]) {
  825  |     await cut('startup.set', { target: x.id, state: 'off' }, 'journal')
  826  |     expect(await newest()).toMatchObject({ target: x.id, state: 'undone' })
  827  |     expect(switchOf(x)).toBe('-')
  828  |     await cut('startup.set', { target: x.id, state: 'off' }, 'part1')
  829  |     const c = await newest()
  830  |     expect(c).toMatchObject({ target: x.id, state: 'active' })
  831  |     await cut('change.undo', { changeId: c.id }, 'undo-journal')
  832  |     expect(await stateOf(c.id)).toBe('active')
  833  |     expect(switchOf(x)).toMatch(/^3:03/)
  834  |     await cut('change.undo', { changeId: c.id }, 'undo-part1')
  835  |     expect(await stateOf(c.id)).toBe('undone')
  836  |     expect(switchOf(x)).toBe('-')
  837  |   }
  838  | 
  839  |   // Off without the task that would start it later: then it is simply off, and says so.
  840  |   await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part1')
  841  |   const off = await newest()
  842  |   expect(off).toMatchObject({ state: 'active', delayMinutes: null })
  843  |   expect(off.summary).not.toContain('min')
  844  |   await done('change.undo', { changeId: off.id })
  845  |   await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part2')
  846  |   const later = await newest()
  847  |   expect(later).toMatchObject({ state: 'active', delayMinutes: 4 })
  848  |   await cut('change.undo', { changeId: later.id }, 'undo-part2')
  849  |   expect(await newest()).toMatchObject({ id: later.id, state: 'active', delayMinutes: null })
  850  |   await done('change.undo', { changeId: later.id })
  851  |   expect(switchOf(p)).toBe('-')
  852  |   expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  853  | 
  854  |   const path = settled(makeTask('przerwane', PROGRAM)), xml = fingerprint(taskFile(path))
  855  |   const id = makeService('RsZmianyAuto', PROGRAM, 'auto'), dump = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  856  |   const now = (what: string): string => (what === 'task' ? fingerprint(taskFile(path)) : raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`))
  857  |   for (const [what, cmd, args, before] of [['task', 'task.set', { target: `task:${path}`, enabled: false }, xml], ['service', 'service.set', { target: id, start: 'manual' }, dump]] as const) {
  858  |     await cut(cmd, args, 'journal')
  859  |     expect(await newest()).toMatchObject({ what, state: 'undone' })
  860  |     expect(now(what)).toBe(before)
  861  |     await cut(cmd, args, 'part1')
  862  |     const c = await newest()
  863  |     expect(c).toMatchObject({ what, state: 'active' })
  864  |     expect(now(what)).not.toBe(before)
  865  |     await done('change.undo', { changeId: c.id })
  866  |     expect(now(what)).toBe(before)
  867  |   }
  868  | 
  869  |   // Somebody changed it while the service was down.
  870  |   await cut('startup.set', { target: p.id, state: 'off' }, 'part1')
  871  |   set(p.hive, p.switches, p.name, '3:020000000000000000000000')
  872  |   expect(await newest()).toMatchObject({ state: 'changed-elsewhere' })
  873  |   expect(switchOf(p)).toBe('3:020000000000000000000000')
  874  |   makeEntries()
  875  | })
  876  | 
  877  | test('dziennik: pełna wartość przed zmianą, uszkodzony wpis nie zasłania innych', async () => {
  878  |   makeEntries()
  879  |   const p = PLACES[1]!
  880  |   set(p.hive, p.switches, p.name, '3:0600aabbcc')
  881  |   await cut('startup.set', { target: p.id, state: 'off' }, 'journal')
  882  |   const files = readdirSync(JOURNAL).filter((f) => f.endsWith('.json'))
  883  |   const texts = files.map((f) => readFileSync(`${JOURNAL}\\${f}`, 'utf8'))
  884  |   const { signature, ...entry } = texts.map((t) => JSON.parse(t) as { state: string; signature: string }).find((r) => r.state === 'pending')!
  885  |   expect(texts).toContain(sealed(entry))
  886  |   expect(signature).toMatch(/^[0-9a-f]{64}$/)
  887  |   expect(entry).toMatchObject({ target: p.id, parts: [{ kind: 'value', place: 'machine', name: 'RS wpis', before: '3:0600aabbcc', after: expect.stringMatching(/^3:03000000/) as unknown }] })
  888  |   expect(await gaps()).toEqual([])
  889  |   const known = (await changes()).length
  890  |   // Half a file, a part that is no part, another change's entry, a state nobody knows, one nobody has signed, a foreign name; the last one is only an unfinished write.
  891  |   const good = { target: p.id, state: 'active', parts: [{ kind: 'value', place: 'machine', key: 'x', name: 'x' }] }
  892  |   const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((x) => x.repeat(32)) as [string, string, string, string, string]
  893  |   const broken: [string, string][] = [
  894  |     [`${a}.json`, '{"id":'], [`${b}.json`, sealed({ ...good, id: b, parts: ['x'] })], [`${c}.json`, sealed({ ...good, id: a })],
  895  |     [`${d}.json`, sealed({ ...good, id: d, state: 'x' })], [`${e}.json`, sealed({ ...good, id: e }).replace('active', 'undone')], ['notatki.json', '{}'], [`${a}.new`, 'x']
  896  |   ]
  897  |   try {
  898  |     writeFileSync(`${JOURNAL}\\${broken[0]![0]}`, broken[0]![1])
  899  |     expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu w dzienniku zmian nie da się odczytać\. /)])
  900  |     for (const [name, body] of broken) writeFileSync(`${JOURNAL}\\${name}`, body)
  901  |     const said = await gaps()
  902  |     expect(said).toEqual([expect.stringMatching(/^Nieczytelne wpisy w dzienniku zmian: 6\. [^\\]*\.$/)])
  903  |     expect(await changes()).toHaveLength(known)
  904  |     expect((await changes())[0]).toMatchObject({ target: p.id, state: 'undone' })
  905  |   } finally {
  906  |     for (const [name] of broken) rmSync(`${JOURNAL}\\${name}`, { force: true })
  907  |   }
  908  |   expect(await gaps()).toEqual([])
  909  | })
  910  | 
  911  | test('wpis dziennika: dowiązanie pod nazwą pliku roboczego nie prowadzi zapisu gdzie indziej', async () => {
  912  |   makeEntries()
  913  |   const p = PLACES[1]!, other = `${HERE}\\cudzy plik.txt`
  914  |   for (const [what, link] of [['druga nazwa pliku', linkSync], ['dowiązanie', symlinkSync]] as const) {
  915  |     writeFileSync(other, 'cudze')
  916  |     const c = await done('startup.set', { target: p.id, state: 'off' })
  917  |     const entry = `${JOURNAL}\\${c.id}`
  918  |     link(other, `${entry}.new`)
  919  |     expect.soft(await done('change.undo', { changeId: c.id }), what).toEqual({ ...c, state: 'undone' })
> 920  |     expect.soft(readFileSync(other, 'utf8'), what).toBe('cudze')
       |                                                    ^ Error: dowiązanie
  921  |     expect.soft(existsSync(`${entry}.new`), what).toBe(false)
  922  |     const now = lstatSync(`${entry}.json`)
  923  |     expect.soft([now.isSymbolicLink(), now.nlink], what).toEqual([false, 1])
  924  |   }
  925  |   rmSync(other)
  926  | })
  927  | 
  928  | // ------------------------------------------------------------------ with Windows' consent
  929  | 
  930  | test('usługa z listy chronionej: ostrzeżenie, bilet, zgoda Windowsa i cofnięcie tą samą drogą', async () => {
  931  |   const id = makeService('RsZmianyStraz', GUARDED, 'auto')
  932  |   const dump = (): string => raw('dump', 'HKLM', `${SERVICES}\\RsZmianyStraz`)
  933  |   const before = dump()
  934  |   await refused('service.set', { target: id, start: 'manual' }, 'ostrzezenie', 'Tailscale')
  935  |   const wait = async (cmd: string, args: Record<string, unknown>): Promise<{ ticketId: string; summary: string; changeId: string }> => {
  936  |     const r = await ask(cmd, args)
  937  |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.any(String) as unknown, summary: expect.stringContaining('RsZmianyStraz') as unknown, changeId: expect.any(String) as unknown })
  938  |     // Nothing has happened yet, and nobody may think it has.
  939  |     expect(r).not.toHaveProperty('change')
  940  |     return r as unknown as { ticketId: string; summary: string; changeId: string }
  941  |   }
  942  |   const consent = (t: { ticketId: string; summary: string }): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary })
  943  |   const first = await wait('service.set', { target: id, start: 'manual', ack: true })
  944  |   expect(dump()).toBe(before)
  945  |   expect(await stateOf(first.changeId)).toBeUndefined()
  946  |   const second = await wait('service.set', { target: id, start: 'manual', ack: true })
  947  |   // The first was replaced by the second: its consent does nothing.
  948  |   expect(await consent(first)).toMatchObject({ ok: false, code: 'brak' })
  949  |   expect(dump()).toBe(before)
  950  |   expect(await consent(second)).toMatchObject({ ok: true })
  951  |   const c = (await changes()).find((x) => x.id === second.changeId)!
  952  |   expect(c).toMatchObject({ what: 'service', target: id, state: 'active' })
  953  |   expect(startOf('RsZmianyStraz')).toBe('DEMAND_START')
  954  |   await refused('service.set', { target: id, start: 'delayed', ack: true }, 'odmowa', 'cofnij poprzednią')
  955  | 
  956  |   const back = await wait('change.undo', { changeId: c.id })
  957  |   expect(back.changeId).toBe(c.id)
  958  |   expect(await stateOf(c.id)).toBe('active')
  959  |   expect(await consent(back)).toMatchObject({ ok: true })
  960  |   expect(await stateOf(c.id)).toBe('undone')
  961  |   expect(dump()).toBe(before)
  962  | 
  963  |   // Changed between the question and the consent.
  964  |   const late = await wait('service.set', { target: id, start: 'manual', ack: true })
  965  |   run('sc.exe', ['config', 'RsZmianyStraz', 'start=', 'delayed-auto'])
  966  |   const theirs = dump()
  967  |   expect(await consent(late)).toMatchObject({ ok: false, code: 'zmienione' })
  968  |   expect(await stateOf(late.changeId)).toBeUndefined()
  969  |   expect(dump()).toBe(theirs)
  970  |   // rs-admin broken off long ago: the service looks for itself.
  971  |   const broken = await wait('service.set', { target: id, start: 'manual', ack: true })
  972  |   const file = `${JOURNAL}\\${broken.changeId}.json`
  973  |   await stopService(TEST)
  974  |   const { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  975  |   expect(signature).toBeTruthy()
  976  |   writeFileSync(file, sealed({ ...entry, state: 'pending', touchedAt: Date.now() - 120_000 }))
  977  |   expect(await stateOf(broken.changeId)).toBe('undone')
  978  |   expect(await consent(broken)).toMatchObject({ ok: false })
  979  |   expect(dump()).toBe(theirs)
  980  | })
  981  | 
  982  | // ------------------------------------------------------------------ whose account
  983  | 
  984  | /** Lines to the pipe from an ordinary account whose own registry is loaded, and its answers. `level`: what it lets the service do. */
  985  | function asOwner(level: string, before: string, lines: string[], after = ''): string[] {
  986  |   const base = `${SHARED}\\konto`
  987  |   rmSync(`${base}.txt`, { force: true })
  988  |   writeFileSync(`${base}.ps1`, `\ufeff$ErrorActionPreference='Stop'
  989  | function Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }
  990  | try {
  991  | ${before}
  992  | $p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', '${level}', 'None')
  993  | $p.Connect(20000)
  994  | $w = New-Object IO.StreamWriter($p, (New-Object Text.UTF8Encoding $false)); $r = New-Object IO.StreamReader($p, (New-Object Text.UTF8Encoding $false))
  995  | $id = ''
  996  | foreach ($l in @(${lines.map((l) => `'${l}'`).join(', ')})) {
  997  |   $w.Write($l.Replace('$ID', $id) + "\`n"); $w.Flush()
  998  |   do { $a = $r.ReadLine() } while ($a -ne $null -and -not $a.Contains('"re":'))
  999  |   Say $a
  1000 |   if ($a -match '"change":\\{"id":"([0-9a-f]{32})"') { $id = $Matches[1] }
  1001 | }
  1002 | $p.Dispose()
  1003 | ${after}
  1004 | } catch { Say "BŁĄD $($_.Exception.GetBaseException().Message)" }
  1005 | `)
  1006 |   ps(`$c = New-Object PSCredential('${owner.name}', (ConvertTo-SecureString '${owner.word}' -AsPlainText -Force))
  1007 |     Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1' -Credential $c -LoadUserProfile -WindowStyle Hidden -WorkingDirectory '${SHARED}' -Wait`)
  1008 |   return readFileSync(`${base}.txt`, 'utf8').trim().split('\n')
  1009 | }
  1010 | 
  1011 | test('zwykłe konto zmienia tylko swoje, a cudzych zmian nie widzi', async () => {
  1012 |   await ready()
  1013 |   // Holds the service, so that it does not end between the two accounts.
  1014 |   await changes()
  1015 |   const make = `if (-not (Test-Path 'HKCU:\\${RUN}')) { New-Item 'HKCU:\\${RUN}' -Force | Out-Null }; Set-ItemProperty 'HKCU:\\${RUN}' 'RS konto' '"${PROGRAM}" /konto'`
  1016 |   const now = `Say $(if (($k = Get-Item 'HKCU:\\${SWITCH}\\Run' -ErrorAction SilentlyContinue) -and $k.GetValue('RS konto')) { ($k.GetValue('RS konto') | % { $_.ToString('x2') }) -join '' } else { 'brak' })`
  1017 |   const mine = 'run-user:RS konto'
  1018 |   const off = JSON.stringify({ id: 1, cmd: 'startup.set', target: mine, state: 'off' }), seen = JSON.stringify({ id: 2, cmd: 'changes.list' }), undo = '{"id":3,"cmd":"change.undo","changeId":"$ID"}'
  1019 | 
  1020 |   // A client that does not lend its rights: the service must not go on with its own.
```