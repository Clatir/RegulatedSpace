# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> odmowy: złe argumenty, cudze miejsca, lista chroniona
- Location: tests\windows\system-zmiany.spec.ts:693:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 12

- Array []
+ Array [
+   Object {
+     "at": 1798510752669,
+     "delayMinutes": null,
+     "id": "69f71a85104b434a913a2183ac528a7d",
+     "name": "RS daleko",
+     "state": "active",
+     "summary": "Program „RS daleko” nie uruchamia się już razem z Windowsem (dla wszystkich kont).",
+     "target": "run-machine:RS daleko",
+     "what": "startup",
+   },
+ ]
```

# Test source

```ts
  637 |     await refused('change.undo', { changeId: off.id }, 'zmienione', 'nie pozwala otworzyć')
  638 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'nie pozwala otworzyć')
  639 |     await othersWork()
  640 |   } finally {
  641 |     raw('key-deny', 'HKCU', p.switches, 'off')
  642 |   }
  643 |   expect(await told(off.id)).toEqual(off)
  644 |   await done('change.undo', { changeId: off.id })
  645 |   expect(switchOf(p)).toBe('-')
  646 | })
  647 | 
  648 | test('zajęty plik: skrót wstrzymywany przez inny program i wpis dziennika czytany przez antywirusa', async () => {
  649 |   makeEntries()
  650 |   const p = PLACES[3]!, second = Agent.open('helper-test')
  651 |   const holder = await holding('oplock', p.file!)
  652 |   try {
  653 |     const change = ask('startup.set', { target: p.id, state: 'off' })
  654 |     expect(await second.ask('svc', { call: { cmd: 'changes.list' } }, 10_000)).toMatchObject({ ok: true })
  655 |     const r = await change
  656 |     expect(r).toMatchObject({ ok: false, code: 'zajete' })
  657 |     expect(r.error).toContain(p.name)
  658 |   } finally {
  659 |     holder.kill()
  660 |     await second.close()
  661 |   }
  662 |   const c = await done('startup.set', { target: p.id, state: 'off' })
  663 |   await holding('hold', `${JOURNAL}\\${c.id}.json`, '1000')
  664 |   expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  665 | })
  666 | 
  667 | test('zmienna w poleceniu wspólnego wpisu: straż ocenia je z ustawień komputera i z ustawień konta', async () => {
  668 |   const name = 'RS_ZMIANY_X', system = 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
  669 |   const [plain, defender, sly] = [`${HERE}\\zwykly`, `${HERE}\\Windows Defender`, `${HERE}\\inny.exe`]
  670 |   for (const d of [plain, defender]) mkdirSync(d, { recursive: true })
  671 |   for (const f of [`${plain}\\rs.exe`, `${defender}\\rs.exe`, sly]) copyFileSync(PROGRAM, f)
  672 |   const wpis = PLACES[1]!, skrot = PLACES[4]!
  673 |   try {
  674 |     set(wpis.hive, wpis.run!, wpis.name, text(`%${name}%\\rs.exe /x`, 2))
  675 |     writeFileSync(skrot.file!, shortcutTo(`%${name}%\\rs.exe`))
  676 |     for (const p of [wpis, skrot]) {
  677 |       for (const [computer, account, code, word] of [[dirname(GUARDED), `${sly} `, 'ostrzezenie', 'Tailscale'], [defender, `${sly} `, 'odmowa', 'zabezpieczeń'], [plain, dirname(GUARDED), 'ostrzezenie', 'Tailscale'], [plain, defender, 'odmowa', 'zabezpieczeń'], [dirname(GUARDED), defender, 'odmowa', 'zabezpieczeń']] as const) {
  678 |         set('HKLM', system, name, text(computer))
  679 |         set('HKCU', 'Environment', name, text(account))
  680 |         await refused('startup.set', { target: p.id, state: 'off', ...(code === 'odmowa' && { ack: true }) }, code, word)
  681 |         expect(switchOf(p)).toBe('-')
  682 |       }
  683 |     }
  684 |   } finally {
  685 |     set('HKLM', system, name, '-')
  686 |     set('HKCU', 'Environment', name, '-')
  687 |     makeEntries()
  688 |   }
  689 | })
  690 | 
  691 | // ------------------------------------------------------------------ refusals
  692 | 
  693 | test('odmowy: złe argumenty, cudze miejsca, lista chroniona', async () => {
  694 |   makeEntries()
  695 |   const start = 'startup.set'
  696 |   for (const id of ['', 'run-user', 'run-user:', 'inne:RS wpis', 'run-user:RS wpis\0', 'store:a', 'store:..\\..\\x', 'store:Rs.Test_x\\a\\b', 'folder-user:..\\x.lnk', 'folder-user:desktop.ini', 'folder-user:a:b', 'folder-user:..', null, 5, ['run-user:RS wpis']]) await refused(start, { target: id, state: 'off' }, 'argument')
  697 |   for (const state of ['on', '', null, 'OFF']) await refused(start, { target: PLACES[0]!.id, state }, 'argument')
  698 |   await refused(start, { target: 'run-user:nie ma takiego', state: 'off' }, 'brak')
  699 |   await refused(start, { target: 'folder-user:nie ma.lnk', state: 'off' }, 'brak')
  700 |   for (const id of ['', 'task:', 'task:RS', 'task:\\', 'task:\\Microsoft\\..\\x', 'task:\\a/b', 'task:\\\\a', 'service:x', null]) await refused('task.set', { target: id, enabled: false }, 'argument')
  701 |   await refused('task.set', { target: 'task:\\nie ma', enabled: false }, 'brak')
  702 |   for (const enabled of [true, 'false', 0, null, undefined]) await refused('task.set', { target: `task:${makeTask('cel', PROGRAM)}`, enabled }, 'argument')
  703 |   for (const id of ['', 'service:', 'service:a\\b', 'service:..\\x', 'task:\\x', null]) await refused('service.set', { target: id, start: 'manual' }, 'argument')
  704 |   await refused('service.set', { target: 'service:NieMaTakiej', start: 'manual' }, 'brak')
  705 |   for (const s of ['auto', 'off', '', null]) await refused('service.set', { target: 'service:Spooler', start: s }, 'argument')
  706 |   for (const changeId of ['', '..\\..\\config', 'f'.repeat(31), null, 5]) await refused('change.undo', { changeId }, 'argument')
  707 |   await refused('change.undo', { changeId: 'f'.repeat(32) }, 'brak')
  708 | 
  709 |   await refused('service.set', { target: 'service:Tcpip', start: 'manual' }, 'odmowa', 'sterownik')
  710 |   await refused('service.set', { target: `service:${TEST.service}`, start: 'manual' }, 'odmowa')
  711 |   await refused('service.set', { target: 'service:WinDefend', start: 'manual', ack: true }, 'odmowa', 'zabezpieczeń')
  712 |   await refused('service.set', { target: 'service:Spooler', start: 'manual', ack: true }, 'odmowa', 'czeka na zatwierdzenie')
  713 |   await refused('service.set', { target: 'service:Dhcp', start: 'manual', ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  714 | 
  715 |   // A protected program: the sentence first, the change only after it was read.
  716 |   const p = PLACES[0]!
  717 |   for (const cmd of [`"${GUARDED}" /x`, `"${HERE}\\Tailscale\\nie ma.exe" /x`, `cmd.exe /c "${GUARDED}"`]) {
  718 |     set(p.hive, p.run!, p.name, text(cmd))
  719 |     await refused(start, { target: p.id, state: 'off' }, 'ostrzezenie', 'Tailscale')
  720 |     await refused(start, { target: p.id, state: 'off', ack: 'true' }, 'ostrzezenie')
  721 |   }
  722 |   set(p.hive, p.run!, p.name, text(`"${GUARDED}"`))
  723 |   const c = await done(start, { target: p.id, state: 'off', ack: true })
  724 |   await done('change.undo', { changeId: c.id })
  725 |   set(p.hive, p.run!, p.name, text('"C:\\Program Files\\Windows Defender\\nie ma.exe"'))
  726 |   await refused(start, { target: p.id, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  727 |   const guarded = `task:${makeTask('strzezone', GUARDED)}`
  728 |   await refused('task.set', { target: guarded, enabled: false }, 'ostrzezenie', 'Tailscale')
  729 |   const t = await done('task.set', { target: guarded, enabled: false, ack: true })
  730 |   await done('change.undo', { changeId: t.id })
  731 | 
  732 |   // Switched off by somebody else: only they switch it on, and there is nothing to take off.
  733 |   makeEntries()
  734 |   set(p.hive, p.switches, p.name, '3:030000000102030405060708')
  735 |   await refused(start, { target: p.id, state: 'off' }, 'odmowa', 'Menedżerze zadań')
  736 |   await refused('task.set', { target: `task:${makeTask('cel', PROGRAM, '<Settings><Enabled>false</Enabled></Settings>')}`, enabled: false }, 'odmowa', 'już wyłączone')
> 737 |   expect((await changes()).filter((x) => x.state === 'active')).toEqual([])
      |                                                                 ^ Error: expect(received).toEqual(expected) // deep equality
  738 |   makeEntries()
  739 | })
  740 | 
  741 | test('niczego z tej maszyny nie da się zmienić, a powody zgadzają się z listą agenta', async () => {
  742 |   for (const n of OURS) run('sc.exe', ['delete', n])
  743 |   dropTasks(TASKS)
  744 |   for (const p of PLACES) if (p.run) set(p.hive, p.run, p.name, '-')
  745 |   for (const p of PLACES) if (p.file) rmSync(p.file, { force: true })
  746 |   const all = async (): Promise<{ ours: string[]; windows: string[] }> => {
  747 |     const tasks = await list<TaskEntry>('tasks.list')
  748 |     const state = (of: TaskEntry[]): string[] => of.map((e) => `${e.id} ${String(e.enabled)}`)
  749 |     return {
  750 |       ours: [...(await list<StartupEntry>('startup.list')).map((e) => `${e.id} ${String(e.enabled)}`), ...state(tasks.filter((e) => !e.microsoft)), ...(await list<ServiceEntry>('services.list')).map((e) => `${e.id} ${String(e.start)}`)],
  751 |       windows: state(tasks.filter((e) => e.microsoft))
  752 |     }
  753 |   }
  754 |   const before = await all()
  755 |   const outside = (guard: { id: string } | null, on: boolean): string => (guard?.id === 'zabezpieczenia' || !on ? 'odmowa' : guard ? 'ostrzezenie' : 'odmowa-test')
  756 |   const seen: Record<string, number> = {}
  757 |   const check = async (cmd: string, args: Record<string, unknown>, expected: string[]): Promise<void> => {
  758 |     const r = await ask(cmd, args)
  759 |     expect.soft({ args, ok: r.ok, fits: expected.includes(String(r.code)) }, `${String(r.code)} ${String(r.error)}`).toEqual({ args, ok: false, fits: true })
  760 |     seen[`${cmd} ${String(r.code)}`] = (seen[`${cmd} ${String(r.code)}`] ?? 0) + 1
  761 |   }
  762 |   for (const e of await list<StartupEntry>('startup.list')) await check('startup.set', { target: e.id, state: 'off' }, [outside(e.protected, e.enabled), 'odmowa'])
  763 |   for (const e of await list<TaskEntry>('tasks.list')) await check('task.set', { target: e.id, enabled: false }, [e.microsoft ? 'odmowa' : outside(e.protected, e.enabled)])
  764 |   for (const e of await list<ServiceEntry>('services.list')) {
  765 |     const own = e.key === TEST.service
  766 |     const may = (possible: boolean): string[] => [own || e.changeable === 'nie' || !possible ? 'odmowa' : e.changeable === 'zgoda' ? 'ostrzezenie' : 'odmowa-test']
  767 |     for (const start of ['manual', 'delayed']) await check('service.set', { target: e.id, start }, may(e.start === 'auto' || (e.start === 'delayed' && start === 'manual')))
  768 |     await check('service.set', { target: e.id, start: 'disabled', stopNow: true }, may(e.start !== 'disabled'))
  769 |     await check('service.stop', { target: e.id }, may(true))
  770 |   }
  771 |   console.log(JSON.stringify(seen))
  772 |   const after = await all()
  773 |   expect(after.ours).toEqual(before.ours)
  774 |   // Windows switches a task of its own on and off by itself now and then; a refusal that changed them all the same would show in every one.
  775 |   const moved = after.windows.filter((t) => !before.windows.includes(t))
  776 |   expect(moved.length, moved.join(', ')).toBeLessThanOrEqual(2)
  777 |   makeEntries()
  778 | })
  779 | 
  780 | test('dowiązania: rejestr i folder Autostart nie zaprowadzą usługi gdzie indziej', async () => {
  781 |   const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  782 |   const target = 'Software\\RS zmiany\\cel'
  783 |   set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  784 |   set('HKCU', target, 'State', '4:02000000')
  785 |   set('HKCU', key, 'State', '4:02000000')
  786 |   const c = await done('startup.set', { target: id, state: 'off' })
  787 |   // The key is swapped for a link after the change, then before one.
  788 |   raw('remove', 'HKCU', key)
  789 |   raw('link', 'HKCU', key, `\\REGISTRY\\USER\\${me}\\${target}`)
  790 |   try {
  791 |     // The link works: an ordinary program comes to the other key through it.
  792 |     expect(get('HKCU', key, 'State')).toBe('4:02000000')
  793 |     set('HKCU', target, 'State', '4:01000000')
  794 |     await refused('change.undo', { changeId: c.id }, 'zmienione')
  795 |     expect(get('HKCU', target, 'State')).toBe('4:01000000')
  796 |     set('HKCU', target, 'State', '4:02000000')
  797 |     await refused('startup.set', { target: id, state: 'off' }, 'odmowa', 'dowiązaniem')
  798 |     expect(get('HKCU', target, 'State')).toBe('4:02000000')
  799 |   } finally {
  800 |     raw('unlink', 'HKCU', key)
  801 |   }
  802 |   const file = `${dirname(PLACES[3]!.file!)}\\RS dowiązanie.lnk`
  803 |   symlinkSync(PLACES[3]!.file!, file)
  804 |   try {
  805 |     await refused('startup.set', { target: 'folder-user:RS dowiązanie.lnk', state: 'off' }, 'odmowa', 'dowiązanie')
  806 |     expect(get('HKCU', `${SWITCH}\\StartupFolder`, 'RS dowiązanie.lnk')).toBe('-')
  807 |   } finally {
  808 |     rmSync(file, { force: true })
  809 |   }
  810 | })
  811 | 
  812 | // ------------------------------------------------------------------ broken off
  813 | 
  814 | /** The service ends at this place as if the power went out; the next question starts it again. */
  815 | async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  816 |   const r = await ask(cmd, { ...args, break: at })
  817 |   expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  818 |   expect((await untilState(TEST, 1)).state).toBe(1)
  819 | }
  820 | 
  821 | test('przerwane między dziennikiem a systemem: wpis dostaje prawdziwy stan', async () => {
  822 |   makeEntries()
  823 |   const p = PLACES[0]!, machine = PLACES[1]!
  824 |   const newest = async (): Promise<Change> => (await changes())[0]!
  825 |   for (const x of [p, machine]) {
  826 |     await cut('startup.set', { target: x.id, state: 'off' }, 'journal')
  827 |     expect(await newest()).toMatchObject({ target: x.id, state: 'undone' })
  828 |     expect(switchOf(x)).toBe('-')
  829 |     await cut('startup.set', { target: x.id, state: 'off' }, 'part1')
  830 |     const c = await newest()
  831 |     expect(c).toMatchObject({ target: x.id, state: 'active' })
  832 |     await cut('change.undo', { changeId: c.id }, 'undo-journal')
  833 |     expect(await stateOf(c.id)).toBe('active')
  834 |     expect(switchOf(x)).toMatch(/^3:03/)
  835 |     await cut('change.undo', { changeId: c.id }, 'undo-part1')
  836 |     expect(await stateOf(c.id)).toBe('undone')
  837 |     expect(switchOf(x)).toBe('-')
```