/** „Diagnoza” against a real Windows: its logs, the hardware and the rarer places of autostart. Windows CI only. */
import { expect, test } from '@playwright/test'
import { rmSync, writeFileSync } from 'node:fs'
import type { DiagnosisFacts, TroubleRow, Troubles } from '../../src/shared/diagnosis'
import type { ProcessSample, StartupEntry } from '../../src/shared/slow'
import { Agent, agentAs, exe, makeAccount, prepare, PROGRAMS, ps, ROOT, run, sleep, type Account } from './tools'

type OtherEntry = Pick<StartupEntry, 'id' | 'source' | 'command' | 'program' | 'publisher' | 'gone'>
let agent: Agent, owner: Account
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  prepare()
  owner = makeAccount('rs-wlasciciel')
  agent = Agent.open('helper')
})
test.afterAll(() => agent?.close())

async function read<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  const from = Date.now()
  const r = await agent.ask(cmd, args)
  console.log(`${cmd}: ${Date.now() - from} ms ${JSON.stringify(r).slice(0, 4000)}`)
  expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  // What the owner waits for in front of the screen.
  expect(Date.now() - from).toBeLessThan(10_000)
  return r as unknown as T
}
/** What the same command says to an ordinary account. */
const asOwner = <T,>(cmd: string): T => {
  const r = agentAs(owner, 'helper', [{ send: { cmd } }]).answers[0]!
  expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  return r as unknown as T
}
const json = <T,>(script: string): T => JSON.parse(ps(`${script} | ConvertTo-Json -Compress -Depth 4`)) as T

test('diagnosis.read: memory, BIOS and the disk of Windows as its own tools give them', async () => {
  const f = await read<DiagnosisFacts>('diagnosis.read')
  const theirs = json<{ M: { C: number; S: number | null; R: number | null }[]; Slots: number; Bios: string; Version: string; Disk: number; Kind: string; Batteries: number; Width: number | null; Height: number | null }>(`
    $d = (Get-Partition -DriveLetter C).DiskNumber; $v = Get-CimInstance Win32_VideoController | Where-Object CurrentHorizontalResolution | Select-Object -First 1
    [pscustomobject]@{
      M = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{ C = $_.Capacity; S = $_.Speed; R = $_.ConfiguredClockSpeed } })
      Slots = (Get-CimInstance Win32_PhysicalMemoryArray | Where-Object Use -eq 3 | Measure-Object MemoryDevices -Sum).Sum
      Bios = (Get-CimInstance Win32_BIOS).ReleaseDate.ToUniversalTime().ToString('yyyy-MM-dd'); Version = (Get-CimInstance Win32_BIOS).SMBIOSBIOSVersion
      Disk = $d; Kind = "$((Get-PhysicalDisk | Where-Object DeviceId -eq $d).MediaType)"; Batteries = @(Get-CimInstance Win32_Battery).Count
      Width = $v.CurrentHorizontalResolution; Height = $v.CurrentVerticalResolution }`)
  console.log(JSON.stringify(theirs))
  expect(f.gaps).toEqual([])
  const known = (n: number | null): number | null => n || null
  const sorted = (m: { b: number; d: number | null; r: number | null }[]): unknown[] => m.sort((a, b) => a.b - b.b)
  expect(sorted(f.memory!.modules.map((m) => ({ b: m.bytes, d: m.declared, r: m.running })))).toEqual(sorted(theirs.M.map((m) => ({ b: m.C, d: known(m.S), r: known(m.R) }))))
  expect(f.memory!.slots).toBe(theirs.Slots)
  expect(f.bios).toEqual({ date: theirs.Bios, version: theirs.Version })
  expect(f.systemDisk).toMatchObject({ id: `dysk:${theirs.Disk}` })
  if (theirs.Kind === 'SSD' || theirs.Kind === 'HDD') expect([theirs.Kind === 'HDD', null]).toContain(f.systemDisk!.spins)
  expect(f.batteries!.length).toBe(theirs.Batteries)
  for (const d of f.displays!) {
    expect(d.width).toBeGreaterThan(0)
    if (d.hz !== null && d.bestHz !== null) expect(d.bestHz).toBeGreaterThanOrEqual(d.hz)
  }
  if (theirs.Width !== null && f.displays!.length) expect(f.displays!.map((d) => [d.width, d.height])).toContainEqual([theirs.Width, theirs.Height])
  expect(typeof f.savingPlan).toBe('boolean')
  expect(['oszczedzanie-baterii', 'oszczedny', 'zrownowazony', 'wydajny', 'gra', null]).toContain(f.powerMode)
  for (const z of f.zones ?? []) expect(z.percent).toBeGreaterThanOrEqual(0)

  const theirsToo = asOwner<DiagnosisFacts>('diagnosis.read')
  console.log(`zwykłe konto: ${JSON.stringify(theirsToo)}`)
  for (const part of ['memory', 'bios', 'systemDisk', 'batteries', 'zones', 'gaps'] as const) expect(theirsToo[part], part).toEqual(f[part])
})

test('troubles.list: a real crash and what the drivers and Windows write', async () => {
  // Sources of drivers write without a template; the kernel and the memory guard have one.
  const wrote = ps(`
    $e = New-Object Diagnostics.EventLog 'System'
    function Wpis($source, $id, $what) { $e.Source = $source; $e.WriteEvent((New-Object Diagnostics.EventInstance $id, 0, 'Warning'), $null, $what) }
    Wpis 'disk' 153 @('\\Device\\Harddisk7\\DR7', '0x1234', '0', '\\Device\\00000038')
    Wpis 'stornvme' 129 @('\\Device\\RaidPort1')
    Wpis 'Display' 4101 @('rsproba', '')
    # New-WinEvent takes at most 32 values and spoils some types: the event is written as the bytes its template describes.
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class Pisarz {
      [StructLayout(LayoutKind.Sequential)] struct D { public ushort Id; public byte Version, Channel, Level, Opcode; public ushort Task; public long Keywords; }
      [StructLayout(LayoutKind.Sequential)] struct B { public IntPtr At; public int Size, Kind; }
      [DllImport("advapi32.dll")] static extern int EventRegister(ref Guid provider, IntPtr told, IntPtr context, out long handle);
      [DllImport("advapi32.dll")] static extern int EventWrite(long handle, ref D what, int count, ref B data);
      [DllImport("advapi32.dll")] static extern int EventUnregister(long handle);
      public static string Pisz(Guid provider, int id, int version, int channel, int level, int opcode, int task, long keywords, byte[] bytes) {
        long h; int r = EventRegister(ref provider, IntPtr.Zero, IntPtr.Zero, out h); if (r != 0) return "rejestracja: " + r;
        D d = new D(); d.Id = (ushort)id; d.Version = (byte)version; d.Channel = (byte)channel; d.Level = (byte)level; d.Opcode = (byte)opcode; d.Task = (ushort)task; d.Keywords = keywords;
        B b = new B(); b.At = Marshal.AllocHGlobal(bytes.Length); b.Size = bytes.Length; Marshal.Copy(bytes, 0, b.At, bytes.Length);
        r = EventWrite(h, ref d, 1, ref b); Marshal.FreeHGlobal(b.At); EventUnregister(h);
        return "wynik " + r + ", kanał " + channel + ", poziom " + level + ", słowa 0x" + keywords.ToString("X") + ", bajtów " + bytes.Length; } }'
    function Prawdziwy($provider, $id, $say) {
      $p = Get-WinEvent -ListProvider $provider
      $v = $p.Events | Where-Object Id -eq $id | Sort-Object Version | Select-Object -Last 1
      $bytes = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $bytes
      foreach ($f in ([xml]$v.Template).template.data) {
        $own = $say[$f.name]
        switch ($f.inType) {
          'win:UnicodeString' { $w.Write([byte[]][Text.Encoding]::Unicode.GetBytes("$own" + [char]0)) }
          'win:FILETIME' { $w.Write([uint64][DateTime]::UtcNow.ToFileTimeUtc()) }
          'win:Boolean' { $w.Write([uint32][bool]$own) }
          'win:UInt8' { $w.Write([byte]$own) }
          'win:UInt32' { $w.Write([uint32]$own) }
          'win:UInt64' { $w.Write([uint64]$own) }
          'win:Pointer' { $w.Write([uint64]$own) }
          default { throw "nieznany typ $($f.inType)" }
        } }
      $channel = @($p.LogLinks | ForEach-Object LogName).IndexOf($v.LogLink.LogName)
      $keywords = [long]0; foreach ($k in $v.Keywords) { $keywords = $keywords -bor $k.Value }
      "$provider $id v$($v.Version): $([Pisarz]::Pisz($p.Id, $v.Id, $v.Version, $channel, [int]$v.Level.Value, [int]$v.Opcode.Value, [int]$v.Task.Value, $keywords, $bytes.ToArray()))"
    }
    Prawdziwy 'Microsoft-Windows-Kernel-Power' 41 @{ BugcheckCode = 159 }
    Prawdziwy 'Microsoft-Windows-Kernel-Power' 41 @{ SleepInProgress = 4; LongPowerButtonPressDetected = $true }
    Prawdziwy 'Microsoft-Windows-Resource-Exhaustion-Detector' 2004 @{ Process_1_Name = 'rs-a.exe'; Process_1_CommitCharge = 9000; Process_2_Name = 'rs-b.exe'; Process_2_CommitCharge = 8000 }
    Start-Sleep 1; Get-WinEvent -LogName System -MaxEvents 3 | ForEach-Object { $_.ToXml() }
    Add-Type -TypeDefinition 'public static class P { public static void Main() { System.Runtime.InteropServices.Marshal.WriteInt32(System.IntPtr.Zero, 1); } }' -OutputAssembly '${PROGRAMS}\\rs-awaria.exe' -OutputType ConsoleApplication
    $p = Start-Process '${PROGRAMS}\\rs-awaria.exe' -PassThru -WindowStyle Hidden; "koniec programu: $($p.WaitForExit(60000))"`)
  console.log(wrote)
  let t = await read<Troubles>('troubles.list')
  const crash = (): TroubleRow | undefined => t.rows.find((r) => r.kind === 'awaria' && r.program === 'rs-awaria.exe')
  for (let i = 0; i < 20 && !crash(); i++) {
    await sleep(3000)
    t = (await agent.ask('troubles.list')) as unknown as Troubles
  }
  expect(t.gaps).toEqual([])
  expect(crash()).toMatchObject({ path: expect.stringMatching(/rs-awaria\.exe$/i), module: expect.stringMatching(/\.dll$/i) })
  expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'dysk', what: 'powtorka', disk: 7, driver: 'disk' }))
  expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'dysk', what: 'reset', disk: null, driver: 'stornvme' }))
  expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'karta', driver: 'rsproba' }))
  expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'wylaczenie', stopCode: 159, button: false, sleeping: false }))
  expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'wylaczenie', stopCode: 0, button: true, sleeping: true }))
  // The memory guard names the six largest; the empty places of a shorter list are nobody.
  expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'pamiec', programs: [{ name: 'rs-a.exe', bytes: 9000 }, { name: 'rs-b.exe', bytes: 8000 }] }))

  const counts = json<Record<string, number>>(`
    function Ile($log, $provider, $id) { @(Get-WinEvent -FilterHashtable @{ LogName = $log; ProviderName = $provider; Id = $id; StartTime = (Get-Date).AddDays(-30) } -ErrorAction SilentlyContinue).Count }
    [pscustomobject]@{ awaria = Ile 'Application' 'Application Error' 1000; zawieszenie = Ile 'Application' 'Application Hang' 1002
      wylaczenie = Ile 'System' 'Microsoft-Windows-Kernel-Power' 41; karta = Ile 'System' 'Display' 4101; pamiec = Ile 'System' 'Microsoft-Windows-Resource-Exhaustion-Detector' 2004; powtorka = Ile 'System' 'disk' 153
      najstarsze = [long]((Get-WinEvent -LogName System -Oldest -MaxEvents 1).TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds }`)
  console.log(JSON.stringify(counts))
  t = await read<Troubles>('troubles.list')
  for (const kind of ['awaria', 'zawieszenie', 'wylaczenie', 'karta', 'pamiec'] as const) expect(t.rows.filter((r) => r.kind === kind).length, kind).toBe(counts[kind])
  expect(t.rows.filter((r) => r.kind === 'dysk' && r.what === 'powtorka').length).toBe(counts.powtorka)
  expect(t.partial).toEqual([])
  expect(t.since).toBeGreaterThanOrEqual(counts.najstarsze! - 1000)
  expect(t.since).toBeGreaterThanOrEqual(Date.now() - 31 * 24 * 60 * 60 * 1000)

  // How long each question takes, for the log of CI: the helper's own code, asked beside its program.
  const timer = exe('helper', 'rs-czasy')
  writeFileSync(`${ROOT}\\czasy.cs`, `using System; using System.Diagnostics; using RegulatedSpace;
    public static class Czasy { public static void Main() {
      LogQuestion ask = EventLogs.Questions();
      TroubleList.Fill(new JObj(), delegate(string log, string query, int most, Action<LogEvent> take) {
        Stopwatch clock = Stopwatch.StartNew(); LogRead r = ask(log, query, most, take);
        Console.WriteLine("{0} ms, whole {1}, failed {2}: {3} {4}", clock.ElapsedMilliseconds, r.All, r.Failed, log, query); return r;
      }, EventLogs.Oldest, (DateTime.UtcNow - new DateTime(1970, 1, 1)).Ticks / 10000); } }`)
  const built = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', `/r:${exe('helper', 'rs-agent')}`, `/out:${timer}`, `${ROOT}\\czasy.cs`])
  expect(built.code, built.out).toBe(0)
  const timed = run(timer, [])
  console.log(timed.out)
  expect(timed.out.match(/ms, whole True, failed False: /g), timed.out).toHaveLength(10)

  const theirs = asOwner<Troubles>('troubles.list')
  expect(theirs.gaps).toEqual([])
  expect(theirs.rows).toEqual(t.rows)
})

test('startup.other: RunOnce, the policies and Winlogon, only what does not belong to Windows', async () => {
  const before = await read<{ entries: OtherEntry[]; gaps: string[] }>('startup.other')
  expect(before.gaps).toEqual([])
  const notepad = 'C:\\Windows\\System32\\notepad.exe'
  const CURRENT = 'Microsoft\\Windows\\CurrentVersion', LOGON = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'
  const values: [string, string, string][] = [
    [`HKCU:\\Software\\${CURRENT}\\RunOnce`, 'RsRaz', `"${notepad}" /p`],
    [`HKLM:\\SOFTWARE\\${CURRENT}\\RunOnce`, '!RsRazBrak', 'C:\\nie ma\\start.exe -x'],
    [`HKLM:\\SOFTWARE\\WOW6432Node\\${CURRENT}\\RunOnce`, 'RsRaz32', 'Q:\\nieobecny\\start.exe'],
    [`HKCU:\\Software\\${CURRENT}\\Policies\\Explorer\\Run`, 'RsZasada', notepad],
    [`HKLM:\\SOFTWARE\\${CURRENT}\\Policies\\Explorer\\Run`, 'RsZasadaKomputera', notepad]
  ]
  const usual = json<{ S: string; U: string }>(`Get-ItemProperty 'HKLM:\\${LOGON}' | Select-Object @{n='S';e={$_.Shell}}, @{n='U';e={$_.Userinit}}`)
  console.log(JSON.stringify(usual))
  try {
    ps(`${values.map(([k, n, v]) => `if (-not (Test-Path '${k}')) { New-Item '${k}' -Force | Out-Null }; Set-ItemProperty '${k}' '${n}' '${v}'`).join('\n')}
      Set-ItemProperty 'HKLM:\\${LOGON}' Shell 'explorer.exe,${notepad} /a'
      Set-ItemProperty 'HKLM:\\${LOGON}' Userinit '${usual.U}C:\\nie ma\\init.exe,'
      Set-ItemProperty 'HKCU:\\${LOGON}' Shell 'C:\\Windows\\explorer.exe'`)
    const { entries, gaps } = await read<{ entries: OtherEntry[]; gaps: string[] }>('startup.other')
    expect(gaps).toEqual([])
    const fresh = entries.filter((e) => !before.entries.some((b) => b.id === e.id))
    expect(fresh.map((e) => [e.id, e.gone, e.program !== null])).toEqual([
      ['once-user:RsRaz', false, true],
      ['once-machine:!RsRazBrak', true, false],
      // A disk that is not here now: nobody knows whether the file is.
      ['once-machine-32:RsRaz32', false, false],
      ['policy-user:RsZasada', false, true],
      ['policy-machine:RsZasadaKomputera', false, true],
      [`logon-shell:${notepad} /a`, false, true],
      ['logon-init:C:\\nie ma\\init.exe', true, false]
    ])
    expect(fresh[0]).toMatchObject({ source: 'once-user', command: `"${notepad}" /p`, publisher: 'Microsoft Corporation' })
  } finally {
    ps(`${values.map(([k, n]) => `Remove-ItemProperty '${k}' '${n}' -ErrorAction SilentlyContinue`).join('\n')}
      Set-ItemProperty 'HKLM:\\${LOGON}' Shell '${usual.S}'; Set-ItemProperty 'HKLM:\\${LOGON}' Userinit '${usual.U}'
      Remove-ItemProperty 'HKCU:\\${LOGON}' Shell -ErrorAction SilentlyContinue`)
  }
  expect((await read<{ entries: OtherEntry[] }>('startup.other')).entries).toEqual(before.entries)
})

test('processes.sample: every svchost.exe with the services that run in it', async () => {
  const s = await read<ProcessSample>('processes.sample', { ms: 500 })
  const theirs = json<{ N: string; P: number }[]>(`Get-CimInstance Win32_Service | Where-Object { $_.ProcessId -gt 0 -and $_.PathName -like '*svchost.exe*' } | ForEach-Object { [pscustomobject]@{ N = $_.DisplayName; P = $_.ProcessId } }`)
  const hosts = s.rows.filter((r) => /^svchost$/i.test(r.name) || r.program?.toLowerCase().endsWith('\\svchost.exe'))
  console.log(hosts.map((h) => `${h.pid}: ${h.services?.join(', ') ?? 'nie wiadomo'}`).join(' | '))
  expect(hosts.length).toBeGreaterThan(10)
  // A service may start or stop between the two lists.
  const wrong = theirs.filter((t) => !hosts.find((h) => h.pid === t.P)?.services?.includes(t.N))
  expect(wrong.length, JSON.stringify(wrong)).toBeLessThan(5)
  expect(hosts.filter((h) => !h.services?.length).length).toBeLessThan(5)
  expect(s.rows.filter((r) => !hosts.includes(r)).every((r) => r.services?.length === 0)).toBe(true)
})
