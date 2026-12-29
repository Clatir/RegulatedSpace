# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: folder, który nie daje się nazwać inaczej, zostaje, a imię, które nie wróciło, zatrzymuje usuwanie
- Location: tests\windows\siec.spec.ts:671:1

# Error details

```
Error: {"re":5,"ok":true,"files":4,"bytes":32,"results":[{"id":"siec-e7050753f6234392b08836b069ea0a0a","code":"czesciowo","error":"To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („rok\\maj\\c.txt”)"}]}

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 2

  Object {
-   "files": 3,
+   "files": 4,
    "ok": true,
    "results": Array [
      Object {
        "code": "czesciowo",
-       "error": StringMatching /^Serwer nie pozwala zmienić nazwy folderu „rok”/,
+       "error": "To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („rok\\maj\\c.txt”)",
        "id": "siec-e7050753f6234392b08836b069ea0a0a",
      },
    ],
  }
```

# Test source

```ts
  580 |   const old = await allowed(film)
  581 |   aged(old)
  582 |   await stays('zgoda sprzed 11 minut', 'odmowa', old, film)
  583 |   // A consent for the quarantine of this computer is none for the network, and the other way round.
  584 |   expect(await agent.service('q.restore', { ticketId: await allowed(film) })).toMatchObject({ ok: false })
  585 |   expect(await pipe.ask('net.consent', { ticketId: await allowed(film), proof: '0'.repeat(64) })).toMatchObject({ ok: false, code: 'zmienione' })
  586 |   for (const args of [{}, { ticketId: 'x', proof: w.proof }, { ticketId: '0'.repeat(32), proof: 'x' }]) expect(await pipe.ask('net.consent', args)).toMatchObject({ ok: false, code: 'argument' })
  587 |   for (const args of [{}, { ...w, count: 0 }, { ...w, count: 1, files: -1 }, { ...w, count: 1, proof: 'x' }]) expect(await pipe.ask('net.ticket', args as unknown as Record<string, unknown>)).toMatchObject({ ok: false, code: 'argument' })
  588 | 
  589 |   const r = await purge(await allowed(film), film)
  590 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 4, bytes: w.bytes, results: [{ id: film }] })
  591 |   expect((await list()).map((i) => i.id)).toEqual([second])
  592 |   expect(readdirSync(HOLD)).toEqual([second.slice(5)])
  593 | })
  594 | 
  595 | test('sieć: rzecz zmieniona po zgodzie zostaje', async () => {
  596 |   lay({ ...FILM, 'drugi.txt': 'y' })
  597 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  598 |   const inside = `${held(film)}\\item\\napisy`
  599 |   for (const [what, change, undo] of [
  600 |     ['nowy plik', () => writeFileSync(`${inside}\\nowy.txt`, 'nowy'), () => rmSync(`${inside}\\nowy.txt`)],
  601 |     ['inna treść', () => appendFileSync(`${inside}\\urlop.txt`, '!'), () => undefined]
  602 |   ] as const) {
  603 |     const ticketId = await allowed(film, second)
  604 |     change()
  605 |     const whole = tree(HOLD)
  606 |     const r = await purge(ticketId, film, second)
  607 |     expect(r, `${what}: ${JSON.stringify(r)}`).toMatchObject({ ok: false, code: 'zmienione' })
  608 |     expect(tree(HOLD), what).toEqual(whole)
  609 |     undo()
  610 |   }
  611 |   // Nobody can tell what it is now, so it is not weighed either; the way back is open.
  612 |   expect(await agent.ask('net.weigh', { ids: [film] })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringContaining('N:\\Filmy') })
  613 |   expect(await restore(film)).toEqual([{ id: film, path: 'N:\\Filmy' }])
  614 | 
  615 |   // At the last moment: after the agent has weighed it once more and Windows' word is used up.
  616 |   lay({ 'a\\1.txt': '1', 'a\\2.txt': '2', 'a\\3.txt': '3' })
  617 |   const [a] = (await put('N:\\a')) as [string]
  618 |   const ticketId = await allowed(a, second)
  619 |   point({ pause: 'net.purge.begun', ms: 4000 })
  620 |   const asked = purge(ticketId, a, second)
  621 |   while (!existsSync(`${POINT}.here`)) await sleep(50)
  622 |   writeFileSync(`${held(a)}\\item\\2.txt`, 'zmienione w ostatniej chwili')
  623 |   writeFileSync(`${held(a)}\\item\\4.txt`, 'nowy')
  624 |   const r = await asked
  625 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: `siec-${a.slice(5)}`, code: 'czesciowo', error: expect.any(String) }, { id: second }] })
  626 |   expect(Object.keys(tree(`${held(a)}\\item`))).toEqual(['2.txt', '4.txt'])
  627 |   expect(await list()).toMatchObject([{ id: a, partial: true, files: 2 }])
  628 |   // What came after the removal began is not a rest of it.
  629 |   expect(await agent.ask('net.weigh', { ids: [a] })).toMatchObject({ ok: false, code: 'zmienione' })
  630 |   expect(await restore(a)).toEqual([{ id: a, path: 'N:\\a' }])
  631 | })
  632 | 
  633 | /** As if the server were another one than Windows, which marks nothing that leads elsewhere. */
  634 | const OTHER = { fail: 'net.disk.marks', times: 9999 }
  635 | const WORK = { 'Praca\\a.txt': 'a', 'Praca\\lato\\d.txt': 'd', 'Praca\\rok\\b.txt': 'b', 'Praca\\rok\\maj\\c.txt': 'c', 'Praca\\zima\\e.txt': 'e' }
  636 | /** A file that some program has open and lets nobody rename or remove; the answer closes it. */
  637 | async function open(path: string): Promise<() => Promise<void>> {
  638 |   const p = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${path}', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  639 |   await new Promise((r) => p.stdout!.once('data', r))
  640 |   return async () => {
  641 |     p.kill()
  642 |     await sleep(500)
  643 |   }
  644 | }
  645 | 
  646 | test('sieć: na serwerze innym niż Windows folder dostaje na chwilę inną nazwę, a po przerwaniu „Przywróć” oddaje mu właściwą', async () => {
  647 |   lay(WORK)
  648 |   mkdirSync(`${DISK}\\Praca\\pusty`)
  649 |   const whole = tree(DISK)
  650 |   const [whole1] = (await put('N:\\Praca')) as [string]
  651 |   point(OTHER)
  652 |   expect(await purge(await allowed(whole1), whole1)).toMatchObject({ ok: true, files: 5, results: [{ id: whole1 }] })
  653 |   expect(existsSync(HOLD)).toBe(false)
  654 | 
  655 |   // Cut off with the other name on it: first at one folder, then at the next.
  656 |   point(null)
  657 |   lay(WORK)
  658 |   mkdirSync(`${DISK}\\Praca\\pusty`)
  659 |   const [id] = (await put('N:\\Praca')) as [string]
  660 |   const ending = `~${id.slice(5, 13)}`
  661 |   const inside = (): string[] => Object.keys(tree(`${held(id)}\\item`))
  662 |   expect(await cut('net.purge.aside', 'net.purge', { ticketId: await allowed(id), ids: [id] }, OTHER)).toBe(false)
  663 |   expect(inside()).toContain(`lato${ending}\\d.txt`)
  664 |   expect(await page()).toMatchObject({ gaps: [], items: [{ id, files: 4, partial: true, path: 'N:\\Praca' }] })
  665 |   expect(await restore(id)).toEqual([{ id, path: 'N:\\Praca' }])
  666 |   const { 'Praca\\a.txt': _, ...rest } = whole
  667 |   expect(tree(DISK)).toEqual(rest)
  668 |   expect(existsSync(HOLD)).toBe(false)
  669 | })
  670 | 
  671 | test('sieć: folder, który nie daje się nazwać inaczej, zostaje, a imię, które nie wróciło, zatrzymuje usuwanie', async () => {
  672 |   lay(WORK)
  673 |   const [id] = (await put('N:\\Praca')) as [string]
  674 |   const inside = (): Record<string, string> => tree(`${held(id)}\\item`)
  675 |   // Something is open below; on such a server nobody can tell that from a place mounted there.
  676 |   const close = await open(`${held(id)}\\item\\rok\\maj\\c.txt`)
  677 |   point(OTHER)
  678 |   const kept = await purge(await allowed(id), id)
  679 |   await close()
> 680 |   expect(kept, JSON.stringify(kept)).toMatchObject({ ok: true, files: 3, results: [{ id, code: 'czesciowo', error: expect.stringMatching(/^Serwer nie pozwala zmienić nazwy folderu „rok”/) }] })
      |                                      ^ Error: {"re":5,"ok":true,"files":4,"bytes":32,"results":[{"id":"siec-e7050753f6234392b08836b069ea0a0a","code":"czesciowo","error":"To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz. („rok\\maj\\c.txt”)"}]}
  681 |   expect(inside()).toEqual({ rok: 'folder', 'rok\\b.txt': hash(Buffer.from('b')), 'rok\\maj': 'folder', 'rok\\maj\\c.txt': hash(Buffer.from('c')) })
  682 | 
  683 |   // Opened just when the folder has the other name.
  684 |   const ending = `~${id.slice(5, 13)}`
  685 |   const ticketId = await allowed(id)
  686 |   point({ ...OTHER, pause: 'net.purge.aside', ms: 6000 })
  687 |   const asked = purge(ticketId, id)
  688 |   while (!existsSync(`${POINT}.here`)) await sleep(20)
  689 |   const close2 = await open(`${held(id)}\\item\\rok${ending}\\b.txt`)
  690 |   const r = await asked
  691 |   point(null)
  692 |   await close2()
  693 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 0, results: [{ id, code: 'blad', error: expect.stringContaining(`nazywa się teraz „rok${ending}”`) }] })
  694 |   expect(Object.keys(inside())).toContain(`rok${ending}\\b.txt`)
  695 |   expect(await restore(id)).toEqual([{ id, path: 'N:\\Praca' }])
  696 |   expect(Object.keys(tree(DISK))).toEqual(['Praca', 'Praca\\rok', 'Praca\\rok\\b.txt', 'Praca\\rok\\maj', 'Praca\\rok\\maj\\c.txt'])
  697 | })
  698 | 
  699 | test('sieć: plik tylko do odczytu, który ma drugą nazwę poza rzeczą, zostaje pod nią tylko do odczytu', async () => {
  700 |   lay({ 'rzecz\\plik.txt': 'x' })
  701 |   linkSync(`${DISK}\\rzecz\\plik.txt`, `${DISK}\\druga.txt`)
  702 |   // By the name in the thing: the list of the other folder learns of it only when somebody opens the file there.
  703 |   ps(`(Get-Item '${DISK}\\rzecz\\plik.txt').IsReadOnly = $true`)
  704 |   const [id] = (await put('N:\\rzecz')) as [string]
  705 |   // As with Samba, which knows only the older way to remove a file.
  706 |   point({ fail: 'net.delete.now', times: 9999 })
  707 |   const r = await purge(await allowed(id), id)
  708 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 1, results: [{ id }] })
  709 |   expect(existsSync(HOLD)).toBe(false)
  710 |   expect(ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly`)).toBe('True')
  711 |   ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly = $false`)
  712 | })
  713 | 
  714 | test('sieć: otwarty plik zostaje po zgodzie w kwarantannie, a reszta znika', async () => {
  715 |   lay(FILM)
  716 |   // A clock that was wrong once: the date of what stays says nothing about when the removal began.
  717 |   utimesSync(`${DISK}\\Filmy\\urlop.mkv`, new Date('2035-01-01'), new Date('2035-01-01'))
  718 |   const [film] = (await put('N:\\Filmy')) as [string]
  719 |   const ticketId = await allowed(film)
  720 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(film)}\\item\\urlop.mkv', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  721 |   await new Promise((r) => hold.stdout!.once('data', r))
  722 |   const r = await purge(ticketId, film)
  723 |   hold.kill()
  724 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: film, code: 'czesciowo', error: expect.stringContaining('otwarte') }] })
  725 |   expect(await list()).toMatchObject([{ id: film, partial: true, files: 1, path: 'N:\\Filmy' }])
  726 |   await sleep(500)
  727 |   expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 1, results: [{ id: film }] })
  728 |   expect(existsSync(HOLD)).toBe(false)
  729 | })
  730 | 
  731 | test('sieć: pełny dysk nie zatrzymuje usuwania, a zgoda nie przepada, zanim cokolwiek się zacznie', async () => {
  732 |   lay({ ...FILM, 'drugi.txt': 'y' })
  733 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  734 |   const whole = tree(HOLD)
  735 |   const ticketId = await allowed(film, second)
  736 |   // Not even an empty file fits, and the description cannot get another name because somebody reads it.
  737 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(second)}\\meta.json', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  738 |   await new Promise((r) => hold.stdout!.once('data', r))
  739 |   point({ fail: 'net.purge.mark', times: 9 })
  740 |   const no = await purge(ticketId, film, second)
  741 |   expect(no, JSON.stringify(no)).toMatchObject({ ok: true, files: 0, results: [{ code: 'blad', error: expect.stringContaining('jest pełny') }, { code: 'blad', error: expect.stringContaining('nic nie zostało usunięte') }] })
  742 |   expect(tree(HOLD)).toEqual(whole)
  743 |   hold.kill()
  744 |   await sleep(500)
  745 |   // The same consent, and the description says by its name that the removal has begun.
  746 |   point({ fail: 'net.purge.mark', times: 9, pause: 'net.purge.begun', ms: 1500 })
  747 |   const asked = purge(ticketId, film, second)
  748 |   while (!existsSync(`${POINT}.here`)) await sleep(20)
  749 |   expect(readdirSync(held(film)).sort()).toEqual(['item', 'meta-purge.json'])
  750 |   const r = await asked
  751 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 5, results: [{ id: film }, { id: second }] })
  752 |   expect(r.results.filter((x) => x.code)).toEqual([])
  753 |   expect(existsSync(HOLD)).toBe(false)
  754 | })
  755 | 
  756 | test('sieć: liczby w pytaniu są z dysku, a nie z opisu, a własny Kosz serwera jest powiedziany', async () => {
  757 |   lay({ ...FILM, 'drugi.txt': 'y' })
  758 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  759 |   const [item] = (await list()).filter((i) => i.id === film)
  760 |   const metaOf = `${held(film)}\\meta.json`
  761 |   writeFileSync(metaOf, readFileSync(metaOf, 'utf8').replace(/"files":\d+,"bytes":\d+/, '"files":1,"bytes":4096'))
  762 |   expect((await list()).find((i) => i.id === film)).toMatchObject({ files: 1, bytes: 4096 })
  763 |   const w = await weigh(film)
  764 |   expect(w).toMatchObject({ files: item!.files, bytes: item!.bytes })
  765 |   expect(w).not.toHaveProperty('note')
  766 |   // The window sees the difference and asks again, and by then the list says the same.
  767 |   expect((await list()).find((i) => i.id === film)).toMatchObject({ files: item!.files, bytes: item!.bytes })
  768 |   mkdirSync(`${DISK}\\#recycle`)
  769 |   const said = { note: expect.stringMatching(/^Serwer dysku N: ma własny Kosz \(„#recycle”\)\./) }
  770 |   expect(await weigh(film)).toMatchObject(said)
  771 |   expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 4, ...said })
  772 |   // A share that is a whole disk of Windows has a folder of this name, but nothing removed from another computer gets there.
  773 |   rmSync(`${DISK}\\#recycle`, { recursive: true })
  774 |   mkdirSync(`${DISK}\\$Recycle.Bin`)
  775 |   expect(await weigh(second)).not.toHaveProperty('note')
  776 | })
  777 | 
  778 | // ------------------------------------------------------------------ S.3
  779 | 
  780 | test('sieć: cudze i nieczytelne rzeczy to zdanie, a nie pozycja, i nic ich nie rusza', async () => {
```