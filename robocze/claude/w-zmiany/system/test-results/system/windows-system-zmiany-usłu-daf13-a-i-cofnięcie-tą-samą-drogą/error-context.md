# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> usługa z listy chronionej: ostrzeżenie, bilet, zgoda Windowsa i cofnięcie tą samą drogą
- Location: tests\windows\system-zmiany.spec.ts:728:1

# Error details

```
Error: expect(received).toBeTruthy()

Received: undefined
```

# Test source

```ts
  673 |     await cut(cmd, args, 'journal')
  674 |     expect(await newest()).toMatchObject({ what, state: 'undone' })
  675 |     expect(now(what)).toBe(before)
  676 |     await cut(cmd, args, 'part1')
  677 |     const c = await newest()
  678 |     expect(c).toMatchObject({ what, state: 'active' })
  679 |     expect(now(what)).not.toBe(before)
  680 |     await done('change.undo', { changeId: c.id })
  681 |     expect(now(what)).toBe(before)
  682 |   }
  683 | 
  684 |   // Somebody changed it while the service was down.
  685 |   await cut('startup.set', { target: p.id, state: 'off' }, 'part1')
  686 |   set(p.hive, p.switches, p.name, '3:020000000000000000000000')
  687 |   expect(await newest()).toMatchObject({ state: 'changed-elsewhere' })
  688 |   expect(switchOf(p)).toBe('3:020000000000000000000000')
  689 |   makeEntries()
  690 | })
  691 | 
  692 | test('dziennik: pełna wartość przed zmianą, uszkodzony wpis nie zasłania innych', async () => {
  693 |   makeEntries()
  694 |   const p = PLACES[1]!
  695 |   set(p.hive, p.switches, p.name, '3:0600aabbcc')
  696 |   await cut('startup.set', { target: p.id, state: 'off' }, 'journal')
  697 |   const files = readdirSync(JOURNAL).filter((f) => f.endsWith('.json'))
  698 |   const texts = files.map((f) => readFileSync(`${JOURNAL}\\${f}`, 'utf8'))
  699 |   const { signature, ...entry } = texts.map((t) => JSON.parse(t) as { state: string; signature: string }).find((r) => r.state === 'pending')!
  700 |   expect(texts).toContain(sealed(entry))
  701 |   expect(signature).toMatch(/^[0-9a-f]{64}$/)
  702 |   expect(entry).toMatchObject({ target: p.id, parts: [{ kind: 'value', place: 'machine', name: 'RS wpis', before: '3:0600aabbcc', after: expect.stringMatching(/^3:03000000/) as unknown }] })
  703 |   expect(await gaps()).toEqual([])
  704 |   const known = (await changes()).length
  705 |   // Half a file, a part that is no part, another change's entry, a state nobody knows, one nobody has signed, a foreign name; the last one is only an unfinished write.
  706 |   const good = { target: p.id, state: 'active', parts: [{ kind: 'value', place: 'machine', key: 'x', name: 'x' }] }
  707 |   const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((x) => x.repeat(32)) as [string, string, string, string, string]
  708 |   const broken: [string, string][] = [
  709 |     [`${a}.json`, '{"id":'], [`${b}.json`, sealed({ ...good, id: b, parts: ['x'] })], [`${c}.json`, sealed({ ...good, id: a })],
  710 |     [`${d}.json`, sealed({ ...good, id: d, state: 'x' })], [`${e}.json`, sealed({ ...good, id: e }).replace('active', 'undone')], ['notatki.json', '{}'], [`${a}.new`, 'x']
  711 |   ]
  712 |   try {
  713 |     writeFileSync(`${JOURNAL}\\${broken[0]![0]}`, broken[0]![1])
  714 |     expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu w dzienniku zmian nie da się odczytać\. /)])
  715 |     for (const [name, body] of broken) writeFileSync(`${JOURNAL}\\${name}`, body)
  716 |     const said = await gaps()
  717 |     expect(said).toEqual([expect.stringMatching(/^Nieczytelne wpisy w dzienniku zmian: 6\. [^\\]*\.$/)])
  718 |     expect(await changes()).toHaveLength(known)
  719 |     expect((await changes())[0]).toMatchObject({ target: p.id, state: 'undone' })
  720 |   } finally {
  721 |     for (const [name] of broken) rmSync(`${JOURNAL}\\${name}`, { force: true })
  722 |   }
  723 |   expect(await gaps()).toEqual([])
  724 | })
  725 | 
  726 | // ------------------------------------------------------------------ with Windows' consent
  727 | 
  728 | test('usługa z listy chronionej: ostrzeżenie, bilet, zgoda Windowsa i cofnięcie tą samą drogą', async () => {
  729 |   const id = makeService('RsZmianyStraz', GUARDED, 'auto')
  730 |   const dump = (): string => raw('dump', 'HKLM', `${SERVICES}\\RsZmianyStraz`)
  731 |   const before = dump()
  732 |   await refused('service.set', { target: id, start: 'manual' }, 'ostrzezenie', 'Tailscale')
  733 |   const wait = async (cmd: string, args: Record<string, unknown>): Promise<{ ticketId: string; summary: string; changeId: string }> => {
  734 |     const r = await ask(cmd, args)
  735 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.any(String) as unknown, summary: expect.stringContaining('RsZmianyStraz') as unknown, changeId: expect.any(String) as unknown })
  736 |     // Nothing has happened yet, and nobody may think it has.
  737 |     expect(r).not.toHaveProperty('change')
  738 |     return r as unknown as { ticketId: string; summary: string; changeId: string }
  739 |   }
  740 |   const consent = (t: { ticketId: string; summary: string }): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary })
  741 |   const first = await wait('service.set', { target: id, start: 'manual', ack: true })
  742 |   expect(dump()).toBe(before)
  743 |   expect(await stateOf(first.changeId)).toBeUndefined()
  744 |   const second = await wait('service.set', { target: id, start: 'manual', ack: true })
  745 |   // The first was replaced by the second: its consent does nothing.
  746 |   expect(await consent(first)).toMatchObject({ ok: false, code: 'brak' })
  747 |   expect(dump()).toBe(before)
  748 |   expect(await consent(second)).toMatchObject({ ok: true })
  749 |   const c = (await changes()).find((x) => x.id === second.changeId)!
  750 |   expect(c).toMatchObject({ what: 'service', target: id, state: 'active' })
  751 |   expect(startOf('RsZmianyStraz')).toBe('DEMAND_START')
  752 |   await refused('service.set', { target: id, start: 'delayed', ack: true }, 'odmowa', 'cofnij poprzednią')
  753 | 
  754 |   const back = await wait('change.undo', { changeId: c.id })
  755 |   expect(back.changeId).toBe(c.id)
  756 |   expect(await stateOf(c.id)).toBe('active')
  757 |   expect(await consent(back)).toMatchObject({ ok: true })
  758 |   expect(await stateOf(c.id)).toBe('undone')
  759 |   expect(dump()).toBe(before)
  760 | 
  761 |   // Changed between the question and the consent.
  762 |   const late = await wait('service.set', { target: id, start: 'manual', ack: true })
  763 |   run('sc.exe', ['config', 'RsZmianyStraz', 'start=', 'delayed-auto'])
  764 |   const theirs = dump()
  765 |   expect(await consent(late)).toMatchObject({ ok: false, code: 'zmienione' })
  766 |   expect(await stateOf(late.changeId)).toBeUndefined()
  767 |   expect(dump()).toBe(theirs)
  768 |   // rs-admin broken off long ago: the service looks for itself.
  769 |   const broken = await wait('service.set', { target: id, start: 'manual', ack: true })
  770 |   const file = `${JOURNAL}\\${broken.changeId}.json`
  771 |   await stopService(TEST)
  772 |   const { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
> 773 |   expect(signature).toBeTruthy()
      |                     ^ Error: expect(received).toBeTruthy()
  774 |   writeFileSync(file, sealed({ ...entry, state: 'pending', touchedAt: Date.now() - 120_000 }))
  775 |   expect(await stateOf(broken.changeId)).toBe('undone')
  776 |   expect(await consent(broken)).toMatchObject({ ok: false })
  777 |   expect(dump()).toBe(theirs)
  778 | })
  779 | 
  780 | // ------------------------------------------------------------------ whose account
  781 | 
  782 | /** Lines to the pipe from an ordinary account whose own registry is loaded, and its answers. `level`: what it lets the service do. */
  783 | function asOwner(level: string, before: string, lines: string[], after = ''): string[] {
  784 |   const base = `${SHARED}\\konto`
  785 |   rmSync(`${base}.txt`, { force: true })
  786 |   writeFileSync(`${base}.ps1`, `\ufeff$ErrorActionPreference='Stop'
  787 | function Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }
  788 | try {
  789 | ${before}
  790 | $p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', '${level}', 'None')
  791 | $p.Connect(20000)
  792 | $w = New-Object IO.StreamWriter($p, (New-Object Text.UTF8Encoding $false)); $r = New-Object IO.StreamReader($p, (New-Object Text.UTF8Encoding $false))
  793 | $id = ''
  794 | foreach ($l in @(${lines.map((l) => `'${l}'`).join(', ')})) {
  795 |   $w.Write($l.Replace('$ID', $id) + "\`n"); $w.Flush()
  796 |   do { $a = $r.ReadLine() } while ($a -ne $null -and -not $a.Contains('"re":'))
  797 |   Say $a
  798 |   if ($a -match '"change":\\{"id":"([0-9a-f]{32})"') { $id = $Matches[1] }
  799 | }
  800 | $p.Dispose()
  801 | ${after}
  802 | } catch { Say "BŁĄD $($_.Exception.GetBaseException().Message)" }
  803 | `)
  804 |   ps(`$c = New-Object PSCredential('${owner.name}', (ConvertTo-SecureString '${owner.word}' -AsPlainText -Force))
  805 |     Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1' -Credential $c -LoadUserProfile -WindowStyle Hidden -WorkingDirectory '${SHARED}' -Wait`)
  806 |   return readFileSync(`${base}.txt`, 'utf8').trim().split('\n')
  807 | }
  808 | 
  809 | test('zwykłe konto zmienia tylko swoje, a cudzych zmian nie widzi', async () => {
  810 |   await ready()
  811 |   // Holds the service, so that it does not end between the two accounts.
  812 |   await changes()
  813 |   const make = `if (-not (Test-Path 'HKCU:\\${RUN}')) { New-Item 'HKCU:\\${RUN}' -Force | Out-Null }; Set-ItemProperty 'HKCU:\\${RUN}' 'RS konto' '"${PROGRAM}" /konto'`
  814 |   const now = `Say $(if (($k = Get-Item 'HKCU:\\${SWITCH}\\Run' -ErrorAction SilentlyContinue) -and $k.GetValue('RS konto')) { ($k.GetValue('RS konto') | % { $_.ToString('x2') }) -join '' } else { 'brak' })`
  815 |   const mine = 'run-user:RS konto'
  816 |   const off = JSON.stringify({ id: 1, cmd: 'startup.set', target: mine, state: 'off' }), seen = JSON.stringify({ id: 2, cmd: 'changes.list' }), undo = '{"id":3,"cmd":"change.undo","changeId":"$ID"}'
  817 | 
  818 |   // A client that does not lend its rights: the service must not go on with its own.
  819 |   for (const level of ['Identification', 'Anonymous']) {
  820 |     const [said, value] = asOwner(level, make, [off], now)
  821 |     expect(JSON.parse(said!), level).toMatchObject({ re: 1, ok: false, code: 'odmowa' })
  822 |     expect(value).toBe('brak')
  823 |   }
  824 | 
  825 |   const [set1, list1, value1] = asOwner('Impersonation', make, [off, seen], now)
  826 |   const change = (JSON.parse(set1!) as Did).change!
  827 |   expect(change).toMatchObject({ target: mine, name: TITLE, state: 'active' })
  828 |   expect((JSON.parse(list1!) as { entries: Change[] }).entries).toContainEqual(change)
  829 |   expect(value1).toMatch(/^03000000/)
  830 |   // The administrator who runs this test has the same entry of its own: that one is not touched, and the change is not theirs.
  831 |   expect(await stateOf(change.id)).toBeUndefined()
  832 |   await refused('change.undo', { changeId: change.id }, 'brak')
  833 |   const p = PLACES[0]!
  834 |   const own = await done('startup.set', { target: p.id, state: 'off' })
  835 |   const [other, back, after] = asOwner('Impersonation', '', [JSON.stringify({ id: 4, cmd: 'change.undo', changeId: own.id }), undo.replace('$ID', change.id)], now)
  836 |   expect(JSON.parse(other!)).toMatchObject({ ok: false, code: 'brak' })
  837 |   expect(JSON.parse(back!)).toMatchObject({ ok: true, change: { id: change.id, state: 'undone' } })
  838 |   expect(after).toBe('brak')
  839 |   await done('change.undo', { changeId: own.id })
  840 | })
  841 | 
  842 | test('zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne', async () => {
  843 |   const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`, shown = `task:${makeTask('widoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;BU)')}`
  844 |   const svc = (cmd: string, args: Record<string, unknown>): { send: Record<string, unknown> } => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  845 |   const off = (target: string): { send: Record<string, unknown> } => svc('task.set', { target, enabled: false })
  846 |   const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  847 |   expect(theirs.map((t) => t.id)).toContain(shown)
  848 |   expect(theirs.map((t) => t.id)).not.toContain(hidden)
  849 |   const others = theirs.filter((t) => t.id !== shown && !t.microsoft)
  850 |   const [no, yes, ...rest] = agentAs(owner, 'helper-test', [off(hidden), off(shown), ...others.map((t) => off(t.id))]).answers
  851 |   expect(no).toMatchObject({ ok: false, code: 'brak' })
  852 |   expect(yes).toMatchObject({ ok: true })
  853 |   for (const [i, r] of rest.entries()) expect(['odmowa-test', 'odmowa', 'ostrzezenie'], others[i]!.id).toContain(r.code)
  854 |   // Whoever may use the helper may undo what is changed for the whole computer.
  855 |   await done('change.undo', { changeId: (yes!.change as Change).id })
  856 | })
  857 | 
  858 | // ------------------------------------------------------------------ the three readings
  859 | 
  860 | test('historia startu, wpływ programów i stan dysków', async () => {
  861 |   const boots = await ask('boot.history')
  862 |   expect(boots, JSON.stringify(boots)).toMatchObject({ ok: true })
  863 |   const rows = boots.rows as BootRow[], gaps = boots.gaps as string[]
  864 |   console.log(`boot.history: ${JSON.stringify(rows.slice(0, 3))} ${JSON.stringify(gaps)}`)
  865 |   const theirs = Number(ps("@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 100 -ErrorAction SilentlyContinue).Count"))
  866 |   const last = Number(ps("$e = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 1; [long](($e.TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds)"))
  867 |   expect(theirs).toBeGreaterThan(0)
  868 |   expect(rows.length).toBeGreaterThanOrEqual(theirs)
  869 |   expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).sort((a, b) => b - a))
  870 |   expect(rows.some((r) => Math.abs(r.at - last) < 2000 && r.kind !== null)).toBe(true)
  871 |   // No time without a measurement, and then a sentence.
  872 |   expect(rows.every((r) => r.ms === null || r.ms > 0)).toBe(true)
  873 |   if (rows.every((r) => r.ms === null)) expect(gaps.join(' ')).toMatch(/pomiar|ile trwał/)
```