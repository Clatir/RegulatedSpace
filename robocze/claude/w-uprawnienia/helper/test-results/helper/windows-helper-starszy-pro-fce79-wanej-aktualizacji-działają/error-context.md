# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> starszy program nie zastępuje nowszego pomocnika, a naprawa i powrót po przerwanej aktualizacji działają
- Location: tests\windows\helper.spec.ts:625:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "bundled": "1.0.0",
    "installed": "9.9.9",
    "ok": true,
-   "state": "newer",
+   "state": "error",
  }
```

```
Error: expect(received).toMatch(expected)

Expected pattern: /Na tym komputerze jest już nowszy pomocnik[\s\S]*Zaktualizuj program na tym koncie/
Received string:  "Pomocnika zainstalowało inne konto Windowsa. Instalacja z tego konta przejmie go dla siebie."
```

```
Error: {"code":0,"text":"Gotowe.","version":"1.0.0"}


expect(received).toBe(expected) // Object.is equality

Expected: 26
Received: 0
```

# Test source

```ts
  538 |   expect(await agent.ask('admin.run', { ticketId: `${id}" --x "`, summary: 'x' })).toMatchObject({ ok: false, code: 'argument' })
  539 |   expect(await agent.ask('admin.run', { ticketId: id, summary: 'x" --y "' })).toMatchObject({ ok: false, code: 'argument' })
  540 |   await agent.close()
  541 |   pipe.close()
  542 | })
  543 | 
  544 | /** A program of the owner that starts the service over and over, from another process, until `stop`. */
  545 | async function starter(): Promise<{ stop: () => Promise<number> }> {
  546 |   const end = `${SHARED}\\dosc-${Date.now()}`
  547 |   const said = psAs(owner, `
  548 |     Add-Type -AssemblyName System.ServiceProcess; $n = 0; $s = New-Object ServiceProcess.ServiceController('${TEST.service}'); Say 'gotowe'
  549 |     while (-not (Test-Path '${end}')) { try { $s.Start(); $n++ } catch { } }
  550 |     Say "starty $n"`, false)
  551 |   const text = (): string => (existsSync(said) ? readFileSync(said, 'utf8') : '')
  552 |   for (let i = 0; i < 100 && !text().includes('gotowe'); i++) await sleep(200)
  553 |   expect(text()).toContain('gotowe')
  554 |   return {
  555 |     stop: async () => {
  556 |       writeFileSync(end, '')
  557 |       for (let i = 0; i < 100 && !text().includes('starty'); i++) await sleep(200)
  558 |       return Number(/starty (\d+)/.exec(text())?.[1] ?? 0)
  559 |     }
  560 |   }
  561 | }
  562 | 
  563 | test('ktoś w kółko uruchamia usługę: aktualizacja, cofnięcie i usunięcie i tak się udają', async () => {
  564 |   await ready()
  565 |   await stopService(TEST)
  566 |   const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  567 |   const loop = await starter()
  568 |   for (let i = 0; i < 50 && service(TEST).state !== 4; i++) await sleep(100)
  569 | 
  570 |   // The new version starts and is given up all the same: both files, the service and its owner come back.
  571 |   const failed = setup('helper-test-next', 'install', '--test-root', PLACE, '--test-owner', stranger.sid, '--test-fail', 'trial')
  572 |   expect(failed.code, failed.out).toBe(18)
  573 |   for (const f of ['rs-service', 'rs-admin']) expect(versionOf(`${TEST.programs}\\${f}.exe`), f).toBe(old)
  574 |   expect(readdirSync(TEST.programs).filter((f) => f.endsWith('.old') || f.endsWith('.new'))).toEqual([])
  575 |   expect(JSON.parse(readFileSync(`${TEST.data}\\config.json`, 'utf8'))).toEqual({ owner: owner.sid, testRoot: PLACE })
  576 |   expect(psAs(stranger, `Get-ChildItem '${TEST.data}\\scans' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
  577 |   const back = agentAs(owner, 'helper-test', [{ send: { cmd: 'helper.status' } }, { send: { cmd: 'svc', call: { cmd: 'hello' } } }]).answers
  578 |   expect(back[0]).toMatchObject({ ok: true, state: 'ready', installed: old })
  579 |   expect(back[1]).toMatchObject({ ok: true, version: old })
  580 | 
  581 |   const updated = install('helper-test-next')
  582 |   expect(updated.code, updated.out).toBe(0)
  583 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  584 | 
  585 |   const removed = setup('helper-test-next', 'remove')
  586 |   expect(removed.code, removed.out).toBe(0)
  587 |   expect(await loop.stop()).toBeGreaterThan(0)
  588 |   expect(service(TEST).exists).toBe(false)
  589 |   expect(existsSync(TEST.programs)).toBe(false)
  590 |   expect(existsSync(TEST.data)).toBe(false)
  591 |   expect(ps(`@(Get-Process rs-service -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*Test*' }).Count`)).toBe('0')
  592 | })
  593 | 
  594 | test('aktualizacja przy działającej usłudze: nowa wersja, bez resztek', async () => {
  595 |   await ready()
  596 |   const agent = Agent.open('helper-test')
  597 |   await agent.service('hello')
  598 |   const next = Agent.open('helper-test-next')
  599 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'outdated', bundled: NEXT })
  600 |   const r = install('helper-test-next')
  601 |   expect(r.code, r.out).toBe(0)
  602 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  603 |   expect(await next.service('hello')).toMatchObject({ ok: true, version: NEXT })
  604 |   // The old window reconnects by itself, and a newer helper is no reason to install an older one.
  605 |   expect(await agent.service('hello')).toMatchObject({ ok: true, version: NEXT })
  606 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  607 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  608 |   await agent.close()
  609 |   await next.close()
  610 | })
  611 | 
  612 | test('przerwana aktualizacja (dwie różne wersje plików) wymaga dokończenia', async () => {
  613 |   await ready('helper-test-next')
  614 |   await stopService(TEST)
  615 |   ps(`Copy-Item '${exe('helper-test', 'rs-admin')}' '${TEST.programs}\\rs-admin.exe' -Force`)
  616 |   const agent = Agent.open('helper-test-next')
  617 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'outdated' })
  618 |   await agent.close()
  619 |   expect(install('helper-test-next').code).toBe(0)
  620 |   expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(NEXT)
  621 | })
  622 | 
  623 | const noNewer = /Na tym komputerze jest już nowszy pomocnik[\s\S]*Zaktualizuj program na tym koncie/
  624 | 
  625 | test('starszy program nie zastępuje nowszego pomocnika, a naprawa i powrót po przerwanej aktualizacji działają', async () => {
  626 |   await ready('helper-test-next')
  627 |   const hello = (): Line => agentAs(owner, 'helper-test-next', [{ send: { cmd: 'svc', call: { cmd: 'hello' } } }]).answers[0]!
  628 |   const versions = (): string[] => ['rs-service', 'rs-admin'].map((f) => versionOf(`${TEST.programs}\\${f}.exe`))
  629 |   const old = versionOf(exe('helper-test', 'rs-setup'))
  630 |   const config = readFileSync(`${TEST.data}\\config.json`, 'utf8'), rights = sddl(`${TEST.data}\\scans`)
  631 | 
  632 |   // Another account with an older program: it is told what to do, and its installation is refused.
  633 |   const other = agentAs(stranger, 'helper-test', [{ send: { cmd: 'helper.status' } }]).answers[0]!
  634 |   expect.soft(other).toMatchObject({ ok: true, state: 'newer', installed: NEXT, bundled: old })
  635 |   expect.soft(String(other.detail)).toMatch(noNewer)
  636 |   const { pid } = service(TEST)
  637 |   const r = setup('helper-test', 'install', '--test-root', PLACE, '--test-owner', stranger.sid)
> 638 |   expect(r.code, r.out).toBe(26)
      |                         ^ Error: {"code":0,"text":"Gotowe.","version":"1.0.0"}
  639 |   expect(r.out).toMatch(noNewer)
  640 |   expect(versions()).toEqual([NEXT, NEXT])
  641 |   expect(readFileSync(`${TEST.data}\\config.json`, 'utf8')).toBe(config)
  642 |   expect(sddl(`${TEST.data}\\scans`)).toBe(rights)
  643 |   expect(service(TEST).pid).toBe(pid)
  644 |   expect(hello()).toMatchObject({ ok: true, version: NEXT })
  645 |   // With a program just as new the other account may take the helper over, as before.
  646 |   expect(agentAs(stranger, 'helper-test-next', [{ send: { cmd: 'helper.status' } }]).answers[0]).toMatchObject({ state: 'error', detail: expect.stringContaining('inne konto') as unknown })
  647 | 
  648 |   // The same version repairs itself.
  649 |   await stopService(TEST)
  650 |   ps(`Remove-Item '${TEST.programs}\\rs-admin.exe' -Force`)
  651 |   expect(install('helper-test-next').code).toBe(0)
  652 |   expect(versions()).toEqual([NEXT, NEXT])
  653 |   expect(hello()).toMatchObject({ ok: true, version: NEXT })
  654 | 
  655 |   // Cut off between the two files, whichever of them is the new one: there is no newer helper that works, so the older
  656 |   // program may put its own back.
  657 |   for (const newer of ['rs-admin', 'rs-service']) {
  658 |     await ready('helper-test-next')
  659 |     await stopService(TEST)
  660 |     const older = newer === 'rs-admin' ? 'rs-service' : 'rs-admin'
  661 |     ps(`Copy-Item '${exe('helper-test', older)}' '${TEST.programs}\\${older}.exe' -Force`)
  662 |     const back = install('helper-test')
  663 |     expect(back.code, `${newer}: ${back.out}`).toBe(0)
  664 |     expect(versions(), newer).toEqual([old, old])
  665 |   }
  666 | })
  667 | 
  668 | test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  669 |   await ready('helper-test-next')
  670 |   await stopService(TEST)
  671 |   ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  672 |   expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  673 |   const agent = Agent.open('helper-test-next')
  674 |   const r = await agent.service('hello')
  675 |   expect(r).toMatchObject({ ok: false, code: 'blad' })
  676 |   expect(r.error).toContain('zmienione uprawnienia')
  677 |   expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  678 |   const again = install('helper-test-next')
  679 |   expect(again.code, again.out).toBe(0)
  680 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  681 |   await agent.close()
  682 |   expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  683 |   const old = aside(TEST)
  684 |   expect(old).toHaveLength(1)
  685 |   ps(`cmd /c rmdir '${old[0]}'`)
  686 | })
  687 | 
  688 | test('folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  689 |   await ready('helper-test-next')
  690 |   await stopService(TEST)
  691 |   const seals = `${TEST.data}\\seals`
  692 |   const right = sddl(seals)
  693 |   ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\podrobiona.json', '{}')`)
  694 |   const agent = Agent.open('helper-test-next')
  695 |   try {
  696 |     const r = await agent.service('hello')
  697 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  698 |     expect(r.error).toContain('zmienione uprawnienia')
  699 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  700 |     const again = install('helper-test-next')
  701 |     expect(again.code, again.out).toBe(0)
  702 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  703 |     expect(sddl(seals)).toBe(right)
  704 |     expect(readdirSync(seals)).toEqual([])
  705 |   } finally {
  706 |     await agent.close()
  707 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  708 |   }
  709 | })
  710 | 
  711 | test('prawa folderu danych zmienione, gdy usługa działa: nie ma biletu, a usługa się kończy', async () => {
  712 |   await ready('helper-test-next')
  713 |   const pipe = await Pipe.open(TEST), tickets = (): string[] => readdirSync(`${TEST.data}\\tickets`)
  714 |   try {
  715 |     expect(await pipe.ask('ticket.test', { summary: 'przed' })).toMatchObject({ ok: true })
  716 |     const from = Date.now()
  717 |     for (let i = 0; i < 300; i++) await pipe.ask('hello')
  718 |     console.log(`300 poleceń: ${Date.now() - from} ms`)
  719 |     const before = tickets()
  720 |     // What „Kontynuuj” in the Explorer does to it.
  721 |     ps(`icacls '${TEST.data}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  722 |     const r = await pipe.ask('ticket.test', { summary: 'po' })
  723 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  724 |     expect(r.error).toContain('zmienione uprawnienia')
  725 |     expect(tickets()).toEqual(before)
  726 |     expect(await untilState(TEST, 1, 5000)).toMatchObject({ state: 1 })
  727 |     const agent = Agent.open('helper-test-next')
  728 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad', error: r.error })
  729 |     expect(install('helper-test-next').code).toBe(0)
  730 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  731 |     await agent.close()
  732 |   } finally {
  733 |     pipe.close()
  734 |     for (const f of aside(TEST)) ps(`Remove-Item -Recurse -Force '${f}'`)
  735 |   }
  736 | })
  737 | 
  738 | const SCHEDULER = `$s = New-Object -ComObject Schedule.Service; $s.Connect(); $own = '\\RegulatedSpace Test'`
```