# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> po przerwanej aktualizacji nie wchodzi pomocnik starszy od obu wersji, a okno mówi, że trzeba zaktualizować program
- Location: tests\windows\helper.spec.ts:676:1

# Error details

```
Error: rs-obcy

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
-   "detail": StringMatching /nowsz[\s\S]*Zaktualizuj program/,
+   "detail": "Pomocnika zainstalowało inne konto Windowsa. Instalacja z tego konta przejmie go dla siebie.",
    "ok": true,
-   "state": "newer",
+   "state": "error",
  }
```

```
Error: rs-wlasciciel

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
-   "detail": StringMatching /nowsz[\s\S]*Zaktualizuj program/,
+   "detail": "Pomocnik jest w połowie aktualizacji. Zainstaluj go jeszcze raz.",
    "ok": true,
-   "state": "newer",
+   "state": "outdated",
  }
```

```
Error: {"code":0,"text":"Gotowe.","version":"1.0.0"}


expect(received).toBe(expected) // Object.is equality

Expected: 26
Received: 0
```

```
Error: expect(received).toMatch(expected)

Expected pattern: /Na tym komputerze jest już nowszy pomocnik[\s\S]*Zaktualizuj program na tym koncie/
Received string:  "{\"code\":0,\"text\":\"Gotowe.\",\"version\":\"1.0.0\"}
"
```

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Array [
-   "9.9.9",
-   "24.21.0",
+   "1.0.0",
+   "1.0.0",
  ]
```

# Test source

```ts
  592 |   expect(existsSync(TEST.programs)).toBe(false)
  593 |   expect(existsSync(TEST.data)).toBe(false)
  594 |   expect(ps(`@(Get-Process rs-service -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*Test*' }).Count`)).toBe('0')
  595 | })
  596 | 
  597 | test('aktualizacja przy działającej usłudze: nowa wersja, bez resztek', async () => {
  598 |   await ready()
  599 |   const agent = Agent.open('helper-test')
  600 |   await agent.service('hello')
  601 |   const next = Agent.open('helper-test-next')
  602 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'outdated', bundled: NEXT })
  603 |   const r = install('helper-test-next')
  604 |   expect(r.code, r.out).toBe(0)
  605 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  606 |   expect(await next.service('hello')).toMatchObject({ ok: true, version: NEXT })
  607 |   // The old window reconnects by itself, and a newer helper is no reason to install an older one.
  608 |   expect(await agent.service('hello')).toMatchObject({ ok: true, version: NEXT })
  609 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  610 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  611 |   await agent.close()
  612 |   await next.close()
  613 | })
  614 | 
  615 | test('przerwana aktualizacja (dwie różne wersje plików) wymaga dokończenia', async () => {
  616 |   await ready('helper-test-next')
  617 |   await stopService(TEST)
  618 |   ps(`Copy-Item '${exe('helper-test', 'rs-admin')}' '${TEST.programs}\\rs-admin.exe' -Force`)
  619 |   const agent = Agent.open('helper-test-next')
  620 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'outdated' })
  621 |   await agent.close()
  622 |   expect(install('helper-test-next').code).toBe(0)
  623 |   expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(NEXT)
  624 | })
  625 | 
  626 | const noNewer = /Na tym komputerze jest już nowszy pomocnik[\s\S]*Zaktualizuj program na tym koncie/
  627 | 
  628 | test('starszy program nie zastępuje nowszego pomocnika, a naprawa i powrót po przerwanej aktualizacji działają', async () => {
  629 |   await ready('helper-test-next')
  630 |   const hello = (): Line => agentAs(owner, 'helper-test-next', [{ send: { cmd: 'svc', call: { cmd: 'hello' } } }]).answers[0]!
  631 |   const versions = (): string[] => ['rs-service', 'rs-admin'].map((f) => versionOf(`${TEST.programs}\\${f}.exe`))
  632 |   const old = versionOf(exe('helper-test', 'rs-setup'))
  633 |   const config = readFileSync(`${TEST.data}\\config.json`, 'utf8'), rights = sddl(`${TEST.data}\\scans`)
  634 | 
  635 |   // Another account with an older program: it is told what to do, and its installation is refused.
  636 |   const other = agentAs(stranger, 'helper-test', [{ send: { cmd: 'helper.status' } }]).answers[0]!
  637 |   expect.soft(other).toMatchObject({ ok: true, state: 'newer', installed: NEXT, bundled: old })
  638 |   expect.soft(String(other.detail)).toMatch(noNewer)
  639 |   await startService(TEST)
  640 |   // Held, so that the service has a client and does not end by itself meanwhile.
  641 |   const held = await Pipe.open(TEST)
  642 |   const { pid } = service(TEST)
  643 |   const r = setup('helper-test', 'install', '--test-root', PLACE, '--test-owner', stranger.sid)
  644 |   expect(r.code, r.out).toBe(26)
  645 |   expect(r.out).toMatch(noNewer)
  646 |   expect(versions()).toEqual([NEXT, NEXT])
  647 |   expect(readFileSync(`${TEST.data}\\config.json`, 'utf8')).toBe(config)
  648 |   expect(sddl(`${TEST.data}\\scans`)).toBe(rights)
  649 |   expect(service(TEST).pid).toBe(pid)
  650 |   expect(await held.ask('hello')).toMatchObject({ ok: true, version: NEXT })
  651 |   held.close()
  652 |   expect(hello()).toMatchObject({ ok: true, version: NEXT })
  653 |   // With a program just as new the other account may take the helper over, as before.
  654 |   expect(agentAs(stranger, 'helper-test-next', [{ send: { cmd: 'helper.status' } }]).answers[0]).toMatchObject({ state: 'error', detail: expect.stringContaining('inne konto') as unknown })
  655 | 
  656 |   // The same version repairs itself.
  657 |   await stopService(TEST)
  658 |   ps(`Remove-Item '${TEST.programs}\\rs-admin.exe' -Force`)
  659 |   expect(install('helper-test-next').code).toBe(0)
  660 |   expect(versions()).toEqual([NEXT, NEXT])
  661 |   expect(hello()).toMatchObject({ ok: true, version: NEXT })
  662 | 
  663 |   // Cut off between the two files, whichever of them is the new one: there is no newer helper that works, so the older
  664 |   // program may put its own back.
  665 |   for (const newer of ['rs-admin', 'rs-service']) {
  666 |     await ready('helper-test-next')
  667 |     await stopService(TEST)
  668 |     const older = newer === 'rs-admin' ? 'rs-service' : 'rs-admin'
  669 |     ps(`Copy-Item '${exe('helper-test', older)}' '${TEST.programs}\\${older}.exe' -Force`)
  670 |     const back = install('helper-test')
  671 |     expect(back.code, `${newer}: ${back.out}`).toBe(0)
  672 |     expect(versions(), newer).toEqual([old, old])
  673 |   }
  674 | })
  675 | 
  676 | test('po przerwanej aktualizacji nie wchodzi pomocnik starszy od obu wersji, a okno mówi, że trzeba zaktualizować program', async () => {
  677 |   await ready('helper-test-next')
  678 |   await stopService(TEST)
  679 |   const versions = (): string[] => ['rs-service', 'rs-admin'].map((f) => versionOf(`${TEST.programs}\\${f}.exe`))
  680 |   // Only the number in the file counts here, and that of Node is a third one, newer than both builds.
  681 |   ps(`Copy-Item '${PROGRAMS}\\node.exe' '${TEST.programs}\\rs-admin.exe' -Force`)
  682 |   const cut = versions()
  683 |   expect(cut[0]).toBe(NEXT)
  684 |   expect(Number(cut[1]!.split('.')[0]), cut[1]).toBeGreaterThan(9)
  685 |   for (const who of [stranger, owner]) {
  686 |     const said = agentAs(who, 'helper-test', [{ send: { cmd: 'helper.status' } }]).answers[0]!
  687 |     expect.soft(said, who.name).toMatchObject({ ok: true, state: 'newer', detail: expect.stringMatching(/nowsz[\s\S]*Zaktualizuj program/) as unknown })
  688 |   }
  689 |   const r = install('helper-test')
  690 |   expect.soft(r.code, r.out).toBe(26)
  691 |   expect.soft(r.out).toMatch(noNewer)
> 692 |   expect.soft(versions()).toEqual(cut)
      |                           ^ Error: expect(received).toEqual(expected) // deep equality
  693 |   // One of the two may still finish what was begun.
  694 |   const next = Agent.open('helper-test-next')
  695 |   expect.soft(await next.ask('helper.status')).toMatchObject({ state: 'outdated' })
  696 |   await next.close()
  697 |   const end = install('helper-test-next')
  698 |   expect(end.code, end.out).toBe(0)
  699 |   expect(versions()).toEqual([NEXT, NEXT])
  700 | })
  701 | 
  702 | test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  703 |   await ready('helper-test-next')
  704 |   await stopService(TEST)
  705 |   ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  706 |   expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  707 |   const agent = Agent.open('helper-test-next')
  708 |   const r = await agent.service('hello')
  709 |   expect(r).toMatchObject({ ok: false, code: 'blad' })
  710 |   expect(r.error).toContain('zmienione uprawnienia')
  711 |   expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  712 |   const again = install('helper-test-next')
  713 |   expect(again.code, again.out).toBe(0)
  714 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  715 |   await agent.close()
  716 |   expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  717 |   const old = aside(TEST)
  718 |   expect(old).toHaveLength(1)
  719 |   ps(`cmd /c rmdir '${old[0]}'`)
  720 | })
  721 | 
  722 | test('folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  723 |   await ready('helper-test-next')
  724 |   await stopService(TEST)
  725 |   const seals = `${TEST.data}\\seals`
  726 |   const right = sddl(seals)
  727 |   ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\podrobiona.json', '{}')`)
  728 |   const agent = Agent.open('helper-test-next')
  729 |   try {
  730 |     const r = await agent.service('hello')
  731 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  732 |     expect(r.error).toContain('zmienione uprawnienia')
  733 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  734 |     const again = install('helper-test-next')
  735 |     expect(again.code, again.out).toBe(0)
  736 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  737 |     expect(sddl(seals)).toBe(right)
  738 |     expect(readdirSync(seals).filter(lasting)).toEqual([])
  739 |   } finally {
  740 |     await agent.close()
  741 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  742 |   }
  743 | })
  744 | 
  745 | test('podfolder pomocnika podmieniony na dowiązanie: usługa nie rusza i niczego tam nie zapisuje', async () => {
  746 |   await ready('helper-test-next')
  747 |   await stopService(TEST)
  748 |   const foreign = `${ROOT}\\obcy-folder`
  749 |   mkdirSync(foreign)
  750 |   ps(`Remove-Item -Recurse -Force '${TEST.data}\\seals'; New-Item -ItemType Junction '${TEST.data}\\seals' -Value '${foreign}' | Out-Null`)
  751 |   const seen: string[] = []
  752 |   const eye = watch(foreign, (what, name) => seen.push(`${what} ${name ?? ''}`))
  753 |   const agent = Agent.open('helper-test-next')
  754 |   try {
  755 |     // The watcher works at all.
  756 |     writeFileSync(`${foreign}\\wlasny.txt`, 'a')
  757 |     await expect.poll(() => seen.length).toBeGreaterThan(0)
  758 |     await sleep(500)
  759 |     seen.length = 0
  760 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
  761 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  762 |     await sleep(500)
  763 |     expect(seen).toEqual([])
  764 |     const again = install('helper-test-next')
  765 |     expect(again.code, again.out).toBe(0)
  766 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  767 |     await sleep(500)
  768 |     expect(seen).toEqual([])
  769 |     expect(readdirSync(foreign)).toEqual(['wlasny.txt'])
  770 |   } finally {
  771 |     eye.close()
  772 |     await agent.close()
  773 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | ForEach-Object { cmd /c rmdir $_.FullName }`)
  774 |   }
  775 | })
  776 | 
  777 | test('prawa zmienione w trakcie pracy usługi: ponowna instalacja naprawia folder bez zatrzymywania czegokolwiek ręcznie', async () => {
  778 |   await ready('helper-test-next')
  779 |   const seals = `${TEST.data}\\seals`
  780 |   const right = sddl(seals)
  781 |   const agent = Agent.open('helper-test-next')
  782 |   try {
  783 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  784 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  785 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
  786 |     const again = install('helper-test-next')
  787 |     expect(again.code, again.out).toBe(0)
  788 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  789 |     expect(sddl(seals)).toBe(right)
  790 |   } finally {
  791 |     await agent.close()
  792 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
```