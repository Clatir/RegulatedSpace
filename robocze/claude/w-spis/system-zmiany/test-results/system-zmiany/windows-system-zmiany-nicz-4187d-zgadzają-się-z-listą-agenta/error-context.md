# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> niczego z tej maszyny nie da się zmienić, a powody zgadzają się z listą agenta
- Location: tests\windows\system-zmiany.spec.ts:766:1

# Error details

```
Error: undefined undefined

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Object {
    "args": Object {
      "state": "off",
      "target": "store:Rs.Test_abcdefghjkmnp\\Start",
    },
-   "fits": true,
-   "ok": false,
+   "fits": false,
+   "ok": true,
  }
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

@@ -1,11 +1,11 @@
  Array [
    "run-machine:AzureArcSetup true",
    "run-machine:SecurityHealth true",
    "folder-common:Service Fabric Local Cluster Manager.lnk true",
    "store:Microsoft.WindowsTerminal_8wekyb3d8bbwe\\StartTerminalOnLoginTask false",
-   "store:Rs.Test_abcdefghjkmnp\\Start true",
+   "store:Rs.Test_abcdefghjkmnp\\Start false",
    "task:\\HostedComputeAgent true",
    "task:\\MicrosoftEdgeUpdateBrowserReplacementTask false",
    "task:\\MicrosoftEdgeUpdateTaskMachineCore{386EB828-4B9D-4E98-A4F6-79C7C2A84FCA} false",
    "task:\\MicrosoftEdgeUpdateTaskMachineUA{54B524B1-C376-4135-BEF5-4D347987C0A0} false",
    "task:\\primer true",
```

# Test source

```ts
  699 |       for (const [computer, account, code, word] of [[dirname(GUARDED), `${sly} `, 'ostrzezenie', 'Tailscale'], [defender, `${sly} `, 'odmowa', 'zabezpieczeń'], [plain, dirname(GUARDED), 'ostrzezenie', 'Tailscale'], [plain, defender, 'odmowa', 'zabezpieczeń'], [dirname(GUARDED), defender, 'odmowa', 'zabezpieczeń']] as const) {
  700 |         set('HKLM', system, name, text(computer))
  701 |         set('HKCU', 'Environment', name, text(account))
  702 |         await refused('startup.set', { target: p.id, state: 'off', ...(code === 'odmowa' && { ack: true }) }, code, word)
  703 |         expect(switchOf(p)).toBe('-')
  704 |       }
  705 |     }
  706 |   } finally {
  707 |     set('HKLM', system, name, '-')
  708 |     set('HKCU', 'Environment', name, '-')
  709 |     makeEntries()
  710 |   }
  711 | })
  712 | 
  713 | // ------------------------------------------------------------------ refusals
  714 | 
  715 | test('odmowy: złe argumenty, cudze miejsca, lista chroniona', async () => {
  716 |   makeEntries()
  717 |   const start = 'startup.set'
  718 |   for (const id of ['', 'run-user', 'run-user:', 'inne:RS wpis', 'run-user:RS wpis\0', 'store:a', 'store:..\\..\\x', 'store:Rs.Test_x\\a\\b', 'folder-user:..\\x.lnk', 'folder-user:desktop.ini', 'folder-user:a:b', 'folder-user:..', null, 5, ['run-user:RS wpis']]) await refused(start, { target: id, state: 'off' }, 'argument')
  719 |   for (const state of ['on', '', null, 'OFF']) await refused(start, { target: PLACES[0]!.id, state }, 'argument')
  720 |   await refused(start, { target: 'run-user:nie ma takiego', state: 'off' }, 'brak')
  721 |   await refused(start, { target: 'folder-user:nie ma.lnk', state: 'off' }, 'brak')
  722 |   for (const id of ['', 'task:', 'task:RS', 'task:\\', 'task:\\Microsoft\\..\\x', 'task:\\a/b', 'task:\\\\a', 'service:x', null]) await refused('task.set', { target: id, enabled: false }, 'argument')
  723 |   await refused('task.set', { target: 'task:\\nie ma', enabled: false }, 'brak')
  724 |   for (const enabled of [true, 'false', 0, null, undefined]) await refused('task.set', { target: `task:${makeTask('cel', PROGRAM)}`, enabled }, 'argument')
  725 |   for (const id of ['', 'service:', 'service:a\\b', 'service:..\\x', 'task:\\x', null]) await refused('service.set', { target: id, start: 'manual' }, 'argument')
  726 |   await refused('service.set', { target: 'service:NieMaTakiej', start: 'manual' }, 'brak')
  727 |   for (const s of ['auto', 'off', '', null]) await refused('service.set', { target: 'service:Spooler', start: s }, 'argument')
  728 |   for (const changeId of ['', '..\\..\\config', 'f'.repeat(31), null, 5]) await refused('change.undo', { changeId }, 'argument')
  729 |   await refused('change.undo', { changeId: 'f'.repeat(32) }, 'brak')
  730 | 
  731 |   await refused('service.set', { target: 'service:Tcpip', start: 'manual' }, 'odmowa', 'sterownik')
  732 |   await refused('service.set', { target: `service:${TEST.service}`, start: 'manual' }, 'odmowa')
  733 |   await refused('service.set', { target: 'service:WinDefend', start: 'manual', ack: true }, 'odmowa', 'zabezpieczeń')
  734 |   // Of a service of Windows from the short list only the change that was checked, and never stopping it (D20).
  735 |   for (const start of ['delayed', 'disabled']) await refused('service.set', { target: 'service:Spooler', start, ack: true }, 'odmowa', 'tylko inna zmiana')
  736 |   await refused('service.set', { target: 'service:Spooler', start: 'manual', stopNow: true, ack: true }, 'odmowa', 'tylko inna zmiana')
  737 |   await refused('service.stop', { target: 'service:Spooler', ack: true }, 'odmowa', 'tylko inna zmiana')
  738 |   await refused('service.set', { target: 'service:Dhcp', start: 'manual', ack: true }, 'odmowa', 'spoza sprawdzonej listy')
  739 | 
  740 |   // A protected program: the sentence first, the change only after it was read.
  741 |   const p = PLACES[0]!
  742 |   for (const cmd of [`"${GUARDED}" /x`, `"${HERE}\\Tailscale\\nie ma.exe" /x`, `cmd.exe /c "${GUARDED}"`]) {
  743 |     set(p.hive, p.run!, p.name, text(cmd))
  744 |     await refused(start, { target: p.id, state: 'off' }, 'ostrzezenie', 'Tailscale')
  745 |     await refused(start, { target: p.id, state: 'off', ack: 'true' }, 'ostrzezenie')
  746 |   }
  747 |   set(p.hive, p.run!, p.name, text(`"${GUARDED}"`))
  748 |   const c = await done(start, { target: p.id, state: 'off', ack: true })
  749 |   await done('change.undo', { changeId: c.id })
  750 |   set(p.hive, p.run!, p.name, text('"C:\\Program Files\\Windows Defender\\nie ma.exe"'))
  751 |   await refused(start, { target: p.id, state: 'off', ack: true }, 'odmowa', 'zabezpieczeń')
  752 |   const guarded = `task:${makeTask('strzezone', GUARDED)}`
  753 |   await refused('task.set', { target: guarded, enabled: false }, 'ostrzezenie', 'Tailscale')
  754 |   const t = await done('task.set', { target: guarded, enabled: false, ack: true })
  755 |   await done('change.undo', { changeId: t.id })
  756 | 
  757 |   // Switched off by somebody else: only they switch it on, and there is nothing to take off.
  758 |   makeEntries()
  759 |   set(p.hive, p.switches, p.name, '3:030000000102030405060708')
  760 |   await refused(start, { target: p.id, state: 'off' }, 'odmowa', 'Menedżerze zadań')
  761 |   await refused('task.set', { target: `task:${makeTask('cel', PROGRAM, '<Settings><Enabled>false</Enabled></Settings>')}`, enabled: false }, 'odmowa', 'już wyłączone')
  762 |   expect((await changes()).filter((x) => x.state === 'active')).toEqual([])
  763 |   makeEntries()
  764 | })
  765 | 
  766 | test('niczego z tej maszyny nie da się zmienić, a powody zgadzają się z listą agenta', async () => {
  767 |   for (const n of OURS) run('sc.exe', ['delete', n])
  768 |   dropTasks(TASKS)
  769 |   for (const p of PLACES) if (p.run) set(p.hive, p.run, p.name, '-')
  770 |   for (const p of PLACES) if (p.file) rmSync(p.file, { force: true })
  771 |   const all = async (): Promise<{ ours: string[]; windows: string[] }> => {
  772 |     const tasks = await list<TaskEntry>('tasks.list')
  773 |     const state = (of: TaskEntry[]): string[] => of.map((e) => `${e.id} ${String(e.enabled)}`)
  774 |     return {
  775 |       ours: [...(await list<StartupEntry>('startup.list')).map((e) => `${e.id} ${String(e.enabled)}`), ...state(tasks.filter((e) => !e.microsoft)), ...(await list<ServiceEntry>('services.list')).map((e) => `${e.id} ${String(e.start)}`)],
  776 |       windows: state(tasks.filter((e) => e.microsoft))
  777 |     }
  778 |   }
  779 |   const before = await all()
  780 |   const outside = (guard: { id: string } | null, on: boolean): string => (guard?.id === 'zabezpieczenia' || !on ? 'odmowa' : guard ? 'ostrzezenie' : 'odmowa-test')
  781 |   const seen: Record<string, number> = {}
  782 |   const check = async (cmd: string, args: Record<string, unknown>, expected: string[]): Promise<void> => {
  783 |     const r = await ask(cmd, args)
  784 |     expect.soft({ args, ok: r.ok, fits: expected.includes(String(r.code)) }, `${String(r.code)} ${String(r.error)}`).toEqual({ args, ok: false, fits: true })
  785 |     seen[`${cmd} ${String(r.code)}`] = (seen[`${cmd} ${String(r.code)}`] ?? 0) + 1
  786 |   }
  787 |   for (const e of await list<StartupEntry>('startup.list')) await check('startup.set', { target: e.id, state: 'off' }, [outside(e.protected, e.enabled), 'odmowa'])
  788 |   for (const e of await list<TaskEntry>('tasks.list')) await check('task.set', { target: e.id, enabled: false }, [e.microsoft ? 'odmowa' : outside(e.protected, e.enabled)])
  789 |   for (const e of await list<ServiceEntry>('services.list')) {
  790 |     const own = e.key === TEST.service
  791 |     // `only`: a service of Windows from the short list. Nothing is told beforehand, and one change alone is taken.
  792 |     const may = (possible: boolean, start?: string): string[] => [own || e.changeable === 'nie' || !possible || (e.only && start !== e.only) ? 'odmowa' : e.changeable === 'zgoda' && !e.only ? 'ostrzezenie' : 'odmowa-test']
  793 |     for (const start of ['manual', 'delayed']) await check('service.set', { target: e.id, start }, may(e.start === 'auto' || (e.start === 'delayed' && start === 'manual'), start))
  794 |     await check('service.set', { target: e.id, start: 'disabled', stopNow: true }, may(e.start !== 'disabled'))
  795 |     await check('service.stop', { target: e.id }, may(true))
  796 |   }
  797 |   console.log(JSON.stringify(seen))
  798 |   const after = await all()
> 799 |   expect(after.ours).toEqual(before.ours)
      |                      ^ Error: expect(received).toEqual(expected) // deep equality
  800 |   // Windows switches a task of its own on and off by itself now and then; a refusal that changed them all the same would show in every one.
  801 |   const moved = after.windows.filter((t) => !before.windows.includes(t))
  802 |   expect(moved.length, moved.join(', ')).toBeLessThanOrEqual(2)
  803 |   makeEntries()
  804 | })
  805 | 
  806 | test('dowiązania: rejestr i folder Autostart nie zaprowadzą usługi gdzie indziej', async () => {
  807 |   const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  808 |   const target = 'Software\\RS zmiany\\cel'
  809 |   set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  810 |   set('HKCU', target, 'State', '4:02000000')
  811 |   set('HKCU', key, 'State', '4:02000000')
  812 |   const c = await done('startup.set', { target: id, state: 'off' })
  813 |   // The key is swapped for a link after the change, then before one.
  814 |   raw('remove', 'HKCU', key)
  815 |   raw('link', 'HKCU', key, `\\REGISTRY\\USER\\${me}\\${target}`)
  816 |   try {
  817 |     // The link works: an ordinary program comes to the other key through it.
  818 |     expect(get('HKCU', key, 'State')).toBe('4:02000000')
  819 |     set('HKCU', target, 'State', '4:01000000')
  820 |     await refused('change.undo', { changeId: c.id }, 'zmienione')
  821 |     expect(get('HKCU', target, 'State')).toBe('4:01000000')
  822 |     set('HKCU', target, 'State', '4:02000000')
  823 |     await refused('startup.set', { target: id, state: 'off' }, 'odmowa', 'dowiązaniem')
  824 |     expect(get('HKCU', target, 'State')).toBe('4:02000000')
  825 |   } finally {
  826 |     raw('unlink', 'HKCU', key)
  827 |   }
  828 |   const file = `${dirname(PLACES[3]!.file!)}\\RS dowiązanie.lnk`
  829 |   symlinkSync(PLACES[3]!.file!, file)
  830 |   try {
  831 |     await refused('startup.set', { target: 'folder-user:RS dowiązanie.lnk', state: 'off' }, 'odmowa', 'dowiązanie')
  832 |     expect(get('HKCU', `${SWITCH}\\StartupFolder`, 'RS dowiązanie.lnk')).toBe('-')
  833 |   } finally {
  834 |     rmSync(file, { force: true })
  835 |   }
  836 | })
  837 | 
  838 | // ------------------------------------------------------------------ broken off
  839 | 
  840 | /** The service ends at this place as if the power went out; the next question starts it again. */
  841 | async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  842 |   const r = await ask(cmd, { ...args, break: at })
  843 |   expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  844 |   expect((await untilState(TEST, 1)).state).toBe(1)
  845 | }
  846 | 
  847 | test('przerwane między dziennikiem a systemem: wpis dostaje prawdziwy stan', async () => {
  848 |   makeEntries()
  849 |   const p = PLACES[0]!, machine = PLACES[1]!
  850 |   const newest = async (): Promise<Change> => (await changes())[0]!
  851 |   for (const x of [p, machine]) {
  852 |     await cut('startup.set', { target: x.id, state: 'off' }, 'journal')
  853 |     expect(await newest()).toMatchObject({ target: x.id, state: 'undone' })
  854 |     expect(switchOf(x)).toBe('-')
  855 |     await cut('startup.set', { target: x.id, state: 'off' }, 'part1')
  856 |     const c = await newest()
  857 |     expect(c).toMatchObject({ target: x.id, state: 'active' })
  858 |     await cut('change.undo', { changeId: c.id }, 'undo-journal')
  859 |     expect(await stateOf(c.id)).toBe('active')
  860 |     expect(switchOf(x)).toMatch(/^3:03/)
  861 |     await cut('change.undo', { changeId: c.id }, 'undo-part1')
  862 |     expect(await stateOf(c.id)).toBe('undone')
  863 |     expect(switchOf(x)).toBe('-')
  864 |   }
  865 | 
  866 |   // Off without the task that would start it later: then it is simply off, and says so.
  867 |   await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part1')
  868 |   const off = await newest()
  869 |   expect(off).toMatchObject({ state: 'active', delayMinutes: null })
  870 |   expect(off.summary).not.toContain('min')
  871 |   await done('change.undo', { changeId: off.id })
  872 |   await cut('startup.set', { target: p.id, state: 'delay', minutes: 4 }, 'part2')
  873 |   const later = await newest()
  874 |   expect(later).toMatchObject({ state: 'active', delayMinutes: 4 })
  875 |   await cut('change.undo', { changeId: later.id }, 'undo-part2')
  876 |   expect(await newest()).toMatchObject({ id: later.id, state: 'active', delayMinutes: null })
  877 |   await done('change.undo', { changeId: later.id })
  878 |   expect(switchOf(p)).toBe('-')
  879 |   expect(existsSync(taskFile('\\RegulatedSpace Test'))).toBe(false)
  880 | 
  881 |   const path = settled(makeTask('przerwane', PROGRAM)), xml = fingerprint(taskFile(path))
  882 |   const id = makeService('RsZmianyAuto', PROGRAM, 'auto'), dump = raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`)
  883 |   const now = (what: string): string => (what === 'task' ? fingerprint(taskFile(path)) : raw('dump', 'HKLM', `${SERVICES}\\RsZmianyAuto`))
  884 |   for (const [what, cmd, args, before] of [['task', 'task.set', { target: `task:${path}`, enabled: false }, xml], ['service', 'service.set', { target: id, start: 'manual' }, dump]] as const) {
  885 |     await cut(cmd, args, 'journal')
  886 |     expect(await newest()).toMatchObject({ what, state: 'undone' })
  887 |     expect(now(what)).toBe(before)
  888 |     await cut(cmd, args, 'part1')
  889 |     const c = await newest()
  890 |     expect(c).toMatchObject({ what, state: 'active' })
  891 |     expect(now(what)).not.toBe(before)
  892 |     await done('change.undo', { changeId: c.id })
  893 |     expect(now(what)).toBe(before)
  894 |   }
  895 | 
  896 |   // Somebody changed it while the service was down.
  897 |   await cut('startup.set', { target: p.id, state: 'off' }, 'part1')
  898 |   set(p.hive, p.switches, p.name, '3:020000000000000000000000')
  899 |   expect(await newest()).toMatchObject({ state: 'changed-elsewhere' })
```