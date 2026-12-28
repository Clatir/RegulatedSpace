# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> dodatek Eksploratora: odmowy
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:723:1

# Error details

```
Error: expect(received).toContainEqual(expected) // deep equality

Expected value: ObjectContaining {"changeable": "nie", "id": "eksplorator:{7a1f0c52-51d0-4a0e-9a53-0d5a5b0f1c01}", "why": StringContaining "nie wiadomo, czy to zabezpieczenia"}
Received array: [{"changeId": null, "changeable": "tak", "enabled": true, "id": "eksplorator:{23170f69-40c1-278a-1000-000100020000}", "name": "7-Zip Shell Extension", "profile": null, "program": "C:\\Program Files\\7-Zip\\7-zip.dll", "version": "26.06", "where": "eksplorator", "why": null}, {"changeId": null, "changeable": "tak", "enabled": true, "id": "eksplorator:{7a1f0c52-51d0-4a0e-9a53-0d5a5b0f1c01}", "name": "RsAddon", "profile": null, "program": "C:\\rs-test\\miejsce\\wylaczanie\\dodatek\\RsAddon.dll", "version": null, "where": "eksplorator", "why": null}, {"changeId": null, "changeable": "tak", "enabled": true, "id": "eksplorator:{3a84f9c2-6164-485c-a7d9-4b27f8ac009e}", "name": "Microsoft Edge", "profile": null, "program": "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\159.0.4402.55\\PdfPreview\\PdfPreviewHandler.dll", "version": "159.0.4402.55", "where": "eksplorator", "why": null}]
```

# Test source

```ts
  640 |       $k.SetValue('', 'mscoree.dll')
  641 |       foreach ($v in @('ThreadingModel', 'Both'), @('Class', $x[1]), @('Assembly', 'RsAddon, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null'), @('RuntimeVersion', 'v4.0.30319'), @('CodeBase', 'file:///${library.replaceAll('\\', '/')}')) { $k.SetValue($v[0], $v[1]) }
  642 |       [Microsoft.Win32.Registry]::SetValue("${hive === 'HKLM' ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER'}\\SOFTWARE\\Classes\\$($x[2])\\shellex\\ContextMenuHandlers\\RsDodatek", '', $x[0]) }`
  643 | 
  644 | function build(library: string): void {
  645 |   mkdirSync(`${HERE}\\folder`, { recursive: true })
  646 |   writeFileSync(`${HERE}\\plik.txt`, 'x')
  647 |   mkdirSync(library.slice(0, library.lastIndexOf('\\')), { recursive: true })
  648 |   compile(library, '/target:library', 'helper\\tests\\slow-windows\\Addon.cs')
  649 | }
  650 | function addon(library: string): void {
  651 |   build(library)
  652 |   dropAddon()
  653 |   ps(registered('HKLM', library))
  654 | }
  655 | function dropAddon(): void {
  656 |   for (const id of [ON_FILE, ON_FOLDER]) {
  657 |     raw('remove', 'HKLM', `SOFTWARE\\Classes\\CLSID\\${id}`)
  658 |     for (const hive of ['HKLM', 'HKCU']) if (raw('get', hive, BLOCKED, id) !== '-') raw('set', hive, BLOCKED, id, '-')
  659 |   }
  660 |   for (const c of ['*', 'Directory']) raw('remove', 'HKLM', `SOFTWARE\\Classes\\${c}\\shellex\\ContextMenuHandlers\\RsDodatek`)
  661 | }
  662 | /** What the menu of the right button has, in a new process: one that already runs goes on with what it has read. */
  663 | const VERBS = `$s = New-Object -ComObject Shell.Application; 'plik.txt', 'folder' | % { $s.NameSpace('${HERE}').ParseName($_).Verbs() } | % { $_.Name } | ? { $_ -like 'RS na*' }`
  664 | const menus = (): string[] => ps(`${VERBS}; exit 0`).split(/\r?\n/).filter(Boolean)
  665 | const own = async (): Promise<AddonEntry | undefined> => ((await agent.ask('addons.list')).entries as AddonEntry[]).find((e) => e.name === 'RS dodatek')
  666 | const blocked = (hive = 'HKCU'): string[] => [ON_FILE, ON_FOLDER].map((id) => raw('get', hive, BLOCKED, id))
  667 | 
  668 | test('dodatek Eksploratora: znika z menu cały, a „Cofnij” oddaje go bez śladu', async () => {
  669 |   addon(LIBRARY)
  670 |   try {
  671 |     expect(menus()).toEqual(['RS na pliku', 'RS na folderze'])
  672 |     const e = (await own())!
  673 |     expect(e).toMatchObject({ where: 'eksplorator', enabled: true, changeable: 'tak', why: null, changeId: null, program: LIBRARY })
  674 |     const c = await done('addon.set', { target: e.id, enabled: false })
  675 |     expect(c).toMatchObject({ what: 'addon', target: e.id, name: 'RS dodatek', state: 'active', delayMinutes: null })
  676 |     expect(c.summary).toMatch(sentence)
  677 |     expect(blocked()).toEqual([EMPTY, EMPTY])
  678 |     expect(blocked('HKLM')).toEqual(['-', '-'])
  679 |     expect(menus()).toEqual([])
  680 |     expect(await own()).toMatchObject({ id: e.id, enabled: false })
  681 |     await refused('addon.set', { target: e.id, enabled: false }, 'odmowa', 'cofnij poprzednią')
  682 | 
  683 |     // Somebody has switched on one half of it.
  684 |     raw('set', 'HKCU', BLOCKED, ON_FOLDER, '-')
  685 |     expect(await told(c.id)).toMatchObject({ state: 'active', trouble: expect.stringMatching(sentence) as unknown })
  686 |     expect(await own()).toMatchObject({ enabled: true })
  687 |     await done('change.undo', { changeId: c.id })
  688 |     expect(await told(c.id)).toMatchObject({ state: 'undone' })
  689 |     expect(blocked()).toEqual(['-', '-'])
  690 |     expect(menus()).toEqual(['RS na pliku', 'RS na folderze'])
  691 |     expect(await own()).toMatchObject({ enabled: true })
  692 |   } finally {
  693 |     dropAddon()
  694 |   }
  695 | })
  696 | 
  697 | test('dodatek Eksploratora z rejestru zwykłego konta: znika z jego menu i wraca, a innych kont to nie dotyczy', async () => {
  698 |   build(LIBRARY)
  699 |   dropAddon()
  700 |   const id = `eksplorator:${ON_FILE.toLowerCase()}`
  701 |   const list: Step = { send: { cmd: 'addons.list' } }
  702 |   const theirs = (r: Line): AddonEntry | undefined => (r.entries as AddonEntry[]).find((e) => e.id === id)
  703 |   const menu = (before = ''): string[] => psAs(owner, `${before}\n${VERBS} | % { Say $_ }`).split(/\r?\n/).filter(Boolean)
  704 |   try {
  705 |     expect(menu(registered('HKCU', LIBRARY))).toEqual(['RS na pliku', 'RS na folderze'])
  706 |     expect(await own()).toBeUndefined()
  707 |     await refused('addon.set', { target: id, enabled: false }, 'brak')
  708 |     const [before, off, after] = agentAs(owner, 'helper-test', [list, svc('addon.set', { target: id, enabled: false }), list]).answers as [Line, Did, Line]
  709 |     expect(theirs(before)).toMatchObject({ name: 'RS dodatek', enabled: true, changeable: 'tak', program: LIBRARY })
  710 |     expect(off, JSON.stringify(off)).toMatchObject({ ok: true, change: { state: 'active', target: id } })
  711 |     expect(theirs(after)).toMatchObject({ enabled: false })
  712 |     expect(menu()).toEqual([])
  713 |     expect(blocked()).toEqual(['-', '-'])
  714 |     const [back, now] = agentAs(owner, 'helper-test', [svc('change.undo', { changeId: off.change!.id }), list]).answers as [Did, Line]
  715 |     expect(back, JSON.stringify(back)).toMatchObject({ ok: true, change: { state: 'undone' } })
  716 |     expect(theirs(now)).toMatchObject({ enabled: true })
  717 |     expect(menu()).toEqual(['RS na pliku', 'RS na folderze'])
  718 |   } finally {
  719 |     psAs(owner, `foreach ($k in 'CLSID\\${ON_FILE}', 'CLSID\\${ON_FOLDER}', '*\\shellex\\ContextMenuHandlers\\RsDodatek', 'Directory\\shellex\\ContextMenuHandlers\\RsDodatek') { [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree("SOFTWARE\\Classes\\$k", $false) }`)
  720 |   }
  721 | })
  722 | 
  723 | test('dodatek Eksploratora: odmowy', async () => {
  724 |   for (const target of ['', 'eksplorator:', 'chrome:Default:abc', null, 5]) await refused('addon.set', { target, enabled: false }, 'argument')
  725 |   await refused('addon.set', { target: `eksplorator:${ON_FILE.toLowerCase()}`, enabled: false }, 'brak')
  726 |   addon(LIBRARY)
  727 |   try {
  728 |     const target = (await own())!.id
  729 |     for (const enabled of [true, 'false', 0, null, undefined]) await refused('addon.set', { target, enabled }, 'argument')
  730 |     for (const id of [ON_FILE, ON_FOLDER]) raw('set', 'HKCU', BLOCKED, id, EMPTY)
  731 |     await refused('addon.set', { target, enabled: false }, 'odmowa', 'już wyłączony')
  732 |     for (const id of [ON_FILE, ON_FOLDER]) {
  733 |       raw('set', 'HKCU', BLOCKED, id, '-')
  734 |       raw('set', 'HKLM', BLOCKED, id, EMPTY)
  735 |     }
  736 |     expect(await own()).toMatchObject({ enabled: false, changeable: 'nie', why: expect.stringMatching(sentence) as unknown })
  737 |     await refused('addon.set', { target, enabled: false }, 'odmowa', 'dla wszystkich kont')
  738 |     for (const id of [ON_FILE, ON_FOLDER]) raw('set', 'HKLM', BLOCKED, id, '-')
  739 |     await held(LIBRARY, async () => {
> 740 |       expect((await agent.ask('addons.list')).entries).toContainEqual(expect.objectContaining({ id: target, changeable: 'nie', why: expect.stringContaining(UNKNOWN) as unknown }))
      |                                                        ^ Error: expect(received).toContainEqual(expected) // deep equality
  741 |       await refused('addon.set', { target, enabled: false }, 'zajete', UNKNOWN)
  742 |     })
  743 | 
  744 |     addon(`${HERE}\\ESET\\RsAddon.dll`)
  745 |     expect(await own()).toMatchObject({ enabled: true, changeable: 'nie', why: expect.stringContaining('zabezpieczeń') as unknown })
  746 |     await refused('addon.set', { target: (await own())!.id, enabled: false }, 'odmowa', 'zabezpieczeń')
  747 |     expect(blocked()).toEqual(['-', '-'])
  748 |   } finally {
  749 |     dropAddon()
  750 |   }
  751 |   // Every other add-on of this machine: known to the service under the same name, and out of reach of a test build.
  752 |   for (const e of (await agent.ask('addons.list')).entries as AddonEntry[]) await refused('addon.set', { target: e.id, enabled: false }, e.changeable === 'tak' && e.enabled ? 'odmowa-test' : 'odmowa')
  753 | })
  754 | 
```