# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-odczyt.spec.ts >> processes: what is busy shows as busy, and the sum is the memory and the processor Windows gives
- Location: tests\windows\system-odczyt.spec.ts:109:1

# Error details

```
Error: expect(received).toBeLessThan(expected)

Expected: < 419430400
Received:   526970880
```

# Test source

```ts
  31  | 
  32  | test('autostart has the entries and the switches of Task Manager', async () => {
  33  |   const RUN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
  34  |   const APPROVED = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
  35  |   ps(`
  36  |     foreach ($k in '${RUN}', '${APPROVED}\\Run', '${APPROVED}\\StartupFolder', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32') { if (-not (Test-Path $k)) { New-Item $k -Force | Out-Null } }
  37  |     Set-ItemProperty '${RUN}' RsWlaczony '"C:\\Windows\\System32\\notepad.exe" /p'
  38  |     Set-ItemProperty '${RUN}' RsNowy 'C:\\Windows\\System32\\cmd.exe'
  39  |     Set-ItemProperty '${RUN}' RsWylaczony '%windir%\\System32\\notepad.exe'
  40  |     Set-ItemProperty '${RUN}' RsBrakPliku 'C:\\nie ma\\takiego programu.exe -x'
  41  |     Set-ItemProperty '${RUN}' RsChmura '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background'
  42  |     Set-ItemProperty '${APPROVED}\\Run' RsWlaczony ([byte[]](2,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary
  43  |     Set-ItemProperty '${APPROVED}\\Run' RsWylaczony ([byte[]](3,0,0,0,1,2,3,4,5,6,7,8)) -Type Binary
  44  |     Set-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run' Rs32 'C:\\Windows\\System32\\notepad.exe'
  45  |     Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32' Rs32 ([byte[]](1,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary
  46  |     $s = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup') + '\\Rs skrót.lnk'); $s.TargetPath = 'C:\\Windows\\System32\\notepad.exe'; $s.Arguments = 'a b'; $s.Save()
  47  |     Set-ItemProperty '${APPROVED}\\StartupFolder' 'Rs skrót.lnk' ([byte[]](3,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary`)
  48  |   const { entries, gaps } = await list<StartupEntry>('startup.list')
  49  |   expect(gaps).toEqual([])
  50  |   const one = (id: string): StartupEntry => entries.find((e) => e.id === id)!
  51  |   const notepad = 'C:\\Windows\\System32\\notepad.exe'
  52  |   expect(one('run-user:RsWlaczony')).toMatchObject({ enabled: true, source: 'run-user', command: `"${notepad}" /p`, publisher: 'Microsoft Corporation', protected: null })
  53  |   expect(one('run-user:RsWlaczony').program!.toLowerCase()).toBe(notepad.toLowerCase())
  54  |   expect(one('run-user:RsNowy').enabled).toBe(true)
  55  |   expect(one('run-user:RsWylaczony').enabled).toBe(false)
  56  |   expect(one('run-user:RsWylaczony').program!.toLowerCase()).toBe(notepad.toLowerCase())
  57  |   expect(one('run-user:RsBrakPliku')).toMatchObject({ enabled: true, program: null, publisher: null, name: 'RsBrakPliku' })
  58  |   expect(one('run-user:RsChmura').protected).toMatchObject({ id: 'onedrive' })
  59  |   expect(one('run-machine-32:Rs32').enabled).toBe(false)
  60  |   expect(one('folder-user:Rs skrót.lnk')).toMatchObject({ enabled: false, command: `${notepad} a b` })
  61  |   const theirs = json<{ Name: string }>("Get-CimInstance Win32_StartupCommand | Where-Object { $_.Location -like 'HK*Run' } | Select-Object Name")
  62  |   for (const t of theirs) expect(entries.some((e) => e.id.endsWith(`:${t.Name}`)), t.Name).toBe(true)
  63  | })
  64  | 
  65  | test('tasks are the ones the scheduler shows, hidden ones too', async () => {
  66  |   ps(`$a = New-ScheduledTaskAction -Execute 'C:\\Windows\\System32\\cmd.exe' -Argument '/c exit'; $t = New-ScheduledTaskTrigger -AtLogOn
  67  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName ukryte -Action $a -Trigger $t -Settings (New-ScheduledTaskSettingsSet -Hidden) -Force | Out-Null
  68  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' -Action $a -Force | Out-Null; Disable-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' | Out-Null`)
  69  |   const { entries } = await list<TaskEntry>('tasks.list')
  70  |   const theirs = json<{ p: string; on: boolean; hidden: boolean }>("Get-ScheduledTask | ForEach-Object { @{ p = $_.TaskPath + $_.TaskName; on = $_.State -ne 'Disabled'; hidden = $_.Settings.Hidden } }")
  71  |   expect(theirs.length).toBeGreaterThan(50)
  72  |   const ours = new Map(entries.map((e) => [e.path, e]))
  73  |   const missing = theirs.filter((t) => !ours.has(t.p)).map((t) => t.p)
  74  |   expect(missing).toEqual([])
  75  |   expect(entries.length).toBe(theirs.length)
  76  |   expect(theirs.filter((t) => ours.get(t.p)!.enabled !== t.on || ours.get(t.p)!.hidden !== t.hidden).map((t) => t.p)).toEqual([])
  77  |   expect(ours.get('\\RS test\\ukryte')).toMatchObject({ hidden: true, enabled: true, atStart: true, microsoft: false, command: 'C:\\Windows\\System32\\cmd.exe /c exit', lastRun: null })
  78  |   expect(ours.get('\\RS test\\wyłączone')).toMatchObject({ enabled: false, atStart: false, nextRun: null })
  79  | })
  80  | 
  81  | test('services have the names, the start and the state Windows gives them', async () => {
  82  |   const { entries, gaps } = await list<ServiceEntry>('services.list')
  83  |   expect(gaps).toEqual([])
  84  |   const theirs = json<{ Name: string; DisplayName: string; StartMode: string; State: string; ProcessId: number; DelayedAutoStart: boolean }>('Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, ProcessId, DelayedAutoStart')
  85  |   expect(theirs.length).toBeGreaterThan(100)
  86  |   const ours = new Map(entries.map((e) => [e.key.toLowerCase(), e]))
  87  |   const wrong: string[] = []
  88  |   let states = 0
  89  |   for (const t of theirs) {
  90  |     // Windows lists the copy a user's service has for this logon; ours lists the service it was made from.
  91  |     const copy = /^(.+)_[0-9a-f]+$/i.exec(t.Name)?.[1]?.toLowerCase()
  92  |     const copied = copy !== undefined && ours.has(copy)
  93  |     const o = ours.get(copied ? copy : t.Name.toLowerCase())
  94  |     if (!o) { wrong.push(`brak ${t.Name}`); continue }
  95  |     const start = t.StartMode === 'Auto' ? (t.DelayedAutoStart ? 'delayed' : 'auto') : t.StartMode === 'Disabled' ? 'disabled' : 'manual'
  96  |     if (o.start !== start) wrong.push(`${t.Name}: start ${o.start}, Windows ${start}`)
  97  |     if (o.name !== (copied ? t.DisplayName.replace(/_[0-9a-f]+$/i, '') : t.DisplayName)) wrong.push(`${t.Name}: nazwa „${o.name}”, Windows „${t.DisplayName}”`)
  98  |     // A service can start or stop between the two lists.
  99  |     if (!copied && !theirs.some((x) => x.Name.toLowerCase().startsWith(`${t.Name.toLowerCase()}_`)) && o.running !== (t.State !== 'Stopped')) states++
  100 |   }
  101 |   expect(wrong).toEqual([])
  102 |   expect(states).toBeLessThan(8)
  103 |   expect(ours.get('windefend')).toMatchObject({ changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  104 |   expect(ours.get('wuauserv')).toMatchObject({ windows: true, changeable: 'nie' })
  105 |   // Waiting for the owner's word (D20): every one of the short list is still refused.
  106 |   for (const key of ['sysmain', 'spooler', 'diagtrack']) if (ours.has(key)) expect(ours.get(key), key).toMatchObject({ windows: true, changeable: 'nie', why: expect.stringContaining('czeka na zatwierdzenie') })
  107 | })
  108 | 
  109 | test('processes: what is busy shows as busy, and the sum is the memory and the processor Windows gives', async () => {
  110 |   const loops = spawn('node', ['-e', 'for (;;) { }'], { stdio: 'ignore' })
  111 |   // In pieces, as programs do: Windows counts a write when it ends, and one of 300 MB can outlast the sample.
  112 |   const writes = spawn('node', ['-e', 'const b = Buffer.alloc(300 * 1024 * 1024, 7); const fs = require("fs"); const f = fs.openSync(process.env.TEMP + "/rs-pisanie.bin", "w"); for (let at = 0; ; at = (at + 4194304) % b.length) fs.writeSync(f, b, at, Math.min(4194304, b.length - at), at)'], { stdio: 'ignore' })
  113 |   try {
  114 |     await new Promise((r) => setTimeout(r, 6000))
  115 |     const before = Date.now()
  116 |     const s = (await agent.ask('processes.sample', { ms: 2000 })) as unknown as ProcessSample
  117 |     const cores = Number(process.env.NUMBER_OF_PROCESSORS)
  118 |     const loop = s.rows.find((r) => r.pid === loops.pid)!
  119 |     // One endless loop is one logical processor.
  120 |     expect(loop.cpuPercent).toBeGreaterThan(50 / cores)
  121 |     expect(loop.cpuPercent).toBeLessThan(150 / cores)
  122 |     const writer = s.rows.find((r) => r.pid === writes.pid)!
  123 |     expect(writer.writeBytesPerSec).toBeGreaterThan(10e6)
  124 |     expect(writer.memoryBytes).toBeGreaterThan(290 * 1024 ** 2)
  125 |     expect(writer.program!.toLowerCase()).toContain('node.exe')
  126 |     expect(s.ms).toBeGreaterThanOrEqual(1900)
  127 |     const total = s.rows.reduce((a, r) => a + r.cpuPercent, 0)
  128 |     expect(Math.abs(total - s.cpuPercent)).toBeLessThan(12)
  129 |     const theirs = json<{ T: number; F: number }>('Get-CimInstance Win32_OperatingSystem | Select-Object @{n="T";e={$_.TotalVisibleMemorySize}}, @{n="F";e={$_.FreePhysicalMemory}}')[0]!
  130 |     expect(s.memoryTotal).toBe(theirs.T * 1024)
> 131 |     expect(Math.abs(s.memoryUsed - (theirs.T - theirs.F) * 1024)).toBeLessThan(400 * 1024 ** 2)
      |                                                                   ^ Error: expect(received).toBeLessThan(expected)
  132 |     // Every process that was there before the sample and still is; a busy machine starts new ones all the time.
  133 |     const theirsNow = json<{ Id: number; At: number; Name: string }>('Get-CimInstance Win32_Process | Where-Object CreationDate | Select-Object @{n="Id";e={$_.ProcessId}}, Name, @{n="At";e={([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}')
  134 |     const ours = new Set(s.rows.map((r) => r.pid))
  135 |     expect(theirsNow.length).toBeGreaterThan(20)
  136 |     expect(theirsNow.filter((p) => p.Id !== 0 && p.At < before && !ours.has(p.Id))).toEqual([])
  137 |   } finally {
  138 |     loops.kill()
  139 |     writes.kill()
  140 |   }
  141 | })
  142 | 
  143 | test('sensors: a row for the card, every disk and the processor, with the reason where there is no number', async () => {
  144 |   const from = Date.now()
  145 |   const r = (await agent.ask('sensors.read')) as unknown as { ok: boolean; rows: SensorRow[] }
  146 |   console.log(`sensors.read: ${Date.now() - from} ms`)
  147 |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  148 |   const disks = json<{ Number: number; FriendlyName: string }>('Get-Disk | Select-Object Number, FriendlyName')
  149 |   expect(r.rows.filter((x) => x.kind === 'dysk').map((x) => x.id).sort()).toEqual(disks.map((d) => `dysk:${d.Number}`).sort())
  150 |   expect(r.rows.filter((x) => x.kind === 'karta').length).toBeGreaterThan(0)
  151 |   expect(r.rows.filter((x) => x.kind === 'procesor').length).toBe(1)
  152 |   for (const x of r.rows) {
  153 |     if (x.celsius === null) expect(x.detail).toMatch(/\.$/)
  154 |     else expect(x.celsius).toBeGreaterThan(5)
  155 |   }
  156 |   console.log(JSON.stringify(r.rows))
  157 | })
  158 | 
  159 | test('facts about Windows are the ones its own tools give', async () => {
  160 |   const f = (await agent.ask('system.facts')) as unknown as SystemFacts
  161 |   const theirs = json<{ H: boolean; P: string; F: number | null; C: number[] | null }>(`[pscustomobject]@{
  162 |     H = (Get-CimInstance Win32_ComputerSystem).HypervisorPresent
  163 |     P = ((powercfg /getactivescheme) -replace '.*\\((.*)\\).*', '$1')
  164 |     F = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power').HiberbootEnabled
  165 |     C = @((Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard Win32_DeviceGuard).SecurityServicesRunning) }`)[0]!
  166 |   console.log(JSON.stringify(f), JSON.stringify(theirs))
  167 |   expect(f.hypervisor).toBe(theirs.H)
  168 |   expect(f.powerPlan).toBe(theirs.P)
  169 |   expect(f.coreIsolation).toBe((theirs.C ?? []).includes(2))
  170 |   if (theirs.F === 0) expect(f.fastStartup).toBe(false)
  171 |   expect(f.virtualBox).toBeNull()
  172 | })
  173 | 
  174 | test('Explorer add-ons: only what does not come with Windows, each once', async () => {
  175 |   const { entries, gaps } = await list<AddonEntry>('addons.list')
  176 |   expect(gaps).toEqual([])
  177 |   for (const e of entries) expect(e.program!.toLowerCase().startsWith('c:\\windows\\') || /WinBuild/.test(e.version ?? ''), e.program!).toBe(false)
  178 |   expect(entries.filter((e) => e.name.startsWith('7-Zip')).length).toBeLessThan(2)
  179 |   expect(new Set(entries.map((e) => e.program!.toLowerCase())).size).toBe(entries.length)
  180 |   // The machine of the CI has at least one: 7-Zip or Git.
  181 |   console.log(entries.map((e) => `${e.name} ${e.version ?? ''}`).join(' | '))
  182 |   expect(entries.length).toBeGreaterThan(0)
  183 | })
  184 | 
  185 | test('the recording costs at most 2% of six processors (spec. 6, i5-8400)', async () => {
  186 |   const used = () => Number(ps(`[math]::Round((Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds)`))
  187 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  188 |   // The first readings open the disks and the card.
  189 |   await new Promise((r) => setTimeout(r, 2000))
  190 |   const [from, before] = [Date.now(), used()]
  191 |   await new Promise((r) => setTimeout(r, 15_000))
  192 |   const [took, spent] = [Date.now() - from, used() - before]
  193 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  194 |   console.log(`nagrywanie: ${spent} ms procesora na ${took} ms, czyli ${((100 * spent) / took / 6).toFixed(2)}% z sześciu rdzeni`)
  195 |   expect(spent / took / 6).toBeLessThan(0.02)
  196 | })
  197 | 
  198 | test('the recording finds the program that slowed the computer down', async () => {
  199 |   const out = join(ROOT, 'nagranie.json')
  200 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: false, code: 'brak' })
  201 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  202 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: false, code: 'zajete' })
  203 |   await new Promise((r) => setTimeout(r, 6000))
  204 |   // One endless loop on every logical processor.
  205 |   const load = spawn('node', ['-e', 'const { Worker, isMainThread } = require("worker_threads"); if (isMainThread) for (let i = 1; i < require("os").cpus().length; i++) new Worker("for (;;) { }", { eval: true }); for (;;) { }'], { stdio: 'ignore' })
  206 |   await new Promise((r) => setTimeout(r, 5000))
  207 |   load.kill()
  208 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  209 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  210 |   const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  211 |   expect(rec.samples.length).toBeGreaterThan(30)
  212 |   const gaps = rec.samples.slice(1).map((s, i) => s.t - rec.samples[i]!.t).sort((a, b) => a - b)
  213 |   expect(gaps[gaps.length >> 1]).toBeLessThan(300)
  214 |   expect(rec.samples[0]!.disks.length).toBeGreaterThan(0)
  215 |   const found = findMoments(rec)
  216 |   console.log(JSON.stringify(found), `${(readFileSync(out).length / 1024).toFixed(0)} KB, ${rec.samples.length} próbek`)
  217 |   const cpu = found.find((m) => m.cause === 'procesor' || m.also.includes('procesor'))
  218 |   expect(cpu, JSON.stringify(rec.samples.map((s) => s.cpu))).toBeTruthy()
  219 |   expect(found.flatMap((m) => m.culprits.map((c) => c.pid))).toContain(load.pid)
  220 | })
  221 | 
```