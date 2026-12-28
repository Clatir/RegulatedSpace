# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-programy.spec.ts >> an uninstaller is waited for to its end, and only an entry that is gone counts as removed
- Location: tests\windows\system-programy.spec.ts:121:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 3
+ Received  + 1

  Object {
-   "gone": true,
-   "launcher": false,
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  49  |     Add RsSterownik @{ DisplayName = 'Karta Graphics Driver 1.0' }
  50  |     Add RsPusty @{ Publisher = 'bez nazwy' }`)
  51  |   const { entries, gaps } = await programs()
  52  |   expect(gaps).toEqual([])
  53  |   const one = (id: string): ProgramEntry | undefined => entries.find((e) => e.id === `hkcu:${id}`)
  54  |   expect(one('RsEdytor')).toMatchObject({ name: 'Edytor próbny', publisher: 'Wydawca', version: '1.2', source: 'windows', folder: `${APPS}\\Edytor`, claimedBytes: 2048 * 1024, canUninstall: true, essential: null, installedAt: new Date(2025, 2, 1).getTime() })
  55  |   expect(one('RsEdytor')!.executables.map((e) => e.toLowerCase()).sort()).toEqual([`${APPS}\\Edytor\\bin\\pomoc.exe`, `${APPS}\\Edytor\\edytor.exe`].map((e) => e.toLowerCase()))
  56  |   expect(one('RsIkona')).toMatchObject({ folder: `${APPS}\\Edytor`, canUninstall: true })
  57  |   expect(one('RsIkona')!.installedAt).toBeGreaterThan(Date.now() - 3600_000)
  58  |   expect(one('RsSzeroki')).toMatchObject({ folder: null, executables: [], installedAt: null })
  59  |   expect(one('RsSterownik')).toMatchObject({ essential: 'sterownik', canUninstall: false })
  60  |   for (const id of ['RsUkryty', 'RsCzesc', 'RsPusty']) expect(one(id), id).toBeUndefined()
  61  | 
  62  |   const theirs = ps(`
  63  |     $all = foreach ($k in 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*') { Get-ItemProperty $k -ErrorAction SilentlyContinue }
  64  |     $all | Where-Object { $_.DisplayName -and $_.DisplayName.Trim() -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and -not $_.ReleaseType } | ForEach-Object { $_.DisplayName.Trim() } | Sort-Object -Unique`).split(/\r?\n/).filter(Boolean)
  65  |   const ours = new Set(entries.filter((e) => e.id.startsWith('hklm')).map((e) => e.name))
  66  |   expect(theirs.length).toBeGreaterThan(5)
  67  |   expect([...ours].sort()).toEqual([...new Set(theirs)].sort())
  68  |   for (const e of entries) expect(e.folder ?? 'x', e.name).not.toMatch(/^C:\\(Windows|Program Files( \(x86\))?|ProgramData)?$/i)
  69  |   console.log(entries.filter((e) => e.essential).map((e) => `${e.essential}: ${e.name}`).join('\n'))
  70  | })
  71  | 
  72  | test('apps of the Store are the packages of the account that have something to open', async () => {
  73  |   const { entries } = await programs()
  74  |   const theirs = ps(`Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.IsResourcePackage -and $_.SignatureKind -ne 'System' -and $_.InstallLocation -and $_.InstallLocation -notlike 'C:\\Windows\\*' } | ForEach-Object { 'store:' + $_.PackageFamilyName }`).split(/\r?\n/).filter(Boolean)
  75  |   const ours = entries.filter((e) => e.id.startsWith('store:'))
  76  |   console.log(`Sklep: Windows ${theirs.length}, RS ${ours.length}: ${ours.map((e) => e.name).join(', ')}`)
  77  |   for (const e of ours) {
  78  |     expect(theirs, e.name).toContain(e.id)
  79  |     expect(`${e.name} ${e.publisher}`).not.toMatch(/ms-resource|@\{/)
  80  |     expect(e.executables.some((x) => x.includes('!')), e.name).toBe(true)
  81  |   }
  82  | })
  83  | 
  84  | test('games come from the libraries of Steam and Epic, with the day of the last play', async () => {
  85  |   const steam = `${ROOT}\\Steam`
  86  |   const second = `${ROOT}\\Gry`
  87  |   for (const d of [`${steam}\\steamapps\\common\\Pierwsza gra`, `${steam}\\userdata\\1\\config`, `${second}\\steamapps\\common\\Druga`, `${APPS}\\EpicGra`]) mkdirSync(d, { recursive: true })
  88  |   const slash = (p: string): string => p.replace(/\\/g, '\\\\')
  89  |   writeFileSync(`${steam}\\steamapps\\libraryfolders.vdf`, `"libraryfolders"\n{\n"0"\n{\n"path" "${slash(steam)}"\n}\n"1"\n{\n"path" "${slash(second)}"\n}\n}`)
  90  |   writeFileSync(`${steam}\\steamapps\\appmanifest_10.acf`, '"AppState"\n{\n"appid" "10"\n"name" "Gra pierwsza"\n"installdir" "Pierwsza gra"\n"LastPlayed" "1700000000"\n}')
  91  |   writeFileSync(`${second}\\steamapps\\appmanifest_20.acf`, '"AppState"\n{\n"appid" "20"\n"name" "Gra druga"\n"installdir" "Druga"\n"LastPlayed" "0"\n}')
  92  |   writeFileSync(`${steam}\\userdata\\1\\config\\localconfig.vdf`, '"UserLocalConfigStore"\n{\n"Software"\n{\n"Valve"\n{\n"Steam"\n{\n"apps"\n{\n"10"\n{\n"LastPlayed" "1710000000"\n}\n}\n}\n}\n}\n}')
  93  |   mkdirSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests', { recursive: true })
  94  |   writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\a.item', JSON.stringify({ DisplayName: 'Gra Epic', AppName: 'abc', AppVersionString: '3', InstallLocation: `${APPS}\\EpicGra` }))
  95  |   writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\b.item', '{ zepsuty')
  96  |   ps(`New-Item 'HKCU:\\Software\\Valve\\Steam' -Force | Out-Null; Set-ItemProperty 'HKCU:\\Software\\Valve\\Steam' SteamPath '${steam.replace(/\\/g, '/').toLowerCase()}'`)
  97  |   const { entries, gaps } = await programs()
  98  |   expect(gaps).toEqual(['Jedna z gier Epic Games ma nieczytelny opis.'])
  99  |   expect(entries.find((e) => e.id === 'steam:10')).toMatchObject({ name: 'Gra pierwsza', source: 'steam', canUninstall: true })
  100 |   expect(entries.find((e) => e.id === 'steam:20')!.folder!.toLowerCase()).toBe(`${second}\\steamapps\\common\\Druga`.toLowerCase())
  101 |   expect(entries.find((e) => e.id === 'epic:abc')).toMatchObject({ name: 'Gra Epic', source: 'epic', version: '3', folder: `${APPS}\\EpicGra`, canUninstall: false })
  102 | 
  103 |   const COUNT = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count'
  104 |   // „{System32}\rs-slad.exe” and a full path, written as Explorer does.
  105 |   const rot = (s: string): string => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))
  106 |   ps(`
  107 |     if (-not (Test-Path '${COUNT}')) { New-Item '${COUNT}' -Force | Out-Null }
  108 |     $b = New-Object byte[] 72; [BitConverter]::GetBytes(([DateTime]'2025-02-03T04:05:06Z').ToFileTimeUtc()).CopyTo($b, 60)
  109 |     Set-ItemProperty '${COUNT}' '${rot('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\rs-slad.exe')}' $b -Type Binary
  110 |     Set-ItemProperty '${COUNT}' '${rot(`${APPS}\\Edytor\\edytor.exe`)}' $b -Type Binary
  111 |     Set-ItemProperty '${COUNT}' '${rot('UEME_CTLSESSION')}' $b -Type Binary`)
  112 |   const r = (await agent.ask('usage.user')) as unknown as Usage
  113 |   const at = Date.parse('2025-02-03T04:05:06Z')
  114 |   expect(r.traces).toContainEqual({ source: 'userassist', program: 'C:\\Windows\\system32\\rs-slad.exe', at })
  115 |   expect(r.traces).toContainEqual({ source: 'userassist', program: `${APPS}\\Edytor\\edytor.exe`, at })
  116 |   expect(r.traces.some((t) => t.program.startsWith('UEME'))).toBe(false)
  117 |   expect(r.traces.filter((t) => t.source === 'launcher').map((t) => t.at)).toEqual([1710000000000])
  118 |   expect(r.coverage).toEqual([{ source: 'launcher', since: 0 }])
  119 | })
  120 | 
  121 | test('an uninstaller is waited for to its end, and only an entry that is gone counts as removed', async () => {
  122 |   const dir = `${APPS}\\Do usuniecia`
  123 |   mkdirSync(dir, { recursive: true })
  124 |   // As the common installers do it: a copy in the temporary folder does the work, the first process ends at once.
  125 |   ps(`
  126 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
  127 |       using System; using System.Diagnostics; using System.IO; using System.Threading; using Microsoft.Win32;
  128 |       static class P { static void Main(string[] a) {
  129 |         string me = Process.GetCurrentProcess().MainModule.FileName;
  130 |         if (a[0] == "/anuluj") return;
  131 |         if (a[0] == "/x") { string copy = Path.Combine(Path.GetTempPath(), "rs-unins-kopia.exe"); File.Copy(me, copy, true); Process.Start(new ProcessStartInfo(copy, "/kopia " + a[1]) { UseShellExecute = false }); return; }
  132 |         Thread.Sleep(4000);
  133 |         Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\" + a[1]);
  134 |       } }'
  135 |     foreach ($x in @('RsUsun', '/x RsUsun'), @('RsAnuluj', '/anuluj')) {
  136 |       New-Item "${UNINSTALL}\\$($x[0])" -Force | Out-Null
  137 |       Set-ItemProperty "${UNINSTALL}\\$($x[0])" DisplayName $x[0]
  138 |       Set-ItemProperty "${UNINSTALL}\\$($x[0])" UninstallString "${dir}\\unins000.exe $($x[1])"
  139 |     }
  140 |     New-Item "${UNINSTALL}\\RsBezPliku" -Force | Out-Null
  141 |     Set-ItemProperty "${UNINSTALL}\\RsBezPliku" DisplayName 'Bez pliku'
  142 |     Set-ItemProperty "${UNINSTALL}\\RsBezPliku" UninstallString '"${dir}\\nie-ma.exe" /x'`)
  143 |   const from = Date.now()
  144 |   const both = await Promise.all([agent.ask('programs.uninstall', { id: 'hkcu:RsUsun' }), agent.ask('programs.uninstall', { id: 'hkcu:RsAnuluj' })])
  145 |   expect(both.filter((r) => r.code === 'zajete'), JSON.stringify(both)).toHaveLength(1)
  146 |   const first = both.find((r) => r.ok)!
  147 |   // Whichever came first; the other one is asked for again.
  148 |   const usun = both[0]!.ok ? first : await agent.ask('programs.uninstall', { id: 'hkcu:RsUsun' })
> 149 |   expect(usun).toMatchObject({ ok: true, gone: true, launcher: false })
      |                ^ Error: expect(received).toMatchObject(expected)
  150 |   expect(Date.now() - from).toBeGreaterThan(4000)
  151 |   expect(both[1]!.ok ? first : await agent.ask('programs.uninstall', { id: 'hkcu:RsAnuluj' })).toMatchObject({ ok: true, gone: false })
  152 |   expect(await agent.ask('programs.uninstall', { id: 'hkcu:RsUsun' })).toMatchObject({ ok: false, code: 'brak' })
  153 |   expect(await agent.ask('programs.uninstall', { id: 'hkcu:RsBezPliku' })).toMatchObject({ ok: false, code: 'brak' })
  154 |   // What the program left stays until it is chosen by hand.
  155 |   expect(existsSync(`${dir}\\unins000.exe`)).toBe(true)
  156 | })
  157 | 
  158 | test('the service reads the starts Windows wrote down, and says how far they reach', async () => {
  159 |   // A server keeps no Prefetch by itself, so a file of it is made here, packed the way Windows packs them.
  160 |   const made = Date.parse('2025-05-06T07:08:09Z')
  161 |   const name = 'RS-SLAD.EXE'
  162 |   ps(`
  163 |     Add-Type -Namespace Rs -Name Pack -MemberDefinition '
  164 |       [DllImport("ntdll.dll")] public static extern uint RtlGetCompressionWorkSpaceSize(ushort f, out uint a, out uint b);
  165 |       [DllImport("ntdll.dll")] public static extern uint RtlCompressBuffer(ushort f, byte[] i, int il, byte[] o, int ol, int chunk, out int n, byte[] w);'
  166 |     $serial = '{0:x8}' -f [Convert]::ToUInt32((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").VolumeSerialNumber, 16)
  167 |     $path = "\\VOLUME{01d5a1b2c3d4e5f6-$serial}\\RS-TEST\\${name}"
  168 |     $list = [Text.Encoding]::Unicode.GetBytes("$path\`0")
  169 |     $b = New-Object byte[] (0x130 + $list.Length)
  170 |     [BitConverter]::GetBytes(31).CopyTo($b, 0); [Text.Encoding]::ASCII.GetBytes('SCCA').CopyTo($b, 4); [Text.Encoding]::Unicode.GetBytes('${name}').CopyTo($b, 16)
  171 |     [BitConverter]::GetBytes(0x130).CopyTo($b, 0x64); [BitConverter]::GetBytes($list.Length).CopyTo($b, 0x68)
  172 |     [BitConverter]::GetBytes(([DateTime]'2025-05-06T07:08:09Z').ToFileTimeUtc()).CopyTo($b, 0x80); $list.CopyTo($b, 0x130)
  173 |     $a = [uint32]0; $f = [uint32]0; [Rs.Pack]::RtlGetCompressionWorkSpaceSize(4, [ref]$a, [ref]$f) | Out-Null
  174 |     $o = New-Object byte[] ($b.Length * 2 + 1024); $n = 0
  175 |     $s = [Rs.Pack]::RtlCompressBuffer(4, $b, $b.Length, $o, $o.Length, 4096, [ref]$n, (New-Object byte[] $a)); if ($s -ne 0) { throw "pakowanie: $s" }
  176 |     New-Item 'C:\\Windows\\Prefetch' -ItemType Directory -Force | Out-Null
  177 |     $w = [IO.File]::Create('C:\\Windows\\Prefetch\\${name}-0BADF00D.pf'); $w.Write([Text.Encoding]::ASCII.GetBytes('MAM'), 0, 3); $w.WriteByte(4); $w.Write([BitConverter]::GetBytes($b.Length), 0, 4); $w.Write($o, 0, $n); $w.Close()`)
  178 |   const first = (await agent.service('usage.system')) as unknown as Usage
  179 |   console.log(JSON.stringify({ coverage: first.coverage, gaps: first.gaps, n: first.traces.length, przyklad: first.traces.slice(0, 5) }))
  180 |   expect(first).toMatchObject({ ok: true, gaps: [] })
  181 |   expect(first.traces).toContainEqual({ source: 'prefetch', program: `C:\\RS-TEST\\${name}`, at: made })
  182 |   const prefetch = first.coverage.find((c) => c.source === 'prefetch')!
  183 |   expect(prefetch.since === null || prefetch.since <= Date.now()).toBe(true)
  184 | 
  185 |   // One file nobody can read may be about any program: nothing is said about what is missing.
  186 |   writeFileSync('C:\\Windows\\Prefetch\\RS-ZLY.EXE-00000001.pf', Buffer.from('4d414d0410000000ffff', 'hex'))
  187 |   const second = (await agent.service('usage.system')) as unknown as Usage
  188 |   expect(second.coverage.find((c) => c.source === 'prefetch')).toEqual({ source: 'prefetch', since: null })
  189 |   expect(second.gaps.join(' ')).toContain('Prefetch')
  190 |   rmSync('C:\\Windows\\Prefetch\\RS-ZLY.EXE-00000001.pf')
  191 |   rmSync(`C:\\Windows\\Prefetch\\${name}-0BADF00D.pf`)
  192 | })
  193 | 
```