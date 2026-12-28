# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> dziennik: pełna wartość przed zmianą, uszkodzony wpis nie zasłania innych
- Location: tests\windows\system-zmiany.spec.ts:595:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

Expected: []
Received: undefined
```

# Test source

```ts
  503 |   const c = await done('startup.set', { target: id, state: 'off' })
  504 |   // The key is swapped for a link after the change, then before one.
  505 |   raw('remove', 'HKCU', key)
  506 |   raw('link', 'HKCU', key, `\\REGISTRY\\USER\\${me}\\${target}`)
  507 |   try {
  508 |     // The link works: an ordinary program comes to the other key through it.
  509 |     expect(get('HKCU', key, 'State')).toBe('4:02000000')
  510 |     set('HKCU', target, 'State', '4:01000000')
  511 |     await refused('change.undo', { changeId: c.id }, 'zmienione')
  512 |     expect(get('HKCU', target, 'State')).toBe('4:01000000')
  513 |     set('HKCU', target, 'State', '4:02000000')
  514 |     await refused('startup.set', { target: id, state: 'off' }, 'odmowa', 'dowiązaniem')
  515 |     expect(get('HKCU', target, 'State')).toBe('4:02000000')
  516 |   } finally {
  517 |     raw('unlink', 'HKCU', key)
  518 |   }
  519 |   const file = `${dirname(PLACES[3]!.file!)}\\RS dowiązanie.lnk`
  520 |   symlinkSync(PLACES[3]!.file!, file)
  521 |   try {
  522 |     await refused('startup.set', { target: 'folder-user:RS dowiązanie.lnk', state: 'off' }, 'odmowa', 'dowiązanie')
  523 |     expect(get('HKCU', `${SWITCH}\\StartupFolder`, 'RS dowiązanie.lnk')).toBe('-')
  524 |   } finally {
  525 |     rmSync(file, { force: true })
  526 |   }
  527 | })
  528 | 
  529 | // ------------------------------------------------------------------ broken off
  530 | 
  531 | /** The service ends at this place as if the power went out; the next question starts it again. */
  532 | async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  533 |   const r = await ask(cmd, { ...args, break: at })
  534 |   expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  535 |   expect((await untilState(TEST, 1)).state).toBe(1)
  536 | }
  537 | 
  538 | test('przerwane między dziennikiem a systemem: wpis dostaje prawdziwy stan', async () => {
  539 |   makeEntries()
  540 |   const p = PLACES[0]!, machine = PLACES[1]!
  541 |   const newest = async (): Promise<Change> => (await changes())[0]!
  542 |   for (const x of [p, machine]) {
  543 |     await cut('startup.set', { target: x.id, state: 'off' }, 'journal')
  544 |     expect(await newest()).toMatchObject({ target: x.id, state: 'undone' })
  545 |     expect(switchOf(x)).toBe('-')
  546 |     await cut('startup.set', { target: x.id, state: 'off' }, 'part1')
  547 |     const c = await newest()
  548 |     expect(c).toMatchObject({ target: x.id, state: 'active' })
  549 |     await cut('change.undo', { changeId: c.id }, 'undo-journal')
  550 |     expect(await stateOf(c.id)).toBe('active')
  551 |     expect(switchOf(x)).toMatch(/^3:03/)
  552 |     await cut('change.undo', { changeId: c.id }, 'undo-part1')
  553 |     expect(await stateOf(c.id)).toBe('undone')
  554 |     expect(switchOf(x)).toBe('-')
  555 |   }
  556 | 
  557 |   // Off without the task that would start it later: then it is simply off, and says so.
  558 |   await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part1')
  559 |   const off = await newest()
  560 |   expect(off).toMatchObject({ state: 'active', delayMinutes: null })
  561 |   expect(off.summary).not.toContain('min')
  562 |   await done('change.undo', { changeId: off.id })
  563 |   await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part2')
  564 |   const later = await newest()
  565 |   expect(later).toMatchObject({ state: 'active', delayMinutes: 4 })
  566 |   await cut('change.undo', { changeId: later.id }, 'undo-part2')
  567 |   expect(await newest()).toMatchObject({ id: later.id, state: 'active', delayMinutes: null })
  568 |   await done('change.undo', { changeId: later.id })
  569 |   expect(switchOf(p)).toBe('-')
  570 |   expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  571 | 
  572 |   const path = settled(makeTask('przerwane', PROGRAM)), xml = fingerprint(taskFile(path))
  573 |   const id = makeService('RsZmianyAuto', PROGRAM, 'auto'), dump = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  574 |   const now = (what: string): string => (what === 'task' ? fingerprint(taskFile(path)) : raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`))
  575 |   for (const [what, cmd, args, before] of [['task', 'task.set', { target: `task:${path}`, enabled: false }, xml], ['service', 'service.set', { target: id, start: 'manual' }, dump]] as const) {
  576 |     await cut(cmd, args, 'journal')
  577 |     expect(await newest()).toMatchObject({ what, state: 'undone' })
  578 |     expect(now(what)).toBe(before)
  579 |     await cut(cmd, args, 'part1')
  580 |     const c = await newest()
  581 |     expect(c).toMatchObject({ what, state: 'active' })
  582 |     expect(now(what)).not.toBe(before)
  583 |     await done('change.undo', { changeId: c.id })
  584 |     expect(now(what)).toBe(before)
  585 |   }
  586 | 
  587 |   // Somebody changed it while the service was down.
  588 |   await cut('startup.set', { target: p.id, state: 'off' }, 'part1')
  589 |   set(p.hive, p.switches, p.name, '3:020000000000000000000000')
  590 |   expect(await newest()).toMatchObject({ state: 'changed-elsewhere' })
  591 |   expect(switchOf(p)).toBe('3:020000000000000000000000')
  592 |   makeEntries()
  593 | })
  594 | 
  595 | test('dziennik: pełna wartość przed zmianą, uszkodzony wpis nie zasłania innych', async () => {
  596 |   makeEntries()
  597 |   const p = PLACES[1]!
  598 |   set(p.hive, p.switches, p.name, '3:0600aabbcc')
  599 |   await cut('startup.set', { target: p.id, state: 'off' }, 'journal')
  600 |   const files = readdirSync(JOURNAL).filter((f) => f.endsWith('.json'))
  601 |   const entry = files.map((f) => JSON.parse(readFileSync(`${JOURNAL}\\${f}`, 'utf8')) as { state: string; target: string; parts: unknown[] }).find((r) => r.state === 'pending')!
  602 |   expect(entry).toMatchObject({ target: p.id, parts: [{ kind: 'value', place: 'machine', name: 'RS wpis', before: '3:0600aabbcc', after: expect.stringMatching(/^3:03000000/) as unknown }] })
> 603 |   expect(await gaps()).toEqual([])
      |                        ^ Error: expect(received).toEqual(expected) // deep equality
  604 |   const known = (await changes()).length
  605 |   // Half a file, a part that is no part, another change's entry, a state nobody knows, a foreign name; the last one is only an unfinished write.
  606 |   const good = { target: p.id, state: 'active', parts: [{ kind: 'value', place: 'machine', key: 'x', name: 'x' }] }
  607 |   const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => x.repeat(32)) as [string, string, string, string]
  608 |   const broken: [string, string][] = [
  609 |     [`${a}.json`, '{"id":'], [`${b}.json`, JSON.stringify({ ...good, id: b, parts: ['x'] })], [`${c}.json`, JSON.stringify({ ...good, id: a })],
  610 |     [`${d}.json`, JSON.stringify({ ...good, id: d, state: 'x' })], ['notatki.json', '{}'], [`${a}.new`, 'x']
  611 |   ]
  612 |   try {
  613 |     writeFileSync(`${JOURNAL}\\${broken[0]![0]}`, broken[0]![1])
  614 |     expect(await gaps()).toEqual([expect.stringMatching(/^Jednego wpisu w dzienniku zmian nie da się odczytać\. /)])
  615 |     for (const [name, body] of broken) writeFileSync(`${JOURNAL}\\${name}`, body)
  616 |     const said = await gaps()
  617 |     expect(said).toEqual([expect.stringMatching(/^Nieczytelne wpisy w dzienniku zmian: 5\. [^\\]*\.$/)])
  618 |     expect(await changes()).toHaveLength(known)
  619 |     expect((await changes())[0]).toMatchObject({ target: p.id, state: 'undone' })
  620 |   } finally {
  621 |     for (const [name] of broken) rmSync(`${JOURNAL}\\${name}`, { force: true })
  622 |   }
  623 |   expect(await gaps()).toEqual([])
  624 | })
  625 | 
  626 | // ------------------------------------------------------------------ with Windows' consent
  627 | 
  628 | test('usługa z listy chronionej: ostrzeżenie, bilet, zgoda Windowsa i cofnięcie tą samą drogą', async () => {
  629 |   const id = makeService('RsZmianyStraz', GUARDED, 'auto')
  630 |   const dump = (): string => raw('dump', 'HKLM', `${SERVICES}\\RsZmianyStraz`)
  631 |   const before = dump()
  632 |   await refused('service.set', { target: id, start: 'manual' }, 'ostrzezenie', 'Tailscale')
  633 |   const wait = async (cmd: string, args: Record<string, unknown>): Promise<{ ticketId: string; summary: string; changeId: string }> => {
  634 |     const r = await ask(cmd, args)
  635 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.any(String) as unknown, summary: expect.stringContaining('RsZmianyStraz') as unknown, changeId: expect.any(String) as unknown })
  636 |     // Nothing has happened yet, and nobody may think it has.
  637 |     expect(r).not.toHaveProperty('change')
  638 |     return r as unknown as { ticketId: string; summary: string; changeId: string }
  639 |   }
  640 |   const consent = (t: { ticketId: string; summary: string }): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary })
  641 |   const first = await wait('service.set', { target: id, start: 'manual', ack: true })
  642 |   expect(dump()).toBe(before)
  643 |   expect(await stateOf(first.changeId)).toBeUndefined()
  644 |   const second = await wait('service.set', { target: id, start: 'manual', ack: true })
  645 |   // The first was replaced by the second: its consent does nothing.
  646 |   expect(await consent(first)).toMatchObject({ ok: false, code: 'brak' })
  647 |   expect(dump()).toBe(before)
  648 |   expect(await consent(second)).toMatchObject({ ok: true })
  649 |   const c = (await changes()).find((x) => x.id === second.changeId)!
  650 |   expect(c).toMatchObject({ what: 'service', target: id, state: 'active' })
  651 |   expect(startOf('RsZmianyStraz')).toBe('DEMAND_START')
  652 |   await refused('service.set', { target: id, start: 'delayed', ack: true }, 'odmowa', 'cofnij poprzednią')
  653 | 
  654 |   const back = await wait('change.undo', { changeId: c.id })
  655 |   expect(back.changeId).toBe(c.id)
  656 |   expect(await stateOf(c.id)).toBe('active')
  657 |   expect(await consent(back)).toMatchObject({ ok: true })
  658 |   expect(await stateOf(c.id)).toBe('undone')
  659 |   expect(dump()).toBe(before)
  660 | 
  661 |   // Changed between the question and the consent.
  662 |   const late = await wait('service.set', { target: id, start: 'manual', ack: true })
  663 |   run('sc.exe', ['config', 'RsZmianyStraz', 'start=', 'delayed-auto'])
  664 |   const theirs = dump()
  665 |   expect(await consent(late)).toMatchObject({ ok: false, code: 'zmienione' })
  666 |   expect(await stateOf(late.changeId)).toBeUndefined()
  667 |   expect(dump()).toBe(theirs)
  668 |   // rs-admin broken off long ago: the service looks for itself.
  669 |   const broken = await wait('service.set', { target: id, start: 'manual', ack: true })
  670 |   const file = `${JOURNAL}\\${broken.changeId}.json`
  671 |   await stopService(TEST)
  672 |   writeFileSync(file, readFileSync(file, 'utf8').replace('"state":"waiting"', '"state":"pending"').replace(/"touchedAt":\d+/, `"touchedAt":${Date.now() - 120_000}`))
  673 |   expect(await stateOf(broken.changeId)).toBe('undone')
  674 |   expect(await consent(broken)).toMatchObject({ ok: false })
  675 |   expect(dump()).toBe(theirs)
  676 | })
  677 | 
  678 | // ------------------------------------------------------------------ whose account
  679 | 
  680 | /** Lines to the pipe from an ordinary account whose own registry is loaded, and its answers. `level`: what it lets the service do. */
  681 | function asOwner(level: string, before: string, lines: string[], after = ''): string[] {
  682 |   const base = `${SHARED}\\konto`
  683 |   rmSync(`${base}.txt`, { force: true })
  684 |   writeFileSync(`${base}.ps1`, `\ufeff$ErrorActionPreference='Stop'
  685 | function Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }
  686 | try {
  687 | ${before}
  688 | $p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', '${level}', 'None')
  689 | $p.Connect(20000)
  690 | $w = New-Object IO.StreamWriter($p, (New-Object Text.UTF8Encoding $false)); $r = New-Object IO.StreamReader($p, (New-Object Text.UTF8Encoding $false))
  691 | $id = ''
  692 | foreach ($l in @(${lines.map((l) => `'${l}'`).join(', ')})) {
  693 |   $w.Write($l.Replace('$ID', $id) + "\`n"); $w.Flush()
  694 |   do { $a = $r.ReadLine() } while ($a -ne $null -and -not $a.Contains('"re":'))
  695 |   Say $a
  696 |   if ($a -match '"change":\\{"id":"([0-9a-f]{32})"') { $id = $Matches[1] }
  697 | }
  698 | $p.Dispose()
  699 | ${after}
  700 | } catch { Say "BŁĄD $($_.Exception.GetBaseException().Message)" }
  701 | `)
  702 |   ps(`$c = New-Object PSCredential('${owner.name}', (ConvertTo-SecureString '${owner.word}' -AsPlainText -Force))
  703 |     Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1' -Credential $c -LoadUserProfile -WindowStyle Hidden -WorkingDirectory '${SHARED}' -Wait`)
```