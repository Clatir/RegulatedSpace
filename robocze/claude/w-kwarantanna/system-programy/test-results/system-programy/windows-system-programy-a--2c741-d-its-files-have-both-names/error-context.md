# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-programy.spec.ts >> a program installed through a link is where the link leads, and its files have both names
- Location: tests\windows\system-programy.spec.ts:90:1

# Error details

```
Error: expect(received).toBeLessThan(expected)

Expected: < 15000
Received:   15878
```

# Test source

```ts
  6   | import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService } from './tools'
  7   | 
  8   | const APPS = `${ROOT}\\aplikacje`
  9   | const UNINSTALL = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
  10  | let agent: Agent
  11  | test.beforeAll(() => {
  12  |   rmSync(ROOT, { recursive: true, force: true })
  13  |   for (const d of [PROGRAMS, APPS]) mkdirSync(d, { recursive: true })
  14  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  15  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  16  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  17  |   agent = Agent.open('helper')
  18  | })
  19  | test.afterAll(async () => {
  20  |   await agent?.close()
  21  |   await stopService(REAL)
  22  |   run(exe('helper', 'rs-setup'), ['remove'])
  23  |   ps(`Remove-Item '${UNINSTALL}\\Rs*' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'HKCU:\\Software\\Valve' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'C:\\ProgramData\\Epic' -Recurse -Force -ErrorAction SilentlyContinue`)
  24  | })
  25  | 
  26  | const programs = async (): Promise<{ entries: ProgramEntry[]; gaps: string[]; hidden: InstalledPart[] }> => {
  27  |   const from = Date.now()
  28  |   const r = await agent.ask('programs.list')
  29  |   expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  30  |   console.log(`programs.list: ${Date.now() - from} ms, ${(r.entries as unknown[]).length}`)
  31  |   return r as unknown as { entries: ProgramEntry[]; gaps: string[]; hidden: InstalledPart[] }
  32  | }
  33  | interface Usage {
  34  |   traces: UsageTrace[]
  35  |   coverage: UsageCoverage[]
  36  |   gaps: string[]
  37  | }
  38  | 
  39  | /** The image of the test machine has packages without their manifest. Each has to be named, and nothing else may be. */
  40  | const storeGaps = (): string[] =>
  41  |   ps(`Get-ChildItem 'HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages' | ForEach-Object {
  42  |     $root = $_.GetValue('PackageRootFolder')
  43  |     if ($root -and $_.PSChildName.Split('_').Count -eq 5 -and -not $root.StartsWith($env:windir, 'OrdinalIgnoreCase') -and (Test-Path -LiteralPath $root) -and -not (Test-Path -LiteralPath (Join-Path $root 'AppxManifest.xml'))) { $_.PSChildName.Split('_')[0] } }`)
  44  |     .split(/\r?\n/)
  45  |     .filter(Boolean)
  46  |     .map((name) => `Aplikacja ze Sklepu „${name}” nie ma swojego opisu.`)
  47  | 
  48  | test('the list has the programs of Windows’ own list, and only those', async () => {
  49  |   mkdirSync(`${APPS}\\Edytor\\bin`, { recursive: true })
  50  |   for (const f of ['edytor.exe', 'bin\\pomoc.exe', 'unins000.exe']) copyFileSync('C:\\Windows\\System32\\where.exe', `${APPS}\\Edytor\\${f}`)
  51  |   ps(`
  52  |     function Add($key, $values) { New-Item "${UNINSTALL}\\$key" -Force | Out-Null; foreach ($n in $values.Keys) { Set-ItemProperty "${UNINSTALL}\\$key" $n $values[$n] } }
  53  |     Add RsEdytor @{ DisplayName = 'Edytor próbny'; Publisher = 'Wydawca'; DisplayVersion = '1.2'; InstallDate = '20250301'; EstimatedSize = 2048; InstallLocation = '"${APPS}\\Edytor\\"'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" /x' }
  54  |     Add RsIkona @{ DisplayName = 'Tylko ikona'; DisplayIcon = '"${APPS}\\Edytor\\edytor.exe",0'; UninstallString = 'MsiExec.exe /X{00000000-0000-0000-0000-000000000000}' }
  55  |     Add RsCichy @{ DisplayName = 'Cichy'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" --uninstall -s' }
  56  |     Add RsSzeroki @{ DisplayName = 'Szeroki folder'; InstallLocation = 'C:\\Program Files'; UninstallString = 'x' }
  57  |     Add RsPobrane @{ DisplayName = 'Instalator w pobranych'; InstallLocation = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path; UninstallString = 'x' }
  58  |     Add RsUkryty @{ DisplayName = 'Ukryty'; Publisher = 'Wydawca'; SystemComponent = 1; InstallLocation = '${APPS}\\Edytor' }
  59  |     Add RsCzesc @{ DisplayName = 'Poprawka'; ParentKeyName = 'RsEdytor' }
  60  |     Add RsSterownik @{ DisplayName = 'Karta Graphics Driver 1.0' }
  61  |     Add RsPusty @{ Publisher = 'bez nazwy' }`)
  62  |   const { entries, gaps, hidden } = await programs()
  63  |   expect(gaps).toEqual(storeGaps())
  64  |   // Not a row, but still installed: what it could be using is not left behind.
  65  |   expect(hidden).toContainEqual({ name: 'Ukryty', publisher: 'Wydawca', folder: `${APPS}\\Edytor` })
  66  |   const one = (id: string): ProgramEntry | undefined => entries.find((e) => e.id === `hkcu:${id}`)
  67  |   expect(one('RsEdytor')).toMatchObject({ name: 'Edytor próbny', publisher: 'Wydawca', version: '1.2', source: 'windows', folder: `${APPS}\\Edytor`, claimedBytes: 2048 * 1024, canUninstall: true, essential: null, installedAt: new Date(2025, 2, 1).getTime() })
  68  |   expect(one('RsEdytor')!.executables.map((e) => e.toLowerCase()).sort()).toEqual([`${APPS}\\Edytor\\bin\\pomoc.exe`, `${APPS}\\Edytor\\edytor.exe`].map((e) => e.toLowerCase()))
  69  |   expect(one('RsIkona')).toMatchObject({ folder: `${APPS}\\Edytor`, canUninstall: true })
  70  |   expect([one('RsEdytor'), one('RsIkona')].map((e) => e!.quiet)).toEqual([false, false])
  71  |   // Chat programs of this kind go away without a word.
  72  |   expect(one('RsCichy')).toMatchObject({ quiet: true })
  73  |   expect(one('RsIkona')!.installedAt).toBeGreaterThan(Date.now() - 3600_000)
  74  |   expect(one('RsSzeroki')).toMatchObject({ folder: null, executables: [], installedAt: null })
  75  |   // Wherever the person keeps the downloads: what lies there is theirs, not a part of the program.
  76  |   expect(one('RsPobrane')).toMatchObject({ folder: null })
  77  |   expect(one('RsSterownik')).toMatchObject({ essential: 'sterownik', canUninstall: false })
  78  |   for (const id of ['RsUkryty', 'RsCzesc', 'RsPusty']) expect(one(id), id).toBeUndefined()
  79  | 
  80  |   const theirs = ps(`
  81  |     $all = foreach ($k in 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*') { Get-ItemProperty $k -ErrorAction SilentlyContinue }
  82  |     $all | Where-Object { $_.DisplayName -and $_.DisplayName.Trim() -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and -not $_.ReleaseType } | ForEach-Object { $_.DisplayName.Trim() } | Sort-Object -Unique`).split(/\r?\n/).filter(Boolean)
  83  |   const ours = new Set(entries.filter((e) => e.id.startsWith('hklm')).map((e) => e.name))
  84  |   expect(theirs.length).toBeGreaterThan(5)
  85  |   expect([...ours].sort()).toEqual([...new Set(theirs)].sort())
  86  |   for (const e of entries) expect(e.folder ?? 'x', e.name).not.toMatch(/^C:\\(Windows|Program Files( \(x86\))?|ProgramData)?$/i)
  87  |   console.log(entries.filter((e) => e.essential).map((e) => `${e.essential}: ${e.name}`).join('\n'))
  88  | })
  89  | 
  90  | test('a program installed through a link is where the link leads, and its files have both names', async () => {
  91  |   const real = `${APPS}\\Na innym dysku\\Program`
  92  |   const link = `${APPS}\\Dowiązany`
  93  |   mkdirSync(`${real}\\bin`, { recursive: true })
  94  |   for (const f of ['program.exe', 'bin\\pomoc.exe']) copyFileSync('C:\\Windows\\System32\\where.exe', `${real}\\${f}`)
  95  |   symlinkSync(real, link, 'junction')
  96  |   // An address nobody answers at: whoever goes there waits for more than 20 seconds.
  97  |   symlinkSync('\\\\192.0.2.1\\programy\\x', `${APPS}\\Sieciowy`, 'dir')
  98  |   ps(`
  99  |     function Add($key, $values) { New-Item "${UNINSTALL}\\$key" -Force | Out-Null; foreach ($n in $values.Keys) { Set-ItemProperty "${UNINSTALL}\\$key" $n $values[$n] } }
  100 |     Add RsLink @{ DisplayName = 'Przez dowiązanie'; InstallLocation = '${link}\\'; UninstallString = 'x' }
  101 |     Add RsLinkIkona @{ DisplayName = 'Ikona przez dowiązanie'; DisplayIcon = '${link}\\program.exe,0'; UninstallString = 'x' }
  102 |     Add RsLinkUkryty @{ DisplayName = 'Ukryty przez dowiązanie'; SystemComponent = 1; InstallLocation = '${link}\\bin' }
  103 |     Add RsLinkSiec @{ DisplayName = 'W sieci'; InstallLocation = '${APPS}\\Sieciowy'; UninstallString = 'x' }`)
  104 |   const from = Date.now()
  105 |   const { entries, hidden } = await programs()
> 106 |   expect(Date.now() - from).toBeLessThan(15_000)
      |                             ^ Error: expect(received).toBeLessThan(expected)
  107 |   const one = (id: string): ProgramEntry => entries.find((e) => e.id === `hkcu:${id}`)!
  108 |   const both = [link, real].flatMap((d) => [`${d}\\bin\\pomoc.exe`, `${d}\\program.exe`]).sort()
  109 |   for (const id of ['RsLink', 'RsLinkIkona']) {
  110 |     expect(one(id).folder, id).toBe(real)
  111 |     expect([...one(id).executables].sort(), id).toEqual(both)
  112 |   }
  113 |   expect(hidden).toContainEqual({ name: 'Ukryty przez dowiązanie', publisher: null, folder: `${real}\\bin` })
  114 |   expect(one('RsLinkSiec')).toMatchObject({ folder: null, executables: [] })
  115 | })
  116 | 
  117 | test('apps of the Store are the packages of the account that have something to open', async () => {
  118 |   const { entries } = await programs()
  119 |   const theirs = ps(`Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.IsResourcePackage -and $_.SignatureKind -ne 'System' -and $_.InstallLocation -and $_.InstallLocation -notlike 'C:\\Windows\\*' } | ForEach-Object { 'store:' + $_.PackageFamilyName }`).split(/\r?\n/).filter(Boolean)
  120 |   const ours = entries.filter((e) => e.id.startsWith('store:'))
  121 |   console.log(`Sklep: Windows ${theirs.length}, RS ${ours.length}: ${ours.map((e) => e.name).join(', ')}`)
  122 |   for (const e of ours) {
  123 |     expect(theirs, e.name).toContain(e.id)
  124 |     expect(`${e.name} ${e.publisher}`).not.toMatch(/ms-resource|@\{/)
  125 |     expect(e.executables.some((x) => x.includes('!')), e.name).toBe(true)
  126 |   }
  127 | })
  128 | 
  129 | test('games come from the libraries of Steam and Epic, with the day of the last play', async () => {
  130 |   const steam = `${ROOT}\\Steam`
  131 |   const second = `${ROOT}\\Gry`
  132 |   for (const d of [`${steam}\\steamapps\\common\\Pierwsza gra`, `${steam}\\userdata\\1\\config`, `${second}\\steamapps\\common\\Druga`, `${APPS}\\EpicGra`]) mkdirSync(d, { recursive: true })
  133 |   const slash = (p: string): string => p.replace(/\\/g, '\\\\')
  134 |   writeFileSync(`${steam}\\steamapps\\libraryfolders.vdf`, `"libraryfolders"\n{\n"0"\n{\n"path" "${slash(steam)}"\n}\n"1"\n{\n"path" "${slash(second)}"\n}\n}`)
  135 |   writeFileSync(`${steam}\\steamapps\\appmanifest_10.acf`, '"AppState"\n{\n"appid" "10"\n"name" "Gra pierwsza"\n"installdir" "Pierwsza gra"\n"LastPlayed" "1700000000"\n}')
  136 |   writeFileSync(`${second}\\steamapps\\appmanifest_20.acf`, '"AppState"\n{\n"appid" "20"\n"name" "Gra druga"\n"installdir" "Druga"\n"LastPlayed" "0"\n}')
  137 |   writeFileSync(`${steam}\\userdata\\1\\config\\localconfig.vdf`, '"UserLocalConfigStore"\n{\n"Software"\n{\n"Valve"\n{\n"Steam"\n{\n"apps"\n{\n"10"\n{\n"LastPlayed" "1710000000"\n}\n}\n}\n}\n}\n}')
  138 |   mkdirSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests', { recursive: true })
  139 |   writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\a.item', JSON.stringify({ DisplayName: 'Gra Epic', AppName: 'abc', AppVersionString: '3', InstallLocation: `${APPS}\\EpicGra` }))
  140 |   writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\b.item', '{ zepsuty')
  141 |   ps(`New-Item 'HKCU:\\Software\\Valve\\Steam' -Force | Out-Null; Set-ItemProperty 'HKCU:\\Software\\Valve\\Steam' SteamPath '${steam.replace(/\\/g, '/').toLowerCase()}'`)
  142 |   const { entries, gaps } = await programs()
  143 |   expect(gaps).toEqual([...storeGaps(), 'Jedna z gier Epic Games ma nieczytelny opis.'])
  144 |   expect(entries.find((e) => e.id === 'steam:10')).toMatchObject({ name: 'Gra pierwsza', source: 'steam', canUninstall: true })
  145 |   expect(entries.find((e) => e.id === 'steam:20')!.folder!.toLowerCase()).toBe(`${second}\\steamapps\\common\\Druga`.toLowerCase())
  146 |   expect(entries.find((e) => e.id === 'epic:abc')).toMatchObject({ name: 'Gra Epic', source: 'epic', version: '3', folder: `${APPS}\\EpicGra`, canUninstall: false })
  147 | 
  148 |   const COUNT = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count'
  149 |   // „{System32}\rs-slad.exe” and a full path, written as Explorer does.
  150 |   const rot = (s: string): string => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))
  151 |   ps(`
  152 |     if (-not (Test-Path '${COUNT}')) { New-Item '${COUNT}' -Force | Out-Null }
  153 |     $b = New-Object byte[] 72; [BitConverter]::GetBytes(([DateTime]'2025-02-03T04:05:06Z').ToFileTimeUtc()).CopyTo($b, 60)
  154 |     Set-ItemProperty '${COUNT}' '${rot('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\rs-slad.exe')}' $b -Type Binary
  155 |     Set-ItemProperty '${COUNT}' '${rot(`${APPS}\\Edytor\\edytor.exe`)}' $b -Type Binary
  156 |     Set-ItemProperty '${COUNT}' '${rot('UEME_CTLSESSION')}' $b -Type Binary`)
  157 |   const r = (await agent.ask('usage.user')) as unknown as Usage
  158 |   const at = Date.parse('2025-02-03T04:05:06Z')
  159 |   expect(r.traces).toContainEqual({ source: 'userassist', program: 'C:\\Windows\\system32\\rs-slad.exe', at })
  160 |   expect(r.traces).toContainEqual({ source: 'userassist', program: `${APPS}\\Edytor\\edytor.exe`, at })
  161 |   expect(r.traces.some((t) => t.program.startsWith('UEME'))).toBe(false)
  162 |   expect(r.traces.filter((t) => t.source === 'launcher').map((t) => t.at)).toEqual([1710000000000])
  163 |   expect(r.coverage).toEqual([{ source: 'launcher', since: 0 }])
  164 | })
  165 | 
  166 | test('an uninstaller is waited for to its end, and only an entry that is gone counts as removed', async () => {
  167 |   const dir = `${APPS}\\Do usuniecia`
  168 |   mkdirSync(dir, { recursive: true })
  169 |   // As the common installers do it: a copy in the temporary folder does the work, the first process ends at once.
  170 |   ps(`
  171 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
  172 |       using System; using System.Diagnostics; using System.IO; using System.Threading; using Microsoft.Win32;
  173 |       static class P { static void Main(string[] a) {
  174 |         string me = Process.GetCurrentProcess().MainModule.FileName;
  175 |         if (a[0] == "/anuluj") return;
  176 |         if (a[0] == "/x") { string copy = Path.Combine(Path.GetTempPath(), "rs-unins-kopia.exe"); File.Copy(me, copy, true); Process.Start(new ProcessStartInfo(copy, "/kopia " + a[1]) { UseShellExecute = false }); return; }
  177 |         Thread.Sleep(4000);
  178 |         Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\" + a[1]);
  179 |       } }'
  180 |     foreach ($x in @('RsUsun', '/x RsUsun'), @('RsAnuluj', '/anuluj')) {
  181 |       New-Item "${UNINSTALL}\\$($x[0])" -Force | Out-Null
  182 |       Set-ItemProperty "${UNINSTALL}\\$($x[0])" DisplayName $x[0]
  183 |       Set-ItemProperty "${UNINSTALL}\\$($x[0])" UninstallString "${dir}\\unins000.exe $($x[1])"
  184 |     }
  185 |     New-Item "${UNINSTALL}\\RsBezPliku" -Force | Out-Null
  186 |     Set-ItemProperty "${UNINSTALL}\\RsBezPliku" DisplayName 'Bez pliku'
  187 |     Set-ItemProperty "${UNINSTALL}\\RsBezPliku" UninstallString '"${dir}\\nie-ma.exe" /x'`)
  188 |   const from = Date.now()
  189 |   const both = await Promise.all([agent.ask('programs.uninstall', { program: 'hkcu:RsUsun' }), agent.ask('programs.uninstall', { program: 'hkcu:RsAnuluj' })])
  190 |   expect(both.filter((r) => r.code === 'zajete'), JSON.stringify(both)).toHaveLength(1)
  191 |   const first = both.find((r) => r.ok)!
  192 |   // Whichever came first; the other one is asked for again.
  193 |   const usun = both[0]!.ok ? first : await agent.ask('programs.uninstall', { program: 'hkcu:RsUsun' })
  194 |   expect(usun).toMatchObject({ ok: true, gone: true, launcher: false })
  195 |   expect(Date.now() - from).toBeGreaterThan(4000)
  196 |   expect(both[1]!.ok ? first : await agent.ask('programs.uninstall', { program: 'hkcu:RsAnuluj' })).toMatchObject({ ok: true, gone: false })
  197 |   expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsUsun' })).toMatchObject({ ok: false, code: 'brak' })
  198 |   expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsBezPliku' })).toMatchObject({ ok: false, code: 'brak' })
  199 |   // What the program left stays until it is chosen by hand.
  200 |   expect(existsSync(`${dir}\\unins000.exe`)).toBe(true)
  201 | })
  202 | 
  203 | test('the service reads the starts Windows wrote down, and says how far they reach', async () => {
  204 |   // A server keeps no Prefetch by itself, so a file of it is made here, packed the way Windows packs them.
  205 |   const made = Date.parse('2025-05-06T07:08:09Z')
  206 |   const name = 'RS-SLAD.EXE'
```