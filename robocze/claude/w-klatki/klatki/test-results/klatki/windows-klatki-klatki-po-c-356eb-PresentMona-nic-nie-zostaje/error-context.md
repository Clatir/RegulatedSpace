# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: po ciszy, po zabiciu usługi i po zabiciu PresentMona nic nie zostaje
- Location: tests\windows\klatki.spec.ts:243:1

# Error details

```
Error: logman: 2147946600 
Data Collector Set                      Type                          Status
-------------------------------------------------------------------------------

Error:
The GUID passed was not recognized as valid by a WMI data provider.

```

# Test source

```ts
  20  | const NEXT = '9.9.9'
  21  | 
  22  | let me: string
  23  | const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
  24  | const install = (build = 'helper-test', ...more: string[]): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', me, ...more)
  25  | 
  26  | test.beforeAll(() => {
  27  |   prepare()
  28  |   me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  29  |   if (!existsSync(WINDOW)) {
  30  |     const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', `/out:${WINDOW}`, resolve('helper/tests/frames-windows/Okno.cs')])
  31  |     if (r.code !== 0) throw new Error(r.out)
  32  |   }
  33  |   if (service(REAL).exists) setup('helper', 'remove')
  34  |   if (service(TEST).exists) setup('helper-test-next', 'remove')
  35  |   const r = install()
  36  |   if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  37  | })
  38  | test.afterAll(() => {
  39  |   setup('helper-test-next', 'remove')
  40  | })
  41  | 
  42  | const games: { child: ChildProcess; said(): string }[] = []
  43  | test.afterEach(async ({}, info) => {
  44  |   for (const g of games.splice(0)) g.child.kill()
  45  |   if (info.status === info.expectedStatus) return
  46  |   const log = `${TEST.data}\\log`
  47  |   // „uzywany-” is what the service keeps open.
  48  |   for (const f of existsSync(log) ? readdirSync(log).filter((n) => n.endsWith('.log')) : []) console.log(`${f}:\n${readFileSync(join(log, f), 'utf8').slice(-4000)}`)
  49  |   console.log(`procesy: ${JSON.stringify(running())}, sesje: ${sessions()}`)
  50  | })
  51  | 
  52  | /** The small „game”; it stands still once when asked. */
  53  | async function game(...args: (string | number)[]): Promise<number> {
  54  |   const child = spawn(WINDOW, args.map(String), { stdio: ['ignore', 'pipe', 'inherit'] })
  55  |   let said = ''
  56  |   games.push({ child, said: () => said })
  57  |   child.stdout.on('data', (b: Buffer) => (said += b.toString()))
  58  |   for (const end = Date.now() + 20_000; !said.includes('\n'); await sleep(100)) if (Date.now() > end) throw new Error('okno testowe się nie pokazało')
  59  |   const first = JSON.parse(said.split('\n')[0]!) as { pid: number; front: boolean }
  60  |   expect(first.front).toBe(true)
  61  |   return first.pid
  62  | }
  63  | 
  64  | /** Quick on purpose: the service ends what nobody asks about for ten seconds, and PowerShell alone may take longer here. */
  65  | const running = (): { id: number; owner: string }[] =>
  66  |   run('tasklist.exe', ['/v', '/fo', 'csv', '/nh', '/fi', 'imagename eq PresentMon*']).out.split(/\r?\n/).filter((l) => l.startsWith('"PresentMon')).map((l) => {
  67  |     const cells = l.slice(1, -1).split('","')
  68  |     return { id: Number(cells[1]), owner: cells[6]! }
  69  |   })
  70  | /** Asks for frames as the agent does while something slow is looked at. */
  71  | async function meanwhile<T>(pipe: Pipe, work: Promise<T>): Promise<T> {
  72  |   let over = false
  73  |   const asking = (async () => {
  74  |     for (; !over; await sleep(500)) expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: true })
  75  |   })()
  76  |   try {
  77  |     return await work
  78  |   } finally {
  79  |     over = true
  80  |     await asking
  81  |   }
  82  | }
  83  | /**
  84  |  * What the recording costs, in cycles: what works in short bursts between two ticks of the clock is hardly seen in the
  85  |  * processor time Windows counts.
  86  |  */
  87  | async function cost(agent: Agent): Promise<number> {
  88  |   const { ms: took, spent } = JSON.parse(await psLater(`
  89  |     [Diagnostics.Process]::EnterDebugMode()
  90  |     Add-Type -Namespace Rs -Name C -MemberDefinition '[DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool i, int p); [DllImport("kernel32.dll", SetLastError=true)] public static extern bool QueryProcessCycleTime(IntPtr p, out ulong c);'
  91  |     $mhz = (Get-ItemProperty 'HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0').'~MHz'
  92  |     $all = @(Get-Process rs-service, PresentMon*) + @(Get-Process -Id ${agent.child.pid})
  93  |     $open = @($all | % { [Rs.C]::OpenProcess(0x1000, $false, $_.Id) })
  94  |     function Cycles { foreach ($h in $open) { $c = [uint64]0; if (-not [Rs.C]::QueryProcessCycleTime($h, [ref]$c)) { throw "cykle: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }; $c } }
  95  |     $t = [Diagnostics.Stopwatch]::StartNew(); $a = @(Cycles); Start-Sleep -Seconds 15; $b = @(Cycles); $ms = $t.ElapsedMilliseconds
  96  |     $r = @{}; for ($i = 0; $i -lt $all.Count; $i++) { $r[$all[$i].Name] = [math]::Round(($b[$i] - $a[$i]) / $mhz / 1000) }
  97  |     ConvertTo-Json -Compress @{ ms = $ms; spent = $r }`)) as { ms: number; spent: Record<string, number> }
  98  |   const share = Object.values(spent).reduce((x, y) => x + y, 0) / took / 6
  99  |   console.log(`nagrywanie z klatkami: ${JSON.stringify(spent)} ms procesora na ${took} ms, czyli ${(100 * share).toFixed(2)}% z sześciu rdzeni`)
  100 |   expect(Object.keys(spent)).toHaveLength(3)
  101 |   return share
  102 | }
  103 | /** Starts recording and waits until it is known how frames can be read on this machine. */
  104 | async function record(agent: Agent): Promise<void> {
  105 |   expect(await agent.ask('rec.start', { frames: true })).toMatchObject({ ok: true })
  106 |   await agent.until((l) => l.type === 'rec.frames' && l.on === true, 40_000)
  107 |   await sleep(16_000)
  108 | }
  109 | async function saved(agent: Agent, name: string): Promise<Recording> {
  110 |   const out = join(ROOT, name)
  111 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  112 |   const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  113 |   const { rows, ...about } = rec.frames!
  114 |   console.log(`${rows.length} klatek, ${rows[0]?.[0]}–${rows.at(-1)?.[0]} ms, skrót ${rec.markedAt} ms, ${JSON.stringify(about)}`)
  115 |   return rec
  116 | }
  117 | const sessions = (): string => {
  118 |   const r = run('logman.exe', ['query', '-ets'])
  119 |   // No answer is not „there is none”.
> 120 |   if (r.code !== 0) throw new Error(`logman: ${r.code} ${r.out}`)
      |                           ^ Error: logman: 2147946600 
  121 |   return r.out
  122 | }
  123 | /** Neither the process nor its trace session. */
  124 | async function nothingLeft(ms: number): Promise<void> {
  125 |   const end = Date.now() + ms
  126 |   let left = ''
  127 |   do {
  128 |     left = `${running().map((p) => p.id).join()} ${/^RegulatedSpaceFrames.*$/m.exec(sessions())?.[0] ?? ''}`.trim()
  129 |     if (!left) return
  130 |     await sleep(500)
  131 |   } while (Date.now() < end)
  132 |   throw new Error(`po ${ms} ms zostało: ${left}`)
  133 | }
  134 | 
  135 | type Row = [number, number, number, number, number]
  136 | /** Asks as the agent does until `enough` or the time is up. */
  137 | async function frames(pipe: Pipe, ms: number, enough: (rows: Row[]) => boolean): Promise<{ rows: Row[]; last: Line }> {
  138 |   const rows: Row[] = []
  139 |   let from = 0
  140 |   for (const end = Date.now() + ms; ; await sleep(500)) {
  141 |     const last = await pipe.ask('frames.take', { from })
  142 |     expect(last).toMatchObject({ ok: true })
  143 |     from = last.next as number
  144 |     rows.push(...(last.rows as Row[]))
  145 |     if (last.ended || enough(rows) || Date.now() > end) return { rows, last }
  146 |   }
  147 | }
  148 | 
  149 | test('klatki: usługa uruchamia PresentMon na LocalService bez uprawnień i oddaje klatki okna, także zacięcie', async () => {
  150 |   const pid = await game(60, 120, 60_000, 300)
  151 |   const pipe = await holdService(TEST)
  152 |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  153 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  154 |   const now = running()
  155 |   expect(now).toHaveLength(1)
  156 |   expect(now[0]!.owner).toMatch(/LOCAL SERVICE$/)
  157 |   expect(sessions()).toContain(SESSION)
  158 |   // Another one may have taken its place meanwhile (ScreenProbe), so it is found anew. Its rights: nothing beyond what every program has.
  159 |   const found = await meanwhile(pipe, psLater(`
  160 |     [Diagnostics.Process]::EnterDebugMode()
  161 |     Add-Type -Namespace Rs -Name T -MemberDefinition '
  162 |       [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool i, int p);
  163 |       [DllImport("advapi32.dll", SetLastError=true)] public static extern bool OpenProcessToken(IntPtr p, int a, out IntPtr t);
  164 |       [DllImport("advapi32.dll", SetLastError=true)] public static extern bool GetTokenInformation(IntPtr t, int c, byte[] b, int l, out int n);
  165 |       [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool LookupPrivilegeName(string s, byte[] l, System.Text.StringBuilder n, ref int c);'
  166 |     Get-CimInstance Win32_Process -Filter "ProcessId = $PID" | Out-Null
  167 |     $t = [IntPtr]::Zero; $n = 0; $b = New-Object byte[] 4096
  168 |     $p = Get-CimInstance Win32_Process -Filter "Name like 'PresentMon%'"
  169 |     "$($p.ParentProcessId)"; $p.CommandLine
  170 |     if (-not [Rs.T]::OpenProcessToken([Rs.T]::OpenProcess(0x1000, $false, $p.ProcessId), 8, [ref]$t)) { throw "token: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
  171 |     if (-not [Rs.T]::GetTokenInformation($t, 3, $b, $b.Length, [ref]$n)) { throw 'uprawnienia' }
  172 |     for ($i = 0; $i -lt [BitConverter]::ToInt32($b, 0); $i++) { $c = 200; $s = New-Object Text.StringBuilder 200; [Rs.T]::LookupPrivilegeName($null, [byte[]]$b[(4 + 12 * $i)..(11 + 12 * $i)], $s, [ref]$c) | Out-Null; "$s" }`))
  173 |   const [parent, line, ...rights] = found.split(/\r?\n/)
  174 |   expect(Number(parent)).toBe(service(TEST).pid)
  175 |   expect(line).toContain(`"${INSTALLED}"`)
  176 |   expect(line).toContain('--no_track_input')
  177 |   expect(rights).toEqual(['SeChangeNotifyPrivilege'])
  178 | 
  179 |   // One at a time, whoever asks.
  180 |   const other = await Pipe.open(TEST)
  181 |   expect(await other.ask('frames.start')).toMatchObject({ ok: false, code: 'zajete' })
  182 |   expect(await other.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  183 |   expect(await other.ask('frames.stop')).toMatchObject({ ok: true })
  184 |   expect(running()).toHaveLength(1)
  185 | 
  186 |   const { rows, last } = await frames(pipe, 75_000, (r) => r.some((x) => x[1] === pid && x[2] > 250))
  187 |   const mine = rows.filter((r) => r[1] === pid)
  188 |   const between = mine.map((r) => r[2]).sort((a, b) => a - b)
  189 |   console.log(`${rows.length} klatek, okna ${mine.length}, mediana ${between[between.length >> 1]} ms, najdłuższa ${between.at(-1)} ms, ekran: ${[...new Set(mine.map((r) => (r[3] < 0 ? r[3] : 'ms')))].join()}, why: ${String(last.why)}`)
  190 |   expect(last).toMatchObject({ why: null, ended: false })
  191 |   expect(mine.length).toBeGreaterThan(300)
  192 |   expect(between[between.length >> 1]).toBeGreaterThan(14)
  193 |   expect(between[between.length >> 1]).toBeLessThan(20)
  194 |   expect(between.at(-1)).toBeGreaterThan(280)
  195 |   expect(between.at(-1)).toBeLessThan(600)
  196 |   for (let i = 1; i < mine.length; i++) expect(mine[i]![0]).toBeGreaterThan(mine[i - 1]![0])
  197 | 
  198 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  199 |   await nothingLeft(0)
  200 |   // The place is free again, also when the one who measured simply goes away.
  201 |   expect(await other.ask('frames.start')).toMatchObject({ ok: true })
  202 |   expect(running()).toHaveLength(1)
  203 |   other.close()
  204 |   await nothingLeft(10_000)
  205 |   pipe.close()
  206 | })
  207 | 
  208 | test('klatki: program z innej sesji Windowsa nie dostaje klatek tej', async () => {
  209 |   const pid = await game(60, 200)
  210 |   const out = `${ROOT}\\sesja0.json`
  211 |   writeFileSync(`${ROOT}\\sesja0.cjs`, `
  212 |     const { connect } = require('node:net'), lines = require('node:readline'), fs = require('node:fs')
  213 |     const s = connect('\\\\\\\\.\\\\pipe\\\\${TEST.pipe}'); let id = 0; const wait = {}, rows = []
  214 |     lines.createInterface({ input: s }).on('line', (l) => { const r = JSON.parse(l); wait[r.re]?.(r) })
  215 |     const ask = (cmd, a) => new Promise((r) => { wait[++id] = r; s.write(JSON.stringify({ ...a, cmd, id }) + '\\n') })
  216 |     s.on('connect', async () => {
  217 |       const start = await ask('frames.start'); let from = 0
  218 |       for (let i = 0; i < 40; i++) { const r = await ask('frames.take', { from }); from = r.next; rows.push(...(r.rows ?? [])); await new Promise((d) => setTimeout(d, 500)) }
  219 |       fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ start, rows })); s.end()
  220 |     })
```