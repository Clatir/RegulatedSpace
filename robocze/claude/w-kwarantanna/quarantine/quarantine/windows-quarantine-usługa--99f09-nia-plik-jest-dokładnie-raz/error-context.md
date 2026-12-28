# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz
- Location: tests\windows\quarantine.spec.ts:824:1

# Error details

```
Error: ENOENT: no such file or directory, scandir 'T:\$RegulatedSpace.Quarantine Test'
```

# Test source

```ts
  712 | })
  713 | 
  714 | test('bilet: podmieniony, użyty dwa razy, przeterminowany, obcy albo z innymi liczbami niczego nie usuwa', async () => {
  715 |   const dir = fresh('Bilety')
  716 |   mkdirSync(`${dir}\\Folder`)
  717 |   file(`${dir}\\Folder\\a`)
  718 |   const [a, b] = await put(`${dir}\\Folder`, file(`${dir}\\inny.txt`, 90_000))
  719 |   const path = (id: string): string => `${TEST.data}\\tickets\\${id}.json`
  720 |   const whole = async (why: string): Promise<void> => {
  721 |     expect(existsSync(`${itemOf(a!.id!)}\\a`) && existsSync(itemOf(b!.id!)), why).toBe(true)
  722 |   }
  723 |   const mine = await ticket(a!.id!)
  724 |   const other = await ticket(b!.id!)
  725 |   // The numbers of one, the ticket of the other.
  726 |   expect(purge({ ...other, files: mine.files, bytes: mine.bytes })).toBe(32)
  727 |   await whole('cudze liczby')
  728 |   expect(purge(other)).toBe(30)
  729 |   await whole('drugi raz')
  730 |   const late = await ticket(a!.id!)
  731 |   writeFileSync(path(late.ticketId), readFileSync(path(late.ticketId), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  732 |   expect(purge(late)).toBe(31)
  733 |   await whole('przeterminowany')
  734 |   // Written by an administrator, not by the service.
  735 |   const forged = 'e'.repeat(32)
  736 |   writeFileSync(path(forged), readFileSync(path(mine.ticketId), 'utf8').replaceAll(mine.ticketId, forged))
  737 |   expect(purge({ ...mine, ticketId: forged })).toBe(34)
  738 |   await whole('obcy')
  739 |   // The content of the ticket changed: another thing, another disk, numbers that are not on the disk, a path in place of a number.
  740 |   for (const [from, to, code] of [[a!.id!, b!.id!, 50], ['"letter":"T"', '"letter":"C"', 50], [`"files":${mine.files}`, '"files":7', 50], [a!.id!, `..\\\\..\\\\Bilety`.padEnd(32, 'x'), 34]] as [string, string, number][]) {
  741 |     const t = await ticket(a!.id!)
  742 |     writeFileSync(path(t.ticketId), readFileSync(path(t.ticketId), 'utf8').replaceAll(from, to))
  743 |     expect(purge(to.includes('files') ? { ...t, files: 7 } : t), to).toBe(code)
  744 |     await whole(to)
  745 |   }
  746 |   // Something came to the thing after the ticket, or before it.
  747 |   const t = await ticket(a!.id!)
  748 |   file(`${itemOf(a!.id!)}\\nowy`)
  749 |   expect(purge(t)).toBe(50)
  750 |   await whole('nowy plik po bilecie')
  751 |   expect(await pipe.ask('q.ticket', { ids: [a!.id!] })).toMatchObject({ ok: false, code: 'zmienione' })
  752 |   rmSync(`${itemOf(a!.id!)}\\nowy`)
  753 |   for (const args of [['purge'], ['purge', '--ticket', mine.ticketId], ['purge', '--ticket', mine.ticketId, '--files', '-1', '--bytes', '0'], ['purge', '--ticket', '..\\config', '--files', '1', '--bytes', '1'], ['purge', '--ticket', mine.ticketId, '--files', '1', '--bytes', '1', 'x']]) expect(run(ADMIN, args).code, args.join(' ')).toBe(11)
  754 |   // „mine” is still good: nothing of the above was it.
  755 |   expect(purge(mine)).toBe(0)
  756 |   expect(existsSync(itemOf(b!.id!))).toBe(true)
  757 |   await restore(b!.id!)
  758 | })
  759 | 
  760 | test('plik, którego nie da się usunąć, zostaje w kwarantannie i można go przywrócić albo dokończyć', async () => {
  761 |   const dir = fresh('Zajete')
  762 |   mkdirSync(`${dir}\\Folder`)
  763 |   for (const n of ['a', 'b', 'c']) file(`${dir}\\Folder\\${n}`, n)
  764 |   const [r] = await put(`${dir}\\Folder`)
  765 |   const t = await ticket(r!.id!)
  766 |   // Without the consent for others to delete it: FileShare.Read.
  767 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(r!.id!)}\\b', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  768 |   await new Promise((go) => hold.stdout!.once('data', go))
  769 |   expect(purge(t)).toBe(51)
  770 |   hold.kill()
  771 |   await new Promise((go) => hold.once('exit', go))
  772 |   expect(readdirSync(itemOf(r!.id!))).toEqual(['b'])
  773 |   expect(await list()).toMatchObject([{ id: r!.id, files: 1, partial: true }])
  774 |   expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', ok: false })
  775 |   expect(purge(await ticket(r!.id!))).toBe(0)
  776 |   expect(await list()).toEqual([])
  777 | })
  778 | 
  779 | // ------------------------------------------------------------------ cut off
  780 | 
  781 | /** The things of one try: each file has a text nobody else has. */
  782 | interface Victims {
  783 |   dir: string
  784 |   paths: string[]
  785 |   texts: string[]
  786 | }
  787 | function victims(name: string, folders: number, files: number, mark: string): Victims {
  788 |   const dir = fresh(name)
  789 |   const v: Victims = { dir, paths: [], texts: [] }
  790 |   for (let i = 0; i < folders; i++) {
  791 |     const path = `${dir}\\f${i}`
  792 |     v.paths.push(path)
  793 |     // Every third one is a single file.
  794 |     if (i % 3 === 2) {
  795 |       v.texts.push(`${mark}-${i}`)
  796 |       writeFileSync(path, v.texts.at(-1)!)
  797 |       continue
  798 |     }
  799 |     mkdirSync(`${path}\\w`, { recursive: true })
  800 |     for (let k = 0; k < files; k++) {
  801 |       v.texts.push(`${mark}-${i}-${k}`)
  802 |       writeFileSync(`${path}\\${k % 2 ? 'w\\' : ''}p${k}`, v.texts.at(-1)!)
  803 |     }
  804 |   }
  805 |   return v
  806 | }
  807 | function textsBelow(path: string): string[] {
  808 |   if (!existsSync(path)) return []
  809 |   if (!statSync(path).isDirectory()) return [readFileSync(path, 'utf8')]
  810 |   return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
  811 | }
> 812 | const textsKept = (): string[] => readdirSync(HOLD).flatMap((id) => textsBelow(itemOf(id)))
      |                                   ^ Error: ENOENT: no such file or directory, scandir 'T:\$RegulatedSpace.Quarantine Test'
  813 | /** Every file is there exactly once, in its place or in the quarantine. */
  814 | function once(v: Victims, why: string): void {
  815 |   expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
  816 | }
  817 | 
  818 | async function killService(): Promise<void> {
  819 |   const { pid } = service(TEST)
  820 |   run('taskkill.exe', ['/F', '/PID', String(pid)])
  821 |   await pipe.gone()
  822 | }
  823 | 
  824 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  825 |   test.setTimeout(20 * 60_000)
  826 |   let points = 0
  827 |   for (const what of ['q.put', 'q.restore'] as const) {
  828 |     for (let n = 1; ; n++) {
  829 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  830 |       const items = (await measure(...v.paths)).map(wish)
  831 |       const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  832 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  833 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  834 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  835 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  836 |       await ready()
  837 |       const kept = await list()
  838 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  839 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  840 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  841 |       expect(readdirSync(HOLD), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  842 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  843 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  844 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  845 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  846 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  847 |       if (r) break
  848 |       points++
  849 |     }
  850 |   }
  851 |   say(`przerwania w punktach: ${points}`)
  852 |   expect(points).toBeGreaterThanOrEqual(12)
  853 | })
  854 | 
  855 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  856 |   test.setTimeout(20 * 60_000)
  857 |   let points = 0
  858 |   for (let n = 1; ; n++) {
  859 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  860 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  861 |     const moved = await put(...v.paths, ...beside.paths)
  862 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  863 |     const t = await ticket(...ids)
  864 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  865 |     const code = purge(t)
  866 |     rmSync(POINT)
  867 |     const kept = await list()
  868 |     const texts = textsKept()
  869 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  870 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  871 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  872 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  873 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  874 |     expect(readdirSync(HOLD).length, `punkt ${n}`).toBe(kept.length)
  875 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  876 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  877 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  878 |     const rest = await list()
  879 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  880 |     await restore(...rest.map((i) => i.id))
  881 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  882 |     if (code === 0) break
  883 |     points++
  884 |   }
  885 |   say(`przerwania usuwania w punktach: ${points}`)
  886 |   expect(points).toBeGreaterThanOrEqual(10)
  887 | })
  888 | 
  889 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  890 |   test.setTimeout(30 * 60_000)
  891 |   const random = chance(SEED)
  892 |   let cut = 0
  893 |   let half = 0
  894 |   let took = { 'q.put': 1500, 'q.restore': 1500 }
  895 |   for (let n = 0; n < 60; n++) {
  896 |     const what = n % 2 ? 'q.restore' : 'q.put'
  897 |     const v = victims('Losowe', 24, 3, `los${n}`)
  898 |     const items = (await measure(...v.paths)).map(wish)
  899 |     const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  900 |     const from = Date.now()
  901 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  902 |     // The first two only measure the time.
  903 |     const delay = n < 2 ? -1 : Math.floor(random() * took[what] * 1.05)
  904 |     if (delay >= 0) {
  905 |       await sleep(delay)
  906 |       await killService()
  907 |     }
  908 |     const ms = await answer
  909 |     if (delay < 0) took = { ...took, [what]: ms }
  910 |     else if (!ms) cut++
  911 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  912 |     await ready()
```