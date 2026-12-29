# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: plik tylko do odczytu, który ma drugą nazwę poza rzeczą, zostaje pod nią tylko do odczytu
- Location: tests\windows\siec.spec.ts:699:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

@@ -1,7 +1,7 @@
  Object {
-   "files": 1,
+   "files": 0,
    "ok": true,
    "results": Array [
      Object {
        "id": "siec-6d2c87421fd74f0fbf9424c61174e520",
      },
```

# Test source

```ts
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
  680 |   expect(kept, JSON.stringify(kept)).toMatchObject({ ok: true, files: 3, results: [{ id, code: 'czesciowo', error: expect.stringMatching(/^Serwer nie pozwala zmienić nazwy folderu „rok”/) }] })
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
  702 |   ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly = $true`)
  703 |   const [id] = (await put('N:\\rzecz')) as [string]
  704 |   // As with Samba, which knows only the older way to remove a file.
  705 |   point({ fail: 'net.delete.now', times: 9999 })
> 706 |   expect(await purge(await allowed(id), id)).toMatchObject({ ok: true, files: 1, results: [{ id }] })
      |                                              ^ Error: expect(received).toMatchObject(expected)
  707 |   expect(existsSync(HOLD)).toBe(false)
  708 |   expect(ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly`)).toBe('True')
  709 |   ps(`(Get-Item '${DISK}\\druga.txt').IsReadOnly = $false`)
  710 | })
  711 | 
  712 | test('sieć: otwarty plik zostaje po zgodzie w kwarantannie, a reszta znika', async () => {
  713 |   lay(FILM)
  714 |   // A clock that was wrong once: the date of what stays says nothing about when the removal began.
  715 |   utimesSync(`${DISK}\\Filmy\\urlop.mkv`, new Date('2035-01-01'), new Date('2035-01-01'))
  716 |   const [film] = (await put('N:\\Filmy')) as [string]
  717 |   const ticketId = await allowed(film)
  718 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(film)}\\item\\urlop.mkv', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  719 |   await new Promise((r) => hold.stdout!.once('data', r))
  720 |   const r = await purge(ticketId, film)
  721 |   hold.kill()
  722 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 3, results: [{ id: film, code: 'czesciowo', error: expect.stringContaining('otwarte') }] })
  723 |   expect(await list()).toMatchObject([{ id: film, partial: true, files: 1, path: 'N:\\Filmy' }])
  724 |   await sleep(500)
  725 |   expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 1, results: [{ id: film }] })
  726 |   expect(existsSync(HOLD)).toBe(false)
  727 | })
  728 | 
  729 | test('sieć: pełny dysk nie zatrzymuje usuwania, a zgoda nie przepada, zanim cokolwiek się zacznie', async () => {
  730 |   lay({ ...FILM, 'drugi.txt': 'y' })
  731 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  732 |   const whole = tree(HOLD)
  733 |   const ticketId = await allowed(film, second)
  734 |   // Not even an empty file fits, and the description cannot get another name because somebody reads it.
  735 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held(second)}\\meta.json', 'Open', 'Read', 'Read'); 'mam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  736 |   await new Promise((r) => hold.stdout!.once('data', r))
  737 |   point({ fail: 'net.purge.mark', times: 9 })
  738 |   const no = await purge(ticketId, film, second)
  739 |   expect(no, JSON.stringify(no)).toMatchObject({ ok: true, files: 0, results: [{ code: 'blad', error: expect.stringContaining('jest pełny') }, { code: 'blad', error: expect.stringContaining('nic nie zostało usunięte') }] })
  740 |   expect(tree(HOLD)).toEqual(whole)
  741 |   hold.kill()
  742 |   await sleep(500)
  743 |   // The same consent, and the description says by its name that the removal has begun.
  744 |   point({ fail: 'net.purge.mark', times: 9, pause: 'net.purge.begun', ms: 1500 })
  745 |   const asked = purge(ticketId, film, second)
  746 |   while (!existsSync(`${POINT}.here`)) await sleep(20)
  747 |   expect(readdirSync(held(film)).sort()).toEqual(['item', 'meta-purge.json'])
  748 |   const r = await asked
  749 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 5, results: [{ id: film }, { id: second }] })
  750 |   expect(r.results.filter((x) => x.code)).toEqual([])
  751 |   expect(existsSync(HOLD)).toBe(false)
  752 | })
  753 | 
  754 | test('sieć: liczby w pytaniu są z dysku, a nie z opisu, a własny Kosz serwera jest powiedziany', async () => {
  755 |   lay({ ...FILM, 'drugi.txt': 'y' })
  756 |   const [film, second] = (await put('N:\\Filmy', 'N:\\drugi.txt')) as [string, string]
  757 |   const [item] = (await list()).filter((i) => i.id === film)
  758 |   const metaOf = `${held(film)}\\meta.json`
  759 |   writeFileSync(metaOf, readFileSync(metaOf, 'utf8').replace(/"files":\d+,"bytes":\d+/, '"files":1,"bytes":4096'))
  760 |   expect((await list()).find((i) => i.id === film)).toMatchObject({ files: 1, bytes: 4096 })
  761 |   const w = await weigh(film)
  762 |   expect(w).toMatchObject({ files: item!.files, bytes: item!.bytes })
  763 |   expect(w).not.toHaveProperty('note')
  764 |   // The window sees the difference and asks again, and by then the list says the same.
  765 |   expect((await list()).find((i) => i.id === film)).toMatchObject({ files: item!.files, bytes: item!.bytes })
  766 |   mkdirSync(`${DISK}\\#recycle`)
  767 |   const said = { note: expect.stringMatching(/^Serwer dysku N: ma własny Kosz \(„#recycle”\)\./) }
  768 |   expect(await weigh(film)).toMatchObject(said)
  769 |   expect(await purge(await allowed(film), film)).toMatchObject({ ok: true, files: 4, ...said })
  770 |   // A share that is a whole disk of Windows has a folder of this name, but nothing removed from another computer gets there.
  771 |   rmSync(`${DISK}\\#recycle`, { recursive: true })
  772 |   mkdirSync(`${DISK}\\$Recycle.Bin`)
  773 |   expect(await weigh(second)).not.toHaveProperty('note')
  774 | })
  775 | 
  776 | // ------------------------------------------------------------------ S.3
  777 | 
  778 | test('sieć: cudze i nieczytelne rzeczy to zdanie, a nie pozycja, i nic ich nie rusza', async () => {
  779 |   lay({ 'moje.txt': 'm', 'cudze.txt': 'c', 'zepsute.txt': 'z', 'bez opisu.txt': 'b', 'dowiązanie.txt': 'd' })
  780 |   const [mine, other, broken, bare, link] = (await put('N:\\moje.txt', 'N:\\cudze.txt', 'N:\\zepsute.txt', 'N:\\bez opisu.txt', 'N:\\dowiązanie.txt')) as [string, string, string, string, string]
  781 |   const metaOf = (id: string): string => `${held(id)}\\meta.json`
  782 |   writeFileSync(metaOf(other), readFileSync(metaOf(other), 'utf8').replace(me, owner.sid))
  783 |   writeFileSync(metaOf(broken), readFileSync(metaOf(broken), 'utf8').replace('"rel":"zepsute.txt"', '"rel":"..\\\\..\\\\Windows"'))
  784 |   rmSync(metaOf(bare))
  785 |   rmSync(`${held(link)}\\item`)
  786 |   symlinkSync(`${ROOT}\\cudze`, `${held(link)}\\item`, 'junction')
  787 |   mkdirSync(`${HOLD}\\nie nasze`)
  788 |   mkdirSync(`${HOLD}\\@eaDir`)
  789 |   const before = tree(HOLD)
  790 |   const p = await page()
  791 |   expect(p.items.map((i) => i.id)).toEqual([mine])
  792 |   expect(p.total).toBe(1)
  793 |   const words = p.gaps.join('\n')
  794 |   expect(p.gaps, words).toHaveLength(5)
  795 |   expect(words).toContain(`W „N:\\${FOLDER}” leży 1 rzecz z innego konta.`)
  796 |   expect(new Set(p.gapsOf.map((g) => g.share))).toEqual(new Set([SHARE]))
  797 |   // Of these two nobody has to think that something of this account may be missing.
  798 |   expect(p.gapsOf.filter((g) => g.others).map((g) => g.text)).toEqual([expect.stringContaining('z innego konta'), expect.stringContaining('leży coś, czego program tam nie położył')])
  799 |   for (const id of [broken, bare, link]) expect(words).toContain(`„N:\\${FOLDER}\\${id.slice(5)}”`)
  800 |   for (const id of [other, broken, bare, link]) {
  801 |     expect(await restore(id), id).toMatchObject([{ id, code: expect.stringMatching(/^(brak|odmowa)$/) }])
  802 |     expect(await agent.ask('net.weigh', { ids: [id] }), id).toMatchObject({ ok: false, code: expect.stringMatching(/^(brak|odmowa)$/) })
  803 |   }
  804 |   expect(tree(HOLD)).toEqual(before)
  805 |   expect(await restore(mine)).toMatchObject([{ path: 'N:\\moje.txt' }])
  806 | })
```