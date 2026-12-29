# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan-duplikaty.spec.ts >> the digest says which file it is: the same through a share of this computer and through shares that overlap, another one for a copy
- Location: tests\windows\scan-duplikaty.spec.ts:62:1

# Error details

```
Error: [{"path":"C:\\rs-test\\duplikaty\\zdjęcia 2019\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"C:\\rs-test\\duplikaty\\druga nazwa.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"T:\\zdjęcia 2019\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"T:\\druga nazwa.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"U:\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"V:\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"C:\\rs-test\\duplikaty\\zdjęcia 2019\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"},{"path":"T:\\zdjęcia 2019\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"},{"path":"U:\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"},{"path":"V:\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"}]

expect(received).toEqual(expected) // deep equality

- Expected  - 10
+ Received  + 10

  Array [
    Array [
      "C:\\rs-test\\duplikaty\\zdjęcia 2019\\plaża.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "C:\\rs-test\\duplikaty\\druga nazwa.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "T:\\zdjęcia 2019\\plaża.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "T:\\druga nazwa.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "U:\\plaża.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "V:\\plaża.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "C:\\rs-test\\duplikaty\\zdjęcia 2019\\kopia.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "T:\\zdjęcia 2019\\kopia.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "U:\\kopia.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
    Array [
      "V:\\kopia.jpg",
-     "a62bf055996b61d7fe320bc8bc214277d924c5b6ea117de79a3282302224cb61",
+     "bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371",
    ],
  ]
```

# Test source

```ts
  1   | /** Reading files for the search of duplicates (files.digest): the right content, and not a trace left on the files. Windows CI only. */
  2   | import { createHash, randomBytes } from 'node:crypto'
  3   | import { expect, test } from '@playwright/test'
  4   | import { copyFileSync, cpSync, linkSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
  5   | import { join, resolve } from 'node:path'
  6   | import { Agent, PROGRAMS, ps, ROOT, run, sleep, type Line } from './tools'
  7   | 
  8   | const DIR = `${ROOT}\\duplikaty`
  9   | const CLOUD = `${ROOT}\\chmura`
  10  | const MB = 1024 * 1024
  11  | const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex')
  12  | let agent: Agent
  13  | let access = ''
  14  | 
  15  | test.beforeAll(() => {
  16  |   rmSync(ROOT, { recursive: true, force: true })
  17  |   for (const d of [DIR, PROGRAMS]) mkdirSync(d, { recursive: true })
  18  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  19  |   access = /= (\d)/.exec(run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)![1]!
  20  |   // Windows writes down every opening: only so can the test see one.
  21  |   expect(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).code).toBe(0)
  22  |   agent = Agent.open('helper')
  23  | })
  24  | test.afterAll(async () => {
  25  |   await agent?.close()
  26  |   run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', access])
  27  | })
  28  | 
  29  | interface Digest {
  30  |   path: string
  31  |   size?: number
  32  |   digest?: string
  33  |   mark?: string
  34  |   code?: string
  35  |   error?: string
  36  | }
  37  | const digest = async (whole: boolean, ...paths: string[]): Promise<Digest[]> => {
  38  |   const r = await agent.ask('files.digest', { runId: 'test', paths, whole })
  39  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  40  |   return r.items as Digest[]
  41  | }
  42  | const file = (name: string, content: Buffer): string => {
  43  |   writeFileSync(`${DIR}\\${name}`, content)
  44  |   return `${DIR}\\${name}`
  45  | }
  46  | const accessed = (path: string): string => ps(`(Get-Item -LiteralPath '${path}').LastAccessTimeUtc.Ticks`)
  47  | const longAgo = (path: string): void => void ps(`(Get-Item -LiteralPath '${path}').LastAccessTimeUtc = [DateTime]'2020-01-02'`)
  48  | 
  49  | test('the digest is of the content; the ends alone do not see the middle', async () => {
  50  |   const one = randomBytes(3 * MB)
  51  |   const middle = Buffer.from(one)
  52  |   middle[MB] = middle[MB]! ^ 1
  53  |   const paths = [file('jeden.bin', one), file('zażółć (1).bin', one), file('środek.bin', middle), file('mały.bin', one.subarray(0, 1000)), file('pusty.bin', Buffer.alloc(0))]
  54  |   const whole = await digest(true, ...paths)
  55  |   expect(whole).toEqual([one, one, middle, one.subarray(0, 1000), Buffer.alloc(0)].map((b, k) => ({ path: paths[k], size: b.length, digest: sha(b), mark: expect.stringMatching(/^\d+ \d+ \d+ \d+$/) })))
  56  |   const ends = await digest(false, ...paths)
  57  |   expect(ends[0]!.digest).toBe(sha(Buffer.concat([one.subarray(0, 65536), one.subarray(-65536)])))
  58  |   expect(ends[2]!.digest).toBe(ends[0]!.digest)
  59  |   expect(ends[3]!.digest).toBe(whole[3]!.digest)
  60  | })
  61  | 
  62  | test('the digest says which file it is: the same through a share of this computer and through shares that overlap, another one for a copy', async () => {
  63  |   const inner = `${DIR}\\zdjęcia 2019`
  64  |   mkdirSync(inner)
  65  |   const content = randomBytes(MB)
  66  |   const original = file('zdjęcia 2019\\plaża.jpg', content)
  67  |   const copy = `${DIR}\\zdjęcia 2019\\kopia.jpg`
  68  |   copyFileSync(original, copy)
  69  |   linkSync(original, `${DIR}\\druga nazwa.jpg`)
  70  |   const computer = process.env.COMPUTERNAME!
  71  |   const shares: [string, string][] = [['rs-dupl', DIR], ['rs-dupl-w', inner]]
  72  |   const letters: [string, string][] = [['T', '\\\\localhost\\rs-dupl'], ['U', '\\\\127.0.0.1\\rs-dupl-w'], ['V', `\\\\${computer}\\rs-dupl\\zdjęcia 2019`]]
  73  |   const drop = (): void => {
  74  |     for (const [l] of letters) ps(`if (Test-Path ${l}:) { net use ${l}: /delete /y | Out-Null }; exit 0`)
  75  |     for (const [name] of shares) ps(`Get-SmbShare ${name} -ErrorAction SilentlyContinue | Remove-SmbShare -Force`)
  76  |   }
  77  |   drop()
  78  |   try {
  79  |     for (const [name, path] of shares) ps(`$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value; New-SmbShare -Name ${name} -Path '${path}' -FullAccess $all | Out-Null`)
  80  |     for (const [l, address] of letters) ps(`net use ${l}: '${address}' /persistent:no | Out-Null; if ($LASTEXITCODE) { throw 'net use' }`)
  81  |     const disks = await agent.ask('volumes')
  82  |     const rows = (disks.volumes as { letter: string; share?: string; own?: boolean }[]).filter((v) => letters.some(([l]) => l === v.letter)).map((v) => [v.letter, v.share, v.own])
  83  |     expect(rows).toEqual(letters.map(([l, address]) => [l, address, true]))
  84  |     expect((disks.volumes as { letter: string; share?: string }[]).find((v) => v.letter === 'C')).not.toHaveProperty('share')
  85  | 
  86  |     const ways = [original, `${DIR}\\druga nazwa.jpg`, 'T:\\zdjęcia 2019\\plaża.jpg', 'T:\\druga nazwa.jpg', 'U:\\plaża.jpg', 'V:\\plaża.jpg']
  87  |     const copies = [copy, 'T:\\zdjęcia 2019\\kopia.jpg', 'U:\\kopia.jpg', 'V:\\kopia.jpg']
  88  |     const read = async (whole: boolean): Promise<Digest[]> => {
  89  |       const r = await digest(whole, ...ways, ...copies)
> 90  |       expect(r.map((d) => [d.path, d.digest]), JSON.stringify(r)).toEqual([...ways, ...copies].map((path) => [path, sha(content)]))
      |                                                                   ^ Error: [{"path":"C:\\rs-test\\duplikaty\\zdjęcia 2019\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"C:\\rs-test\\duplikaty\\druga nazwa.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"T:\\zdjęcia 2019\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"T:\\druga nazwa.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"U:\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"V:\\plaża.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681476917 134429942681183241 134429942681183241 1048576"},{"path":"C:\\rs-test\\duplikaty\\zdjęcia 2019\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"},{"path":"T:\\zdjęcia 2019\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"},{"path":"U:\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"},{"path":"V:\\kopia.jpg","size":1048576,"digest":"bbb168ebd152a8dbc8d55487f36056a39181f695ade9496795254edcc55c2371","mark":"134429942681183241 134429942681471998 134429942681183241 1048576"}]
  91  |       return r
  92  |     }
  93  |     const one = await read(true)
  94  |     const marks = one.map((d) => d.mark)
  95  |     console.log(`znaki: ${JSON.stringify(marks)}`)
  96  |     expect(marks[0]).toBeTruthy()
  97  |     expect(new Set(marks.slice(0, ways.length)).size).toBe(1)
  98  |     expect(new Set(marks.slice(ways.length)).size).toBe(1)
  99  |     expect(marks[ways.length]).not.toBe(marks[0])
  100 |     // Reading leaves it alone, also when it goes through the server.
  101 |     await sleep(1500)
  102 |     expect((await read(false)).map((d) => d.mark)).toEqual(marks)
  103 |   } finally {
  104 |     drop()
  105 |   }
  106 | })
  107 | 
  108 | test('a compressed file has the content of the ordinary one', async () => {
  109 |   const text = Buffer.from('to samo zdanie wiele razy '.repeat(80_000))
  110 |   const [plain, ntfs, wof] = [file('zwykly.txt', text), file('ntfs.txt', text), file('wof.txt', text)]
  111 |   run('compact.exe', ['/c', ntfs])
  112 |   run('compact.exe', ['/c', '/exe:xpress4k', wof])
  113 |   expect((await digest(true, plain, ntfs, wof)).map((d) => d.digest)).toEqual([sha(text), sha(text), sha(text)])
  114 | })
  115 | 
  116 | test('the date of the last opening stays', async () => {
  117 |   const path = file('otwarcie.bin', randomBytes(2 * MB))
  118 |   longAgo(path)
  119 |   const before = accessed(path)
  120 |   await digest(false, path)
  121 |   await digest(true, path)
  122 |   await sleep(1500)
  123 |   expect(accessed(path)).toBe(before)
  124 |   // The same reading by another program does leave a trace here: the test can see one.
  125 |   ps(`[IO.File]::ReadAllBytes('${path}') | Out-Null`)
  126 |   await sleep(1500)
  127 |   expect(accessed(path)).not.toBe(before)
  128 | })
  129 | 
  130 | test('a file only in the cloud is not fetched', async () => {
  131 |   const cloud = (...args: string[]): void => {
  132 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', CLOUD], {}, 900_000)
  133 |     if (r.code !== 0) throw new Error(r.out)
  134 |   }
  135 |   cloud('-Zbuduj')
  136 |   try {
  137 |     const path = `${CLOUD}\\tylko w chmurze.bin`
  138 |     const attributes = (): string => ps(`[int][IO.File]::GetAttributes('${path}')`)
  139 |     const before = attributes()
  140 |     const [r] = await digest(true, path)
  141 |     console.log(`chmura: ${JSON.stringify(r)}`)
  142 |     expect(r!.digest).toBeUndefined()
  143 |     expect(r!.code).toBe('odmowa')
  144 |     expect(attributes()).toBe(before)
  145 |   } finally {
  146 |     cloud('-Sprzatnij')
  147 |   }
  148 | })
  149 | 
  150 | test('what cannot be read says why, and the rest is read', async () => {
  151 |   const good = file('dobry.bin', randomBytes(MB))
  152 |   const busy = file('zajety.bin', randomBytes(MB))
  153 |   mkdirSync(`${DIR}\\folder`)
  154 |   symlinkSync(`${DIR}\\folder`, `${DIR}\\przejscie`, 'junction')
  155 |   file('folder\\w srodku.bin', randomBytes(MB))
  156 |   const hold = ps(`$p = Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile','-Command',"\`$f = [IO.File]::Open('${busy}','Open','ReadWrite','None'); Start-Sleep 60"; Start-Sleep 5; $p.Id`)
  157 |   try {
  158 |     const r = await digest(true, `${DIR}\\nie ma.bin`, busy, `${DIR}\\folder`, `${DIR}\\przejscie\\w srodku.bin`, 'duplikaty\\dobry.bin', good)
  159 |     expect(r.map((d) => d.code)).toEqual(['brak', 'zajete', 'odmowa', 'odmowa', 'argument', undefined])
  160 |     expect(r[5]!.digest).toMatch(/^[0-9a-f]{64}$/)
  161 |   } finally {
  162 |     ps(`Stop-Process -Id ${hold} -Force`)
  163 |   }
  164 | })
  165 | 
  166 | test('„Przerwij” ends the reading of a long file; the progress is told', async () => {
  167 |   const path = `${DIR}\\długi.bin`
  168 |   ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${path}'); for ($i = 0; $i -lt 48; $i++) { $s.Write($b, 0, $b.Length) }; $s.Close()`)
  169 |   const answer = agent.ask('files.digest', { runId: 'długie', paths: [path], whole: true })
  170 |   await agent.until((l: Line) => l.type === 'digest.progress' && l.runId === 'długie' && Number(l.bytes) > 0, 60_000)
  171 |   const from = Date.now()
  172 |   await agent.ask('files.digest.stop', { runId: 'długie' })
  173 |   expect(await answer).toMatchObject({ ok: false, code: 'brak' })
  174 |   expect(Date.now() - from).toBeLessThan(5000)
  175 |   rmSync(path)
  176 | })
  177 | 
```