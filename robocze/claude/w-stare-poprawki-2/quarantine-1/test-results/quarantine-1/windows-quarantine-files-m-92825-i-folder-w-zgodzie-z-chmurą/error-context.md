# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> files.measure przed przeniesieniem odmawia tam, gdzie kwarantanna potem nie weźmie oryginału: repozytorium i folder w zgodzie z chmurą
- Location: tests\windows\quarantine.spec.ts:868:1

# Error details

```
Error: T:\Przed kopiowaniem\wysyłane\Środek\Głębiej\film.txt

expect(received).toMatchObject(expected)

- Expected  - 2
+ Received  + 8

  Object {
-   "code": "odmowa",
-   "error": StringContaining "synchronizowany",
+   "bytes": 0,
+   "dir": false,
+   "files": 1,
+   "newest": 1798500109279,
+   "path": "T:\\Przed kopiowaniem\\wysyłane\\Środek\\Głębiej\\film.txt",
+   "record": 43,
+   "seq": 1,
+   "stamp": "00c2c87664ef6dc8e3b0c44298fc1c149afbf4c8996fb924",
  }
```

# Test source

```ts
  787 |   const target = `${place}\\Cel`
  788 |   rmSync(place, { recursive: true, force: true })
  789 |   mkdirSync(target, { recursive: true })
  790 |   let agent = Agent.open('helper-test')
  791 |   try {
  792 |     expect(await agent.ask('init')).toMatchObject({ ok: true })
  793 |     const move = async (path: string, to: string): Promise<Line> => {
  794 |       const from = agent.lines.length
  795 |       const started = await agent.ask('move.start', { path, to, test: { from: DRIVE, to: place } })
  796 |       expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  797 |       return agent.until((l) => agent.lines.indexOf(l) >= from && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
  798 |     }
  799 |     for (const name of ['Album', 'sam.bin', 'Zmieniony']) {
  800 |       const path = `${dir}\\${name}`
  801 |       if (name === 'sam.bin') writeFileSync(path, Buffer.alloc(3_000_000, 7))
  802 |       else {
  803 |         mkdirSync(`${path}\\Głębiej`, { recursive: true })
  804 |         for (const n of ['a.txt', 'Głębiej\\b.txt']) writeFileSync(`${path}\\${n}`, n)
  805 |         writeFileSync(`${path}\\a.txt:strumień`, 'x')
  806 |       }
  807 |       // The order of the window: counted, copied, given to the quarantine with the mark of the count.
  808 |       const [before] = await measure(path)
  809 |       expect(before!.stamp).toMatch(/^[0-9a-f]{48}$/)
  810 |       const done = await move(path, `${target}\\${name}`)
  811 |       expect(done).toMatchObject({ type: 'move.done', record: before!.record, seq: before!.seq })
  812 |       expect((await measure(path))[0]!.stamp, name).toBe(before!.stamp)
  813 |       if (name === 'Zmieniony') {
  814 |         writeFileSync(`${path}\\Głębiej\\b.txt`, 'nowa treść')
  815 |         expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
  816 |         expect(readFileSync(`${path}\\Głębiej\\b.txt`, 'utf8')).toBe('nowa treść')
  817 |       } else {
  818 |         const [r] = await moved([exact(before!)])
  819 |         expect(existsSync(path)).toBe(false)
  820 |         await back(r!.id!)
  821 |         expect(existsSync(path)).toBe(true)
  822 |       }
  823 |       expect(existsSync(`${target}\\${name}`)).toBe(true)
  824 |     }
  825 | 
  826 |     // A copy that a sudden end left behind goes away the same way, and is then forgotten.
  827 |     const started = await agent.ask('move.start', { path: `${target}\\Album`, to: `${dir}\\Kopia`, test: { from: place, to: DRIVE, pause: 'copied' } })
  828 |     expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  829 |     await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 60_000)
  830 |     agent.child.kill('SIGKILL')
  831 |     await agent.gone()
  832 |     agent = Agent.open('helper-test')
  833 |     const left = async (): Promise<string[]> => ((await agent.ask('move.left')).items as { path: string }[]).map((i) => i.path)
  834 |     const [copy, ...more] = await left()
  835 |     expect(more).toEqual([])
  836 |     expect(copy!.startsWith(`${dir}\\~RegulatedSpace `), copy).toBe(true)
  837 |     const [m] = await measure(copy!)
  838 |     const [r] = await moved([exact(m!)])
  839 |     expect(existsSync(copy!)).toBe(false)
  840 |     expect(await left()).toEqual([])
  841 |     // The next tests count on an empty quarantine.
  842 |     await back(r!.id!)
  843 |   } finally {
  844 |     await agent.close()
  845 |     rmSync(place, { recursive: true, force: true })
  846 |   }
  847 | })
  848 | 
  849 | test('files.measure przed przeniesieniem: folder programu znanego tylko z ikony jest odrzucany od razu, a sam pomiar dalej działa', async () => {
  850 |   const dir = fresh('Program z ikoną')
  851 |   mkdirSync(`${dir}\\Edytor`)
  852 |   file(`${dir}\\Edytor\\edytor.exe`, 'MZ')
  853 |   // For every account: the helper belongs to another one than the tests.
  854 |   const key = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsIkonaKwarantanna'
  855 |   ps(`New-Item '${key}' -Force | Out-Null; Set-ItemProperty '${key}' DisplayName 'Edytor z ikoną'; Set-ItemProperty '${key}' DisplayIcon '"${dir}\\Edytor\\edytor.exe",0'`)
  856 |   try {
  857 |     const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  858 |     expect(await leaving(`${dir}\\Edytor`)).toMatchObject({ code: 'odmowa', error: expect.stringContaining('„Edytor z ikoną”') })
  859 |     expect(await leaving(dir)).toMatchObject({ code: 'odmowa' })
  860 |     const [plain] = await measure(`${dir}\\Edytor`)
  861 |     expect(plain!.stamp).toMatch(/^[0-9a-f]{48}$/)
  862 |   } finally {
  863 |     ps(`Remove-Item '${key}' -Recurse -Force`)
  864 |   }
  865 |   expect((await measure(`${dir}\\Edytor`))[0]!.error).toBeUndefined()
  866 | })
  867 | 
  868 | test('files.measure przed przeniesieniem odmawia tam, gdzie kwarantanna potem nie weźmie oryginału: repozytorium i folder w zgodzie z chmurą', async () => {
  869 |   const dir = fresh('Przed kopiowaniem')
  870 |   const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  871 |   const kinds: [string, (folder: string) => void, string][] = [
  872 |     ['wysyłane', (f) => mkdirSync(`${f}\\.tmp.driveupload`), 'synchronizowany'],
  873 |     ['pobierane', (f) => mkdirSync(`${f}\\.tmp.drivedownload`), 'synchronizowany'],
  874 |     ['w zgodzie', (f) => mkdirSync(`${f}\\.sync`), 'synchronizowany'],
  875 |     ['repozytorium', (f) => mkdirSync(`${f}\\.git`), 'repozytorium'],
  876 |     ['gołe repozytorium', (f) => ['HEAD', 'objects', 'refs'].forEach((n) => (n === 'HEAD' ? void file(`${f}\\${n}`, 'ref: refs/heads/main') : mkdirSync(`${f}\\${n}`))), 'repozytorium']
  877 |   ]
  878 |   for (const [name, mark, why] of kinds) {
  879 |     const folder = `${dir}\\${name}\\Środek`
  880 |     mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  881 |     const film = file(`${folder}\\Głębiej\\film.txt`, 'treść')
  882 |     expect((await leaving(film)).stamp, name).toMatch(/^[0-9a-f]{48}$/)
  883 |     mark(folder)
  884 |     // The file in it, the folder itself, and the folder that holds it.
  885 |     for (const path of [film, folder, `${dir}\\${name}`]) {
  886 |       const refused = await leaving(path)
> 887 |       expect(refused, path).toMatchObject({ code: 'odmowa', error: expect.stringContaining(why) })
      |                             ^ Error: T:\Przed kopiowaniem\wysyłane\Środek\Głębiej\film.txt
  888 |       // The same as after the copying, when it would be too late.
  889 |       const [m] = await measure(path)
  890 |       expect((await putAs([exact(m!)]))[0], path).toMatchObject({ code: 'odmowa', error: refused.error })
  891 |       expect(existsSync(film)).toBe(true)
  892 |     }
  893 |   }
  894 |   mkdirSync(`${dir}\\Dysk\\Mój dysk`, { recursive: true })
  895 |   const drive = file(`${dir}\\Dysk\\Mój dysk\\film.txt`, 'treść')
  896 |   for (const path of [drive, `${dir}\\Dysk\\Mój dysk`, `${dir}\\Dysk`]) expect(await leaving(path), path).toMatchObject({ code: 'odmowa', error: expect.stringContaining('synchronizowany') })
  897 |   // Somebody only counts what is there: these rules are for what is to leave.
  898 |   expect((await measure(`${dir}\\Dysk`))[0]!.stamp).toMatch(/^[0-9a-f]{48}$/)
  899 | })
  900 | 
  901 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  902 |   const dir = fresh('Ostatnia chwila')
  903 |   const folder = `${dir}\\Folder`
  904 |   mkdirSync(folder)
  905 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  906 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  907 |     const [m] = await measure(folder)
  908 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  909 |     const answer = putAs([exact(m!)])
  910 |     answer.catch(() => null)
  911 |     await waitFor(`${POINT}.here`)
  912 |     work()
  913 |     const [r] = await answer
  914 |     await ready()
  915 |     return r!
  916 |   }
  917 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  918 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  919 |   expect(r.id).toBeUndefined()
  920 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  921 |   expect(await list()).toEqual([])
  922 |   expect(held()).toEqual([])
  923 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  924 | 
  925 |   // It cannot go back, because its place is a link now: the answer says where it is.
  926 |   const target = fresh('Cel')
  927 |   const stays = await paused('put.compare', () => {
  928 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  929 |     renameSync(dir, `${dir} inna`)
  930 |     symlinkSync(target, dir, 'junction')
  931 |   })
  932 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  933 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  934 |   expect(readdirSync(target)).toEqual([])
  935 |   rmSync(dir)
  936 |   renameSync(`${dir} inna`, dir)
  937 |   await back(stays.id!)
  938 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  939 | })
  940 | 
  941 | // ------------------------------------------------------------------ chance: one seed for every random number
  942 | 
  943 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  944 | function chance(seed: number): () => number {
  945 |   let a = seed >>> 0
  946 |   return () => {
  947 |     a = (a + 0x6d2b79f5) >>> 0
  948 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  949 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  950 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  951 |   }
  952 | }
  953 | 
  954 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  955 |   test.setTimeout(15 * 60_000)
  956 |   const dir = fresh('Podmiany')
  957 |   const target = fresh('Cel')
  958 |   mkdirSync(`${dir}\\real`)
  959 |   file(`${dir}\\real\\plik.txt`, 'mój')
  960 |   file(`${target}\\plik.txt`, 'cenny')
  961 |   symlinkSync(target, `${dir}\\link`, 'junction')
  962 |   const swap = `
  963 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  964 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  965 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  966 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  967 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  968 |   const [real] = await measure(`${dir}\\real`)
  969 |   const [cenny] = await measure(target)
  970 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  971 |   const codes: Record<string, number> = {}
  972 |   try {
  973 |     for (let i = 0; i < 150; i++) {
  974 |       // Even what the foreign program would like: the numbers of the target itself.
  975 |       const w = i % 3 === 0 ? cenny! : real!
  976 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  977 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  978 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  979 |       if (!r!.id) continue
  980 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  981 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  982 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
  983 |       // The worker moves the names all the time, so each of these steps may find nothing.
  984 |       for (const n of readdirSync(dir)) if (n.startsWith('a')) try {
  985 |         if (readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') renameSync(`${dir}\\${n}`, `${dir}\\real`)
  986 |       } catch { /* the worker was faster */ }
  987 |     }
```