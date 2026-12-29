# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> podfolder pomocnika podmieniony na dowiązanie: usługa nie rusza i niczego tam nie zapisuje
- Location: tests\windows\helper.spec.ts:610:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 4

- Array []
+ Array [
+   "rename uzywany-8744",
+   "rename uzywany-8744",
+ ]
```

# Test source

```ts
  528 | 
  529 |   const removed = setup('helper-test-next', 'remove')
  530 |   expect(removed.code, removed.out).toBe(0)
  531 |   expect(await loop.stop()).toBeGreaterThan(0)
  532 |   expect(service(TEST).exists).toBe(false)
  533 |   expect(existsSync(TEST.programs)).toBe(false)
  534 |   expect(existsSync(TEST.data)).toBe(false)
  535 |   expect(ps(`@(Get-Process rs-service -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*Test*' }).Count`)).toBe('0')
  536 | })
  537 | 
  538 | test('aktualizacja przy działającej usłudze: nowa wersja, bez resztek', async () => {
  539 |   await ready()
  540 |   const agent = Agent.open('helper-test')
  541 |   await agent.service('hello')
  542 |   const next = Agent.open('helper-test-next')
  543 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'outdated', bundled: NEXT })
  544 |   const r = install('helper-test-next')
  545 |   expect(r.code, r.out).toBe(0)
  546 |   expect(await next.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  547 |   expect(await next.service('hello')).toMatchObject({ ok: true, version: NEXT })
  548 |   // The old window reconnects by itself, and a newer helper is no reason to install an older one.
  549 |   expect(await agent.service('hello')).toMatchObject({ ok: true, version: NEXT })
  550 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  551 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  552 |   await agent.close()
  553 |   await next.close()
  554 | })
  555 | 
  556 | test('przerwana aktualizacja (dwie różne wersje plików) wymaga dokończenia', async () => {
  557 |   await ready('helper-test-next')
  558 |   await stopService(TEST)
  559 |   ps(`Copy-Item '${exe('helper-test', 'rs-admin')}' '${TEST.programs}\\rs-admin.exe' -Force`)
  560 |   const agent = Agent.open('helper-test-next')
  561 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'outdated' })
  562 |   await agent.close()
  563 |   expect(install('helper-test-next').code).toBe(0)
  564 |   expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(NEXT)
  565 | })
  566 | 
  567 | test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  568 |   await ready('helper-test-next')
  569 |   await stopService(TEST)
  570 |   ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  571 |   expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  572 |   const agent = Agent.open('helper-test-next')
  573 |   const r = await agent.service('hello')
  574 |   expect(r).toMatchObject({ ok: false, code: 'blad' })
  575 |   expect(r.error).toContain('zmienione uprawnienia')
  576 |   expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  577 |   const again = install('helper-test-next')
  578 |   expect(again.code, again.out).toBe(0)
  579 |   expect(await agent.service('hello')).toMatchObject({ ok: true })
  580 |   await agent.close()
  581 |   expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  582 |   const old = aside(TEST)
  583 |   expect(old).toHaveLength(1)
  584 |   ps(`cmd /c rmdir '${old[0]}'`)
  585 | })
  586 | 
  587 | test('folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  588 |   await ready('helper-test-next')
  589 |   await stopService(TEST)
  590 |   const seals = `${TEST.data}\\seals`
  591 |   const right = sddl(seals)
  592 |   ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\podrobiona.json', '{}')`)
  593 |   const agent = Agent.open('helper-test-next')
  594 |   try {
  595 |     const r = await agent.service('hello')
  596 |     expect(r).toMatchObject({ ok: false, code: 'blad' })
  597 |     expect(r.error).toContain('zmienione uprawnienia')
  598 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  599 |     const again = install('helper-test-next')
  600 |     expect(again.code, again.out).toBe(0)
  601 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  602 |     expect(sddl(seals)).toBe(right)
  603 |     expect(readdirSync(seals).filter(lasting)).toEqual([])
  604 |   } finally {
  605 |     await agent.close()
  606 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  607 |   }
  608 | })
  609 | 
  610 | test('podfolder pomocnika podmieniony na dowiązanie: usługa nie rusza i niczego tam nie zapisuje', async () => {
  611 |   await ready('helper-test-next')
  612 |   await stopService(TEST)
  613 |   const foreign = `${ROOT}\\obcy-folder`
  614 |   mkdirSync(foreign)
  615 |   ps(`Remove-Item -Recurse -Force '${TEST.data}\\seals'; New-Item -ItemType Junction '${TEST.data}\\seals' -Value '${foreign}' | Out-Null`)
  616 |   const seen: string[] = []
  617 |   const eye = watch(foreign, (what, name) => seen.push(`${what} ${name ?? ''}`))
  618 |   const agent = Agent.open('helper-test-next')
  619 |   try {
  620 |     // The watcher works at all.
  621 |     writeFileSync(`${foreign}\\wlasny.txt`, 'a')
  622 |     await expect.poll(() => seen.length).toBeGreaterThan(0)
  623 |     await sleep(500)
  624 |     seen.length = 0
  625 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
  626 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  627 |     await sleep(500)
> 628 |     expect(seen).toEqual([])
      |                  ^ Error: expect(received).toEqual(expected) // deep equality
  629 |     const again = install('helper-test-next')
  630 |     expect(again.code, again.out).toBe(0)
  631 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  632 |     await sleep(500)
  633 |     expect(seen).toEqual([])
  634 |     expect(readdirSync(foreign)).toEqual(['wlasny.txt'])
  635 |   } finally {
  636 |     eye.close()
  637 |     await agent.close()
  638 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | ForEach-Object { cmd /c rmdir $_.FullName }`)
  639 |   }
  640 | })
  641 | 
  642 | test('prawa zmienione w trakcie pracy usługi: ponowna instalacja naprawia folder bez zatrzymywania czegokolwiek ręcznie', async () => {
  643 |   await ready('helper-test-next')
  644 |   const seals = `${TEST.data}\\seals`
  645 |   const right = sddl(seals)
  646 |   const agent = Agent.open('helper-test-next')
  647 |   try {
  648 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  649 |     ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  650 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
  651 |     const again = install('helper-test-next')
  652 |     expect(again.code, again.out).toBe(0)
  653 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  654 |     expect(sddl(seals)).toBe(right)
  655 |   } finally {
  656 |     await agent.close()
  657 |     ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  658 |   }
  659 | })
  660 | 
  661 | test('folder zmian zwykłego konta z dobrymi prawami: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  662 |   await ready('helper-test-next')
  663 |   await stopService(TEST)
  664 |   const changes = `${TEST.data}\\journal\\changes`
  665 |   const right = sddl(changes)
  666 |   // Its owner can give the rights back at any time.
  667 |   ps(`icacls '${changes}' /setowner '*${owner.sid}' | Out-Null`)
  668 |   expect(sddl(changes)).toContain(`O:${owner.sid}`)
  669 |   const agent = Agent.open('helper-test-next')
  670 |   try {
  671 |     expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
  672 |     expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  673 |     const again = install('helper-test-next')
  674 |     expect(again.code, again.out).toBe(0)
  675 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  676 |     expect(sddl(changes)).toBe(right)
  677 |   } finally {
  678 |     await agent.close()
  679 |     for (const old of aside(TEST)) ps(`Remove-Item -Recurse -Force '${old}'`)
  680 |   }
  681 | })
  682 | 
  683 | test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  684 |   await ready('helper-test-next')
  685 |   ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  686 |   const agent = Agent.open('helper-test-next')
  687 |   try {
  688 |     const r = await agent.ask('helper.remove')
  689 |     expect(r).toMatchObject({ ok: false, code: 'odmowa' })
  690 |     expect(r.error).toContain('COR_PROFILER')
  691 |   } finally {
  692 |     ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  693 |     await agent.close()
  694 |   }
  695 |   expect(service(TEST).exists).toBe(true)
  696 | })
  697 | 
  698 | test('zwykła wersja obok testowej: konto z sesji Windowsa i bez poleceń testowych', async () => {
  699 |   await ready('helper-test-next')
  700 |   const agent = Agent.open('helper')
  701 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing', installed: null })
  702 |   expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'brak' })
  703 |   expect(await agent.ask('helper.install')).toMatchObject({ ok: true })
  704 |   expect(JSON.parse(readFileSync(`${REAL.data}\\config.json`, 'utf8'))).toEqual({ owner: me })
  705 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready' })
  706 |   expect(await agent.service('hello')).toMatchObject({ ok: true, test: false })
  707 |   expect(await agent.service('guard.check', { path: PLACE })).toMatchObject({ ok: false, code: 'nieznane' })
  708 |   expect(await agent.service('ticket.test', { summary: 'x' })).toMatchObject({ ok: false, code: 'nieznane' })
  709 |   const started = await agent.service('scan.start', { letter: 'C' })
  710 |   expect(started).toMatchObject({ ok: true })
  711 |   await agent.until((l) => l.type === 'scan.progress')
  712 |   expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  713 |   await agent.until((l) => l.type === 'scan.cancelled')
  714 |   expect(service(TEST).exists).toBe(true)
  715 |   await agent.close()
  716 | })
  717 | 
  718 | test('odinstalowanie nie zostawia śladów', async () => {
  719 |   const agent = Agent.open('helper')
  720 |   await agent.service('hello')
  721 |   expect(await agent.ask('helper.remove')).toMatchObject({ ok: true })
  722 |   expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing' })
  723 |   await agent.close()
  724 |   expect(setup('helper-test-next', 'remove').code).toBe(0)
  725 |   for (const n of [REAL, TEST]) {
  726 |     expect(service(n).exists, n.service).toBe(false)
  727 |     expect(existsSync(n.programs), n.programs).toBe(false)
  728 |     expect(existsSync(n.data), n.data).toBe(false)
```