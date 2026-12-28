# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-odczyt.spec.ts >> processes: what may be done with each is read once, so a sample every few seconds costs next to nothing
- Location: tests\windows\system-odczyt.spec.ts:151:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
    "Microsoft Defender Antimalware Service",
    "nie",
-   3792,
+   2352,
  ]
```

# Test source

```ts
  77  |   expect(theirs.filter((t) => ours.get(t.p)!.enabled !== t.on || ours.get(t.p)!.hidden !== t.hidden).map((t) => t.p)).toEqual([])
  78  |   expect(ours.get('\\RS test\\ukryte')).toMatchObject({ hidden: true, enabled: true, atStart: true, microsoft: false, command: 'C:\\Windows\\System32\\cmd.exe /c exit', lastRun: null })
  79  |   expect(ours.get('\\RS test\\wyłączone')).toMatchObject({ enabled: false, atStart: false, nextRun: null })
  80  | })
  81  | 
  82  | test('services have the names, the start and the state Windows gives them', async () => {
  83  |   const { entries, gaps } = await list<ServiceEntry>('services.list')
  84  |   expect(gaps).toEqual([])
  85  |   const theirs = json<{ Name: string; DisplayName: string; StartMode: string; State: string; ProcessId: number; DelayedAutoStart: boolean }>('Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, ProcessId, DelayedAutoStart')
  86  |   expect(theirs.length).toBeGreaterThan(100)
  87  |   const ours = new Map(entries.map((e) => [e.key.toLowerCase(), e]))
  88  |   const wrong: string[] = []
  89  |   let states = 0
  90  |   for (const t of theirs) {
  91  |     // Windows lists the copy a user's service has for this logon; ours lists the service it was made from.
  92  |     const copy = /^(.+)_[0-9a-f]+$/i.exec(t.Name)?.[1]?.toLowerCase()
  93  |     const copied = copy !== undefined && ours.has(copy)
  94  |     const o = ours.get(copied ? copy : t.Name.toLowerCase())
  95  |     if (!o) { wrong.push(`brak ${t.Name}`); continue }
  96  |     const start = t.StartMode === 'Auto' ? (t.DelayedAutoStart ? 'delayed' : 'auto') : t.StartMode === 'Disabled' ? 'disabled' : 'manual'
  97  |     if (o.start !== start) wrong.push(`${t.Name}: start ${o.start}, Windows ${start}`)
  98  |     if (o.name !== (copied ? t.DisplayName.replace(/_[0-9a-f]+$/i, '') : t.DisplayName)) wrong.push(`${t.Name}: nazwa „${o.name}”, Windows „${t.DisplayName}”`)
  99  |     // A service can start or stop between the two lists.
  100 |     if (!copied && !theirs.some((x) => x.Name.toLowerCase().startsWith(`${t.Name.toLowerCase()}_`)) && o.running !== (t.State !== 'Stopped')) states++
  101 |   }
  102 |   expect(wrong).toEqual([])
  103 |   expect(states).toBeLessThan(8)
  104 |   expect(ours.get('windefend')).toMatchObject({ changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  105 |   expect(ours.get('wuauserv')).toMatchObject({ windows: true, changeable: 'nie' })
  106 |   // Waiting for the owner's word (D20): every one of the short list is still refused.
  107 |   for (const key of ['sysmain', 'spooler', 'diagtrack']) if (ours.has(key)) expect(ours.get(key), key).toMatchObject({ windows: true, changeable: 'nie', only: null, why: expect.stringContaining('czeka na zatwierdzenie') })
  108 | })
  109 | 
  110 | test('processes: what is busy shows as busy, and the sum is the memory and the processor Windows gives', async () => {
  111 |   const loops = spawn('node', ['-e', 'for (;;) { }'], { stdio: 'ignore' })
  112 |   // In pieces, as programs do: Windows counts a write when it ends, and one of 300 MB can outlast the sample.
  113 |   const writes = spawn('node', ['-e', 'const b = Buffer.alloc(300 * 1024 * 1024, 7); const fs = require("fs"); const f = fs.openSync(process.env.TEMP + "/rs-pisanie.bin", "w"); for (let at = 0; ; at = (at + 4194304) % b.length) fs.writeSync(f, b, at, Math.min(4194304, b.length - at), at)'], { stdio: 'ignore' })
  114 |   // The machine of CI is busy and its memory moves by hundreds of megabytes: Windows is asked on both sides of our sample.
  115 |   const windows = (): { total: number; used: number } => {
  116 |     const w = json<{ T: number; F: number }>('Get-CimInstance Win32_OperatingSystem | Select-Object @{n="T";e={$_.TotalVisibleMemorySize}}, @{n="F";e={$_.FreePhysicalMemory}}')[0]!
  117 |     return { total: w.T * 1024, used: (w.T - w.F) * 1024 }
  118 |   }
  119 |   try {
  120 |     await new Promise((r) => setTimeout(r, 6000))
  121 |     const earlier = windows()
  122 |     const before = Date.now()
  123 |     const s = (await agent.ask('processes.sample', { ms: 2000 })) as unknown as ProcessSample
  124 |     const cores = Number(process.env.NUMBER_OF_PROCESSORS)
  125 |     const loop = s.rows.find((r) => r.pid === loops.pid)!
  126 |     // One endless loop is one logical processor.
  127 |     expect(loop.cpuPercent).toBeGreaterThan(50 / cores)
  128 |     expect(loop.cpuPercent).toBeLessThan(150 / cores)
  129 |     const writer = s.rows.find((r) => r.pid === writes.pid)!
  130 |     expect(writer.writeBytesPerSec).toBeGreaterThan(10e6)
  131 |     expect(writer.memoryBytes).toBeGreaterThan(290 * 1024 ** 2)
  132 |     expect(writer.program!.toLowerCase()).toContain('node.exe')
  133 |     expect(s.ms).toBeGreaterThanOrEqual(1900)
  134 |     const total = s.rows.reduce((a, r) => a + r.cpuPercent, 0)
  135 |     expect(Math.abs(total - s.cpuPercent)).toBeLessThan(12)
  136 |     const later = windows()
  137 |     expect(s.memoryTotal).toBe(later.total)
  138 |     expect(s.memoryUsed).toBeGreaterThan(Math.min(earlier.used, later.used) - 400 * 1024 ** 2)
  139 |     expect(s.memoryUsed).toBeLessThan(Math.max(earlier.used, later.used) + 400 * 1024 ** 2)
  140 |     // Every process that was there before the sample and still is; a busy machine starts new ones all the time.
  141 |     const theirsNow = json<{ Id: number; At: number; Name: string }>('Get-CimInstance Win32_Process | Where-Object CreationDate | Select-Object @{n="Id";e={$_.ProcessId}}, Name, @{n="At";e={([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}')
  142 |     const ours = new Set(s.rows.map((r) => r.pid))
  143 |     expect(theirsNow.length).toBeGreaterThan(20)
  144 |     expect(theirsNow.filter((p) => p.Id !== 0 && p.At < before && !ours.has(p.Id))).toEqual([])
  145 |   } finally {
  146 |     loops.kill()
  147 |     writes.kill()
  148 |   }
  149 | })
  150 | 
  151 | test('processes: what may be done with each is read once, so a sample every few seconds costs next to nothing', async () => {
  152 |   const cpu = (): number => Number(ps(`[Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture; (Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds`))
  153 |   let rows: ProcessRow[] = []
  154 |   const cost = async (n: number): Promise<number> => {
  155 |     const before = cpu()
  156 |     for (let i = 0; i < n; i++) rows = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  157 |     return (cpu() - before) / n
  158 |   }
  159 |   const [first, later] = [await cost(1), await cost(30)]
  160 |   console.log(`koszt próbki: pierwsza ${first} ms, następne ${later} ms procesora, procesów ${rows.length}`)
  161 |   // Of one processor, when the window asks every 3 s: less than 2%.
  162 |   expect(later).toBeLessThan(60)
  163 | 
  164 |   for (const r of rows) {
  165 |     expect(r, r.name).toMatchObject({ born: expect.stringMatching(/^\d+$/), windows: expect.any(Number), endable: expect.stringMatching(/^(tak|zgoda|nie)$/) })
  166 |     if (r.endable === 'tak') expect(r.why).toBeNull()
  167 |     else expect(r.why).toMatch(/^[A-ZŻ].*\.$/)
  168 |   }
  169 |   const makers = new Map(json<{ Id: number; C: string | null }>('Get-Process | Where-Object Path | Select-Object Id, @{n="C";e={$_.MainModule.FileVersionInfo.CompanyName}}').map((p) => [p.Id, p.C?.trim() || null]))
  170 |   const same = rows.filter((r) => makers.has(r.pid))
  171 |   expect(same.length).toBeGreaterThan(20)
  172 |   for (const r of same) expect([r.pid, r.program, r.publisher]).toEqual([r.pid, r.program, makers.get(r.pid)])
  173 |   // The services with a program of their own lead to the list of services.
  174 |   const services = new Map((await list<ServiceEntry>('services.list')).entries.filter((s) => s.pid !== null).map((s) => [s.id, s.pid]))
  175 |   const led = rows.filter((r) => r.service !== null && services.has(r.service))
  176 |   expect(led.length).toBeGreaterThan(0)
> 177 |   for (const r of led) expect([r.name, r.endable, services.get(r.service!)]).toEqual([r.name, 'nie', r.pid])
      |                                                                              ^ Error: expect(received).toEqual(expected) // deep equality
  178 | })
  179 | 
  180 | test('the page of add-ons: only a browser of the list and a profile that is there', async () => {
  181 |   const open = (where: unknown, profile: unknown): Promise<Line> => agent.ask('addon.open', { where, profile })
  182 |   for (const [where, profile] of [['opera', 'Default'], ['', 'Default'], [null, 'Default'], ['C:\\Windows\\notepad.exe', 'Default'], ['chrome', ''], ['chrome', '..'], ['chrome', '..\\User Data'], ['chrome', 'Default" --no-sandbox "'], ['firefox', null], ['firefox', 5]]) expect(await open(where, profile), `${String(where)} ${String(profile)}`).toMatchObject({ ok: false, code: 'argument' })
  183 |   for (const where of ['chrome', 'edge', 'firefox']) expect(await open(where, 'rs nie ma takiego')).toMatchObject({ ok: false, code: 'brak' })
  184 | 
  185 |   const profile = `${process.env.APPDATA}\\Mozilla\\Firefox\\Profiles\\rs.proba`
  186 |   mkdirSync(profile, { recursive: true })
  187 |   mkdirSync(`${process.env.LOCALAPPDATA}\\Google\\Chrome\\User Data\\rs proba`, { recursive: true })
  188 |   const commands = (name: string): string[] => ps(`Get-CimInstance Win32_Process -Filter "Name='${name}'" | % CommandLine`).split(/\r?\n/)
  189 |   try {
  190 |     expect(await open('firefox', 'rs.proba')).toMatchObject({ ok: true, page: true, address: 'about:addons' })
  191 |     await expect(() => expect(ps(`Get-Process firefox -ErrorAction SilentlyContinue | % MainWindowTitle; exit 0`)).toMatch(/Add-ons Manager|dodat/i)).toPass({ timeout: 90_000 })
  192 |     expect(commands('firefox.exe').some((c) => c.endsWith(`-profile "${profile}" about:addons`))).toBe(true)
  193 |     // Chrome opens the right profile, but no page of its own from outside: the window says so.
  194 |     expect(await open('chrome', 'rs proba')).toMatchObject({ ok: true, page: false, address: 'chrome://extensions' })
  195 |     await expect(() => expect(commands('chrome.exe').some((c) => c.endsWith('--profile-directory="rs proba" chrome://extensions'))).toBe(true)).toPass({ timeout: 60_000 })
  196 |   } finally {
  197 |     ps(`Get-Process chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0`)
  198 |   }
  199 | })
  200 | 
  201 | test('sensors: a row for the card, every disk and the processor, with the reason where there is no number', async () => {
  202 |   const from = Date.now()
  203 |   const r = (await agent.ask('sensors.read')) as unknown as { ok: boolean; rows: SensorRow[] }
  204 |   console.log(`sensors.read: ${Date.now() - from} ms`)
  205 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  206 |   const disks = json<{ Number: number; FriendlyName: string }>('Get-Disk | Select-Object Number, FriendlyName')
  207 |   expect(r.rows.filter((x) => x.kind === 'dysk').map((x) => x.id).sort()).toEqual(disks.map((d) => `dysk:${d.Number}`).sort())
  208 |   expect(r.rows.filter((x) => x.kind === 'karta').length).toBeGreaterThan(0)
  209 |   expect(r.rows.filter((x) => x.kind === 'procesor').length).toBe(1)
  210 |   for (const x of r.rows) {
  211 |     if (x.celsius === null) expect(x.detail).toMatch(/\.$/)
  212 |     else expect(x.celsius).toBeGreaterThan(5)
  213 |   }
  214 |   console.log(JSON.stringify(r.rows))
  215 | })
  216 | 
  217 | test('facts about Windows are the ones its own tools give', async () => {
  218 |   const f = (await agent.ask('system.facts')) as unknown as SystemFacts
  219 |   const theirs = json<{ H: boolean; P: string; F: number | null; C: number[] | null }>(`[pscustomobject]@{
  220 |     H = (Get-CimInstance Win32_ComputerSystem).HypervisorPresent
  221 |     P = ((powercfg /getactivescheme) -replace '.*\\((.*)\\).*', '$1')
  222 |     F = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power').HiberbootEnabled
  223 |     C = @((Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard Win32_DeviceGuard).SecurityServicesRunning) }`)[0]!
  224 |   console.log(JSON.stringify(f), JSON.stringify(theirs))
  225 |   expect(f.hypervisor).toBe(theirs.H)
  226 |   expect(f.powerPlan).toBe(theirs.P)
  227 |   expect(f.coreIsolation).toBe((theirs.C ?? []).includes(2))
  228 |   if (theirs.F === 0) expect(f.fastStartup).toBe(false)
  229 |   expect(f.virtualBox).toBeNull()
  230 | })
  231 | 
  232 | test('Explorer add-ons: only what does not come with Windows, each once', async () => {
  233 |   const { entries, gaps } = await list<AddonEntry>('addons.list')
  234 |   expect(gaps).toEqual([])
  235 |   for (const e of entries) expect(e.program!.toLowerCase().startsWith('c:\\windows\\') || /WinBuild/.test(e.version ?? ''), e.program!).toBe(false)
  236 |   expect(entries.filter((e) => e.name.startsWith('7-Zip')).length).toBeLessThan(2)
  237 |   expect(new Set(entries.map((e) => e.program!.toLowerCase())).size).toBe(entries.length)
  238 |   for (const e of entries) expect(e, e.name).toMatchObject({ changeable: expect.stringMatching(/^(tak|nie)$/), changeId: null, why: e.changeable === 'tak' ? null : expect.stringMatching(/\.$/) })
  239 |   // The machine of the CI has at least one: 7-Zip or Git.
  240 |   console.log(entries.map((e) => `${e.name} ${e.version ?? ''}`).join(' | '))
  241 |   expect(entries.length).toBeGreaterThan(0)
  242 | })
  243 | 
  244 | test('the recording costs at most 2% of six processors (spec. 6, i5-8400)', async () => {
  245 |   const used = () => Number(ps(`[math]::Round((Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds)`))
  246 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  247 |   // The first readings open the disks and the card.
  248 |   await new Promise((r) => setTimeout(r, 2000))
  249 |   const [from, before] = [Date.now(), used()]
  250 |   await new Promise((r) => setTimeout(r, 15_000))
  251 |   const [took, spent] = [Date.now() - from, used() - before]
  252 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  253 |   console.log(`nagrywanie: ${spent} ms procesora na ${took} ms, czyli ${((100 * spent) / took / 6).toFixed(2)}% z sześciu rdzeni`)
  254 |   expect(spent / took / 6).toBeLessThan(0.02)
  255 | })
  256 | 
  257 | test('the recording finds the program that slowed the computer down', async () => {
  258 |   const out = join(ROOT, 'nagranie.json')
  259 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: false, code: 'brak' })
  260 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  261 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: false, code: 'zajete' })
  262 |   await new Promise((r) => setTimeout(r, 6000))
  263 |   // One endless loop on every logical processor.
  264 |   const load = spawn('node', ['-e', 'const { Worker, isMainThread } = require("worker_threads"); if (isMainThread) for (let i = 1; i < require("os").cpus().length; i++) new Worker("for (;;) { }", { eval: true }); for (;;) { }'], { stdio: 'ignore' })
  265 |   await new Promise((r) => setTimeout(r, 5000))
  266 |   load.kill()
  267 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  268 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  269 |   const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  270 |   expect(rec.samples.length).toBeGreaterThan(30)
  271 |   const gaps = rec.samples.slice(1).map((s, i) => s.t - rec.samples[i]!.t).sort((a, b) => a - b)
  272 |   expect(gaps[gaps.length >> 1]).toBeLessThan(300)
  273 |   expect(rec.samples[0]!.disks.length).toBeGreaterThan(0)
  274 |   const found = findMoments(rec)
  275 |   console.log(JSON.stringify(found), `${(readFileSync(out).length / 1024).toFixed(0)} KB, ${rec.samples.length} próbek`)
  276 |   const cpu = found.find((m) => m.cause === 'procesor' || m.also.includes('procesor'))
  277 |   expect(cpu, JSON.stringify(rec.samples.map((s) => s.cpu))).toBeTruthy()
```