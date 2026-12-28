# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-odczyt.spec.ts >> tasks are the ones the scheduler shows, hidden ones too
- Location: tests\windows\system-odczyt.spec.ts:65:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "\\Microsoft\\Windows\\Printing\\PrintJobCleanupTask",
+ ]
```

# Test source

```ts
  1   | /** What the agent says about autostart, tasks and services against what Windows' own tools say. Windows CI only. */
  2   | import { expect, test } from '@playwright/test'
  3   | import { spawn } from 'node:child_process'
  4   | import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
  5   | import { join, resolve } from 'node:path'
  6   | import { findMoments } from '../../src/shared/recording'
  7   | import type { AddonEntry, ProcessRow, ProcessSample, Recording, SensorRow, ServiceEntry, StartupEntry, SystemFacts, TaskEntry } from '../../src/shared/slow'
  8   | import { Agent, PROGRAMS, ps, ROOT, type Line } from './tools'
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
  68  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' -Action $a -Force | Out-Null; Disable-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' | Out-Null
  69  |     Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'z sieci' -Action (New-ScheduledTaskAction -Execute '//localhost/C$\\Windows\\System32\\notepad.exe') -Force | Out-Null`)
  70  |   const { entries } = await list<TaskEntry>('tasks.list')
  71  |   const theirs = json<{ p: string; on: boolean; hidden: boolean }>("Get-ScheduledTask | ForEach-Object { @{ p = $_.TaskPath + $_.TaskName; on = $_.State -ne 'Disabled'; hidden = $_.Settings.Hidden } }")
  72  |   expect(theirs.length).toBeGreaterThan(50)
  73  |   const ours = new Map(entries.map((e) => [e.path, e]))
  74  |   const missing = theirs.filter((t) => !ours.has(t.p)).map((t) => t.p)
  75  |   expect(missing).toEqual([])
  76  |   expect(entries.length).toBe(theirs.length)
> 77  |   expect(theirs.filter((t) => ours.get(t.p)!.enabled !== t.on || ours.get(t.p)!.hidden !== t.hidden).map((t) => t.p)).toEqual([])
      |                                                                                                                       ^ Error: expect(received).toEqual(expected) // deep equality
  78  |   expect(ours.get('\\RS test\\ukryte')).toMatchObject({ hidden: true, enabled: true, atStart: true, microsoft: false, command: 'C:\\Windows\\System32\\cmd.exe /c exit', lastRun: null })
  79  |   expect(ours.get('\\RS test\\wyłączone')).toMatchObject({ enabled: false, atStart: false, nextRun: null })
  80  |   // The file is there and could be opened, but nobody looks for it: the service would do that as Windows itself.
  81  |   expect(ours.get('\\RS test\\z sieci')).toMatchObject({ program: null, publisher: null })
  82  | })
  83  | 
  84  | test('services have the names, the start and the state Windows gives them', async () => {
  85  |   const { entries, gaps } = await list<ServiceEntry>('services.list')
  86  |   expect(gaps).toEqual([])
  87  |   const theirs = json<{ Name: string; DisplayName: string; StartMode: string; State: string; ProcessId: number; DelayedAutoStart: boolean }>('Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, ProcessId, DelayedAutoStart')
  88  |   expect(theirs.length).toBeGreaterThan(100)
  89  |   const ours = new Map(entries.map((e) => [e.key.toLowerCase(), e]))
  90  |   const wrong: string[] = []
  91  |   let states = 0
  92  |   for (const t of theirs) {
  93  |     // Windows lists the copy a user's service has for this logon; ours lists the service it was made from.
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
```