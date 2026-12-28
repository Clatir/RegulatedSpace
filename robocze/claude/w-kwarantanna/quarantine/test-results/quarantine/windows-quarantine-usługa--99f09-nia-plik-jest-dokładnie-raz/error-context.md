# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz
- Location: tests\windows\quarantine.spec.ts:844:1

# Error details

```
Error: q.put 5

expect(received).toEqual(expected) // deep equality

- Expected  - 3
+ Received  + 1

- Array [
-   "T:\\Punkty\\f0",
- ]
+ Array []
```

# Test source

```ts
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
  781 |   const dir = fresh('Zajete')
  782 |   mkdirSync(`${dir}\\Folder`)
  783 |   for (const n of ['a', 'b', 'c']) file(`${dir}\\Folder\\${n}`, n)
  784 |   const [r] = await put(`${dir}\\Folder`)
  785 |   const t = await ticket(r!.id!)
  786 |   // Without the consent for others to delete it: FileShare.Read.
  787 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(r!.id!)}\\b', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  788 |   await new Promise((go) => hold.stdout!.once('data', go))
  789 |   expect(purge(t)).toBe(51)
  790 |   hold.kill()
  791 |   await new Promise((go) => hold.once('exit', go))
  792 |   expect(readdirSync(itemOf(r!.id!))).toEqual(['b'])
  793 |   expect(await list()).toMatchObject([{ id: r!.id, files: 1, partial: true }])
  794 |   expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', ok: false })
  795 |   expect(purge(await ticket(r!.id!))).toBe(0)
  796 |   expect(await list()).toEqual([])
  797 | })
  798 | 
  799 | // ------------------------------------------------------------------ cut off
  800 | 
  801 | /** The things of one try: each file has a text nobody else has. */
  802 | interface Victims {
  803 |   dir: string
  804 |   paths: string[]
  805 |   texts: string[]
  806 | }
  807 | function victims(name: string, folders: number, files: number, mark: string): Victims {
  808 |   const dir = fresh(name)
  809 |   const v: Victims = { dir, paths: [], texts: [] }
  810 |   for (let i = 0; i < folders; i++) {
  811 |     const path = `${dir}\\f${i}`
  812 |     v.paths.push(path)
  813 |     // Every third one is a single file.
  814 |     if (i % 3 === 2) {
  815 |       v.texts.push(`${mark}-${i}`)
  816 |       writeFileSync(path, v.texts.at(-1)!)
  817 |       continue
  818 |     }
  819 |     mkdirSync(`${path}\\w`, { recursive: true })
  820 |     for (let k = 0; k < files; k++) {
  821 |       v.texts.push(`${mark}-${i}-${k}`)
  822 |       writeFileSync(`${path}\\${k % 2 ? 'w\\' : ''}p${k}`, v.texts.at(-1)!)
  823 |     }
  824 |   }
  825 |   return v
  826 | }
  827 | function textsBelow(path: string): string[] {
  828 |   if (!existsSync(path)) return []
  829 |   if (!statSync(path).isDirectory()) return [readFileSync(path, 'utf8')]
  830 |   return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
  831 | }
  832 | const textsKept = (): string[] => held().flatMap((id) => textsBelow(itemOf(id)))
  833 | /** Every file is there exactly once, in its place or in the quarantine. */
  834 | function once(v: Victims, why: string): void {
  835 |   expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
  836 | }
  837 | 
  838 | async function killService(): Promise<void> {
  839 |   const { pid } = service(TEST)
  840 |   run('taskkill.exe', ['/F', '/PID', String(pid)])
  841 |   await pipe.gone()
  842 | }
  843 | 
  844 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  845 |   test.setTimeout(20 * 60_000)
  846 |   let points = 0
  847 |   for (const what of ['q.put', 'q.restore'] as const) {
  848 |     for (let n = 1; ; n++) {
  849 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  850 |       const items = (await measure(...v.paths)).map(wish)
  851 |       const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  852 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  853 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  854 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  855 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  856 |       await ready()
  857 |       const kept = await list()
  858 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  859 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
> 860 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
      |                                                       ^ Error: q.put 5
  861 |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  862 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  863 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  864 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  865 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  866 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  867 |       if (r) break
  868 |       points++
  869 |     }
  870 |   }
  871 |   say(`przerwania w punktach: ${points}`)
  872 |   expect(points).toBeGreaterThanOrEqual(12)
  873 | })
  874 | 
  875 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  876 |   test.setTimeout(20 * 60_000)
  877 |   let points = 0
  878 |   for (let n = 1; ; n++) {
  879 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  880 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  881 |     const moved = await put(...v.paths, ...beside.paths)
  882 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  883 |     const t = await ticket(...ids)
  884 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  885 |     const code = purge(t)
  886 |     rmSync(POINT)
  887 |     const kept = await list()
  888 |     const texts = textsKept()
  889 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  890 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  891 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  892 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  893 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  894 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  895 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  896 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  897 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  898 |     const rest = await list()
  899 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  900 |     await restore(...rest.map((i) => i.id))
  901 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  902 |     if (code === 0) break
  903 |     points++
  904 |   }
  905 |   say(`przerwania usuwania w punktach: ${points}`)
  906 |   expect(points).toBeGreaterThanOrEqual(10)
  907 | })
  908 | 
  909 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  910 |   test.setTimeout(30 * 60_000)
  911 |   const random = chance(SEED)
  912 |   let cut = 0
  913 |   let half = 0
  914 |   let took = { 'q.put': 1500, 'q.restore': 1500 }
  915 |   for (let n = 0; n < 60; n++) {
  916 |     const what = n % 2 ? 'q.restore' : 'q.put'
  917 |     const v = victims('Losowe', 24, 3, `los${n}`)
  918 |     const items = (await measure(...v.paths)).map(wish)
  919 |     const ids = what === 'q.restore' ? (await putAs(items)).map((r) => r.id!) : []
  920 |     const from = Date.now()
  921 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  922 |     // The first two only measure the time.
  923 |     const delay = n < 2 ? -1 : Math.floor(random() * took[what] * 1.05)
  924 |     if (delay >= 0) {
  925 |       await sleep(delay)
  926 |       await killService()
  927 |     }
  928 |     const ms = await answer
  929 |     if (delay < 0) took = { ...took, [what]: ms }
  930 |     else if (!ms) cut++
  931 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  932 |     await ready()
  933 |     const kept = await list()
  934 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  935 |     if (kept.length && kept.length < v.paths.length) half++
  936 |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
  937 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  938 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  939 |   }
  940 |   say(`usługa zabita ${cut} razy w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  941 |   expect(cut).toBeGreaterThanOrEqual(50)
  942 | })
  943 | 
  944 | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  945 |   test.setTimeout(30 * 60_000)
  946 |   const random = chance(SEED + 1)
  947 |   let cut = 0
  948 |   let half = 0
  949 |   let took = 1500
  950 |   for (let n = 0; n < 56; n++) {
  951 |     const v = victims('Losowe', 15, 6, `adm${n}`)
  952 |     const beside = victims('Obok', 2, 2, `ob${n}`)
  953 |     const moved = await put(...v.paths, ...beside.paths)
  954 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  955 |     const t = await ticket(...ids)
  956 |     const from = Date.now()
  957 |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  958 |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  959 |     const delay = n < 1 ? -1 : Math.floor(random() * took * 1.05)
  960 |     if (delay >= 0) {
```