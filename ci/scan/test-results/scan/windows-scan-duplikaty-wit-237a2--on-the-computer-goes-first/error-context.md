# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan-duplikaty.spec.ts >> with fewer processors than threads that count, whoever works on the computer goes first
- Location: tests\windows\scan-duplikaty.spec.ts:141:1

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: -1
Received array: [0, 2]
```

# Test source

```ts
  62  | 
  63  | test('the digest says which file it is: the same through a share of this computer and through shares that overlap, another one for a copy', async () => {
  64  |   const inner = `${DIR}\\zdjęcia 2019`
  65  |   mkdirSync(inner)
  66  |   const content = randomBytes(MB)
  67  |   const original = file('zdjęcia 2019\\plaża.jpg', content)
  68  |   const copy = `${DIR}\\zdjęcia 2019\\kopia.jpg`
  69  |   // Two files made within one tick of Windows' clock have the same dates, and then the program says it does not know (T571).
  70  |   await sleep(100)
  71  |   copyFileSync(original, copy)
  72  |   linkSync(original, `${DIR}\\druga nazwa.jpg`)
  73  |   const computer = process.env.COMPUTERNAME!
  74  |   const shares: [string, string][] = [['rs-dupl', DIR], ['rs-dupl-w', inner]]
  75  |   const letters: [string, string][] = [['T', '\\\\localhost\\rs-dupl'], ['U', '\\\\127.0.0.1\\rs-dupl-w'], ['V', `\\\\${computer}\\rs-dupl\\zdjęcia 2019`]]
  76  |   // One script for each step: starting PowerShell takes far longer than what it does here.
  77  |   const drop = (): void => void ps([...letters.map(([l]) => `if (Test-Path ${l}:) { net use ${l}: /delete /y | Out-Null }`), ...shares.map(([name]) => `Get-SmbShare ${name} -ErrorAction SilentlyContinue | Remove-SmbShare -Force`), 'exit 0'].join('\n'))
  78  |   const timed = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
  79  |     const from = Date.now()
  80  |     const r = await work()
  81  |     console.log(`${what}: ${Date.now() - from} ms`)
  82  |     return r
  83  |   }
  84  |   drop()
  85  |   try {
  86  |     ps([
  87  |       "$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value",
  88  |       ...shares.map(([name, path]) => `New-SmbShare -Name ${name} -Path '${path}' -FullAccess $all | Out-Null`),
  89  |       ...letters.map(([l, address]) => `net use ${l}: '${address}' /persistent:no | Out-Null; if ($LASTEXITCODE) { throw 'net use' }`)
  90  |     ].join('\n'))
  91  |     const disks = await timed('volumes', () => agent.ask('volumes'))
  92  |     const rows = (disks.volumes as { letter: string; share?: string; own?: boolean }[]).filter((v) => letters.some(([l]) => l === v.letter)).map((v) => [v.letter, v.share, v.own])
  93  |     expect(rows).toEqual(letters.map(([l, address]) => [l, address, true]))
  94  |     expect((disks.volumes as { letter: string; share?: string }[]).find((v) => v.letter === 'C')).not.toHaveProperty('share')
  95  | 
  96  |     const ways = [original, `${DIR}\\druga nazwa.jpg`, 'T:\\zdjęcia 2019\\plaża.jpg', 'T:\\druga nazwa.jpg', 'U:\\plaża.jpg', 'V:\\plaża.jpg']
  97  |     const copies = [copy, 'T:\\zdjęcia 2019\\kopia.jpg', 'U:\\kopia.jpg', 'V:\\kopia.jpg']
  98  |     const read = async (whole: boolean): Promise<Digest[]> => {
  99  |       const r = await timed(whole ? 'całość' : 'końcówki', () => digest(whole, ...ways, ...copies))
  100 |       const read = whole ? content : Buffer.concat([content.subarray(0, 65536), content.subarray(-65536)])
  101 |       expect(r.map((d) => [d.path, d.digest]), JSON.stringify(r)).toEqual([...ways, ...copies].map((path) => [path, sha(read)]))
  102 |       return r
  103 |     }
  104 |     const one = await read(true)
  105 |     const marks = one.map((d) => d.mark)
  106 |     console.log(`znaki: ${JSON.stringify(marks)}`)
  107 |     expect(marks[0]).toBeTruthy()
  108 |     expect(new Set(marks.slice(0, ways.length)).size).toBe(1)
  109 |     expect(new Set(marks.slice(ways.length)).size).toBe(1)
  110 |     expect(marks[ways.length]).not.toBe(marks[0])
  111 |     // Reading leaves it alone, also when it goes through the server.
  112 |     await sleep(1500)
  113 |     expect((await read(false)).map((d) => d.mark)).toEqual(marks)
  114 |   } finally {
  115 |     drop()
  116 |   }
  117 | })
  118 | 
  119 | test('a compressed file has the content of the ordinary one', async () => {
  120 |   const text = Buffer.from('to samo zdanie wiele razy '.repeat(80_000))
  121 |   const [plain, ntfs, wof] = [file('zwykly.txt', text), file('ntfs.txt', text), file('wof.txt', text)]
  122 |   run('compact.exe', ['/c', ntfs])
  123 |   run('compact.exe', ['/c', '/exe:xpress4k', wof])
  124 |   expect((await digest(true, plain, ntfs, wof)).map((d) => d.digest)).toEqual([sha(text), sha(text), sha(text)])
  125 | })
  126 | 
  127 | test('the date of the last opening stays', async () => {
  128 |   const path = file('otwarcie.bin', randomBytes(2 * MB))
  129 |   longAgo(path)
  130 |   const before = accessed(path)
  131 |   await digest(false, path)
  132 |   await digest(true, path)
  133 |   await sleep(1500)
  134 |   expect(accessed(path)).toBe(before)
  135 |   // The same reading by another program does leave a trace here: the test can see one.
  136 |   ps(`[IO.File]::ReadAllBytes('${path}') | Out-Null`)
  137 |   await sleep(1500)
  138 |   expect(accessed(path)).not.toBe(before)
  139 | })
  140 | 
  141 | test('with fewer processors than threads that count, whoever works on the computer goes first', async () => {
  142 |   const many = Array.from({ length: 8 }, (_, i) => file(`liczenie${i}.bin`, randomBytes(32 * MB)))
  143 |   const other = Agent.open('helper-test')
  144 |   /** What the priorities of the agent's threads were while it counted, against the usual one of its process: 0 = the same, -1 = one below. */
  145 |   const seen = async (processors: number): Promise<number[]> => {
  146 |     await other.ask('helper.status')
  147 |     const look = spawn('powershell.exe', ['-NoProfile', '-Command', `$p = Get-Process -Id ${other.child.pid}; $seen = @{}; $end = [DateTime]::Now.AddSeconds(5); while ([DateTime]::Now -lt $end) { $p.Refresh(); foreach ($t in $p.Threads) { try { $seen[$t.BasePriority] = 1 } catch {} } }; ($seen.Keys | ForEach-Object { $_ - $p.BasePriority } | Sort-Object) -join ' '`], { stdio: ['ignore', 'pipe', 'inherit'] })
  148 |     let said = ''
  149 |     look.stdout.on('data', (b: Buffer) => (said += b.toString()))
  150 |     const over = new Promise((done) => look.on('close', done))
  151 |     while (look.exitCode === null) {
  152 |       const r = await other.ask('files.digest', { runId: 'test', paths: many, whole: true, processors })
  153 |       expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  154 |     }
  155 |     await over
  156 |     return said.trim().split(/\s+/).map(Number)
  157 |   }
  158 |   try {
  159 |     const few = await seen(2)
  160 |     const enough = await seen(4)
  161 |     console.log(`liczenie, ważność wątków: 2 procesory ${few.join(' ')}, 4 procesory ${enough.join(' ')}`)
> 162 |     expect(few).toContain(-1)
      |                 ^ Error: expect(received).toContain(expected) // indexOf
  163 |     expect(enough).toContain(0)
  164 |     expect(enough).not.toContain(-1)
  165 |   } finally {
  166 |     await other.close()
  167 |   }
  168 | })
  169 | 
  170 | test('a file only in the cloud is not fetched', async () => {
  171 |   const cloud = (...args: string[]): void => {
  172 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', CLOUD], {}, 900_000)
  173 |     if (r.code !== 0) throw new Error(r.out)
  174 |   }
  175 |   cloud('-Zbuduj')
  176 |   try {
  177 |     const path = `${CLOUD}\\tylko w chmurze.bin`
  178 |     const attributes = (): string => ps(`[int][IO.File]::GetAttributes('${path}')`)
  179 |     const before = attributes()
  180 |     const [r] = await digest(true, path)
  181 |     console.log(`chmura: ${JSON.stringify(r)}`)
  182 |     expect(r!.digest).toBeUndefined()
  183 |     expect(r!.code).toBe('odmowa')
  184 |     expect(attributes()).toBe(before)
  185 |   } finally {
  186 |     cloud('-Sprzatnij')
  187 |   }
  188 | })
  189 | 
  190 | test('a program Windows has given an extended attribute is read as any other', async () => {
  191 |   const content = randomBytes(MB)
  192 |   const path = file('uruchomiony.exe', content)
  193 |   const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/atrybut-rozszerzony.ps1'), '-Sciezka', path])
  194 |   if (r.code !== 0) throw new Error(r.out)
  195 |   expect((await digest(true, path))[0]).toMatchObject({ path, size: MB, digest: sha(content) })
  196 | })
  197 | 
  198 | test('what cannot be read says why, and the rest is read', async () => {
  199 |   const good = file('dobry.bin', randomBytes(MB))
  200 |   const busy = file('zajety.bin', randomBytes(MB))
  201 |   mkdirSync(`${DIR}\\folder`)
  202 |   symlinkSync(`${DIR}\\folder`, `${DIR}\\przejscie`, 'junction')
  203 |   file('folder\\w srodku.bin', randomBytes(MB))
  204 |   const hold = ps(`$p = Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile','-Command',"\`$f = [IO.File]::Open('${busy}','Open','ReadWrite','None'); Start-Sleep 60"; Start-Sleep 5; $p.Id`)
  205 |   try {
  206 |     const r = await digest(true, `${DIR}\\nie ma.bin`, busy, `${DIR}\\folder`, `${DIR}\\przejscie\\w srodku.bin`, 'duplikaty\\dobry.bin', good)
  207 |     expect(r.map((d) => d.code)).toEqual(['brak', 'zajete', 'odmowa', 'odmowa', 'argument', undefined])
  208 |     expect(r[5]!.digest).toMatch(/^[0-9a-f]{64}$/)
  209 |   } finally {
  210 |     ps(`Stop-Process -Id ${hold} -Force`)
  211 |   }
  212 | })
  213 | 
  214 | test('many files read at once: every answer stands in the place of its file, and „Przerwij” ends all of them', async () => {
  215 |   // The large ones are read in pieces of 4 MB, two in turn.
  216 |   const large = [3 * MB, 4 * MB, 4 * MB + 1, 8 * MB - 1, 8 * MB, 9 * MB + 5, 12 * MB, 20 * MB + 3, 0]
  217 |   const contents = Array.from({ length: 60 }, (_, k) => randomBytes(k % 7 === 0 ? large[k / 7]! : 1 + k * 1000))
  218 |   const paths = contents.map((b, k) => file(`wiele ${k}.bin`, b))
  219 |   const asked = paths.flatMap((p, k) => (k % 10 === 4 ? [`${DIR}\\nie ma ${k}.bin`, p] : [p]))
  220 |   for (const whole of [true, false]) {
  221 |     const ends = (b: Buffer): Buffer => (whole || b.length <= 131072 ? b : Buffer.concat([b.subarray(0, 65536), b.subarray(-65536)]))
  222 |     const r = await digest(whole, ...asked)
  223 |     expect(r.map((d) => [d.path, d.digest ?? d.code])).toEqual(asked.map((p) => [p, paths.includes(p) ? sha(ends(contents[paths.indexOf(p)]!)) : 'brak']))
  224 |   }
  225 |   const again = Array.from({ length: 200 }, (_, k) => paths[(k % 9) * 7]!)
  226 |   const answer = agent.ask('files.digest', { runId: 'wiele', paths: again, whole: true })
  227 |   await agent.until((l: Line) => l.type === 'digest.progress' && l.runId === 'wiele' && Number(l.bytes) > 0, 60_000)
  228 |   await agent.ask('files.digest.stop', { runId: 'wiele' })
  229 |   expect(await answer).toMatchObject({ ok: false, code: 'brak' })
  230 | })
  231 | 
  232 | test('„Przerwij” ends the reading of a long file; the progress is told', async () => {
  233 |   const path = `${DIR}\\długi.bin`
  234 |   ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${path}'); for ($i = 0; $i -lt 48; $i++) { $s.Write($b, 0, $b.Length) }; $s.Close()`)
  235 |   const answer = agent.ask('files.digest', { runId: 'długie', paths: [path], whole: true })
  236 |   await agent.until((l: Line) => l.type === 'digest.progress' && l.runId === 'długie' && Number(l.bytes) > 0, 60_000)
  237 |   const from = Date.now()
  238 |   await agent.ask('files.digest.stop', { runId: 'długie' })
  239 |   expect(await answer).toMatchObject({ ok: false, code: 'brak' })
  240 |   expect(Date.now() - from).toBeLessThan(5000)
  241 |   rmSync(path)
  242 | })
  243 | 
```