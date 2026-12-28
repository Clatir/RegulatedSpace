# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> przywrócenie nie idzie przez dowiązanie ani do folderu, do którego właściciel nie ma już dostępu
- Location: tests\windows\quarantine.spec.ts:672:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "brak",
  }
```

# Test source

```ts
  580 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  581 |   const [real] = await measure(`${dir}\\real`)
  582 |   const [cenny] = await measure(target)
  583 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  584 |   const codes: Record<string, number> = {}
  585 |   try {
  586 |     for (let i = 0; i < 150; i++) {
  587 |       // Even what the foreign program would like: the numbers of the target itself.
  588 |       const w = i % 3 === 0 ? cenny! : real!
  589 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  590 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  591 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  592 |       if (!r!.id) continue
  593 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  594 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  595 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  596 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
  597 |     }
  598 |   } finally {
  599 |     file(`${dir}\\stop`)
  600 |     await new Promise((r) => worker.on('exit', r))
  601 |   }
  602 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  603 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  604 |   expect(await list()).toEqual([])
  605 | })
  606 | 
  607 | // ------------------------------------------------------------------ foreign things in the quarantine
  608 | 
  609 | test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  610 |   const dir = fresh('Obce')
  611 |   const target = fresh('Cel')
  612 |   file(`${target}\\cenne.txt`, 'cenne')
  613 |   for (const [what, make] of [
  614 |     ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
  615 |     ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
  616 |     ['plik', () => void file(HOLD, 'plik')]
  617 |   ] as const) {
  618 |     rmSync(HOLD, { recursive: true, force: true })
  619 |     make()
  620 |     expect(await list(), what).toEqual([])
  621 |     const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
  622 |     const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  623 |     expect(old, what).toHaveLength(1)
  624 |     expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  625 |     expect(statSync(HOLD).isDirectory()).toBe(true)
  626 |     if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
  627 |     if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
  628 |     if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
  629 |     rmSync(DRIVE + old[0]!, { recursive: true, force: true })
  630 |     await restore(r!.id!)
  631 |   }
  632 |   expect(psAs(owner, `[IO.File]::WriteAllText('${HOLD}\\x', 'x'); Say 'zapisane'`)).toMatch(/BŁĄD UnauthorizedAccess/)
  633 |   expect(psAs(owner, `Rename-Item '${HOLD}' 'inna'; Say 'zmieniona'`)).toMatch(/BŁĄD/)
  634 | })
  635 | 
  636 | test('podrobiony i zmieniony opis nie wstawia pliku w obce miejsce i niczego nie usuwa', async () => {
  637 |   const dir = fresh('Opisy')
  638 |   const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  639 |   const id = r!.id!
  640 |   const meta = `${HOLD}\\${id}\\meta.json`
  641 |   const original = readFileSync(meta, 'utf8')
  642 |   const change = (work: (m: Record<string, unknown> & { parents: { name: string; security: string }[] }) => void): void => {
  643 |     const m = JSON.parse(original) as Record<string, unknown> & { parents: { name: string; security: string }[] }
  644 |     work(m)
  645 |     // Over the old one, so that Windows itself still is its owner.
  646 |     writeFileSync(meta, JSON.stringify(m))
  647 |   }
  648 |   const root = (JSON.parse(original) as { parents: { security: string }[] }).parents[0]!
  649 |   mkdirSync('T:\\Windows\\System32', { recursive: true })
  650 |   change((m) => { m.path = '\\Windows\\System32\\plik.txt'; m.parents = [root, { ...root, name: 'Windows' }, { ...root, name: 'System32' }] as never })
  651 |   expect((await restore(id))[0]).toMatchObject({ code: 'odmowa' })
  652 |   for (const path of ['\\Opisy\\..\\Windows\\plik.txt', '\\Windows\\System32\\plik.txt', '\\Opisy\\plik.txt:x', 'plik.txt', '\\\\?\\C:\\x']) {
  653 |     change((m) => { m.path = path })
  654 |     expect((await restore(id))[0], path).toMatchObject({ code: 'brak' })
  655 |     expect(await pipe.ask('q.ticket', { ids: [id] }), path).toMatchObject({ ok: false, code: 'brak' })
  656 |   }
  657 |   writeFileSync(meta, original.slice(0, 40))
  658 |   expect(await list()).toEqual([])
  659 |   expect(readdirSync('T:\\Windows\\System32')).toEqual([])
  660 |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  661 |   // The right words, but written by an administrator and not by the service.
  662 |   rmSync(meta)
  663 |   writeFileSync(meta, original)
  664 |   expect(await list()).toEqual([])
  665 |   expect((await restore(id))[0]).toMatchObject({ code: 'brak' })
  666 |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  667 |   rmSync(`${HOLD}\\${id}`, { recursive: true, force: true })
  668 |   rmSync('T:\\Windows', { recursive: true, force: true })
  669 |   for (const ids of [[], null, ['..'], ['X'.repeat(32)], [1], 'x']) for (const cmd of ['q.restore', 'q.ticket']) expect(await pipe.ask(cmd, { ids }), `${cmd} ${JSON.stringify(ids)}`).toMatchObject({ ok: false, code: 'argument' })
  670 | })
  671 | 
  672 | test('przywrócenie nie idzie przez dowiązanie ani do folderu, do którego właściciel nie ma już dostępu', async () => {
  673 |   const dir = fresh('Powrot')
  674 |   const target = fresh('Cel')
  675 |   mkdirSync(`${dir}\\a`)
  676 |   const path = file(`${dir}\\a\\plik.txt`, 'mój')
  677 |   const [r] = await put(path)
  678 |   renameSync(`${dir}\\a`, `${dir}\\b`)
  679 |   symlinkSync(target, `${dir}\\a`, 'junction')
> 680 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
      |                                      ^ Error: expect(received).toMatchObject(expected)
  681 |   rmSync(`${dir}\\a`)
  682 |   file(`${dir}\\a`, 'plik w miejscu folderu')
  683 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  684 |   rmSync(`${dir}\\a`)
  685 |   mkdirSync(`${dir}\\a`)
  686 |   ps(`icacls '${dir}\\a' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null`)
  687 |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'zmienione' })
  688 |   expect(readdirSync(target)).toEqual([])
  689 |   expect(readdirSync(`${dir}\\a`)).toEqual([])
  690 |   expect(await list()).toHaveLength(1)
  691 |   rmSync(`${dir}\\a`, { recursive: true })
  692 |   renameSync(`${dir}\\b`, `${dir}\\a`)
  693 |   expect((await restore(r!.id!))[0]!.path).toBe(path)
  694 | })
  695 | 
  696 | // ------------------------------------------------------------------ removing for good
  697 | 
  698 | test('trwałe usunięcie: tylko z biletu, tylko to, co w nim jest, dowiązanie jako dowiązanie', async () => {
  699 |   const dir = fresh('Usuwanie')
  700 |   const target = fresh('Cel')
  701 |   file(`${target}\\cenne.txt`, 'cenne')
  702 |   mkdirSync(`${dir}\\Folder\\Głębiej`, { recursive: true })
  703 |   file(`${dir}\\Folder\\a`, 9000)
  704 |   file(`${dir}\\Folder\\Głębiej\\kropka.`, 9000)
  705 |   file(`${dir}\\Folder\\tylko do odczytu`)
  706 |   run('attrib.exe', ['+R', `${dir}\\Folder\\tylko do odczytu`])
  707 |   run(TOOL, ['half', `${dir}\\Folder`])
  708 |   symlinkSync(target, `${dir}\\Folder\\junction`, 'junction')
  709 |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\Folder\\symlink`, 'file')
  710 |   linkSync(`${dir}\\Folder\\a`, `${dir}\\druga nazwa a`)
  711 |   const secret = file(`${dir}\\Folder\\Głębiej\\zamknięty`, 9000)
  712 |   ps(`icacls '${secret}' /inheritance:r /grant '*${owner.sid}:R' | Out-Null; icacls '${secret}' /setowner '*${owner.sid}' | Out-Null`)
  713 |   const [a, b, stays] = await put(`${dir}\\Folder`, file(`${dir}\\plik.txt`, 20_000), file(`${dir}\\zostaje.txt`, 'zostaje'))
  714 |   const items = await list()
  715 |   const t = await ticket(a!.id!, b!.id!)
  716 |   const sum = items.filter((i) => i.id !== stays!.id).reduce((s, i) => ({ files: s.files + i.files, bytes: s.bytes + i.bytes }), { files: 0, bytes: 0 })
  717 |   expect(t).toMatchObject({ ...sum, paths: [`${dir}\\Folder`, `${dir}\\plik.txt`] })
  718 |   expect(t.summary).toBe(`Usuń trwale: ${sum.files}\u00a0plików, ${(sum.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB`)
  719 |   expect(purge(t)).toBe(0)
  720 |   const result = JSON.parse(readFileSync(`${TEST.data}\\tickets\\${t.ticketId}.result`, 'utf8')) as { items: { ok: boolean }[] }
  721 |   expect(result.items.map((i) => i.ok)).toEqual([true, true])
  722 |   expect(held()).toEqual([stays!.id])
  723 |   expect(readdirSync(target)).toEqual(['cenne.txt'])
  724 |   expect(statSync(`${dir}\\druga nazwa a`)).toMatchObject({ size: 9000, nlink: 1 })
  725 |   expect((await journal(3)).map((e) => [e.what, e.path, e.ok, e.undo])).toEqual([['usuniecie', `${dir}\\plik.txt`, true, null], ['usuniecie', `${dir}\\Folder`, true, null], ['przeniesienie', `${dir}\\zostaje.txt`, true, { kind: 'kwarantanna', id: stays!.id }]])
  726 |   // Through the agent and the consent of Windows, with the description the service made.
  727 |   const agent = Agent.open('helper-test')
  728 |   const last = await ticket(stays!.id!)
  729 |   expect(await agent.ask('admin.run', { ticketId: last.ticketId, summary: last.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  730 |   await agent.close()
  731 |   expect(await list()).toEqual([])
  732 | })
  733 | 
  734 | test('bilet: podmieniony, użyty dwa razy, przeterminowany, obcy albo z innymi liczbami niczego nie usuwa', async () => {
  735 |   const dir = fresh('Bilety')
  736 |   mkdirSync(`${dir}\\Folder`)
  737 |   file(`${dir}\\Folder\\a`)
  738 |   const [a, b] = await put(`${dir}\\Folder`, file(`${dir}\\inny.txt`, 90_000))
  739 |   const path = (id: string): string => `${TEST.data}\\tickets\\${id}.json`
  740 |   const whole = async (why: string): Promise<void> => {
  741 |     expect(existsSync(`${itemOf(a!.id!)}\\a`) && existsSync(itemOf(b!.id!)), why).toBe(true)
  742 |   }
  743 |   const mine = await ticket(a!.id!)
  744 |   const other = await ticket(b!.id!)
  745 |   // The numbers of one, the ticket of the other.
  746 |   expect(purge({ ...other, files: mine.files, bytes: mine.bytes })).toBe(32)
  747 |   await whole('cudze liczby')
  748 |   expect(purge(other)).toBe(30)
  749 |   await whole('drugi raz')
  750 |   const late = await ticket(a!.id!)
  751 |   writeFileSync(path(late.ticketId), readFileSync(path(late.ticketId), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  752 |   expect(purge(late)).toBe(31)
  753 |   await whole('przeterminowany')
  754 |   // Written by an administrator, not by the service.
  755 |   const forged = 'e'.repeat(32)
  756 |   writeFileSync(path(forged), readFileSync(path(mine.ticketId), 'utf8').replaceAll(mine.ticketId, forged))
  757 |   expect(purge({ ...mine, ticketId: forged })).toBe(34)
  758 |   await whole('obcy')
  759 |   // The content of the ticket changed: another thing, another disk, numbers that are not on the disk, a path in place of a number.
  760 |   for (const [from, to, code] of [[a!.id!, b!.id!, 50], ['"letter":"T"', '"letter":"C"', 50], [`"files":${mine.files}`, '"files":7', 50], [a!.id!, `..\\\\..\\\\Bilety`.padEnd(32, 'x'), 34]] as [string, string, number][]) {
  761 |     const t = await ticket(a!.id!)
  762 |     writeFileSync(path(t.ticketId), readFileSync(path(t.ticketId), 'utf8').replaceAll(from, to))
  763 |     expect(purge(to.includes('files') ? { ...t, files: 7 } : t), to).toBe(code)
  764 |     await whole(to)
  765 |   }
  766 |   // Something came to the thing after the ticket, or before it.
  767 |   const t = await ticket(a!.id!)
  768 |   file(`${itemOf(a!.id!)}\\nowy`)
  769 |   expect(purge(t)).toBe(50)
  770 |   await whole('nowy plik po bilecie')
  771 |   expect(await pipe.ask('q.ticket', { ids: [a!.id!] })).toMatchObject({ ok: false, code: 'zmienione' })
  772 |   rmSync(`${itemOf(a!.id!)}\\nowy`)
  773 |   for (const args of [['purge'], ['purge', '--ticket', mine.ticketId], ['purge', '--ticket', mine.ticketId, '--files', '-1', '--bytes', '0'], ['purge', '--ticket', '..\\config', '--files', '1', '--bytes', '1'], ['purge', '--ticket', mine.ticketId, '--files', '1', '--bytes', '1', 'x']]) expect(run(ADMIN, args).code, args.join(' ')).toBe(11)
  774 |   // „mine” is still good: nothing of the above was it.
  775 |   expect(purge(mine)).toBe(0)
  776 |   expect(existsSync(itemOf(b!.id!))).toBe(true)
  777 |   await restore(b!.id!)
  778 | })
  779 | 
  780 | test('plik, którego nie da się usunąć, zostaje w kwarantannie i można go przywrócić albo dokończyć', async () => {
```