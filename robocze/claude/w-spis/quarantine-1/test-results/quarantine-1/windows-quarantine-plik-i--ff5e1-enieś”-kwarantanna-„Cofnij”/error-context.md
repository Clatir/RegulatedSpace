# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik i folder z atrybutem rozszerzonym przechodzą całą drogę: skan, „Duplikaty”, „Przenieś”, kwarantanna, „Cofnij”
- Location: tests\windows\quarantine.spec.ts:960:1

# Error details

```
Error: {"re":3,"ok":false,"code":"odmowa-test","error":"Wersja testowa działa tylko w miejscu testu."}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  899  |       else {
  900  |         mkdirSync(`${path}\\Głębiej`, { recursive: true })
  901  |         for (const n of ['a.txt', 'Głębiej\\b.txt']) writeFileSync(`${path}\\${n}`, n)
  902  |         writeFileSync(`${path}\\a.txt:strumień`, 'x')
  903  |       }
  904  |       // The order of the window: counted, copied, given to the quarantine with the mark of the count.
  905  |       const [before] = await measure(path)
  906  |       expect(before!.stamp).toMatch(/^[0-9a-f]{48}$/)
  907  |       const done = await move(path, `${target}\\${name}`)
  908  |       expect(done).toMatchObject({ type: 'move.done', record: before!.record, seq: before!.seq })
  909  |       expect((await measure(path))[0]!.stamp, name).toBe(before!.stamp)
  910  |       if (name === 'Zmieniony') {
  911  |         writeFileSync(`${path}\\Głębiej\\b.txt`, 'nowa treść')
  912  |         expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
  913  |         expect(readFileSync(`${path}\\Głębiej\\b.txt`, 'utf8')).toBe('nowa treść')
  914  |       } else {
  915  |         const [r] = await moved([exact(before!)])
  916  |         expect(existsSync(path)).toBe(false)
  917  |         await back(r!.id!)
  918  |         expect(existsSync(path)).toBe(true)
  919  |       }
  920  |       expect(existsSync(`${target}\\${name}`)).toBe(true)
  921  |     }
  922  | 
  923  |     // Written to on the way and copied again: only the numbers the agent took after that let the original go.
  924  |     const written = `${dir}\\Dopisany`
  925  |     mkdirSync(written)
  926  |     for (const n of ['a.txt', 'b.txt']) writeFileSync(`${written}\\${n}`, n)
  927  |     const [before] = await measure(written)
  928  |     const done = await move(written, `${target}\\Dopisany`, () => writeFileSync(`${written}\\b.txt`, 'dopisane w trakcie'))
  929  |     expect(done, JSON.stringify(done)).toMatchObject({ type: 'move.done', fresh: { path: written, record: before!.record, seq: before!.seq, files: before!.files, stamp: expect.stringMatching(/^[0-9a-f]{48}$/) } })
  930  |     expect(readFileSync(`${target}\\Dopisany\\b.txt`, 'utf8')).toBe('dopisane w trakcie')
  931  |     expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
  932  |     const [gone] = await moved([exact(done.fresh as Measured)])
  933  |     expect(existsSync(written)).toBe(false)
  934  |     await back(gone!.id!)
  935  |     expect(readFileSync(`${written}\\b.txt`, 'utf8')).toBe('dopisane w trakcie')
  936  | 
  937  |     // A copy that a sudden end left behind goes away the same way, and is then forgotten.
  938  |     const started = await agent.ask('move.start', { path: `${target}\\Album`, to: `${dir}\\Kopia`, test: { from: place, to: DRIVE, pause: 'copied' } })
  939  |     expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  940  |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 60_000)
  941  |     agent.child.kill('SIGKILL')
  942  |     await agent.gone()
  943  |     agent = Agent.open('helper-test')
  944  |     const left = async (): Promise<string[]> => ((await agent.ask('move.left')).items as { path: string }[]).map((i) => i.path)
  945  |     const [copy, ...more] = await left()
  946  |     expect(more).toEqual([])
  947  |     expect(copy!.startsWith(`${dir}\\~RegulatedSpace `), copy).toBe(true)
  948  |     const [m] = await measure(copy!)
  949  |     const [r] = await moved([exact(m!)])
  950  |     expect(existsSync(copy!)).toBe(false)
  951  |     expect(await left()).toEqual([])
  952  |     // The next tests count on an empty quarantine.
  953  |     await back(r!.id!)
  954  |   } finally {
  955  |     await agent.close()
  956  |     rmSync(place, { recursive: true, force: true })
  957  |   }
  958  | })
  959  | 
  960  | test('plik i folder z atrybutem rozszerzonym przechodzą całą drogę: skan, „Duplikaty”, „Przenieś”, kwarantanna, „Cofnij”', async () => {
  961  |   const dir = fresh('Z atrybutem')
  962  |   const place = `${ROOT}\\z-atrybutem`
  963  |   rmSync(place, { recursive: true, force: true })
  964  |   mkdirSync(place, { recursive: true })
  965  |   const folder = `${dir}\\Folder`
  966  |   mkdirSync(folder)
  967  |   const content = Buffer.alloc(300_000, 5)
  968  |   const paths = [`${dir}\\uruchomiony.exe`, `${folder}\\w środku.exe`]
  969  |   for (const p of paths) writeFileSync(p, content)
  970  |   const extra = (path: string): string => run('fsutil.exe', ['file', 'queryEA', path]).out
  971  |   // Windows gives one to every program it has checked before its start, and it may lie on a folder as well.
  972  |   for (const p of [folder, ...paths]) {
  973  |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/atrybut-rozszerzony.ps1'), '-Sciezka', p])
  974  |     if (r.code !== 0) throw new Error(r.out)
  975  |   }
  976  |   const before = [folder, paths[0]!].map(snap)
  977  |   const agent = Agent.open('helper-test')
  978  |   try {
  979  |     expect(await agent.ask('init')).toMatchObject({ ok: true })
  980  | 
  981  |     const started = await good('scan.start', { letter: 'T' })
  982  |     const scanned = await pipe.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), LONG)
  983  |     expect(scanned, JSON.stringify(scanned)).toMatchObject({ type: 'scan.done' })
  984  |     const view = new ScanView('t', readFileSync(String(scanned.file)))
  985  |     for (const p of [folder, ...paths]) {
  986  |       const node = findPath(view.s, view.t, p)
  987  |       expect(node, p).toBeGreaterThan(0)
  988  |       expect(view.s.flags[node]! & (F.CLOUD | F.RECALL), p).toBe(0)
  989  |     }
  990  | 
  991  |     const digests = (await agent.ask('files.digest', { runId: 'atrybut', paths, whole: true })).items as { digest?: string; error?: string }[]
  992  |     const sha = createHash('sha256').update(content).digest('hex')
  993  |     expect(digests.map((d) => d.digest ?? d.error)).toEqual([sha, sha])
  994  | 
  995  |     for (const [i, path] of [folder, paths[0]!].entries()) {
  996  |       const to = `${place}\\${i}`
  997  |       const [counted] = await measure(path)
  998  |       const move = await agent.ask('move.start', { path, to, test: { from: DRIVE, to: place } })
> 999  |       expect(move, JSON.stringify(move)).toMatchObject({ ok: true })
       |                                          ^ Error: {"re":3,"ok":false,"code":"odmowa-test","error":"Wersja testowa działa tylko w miejscu testu."}
  1000 |       const end = await agent.until((l) => l.moveId === move.moveId && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
  1001 |       expect(end, JSON.stringify(end)).toMatchObject({ type: 'move.done' })
  1002 |       const copies = i ? [to] : [to, `${to}\\w środku.exe`]
  1003 |       for (const copy of copies) expect(extra(copy), copy).toContain('RSTEST')
  1004 |       expect(readFileSync(copies.at(-1)!).equals(content)).toBe(true)
  1005 |       // The original, with the numbers it was counted with before the copying.
  1006 |       const [gone] = await moved([exact(counted!)])
  1007 |       expect(existsSync(path)).toBe(false)
  1008 |       expect((await list()).map((x) => x.path)).toEqual([path])
  1009 |       await back(gone!.id!)
  1010 |       expect(snap(path)).toEqual(before[i])
  1011 |     }
  1012 |     for (const p of [folder, ...paths]) expect(extra(p), p).toContain('RSTEST')
  1013 |     for (const p of paths) expect(readFileSync(p).equals(content)).toBe(true)
  1014 |   } finally {
  1015 |     await agent.close()
  1016 |     rmSync(place, { recursive: true, force: true })
  1017 |   }
  1018 | })
  1019 | 
  1020 | test('files.measure przed przeniesieniem: folder programu znanego tylko z ikony jest odrzucany od razu, a sam pomiar dalej działa', async () => {
  1021 |   const dir = fresh('Program z ikoną')
  1022 |   mkdirSync(`${dir}\\Edytor`)
  1023 |   file(`${dir}\\Edytor\\edytor.exe`, 'MZ')
  1024 |   // For every account: the helper belongs to another one than the tests.
  1025 |   const key = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsIkonaKwarantanna'
  1026 |   ps(`New-Item '${key}' -Force | Out-Null; Set-ItemProperty '${key}' DisplayName 'Edytor z ikoną'; Set-ItemProperty '${key}' DisplayIcon '"${dir}\\Edytor\\edytor.exe",0'`)
  1027 |   try {
  1028 |     const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  1029 |     expect(await leaving(`${dir}\\Edytor`)).toMatchObject({ code: 'odmowa', error: expect.stringContaining('„Edytor z ikoną”') })
  1030 |     expect(await leaving(dir)).toMatchObject({ code: 'odmowa' })
  1031 |     const [plain] = await measure(`${dir}\\Edytor`)
  1032 |     expect(plain!.stamp).toMatch(/^[0-9a-f]{48}$/)
  1033 |   } finally {
  1034 |     ps(`Remove-Item '${key}' -Recurse -Force`)
  1035 |   }
  1036 |   expect((await measure(`${dir}\\Edytor`))[0]!.error).toBeUndefined()
  1037 | })
  1038 | 
  1039 | test('files.measure przed przeniesieniem odmawia tam, gdzie kwarantanna potem nie weźmie oryginału: repozytorium i folder w zgodzie z chmurą', async () => {
  1040 |   const dir = fresh('Przed kopiowaniem')
  1041 |   const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  1042 |   const kinds: [string, (folder: string) => void, string][] = [
  1043 |     ['wysyłane', (f) => mkdirSync(`${f}\\.tmp.driveupload`), 'synchronizowany'],
  1044 |     ['pobierane', (f) => mkdirSync(`${f}\\.tmp.drivedownload`), 'synchronizowany'],
  1045 |     ['w zgodzie', (f) => mkdirSync(`${f}\\.sync`), 'synchronizowany'],
  1046 |     ['repozytorium', (f) => mkdirSync(`${f}\\.git`), 'repozytorium'],
  1047 |     ['gołe repozytorium', (f) => ['HEAD', 'objects', 'refs'].forEach((n) => (n === 'HEAD' ? void file(`${f}\\${n}`, 'ref: refs/heads/main') : mkdirSync(`${f}\\${n}`))), 'repozytorium']
  1048 |   ]
  1049 |   for (const [name, mark, why] of kinds) {
  1050 |     const folder = `${dir}\\${name}\\Środek`
  1051 |     mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  1052 |     const film = file(`${folder}\\Głębiej\\film.txt`, 'treść')
  1053 |     expect((await leaving(film)).stamp, name).toMatch(/^[0-9a-f]{48}$/)
  1054 |     mark(folder)
  1055 |     // The file in it, the folder itself, and the folder that holds it.
  1056 |     for (const path of [film, folder, `${dir}\\${name}`]) {
  1057 |       const refused = await leaving(path)
  1058 |       expect(refused, path).toMatchObject({ code: 'odmowa', error: expect.stringContaining(why) })
  1059 |       // The same as after the copying, when it would be too late.
  1060 |       const [m] = await measure(path)
  1061 |       expect((await putAs([exact(m!)]))[0], path).toMatchObject({ code: 'odmowa', error: refused.error })
  1062 |       expect(existsSync(film)).toBe(true)
  1063 |     }
  1064 |   }
  1065 |   mkdirSync(`${dir}\\Dysk\\Mój dysk`, { recursive: true })
  1066 |   const drive = file(`${dir}\\Dysk\\Mój dysk\\film.txt`, 'treść')
  1067 |   for (const path of [drive, `${dir}\\Dysk\\Mój dysk`, `${dir}\\Dysk`]) expect(await leaving(path), path).toMatchObject({ code: 'odmowa', error: expect.stringContaining('synchronizowany') })
  1068 |   // Somebody only counts what is there: these rules are for what is to leave.
  1069 |   expect((await measure(`${dir}\\Dysk`))[0]!.stamp).toMatch(/^[0-9a-f]{48}$/)
  1070 | })
  1071 | 
  1072 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  1073 |   const dir = fresh('Ostatnia chwila')
  1074 |   const folder = `${dir}\\Folder`
  1075 |   mkdirSync(folder)
  1076 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  1077 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  1078 |     const [m] = await measure(folder)
  1079 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  1080 |     const answer = putAs([exact(m!)])
  1081 |     answer.catch(() => null)
  1082 |     await waitFor(`${POINT}.here`)
  1083 |     work()
  1084 |     const [r] = await answer
  1085 |     await ready()
  1086 |     return r!
  1087 |   }
  1088 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  1089 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  1090 |   expect(r.id).toBeUndefined()
  1091 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  1092 |   expect(await list()).toEqual([])
  1093 |   expect(held()).toEqual([])
  1094 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  1095 | 
  1096 |   // It cannot go back, because its place is a link now: the answer says where it is.
  1097 |   const target = fresh('Cel')
  1098 |   const stays = await paused('put.count', () => {
  1099 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
```