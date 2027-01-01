# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-odczyt.spec.ts >> services have the names, the start and the state Windows gives them
- Location: tests\windows\system-odczyt.spec.ts:89:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "BITS: start delayed, Windows manual",
+ ]
```

# Test source

```ts
  9   | 
  10  | let agent: Agent
  11  | test.beforeAll(() => {
  12  |   rmSync(ROOT, { recursive: true, force: true })
  13  |   mkdirSync(PROGRAMS, { recursive: true })
  14  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  15  |   agent = Agent.open('helper')
  16  | })
  17  | test.afterAll(() => agent?.close())
  18  | 
  19  | async function list<T>(cmd: string): Promise<{ entries: T[]; gaps: string[] }> {
  20  |   const from = Date.now()
  21  |   const r = await agent.ask(cmd)
  22  |   console.log(`${cmd}: ${Date.now() - from} ms`)
  23  |   expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  24  |   return r as unknown as { entries: T[]; gaps: string[] }
  25  | }
  26  | const json = <T,>(script: string): T[] => {
  27  |   const text = ps(`${script} | ConvertTo-Json -Compress -Depth 3`)
  28  |   const v = JSON.parse(text || '[]') as T | T[]
  29  |   return Array.isArray(v) ? v : [v]
  30  | }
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
  57  |   expect(one('run-user:RsBrakPliku')).toMatchObject({ enabled: true, program: null, publisher: null, name: 'RsBrakPliku', gone: true })
  58  |   for (const id of ['run-user:RsWlaczony', 'run-user:RsNowy', 'run-user:RsWylaczony']) expect(one(id).gone, id).toBe(false)
  59  |   expect(one('run-user:RsChmura').protected).toMatchObject({ id: 'onedrive' })
  60  |   expect(one('run-machine-32:Rs32').enabled).toBe(false)
  61  |   expect(one('folder-user:Rs skrót.lnk')).toMatchObject({ enabled: false, command: `${notepad} a b` })
  62  |   const theirs = json<{ Name: string }>("Get-CimInstance Win32_StartupCommand | Where-Object { $_.Location -like 'HK*Run' } | Select-Object Name")
  63  |   for (const t of theirs) expect(entries.some((e) => e.id.endsWith(`:${t.Name}`)), t.Name).toBe(true)
  64  | })
  65  | 
  66  | test('tasks are the ones the scheduler shows, hidden ones too', async () => {
  67  |   ps(`$a = New-ScheduledTaskAction -Execute 'C:\\Windows\\System32\\cmd.exe' -Argument '/c exit'; $t = New-ScheduledTaskTrigger -AtLogOn
  68  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName ukryte -Action $a -Trigger $t -Settings (New-ScheduledTaskSettingsSet -Hidden) -Force | Out-Null
  69  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' -Action $a -Force | Out-Null; Disable-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' | Out-Null
  70  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'z sieci' -Action (New-ScheduledTaskAction -Execute '//localhost/C$\\Windows\\System32\\notepad.exe') -Force | Out-Null`)
  71  |   let ours = new Map<string, TaskEntry>()
  72  |   // Windows itself switches some of its tasks on and off between the two readings (PrintJobCleanupTask); a real difference stays.
  73  |   await expect(async () => {
  74  |     const { entries } = await list<TaskEntry>('tasks.list')
  75  |     const theirs = json<{ p: string; on: boolean; hidden: boolean }>("Get-ScheduledTask | ForEach-Object { @{ p = $_.TaskPath + $_.TaskName; on = $_.State -ne 'Disabled'; hidden = $_.Settings.Hidden } }")
  76  |     expect(theirs.length).toBeGreaterThan(50)
  77  |     ours = new Map(entries.map((e) => [e.path, e]))
  78  |     const missing = theirs.filter((t) => !ours.has(t.p)).map((t) => t.p)
  79  |     expect(missing).toEqual([])
  80  |     expect(entries.length).toBe(theirs.length)
  81  |     expect(theirs.filter((t) => ours.get(t.p)!.enabled !== t.on || ours.get(t.p)!.hidden !== t.hidden).map((t) => t.p)).toEqual([])
  82  |   }).toPass({ timeout: 90_000 })
  83  |   expect(ours.get('\\RS test\\ukryte')).toMatchObject({ hidden: true, enabled: true, atStart: true, microsoft: false, command: 'C:\\Windows\\System32\\cmd.exe /c exit', lastRun: null })
  84  |   expect(ours.get('\\RS test\\wyłączone')).toMatchObject({ enabled: false, atStart: false, nextRun: null })
  85  |   // The file is there and could be opened, but nobody looks for it: the service would do that as Windows itself.
  86  |   expect(ours.get('\\RS test\\z sieci')).toMatchObject({ program: null, publisher: null })
  87  | })
  88  | 
  89  | test('services have the names, the start and the state Windows gives them', async () => {
  90  |   const { entries, gaps } = await list<ServiceEntry>('services.list')
  91  |   expect(gaps).toEqual([])
  92  |   const theirs = json<{ Name: string; DisplayName: string; StartMode: string; State: string; ProcessId: number; DelayedAutoStart: boolean }>('Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, ProcessId, DelayedAutoStart')
  93  |   expect(theirs.length).toBeGreaterThan(100)
  94  |   const ours = new Map(entries.map((e) => [e.key.toLowerCase(), e]))
  95  |   const wrong: string[] = []
  96  |   let states = 0
  97  |   for (const t of theirs) {
  98  |     // Windows lists the copy a user's service has for this logon; ours lists the service it was made from.
  99  |     const copy = /^(.+)_[0-9a-f]+$/i.exec(t.Name)?.[1]?.toLowerCase()
  100 |     const copied = copy !== undefined && ours.has(copy)
  101 |     const o = ours.get(copied ? copy : t.Name.toLowerCase())
  102 |     if (!o) { wrong.push(`brak ${t.Name}`); continue }
  103 |     const start = t.StartMode === 'Auto' ? (t.DelayedAutoStart ? 'delayed' : 'auto') : t.StartMode === 'Disabled' ? 'disabled' : 'manual'
  104 |     if (o.start !== start) wrong.push(`${t.Name}: start ${o.start}, Windows ${start}`)
  105 |     if (o.name !== (copied ? t.DisplayName.replace(/_[0-9a-f]+$/i, '') : t.DisplayName)) wrong.push(`${t.Name}: nazwa „${o.name}”, Windows „${t.DisplayName}”`)
  106 |     // A service can start or stop between the two lists.
  107 |     if (!copied && !theirs.some((x) => x.Name.toLowerCase().startsWith(`${t.Name.toLowerCase()}_`)) && o.running !== (t.State !== 'Stopped')) states++
  108 |   }
> 109 |   expect(wrong).toEqual([])
      |                 ^ Error: expect(received).toEqual(expected) // deep equality
  110 |   expect(states).toBeLessThan(8)
  111 |   expect(ours.get('windefend')).toMatchObject({ changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  112 |   expect(ours.get('wuauserv')).toMatchObject({ windows: true, changeable: 'nie' })
  113 |   // The short list (D20, D56): with Windows' consent, and only the change that was checked.
  114 |   for (const [key, only] of [['sysmain', 'manual'], ['spooler', 'manual'], ['diagtrack', 'manual'], ['wsearch', 'delayed']] as const) if (ours.has(key)) expect(ours.get(key), key).toMatchObject({ windows: true, changeable: 'zgoda', only, why: expect.stringMatching(/\.$/) })
  115 | })
  116 | 
  117 | test('processes: what is busy shows as busy, and the sum is the memory and the processor Windows gives', async () => {
  118 |   const loops = spawn('node', ['-e', 'for (;;) { }'], { stdio: 'ignore' })
  119 |   // In pieces, as programs do: Windows counts a write when it ends, and one of 300 MB can outlast the sample.
  120 |   const writes = spawn('node', ['-e', 'const b = Buffer.alloc(300 * 1024 * 1024, 7); const fs = require("fs"); const f = fs.openSync(process.env.TEMP + "/rs-pisanie.bin", "w"); for (let at = 0; ; at = (at + 4194304) % b.length) fs.writeSync(f, b, at, Math.min(4194304, b.length - at), at)'], { stdio: 'ignore' })
  121 |   // The machine of CI is busy and its memory moves by hundreds of megabytes: Windows is asked on both sides of our sample.
  122 |   const windows = (): { total: number; used: number } => {
  123 |     const w = json<{ T: number; F: number }>('Get-CimInstance Win32_OperatingSystem | Select-Object @{n="T";e={$_.TotalVisibleMemorySize}}, @{n="F";e={$_.FreePhysicalMemory}}')[0]!
  124 |     return { total: w.T * 1024, used: (w.T - w.F) * 1024 }
  125 |   }
  126 |   try {
  127 |     await new Promise((r) => setTimeout(r, 6000))
  128 |     const earlier = windows()
  129 |     const before = Date.now()
  130 |     const s = (await agent.ask('processes.sample', { ms: 2000 })) as unknown as ProcessSample
  131 |     const cores = Number(process.env.NUMBER_OF_PROCESSORS)
  132 |     const loop = s.rows.find((r) => r.pid === loops.pid)!
  133 |     // One endless loop is one logical processor.
  134 |     expect(loop.cpuPercent).toBeGreaterThan(50 / cores)
  135 |     expect(loop.cpuPercent).toBeLessThan(150 / cores)
  136 |     const writer = s.rows.find((r) => r.pid === writes.pid)!
  137 |     expect(writer.writeBytesPerSec).toBeGreaterThan(10e6)
  138 |     expect(writer.memoryBytes).toBeGreaterThan(290 * 1024 ** 2)
  139 |     expect(writer.program!.toLowerCase()).toContain('node.exe')
  140 |     expect(s.ms).toBeGreaterThanOrEqual(1900)
  141 |     const total = s.rows.reduce((a, r) => a + r.cpuPercent, 0)
  142 |     expect(Math.abs(total - s.cpuPercent)).toBeLessThan(12)
  143 |     const later = windows()
  144 |     expect(s.memoryTotal).toBe(later.total)
  145 |     expect(s.memoryUsed).toBeGreaterThan(Math.min(earlier.used, later.used) - 400 * 1024 ** 2)
  146 |     expect(s.memoryUsed).toBeLessThan(Math.max(earlier.used, later.used) + 400 * 1024 ** 2)
  147 |     // Every process that was there before the sample and still is; a busy machine starts new ones all the time.
  148 |     const theirsNow = json<{ Id: number; At: number; Name: string }>('Get-CimInstance Win32_Process | Where-Object CreationDate | Select-Object @{n="Id";e={$_.ProcessId}}, Name, @{n="At";e={([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}')
  149 |     const ours = new Set(s.rows.map((r) => r.pid))
  150 |     expect(theirsNow.length).toBeGreaterThan(20)
  151 |     expect(theirsNow.filter((p) => p.Id !== 0 && p.At < before && !ours.has(p.Id))).toEqual([])
  152 |   } finally {
  153 |     loops.kill()
  154 |     writes.kill()
  155 |   }
  156 | })
  157 | 
  158 | test('processes: what may be done with each is read once, so a sample every few seconds costs next to nothing', async () => {
  159 |   const cpu = (): number => Number(ps(`[Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture; (Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds`))
  160 |   let rows: ProcessRow[] = []
  161 |   const cost = async (n: number): Promise<number> => {
  162 |     const before = cpu()
  163 |     for (let i = 0; i < n; i++) rows = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  164 |     return (cpu() - before) / n
  165 |   }
  166 |   const [first, later] = [await cost(1), await cost(30)]
  167 |   console.log(`koszt próbki: pierwsza ${first} ms, następne ${later} ms procesora, procesów ${rows.length}`)
  168 |   // Of one processor, when the window asks every 3 s: less than 2%.
  169 |   expect(later).toBeLessThan(60)
  170 | 
  171 |   for (const r of rows) {
  172 |     expect(r, r.name).toMatchObject({ born: expect.stringMatching(/^\d+$/), windows: expect.any(Number), endable: expect.stringMatching(/^(tak|zgoda|nie)$/) })
  173 |     if (r.endable === 'tak') expect(r.why).toBeNull()
  174 |     else expect(r.why).toMatch(/^[A-ZŻ].*\.$/)
  175 |   }
  176 |   // One that ended meanwhile may have left its number to another program.
  177 |   const makers = new Map(json<{ Id: number; P: string; C: string | null }>('Get-Process | Where-Object Path | Select-Object Id, @{n="P";e={$_.Path}}, @{n="C";e={$_.MainModule.FileVersionInfo.CompanyName}}').map((p) => [`${p.Id} ${p.P.toLowerCase()}`, p.C?.trim() || null]))
  178 |   const same = rows.filter((r) => makers.has(`${r.pid} ${r.program?.toLowerCase()}`))
  179 |   expect(same.length).toBeGreaterThan(20)
  180 |   for (const r of same) expect([r.pid, r.program, r.publisher]).toEqual([r.pid, r.program, makers.get(`${r.pid} ${r.program!.toLowerCase()}`)])
  181 | 
  182 |   // The services with a program of their own lead to the list of services. One that started again between the lists has another
  183 |   // number in each, so only those count that have the same one before and after.
  184 |   const services = async (): Promise<Map<string, number | null>> => new Map((await list<ServiceEntry>('services.list')).entries.map((s) => [s.id, s.pid]))
  185 |   const before = await services()
  186 |   rows = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  187 |   const after = await services(), still = [...before].filter(([id, pid]) => pid !== null && after.get(id) === pid)
  188 |   const led = rows.filter((r) => r.service !== null && still.some(([id]) => id === r.service))
  189 |   expect(led.length).toBeGreaterThan(0)
  190 |   for (const r of led) expect([r.name, r.endable, before.get(r.service!)]).toEqual([r.name, 'nie', r.pid])
  191 | })
  192 | 
  193 | test('the page of add-ons: only a browser of the list and a profile that is there', async () => {
  194 |   const open = (where: unknown, profile: unknown): Promise<Line> => agent.ask('addon.open', { where, profile })
  195 |   for (const [where, profile] of [['opera', 'Default'], ['', 'Default'], [null, 'Default'], ['C:\\Windows\\notepad.exe', 'Default'], ['chrome', ''], ['chrome', '..'], ['chrome', '..\\User Data'], ['chrome', 'Default" --no-sandbox "'], ['firefox', null], ['firefox', 5]]) expect(await open(where, profile), `${String(where)} ${String(profile)}`).toMatchObject({ ok: false, code: 'argument' })
  196 |   for (const where of ['chrome', 'edge', 'firefox']) expect(await open(where, 'rs nie ma takiego')).toMatchObject({ ok: false, code: 'brak' })
  197 | 
  198 |   const profile = `${process.env.APPDATA}\\Mozilla\\Firefox\\Profiles\\rs.proba`
  199 |   mkdirSync(profile, { recursive: true })
  200 |   for (const d of ['Google\\Chrome', 'Microsoft\\Edge']) mkdirSync(`${process.env.LOCALAPPDATA}\\${d}\\User Data\\rs proba`, { recursive: true })
  201 |   // The browser starts itself once more and writes the quotes its own way.
  202 |   const commands = (name: string): string[] => ps(`Get-CimInstance Win32_Process -Filter "Name='${name}'" | % CommandLine`).replaceAll('"', '').split(/\r?\n/)
  203 |   try {
  204 |     expect(await open('firefox', 'rs.proba')).toMatchObject({ ok: true, page: true, address: 'about:addons' })
  205 |     await expect(() => expect(ps(`Get-Process firefox -ErrorAction SilentlyContinue | % MainWindowTitle; exit 0`)).toMatch(/Add-ons Manager|dodat/i)).toPass({ timeout: 90_000 })
  206 |     expect(commands('firefox.exe').some((c) => c.endsWith(`-profile ${profile} about:addons`)), commands('firefox.exe').join('\n')).toBe(true)
  207 |     // These open the right profile, but no page of their own from outside: the window says so.
  208 |     for (const [where, file] of [['chrome', 'chrome.exe'], ['edge', 'msedge.exe']]) {
  209 |       expect(await open(where, 'rs proba')).toMatchObject({ ok: true, page: false, address: `${where}://extensions` })
```