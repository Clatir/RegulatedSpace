# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> agent mówi zdaniem i kodem, dlaczego kwarantanna albo pomocnik zostały
- Location: tests\windows\quarantine.spec.ts:945:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
-   "code": "zmienione",
-   "error": StringMatching /zmieniła się od przygotowania operacji\. Nic nie zostało usunięte/,
+   "code": "blad",
+   "error": "Program pomocnika zakończył się błędem (kod 50).",
    "ok": false,
  }
```

# Test source

```ts
  863  |   for (const path of ['\\Opisy\\..\\Windows\\plik.txt', '\\Windows\\System32\\plik.txt', '\\Opisy\\plik.txt:x', 'plik.txt', '\\\\?\\C:\\x']) {
  864  |     change((m) => { m.path = path })
  865  |     expect((await restore(id))[0], path).toMatchObject({ code: 'brak' })
  866  |     expect(await pipe.ask('q.ticket', { ids: [id] }), path).toMatchObject({ ok: false, code: 'brak' })
  867  |   }
  868  |   writeFileSync(meta, original.slice(0, 40))
  869  |   expect(await list()).toEqual([])
  870  |   expect(readdirSync('T:\\Windows\\System32')).toEqual([])
  871  |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  872  |   // The right words, but written by an administrator and not by the service.
  873  |   rmSync(meta)
  874  |   writeFileSync(meta, original)
  875  |   expect(await list()).toEqual([])
  876  |   expect((await restore(id))[0]).toMatchObject({ code: 'brak' })
  877  |   expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  878  |   rmSync(`${HOLD}\\${id}`, { recursive: true, force: true })
  879  |   rmSync('T:\\Windows', { recursive: true, force: true })
  880  |   for (const ids of [[], null, ['..'], ['X'.repeat(32)], [1], 'x']) for (const cmd of ['q.restore', 'q.ticket']) expect(await pipe.ask(cmd, { ids }), `${cmd} ${JSON.stringify(ids)}`).toMatchObject({ ok: false, code: 'argument' })
  881  | })
  882  | 
  883  | test('przywrócenie nie idzie przez dowiązanie ani do folderu, do którego właściciel nie ma już dostępu', async () => {
  884  |   const dir = fresh('Powrot')
  885  |   const target = fresh('Cel')
  886  |   mkdirSync(`${dir}\\a`)
  887  |   const path = file(`${dir}\\a\\plik.txt`, 'mój')
  888  |   const [r] = await put(path)
  889  |   renameSync(`${dir}\\a`, `${dir}\\b`)
  890  |   symlinkSync(target, `${dir}\\a`, 'junction')
  891  |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  892  |   rmSync(`${dir}\\a`)
  893  |   file(`${dir}\\a`, 'plik w miejscu folderu')
  894  |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  895  |   rmSync(`${dir}\\a`)
  896  |   mkdirSync(`${dir}\\a`)
  897  |   ps(`icacls '${dir}\\a' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null`)
  898  |   expect((await restore(r!.id!))[0]).toMatchObject({ code: 'zmienione' })
  899  |   expect(readdirSync(target)).toEqual([])
  900  |   expect(readdirSync(`${dir}\\a`)).toEqual([])
  901  |   expect(await list()).toHaveLength(1)
  902  |   rmSync(`${dir}\\a`, { recursive: true })
  903  |   renameSync(`${dir}\\b`, `${dir}\\a`)
  904  |   expect((await restore(r!.id!))[0]!.path).toBe(path)
  905  | })
  906  | 
  907  | // ------------------------------------------------------------------ removing for good
  908  | 
  909  | test('trwałe usunięcie: tylko z biletu, tylko to, co w nim jest, dowiązanie jako dowiązanie', async () => {
  910  |   const dir = fresh('Usuwanie')
  911  |   const target = fresh('Cel')
  912  |   file(`${target}\\cenne.txt`, 'cenne')
  913  |   mkdirSync(`${dir}\\Folder\\Głębiej`, { recursive: true })
  914  |   file(`${dir}\\Folder\\a`, 9000)
  915  |   file(`${dir}\\Folder\\Głębiej\\kropka.`, 9000)
  916  |   file(`${dir}\\Folder\\tylko do odczytu`)
  917  |   run('attrib.exe', ['+R', `${dir}\\Folder\\tylko do odczytu`])
  918  |   run(TOOL, ['half', `${dir}\\Folder`])
  919  |   symlinkSync(target, `${dir}\\Folder\\junction`, 'junction')
  920  |   symlinkSync(`${target}\\cenne.txt`, `${dir}\\Folder\\symlink`, 'file')
  921  |   linkSync(`${dir}\\Folder\\a`, `${dir}\\druga nazwa a`)
  922  |   const secret = file(`${dir}\\Folder\\Głębiej\\zamknięty`, 9000)
  923  |   ps(`icacls '${secret}' /inheritance:r /grant '*${owner.sid}:R' | Out-Null; icacls '${secret}' /setowner '*${owner.sid}' | Out-Null`)
  924  |   const [a, b, stays] = await put(`${dir}\\Folder`, file(`${dir}\\plik.txt`, 20_000), file(`${dir}\\zostaje.txt`, 'zostaje'))
  925  |   const items = await list()
  926  |   const t = await ticket(a!.id!, b!.id!)
  927  |   const sum = items.filter((i) => i.id !== stays!.id).reduce((s, i) => ({ files: s.files + i.files, bytes: s.bytes + i.bytes }), { files: 0, bytes: 0 })
  928  |   expect(t).toMatchObject({ ...sum, paths: [`${dir}\\Folder`, `${dir}\\plik.txt`] })
  929  |   expect(t.summary).toBe(`Usuń trwale: ${sum.files}\u00a0plików, ${(sum.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB`)
  930  |   expect(purge(t)).toBe(0)
  931  |   const result = JSON.parse(readFileSync(`${TEST.data}\\tickets\\${t.ticketId}.result`, 'utf8')) as { items: { ok: boolean }[] }
  932  |   expect(result.items.map((i) => i.ok)).toEqual([true, true])
  933  |   expect(held()).toEqual([stays!.id])
  934  |   expect(readdirSync(target)).toEqual(['cenne.txt'])
  935  |   expect(statSync(`${dir}\\druga nazwa a`)).toMatchObject({ size: 9000, nlink: 1 })
  936  |   expect((await journal(3)).map((e) => [e.what, e.path, e.ok, e.undo])).toEqual([['usuniecie', `${dir}\\plik.txt`, true, null], ['usuniecie', `${dir}\\Folder`, true, null], ['przeniesienie', `${dir}\\zostaje.txt`, true, { kind: 'kwarantanna', id: stays!.id }]])
  937  |   // Through the agent and the consent of Windows, with the description the service made.
  938  |   const agent = Agent.open('helper-test')
  939  |   const last = await ticket(stays!.id!)
  940  |   expect(await agent.ask('admin.run', { ticketId: last.ticketId, summary: last.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  941  |   await agent.close()
  942  |   expect(await list()).toEqual([])
  943  | })
  944  | 
  945  | test('agent mówi zdaniem i kodem, dlaczego kwarantanna albo pomocnik zostały', async () => {
  946  |   const dir = fresh('Kody')
  947  |   mkdirSync(`${dir}\\Folder`)
  948  |   for (const n of ['a', 'b']) file(`${dir}\\Folder\\${n}`, n)
  949  |   const [r] = await put(`${dir}\\Folder`)
  950  |   const agent = Agent.open('helper-test')
  951  |   const consent = async (t: TicketLine): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)
  952  |   const holding = async (path: string, work: () => Promise<void>): Promise<void> => {
  953  |     const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${path}', 'OpenOrCreate', 'Read', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  954  |     await new Promise((go) => hold.stdout!.once('data', go))
  955  |     try { await work() } finally {
  956  |       hold.kill()
  957  |       await new Promise((go) => hold.once('exit', go))
  958  |     }
  959  |   }
  960  |   try {
  961  |     const t = await ticket(r!.id!)
  962  |     const more = file(`${itemOf(r!.id!)}\\dodany`, 'x')
> 963  |     expect(await consent(t)).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringMatching(/zmieniła się od przygotowania operacji\. Nic nie zostało usunięte/) })
       |                              ^ Error: expect(received).toMatchObject(expected)
  964  |     rmSync(more)
  965  |     const second = await ticket(r!.id!)
  966  |     await holding(`${TEST.data}\\journal\\quarantine.lock`, async () => {
  967  |       expect(await consent(second)).toMatchObject({ ok: false, code: 'zajete', error: expect.stringMatching(/Trwa inna operacja na kwarantannie/) })
  968  |     })
  969  |     expect(await agent.ask('helper.remove', {}, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/W kwarantannie coś leży/) })
  970  |     expect(readdirSync(itemOf(r!.id!)).sort()).toEqual(['a', 'b'])
  971  |     await ready()
  972  |     const last = await ticket(r!.id!)
  973  |     await holding(`${itemOf(r!.id!)}\\b`, async () => {
  974  |       expect(await consent(last)).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/Części rzeczy nie udało się usunąć/) })
  975  |     })
  976  |     await back(r!.id!)
  977  |     expect(readdirSync(`${dir}\\Folder`)).toEqual(['b'])
  978  |   } finally {
  979  |     await agent.close()
  980  |   }
  981  | })
  982  | 
  983  | test('bilet: podmieniony, użyty dwa razy, przeterminowany, obcy albo z innymi liczbami niczego nie usuwa', async () => {
  984  |   const dir = fresh('Bilety')
  985  |   mkdirSync(`${dir}\\Folder`)
  986  |   file(`${dir}\\Folder\\a`)
  987  |   const [a, b] = await put(`${dir}\\Folder`, file(`${dir}\\inny.txt`, 90_000))
  988  |   const path = (id: string): string => `${TEST.data}\\tickets\\${id}.json`
  989  |   const whole = async (why: string): Promise<void> => {
  990  |     expect(existsSync(`${itemOf(a!.id!)}\\a`) && existsSync(itemOf(b!.id!)), why).toBe(true)
  991  |   }
  992  |   const mine = await ticket(a!.id!)
  993  |   const other = await ticket(b!.id!)
  994  |   // The numbers of one, the ticket of the other.
  995  |   expect(purge({ ...other, files: mine.files, bytes: mine.bytes })).toBe(32)
  996  |   await whole('cudze liczby')
  997  |   expect(purge(other)).toBe(30)
  998  |   await whole('drugi raz')
  999  |   const late = await ticket(a!.id!)
  1000 |   writeFileSync(path(late.ticketId), readFileSync(path(late.ticketId), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  1001 |   expect(purge(late)).toBe(31)
  1002 |   await whole('przeterminowany')
  1003 |   // Written by an administrator, not by the service.
  1004 |   const forged = 'e'.repeat(32)
  1005 |   writeFileSync(path(forged), readFileSync(path(mine.ticketId), 'utf8').replaceAll(mine.ticketId, forged))
  1006 |   expect(purge({ ...mine, ticketId: forged })).toBe(34)
  1007 |   await whole('obcy')
  1008 |   // The content of the ticket changed: another thing, another disk, numbers that are not on the disk, a path in place of a number.
  1009 |   for (const [from, to, code] of [[a!.id!, b!.id!, 50], ['"letter":"T"', '"letter":"C"', 50], [`"files":${mine.files}`, '"files":7', 50], [a!.id!, `..\\\\..\\\\Bilety`.padEnd(32, 'x'), 34]] as [string, string, number][]) {
  1010 |     const t = await ticket(a!.id!)
  1011 |     writeFileSync(path(t.ticketId), readFileSync(path(t.ticketId), 'utf8').replaceAll(from, to))
  1012 |     expect(purge(to.includes('files') ? { ...t, files: 7 } : t), to).toBe(code)
  1013 |     await whole(to)
  1014 |   }
  1015 |   // Something came to the thing after the ticket, or before it.
  1016 |   const t = await ticket(a!.id!)
  1017 |   file(`${itemOf(a!.id!)}\\nowy`)
  1018 |   expect(purge(t)).toBe(50)
  1019 |   await whole('nowy plik po bilecie')
  1020 |   expect(await pipe.ask('q.ticket', { ids: [a!.id!] })).toMatchObject({ ok: false, code: 'zmienione' })
  1021 |   rmSync(`${itemOf(a!.id!)}\\nowy`)
  1022 |   for (const args of [['purge'], ['purge', '--ticket', mine.ticketId], ['purge', '--ticket', mine.ticketId, '--files', '-1', '--bytes', '0'], ['purge', '--ticket', '..\\config', '--files', '1', '--bytes', '1'], ['purge', '--ticket', mine.ticketId, '--files', '1', '--bytes', '1', 'x']]) expect(run(ADMIN, args).code, args.join(' ')).toBe(11)
  1023 |   // „mine” is still good: nothing of the above was it.
  1024 |   expect(purge(mine)).toBe(0)
  1025 |   expect(existsSync(itemOf(b!.id!))).toBe(true)
  1026 |   await back(b!.id!)
  1027 | })
  1028 | 
  1029 | test('plik, którego nie da się usunąć, zostaje w kwarantannie i można go przywrócić albo dokończyć', async () => {
  1030 |   const dir = fresh('Zajete')
  1031 |   mkdirSync(`${dir}\\Folder`)
  1032 |   for (const n of ['a', 'b', 'c']) file(`${dir}\\Folder\\${n}`, n)
  1033 |   const [r] = await put(`${dir}\\Folder`)
  1034 |   const t = await ticket(r!.id!)
  1035 |   // Without the consent for others to delete it: FileShare.Read.
  1036 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(r!.id!)}\\b', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  1037 |   await new Promise((go) => hold.stdout!.once('data', go))
  1038 |   expect(purge(t)).toBe(51)
  1039 |   hold.kill()
  1040 |   await new Promise((go) => hold.once('exit', go))
  1041 |   expect(readdirSync(itemOf(r!.id!))).toEqual(['b'])
  1042 |   expect(await list()).toMatchObject([{ id: r!.id, files: 1, partial: true }])
  1043 |   expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', ok: false })
  1044 |   expect(purge(await ticket(r!.id!))).toBe(0)
  1045 |   expect(await list()).toEqual([])
  1046 | })
  1047 | 
  1048 | // ------------------------------------------------------------------ the whole list, and what is missing from it
  1049 | 
  1050 | test('lista dłuższa niż strona: stała kolejność, a zmiana między stronami zmienia znacznik listy', async () => {
  1051 |   const dir = fresh('Strony')
  1052 |   const paths = Array.from({ length: 450 }, (_, i) => file(`${dir}\\plik ${i}`, `${i}`))
  1053 |   const measured: Measured[] = []
  1054 |   for (let i = 0; i < paths.length; i += 200) measured.push(...(await measure(...paths.slice(i, i + 200))))
  1055 |   const from = Date.now()
  1056 |   // A long reason, so that a page is short.
  1057 |   const moved = (await good('q.put', { items: measured.map(wish), reason: 'x'.repeat(1000), keep: [] })).results as PutResult[]
  1058 |   expect(moved.filter((r) => !r.id)).toEqual([])
  1059 |   const between = Date.now()
  1060 |   const pages: Page[] = []
  1061 |   for (let got = 0; got < paths.length; got += pages.at(-1)!.items.length) {
  1062 |     pages.push(await page(got))
  1063 |     expect(pages.at(-1)!.items.length).toBeGreaterThan(0)
```