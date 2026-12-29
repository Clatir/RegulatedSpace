/** What the agent says about autostart, tasks and services against what Windows' own tools say. Windows CI only. */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { findMoments } from '../../src/shared/recording'
import type { AddonEntry, ProcessRow, ProcessSample, Recording, SensorRow, ServiceEntry, StartupEntry, SystemFacts, TaskEntry } from '../../src/shared/slow'
import { Agent, PROGRAMS, ps, ROOT, type Line } from './tools'

let agent: Agent
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(PROGRAMS, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  agent = Agent.open('helper')
})
test.afterAll(() => agent?.close())

async function list<T>(cmd: string): Promise<{ entries: T[]; gaps: string[] }> {
  const from = Date.now()
  const r = await agent.ask(cmd)
  console.log(`${cmd}: ${Date.now() - from} ms`)
  expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  return r as unknown as { entries: T[]; gaps: string[] }
}
const json = <T,>(script: string): T[] => {
  const text = ps(`${script} | ConvertTo-Json -Compress -Depth 3`)
  const v = JSON.parse(text || '[]') as T | T[]
  return Array.isArray(v) ? v : [v]
}

test('autostart has the entries and the switches of Task Manager', async () => {
  const RUN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
  const APPROVED = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
  ps(`
    foreach ($k in '${RUN}', '${APPROVED}\\Run', '${APPROVED}\\StartupFolder', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32') { if (-not (Test-Path $k)) { New-Item $k -Force | Out-Null } }
    Set-ItemProperty '${RUN}' RsWlaczony '"C:\\Windows\\System32\\notepad.exe" /p'
    Set-ItemProperty '${RUN}' RsNowy 'C:\\Windows\\System32\\cmd.exe'
    Set-ItemProperty '${RUN}' RsWylaczony '%windir%\\System32\\notepad.exe'
    Set-ItemProperty '${RUN}' RsBrakPliku 'C:\\nie ma\\takiego programu.exe -x'
    Set-ItemProperty '${RUN}' RsChmura '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background'
    Set-ItemProperty '${APPROVED}\\Run' RsWlaczony ([byte[]](2,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary
    Set-ItemProperty '${APPROVED}\\Run' RsWylaczony ([byte[]](3,0,0,0,1,2,3,4,5,6,7,8)) -Type Binary
    Set-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run' Rs32 'C:\\Windows\\System32\\notepad.exe'
    Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32' Rs32 ([byte[]](1,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup') + '\\Rs skrót.lnk'); $s.TargetPath = 'C:\\Windows\\System32\\notepad.exe'; $s.Arguments = 'a b'; $s.Save()
    Set-ItemProperty '${APPROVED}\\StartupFolder' 'Rs skrót.lnk' ([byte[]](3,0,0,0,0,0,0,0,0,0,0,0)) -Type Binary`)
  const { entries, gaps } = await list<StartupEntry>('startup.list')
  expect(gaps).toEqual([])
  const one = (id: string): StartupEntry => entries.find((e) => e.id === id)!
  const notepad = 'C:\\Windows\\System32\\notepad.exe'
  expect(one('run-user:RsWlaczony')).toMatchObject({ enabled: true, source: 'run-user', command: `"${notepad}" /p`, publisher: 'Microsoft Corporation', protected: null })
  expect(one('run-user:RsWlaczony').program!.toLowerCase()).toBe(notepad.toLowerCase())
  expect(one('run-user:RsNowy').enabled).toBe(true)
  expect(one('run-user:RsWylaczony').enabled).toBe(false)
  expect(one('run-user:RsWylaczony').program!.toLowerCase()).toBe(notepad.toLowerCase())
  expect(one('run-user:RsBrakPliku')).toMatchObject({ enabled: true, program: null, publisher: null, name: 'RsBrakPliku', gone: true })
  for (const id of ['run-user:RsWlaczony', 'run-user:RsNowy', 'run-user:RsWylaczony']) expect(one(id).gone, id).toBe(false)
  expect(one('run-user:RsChmura').protected).toMatchObject({ id: 'onedrive' })
  expect(one('run-machine-32:Rs32').enabled).toBe(false)
  expect(one('folder-user:Rs skrót.lnk')).toMatchObject({ enabled: false, command: `${notepad} a b` })
  const theirs = json<{ Name: string }>("Get-CimInstance Win32_StartupCommand | Where-Object { $_.Location -like 'HK*Run' } | Select-Object Name")
  for (const t of theirs) expect(entries.some((e) => e.id.endsWith(`:${t.Name}`)), t.Name).toBe(true)
})

test('tasks are the ones the scheduler shows, hidden ones too', async () => {
  ps(`$a = New-ScheduledTaskAction -Execute 'C:\\Windows\\System32\\cmd.exe' -Argument '/c exit'; $t = New-ScheduledTaskTrigger -AtLogOn
    Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName ukryte -Action $a -Trigger $t -Settings (New-ScheduledTaskSettingsSet -Hidden) -Force | Out-Null
    Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' -Action $a -Force | Out-Null; Disable-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'wyłączone' | Out-Null
    Register-ScheduledTask -TaskPath '\\RS test\\' -TaskName 'z sieci' -Action (New-ScheduledTaskAction -Execute '//localhost/C$\\Windows\\System32\\notepad.exe') -Force | Out-Null`)
  let ours = new Map<string, TaskEntry>()
  // Windows itself switches some of its tasks on and off between the two readings (PrintJobCleanupTask); a real difference stays.
  await expect(async () => {
    const { entries } = await list<TaskEntry>('tasks.list')
    const theirs = json<{ p: string; on: boolean; hidden: boolean }>("Get-ScheduledTask | ForEach-Object { @{ p = $_.TaskPath + $_.TaskName; on = $_.State -ne 'Disabled'; hidden = $_.Settings.Hidden } }")
    expect(theirs.length).toBeGreaterThan(50)
    ours = new Map(entries.map((e) => [e.path, e]))
    const missing = theirs.filter((t) => !ours.has(t.p)).map((t) => t.p)
    expect(missing).toEqual([])
    expect(entries.length).toBe(theirs.length)
    expect(theirs.filter((t) => ours.get(t.p)!.enabled !== t.on || ours.get(t.p)!.hidden !== t.hidden).map((t) => t.p)).toEqual([])
  }).toPass({ timeout: 90_000 })
  expect(ours.get('\\RS test\\ukryte')).toMatchObject({ hidden: true, enabled: true, atStart: true, microsoft: false, command: 'C:\\Windows\\System32\\cmd.exe /c exit', lastRun: null })
  expect(ours.get('\\RS test\\wyłączone')).toMatchObject({ enabled: false, atStart: false, nextRun: null })
  // The file is there and could be opened, but nobody looks for it: the service would do that as Windows itself.
  expect(ours.get('\\RS test\\z sieci')).toMatchObject({ program: null, publisher: null })
})

test('services have the names, the start and the state Windows gives them', async () => {
  const { entries, gaps } = await list<ServiceEntry>('services.list')
  expect(gaps).toEqual([])
  const theirs = json<{ Name: string; DisplayName: string; StartMode: string; State: string; ProcessId: number; DelayedAutoStart: boolean }>('Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, ProcessId, DelayedAutoStart')
  expect(theirs.length).toBeGreaterThan(100)
  const ours = new Map(entries.map((e) => [e.key.toLowerCase(), e]))
  const wrong: string[] = []
  let states = 0
  for (const t of theirs) {
    // Windows lists the copy a user's service has for this logon; ours lists the service it was made from.
    const copy = /^(.+)_[0-9a-f]+$/i.exec(t.Name)?.[1]?.toLowerCase()
    const copied = copy !== undefined && ours.has(copy)
    const o = ours.get(copied ? copy : t.Name.toLowerCase())
    if (!o) { wrong.push(`brak ${t.Name}`); continue }
    const start = t.StartMode === 'Auto' ? (t.DelayedAutoStart ? 'delayed' : 'auto') : t.StartMode === 'Disabled' ? 'disabled' : 'manual'
    if (o.start !== start) wrong.push(`${t.Name}: start ${o.start}, Windows ${start}`)
    if (o.name !== (copied ? t.DisplayName.replace(/_[0-9a-f]+$/i, '') : t.DisplayName)) wrong.push(`${t.Name}: nazwa „${o.name}”, Windows „${t.DisplayName}”`)
    // A service can start or stop between the two lists.
    if (!copied && !theirs.some((x) => x.Name.toLowerCase().startsWith(`${t.Name.toLowerCase()}_`)) && o.running !== (t.State !== 'Stopped')) states++
  }
  expect(wrong).toEqual([])
  expect(states).toBeLessThan(8)
  expect(ours.get('windefend')).toMatchObject({ changeable: 'nie', protected: { id: 'zabezpieczenia' } })
  expect(ours.get('wuauserv')).toMatchObject({ windows: true, changeable: 'nie' })
  // The short list (D20, D56): with Windows' consent, and only the change that was checked.
  for (const [key, only] of [['sysmain', 'manual'], ['spooler', 'manual'], ['diagtrack', 'manual'], ['wsearch', 'delayed']] as const) if (ours.has(key)) expect(ours.get(key), key).toMatchObject({ windows: true, changeable: 'zgoda', only, why: expect.stringMatching(/\.$/) })
})

test('processes: what is busy shows as busy, and the sum is the memory and the processor Windows gives', async () => {
  const loops = spawn('node', ['-e', 'for (;;) { }'], { stdio: 'ignore' })
  // In pieces, as programs do: Windows counts a write when it ends, and one of 300 MB can outlast the sample.
  const writes = spawn('node', ['-e', 'const b = Buffer.alloc(300 * 1024 * 1024, 7); const fs = require("fs"); const f = fs.openSync(process.env.TEMP + "/rs-pisanie.bin", "w"); for (let at = 0; ; at = (at + 4194304) % b.length) fs.writeSync(f, b, at, Math.min(4194304, b.length - at), at)'], { stdio: 'ignore' })
  // The machine of CI is busy and its memory moves by hundreds of megabytes: Windows is asked on both sides of our sample.
  const windows = (): { total: number; used: number } => {
    const w = json<{ T: number; F: number }>('Get-CimInstance Win32_OperatingSystem | Select-Object @{n="T";e={$_.TotalVisibleMemorySize}}, @{n="F";e={$_.FreePhysicalMemory}}')[0]!
    return { total: w.T * 1024, used: (w.T - w.F) * 1024 }
  }
  try {
    await new Promise((r) => setTimeout(r, 6000))
    const earlier = windows()
    const before = Date.now()
    const s = (await agent.ask('processes.sample', { ms: 2000 })) as unknown as ProcessSample
    const cores = Number(process.env.NUMBER_OF_PROCESSORS)
    const loop = s.rows.find((r) => r.pid === loops.pid)!
    // One endless loop is one logical processor.
    expect(loop.cpuPercent).toBeGreaterThan(50 / cores)
    expect(loop.cpuPercent).toBeLessThan(150 / cores)
    const writer = s.rows.find((r) => r.pid === writes.pid)!
    expect(writer.writeBytesPerSec).toBeGreaterThan(10e6)
    expect(writer.memoryBytes).toBeGreaterThan(290 * 1024 ** 2)
    expect(writer.program!.toLowerCase()).toContain('node.exe')
    expect(s.ms).toBeGreaterThanOrEqual(1900)
    const total = s.rows.reduce((a, r) => a + r.cpuPercent, 0)
    expect(Math.abs(total - s.cpuPercent)).toBeLessThan(12)
    const later = windows()
    expect(s.memoryTotal).toBe(later.total)
    expect(s.memoryUsed).toBeGreaterThan(Math.min(earlier.used, later.used) - 400 * 1024 ** 2)
    expect(s.memoryUsed).toBeLessThan(Math.max(earlier.used, later.used) + 400 * 1024 ** 2)
    // Every process that was there before the sample and still is; a busy machine starts new ones all the time.
    const theirsNow = json<{ Id: number; At: number; Name: string }>('Get-CimInstance Win32_Process | Where-Object CreationDate | Select-Object @{n="Id";e={$_.ProcessId}}, Name, @{n="At";e={([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}')
    const ours = new Set(s.rows.map((r) => r.pid))
    expect(theirsNow.length).toBeGreaterThan(20)
    expect(theirsNow.filter((p) => p.Id !== 0 && p.At < before && !ours.has(p.Id))).toEqual([])
  } finally {
    loops.kill()
    writes.kill()
  }
})

test('processes: what may be done with each is read once, so a sample every few seconds costs next to nothing', async () => {
  const cpu = (): number => Number(ps(`[Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture; (Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds`))
  let rows: ProcessRow[] = []
  const cost = async (n: number): Promise<number> => {
    const before = cpu()
    for (let i = 0; i < n; i++) rows = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
    return (cpu() - before) / n
  }
  const [first, later] = [await cost(1), await cost(30)]
  console.log(`koszt próbki: pierwsza ${first} ms, następne ${later} ms procesora, procesów ${rows.length}`)
  // Of one processor, when the window asks every 3 s: less than 2%.
  expect(later).toBeLessThan(60)

  for (const r of rows) {
    expect(r, r.name).toMatchObject({ born: expect.stringMatching(/^\d+$/), windows: expect.any(Number), endable: expect.stringMatching(/^(tak|zgoda|nie)$/) })
    if (r.endable === 'tak') expect(r.why).toBeNull()
    else expect(r.why).toMatch(/^[A-ZŻ].*\.$/)
  }
  // One that ended meanwhile may have left its number to another program.
  const makers = new Map(json<{ Id: number; P: string; C: string | null }>('Get-Process | Where-Object Path | Select-Object Id, @{n="P";e={$_.Path}}, @{n="C";e={$_.MainModule.FileVersionInfo.CompanyName}}').map((p) => [`${p.Id} ${p.P.toLowerCase()}`, p.C?.trim() || null]))
  const same = rows.filter((r) => makers.has(`${r.pid} ${r.program?.toLowerCase()}`))
  expect(same.length).toBeGreaterThan(20)
  for (const r of same) expect([r.pid, r.program, r.publisher]).toEqual([r.pid, r.program, makers.get(`${r.pid} ${r.program!.toLowerCase()}`)])

  // The services with a program of their own lead to the list of services. One that started again between the lists has another
  // number in each, so only those count that have the same one before and after.
  const services = async (): Promise<Map<string, number | null>> => new Map((await list<ServiceEntry>('services.list')).entries.map((s) => [s.id, s.pid]))
  const before = await services()
  rows = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  const after = await services(), still = [...before].filter(([id, pid]) => pid !== null && after.get(id) === pid)
  const led = rows.filter((r) => r.service !== null && still.some(([id]) => id === r.service))
  expect(led.length).toBeGreaterThan(0)
  for (const r of led) expect([r.name, r.endable, before.get(r.service!)]).toEqual([r.name, 'nie', r.pid])
})

test('the page of add-ons: only a browser of the list and a profile that is there', async () => {
  const open = (where: unknown, profile: unknown): Promise<Line> => agent.ask('addon.open', { where, profile })
  for (const [where, profile] of [['opera', 'Default'], ['', 'Default'], [null, 'Default'], ['C:\\Windows\\notepad.exe', 'Default'], ['chrome', ''], ['chrome', '..'], ['chrome', '..\\User Data'], ['chrome', 'Default" --no-sandbox "'], ['firefox', null], ['firefox', 5]]) expect(await open(where, profile), `${String(where)} ${String(profile)}`).toMatchObject({ ok: false, code: 'argument' })
  for (const where of ['chrome', 'edge', 'firefox']) expect(await open(where, 'rs nie ma takiego')).toMatchObject({ ok: false, code: 'brak' })

  const profile = `${process.env.APPDATA}\\Mozilla\\Firefox\\Profiles\\rs.proba`
  mkdirSync(profile, { recursive: true })
  for (const d of ['Google\\Chrome', 'Microsoft\\Edge']) mkdirSync(`${process.env.LOCALAPPDATA}\\${d}\\User Data\\rs proba`, { recursive: true })
  // The browser starts itself once more and writes the quotes its own way.
  const commands = (name: string): string[] => ps(`Get-CimInstance Win32_Process -Filter "Name='${name}'" | % CommandLine`).replaceAll('"', '').split(/\r?\n/)
  try {
    expect(await open('firefox', 'rs.proba')).toMatchObject({ ok: true, page: true, address: 'about:addons' })
    await expect(() => expect(ps(`Get-Process firefox -ErrorAction SilentlyContinue | % MainWindowTitle; exit 0`)).toMatch(/Add-ons Manager|dodat/i)).toPass({ timeout: 90_000 })
    expect(commands('firefox.exe').some((c) => c.endsWith(`-profile ${profile} about:addons`)), commands('firefox.exe').join('\n')).toBe(true)
    // These open the right profile, but no page of their own from outside: the window says so.
    for (const [where, file] of [['chrome', 'chrome.exe'], ['edge', 'msedge.exe']]) {
      expect(await open(where, 'rs proba')).toMatchObject({ ok: true, page: false, address: `${where}://extensions` })
      await expect(() => expect(commands(file!).some((c) => c.endsWith(`--profile-directory=rs proba ${where}://extensions`)), commands(file!).join('\n')).toBe(true)).toPass({ timeout: 60_000 })
    }
  } finally {
    ps(`Get-Process chrome, msedge, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0`)
  }
})

test('sensors: a row for the card, every disk and the processor, with the reason where there is no number', async () => {
  const from = Date.now()
  const r = (await agent.ask('sensors.read')) as unknown as { ok: boolean; rows: SensorRow[] }
  console.log(`sensors.read: ${Date.now() - from} ms`)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  const disks = json<{ Number: number; FriendlyName: string }>('Get-Disk | Select-Object Number, FriendlyName')
  expect(r.rows.filter((x) => x.kind === 'dysk').map((x) => x.id).sort()).toEqual(disks.map((d) => `dysk:${d.Number}`).sort())
  expect(r.rows.filter((x) => x.kind === 'karta').length).toBeGreaterThan(0)
  expect(r.rows.filter((x) => x.kind === 'procesor').length).toBe(1)
  for (const x of r.rows) {
    if (x.celsius === null) expect(x.detail).toMatch(/\.$/)
    else expect(x.celsius).toBeGreaterThan(5)
  }
  console.log(JSON.stringify(r.rows))
})

test('facts about Windows are the ones its own tools give', async () => {
  const f = (await agent.ask('system.facts')) as unknown as SystemFacts
  const theirs = json<{ H: boolean; P: string; F: number | null; C: number[] | null }>(`[pscustomobject]@{
    H = (Get-CimInstance Win32_ComputerSystem).HypervisorPresent
    P = ((powercfg /getactivescheme) -replace '.*\\((.*)\\).*', '$1')
    F = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power').HiberbootEnabled
    C = @((Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard Win32_DeviceGuard).SecurityServicesRunning) }`)[0]!
  console.log(JSON.stringify(f), JSON.stringify(theirs))
  expect(f.hypervisor).toBe(theirs.H)
  expect(f.powerPlan).toBe(theirs.P)
  expect(f.coreIsolation).toBe((theirs.C ?? []).includes(2))
  if (theirs.F === 0) expect(f.fastStartup).toBe(false)
  expect(f.virtualBox).toBeNull()
})

test('Explorer add-ons: only what does not come with Windows, each once', async () => {
  const { entries, gaps } = await list<AddonEntry>('addons.list')
  expect(gaps).toEqual([])
  for (const e of entries) expect(e.program!.toLowerCase().startsWith('c:\\windows\\') || /WinBuild/.test(e.version ?? ''), e.program!).toBe(false)
  expect(entries.filter((e) => e.name.startsWith('7-Zip')).length).toBeLessThan(2)
  expect(new Set(entries.map((e) => e.program!.toLowerCase())).size).toBe(entries.length)
  for (const e of entries) expect(e, e.name).toMatchObject({ changeable: expect.stringMatching(/^(tak|nie)$/), changeId: null, why: e.changeable === 'tak' ? null : expect.stringMatching(/\.$/) })
  // The machine of the CI has at least one: 7-Zip or Git.
  console.log(entries.map((e) => `${e.name} ${e.version ?? ''}`).join(' | '))
  expect(entries.length).toBeGreaterThan(0)
})

test('the recording costs at most 2% of six processors (spec. 6, i5-8400)', async () => {
  const used = () => Number(ps(`[math]::Round((Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds)`))
  expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  // The first readings open the disks and the card.
  await new Promise((r) => setTimeout(r, 2000))
  const [from, before] = [Date.now(), used()]
  await new Promise((r) => setTimeout(r, 15_000))
  const [took, spent] = [Date.now() - from, used() - before]
  expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  console.log(`nagrywanie: ${spent} ms procesora na ${took} ms, czyli ${((100 * spent) / took / 6).toFixed(2)}% z sześciu rdzeni`)
  expect(spent / took / 6).toBeLessThan(0.02)
})

test('the recording finds the program that slowed the computer down', async () => {
  const out = join(ROOT, 'nagranie.json')
  expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  expect(await agent.ask('rec.start')).toMatchObject({ ok: false, code: 'zajete' })
  await new Promise((r) => setTimeout(r, 6000))
  // One endless loop on every logical processor.
  const load = spawn('node', ['-e', 'const { Worker, isMainThread } = require("worker_threads"); if (isMainThread) for (let i = 1; i < require("os").cpus().length; i++) new Worker("for (;;) { }", { eval: true }); for (;;) { }'], { stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 5000))
  load.kill()
  expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  expect(rec.samples.length).toBeGreaterThan(30)
  const gaps = rec.samples.slice(1).map((s, i) => s.t - rec.samples[i]!.t).sort((a, b) => a - b)
  expect(gaps[gaps.length >> 1]).toBeLessThan(300)
  expect(rec.samples[0]!.disks.length).toBeGreaterThan(0)
  const found = findMoments(rec)
  console.log(JSON.stringify(found), `${(readFileSync(out).length / 1024).toFixed(0)} KB, ${rec.samples.length} próbek`)
  const cpu = found.find((m) => m.cause === 'procesor' || m.also.includes('procesor'))
  expect(cpu, JSON.stringify(rec.samples.map((s) => s.cpu))).toBeTruthy()
  expect(found.flatMap((m) => m.culprits.map((c) => c.pid))).toContain(load.pid)
  // The recording says which process each number was, also of one that ended before it was saved.
  expect(rec.origins![load.pid!]).toMatchObject({ born: expect.stringMatching(/^\d+$/) as unknown })
  const now = (await agent.ask('processes.sample', { ms: 500 })).rows as ProcessRow[]
  const same = now.filter((r) => rec.origins![r.pid]?.born === r.born && rec.origins![r.pid]!.program)
  expect(same.length).toBeGreaterThan(0)
  for (const r of same) expect(rec.origins![r.pid]!.program, r.name).toBe(r.program)
})
