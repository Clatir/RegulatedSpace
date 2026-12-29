# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan-duplikaty.spec.ts >> the digest says which file it is: the same through a share of this computer and through shares that overlap, another one for a copy
- Location: tests\windows\scan-duplikaty.spec.ts:62:1

# Error details

```
Error: expect(received).not.toBe(expected) // Object.is equality

Expected: not "134430030994082945 134430030994082945 134430030994082945 1048576"
```

# Test source

```ts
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
  73  |   // One script for each step: starting PowerShell takes far longer than what it does here.
  74  |   const drop = (): void => void ps([...letters.map(([l]) => `if (Test-Path ${l}:) { net use ${l}: /delete /y | Out-Null }`), ...shares.map(([name]) => `Get-SmbShare ${name} -ErrorAction SilentlyContinue | Remove-SmbShare -Force`), 'exit 0'].join('\n'))
  75  |   const timed = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
  76  |     const from = Date.now()
  77  |     const r = await work()
  78  |     console.log(`${what}: ${Date.now() - from} ms`)
  79  |     return r
  80  |   }
  81  |   drop()
  82  |   try {
  83  |     ps([
  84  |       "$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value",
  85  |       ...shares.map(([name, path]) => `New-SmbShare -Name ${name} -Path '${path}' -FullAccess $all | Out-Null`),
  86  |       ...letters.map(([l, address]) => `net use ${l}: '${address}' /persistent:no | Out-Null; if ($LASTEXITCODE) { throw 'net use' }`)
  87  |     ].join('\n'))
  88  |     const disks = await timed('volumes', () => agent.ask('volumes'))
  89  |     const rows = (disks.volumes as { letter: string; share?: string; own?: boolean }[]).filter((v) => letters.some(([l]) => l === v.letter)).map((v) => [v.letter, v.share, v.own])
  90  |     expect(rows).toEqual(letters.map(([l, address]) => [l, address, true]))
  91  |     expect((disks.volumes as { letter: string; share?: string }[]).find((v) => v.letter === 'C')).not.toHaveProperty('share')
  92  | 
  93  |     const ways = [original, `${DIR}\\druga nazwa.jpg`, 'T:\\zdjęcia 2019\\plaża.jpg', 'T:\\druga nazwa.jpg', 'U:\\plaża.jpg', 'V:\\plaża.jpg']
  94  |     const copies = [copy, 'T:\\zdjęcia 2019\\kopia.jpg', 'U:\\kopia.jpg', 'V:\\kopia.jpg']
  95  |     const read = async (whole: boolean): Promise<Digest[]> => {
  96  |       const r = await timed(whole ? 'całość' : 'końcówki', () => digest(whole, ...ways, ...copies))
  97  |       const read = whole ? content : Buffer.concat([content.subarray(0, 65536), content.subarray(-65536)])
  98  |       expect(r.map((d) => [d.path, d.digest]), JSON.stringify(r)).toEqual([...ways, ...copies].map((path) => [path, sha(read)]))
  99  |       return r
  100 |     }
  101 |     const one = await read(true)
  102 |     const marks = one.map((d) => d.mark)
  103 |     console.log(`znaki: ${JSON.stringify(marks)}`)
  104 |     expect(marks[0]).toBeTruthy()
  105 |     expect(new Set(marks.slice(0, ways.length)).size).toBe(1)
  106 |     expect(new Set(marks.slice(ways.length)).size).toBe(1)
> 107 |     expect(marks[ways.length]).not.toBe(marks[0])
      |                                    ^ Error: expect(received).not.toBe(expected) // Object.is equality
  108 |     // Reading leaves it alone, also when it goes through the server.
  109 |     await sleep(1500)
  110 |     expect((await read(false)).map((d) => d.mark)).toEqual(marks)
  111 |   } finally {
  112 |     drop()
  113 |   }
  114 | })
  115 | 
  116 | test('a compressed file has the content of the ordinary one', async () => {
  117 |   const text = Buffer.from('to samo zdanie wiele razy '.repeat(80_000))
  118 |   const [plain, ntfs, wof] = [file('zwykly.txt', text), file('ntfs.txt', text), file('wof.txt', text)]
  119 |   run('compact.exe', ['/c', ntfs])
  120 |   run('compact.exe', ['/c', '/exe:xpress4k', wof])
  121 |   expect((await digest(true, plain, ntfs, wof)).map((d) => d.digest)).toEqual([sha(text), sha(text), sha(text)])
  122 | })
  123 | 
  124 | test('the date of the last opening stays', async () => {
  125 |   const path = file('otwarcie.bin', randomBytes(2 * MB))
  126 |   longAgo(path)
  127 |   const before = accessed(path)
  128 |   await digest(false, path)
  129 |   await digest(true, path)
  130 |   await sleep(1500)
  131 |   expect(accessed(path)).toBe(before)
  132 |   // The same reading by another program does leave a trace here: the test can see one.
  133 |   ps(`[IO.File]::ReadAllBytes('${path}') | Out-Null`)
  134 |   await sleep(1500)
  135 |   expect(accessed(path)).not.toBe(before)
  136 | })
  137 | 
  138 | test('a file only in the cloud is not fetched', async () => {
  139 |   const cloud = (...args: string[]): void => {
  140 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', CLOUD], {}, 900_000)
  141 |     if (r.code !== 0) throw new Error(r.out)
  142 |   }
  143 |   cloud('-Zbuduj')
  144 |   try {
  145 |     const path = `${CLOUD}\\tylko w chmurze.bin`
  146 |     const attributes = (): string => ps(`[int][IO.File]::GetAttributes('${path}')`)
  147 |     const before = attributes()
  148 |     const [r] = await digest(true, path)
  149 |     console.log(`chmura: ${JSON.stringify(r)}`)
  150 |     expect(r!.digest).toBeUndefined()
  151 |     expect(r!.code).toBe('odmowa')
  152 |     expect(attributes()).toBe(before)
  153 |   } finally {
  154 |     cloud('-Sprzatnij')
  155 |   }
  156 | })
  157 | 
  158 | test('what cannot be read says why, and the rest is read', async () => {
  159 |   const good = file('dobry.bin', randomBytes(MB))
  160 |   const busy = file('zajety.bin', randomBytes(MB))
  161 |   mkdirSync(`${DIR}\\folder`)
  162 |   symlinkSync(`${DIR}\\folder`, `${DIR}\\przejscie`, 'junction')
  163 |   file('folder\\w srodku.bin', randomBytes(MB))
  164 |   const hold = ps(`$p = Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile','-Command',"\`$f = [IO.File]::Open('${busy}','Open','ReadWrite','None'); Start-Sleep 60"; Start-Sleep 5; $p.Id`)
  165 |   try {
  166 |     const r = await digest(true, `${DIR}\\nie ma.bin`, busy, `${DIR}\\folder`, `${DIR}\\przejscie\\w srodku.bin`, 'duplikaty\\dobry.bin', good)
  167 |     expect(r.map((d) => d.code)).toEqual(['brak', 'zajete', 'odmowa', 'odmowa', 'argument', undefined])
  168 |     expect(r[5]!.digest).toMatch(/^[0-9a-f]{64}$/)
  169 |   } finally {
  170 |     ps(`Stop-Process -Id ${hold} -Force`)
  171 |   }
  172 | })
  173 | 
  174 | test('„Przerwij” ends the reading of a long file; the progress is told', async () => {
  175 |   const path = `${DIR}\\długi.bin`
  176 |   ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${path}'); for ($i = 0; $i -lt 48; $i++) { $s.Write($b, 0, $b.Length) }; $s.Close()`)
  177 |   const answer = agent.ask('files.digest', { runId: 'długie', paths: [path], whole: true })
  178 |   await agent.until((l: Line) => l.type === 'digest.progress' && l.runId === 'długie' && Number(l.bytes) > 0, 60_000)
  179 |   const from = Date.now()
  180 |   await agent.ask('files.digest.stop', { runId: 'długie' })
  181 |   expect(await answer).toMatchObject({ ok: false, code: 'brak' })
  182 |   expect(Date.now() - from).toBeLessThan(5000)
  183 |   rmSync(path)
  184 | })
  185 | 
```