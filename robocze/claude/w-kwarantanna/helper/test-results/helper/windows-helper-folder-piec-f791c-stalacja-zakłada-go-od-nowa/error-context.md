# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa
- Location: tests\windows\helper.spec.ts:584:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 1

  Object {
-   "code": "blad",
-   "ok": false,
+   "ok": true,
  }
```

# Test source

```ts
  493 |   for (let i = 0; i < 100 && !text().includes('gotowe'); i++) await sleep(200)
  494 |   expect(text()).toContain('gotowe')
  495 |   return {
  496 |     stop: async () => {
  497 |       writeFileSync(end, '')
  498 |       for (let i = 0; i < 100 && !text().includes('starty'); i++) await sleep(200)
  499 |       return Number(/starty (\d+)/.exec(text())?.[1] ?? 0)
  500 |     }
  501 |   }
  502 | }
  503 | 
  504 | test('ktoś w kółko uruchamia usługę: aktualizacja, cofnięcie i usunięcie i tak się udają', async () => {
  505 |   await ready()
  506 |   await stopService(TEST)
  507 |   const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  508 |   const loop = await starter()
  509 |   for (let i = 0; i < 50 && service(TEST).state !== 4; i++) await sleep(100)
  510 | 
  511 |   // The new version starts and is given up all the same: both files, the service and its owner come back.
  512 |   const failed = setup('helper-test-next', 'install', '--test-root', PLACE, '--test-owner', stranger.sid, '--test-fail', 'trial')
  513 |   expect(failed.code, failed.out).toBe(18)
  514 |   for (const f of ['rs-service', 'rs-admin']) expect(versionOf(`${TEST.programs}\\${f}.exe`), f).toBe(old)
  515 |   expect(readdirSync(TEST.programs).filter((f) => f.endsWith('.old') || f.endsWith('.new'))).toEqual([])
  516 |   expect(JSON.parse(readFileSync(`${TEST.data}\\config.json`, 'utf8'))).toEqual({ owner: owner.sid, testRoot: PLACE })
  517 |   expect(psAs(stranger, `Get-ChildItem '${TEST.data}\\scans' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
  518 |   const back = agentAs(owner, 'helper-test', [{ send: { cmd: 'helper.status' } }, { send: { cmd: 'svc', call: { cmd: 'hello' } } }]).answers
  519 |   expect(back[0]).toMatchObject({ ok: true, state: 'ready', installed: old })
  520 |   expect(back[1]).toMatchObject({ ok: true, version: old })
  521 | 
  522 |   const updated = install('helper-test-next')
  523 |   expect(updated.code, updated.out).toBe(0)
  524 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  525 | 
  526 |   const removed = setup('helper-test-next', 'remove')
  527 |   expect(removed.code, removed.out).toBe(0)
  528 |   expect(await loop.stop()).toBeGreaterThan(0)
  529 |   expect(service(TEST).exists).toBe(false)
  530 |   expect(existsSync(TEST.programs)).toBe(false)
  531 |   expect(existsSync(TEST.data)).toBe(false)
  532 |   expect(ps(`@(Get-Process rs-service -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*Test*' }).Count`)).toBe('0')
  533 | })
  534 | 
  535 | test('aktualizacja przy działającej usłudze: nowa wersja, bez resztek', async () => {
  536 |   await ready()
  537 |   const agent = Agent.open('helper-test')
  538 |   await agent.service('hello')
  539 |   const next = Agent.open('helper-test-next')
  540 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'outdated', bundled: NEXT })
  541 |   const r = install('helper-test-next')
  542 |   expect(r.code, r.out).toBe(0)
  543 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  544 |   expect(await next.service('hello')).toMatchObject({ ok: true, version: NEXT })
  545 |   // The old window reconnects by itself, and a newer helper is no reason to install an older one.
  546 |   expect(await agent.service('hello')).toMatchObject({ ok: true, version: NEXT })
  547 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  548 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  549 |   await agent.close()
  550 |   await next.close()
  551 | })
  552 | 
  553 | test('przerwana aktualizacja (dwie różne wersje plików) wymaga dokończenia', async () => {
  554 |   await ready('helper-test-next')
  555 |   await stopService(TEST)
  556 |   ps(`Copy-Item '${exe('helper-test', 'rs-admin')}' '${TEST.programs}\\rs-admin.exe' -Force`)
  557 |   const agent = Agent.open('helper-test-next')
  558 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'outdated' })
  559 |   await agent.close()
  560 |   expect(install('helper-test-next').code).toBe(0)
  561 |   expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(NEXT)
  562 | })
  563 | 
  564 | test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  565 |   await ready('helper-test-next')
  566 |   await stopService(TEST)
  567 |   ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  568 |   expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  569 |   const agent = Agent.open('helper-test-next')
  570 |   const r = await agent.service('hello')
  571 |   expect(r).toMatchObject({ ok: false, code: 'blad' })
  572 |   expect(r.error).toContain('zmienione uprawnienia')
  573 |   expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  574 |   const again = install('helper-test-next')
  575 |   expect(again.code, again.out).toBe(0)
  576 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  577 |   await agent.close()
  578 |   expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  579 |   const old = aside(TEST)
  580 |   expect(old).toHaveLength(1)
  581 |   ps(`cmd /c rmdir '${old[0]}'`)
  582 | })
  583 | 
  584 | test('folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  585 |   await ready('helper-test-next')
  586 |   await stopService(TEST)
  587 |   const seals = `${TEST.data}\\seals`
  588 |   const right = sddl(seals)
  589 |   ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\podrobiona.json', '{}')`)
  590 |   const agent = Agent.open('helper-test-next')
  591 |   try {
  592 |     const r = await agent.service('hello')
> 593 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
      |               ^ Error: expect(received).toMatchObject(expected)
  594 |     expect(r.error).toContain('zmienione uprawnienia')
  595 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  596 |     const again = install('helper-test-next')
  597 |     expect(again.code, again.out).toBe(0)
  598 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  599 |     expect(sddl(seals)).toBe(right)
  600 |     expect(readdirSync(seals)).toEqual([])
  601 |   } finally {
  602 |     await agent.close()
  603 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  604 |   }
  605 | })
  606 | 
  607 | test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  608 |   await ready('helper-test-next')
  609 |   ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  610 |   const agent = Agent.open('helper-test-next')
  611 |   try {
  612 |     const r = await agent.ask('helper.remove')
  613 |     expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  614 |     expect(r.error).toContain('COR_PROFILER')
  615 |   } finally {
  616 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  617 |     await agent.close()
  618 |   }
  619 |   expect(service(TEST).exists).toBe(true)
  620 | })
  621 | 
  622 | test('zwykła wersja obok testowej: konto z sesji Windowsa i bez poleceń testowych', async () => {
  623 |   await ready('helper-test-next')
  624 |   const agent = Agent.open('helper')
  625 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing', installed: null })
  626 |   expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'brak' })
  627 |   expect(await agent.ask('helper.install')).toMatchObject({ ok: true })
  628 |   expect(JSON.parse(readFileSync(`${REAL.data}\\config.json`, 'utf8'))).toEqual({ owner: me })
  629 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready' })
  630 |   expect(await agent.service('hello')).toMatchObject({ ok: true, test: false })
  631 |   expect(await agent.service('guard.check', { path: PLACE })).toMatchObject({ ok: false, code: 'nieznane' })
  632 |   expect(await agent.service('ticket.test', { summary: 'x' })).toMatchObject({ ok: false, code: 'nieznane' })
  633 |   const started = await agent.service('scan.start', { letter: 'C' })
  634 |   expect(started).toMatchObject({ ok: true })
  635 |   await agent.until((l) => l.type === 'scan.progress')
  636 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  637 |   await agent.until((l) => l.type === 'scan.cancelled')
  638 |   expect(service(TEST).exists).toBe(true)
  639 |   await agent.close()
  640 | })
  641 | 
  642 | test('odinstalowanie nie zostawia śladów', async () => {
  643 |   const agent = Agent.open('helper')
  644 |   await agent.service('hello')
  645 |   expect(await agent.ask('helper.remove')).toMatchObject({ ok: true })
  646 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing' })
  647 |   await agent.close()
  648 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
  649 |   for (const n of [REAL, TEST]) {
  650 |     expect(service(n).exists, n.service).toBe(false)
  651 |     expect(existsSync(n.programs), n.programs).toBe(false)
  652 |     expect(existsSync(n.data), n.data).toBe(false)
  653 |     expect(ps(`Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\${n.service}'`)).toBe('False')
  654 |   }
  655 |   // A second time there is nothing to do, and that is no failure.
  656 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
  657 | })
  658 | 
```