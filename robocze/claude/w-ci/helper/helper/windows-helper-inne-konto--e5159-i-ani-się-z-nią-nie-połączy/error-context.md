# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> inne konto nie uruchomi usługi ani się z nią nie połączy
- Location: tests\windows\helper.spec.ts:162:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

- Expected  - 0
+ Received  + 1

+ gotowe
  połączone
```

# Test source

```ts
  76  |   const r = install()
  77  |   expect(r.code, r.out).toBe(0)
  78  |   const old = aside(TEST)
  79  |   expect(old).toHaveLength(1)
  80  |   expect(readFileSync(`${old[0]}\\config.json`, 'utf8')).toContain(stranger.sid)
  81  |   expect(JSON.parse(readFileSync(`${TEST.data}\\config.json`, 'utf8'))).toEqual({ owner: owner.sid, testRoot: PLACE })
  82  |   ps(`Remove-Item -Recurse -Force '${old[0]}'`)
  83  | })
  84  | 
  85  | test('foldery pomocnika: właściciel, prawa i brak zapisu ze zwykłego konta', async () => {
  86  |   await ready()
  87  |   const full = '(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)'
  88  |   for (const [d, rest] of [[TEST.data, ''], [TEST.programs, '(A;OICI;0x1200a9;;;BU)'], [`${TEST.data}\\scans`, `(A;OICI;0x1200a9;;;${owner.sid})`], ...['tickets', 'journal', 'log'].map((s) => [`${TEST.data}\\${s}`, ''])] as [string, string][]) {
  89  |     const s = sddl(d)
  90  |     expect(s.slice(0, 4), d).toBe('O:BA')
  91  |     // Protected: nothing comes from the folder above.
  92  |     expect(s.slice(s.indexOf('D:')), d).toMatch(/^D:P(AI)?\(/)
  93  |     expect(s.slice(s.indexOf('(')), d).toBe(full + rest)
  94  |   }
  95  |   for (const d of [TEST.programs, TEST.data, ...['scans', 'tickets', 'journal', 'log'].map((s) => `${TEST.data}\\${s}`)]) expect(wide(`${d}\\x.dll`), d).toMatch(/BŁĄD UnauthorizedAccess/)
  96  |   expect(wide(`${TEST.programs}\\rs-service.exe`)).toMatch(/BŁĄD/)
  97  |   expect(psAs(owner, `Get-ChildItem '${TEST.data}\\tickets' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
  98  |   expect(psAs(owner, `Rename-Item '${TEST.data}' 'inny'; Say 'zmienione'`)).toMatch(/BŁĄD/)
  99  |   expect(psAs(stranger, `Get-ChildItem '${TEST.data}\\scans' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
  100 | })
  101 | 
  102 | test('usługa: ścieżka w cudzysłowie, start na żądanie, prawa tylko dla właściciela', async () => {
  103 |   await ready()
  104 |   const c = run('sc.exe', ['qc', TEST.service]).out
  105 |   expect(c).toContain(`"${TEST.programs}\\rs-service.exe"`)
  106 |   expect(c).toMatch(/START_TYPE\s*: 3/)
  107 |   expect(c).toMatch(/SERVICE_START_NAME\s*: LocalSystem/)
  108 |   const rights = run('sc.exe', ['sdshow', TEST.service]).out.trim()
  109 |   expect(rights).toContain(`(A;;CCLCRPRC;;;${owner.sid})`)
  110 |   expect(rights).not.toMatch(/;;;(AU|IU|WD|BU|SU)\)/)
  111 |   expect(psAs(owner, `sc.exe config ${TEST.service} binPath= C:\\x.exe | Out-Null; Say $LASTEXITCODE`)).toBe('5')
  112 |   expect(psAs(owner, `sc.exe delete ${TEST.service} | Out-Null; Say $LASTEXITCODE`)).toBe('5')
  113 |   expect(run('sc.exe', ['qc', TEST.service]).out).toBe(c)
  114 |   const privileges = run('sc.exe', ['qprivs', TEST.service]).out
  115 |   expect(privileges.match(/Se\w+Privilege/g)?.sort()).toEqual(['SeBackupPrivilege', 'SeChangeNotifyPrivilege'])
  116 | })
  117 | 
  118 | test('zwykłe konto właściciela: agent uruchamia usługę, skanuje dysk i oddaje wynik', async () => {
  119 |   await ready()
  120 |   await stopService(TEST)
  121 |   const { answers, lines } = agentAs(owner, 'helper-test', [
  122 |     { send: { cmd: 'init' } },
  123 |     { send: { cmd: 'volumes' } },
  124 |     { send: { cmd: 'helper.status' } },
  125 |     { send: { cmd: 'svc', call: { cmd: 'hello' } } },
  126 |     { send: { cmd: 'svc', call: { cmd: 'scan.start', letter: 'C' } }, wait: 'scan.done' },
  127 |     { send: { cmd: 'svc', call: { cmd: 'scan.release', scanId: '$scanId' } } },
  128 |     { send: { cmd: 'svc', call: { cmd: 'scan.release', scanId: '$scanId' } } },
  129 |     { send: { cmd: 'svc', call: { cmd: 'usun', path: 'C:\\Users\\Test' } } },
  130 |     { send: { cmd: 'walk.start', path: 'C:\\', out: 'x' } },
  131 |     { send: { cmd: 'format' } }
  132 |   ])
  133 |   const [init, volumes, status, hello, started, released, again, unknown, walk, strange] = answers
  134 |   expect(init).toMatchObject({ ok: true })
  135 |   const c = (volumes!.volumes as Line[]).find((v) => v.letter === 'C')
  136 |   expect(c).toMatchObject({ path: 'C:\\', fs: 'NTFS', kind: 'internal', system: true, method: 'mft', clusterBytes: 4096 })
  137 |   expect(Number(c!.usedBytes) + Number(c!.freeBytes)).toBe(c!.totalBytes)
  138 |   expect(status).toMatchObject({ ok: true, state: 'ready', detail: null })
  139 |   expect(status!.installed).toBe(status!.bundled)
  140 |   expect(hello).toMatchObject({ ok: true, test: true, version: status!.installed })
  141 |   expect(started).toMatchObject({ ok: true })
  142 |   const done = lines.find((l) => l.type === 'scan.done')!
  143 |   expect(done).toMatchObject({ scanId: started!.scanId, file: `${TEST.data}\\scans\\${started!.scanId}.rss` })
  144 |   expect(lines.some((l) => l.type === 'scan.progress' && l.scanId === started!.scanId)).toBe(true)
  145 |   expect(released).toMatchObject({ ok: true })
  146 |   expect(existsSync(String(done.file))).toBe(false)
  147 |   expect(again).toMatchObject({ ok: false, code: 'brak' })
  148 |   expect(unknown).toMatchObject({ ok: false, code: 'nieznane' })
  149 |   expect(walk).toMatchObject({ ok: false, code: 'argument' })
  150 |   expect(strange).toMatchObject({ ok: false, code: 'nieznane' })
  151 | })
  152 | 
  153 | test('usługa kończy się sama, gdy nikt nie jest połączony', async () => {
  154 |   await ready()
  155 |   const pipe = await Pipe.open(TEST)
  156 |   await sleep(9000)
  157 |   expect(service(TEST).state).toBe(4)
  158 |   pipe.close()
  159 |   expect(await untilState(TEST, 1, 20_000)).toMatchObject({ state: 1, win32: 0 })
  160 | })
  161 | 
  162 | test('inne konto nie uruchomi usługi ani się z nią nie połączy', async () => {
  163 |   await ready()
  164 |   await stopService(TEST)
  165 |   const steps = [{ send: { cmd: 'helper.status' } }, { send: { cmd: 'svc', call: { cmd: 'hello' } } }]
  166 |   const stopped = agentAs(stranger, 'helper-test', steps).answers
  167 |   expect(stopped[0]).toMatchObject({ ok: true, state: 'error' })
  168 |   expect(stopped[0]!.detail).toContain('inne konto')
  169 |   expect(stopped[1]).toMatchObject({ ok: false, code: 'odmowa' })
  170 |   expect(service(TEST).state).toBe(1)
  171 |   // Somebody holds it, so that it does not end by itself before the accounts have tried.
  172 |   await ready()
  173 |   const holder = await Pipe.open(TEST)
  174 |   const open = `$p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', 'None', 'None'); $p.Connect(3000); Say 'połączone'`
  175 |   expect(psAs(stranger, open)).toMatch(/BŁĄD UnauthorizedAccess/)
> 176 |   expect(psAs(owner, open)).toBe('połączone')
      |                             ^ Error: expect(received).toBe(expected) // Object.is equality
  177 |   holder.close()
  178 | })
  179 | 
  180 | test('nikt nie dołoży drugiej instancji potoku', async () => {
  181 |   await ready()
  182 |   const pipe = await Pipe.open(TEST)
  183 |   const second = `$s = New-Object IO.Pipes.NamedPipeServerStream('${TEST.pipe}', 'InOut', 254); Say 'utworzony'`
  184 |   expect(psAs(owner, second)).toMatch(/BŁĄD/)
  185 |   expect(psAs(stranger, second)).toMatch(/BŁĄD/)
  186 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  187 |   pipe.close()
  188 | })
  189 | 
  190 | test('śmieci w potoku: odmowa, a usługa działa dalej', async () => {
  191 |   await ready()
  192 |   const before = service(TEST).pid
  193 |   const pipe = await Pipe.open(TEST)
  194 |   const bad = async (raw: string | Buffer): Promise<Line> => {
  195 |     const from = pipe.lines.length
  196 |     pipe.raw(raw)
  197 |     return pipe.until((l) => pipe.lines.indexOf(l) >= from)
  198 |   }
  199 |   expect(await bad('nie json\n')).toMatchObject({ re: 0, ok: false, code: 'argument' })
  200 |   expect(await bad('[]\n')).toMatchObject({ code: 'argument' })
  201 |   expect(await bad(`${'['.repeat(500_000)}\n`)).toMatchObject({ code: 'argument' })
  202 |   expect(await bad(`{"id":5,"cmd":"hello","a":${'{"a":'.repeat(100_000)}\n`)).toMatchObject({ code: 'argument' })
  203 |   expect(await bad(Buffer.from([0x7b, 0xff, 0xfe, 0x7d, 0x0a]))).toMatchObject({ code: 'argument' })
  204 |   expect(await bad('{"id":5}\n')).toMatchObject({ re: 5, code: 'nieznane' })
  205 |   expect(await bad('{"id":6,"cmd":["hello"]}\n')).toMatchObject({ re: 6, code: 'nieznane' })
  206 |   expect(await bad('{"id":7,"id":8,"cmd":"hello"}\n')).toMatchObject({ code: 'argument' })
  207 |   for (const cmd of ['Hello', 'hello ', 'run', 'svc', 'admin.run', 'scan.start\0']) expect(await pipe.ask(cmd), cmd).toMatchObject({ ok: false, code: 'nieznane' })
  208 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true, pid: before })
  209 |   pipe.close()
  210 | })
  211 | 
  212 | test('linia dłuższa niż 1 MB zamyka tylko to połączenie', async () => {
  213 |   await ready()
  214 |   const good = await Pipe.open(TEST)
  215 |   const long = await Pipe.open(TEST)
  216 |   long.raw(`{"id":1,"cmd":"hello","x":"${'a'.repeat(1024 * 1024)}"}\n`)
  217 |   expect(await long.gone()).toBe(true)
  218 |   expect(long.lines.filter((l) => l.ok)).toEqual([])
  219 |   const edge = `{"id":77,"cmd":"hello","x":"`
  220 |   good.raw(`${edge}${'a'.repeat(1024 * 1024 - edge.length - 2)}"}\n`)
  221 |   expect(await good.until((l) => l.re === 77)).toMatchObject({ ok: true })
  222 |   good.close()
  223 | })
  224 | 
  225 | test('milczący, urwany i nieczytający klient nie wstrzymuje innych', async () => {
  226 |   await ready()
  227 |   const silent = await Pipe.open(TEST)
  228 |   const half = await Pipe.open(TEST)
  229 |   half.raw('{"id":1,"cmd":"he')
  230 |   const deaf = await Pipe.open(TEST)
  231 |   deaf.socket.pause()
  232 |   for (let i = 0; i < 4000; i++) deaf.raw(`{"id":${i},"cmd":"hello"}\n`)
  233 |   const good = await Pipe.open(TEST)
  234 |   for (let i = 0; i < 20; i++) expect(await good.ask('hello', {}, 2000)).toMatchObject({ ok: true })
  235 |   // More clients than places: the newest always gets in, one of the silent ones goes.
  236 |   const crowd: Pipe[] = []
  237 |   for (let i = 0; i < 12; i++) {
  238 |     crowd.push(await Pipe.open(TEST))
  239 |     expect(await crowd[i]!.ask('hello', {}, 5000)).toMatchObject({ ok: true })
  240 |   }
  241 |   expect(await silent.gone()).toBe(true)
  242 |   for (const p of [silent, half, deaf, good, ...crowd]) p.close()
  243 | })
  244 | 
  245 | test('scan.start przyjmuje tylko literę wewnętrznego dysku NTFS', async () => {
  246 |   await ready()
  247 |   const pipe = await Pipe.open(TEST)
  248 |   for (const letter of ['c', 'C:', 'C:\\', '', '..', '\\\\.\\PhysicalDrive0', 'CD', 7, null]) expect(await pipe.ask('scan.start', { letter }), String(letter)).toMatchObject({ ok: false, code: 'argument' })
  249 |   expect(await pipe.ask('scan.start', { letter: 'Q' })).toMatchObject({ ok: false, code: 'brak' })
  250 |   ps(`subst X: '${ROOT}'`)
  251 |   ps(`$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value; New-SmbShare -Name rs-test -Path '${ROOT}' -ReadAccess $all | Out-Null; net use Y: \\\\localhost\\rs-test | Out-Null`)
  252 |   try {
  253 |     for (const letter of ['X', 'Y']) expect((await pipe.ask('scan.start', { letter })).code, letter).toMatch(/^(brak|odmowa)$/)
  254 |     const agent = Agent.open('helper-test')
  255 |     const list = (await agent.ask('volumes')).volumes as Line[]
  256 |     expect(list.map((v) => v.letter)).not.toContain('X')
  257 |     expect(list.find((v) => v.letter === 'Y')).toMatchObject({ kind: 'network', method: 'walk', path: 'Y:\\' })
  258 |     await agent.close()
  259 |   } finally {
  260 |     ps(`subst X: /d; net use Y: /delete /y | Out-Null; Remove-SmbShare rs-test -Force`)
  261 |   }
  262 |   if (existsSync('D:\\')) expect(await pipe.ask('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'odmowa-test' })
  263 |   pipe.close()
  264 | })
  265 | 
  266 | test('skan: jeden naraz, przerwanie, rozłączenie klienta i cudze numery', async () => {
  267 |   const files = (): string[] => readdirSync(`${TEST.data}\\scans`)
  268 |   await ready()
  269 |   const pipe = await Pipe.open(TEST)
  270 |   const first = await pipe.ask('scan.start', { letter: 'C' })
  271 |   expect(first).toMatchObject({ ok: true })
  272 |   await pipe.until((l) => l.type === 'scan.progress')
  273 |   const other = await Pipe.open(TEST)
  274 |   expect(await other.ask('scan.start', { letter: 'C' })).toMatchObject({ ok: false, code: 'zajete' })
  275 |   expect(await other.ask('scan.cancel', { scanId: '0'.repeat(32) })).toMatchObject({ ok: false, code: 'brak' })
  276 |   expect(await pipe.ask('scan.cancel', { scanId: first.scanId })).toMatchObject({ ok: true })
```