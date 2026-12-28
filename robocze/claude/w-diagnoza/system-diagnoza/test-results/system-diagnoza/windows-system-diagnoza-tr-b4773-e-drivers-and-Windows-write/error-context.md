# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-diagnoza.spec.ts >> troubles.list: a real crash and what the drivers and Windows write
- Location: tests\windows\system-diagnoza.spec.ts:68:1

# Error details

```
Error: expect(received).toContainEqual(expected) // deep equality

Expected value: ObjectContaining {"button": false, "kind": "wylaczenie", "sleeping": false, "stopCode": 159}
Received array: [{"at": 1798493132492, "kind": "awaria", "module": "KERNELBASE.dll", "path": "C:\\rs-test\\programy\\rs-awaria.exe", "program": "rs-awaria.exe"}, {"at": 1798493131139, "driver": "rsproba", "kind": "karta"}, {"at": 1798493131138, "disk": null, "driver": "stornvme", "kind": "dysk", "what": "reset"}, {"at": 1798493131137, "disk": 7, "driver": "disk", "kind": "dysk", "what": "powtorka"}]
```

# Test source

```ts
  17  | 
  18  | async function read<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  19  |   const from = Date.now()
  20  |   const r = await agent.ask(cmd, args)
  21  |   console.log(`${cmd}: ${Date.now() - from} ms ${JSON.stringify(r).slice(0, 4000)}`)
  22  |   expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  23  |   // What the owner waits for in front of the screen.
  24  |   expect(Date.now() - from).toBeLessThan(10_000)
  25  |   return r as unknown as T
  26  | }
  27  | /** What the same command says to an ordinary account. */
  28  | const asOwner = <T,>(cmd: string): T => {
  29  |   const r = agentAs(owner, 'helper', [{ send: { cmd } }]).answers[0]!
  30  |   expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  31  |   return r as unknown as T
  32  | }
  33  | const json = <T,>(script: string): T => JSON.parse(ps(`${script} | ConvertTo-Json -Compress -Depth 4`)) as T
  34  | 
  35  | test('diagnosis.read: memory, BIOS and the disk of Windows as its own tools give them', async () => {
  36  |   const f = await read<DiagnosisFacts>('diagnosis.read')
  37  |   const theirs = json<{ M: { C: number; S: number | null; R: number | null }[]; Slots: number; Bios: string; Version: string; Disk: number; Kind: string; Batteries: number; Width: number | null; Height: number | null }>(`
  38  |     $d = (Get-Partition -DriveLetter C).DiskNumber; $v = Get-CimInstance Win32_VideoController | Where-Object CurrentHorizontalResolution | Select-Object -First 1
  39  |     [pscustomobject]@{
  40  |       M = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{ C = $_.Capacity; S = $_.Speed; R = $_.ConfiguredClockSpeed } })
  41  |       Slots = (Get-CimInstance Win32_PhysicalMemoryArray | Where-Object Use -eq 3 | Measure-Object MemoryDevices -Sum).Sum
  42  |       Bios = (Get-CimInstance Win32_BIOS).ReleaseDate.ToUniversalTime().ToString('yyyy-MM-dd'); Version = (Get-CimInstance Win32_BIOS).SMBIOSBIOSVersion
  43  |       Disk = $d; Kind = "$((Get-PhysicalDisk | Where-Object DeviceId -eq $d).MediaType)"; Batteries = @(Get-CimInstance Win32_Battery).Count
  44  |       Width = $v.CurrentHorizontalResolution; Height = $v.CurrentVerticalResolution }`)
  45  |   console.log(JSON.stringify(theirs))
  46  |   expect(f.gaps).toEqual([])
  47  |   const known = (n: number | null): number | null => n || null
  48  |   const sorted = (m: { b: number; d: number | null; r: number | null }[]): unknown[] => m.sort((a, b) => a.b - b.b)
  49  |   expect(sorted(f.memory!.modules.map((m) => ({ b: m.bytes, d: m.declared, r: m.running })))).toEqual(sorted(theirs.M.map((m) => ({ b: m.C, d: known(m.S), r: known(m.R) }))))
  50  |   expect(f.memory!.slots).toBe(theirs.Slots)
  51  |   expect(f.bios).toEqual({ date: theirs.Bios, version: theirs.Version })
  52  |   expect(f.systemDisk).toMatchObject({ id: `dysk:${theirs.Disk}` })
  53  |   if (theirs.Kind === 'SSD' || theirs.Kind === 'HDD') expect([theirs.Kind === 'HDD', null]).toContain(f.systemDisk!.spins)
  54  |   expect(f.batteries!.length).toBe(theirs.Batteries)
  55  |   for (const d of f.displays!) {
  56  |     expect(d.width).toBeGreaterThan(0)
  57  |     if (d.hz !== null && d.bestHz !== null) expect(d.bestHz).toBeGreaterThanOrEqual(d.hz)
  58  |   }
  59  |   if (theirs.Width !== null && f.displays!.length) expect(f.displays!.map((d) => [d.width, d.height])).toContainEqual([theirs.Width, theirs.Height])
  60  |   expect(['oszczedzanie-baterii', 'oszczedny', 'zrownowazony', 'wydajny', 'gra', null]).toContain(f.powerMode)
  61  |   for (const z of f.zones ?? []) expect(z.percent).toBeGreaterThanOrEqual(0)
  62  | 
  63  |   const theirsToo = asOwner<DiagnosisFacts>('diagnosis.read')
  64  |   console.log(`zwykłe konto: ${JSON.stringify(theirsToo)}`)
  65  |   for (const part of ['memory', 'bios', 'systemDisk', 'batteries', 'zones', 'gaps'] as const) expect(theirsToo[part], part).toEqual(f[part])
  66  | })
  67  | 
  68  | test('troubles.list: a real crash and what the drivers and Windows write', async () => {
  69  |   // Sources of drivers write without a template; the kernel and the memory guard have one.
  70  |   const wrote = ps(`
  71  |     $e = New-Object Diagnostics.EventLog 'System'
  72  |     function Wpis($source, $id, $what) { $e.Source = $source; $e.WriteEvent((New-Object Diagnostics.EventInstance $id, 0, 'Warning'), $null, $what) }
  73  |     Wpis 'disk' 153 @('\\Device\\Harddisk7\\DR7', '0x1234', '0', '\\Device\\00000038')
  74  |     Wpis 'stornvme' 129 @('\\Device\\RaidPort1')
  75  |     Wpis 'Display' 4101 @('rsproba', '')
  76  |     # New-WinEvent takes at most 32 values and spoils some types: the event is written as the bytes its template describes.
  77  |     Add-Type -ReferencedAssemblies System.Core -TypeDefinition 'using System; using System.Diagnostics.Eventing; using System.Runtime.InteropServices; public class Pisarz : EventProvider { public Pisarz(Guid g) : base(g) { } public bool Pisz(EventDescriptor d, byte[] b) { GCHandle h = GCHandle.Alloc(b, GCHandleType.Pinned); try { return WriteEvent(ref d, b.Length, h.AddrOfPinnedObject()); } finally { h.Free(); } } }'
  78  |     function Prawdziwy($provider, $id, $say) {
  79  |       $p = Get-WinEvent -ListProvider $provider
  80  |       $v = $p.Events | Where-Object Id -eq $id | Sort-Object Version | Select-Object -Last 1
  81  |       $bytes = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $bytes
  82  |       foreach ($f in ([xml]$v.Template).template.data) {
  83  |         $own = $say[$f.name]
  84  |         switch ($f.inType) {
  85  |           'win:UnicodeString' { $w.Write([byte[]][Text.Encoding]::Unicode.GetBytes("$own" + [char]0)) }
  86  |           'win:FILETIME' { $w.Write([uint64][DateTime]::UtcNow.ToFileTimeUtc()) }
  87  |           'win:Boolean' { $w.Write([uint32][bool]$own) }
  88  |           'win:UInt8' { $w.Write([byte]$own) }
  89  |           'win:UInt32' { $w.Write([uint32]$own) }
  90  |           'win:UInt64' { $w.Write([uint64]$own) }
  91  |           'win:Pointer' { $w.Write([uint64]$own) }
  92  |           default { throw "nieznany typ $($f.inType)" }
  93  |         } }
  94  |       $channel = @($p.LogLinks | ForEach-Object LogName).IndexOf($v.LogLink.LogName)
  95  |       $keywords = [long]0; foreach ($k in $v.Keywords) { $keywords = $keywords -bor $k.Value }
  96  |       $d = New-Object Diagnostics.Eventing.EventDescriptor ([int]$v.Id), ([byte]$v.Version), ([byte]$channel), ([byte]$v.Level.Value), ([byte]$v.Opcode.Value), ([int]$v.Task.Value), $keywords
  97  |       "$provider $id v$($v.Version): $((New-Object Pisarz $p.Id).Pisz($d, $bytes.ToArray()))"
  98  |     }
  99  |     Prawdziwy 'Microsoft-Windows-Kernel-Power' 41 @{ BugcheckCode = 159 }
  100 |     Prawdziwy 'Microsoft-Windows-Kernel-Power' 41 @{ SleepInProgress = 4; LongPowerButtonPressDetected = $true }
  101 |     Prawdziwy 'Microsoft-Windows-Resource-Exhaustion-Detector' 2004 @{ Process_1_Name = 'rs-a.exe'; Process_1_CommitCharge = 9000; Process_2_Name = 'rs-b.exe'; Process_2_CommitCharge = 8000 }
  102 |     Get-WinEvent -LogName System -MaxEvents 3 | ForEach-Object { $_.ToXml() }
  103 |     Add-Type -TypeDefinition 'public static class P { public static void Main() { System.Runtime.InteropServices.Marshal.WriteInt32(System.IntPtr.Zero, 1); } }' -OutputAssembly '${PROGRAMS}\\rs-awaria.exe' -OutputType ConsoleApplication
  104 |     $p = Start-Process '${PROGRAMS}\\rs-awaria.exe' -PassThru -WindowStyle Hidden; "koniec programu: $($p.WaitForExit(60000))"`)
  105 |   console.log(wrote)
  106 |   let t = await read<Troubles>('troubles.list')
  107 |   const crash = (): TroubleRow | undefined => t.rows.find((r) => r.kind === 'awaria' && r.program === 'rs-awaria.exe')
  108 |   for (let i = 0; i < 20 && !crash(); i++) {
  109 |     await sleep(3000)
  110 |     t = (await agent.ask('troubles.list')) as unknown as Troubles
  111 |   }
  112 |   expect(t.gaps).toEqual([])
  113 |   expect(crash()).toMatchObject({ path: expect.stringMatching(/rs-awaria\.exe$/i), module: expect.stringMatching(/\.dll$/i) })
  114 |   expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'dysk', what: 'powtorka', disk: 7, driver: 'disk' }))
  115 |   expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'dysk', what: 'reset', disk: null, driver: 'stornvme' }))
  116 |   expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'karta', driver: 'rsproba' }))
> 117 |   expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'wylaczenie', stopCode: 159, button: false, sleeping: false }))
      |                  ^ Error: expect(received).toContainEqual(expected) // deep equality
  118 |   expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'wylaczenie', stopCode: 0, button: true, sleeping: true }))
  119 |   // The memory guard names the six largest; the empty places of a shorter list are nobody.
  120 |   expect(t.rows).toContainEqual(expect.objectContaining({ kind: 'pamiec', programs: [{ name: 'rs-a.exe', bytes: 9000 }, { name: 'rs-b.exe', bytes: 8000 }] }))
  121 | 
  122 |   const counts = json<Record<string, number>>(`
  123 |     function Ile($log, $provider, $id) { @(Get-WinEvent -FilterHashtable @{ LogName = $log; ProviderName = $provider; Id = $id; StartTime = (Get-Date).AddDays(-30) } -ErrorAction SilentlyContinue).Count }
  124 |     [pscustomobject]@{ awaria = Ile 'Application' 'Application Error' 1000; zawieszenie = Ile 'Application' 'Application Hang' 1002
  125 |       wylaczenie = Ile 'System' 'Microsoft-Windows-Kernel-Power' 41; karta = Ile 'System' 'Display' 4101; pamiec = Ile 'System' 'Microsoft-Windows-Resource-Exhaustion-Detector' 2004; powtorka = Ile 'System' 'disk' 153
  126 |       najstarsze = [long]((Get-WinEvent -LogName System -Oldest -MaxEvents 1).TimeCreated.ToUniversalTime() - [DateTime]'1970-01-01').TotalMilliseconds }`)
  127 |   console.log(JSON.stringify(counts))
  128 |   t = await read<Troubles>('troubles.list')
  129 |   for (const kind of ['awaria', 'zawieszenie', 'wylaczenie', 'karta', 'pamiec'] as const) expect(t.rows.filter((r) => r.kind === kind).length, kind).toBe(counts[kind])
  130 |   expect(t.rows.filter((r) => r.kind === 'dysk' && r.what === 'powtorka').length).toBe(counts.powtorka)
  131 |   expect(t.since).toBeGreaterThanOrEqual(counts.najstarsze! - 1000)
  132 |   expect(t.since).toBeGreaterThanOrEqual(Date.now() - 31 * 24 * 60 * 60 * 1000)
  133 | 
  134 |   const theirs = asOwner<Troubles>('troubles.list')
  135 |   expect(theirs.gaps).toEqual([])
  136 |   expect(theirs.rows).toEqual(t.rows)
  137 | })
  138 | 
  139 | test('startup.other: RunOnce, the policies and Winlogon, only what does not belong to Windows', async () => {
  140 |   const before = await read<{ entries: OtherEntry[]; gaps: string[] }>('startup.other')
  141 |   expect(before.gaps).toEqual([])
  142 |   const notepad = 'C:\\Windows\\System32\\notepad.exe'
  143 |   const CURRENT = 'Microsoft\\Windows\\CurrentVersion', LOGON = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'
  144 |   const values: [string, string, string][] = [
  145 |     [`HKCU:\\Software\\${CURRENT}\\RunOnce`, 'RsRaz', `"${notepad}" /p`],
  146 |     [`HKLM:\\SOFTWARE\\${CURRENT}\\RunOnce`, '!RsRazBrak', 'C:\\nie ma\\start.exe -x'],
  147 |     [`HKLM:\\SOFTWARE\\WOW6432Node\\${CURRENT}\\RunOnce`, 'RsRaz32', 'Q:\\nieobecny\\start.exe'],
  148 |     [`HKCU:\\Software\\${CURRENT}\\Policies\\Explorer\\Run`, 'RsZasada', notepad],
  149 |     [`HKLM:\\SOFTWARE\\${CURRENT}\\Policies\\Explorer\\Run`, 'RsZasadaKomputera', notepad]
  150 |   ]
  151 |   const usual = json<{ S: string; U: string }>(`Get-ItemProperty 'HKLM:\\${LOGON}' | Select-Object @{n='S';e={$_.Shell}}, @{n='U';e={$_.Userinit}}`)
  152 |   console.log(JSON.stringify(usual))
  153 |   try {
  154 |     ps(`${values.map(([k, n, v]) => `if (-not (Test-Path '${k}')) { New-Item '${k}' -Force | Out-Null }; Set-ItemProperty '${k}' '${n}' '${v}'`).join('\n')}
  155 |       Set-ItemProperty 'HKLM:\\${LOGON}' Shell 'explorer.exe,${notepad} /a'
  156 |       Set-ItemProperty 'HKLM:\\${LOGON}' Userinit '${usual.U}C:\\nie ma\\init.exe,'
  157 |       Set-ItemProperty 'HKCU:\\${LOGON}' Shell 'C:\\Windows\\explorer.exe'`)
  158 |     const { entries, gaps } = await read<{ entries: OtherEntry[]; gaps: string[] }>('startup.other')
  159 |     expect(gaps).toEqual([])
  160 |     const fresh = entries.filter((e) => !before.entries.some((b) => b.id === e.id))
  161 |     expect(fresh.map((e) => [e.id, e.gone, e.program !== null])).toEqual([
  162 |       ['once-user:RsRaz', false, true],
  163 |       ['once-machine:!RsRazBrak', true, false],
  164 |       // A disk that is not here now: nobody knows whether the file is.
  165 |       ['once-machine-32:RsRaz32', false, false],
  166 |       ['policy-user:RsZasada', false, true],
  167 |       ['policy-machine:RsZasadaKomputera', false, true],
  168 |       [`logon-shell:${notepad} /a`, false, true],
  169 |       ['logon-init:C:\\nie ma\\init.exe', true, false]
  170 |     ])
  171 |     expect(fresh[0]).toMatchObject({ source: 'once-user', command: `"${notepad}" /p`, publisher: 'Microsoft Corporation' })
  172 |   } finally {
  173 |     ps(`${values.map(([k, n]) => `Remove-ItemProperty '${k}' '${n}' -ErrorAction SilentlyContinue`).join('\n')}
  174 |       Set-ItemProperty 'HKLM:\\${LOGON}' Shell '${usual.S}'; Set-ItemProperty 'HKLM:\\${LOGON}' Userinit '${usual.U}'
  175 |       Remove-ItemProperty 'HKCU:\\${LOGON}' Shell -ErrorAction SilentlyContinue`)
  176 |   }
  177 |   expect((await read<{ entries: OtherEntry[] }>('startup.other')).entries).toEqual(before.entries)
  178 | })
  179 | 
  180 | test('processes.sample: every svchost.exe with the services that run in it', async () => {
  181 |   const s = await read<ProcessSample>('processes.sample', { ms: 500 })
  182 |   const theirs = json<{ N: string; P: number }[]>(`Get-CimInstance Win32_Service | Where-Object { $_.ProcessId -gt 0 -and $_.PathName -like '*svchost.exe*' } | ForEach-Object { [pscustomobject]@{ N = $_.DisplayName; P = $_.ProcessId } }`)
  183 |   const hosts = s.rows.filter((r) => /^svchost$/i.test(r.name) || r.program?.toLowerCase().endsWith('\\svchost.exe'))
  184 |   console.log(hosts.map((h) => `${h.pid}: ${h.services?.join(', ') ?? 'nie wiadomo'}`).join(' | '))
  185 |   expect(hosts.length).toBeGreaterThan(10)
  186 |   // A service may start or stop between the two lists.
  187 |   const wrong = theirs.filter((t) => !hosts.find((h) => h.pid === t.P)?.services?.includes(t.N))
  188 |   expect(wrong.length, JSON.stringify(wrong)).toBeLessThan(5)
  189 |   expect(hosts.filter((h) => !h.services?.length).length).toBeLessThan(5)
  190 |   expect(s.rows.filter((r) => !hosts.includes(r)).every((r) => r.services?.length === 0)).toBe(true)
  191 | })
  192 | 
```