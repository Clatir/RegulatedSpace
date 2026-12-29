# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-programy.spec.ts >> lista programów czyta się także wtedy, gdy inny program zakłada i usuwa klucze w rejestrze
- Location: tests\windows\system-programy.spec.ts:98:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 38

- Array []
+ Array [
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+   "Program pomocniczy nie wykonał polecenia: No more data is available.
+ ",
+ ]
```

# Test source

```ts
  14  |   for (const d of [PROGRAMS, APPS]) mkdirSync(d, { recursive: true })
  15  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  16  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  17  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  18  |   agent = Agent.open('helper')
  19  | })
  20  | test.afterAll(async () => {
  21  |   await agent?.close()
  22  |   await stopService(REAL)
  23  |   run(exe('helper', 'rs-setup'), ['remove'])
  24  |   ps(`Remove-Item '${UNINSTALL}\\Rs*' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'HKCU:\\Software\\Valve' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'C:\\ProgramData\\Epic' -Recurse -Force -ErrorAction SilentlyContinue`)
  25  | })
  26  | 
  27  | const programs = async (): Promise<{ entries: ProgramEntry[]; gaps: string[]; hidden: InstalledPart[] }> => {
  28  |   const from = Date.now()
  29  |   const r = await agent.ask('programs.list')
  30  |   expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  31  |   console.log(`programs.list: ${Date.now() - from} ms, ${(r.entries as unknown[]).length}`)
  32  |   return r as unknown as { entries: ProgramEntry[]; gaps: string[]; hidden: InstalledPart[] }
  33  | }
  34  | interface Usage {
  35  |   traces: UsageTrace[]
  36  |   coverage: UsageCoverage[]
  37  |   gaps: string[]
  38  | }
  39  | 
  40  | /** The image of the test machine has packages without their manifest. Each has to be named, and nothing else may be. */
  41  | const storeGaps = (): string[] =>
  42  |   ps(`Get-ChildItem 'HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages' | ForEach-Object {
  43  |     $root = $_.GetValue('PackageRootFolder')
  44  |     if ($root -and $_.PSChildName.Split('_').Count -eq 5 -and -not $root.StartsWith($env:windir, 'OrdinalIgnoreCase') -and (Test-Path -LiteralPath $root) -and -not (Test-Path -LiteralPath (Join-Path $root 'AppxManifest.xml'))) { $_.PSChildName.Split('_')[0] } }`)
  45  |     .split(/\r?\n/)
  46  |     .filter(Boolean)
  47  |     .map((name) => `Aplikacja ze Sklepu „${name}” nie ma swojego opisu.`)
  48  | 
  49  | test('the list has the programs of Windows’ own list, and only those', async () => {
  50  |   mkdirSync(`${APPS}\\Edytor\\bin`, { recursive: true })
  51  |   for (const f of ['edytor.exe', 'bin\\pomoc.exe', 'unins000.exe']) copyFileSync('C:\\Windows\\System32\\where.exe', `${APPS}\\Edytor\\${f}`)
  52  |   ps(`
  53  |     function Add($key, $values) { New-Item "${UNINSTALL}\\$key" -Force | Out-Null; foreach ($n in $values.Keys) { Set-ItemProperty "${UNINSTALL}\\$key" $n $values[$n] } }
  54  |     Add RsEdytor @{ DisplayName = 'Edytor próbny'; Publisher = 'Wydawca'; DisplayVersion = '1.2'; InstallDate = '20250301'; EstimatedSize = 2048; InstallLocation = '"${APPS}\\Edytor\\"'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" /x' }
  55  |     Add RsIkona @{ DisplayName = 'Tylko ikona'; DisplayIcon = '"${APPS}\\Edytor\\edytor.exe",0'; UninstallString = 'MsiExec.exe /X{00000000-0000-0000-0000-000000000000}' }
  56  |     Add RsPakiet @{ DisplayName = 'Pakiet'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" /uninstall' }
  57  |     Add RsCichy @{ DisplayName = 'Cichy'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" --uninstall -s' }
  58  |     Add RsSzeroki @{ DisplayName = 'Szeroki folder'; InstallLocation = 'C:\\Program Files'; UninstallString = 'x' }
  59  |     Add RsPobrane @{ DisplayName = 'Instalator w pobranych'; InstallLocation = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path; UninstallString = 'x' }
  60  |     Add RsUkryty @{ DisplayName = 'Ukryty'; Publisher = 'Wydawca'; SystemComponent = 1; InstallLocation = '${APPS}\\Edytor' }
  61  |     Add RsCzesc @{ DisplayName = 'Poprawka'; ParentKeyName = 'RsEdytor' }
  62  |     Add RsArgus @{ DisplayName = 'Wentylatory'; Publisher = 'Argotronic UG'; UninstallString = 'x' }
  63  |     Add RsSterownik @{ DisplayName = 'Karta Graphics Driver 1.0' }
  64  |     Add RsPusty @{ Publisher = 'bez nazwy' }`)
  65  |   const { entries, gaps, hidden } = await programs()
  66  |   expect(gaps).toEqual(storeGaps())
  67  |   // Not a row, but still installed: what it could be using is not left behind.
  68  |   expect(hidden).toContainEqual({ name: 'Ukryty', publisher: 'Wydawca', folder: `${APPS}\\Edytor` })
  69  |   const one = (id: string): ProgramEntry | undefined => entries.find((e) => e.id === `hkcu:${id}`)
  70  |   expect(one('RsEdytor')).toMatchObject({ name: 'Edytor próbny', publisher: 'Wydawca', version: '1.2', source: 'windows', folder: `${APPS}\\Edytor`, claimedBytes: 2048 * 1024, canUninstall: true, essential: null, installedAt: new Date(2025, 2, 1).getTime() })
  71  |   expect(one('RsEdytor')!.executables.map((e) => e.toLowerCase()).sort()).toEqual([`${APPS}\\Edytor\\bin\\pomoc.exe`, `${APPS}\\Edytor\\edytor.exe`].map((e) => e.toLowerCase()))
  72  |   expect(one('RsIkona')).toMatchObject({ folder: `${APPS}\\Edytor`, canUninstall: true })
  73  |   expect([one('RsEdytor'), one('RsIkona')].map((e) => e!.quiet)).toEqual([false, false])
  74  |   // Chat programs of this kind go away without a word.
  75  |   expect(one('RsCichy')).toMatchObject({ quiet: true })
  76  |   // Installers made with WiX: some of them ask, some do not, and the entry does not tell which.
  77  |   expect(one('RsPakiet')).toMatchObject({ quiet: true })
  78  |   expect(one('RsIkona')!.installedAt).toBeGreaterThan(Date.now() - 3600_000)
  79  |   expect(one('RsSzeroki')).toMatchObject({ folder: null, executables: [], installedAt: null })
  80  |   // Wherever the person keeps the downloads: what lies there is theirs, not a part of the program.
  81  |   expect(one('RsPobrane')).toMatchObject({ folder: null })
  82  |   // Its warning (D22) comes along, so that it is said before the uninstaller starts.
  83  |   expect(one('RsArgus')).toMatchObject({ essential: 'w-tle', protected: { id: 'argus', warning: expect.stringContaining('wentylatorami') } })
  84  |   expect(one('RsEdytor')).toMatchObject({ protected: null })
  85  |   expect(one('RsSterownik')).toMatchObject({ essential: 'sterownik', canUninstall: false })
  86  |   for (const id of ['RsUkryty', 'RsCzesc', 'RsPusty']) expect(one(id), id).toBeUndefined()
  87  | 
  88  |   const theirs = ps(`
  89  |     $all = foreach ($k in 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*') { Get-ItemProperty $k -ErrorAction SilentlyContinue }
  90  |     $all | Where-Object { $_.DisplayName -and $_.DisplayName.Trim() -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and -not $_.ReleaseType } | ForEach-Object { $_.DisplayName.Trim() } | Sort-Object -Unique`).split(/\r?\n/).filter(Boolean)
  91  |   const ours = new Set(entries.filter((e) => e.id.startsWith('hklm')).map((e) => e.name))
  92  |   expect(theirs.length).toBeGreaterThan(5)
  93  |   expect([...ours].sort()).toEqual([...new Set(theirs)].sort())
  94  |   for (const e of entries) expect(e.folder ?? 'x', e.name).not.toMatch(/^C:\\(Windows|Program Files( \(x86\))?|ProgramData)?$/i)
  95  |   console.log(entries.filter((e) => e.essential).map((e) => `${e.essential}: ${e.name}`).join('\n'))
  96  | })
  97  | 
  98  | test('lista programów czyta się także wtedy, gdy inny program zakłada i usuwa klucze w rejestrze', async () => {
  99  |   // Says so after one whole round: a key that could not be opened would leave nothing to go wrong.
  100 |   const busy = spawn('powershell.exe', ['-NoProfile', '-Command', `
  101 |     $ErrorActionPreference = 'Stop'
  102 |     $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall')
  103 |     function Round { foreach ($i in 1..60) { $k.CreateSubKey("RsZnika$i").Close() }; foreach ($i in 1..60) { $k.DeleteSubKey("RsZnika$i") } }
  104 |     Round; 'jest'
  105 |     while ($true) { Round }`])
  106 |   try {
  107 |     const said = await Promise.race([new Promise((r) => busy.stdout.once('data', (b) => r(String(b).trim()))), new Promise((r) => busy.once('exit', () => r('koniec')))])
  108 |     expect(said).toBe('jest')
  109 |     const failed: string[] = []
  110 |     for (let i = 0; i < 40; i++) {
  111 |       const r = await agent.ask('programs.list')
  112 |       if (!r.ok) failed.push(String(r.error))
  113 |     }
> 114 |     expect(failed).toEqual([])
      |                    ^ Error: expect(received).toEqual(expected) // deep equality
  115 |     expect(busy.exitCode).toBeNull()
  116 |   } finally {
  117 |     const gone = busy.exitCode === null ? new Promise((r) => busy.once('exit', r)) : null
  118 |     busy.kill()
  119 |     await gone
  120 |   }
  121 | })
  122 | 
  123 | test('a program installed through a link is where the link leads, and its files have both names', async () => {
  124 |   const real = `${APPS}\\Na innym dysku\\Program`
  125 |   const link = `${APPS}\\Dowiązany`
  126 |   mkdirSync(`${real}\\bin`, { recursive: true })
  127 |   for (const f of ['program.exe', 'bin\\pomoc.exe']) copyFileSync('C:\\Windows\\System32\\where.exe', `${real}\\${f}`)
  128 |   symlinkSync(real, link, 'junction')
  129 |   // An address nobody answers at: whoever goes there waits for more than 20 seconds.
  130 |   symlinkSync('\\\\192.0.2.1\\programy\\x', `${APPS}\\Sieciowy`, 'dir')
  131 |   ps(`
  132 |     function Add($key, $values) { New-Item "${UNINSTALL}\\$key" -Force | Out-Null; foreach ($n in $values.Keys) { Set-ItemProperty "${UNINSTALL}\\$key" $n $values[$n] } }
  133 |     Add RsLink @{ DisplayName = 'Przez dowiązanie'; InstallLocation = '${link}\\'; UninstallString = 'x' }
  134 |     Add RsLinkIkona @{ DisplayName = 'Ikona przez dowiązanie'; DisplayIcon = '${link}\\program.exe,0'; UninstallString = 'x' }
  135 |     Add RsLinkUkryty @{ DisplayName = 'Ukryty przez dowiązanie'; SystemComponent = 1; InstallLocation = '${link}\\bin' }
  136 |     Add RsLinkSiec @{ DisplayName = 'W sieci'; InstallLocation = '${APPS}\\Sieciowy'; DisplayIcon = '${APPS}\\Sieciowy\\program.exe'; UninstallString = '${APPS}\\Sieciowy\\usun.exe /x' }`)
  137 |   // The first list of all reads the Store for the first time, and that takes longer than any of these links.
  138 |   await agent.ask('programs.list')
  139 |   const from = Date.now()
  140 |   const { entries, hidden } = await programs()
  141 |   expect(Date.now() - from).toBeLessThan(5_000)
  142 |   const one = (id: string): ProgramEntry => entries.find((e) => e.id === `hkcu:${id}`)!
  143 |   const both = [link, real].flatMap((d) => [`${d}\\bin\\pomoc.exe`, `${d}\\program.exe`]).sort()
  144 |   for (const id of ['RsLink', 'RsLinkIkona']) {
  145 |     expect(one(id).folder, id).toBe(real)
  146 |     expect([...one(id).executables].sort(), id).toEqual(both)
  147 |   }
  148 |   expect(hidden).toContainEqual({ name: 'Ukryty przez dowiązanie', publisher: null, folder: `${real}\\bin` })
  149 |   expect(one('RsLinkSiec')).toMatchObject({ folder: null, executables: [] })
  150 | })
  151 | 
  152 | test('apps of the Store are the packages of the account that have something to open', async () => {
  153 |   const { entries } = await programs()
  154 |   const theirs = ps(`Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.IsResourcePackage -and $_.SignatureKind -ne 'System' -and $_.InstallLocation -and $_.InstallLocation -notlike 'C:\\Windows\\*' } | ForEach-Object { 'store:' + $_.PackageFamilyName }`).split(/\r?\n/).filter(Boolean)
  155 |   const ours = entries.filter((e) => e.id.startsWith('store:'))
  156 |   console.log(`Sklep: Windows ${theirs.length}, RS ${ours.length}: ${ours.map((e) => e.name).join(', ')}`)
  157 |   for (const e of ours) {
  158 |     expect(theirs, e.name).toContain(e.id)
  159 |     expect(`${e.name} ${e.publisher}`).not.toMatch(/ms-resource|@\{/)
  160 |     expect(e.executables.some((x) => x.includes('!')), e.name).toBe(true)
  161 |   }
  162 | })
  163 | 
  164 | test('games come from the libraries of Steam and Epic, with the day of the last play', async () => {
  165 |   const steam = `${ROOT}\\Steam`
  166 |   const second = `${ROOT}\\Gry`
  167 |   for (const d of [`${steam}\\steamapps\\common\\Pierwsza gra`, `${steam}\\userdata\\1\\config`, `${second}\\steamapps\\common\\Druga`, `${APPS}\\EpicGra`]) mkdirSync(d, { recursive: true })
  168 |   const slash = (p: string): string => p.replace(/\\/g, '\\\\')
  169 |   writeFileSync(`${steam}\\steamapps\\libraryfolders.vdf`, `"libraryfolders"\n{\n"0"\n{\n"path" "${slash(steam)}"\n}\n"1"\n{\n"path" "${slash(second)}"\n}\n}`)
  170 |   writeFileSync(`${steam}\\steamapps\\appmanifest_10.acf`, '"AppState"\n{\n"appid" "10"\n"name" "Gra pierwsza"\n"installdir" "Pierwsza gra"\n"LastPlayed" "1700000000"\n}')
  171 |   writeFileSync(`${second}\\steamapps\\appmanifest_20.acf`, '"AppState"\n{\n"appid" "20"\n"name" "Gra druga"\n"installdir" "Druga"\n"LastPlayed" "0"\n}')
  172 |   writeFileSync(`${steam}\\userdata\\1\\config\\localconfig.vdf`, '"UserLocalConfigStore"\n{\n"Software"\n{\n"Valve"\n{\n"Steam"\n{\n"apps"\n{\n"10"\n{\n"LastPlayed" "1710000000"\n}\n}\n}\n}\n}\n}')
  173 |   mkdirSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests', { recursive: true })
  174 |   writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\a.item', JSON.stringify({ DisplayName: 'Gra Epic', AppName: 'abc', AppVersionString: '3', InstallLocation: `${APPS}\\EpicGra` }))
  175 |   writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\b.item', '{ zepsuty')
  176 |   ps(`New-Item 'HKCU:\\Software\\Valve\\Steam' -Force | Out-Null; Set-ItemProperty 'HKCU:\\Software\\Valve\\Steam' SteamPath '${steam.replace(/\\/g, '/').toLowerCase()}'`)
  177 |   const { entries, gaps } = await programs()
  178 |   expect(gaps).toEqual([...storeGaps(), 'Jedna z gier Epic Games ma nieczytelny opis.'])
  179 |   expect(entries.find((e) => e.id === 'steam:10')).toMatchObject({ name: 'Gra pierwsza', source: 'steam', canUninstall: true })
  180 |   expect(entries.find((e) => e.id === 'steam:20')!.folder!.toLowerCase()).toBe(`${second}\\steamapps\\common\\Druga`.toLowerCase())
  181 |   expect(entries.find((e) => e.id === 'epic:abc')).toMatchObject({ name: 'Gra Epic', source: 'epic', version: '3', folder: `${APPS}\\EpicGra`, canUninstall: false })
  182 | 
  183 |   const COUNT = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count'
  184 |   // „{System32}\rs-slad.exe” and a full path, written as Explorer does.
  185 |   const rot = (s: string): string => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))
  186 |   ps(`
  187 |     if (-not (Test-Path '${COUNT}')) { New-Item '${COUNT}' -Force | Out-Null }
  188 |     $b = New-Object byte[] 72; [BitConverter]::GetBytes(([DateTime]'2025-02-03T04:05:06Z').ToFileTimeUtc()).CopyTo($b, 60)
  189 |     Set-ItemProperty '${COUNT}' '${rot('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\rs-slad.exe')}' $b -Type Binary
  190 |     Set-ItemProperty '${COUNT}' '${rot(`${APPS}\\Edytor\\edytor.exe`)}' $b -Type Binary
  191 |     Set-ItemProperty '${COUNT}' '${rot('UEME_CTLSESSION')}' $b -Type Binary`)
  192 |   const r = (await agent.ask('usage.user')) as unknown as Usage
  193 |   const at = Date.parse('2025-02-03T04:05:06Z')
  194 |   expect(r.traces).toContainEqual({ source: 'userassist', program: 'C:\\Windows\\system32\\rs-slad.exe', at })
  195 |   expect(r.traces).toContainEqual({ source: 'userassist', program: `${APPS}\\Edytor\\edytor.exe`, at })
  196 |   expect(r.traces.some((t) => t.program.startsWith('UEME'))).toBe(false)
  197 |   expect(r.traces.filter((t) => t.source === 'launcher').map((t) => t.at)).toEqual([1710000000000])
  198 |   expect(r.coverage).toEqual([{ source: 'launcher', since: 0 }])
  199 | })
  200 | 
  201 | test('an uninstaller is waited for to its end, and only an entry that is gone counts as removed', async () => {
  202 |   const dir = `${APPS}\\Do usuniecia`
  203 |   mkdirSync(dir, { recursive: true })
  204 |   // As the common installers do it: a copy in the temporary folder does the work, the first process ends at once.
  205 |   ps(`
  206 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
  207 |       using System; using System.Diagnostics; using System.IO; using System.Threading; using Microsoft.Win32;
  208 |       static class P { static void Main(string[] a) {
  209 |         string me = Process.GetCurrentProcess().MainModule.FileName;
  210 |         if (a[0] == "/anuluj") return;
  211 |         if (a[0] == "/x") { string copy = Path.Combine(Path.GetTempPath(), "rs-unins-kopia.exe"); File.Copy(me, copy, true); Process.Start(new ProcessStartInfo(copy, "/kopia " + a[1]) { UseShellExecute = false }); return; }
  212 |         Thread.Sleep(4000);
  213 |         Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\" + a[1]);
  214 |       } }'
```