# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć
- Location: tests\windows\system-zmiany.spec.ts:811:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "changed-elsewhere"
Received: "undone"
```

# Test source

```ts
  726 |   expect((JSON.parse(list1!) as { entries: Change[] }).entries).toContainEqual(change)
  727 |   expect(value1).toMatch(/^03000000/)
  728 |   // The administrator who runs this test has the same entry of its own: that one is not touched, and the change is not theirs.
  729 |   expect(await stateOf(change.id)).toBeUndefined()
  730 |   await refused('change.undo', { changeId: change.id }, 'brak')
  731 |   const p = PLACES[0]!
  732 |   const own = await done('startup.set', { target: p.id, state: 'off' })
  733 |   const [other, back, after] = asOwner('Impersonation', '', [JSON.stringify({ id: 4, cmd: 'change.undo', changeId: own.id }), undo.replace('$ID', change.id)], now)
  734 |   expect(JSON.parse(other!)).toMatchObject({ ok: false, code: 'brak' })
  735 |   expect(JSON.parse(back!)).toMatchObject({ ok: true, change: { id: change.id, state: 'undone' } })
  736 |   expect(after).toBe('brak')
  737 |   await done('change.undo', { changeId: own.id })
  738 | })
  739 | 
  740 | test('zadanie, którego konto nie widzi, dla usługi nie istnieje; każde z listy agenta jest widoczne', async () => {
  741 |   const hidden = `task:${makeTask('niewidoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)')}`, shown = `task:${makeTask('widoczne', PROGRAM, undefined, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;BU)')}`
  742 |   const svc = (cmd: string, args: Record<string, unknown>): { send: Record<string, unknown> } => ({ send: { cmd: 'svc', call: { ...args, cmd } } })
  743 |   const off = (target: string): { send: Record<string, unknown> } => svc('task.set', { target, enabled: false })
  744 |   const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'tasks.list' } }]).answers[0]!.entries as TaskEntry[]
  745 |   expect(theirs.map((t) => t.id)).toContain(shown)
  746 |   expect(theirs.map((t) => t.id)).not.toContain(hidden)
  747 |   const others = theirs.filter((t) => t.id !== shown && !t.microsoft)
  748 |   const [no, yes, ...rest] = agentAs(owner, 'helper-test', [off(hidden), off(shown), ...others.map((t) => off(t.id))]).answers
  749 |   expect(no).toMatchObject({ ok: false, code: 'brak' })
  750 |   expect(yes).toMatchObject({ ok: true })
  751 |   for (const [i, r] of rest.entries()) expect(['odmowa-test', 'odmowa', 'ostrzezenie'], others[i]!.id).toContain(r.code)
  752 |   // Whoever may use the helper may undo what is changed for the whole computer.
  753 |   await done('change.undo', { changeId: (yes!.change as Change).id })
  754 | })
  755 | 
  756 | // ------------------------------------------------------------------ the three readings
  757 | 
  758 | test('historia startu, wpływ programów i stan dysków', async () => {
  759 |   const boots = await ask('boot.history')
  760 |   expect(boots, JSON.stringify(boots)).toMatchObject({ ok: true })
  761 |   const rows = boots.rows as BootRow[], gaps = boots.gaps as string[]
  762 |   console.log(`boot.history: ${JSON.stringify(rows.slice(0, 3))} ${JSON.stringify(gaps)}`)
  763 |   const theirs = Number(ps("@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 100 -ErrorAction SilentlyContinue).Count"))
  764 |   const last = Number(ps("$e = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Boot'; Id=27} -MaxEvents 1; [long](($e.TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds)"))
  765 |   expect(theirs).toBeGreaterThan(0)
  766 |   expect(rows.length).toBeGreaterThanOrEqual(theirs)
  767 |   expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).sort((a, b) => b - a))
  768 |   expect(rows.some((r) => Math.abs(r.at - last) < 2000 && r.kind !== null)).toBe(true)
  769 |   // No time without a measurement, and then a sentence.
  770 |   expect(rows.every((r) => r.ms === null || r.ms > 0)).toBe(true)
  771 |   if (rows.every((r) => r.ms === null)) expect(gaps.join(' ')).toMatch(/pomiar|ile trwał/)
  772 | 
  773 |   const folder = 'C:\\Windows\\System32\\wdi\\LogFiles\\StartupInfo'
  774 |   const file = `${folder}\\${me}_StartupInfo9.xml`, made = !existsSync(folder)
  775 |   expect(existsSync(file)).toBe(false)
  776 |   const none = await ask('startup.impact')
  777 |   expect(none).toMatchObject({ ok: true })
  778 |   console.log(`startup.impact: ${JSON.stringify(none).slice(0, 300)}`)
  779 |   if (!(none.rows as unknown[]).length) expect((none.gaps as string[]).join(' ')).toContain('Windows nie zapisał')
  780 |   const xml = (body: string): string => `<?xml version="1.0" encoding="UTF-16"?><StartupData>${body}</StartupData>`
  781 |   const one = '<Process Name="C:\\RS\\a.exe" PID="4" StartedInTraceSec="1.0"><CommandLine><![CDATA[a <b>]]></CommandLine><DiskUsage Units="bytes">2048</DiskUsage><CpuUsage Units="us">1500</CpuUsage></Process>'
  782 |   try {
  783 |     mkdirSync(folder, { recursive: true })
  784 |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  785 |     const r = await ask('startup.impact')
  786 |     expect(r).toMatchObject({ ok: true, rows: [{ program: 'C:\\RS\\a.exe', diskBytes: 2048, cpuMs: 2 }] satisfies StartupImpactRow[], gaps: [] })
  787 |     writeFileSync(file, `\ufeff${xml(one).slice(0, 150)}`, 'utf16le')
  788 |     expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [], gaps: ['Pomiar programów przy ostatnim starcie jest nieczytelny.'] })
  789 |     // Of a start before the last one.
  790 |     writeFileSync(file, `\ufeff${xml(one)}`, 'utf16le')
  791 |     utimesSync(file, new Date('2020-01-01'), new Date('2020-01-01'))
  792 |     if (!(none.rows as unknown[]).length) expect(await ask('startup.impact')).toMatchObject({ ok: true, rows: [] })
  793 |   } finally {
  794 |     rmSync(made ? folder : file, { force: true, recursive: made })
  795 |   }
  796 | 
  797 |   const disks = await ask('disks.health')
  798 |   expect(disks).toMatchObject({ ok: true })
  799 |   console.log(`disks.health: ${JSON.stringify(disks.rows)}`)
  800 |   const health = disks.rows as (Pick<SensorRow, 'id' | 'celsius' | 'detail'> & { health: string | null })[]
  801 |   expect(health.map((d) => d.id).sort()).toEqual(ps("Get-CimInstance Win32_DiskDrive | % { 'dysk:' + $_.Index }").split(/\r?\n/).sort())
  802 |   for (const d of health) {
  803 |     expect(['dobry', 'uwaga', 'zly', null]).toContain(d.health)
  804 |     expect(d.detail).toMatch(/^[A-ZŁŚŻ].*\.$/)
  805 |     if (d.celsius !== null) expect(d.celsius).toBeGreaterThan(0)
  806 |   }
  807 | })
  808 | 
  809 | // ------------------------------------------------------------------ a pipe that is not the service's; last, because it breaks the installation
  810 | 
  811 | test('usunięcie pomocnika: zmiany w mocy zostają w dzienniku, a po ponownej instalacji dają się cofnąć', async () => {
  812 |   const p = PLACES[0]!, machine = PLACES[1]!
  813 |   const setup = (): { code: number | null } => run(exe('helper-test', 'rs-setup'), ['remove'])
  814 |   const remove = async (active: number): Promise<void> => {
  815 |     const r = await agent.ask('helper.remove', {}, 180_000)
  816 |     expect(r, JSON.stringify(r)).toMatchObject({ ok: true, exitCode: 0, activeChanges: active })
  817 |     expect(service(TEST).exists).toBe(false)
  818 |     expect(existsSync(TEST.programs)).toBe(false)
  819 |   }
  820 |   makeEntries()
  821 |   for (const c of await changes()) if (c.state === 'active') await done('change.undo', { changeId: c.id })
  822 | 
  823 |   // Somebody has switched it on again: there is nothing left to undo, so nothing is left behind.
  824 |   const gone = await done('startup.set', { target: machine.id, state: 'off' })
  825 |   set(machine.hive, machine.switches, machine.name, '-')
> 826 |   expect(await stateOf(gone.id)).toBe('changed-elsewhere')
      |                                  ^ Error: expect(received).toBe(expected) // Object.is equality
  827 |   await remove(0)
  828 |   expect(existsSync(TEST.data)).toBe(false)
  829 | 
  830 |   await ready()
  831 |   expect(await changes()).toEqual([])
  832 |   const undone = await done('startup.set', { target: machine.id, state: 'off' })
  833 |   await done('change.undo', { changeId: undone.id })
  834 |   const kept = await done('startup.set', { target: p.id, state: 'delay', minutes: 2 })
  835 |   const task = (await list<TaskEntry>('tasks.list')).find((t) => t.path.startsWith('\\RegulatedSpace Test\\'))!.path
  836 |   const left = switchOf(p)
  837 |   await remove(1)
  838 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  839 |   expect(readdirSync(JOURNAL).sort()).toEqual([`${kept.id}.json`, `${undone.id}.json`].sort())
  840 |   expect(ps(`(Get-Acl '${JOURNAL}').Access.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value | Sort-Object -Unique`).split(/\s+/)).toEqual(['S-1-5-18', 'S-1-5-32-544'])
  841 |   // What was changed in Windows is as it was: only the journal knows how to take it back.
  842 |   expect(switchOf(p)).toBe(left)
  843 |   expect(existsSync(taskFile(task))).toBe(true)
  844 |   // Once more there is only the journal, and it stays again.
  845 |   expect(setup().code).toBe(1001)
  846 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  847 | 
  848 |   await ready()
  849 |   expect((await changes()).map((c) => [c.id, c.state])).toEqual([[kept.id, 'active'], [undone.id, 'undone']])
  850 |   expect(await done('change.undo', { changeId: kept.id })).toMatchObject({ state: 'undone' })
  851 |   expect(switchOf(p)).toBe('-')
  852 |   expect(existsSync(taskFile(task))).toBe(false)
  853 | 
  854 |   // What cannot be read may be a change in force.
  855 |   writeFileSync(`${JOURNAL}\\${'a'.repeat(32)}.json`, '{"id":')
  856 |   await remove(0)
  857 |   expect(readdirSync(TEST.data)).toEqual(['journal'])
  858 |   await ready()
  859 |   expect(await gaps()).toHaveLength(1)
  860 |   rmSync(`${JOURNAL}\\${'a'.repeat(32)}.json`)
  861 | })
  862 | 
  863 | test('podstawiony potok nie dostaje ani bajtu i nie może się podszyć pod agenta', async () => {
  864 |   await agent.close()
  865 |   await stopService(TEST)
  866 |   // The service „runs”, but its pipe was made by another program.
  867 |   run('sc.exe', ['config', TEST.service, 'binPath=', `"${RAW}" service`])
  868 |   expect((await startService(TEST)).state).toBe(4)
  869 |   // On this account, which may take over any client that lets it: an ordinary one never could.
  870 |   const fake = spawn(RAW, ['pipe', TEST.pipe], { stdio: ['ignore', 'pipe', 'inherit'] })
  871 |   const said: string[] = []
  872 |   createInterface({ input: fake.stdout }).on('line', (l) => said.push(l))
  873 |   const round = async (): Promise<string[]> => {
  874 |     for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  875 |     expect(said.at(-1)).toBe('czeka')
  876 |     return said.splice(0).slice(0, -1)
  877 |   }
  878 |   try {
  879 |     await round()
  880 |     const then = async (work: () => Promise<unknown>): Promise<string[]> => {
  881 |       const r = await work()
  882 |       void r
  883 |       for (let i = 0; i < 100 && said.at(-1) !== 'czeka'; i++) await sleep(100)
  884 |       return said.splice(0).filter((l) => l !== 'czeka')
  885 |     }
  886 |     // 1368: nothing to act with before a byte is read. The same client without tracking gives itself away at once.
  887 |     const open = '40120000', tracked = '40160000'
  888 |     expect(await then(async () => raw('connect', TEST.pipe, open))).toEqual(['od razu 0', 'bajty 0', 'po odczycie 0'])
  889 |     expect(await then(async () => raw('connect', TEST.pipe, tracked))).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  890 |     agent = Agent.open('helper-test')
  891 |     const answers = await then(async () => {
  892 |       const r = await ask('changes.list')
  893 |       expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  894 |       expect(r.error).toContain('Inny program zajął połączenie')
  895 |     })
  896 |     expect(answers.length).toBeGreaterThan(0)
  897 |     expect(answers.length % 3).toBe(0)
  898 |     for (let i = 0; i < answers.length; i += 3) expect(answers.slice(i, i + 3)).toEqual(['od razu 1368', 'bajty 0', 'po odczycie 1368'])
  899 |   } finally {
  900 |     fake.kill()
  901 |     await stopService(TEST)
  902 |   }
  903 | })
  904 | 
```