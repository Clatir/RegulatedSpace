# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: po ciszy, po zabiciu usługi i po zabiciu PresentMona nic nie zostaje
- Location: tests\windows\klatki.spec.ts:244:1

# Error details

```
Error: po 12000 ms zostało: RegulatedSpaceFramesTest                Trace                         Running
```

# Test source

```ts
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
  117 | /** While a session opens or closes, the list itself may fail; that is not „there is none”. */
  118 | function sessions(): string {
  119 |   let r = run('logman.exe', ['query', '-ets'])
  120 |   for (let i = 0; i < 20 && r.code !== 0; i++) r = run('logman.exe', ['query', '-ets'])
  121 |   if (r.code !== 0) throw new Error(`logman: ${r.code} ${r.out}`)
  122 |   return r.out
  123 | }
  124 | /** Neither the process nor its trace session. */
  125 | async function nothingLeft(ms: number): Promise<void> {
  126 |   const end = Date.now() + ms
  127 |   let left = ''
  128 |   do {
  129 |     left = `${running().map((p) => p.id).join()} ${/^RegulatedSpaceFrames.*$/m.exec(sessions())?.[0] ?? ''}`.trim()
  130 |     if (!left) return
  131 |     await sleep(500)
  132 |   } while (Date.now() < end)
> 133 |   throw new Error(`po ${ms} ms zostało: ${left}`)
      |         ^ Error: po 12000 ms zostało: RegulatedSpaceFramesTest                Trace                         Running
  134 | }
  135 | 
  136 | type Row = [number, number, number, number, number]
  137 | /** Asks as the agent does until `enough` or the time is up. */
  138 | async function frames(pipe: Pipe, ms: number, enough: (rows: Row[]) => boolean): Promise<{ rows: Row[]; last: Line }> {
  139 |   const rows: Row[] = []
  140 |   let from = 0
  141 |   for (const end = Date.now() + ms; ; await sleep(500)) {
  142 |     const last = await pipe.ask('frames.take', { from })
  143 |     expect(last).toMatchObject({ ok: true })
  144 |     from = last.next as number
  145 |     rows.push(...(last.rows as Row[]))
  146 |     if (last.ended || enough(rows) || Date.now() > end) return { rows, last }
  147 |   }
  148 | }
  149 | 
  150 | test('klatki: usługa uruchamia PresentMon na LocalService bez uprawnień i oddaje klatki okna, także zacięcie', async () => {
  151 |   const pid = await game(60, 120, 60_000, 300)
  152 |   const pipe = await holdService(TEST)
  153 |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  154 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  155 |   const now = running()
  156 |   expect(now).toHaveLength(1)
  157 |   expect(now[0]!.owner).toMatch(/LOCAL SERVICE$/)
  158 |   expect(sessions()).toContain(SESSION)
  159 |   // Another one may have taken its place meanwhile (ScreenProbe), so it is found anew. Its rights: nothing beyond what every program has.
  160 |   const found = await meanwhile(pipe, psLater(`
  161 |     [Diagnostics.Process]::EnterDebugMode()
  162 |     Add-Type -Namespace Rs -Name T -MemberDefinition '
  163 |       [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(int a, bool i, int p);
  164 |       [DllImport("advapi32.dll", SetLastError=true)] public static extern bool OpenProcessToken(IntPtr p, int a, out IntPtr t);
  165 |       [DllImport("advapi32.dll", SetLastError=true)] public static extern bool GetTokenInformation(IntPtr t, int c, byte[] b, int l, out int n);
  166 |       [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool LookupPrivilegeName(string s, byte[] l, System.Text.StringBuilder n, ref int c);'
  167 |     Get-CimInstance Win32_Process -Filter "ProcessId = $PID" | Out-Null
  168 |     $t = [IntPtr]::Zero; $n = 0; $b = New-Object byte[] 4096
  169 |     $p = Get-CimInstance Win32_Process -Filter "Name like 'PresentMon%'"
  170 |     "$($p.ParentProcessId)"; $p.CommandLine
  171 |     if (-not [Rs.T]::OpenProcessToken([Rs.T]::OpenProcess(0x1000, $false, $p.ProcessId), 8, [ref]$t)) { throw "token: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
  172 |     if (-not [Rs.T]::GetTokenInformation($t, 3, $b, $b.Length, [ref]$n)) { throw 'uprawnienia' }
  173 |     for ($i = 0; $i -lt [BitConverter]::ToInt32($b, 0); $i++) { $c = 200; $s = New-Object Text.StringBuilder 200; [Rs.T]::LookupPrivilegeName($null, [byte[]]$b[(4 + 12 * $i)..(11 + 12 * $i)], $s, [ref]$c) | Out-Null; "$s" }`))
  174 |   const [parent, line, ...rights] = found.split(/\r?\n/)
  175 |   expect(Number(parent)).toBe(service(TEST).pid)
  176 |   expect(line).toContain(`"${INSTALLED}"`)
  177 |   expect(line).toContain('--no_track_input')
  178 |   expect(rights).toEqual(['SeChangeNotifyPrivilege'])
  179 | 
  180 |   // One at a time, whoever asks.
  181 |   const other = await Pipe.open(TEST)
  182 |   expect(await other.ask('frames.start')).toMatchObject({ ok: false, code: 'zajete' })
  183 |   expect(await other.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  184 |   expect(await other.ask('frames.stop')).toMatchObject({ ok: true })
  185 |   expect(running()).toHaveLength(1)
  186 | 
  187 |   const { rows, last } = await frames(pipe, 75_000, (r) => r.some((x) => x[1] === pid && x[2] > 250))
  188 |   const mine = rows.filter((r) => r[1] === pid)
  189 |   const between = mine.map((r) => r[2]).sort((a, b) => a - b)
  190 |   console.log(`${rows.length} klatek, okna ${mine.length}, mediana ${between[between.length >> 1]} ms, najdłuższa ${between.at(-1)} ms, ekran: ${[...new Set(mine.map((r) => (r[3] < 0 ? r[3] : 'ms')))].join()}, why: ${String(last.why)}`)
  191 |   expect(last).toMatchObject({ why: null, ended: false })
  192 |   expect(mine.length).toBeGreaterThan(300)
  193 |   expect(between[between.length >> 1]).toBeGreaterThan(14)
  194 |   expect(between[between.length >> 1]).toBeLessThan(20)
  195 |   expect(between.at(-1)).toBeGreaterThan(280)
  196 |   expect(between.at(-1)).toBeLessThan(600)
  197 |   for (let i = 1; i < mine.length; i++) expect(mine[i]![0]).toBeGreaterThan(mine[i - 1]![0])
  198 | 
  199 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  200 |   await nothingLeft(0)
  201 |   // The place is free again, also when the one who measured simply goes away.
  202 |   expect(await other.ask('frames.start')).toMatchObject({ ok: true })
  203 |   expect(running()).toHaveLength(1)
  204 |   other.close()
  205 |   await nothingLeft(10_000)
  206 |   pipe.close()
  207 | })
  208 | 
  209 | test('klatki: program z innej sesji Windowsa nie dostaje klatek tej', async () => {
  210 |   const pid = await game(60, 200)
  211 |   const out = `${ROOT}\\sesja0.json`
  212 |   writeFileSync(`${ROOT}\\sesja0.cjs`, `
  213 |     const { connect } = require('node:net'), lines = require('node:readline'), fs = require('node:fs')
  214 |     const s = connect('\\\\\\\\.\\\\pipe\\\\${TEST.pipe}'); let id = 0; const wait = {}, rows = []
  215 |     lines.createInterface({ input: s }).on('line', (l) => { const r = JSON.parse(l); wait[r.re]?.(r) })
  216 |     const ask = (cmd, a) => new Promise((r) => { wait[++id] = r; s.write(JSON.stringify({ ...a, cmd, id }) + '\\n') })
  217 |     s.on('connect', async () => {
  218 |       const start = await ask('frames.start'); let from = 0
  219 |       for (let i = 0; i < 40; i++) { const r = await ask('frames.take', { from }); from = r.next; rows.push(...(r.rows ?? [])); await new Promise((d) => setTimeout(d, 500)) }
  220 |       fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ start, rows })); s.end()
  221 |     })
  222 |     s.on('error', (e) => fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ error: String(e) })))`)
  223 |   const hold = await holdService(TEST)
  224 |   ps(`Register-ScheduledTask -TaskName RsSesja0 -Action (New-ScheduledTaskAction -Execute '${PROGRAMS}\\node.exe' -Argument '${ROOT}\\sesja0.cjs') -Principal (New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U) -Force | Out-Null; Start-ScheduledTask RsSesja0`)
  225 |   for (const end = Date.now() + 60_000; !existsSync(out) && Date.now() < end; ) await sleep(500)
  226 |   ps('Unregister-ScheduledTask RsSesja0 -Confirm:$false')
  227 |   const r = JSON.parse(readFileSync(out, 'utf8')) as { start: Line; rows: Row[]; error?: string }
  228 |   expect(r).toMatchObject({ start: { ok: true } })
  229 |   // Everything that shows frames on this machine is in the other session.
  230 |   expect(r.rows).toEqual([])
  231 |   await nothingLeft(10_000)
  232 |   // They were there: PresentMon saw them all the time, and the service kept them for itself.
  233 |   const [, all, own] = /klatki: koniec, odebrane (\d+), z tej sesji Windowsa (\d+)/.exec(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8').split(/\r?\n/).findLast((l) => l.includes('klatki: koniec'))!)!
```