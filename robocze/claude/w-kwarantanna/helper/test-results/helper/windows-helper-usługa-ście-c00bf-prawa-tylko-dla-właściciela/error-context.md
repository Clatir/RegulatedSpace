# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> usługa: ścieżka w cudzysłowie, start na żądanie, prawa tylko dla właściciela
- Location: tests\windows\helper.spec.ts:102:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 0

  Array [
    "SeBackupPrivilege",
    "SeChangeNotifyPrivilege",
    "SeImpersonatePrivilege",
-   "SeRestorePrivilege",
  ]
```

# Test source

```ts
  16  | let stranger: Account
  17  | /** The account that runs the tests: an administrator, signed in to this session. */
  18  | let me: string
  19  | const NEXT = '9.9.9'
  20  | 
  21  | const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
  22  | const install = (build = 'helper-test'): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', owner.sid)
  23  | /** The installed helper of this version, running. */
  24  | async function ready(build = 'helper-test'): Promise<void> {
  25  |   const file = `${TEST.programs}\\rs-service.exe`
  26  |   if (!service(TEST).exists || !existsSync(file) || versionOf(file) !== versionOf(exe(build, 'rs-service'))) {
  27  |     const r = install(build)
  28  |     if (r.code !== 0) throw new Error(`instalacja ${build}: ${r.code} ${r.out}`)
  29  |   }
  30  |   await startService(TEST)
  31  | }
  32  | const wide = (path: string): string => psAs(owner, `[IO.File]::WriteAllText('${path}', 'x'); Say 'zapisane'`)
  33  | 
  34  | test.beforeAll(() => {
  35  |   prepare()
  36  |   owner = makeAccount('rs-wlasciciel')
  37  |   stranger = makeAccount('rs-obcy')
  38  |   me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  39  |   for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) setup(build, 'remove')
  40  | })
  41  | 
  42  | test.afterAll(() => {
  43  |   setup('helper-test', 'remove')
  44  |   setup('helper', 'remove')
  45  |   ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER -ErrorAction SilentlyContinue`)
  46  | })
  47  | 
  48  | test('bez uprawnień administratora rs-setup i rs-admin odmawiają i nic nie zmieniają', () => {
  49  |   const plain = psAs(owner, `foreach ($n in 'rs-setup','rs-admin') { try { [Diagnostics.Process]::Start((New-Object Diagnostics.ProcessStartInfo("${ROOT}\\programy\\helper-test\\$n.exe") -Property @{UseShellExecute=$false})) | Out-Null; Say "$n uruchomiony" } catch { Say "$n $($_.Exception.GetBaseException().NativeErrorCode)" } }`)
  50  |   // 740: Windows itself wants the consent for them (the manifest).
  51  |   expect(plain.split('\n')).toEqual(['rs-setup 740', 'rs-admin 740'])
  52  |   const around = psAs(owner, `
  53  |     $env:__COMPAT_LAYER = 'RunAsInvoker'
  54  |     foreach ($x in @('rs-setup','install'),@('rs-setup','remove'),@('rs-admin','run --ticket 00000000000000000000000000000000 --summary x')) {
  55  |       $i = New-Object Diagnostics.ProcessStartInfo("${ROOT}\\programy\\helper-test\\$($x[0]).exe", $x[1]) -Property @{UseShellExecute=$false; RedirectStandardOutput=$true}
  56  |       $p = [Diagnostics.Process]::Start($i); $o = $p.StandardOutput.ReadToEnd(); $p.WaitForExit(); Say "$($p.ExitCode) $o".Trim()
  57  |     }`)
  58  |   expect(around.split('\n')).toHaveLength(3)
  59  |   for (const l of around.split('\n')) expect(l).toMatch(/^10( |$)/)
  60  |   expect(service(TEST).exists).toBe(false)
  61  |   expect(existsSync(TEST.programs)).toBe(false)
  62  |   expect(existsSync(TEST.data)).toBe(false)
  63  | })
  64  | 
  65  | test('rs-setup przyjmuje tylko swoje polecenia', () => {
  66  |   for (const args of [[], ['format'], ['install', '--test-root'], ['install', '--exec', 'x'], ['remove', 'x']]) expect(setup('helper-test', ...args).code, args.join(' ')).toBe(11)
  67  |   expect(setup('helper-test', 'install', '--test-root', 'C:\\', '--test-owner', owner.sid).code).toBe(22)
  68  |   expect(setup('helper-test', 'install', '--test-root', 'C:\\Windows\\Temp', '--test-owner', owner.sid).code).toBe(22)
  69  |   // The program itself knows no place of a test.
  70  |   expect(setup('helper', 'install', '--test-root', PLACE).code).toBe(11)
  71  |   expect(service(TEST).exists).toBe(false)
  72  | })
  73  | 
  74  | test('instalacja nie używa folderu, który ktoś założył w ProgramData wcześniej', () => {
  75  |   expect(psAs(owner, `New-Item -ItemType Directory '${TEST.data}\\scans' -Force | Out-Null; [IO.File]::WriteAllText('${TEST.data}\\config.json', '{"owner":"${stranger.sid}"}'); icacls '${TEST.data}' /grant '*S-1-1-0:(OI)(CI)F' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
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
  108 |   // Without the part about auditing (S:), which names everyone.
  109 |   const rights = run('sc.exe', ['sdshow', TEST.service]).out.trim().split('S:(')[0]!
  110 |   expect(rights).toContain(`(A;;CCLCRPRC;;;${owner.sid})`)
  111 |   expect(rights).not.toMatch(/;;;(AU|IU|WD|BU|SU)\)/)
  112 |   expect(psAs(owner, `sc.exe config ${TEST.service} binPath= C:\\x.exe | Out-Null; Say $LASTEXITCODE`)).toBe('5')
  113 |   expect(psAs(owner, `sc.exe delete ${TEST.service} | Out-Null; Say $LASTEXITCODE`)).toBe('5')
  114 |   expect(run('sc.exe', ['qc', TEST.service]).out).toBe(c)
  115 |   const privileges = run('sc.exe', ['qprivs', TEST.service]).out
> 116 |   expect(privileges.match(/Se\w+Privilege/g)?.sort()).toEqual(['SeBackupPrivilege', 'SeChangeNotifyPrivilege', 'SeImpersonatePrivilege', 'SeRestorePrivilege'])
      |                                                       ^ Error: expect(received).toEqual(expected) // deep equality
  117 | })
  118 | 
  119 | test('zwykłe konto właściciela: agent uruchamia usługę, skanuje dysk i oddaje wynik', async () => {
  120 |   await ready()
  121 |   await stopService(TEST)
  122 |   const { answers, lines } = agentAs(owner, 'helper-test', [
  123 |     { send: { cmd: 'init' } },
  124 |     { send: { cmd: 'volumes' } },
  125 |     { send: { cmd: 'helper.status' } },
  126 |     { send: { cmd: 'svc', call: { cmd: 'hello' } } },
  127 |     { send: { cmd: 'svc', call: { cmd: 'scan.start', letter: 'C' } }, wait: 'scan.done' },
  128 |     { send: { cmd: 'svc', call: { cmd: 'scan.release', scanId: '$scanId' } } },
  129 |     { send: { cmd: 'svc', call: { cmd: 'scan.release', scanId: '$scanId' } } },
  130 |     { send: { cmd: 'svc', call: { cmd: 'usun', path: 'C:\\Users\\Test' } } },
  131 |     { send: { cmd: 'walk.start', path: 'C:\\', out: 'x', scanId: 's' } },
  132 |     { send: { cmd: 'format' } }
  133 |   ])
  134 |   const [init, volumes, status, hello, started, released, again, unknown, walk, strange] = answers
  135 |   expect(init).toMatchObject({ ok: true })
  136 |   const c = (volumes!.volumes as Line[]).find((v) => v.letter === 'C')
  137 |   expect(c).toMatchObject({ path: 'C:\\', fs: 'NTFS', kind: 'internal', system: true, method: 'mft', clusterBytes: 4096 })
  138 |   expect(Number(c!.usedBytes) + Number(c!.freeBytes)).toBe(c!.totalBytes)
  139 |   expect(status).toMatchObject({ ok: true, state: 'ready', detail: null })
  140 |   expect(status!.installed).toBe(status!.bundled)
  141 |   expect(hello).toMatchObject({ ok: true, test: true, version: status!.installed })
  142 |   expect(started).toMatchObject({ ok: true })
  143 |   const done = lines.find((l) => l.type === 'scan.done')!
  144 |   expect(done).toMatchObject({ scanId: started!.scanId, file: `${TEST.data}\\scans\\${started!.scanId}.rss` })
  145 |   // The account cannot list the folder above, but it can read its own result.
  146 |   expect(done.bytes).toBeGreaterThan(1000)
  147 |   expect(lines.some((l) => l.type === 'scan.progress' && l.scanId === started!.scanId)).toBe(true)
  148 |   expect(released).toMatchObject({ ok: true })
  149 |   expect(existsSync(String(done.file))).toBe(false)
  150 |   expect(again).toMatchObject({ ok: false, code: 'brak' })
  151 |   expect(unknown).toMatchObject({ ok: false, code: 'nieznane' })
  152 |   expect(walk).toMatchObject({ ok: false, code: 'argument' })
  153 |   expect(strange).toMatchObject({ ok: false, code: 'nieznane' })
  154 | })
  155 | 
  156 | test('usługa kończy się sama, gdy nikt nie jest połączony', async () => {
  157 |   await ready()
  158 |   const pipe = await Pipe.open(TEST)
  159 |   await sleep(9000)
  160 |   expect(service(TEST).state).toBe(4)
  161 |   pipe.close()
  162 |   expect(await untilState(TEST, 1, 20_000)).toMatchObject({ state: 1, win32: 0 })
  163 | })
  164 | 
  165 | test('inne konto nie uruchomi usługi ani się z nią nie połączy', async () => {
  166 |   await ready()
  167 |   await stopService(TEST)
  168 |   const steps = [{ send: { cmd: 'helper.status' } }, { send: { cmd: 'svc', call: { cmd: 'hello' } } }]
  169 |   const stopped = agentAs(stranger, 'helper-test', steps).answers
  170 |   expect(stopped[0]).toMatchObject({ ok: true, state: 'error' })
  171 |   expect(stopped[0]!.detail).toContain('inne konto')
  172 |   expect(stopped[1]).toMatchObject({ ok: false, code: 'odmowa' })
  173 |   expect(service(TEST).state).toBe(1)
  174 |   // Somebody holds it, so that it does not end by itself before the accounts have tried.
  175 |   await ready()
  176 |   const holder = await Pipe.open(TEST)
  177 |   const open = `$p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', 'None', 'None'); $p.Connect(3000); Say 'połączone'`
  178 |   expect(psAs(stranger, open)).toMatch(/BŁĄD UnauthorizedAccess/)
  179 |   expect(psAs(owner, open)).toBe('połączone')
  180 |   holder.close()
  181 | })
  182 | 
  183 | test('nikt nie dołoży drugiej instancji potoku', async () => {
  184 |   await ready()
  185 |   const pipe = await Pipe.open(TEST)
  186 |   const second = `$s = New-Object IO.Pipes.NamedPipeServerStream('${TEST.pipe}', 'InOut', 254); Say 'utworzony'`
  187 |   expect(psAs(owner, second)).toMatch(/BŁĄD/)
  188 |   expect(psAs(stranger, second)).toMatch(/BŁĄD/)
  189 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  190 |   pipe.close()
  191 | })
  192 | 
  193 | test('śmieci w potoku: odmowa, a usługa działa dalej', async () => {
  194 |   await ready()
  195 |   const before = service(TEST).pid
  196 |   const pipe = await Pipe.open(TEST)
  197 |   const bad = async (raw: string | Buffer): Promise<Line> => {
  198 |     const from = pipe.lines.length
  199 |     pipe.raw(raw)
  200 |     return pipe.until((l) => pipe.lines.indexOf(l) >= from)
  201 |   }
  202 |   expect(await bad('nie json\n')).toMatchObject({ re: 0, ok: false, code: 'argument' })
  203 |   expect(await bad('[]\n')).toMatchObject({ code: 'argument' })
  204 |   expect(await bad(`${'['.repeat(500_000)}\n`)).toMatchObject({ code: 'argument' })
  205 |   expect(await bad(`{"id":5,"cmd":"hello","a":${'{"a":'.repeat(100_000)}\n`)).toMatchObject({ code: 'argument' })
  206 |   expect(await bad(Buffer.from([0x7b, 0xff, 0xfe, 0x7d, 0x0a]))).toMatchObject({ code: 'argument' })
  207 |   expect(await bad('{"id":5}\n')).toMatchObject({ re: 5, code: 'nieznane' })
  208 |   expect(await bad('{"id":6,"cmd":["hello"]}\n')).toMatchObject({ re: 6, code: 'nieznane' })
  209 |   expect(await bad('{"id":7,"id":8,"cmd":"hello"}\n')).toMatchObject({ code: 'argument' })
  210 |   for (const cmd of ['Hello', 'hello ', 'run', 'svc', 'admin.run', 'scan.start\0']) expect(await pipe.ask(cmd), cmd).toMatchObject({ ok: false, code: 'nieznane' })
  211 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true, pid: before })
  212 |   pipe.close()
  213 | })
  214 | 
  215 | test('linia dłuższa niż 1 MB zamyka tylko to połączenie', async () => {
  216 |   await ready()
```