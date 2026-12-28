# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-odczyt.spec.ts >> the page of add-ons: only a browser of the list and a profile that is there
- Location: tests\windows\system-odczyt.spec.ts:182:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  94  |     const copy = /^(.+)_[0-9a-f]+$/i.exec(t.Name)?.[1]?.toLowerCase()
  95  |     const copied = copy !== undefined && ours.has(copy)
  96  |     const o = ours.get(copied ? copy : t.Name.toLowerCase())
  97  |     if (!o) { wrong.push(`brak ${t.Name}`); continue }
  98  |     const start = t.StartMode === 'Auto' ? (t.DelayedAutoStart ? 'delayed' : 'auto') : t.StartMode === 'Disabled' ? 'disabled' : 'manual'
  99  |     if (o.start !== start) wrong.push(`${t.Name}: start ${o.start}, Windows ${start}`)
  100 |     if (o.name !== (copied ? t.DisplayName.replace(/_[0-9a-f]+$/i, '') : t.DisplayName)) wrong.push(`${t.Name}: nazwa „${o.name}”, Windows „${t.DisplayName}”`)
  101 |     // A service can start or stop between the two lists.
  102 |     if (!copied && !theirs.some((x) => x.Name.toLowerCase().startsWith(`${t.Name.toLowerCase()}_`)) && o.running !== (t.State !== 'Stopped')) states++
  103 |   }
  104 |   expect(wrong).toEqual([])
  105 |   expect(states).toBeLessThan(8)
  106 |   expect(ours.get('windefend')).toMatchObject({ changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  107 |   expect(ours.get('wuauserv')).toMatchObject({ windows: true, changeable: 'nie' })
  108 |   // Waiting for the owner's word (D20): every one of the short list is still refused.
  109 |   for (const key of ['sysmain', 'spooler', 'diagtrack']) if (ours.has(key)) expect(ours.get(key), key).toMatchObject({ windows: true, changeable: 'nie', only: null, why: expect.stringContaining('czeka na zatwierdzenie') })
  110 | })
  111 | 
  112 | test('processes: what is busy shows as busy, and the sum is the memory and the processor Windows gives', async () => {
  113 |   const loops = spawn('node', ['-e', 'for (;;) { }'], { stdio: 'ignore' })
  114 |   // In pieces, as programs do: Windows counts a write when it ends, and one of 300 MB can outlast the sample.
  115 |   const writes = spawn('node', ['-e', 'const b = Buffer.alloc(300 * 1024 * 1024, 7); const fs = require("fs"); const f = fs.openSync(process.env.TEMP + "/rs-pisanie.bin", "w"); for (let at = 0; ; at = (at + 4194304) % b.length) fs.writeSync(f, b, at, Math.min(4194304, b.length - at), at)'], { stdio: 'ignore' })
  116 |   // The machine of CI is busy and its memory moves by hundreds of megabytes: Windows is asked on both sides of our sample.
  117 |   const windows = (): { total: number; used: number } => {
  118 |     const w = json<{ T: number; F: number }>('Get-CimInstance Win32_OperatingSystem | Select-Object @{n="T";e={$_.TotalVisibleMemorySize}}, @{n="F";e={$_.FreePhysicalMemory}}')[0]!
  119 |     return { total: w.T * 1024, used: (w.T - w.F) * 1024 }
  120 |   }
  121 |   try {
  122 |     await new Promise((r) => setTimeout(r, 6000))
  123 |     const earlier = windows()
  124 |     const before = Date.now()
  125 |     const s = (await agent.ask('processes.sample', { ms: 2000 })) as unknown as ProcessSample
  126 |     const cores = Number(process.env.NUMBER_OF_PROCESSORS)
  127 |     const loop = s.rows.find((r) => r.pid === loops.pid)!
  128 |     // One endless loop is one logical processor.
  129 |     expect(loop.cpuPercent).toBeGreaterThan(50 / cores)
  130 |     expect(loop.cpuPercent).toBeLessThan(150 / cores)
  131 |     const writer = s.rows.find((r) => r.pid === writes.pid)!
  132 |     expect(writer.writeBytesPerSec).toBeGreaterThan(10e6)
  133 |     expect(writer.memoryBytes).toBeGreaterThan(290 * 1024 ** 2)
  134 |     expect(writer.program!.toLowerCase()).toContain('node.exe')
  135 |     expect(s.ms).toBeGreaterThanOrEqual(1900)
  136 |     const total = s.rows.reduce((a, r) => a + r.cpuPercent, 0)
  137 |     expect(Math.abs(total - s.cpuPercent)).toBeLessThan(12)
  138 |     const later = windows()
  139 |     expect(s.memoryTotal).toBe(later.total)
  140 |     expect(s.memoryUsed).toBeGreaterThan(Math.min(earlier.used, later.used) - 400 * 1024 ** 2)
  141 |     expect(s.memoryUsed).toBeLessThan(Math.max(earlier.used, later.used) + 400 * 1024 ** 2)
  142 |     // Every process that was there before the sample and still is; a busy machine starts new ones all the time.
  143 |     const theirsNow = json<{ Id: number; At: number; Name: string }>('Get-CimInstance Win32_Process | Where-Object CreationDate | Select-Object @{n="Id";e={$_.ProcessId}}, Name, @{n="At";e={([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}')
  144 |     const ours = new Set(s.rows.map((r) => r.pid))
  145 |     expect(theirsNow.length).toBeGreaterThan(20)
  146 |     expect(theirsNow.filter((p) => p.Id !== 0 && p.At < before && !ours.has(p.Id))).toEqual([])
  147 |   } finally {
  148 |     loops.kill()
  149 |     writes.kill()
  150 |   }
  151 | })
  152 | 
  153 | test('processes: what may be done with each is read once, so a sample every few seconds costs next to nothing', async () => {
  154 |   const cpu = (): number => Number(ps(`[Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture; (Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds`))
  155 |   let rows: ProcessRow[] = []
  156 |   const cost = async (n: number): Promise<number> => {
  157 |     const before = cpu()
  158 |     for (let i = 0; i < n; i++) rows = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  159 |     return (cpu() - before) / n
  160 |   }
  161 |   const [first, later] = [await cost(1), await cost(30)]
  162 |   console.log(`koszt próbki: pierwsza ${first} ms, następne ${later} ms procesora, procesów ${rows.length}`)
  163 |   // Of one processor, when the window asks every 3 s: less than 2%.
  164 |   expect(later).toBeLessThan(60)
  165 | 
  166 |   for (const r of rows) {
  167 |     expect(r, r.name).toMatchObject({ born: expect.stringMatching(/^\d+$/), windows: expect.any(Number), endable: expect.stringMatching(/^(tak|zgoda|nie)$/) })
  168 |     if (r.endable === 'tak') expect(r.why).toBeNull()
  169 |     else expect(r.why).toMatch(/^[A-ZŻ].*\.$/)
  170 |   }
  171 |   const makers = new Map(json<{ Id: number; C: string | null }>('Get-Process | Where-Object Path | Select-Object Id, @{n="C";e={$_.MainModule.FileVersionInfo.CompanyName}}').map((p) => [p.Id, p.C?.trim() || null]))
  172 |   const same = rows.filter((r) => makers.has(r.pid))
  173 |   expect(same.length).toBeGreaterThan(20)
  174 |   for (const r of same) expect([r.pid, r.program, r.publisher]).toEqual([r.pid, r.program, makers.get(r.pid)])
  175 |   // The services with a program of their own lead to the list of services.
  176 |   const services = new Map((await list<ServiceEntry>('services.list')).entries.filter((s) => s.pid !== null).map((s) => [s.id, s.pid]))
  177 |   const led = rows.filter((r) => r.service !== null && services.has(r.service))
  178 |   expect(led.length).toBeGreaterThan(0)
  179 |   for (const r of led) expect([r.name, r.endable, services.get(r.service!)]).toEqual([r.name, 'nie', r.pid])
  180 | })
  181 | 
  182 | test('the page of add-ons: only a browser of the list and a profile that is there', async () => {
  183 |   const open = (where: unknown, profile: unknown): Promise<Line> => agent.ask('addon.open', { where, profile })
  184 |   for (const [where, profile] of [['opera', 'Default'], ['', 'Default'], [null, 'Default'], ['C:\\Windows\\notepad.exe', 'Default'], ['chrome', ''], ['chrome', '..'], ['chrome', '..\\User Data'], ['chrome', 'Default" --no-sandbox "'], ['firefox', null], ['firefox', 5]]) expect(await open(where, profile), `${String(where)} ${String(profile)}`).toMatchObject({ ok: false, code: 'argument' })
  185 |   for (const where of ['chrome', 'edge', 'firefox']) expect(await open(where, 'rs nie ma takiego')).toMatchObject({ ok: false, code: 'brak' })
  186 | 
  187 |   const profile = `${process.env.APPDATA}\\Mozilla\\Firefox\\Profiles\\rs.proba`
  188 |   mkdirSync(profile, { recursive: true })
  189 |   mkdirSync(`${process.env.LOCALAPPDATA}\\Google\\Chrome\\User Data\\rs proba`, { recursive: true })
  190 |   const commands = (name: string): string[] => ps(`Get-CimInstance Win32_Process -Filter "Name='${name}'" | % CommandLine`).split(/\r?\n/)
  191 |   try {
  192 |     expect(await open('firefox', 'rs.proba')).toMatchObject({ ok: true, page: true, address: 'about:addons' })
  193 |     await expect(() => expect(ps(`Get-Process firefox -ErrorAction SilentlyContinue | % MainWindowTitle; exit 0`)).toMatch(/Add-ons Manager|dodat/i)).toPass({ timeout: 90_000 })
> 194 |     expect(commands('firefox.exe').some((c) => c.endsWith(`-profile "${profile}" about:addons`))).toBe(true)
      |                                                                                                   ^ Error: expect(received).toBe(expected) // Object.is equality
  195 |     // Chrome opens the right profile, but no page of its own from outside: the window says so.
  196 |     expect(await open('chrome', 'rs proba')).toMatchObject({ ok: true, page: false, address: 'chrome://extensions' })
  197 |     await expect(() => expect(commands('chrome.exe').some((c) => c.endsWith('--profile-directory="rs proba" chrome://extensions'))).toBe(true)).toPass({ timeout: 60_000 })
  198 |   } finally {
  199 |     ps(`Get-Process chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0`)
  200 |   }
  201 | })
  202 | 
  203 | test('sensors: a row for the card, every disk and the processor, with the reason where there is no number', async () => {
  204 |   const from = Date.now()
  205 |   const r = (await agent.ask('sensors.read')) as unknown as { ok: boolean; rows: SensorRow[] }
  206 |   console.log(`sensors.read: ${Date.now() - from} ms`)
  207 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  208 |   const disks = json<{ Number: number; FriendlyName: string }>('Get-Disk | Select-Object Number, FriendlyName')
  209 |   expect(r.rows.filter((x) => x.kind === 'dysk').map((x) => x.id).sort()).toEqual(disks.map((d) => `dysk:${d.Number}`).sort())
  210 |   expect(r.rows.filter((x) => x.kind === 'karta').length).toBeGreaterThan(0)
  211 |   expect(r.rows.filter((x) => x.kind === 'procesor').length).toBe(1)
  212 |   for (const x of r.rows) {
  213 |     if (x.celsius === null) expect(x.detail).toMatch(/\.$/)
  214 |     else expect(x.celsius).toBeGreaterThan(5)
  215 |   }
  216 |   console.log(JSON.stringify(r.rows))
  217 | })
  218 | 
  219 | test('facts about Windows are the ones its own tools give', async () => {
  220 |   const f = (await agent.ask('system.facts')) as unknown as SystemFacts
  221 |   const theirs = json<{ H: boolean; P: string; F: number | null; C: number[] | null }>(`[pscustomobject]@{
  222 |     H = (Get-CimInstance Win32_ComputerSystem).HypervisorPresent
  223 |     P = ((powercfg /getactivescheme) -replace '.*\\((.*)\\).*', '$1')
  224 |     F = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power').HiberbootEnabled
  225 |     C = @((Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard Win32_DeviceGuard).SecurityServicesRunning) }`)[0]!
  226 |   console.log(JSON.stringify(f), JSON.stringify(theirs))
  227 |   expect(f.hypervisor).toBe(theirs.H)
  228 |   expect(f.powerPlan).toBe(theirs.P)
  229 |   expect(f.coreIsolation).toBe((theirs.C ?? []).includes(2))
  230 |   if (theirs.F === 0) expect(f.fastStartup).toBe(false)
  231 |   expect(f.virtualBox).toBeNull()
  232 | })
  233 | 
  234 | test('Explorer add-ons: only what does not come with Windows, each once', async () => {
  235 |   const { entries, gaps } = await list<AddonEntry>('addons.list')
  236 |   expect(gaps).toEqual([])
  237 |   for (const e of entries) expect(e.program!.toLowerCase().startsWith('c:\\windows\\') || /WinBuild/.test(e.version ?? ''), e.program!).toBe(false)
  238 |   expect(entries.filter((e) => e.name.startsWith('7-Zip')).length).toBeLessThan(2)
  239 |   expect(new Set(entries.map((e) => e.program!.toLowerCase())).size).toBe(entries.length)
  240 |   for (const e of entries) expect(e, e.name).toMatchObject({ changeable: expect.stringMatching(/^(tak|nie)$/), changeId: null, why: e.changeable === 'tak' ? null : expect.stringMatching(/\.$/) })
  241 |   // The machine of the CI has at least one: 7-Zip or Git.
  242 |   console.log(entries.map((e) => `${e.name} ${e.version ?? ''}`).join(' | '))
  243 |   expect(entries.length).toBeGreaterThan(0)
  244 | })
  245 | 
  246 | test('the recording costs at most 2% of six processors (spec. 6, i5-8400)', async () => {
  247 |   const used = () => Number(ps(`[math]::Round((Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds)`))
  248 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  249 |   // The first readings open the disks and the card.
  250 |   await new Promise((r) => setTimeout(r, 2000))
  251 |   const [from, before] = [Date.now(), used()]
  252 |   await new Promise((r) => setTimeout(r, 15_000))
  253 |   const [took, spent] = [Date.now() - from, used() - before]
  254 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  255 |   console.log(`nagrywanie: ${spent} ms procesora na ${took} ms, czyli ${((100 * spent) / took / 6).toFixed(2)}% z sześciu rdzeni`)
  256 |   expect(spent / took / 6).toBeLessThan(0.02)
  257 | })
  258 | 
  259 | test('the recording finds the program that slowed the computer down', async () => {
  260 |   const out = join(ROOT, 'nagranie.json')
  261 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: false, code: 'brak' })
  262 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  263 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: false, code: 'zajete' })
  264 |   await new Promise((r) => setTimeout(r, 6000))
  265 |   // One endless loop on every logical processor.
  266 |   const load = spawn('node', ['-e', 'const { Worker, isMainThread } = require("worker_threads"); if (isMainThread) for (let i = 1; i < require("os").cpus().length; i++) new Worker("for (;;) { }", { eval: true }); for (;;) { }'], { stdio: 'ignore' })
  267 |   await new Promise((r) => setTimeout(r, 5000))
  268 |   load.kill()
  269 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  270 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  271 |   const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  272 |   expect(rec.samples.length).toBeGreaterThan(30)
  273 |   const gaps = rec.samples.slice(1).map((s, i) => s.t - rec.samples[i]!.t).sort((a, b) => a - b)
  274 |   expect(gaps[gaps.length >> 1]).toBeLessThan(300)
  275 |   expect(rec.samples[0]!.disks.length).toBeGreaterThan(0)
  276 |   const found = findMoments(rec)
  277 |   console.log(JSON.stringify(found), `${(readFileSync(out).length / 1024).toFixed(0)} KB, ${rec.samples.length} próbek`)
  278 |   const cpu = found.find((m) => m.cause === 'procesor' || m.also.includes('procesor'))
  279 |   expect(cpu, JSON.stringify(rec.samples.map((s) => s.cpu))).toBeTruthy()
  280 |   expect(found.flatMap((m) => m.culprits.map((c) => c.pid))).toContain(load.pid)
  281 |   // The recording says which process each number was, also of one that ended before it was saved.
  282 |   expect(rec.origins![load.pid!]).toMatchObject({ born: expect.stringMatching(/^\d+$/) as unknown })
  283 |   const now = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  284 |   const same = now.filter((r) => rec.origins![r.pid]?.born === r.born && rec.origins![r.pid]!.program)
  285 |   expect(same.length).toBeGreaterThan(0)
  286 |   for (const r of same) expect(rec.origins![r.pid]!.program, r.name).toBe(r.program)
  287 | })
  288 | 
```