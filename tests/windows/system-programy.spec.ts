/** Installed programs and the traces of their use against what Windows' own tools say (docs/kontrakty.md 7). Windows CI only. */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { InstalledPart, ProgramEntry, UsageCoverage, UsageTrace } from '../../src/shared/programs'
import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService } from './tools'

const APPS = `${ROOT}\\aplikacje`
const UNINSTALL = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
const PORTABLE = 'rs-przenosny.exe'
let agent: Agent
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  for (const d of [PROGRAMS, APPS]) mkdirSync(d, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  const r = run(exe('helper', 'rs-setup'), ['install'])
  if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  agent = Agent.open('helper')
})
test.afterAll(async () => {
  await agent?.close()
  await stopService(REAL)
  run(exe('helper', 'rs-setup'), ['remove'])
  ps(`Remove-Item '${UNINSTALL}\\Rs*' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'HKCU:\\Software\\Valve' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'C:\\ProgramData\\Epic' -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item "$((New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path)\\${PORTABLE}" -Force -ErrorAction SilentlyContinue`)
})

const programs = async (): Promise<{ entries: ProgramEntry[]; gaps: string[]; hidden: InstalledPart[] }> => {
  const from = Date.now()
  const r = await agent.ask('programs.list')
  expect(r, JSON.stringify(r).slice(0, 500)).toMatchObject({ ok: true })
  console.log(`programs.list: ${Date.now() - from} ms, ${(r.entries as unknown[]).length}`)
  return r as unknown as { entries: ProgramEntry[]; gaps: string[]; hidden: InstalledPart[] }
}
interface Usage {
  traces: UsageTrace[]
  coverage: UsageCoverage[]
  gaps: string[]
}

/** The image of the test machine has packages without their manifest. Each has to be named, and nothing else may be. */
const storeGaps = (): string[] =>
  ps(`Get-ChildItem 'HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages' | ForEach-Object {
    $root = $_.GetValue('PackageRootFolder')
    if ($root -and $_.PSChildName.Split('_').Count -eq 5 -and -not $root.StartsWith($env:windir, 'OrdinalIgnoreCase') -and (Test-Path -LiteralPath $root) -and -not (Test-Path -LiteralPath (Join-Path $root 'AppxManifest.xml'))) { $_.PSChildName.Split('_')[0] } }`)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((name) => `Aplikacja ze Sklepu „${name}” nie ma swojego opisu.`)

test('the list has the programs of Windows’ own list, and only those', async () => {
  mkdirSync(`${APPS}\\Edytor\\bin`, { recursive: true })
  for (const f of ['edytor.exe', 'bin\\pomoc.exe', 'unins000.exe']) copyFileSync('C:\\Windows\\System32\\where.exe', `${APPS}\\Edytor\\${f}`)
  ps(`
    function Add($key, $values) { New-Item "${UNINSTALL}\\$key" -Force | Out-Null; foreach ($n in $values.Keys) { Set-ItemProperty "${UNINSTALL}\\$key" $n $values[$n] } }
    Add RsEdytor @{ DisplayName = 'Edytor próbny'; Publisher = 'Wydawca'; DisplayVersion = '1.2'; InstallDate = '20250301'; EstimatedSize = 2048; InstallLocation = '"${APPS}\\Edytor\\"'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" /x' }
    Add RsIkona @{ DisplayName = 'Tylko ikona'; DisplayIcon = '"${APPS}\\Edytor\\edytor.exe",0'; UninstallString = 'MsiExec.exe /X{00000000-0000-0000-0000-000000000000}' }
    Add RsPakiet @{ DisplayName = 'Pakiet'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" /uninstall' }
    Add RsCichy @{ DisplayName = 'Cichy'; UninstallString = '"${APPS}\\Edytor\\unins000.exe" --uninstall -s' }
    Add RsSzeroki @{ DisplayName = 'Szeroki folder'; InstallLocation = 'C:\\Program Files'; UninstallString = 'x' }
    Add RsWPobranych @{ DisplayName = 'Instalator w pobranych'; InstallLocation = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path; UninstallString = 'x' }
    Add RsUkryty @{ DisplayName = 'Ukryty'; Publisher = 'Wydawca'; SystemComponent = 1; InstallLocation = '${APPS}\\Edytor' }
    Add RsCzesc @{ DisplayName = 'Poprawka'; ParentKeyName = 'RsEdytor' }
    Add RsArgus @{ DisplayName = 'Wentylatory'; Publisher = 'Argotronic UG'; UninstallString = 'x' }
    Add RsSterownik @{ DisplayName = 'Karta Graphics Driver 1.0' }
    Add RsPusty @{ Publisher = 'bez nazwy' }
    # A program run straight from the downloads: its icon says where the file is, not that the whole folder is its own.
    $downloads = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
    Copy-Item 'C:\\Windows\\System32\\where.exe' "$downloads\\${PORTABLE}"
    Add RsPobrane @{ DisplayName = 'Przenośny'; DisplayIcon = "$downloads\\${PORTABLE}"; UninstallString = 'x' }`)
  const { entries, gaps, hidden } = await programs()
  expect(gaps).toEqual(storeGaps())
  // Not a row, but still installed: what it could be using is not left behind.
  expect(hidden).toContainEqual({ name: 'Ukryty', publisher: 'Wydawca', folder: `${APPS}\\Edytor` })
  const one = (id: string): ProgramEntry | undefined => entries.find((e) => e.id === `hkcu:${id}`)
  expect(one('RsEdytor')).toMatchObject({ name: 'Edytor próbny', publisher: 'Wydawca', version: '1.2', source: 'windows', folder: `${APPS}\\Edytor`, claimedBytes: 2048 * 1024, canUninstall: true, essential: null, installedAt: new Date(2025, 2, 1).getTime() })
  expect(one('RsEdytor')!.executables.map((e) => e.toLowerCase()).sort()).toEqual([`${APPS}\\Edytor\\bin\\pomoc.exe`, `${APPS}\\Edytor\\edytor.exe`].map((e) => e.toLowerCase()))
  expect(one('RsIkona')).toMatchObject({ folder: `${APPS}\\Edytor`, canUninstall: true })
  expect([one('RsEdytor'), one('RsIkona')].map((e) => e!.quiet)).toEqual([false, false])
  // Chat programs of this kind go away without a word.
  expect(one('RsCichy')).toMatchObject({ quiet: true })
  // Installers made with WiX: some of them ask, some do not, and the entry does not tell which.
  expect(one('RsPakiet')).toMatchObject({ quiet: true })
  expect(one('RsIkona')!.installedAt).toBeGreaterThan(Date.now() - 3600_000)
  expect(one('RsSzeroki')).toMatchObject({ folder: null, executables: [], installedAt: null })
  // Wherever the person keeps the downloads: what lies there is theirs, not a part of the program.
  expect(one('RsWPobranych')).toMatchObject({ folder: null })
  expect(one('RsPobrane')).toMatchObject({ folder: null })
  expect(one('RsPobrane')!.executables).toHaveLength(1)
  // Its warning (D22) comes along, so that it is said before the uninstaller starts.
  expect(one('RsArgus')).toMatchObject({ essential: 'w-tle', protected: { id: 'argus', warning: expect.stringContaining('wentylatorami') } })
  expect(one('RsEdytor')).toMatchObject({ protected: null })
  expect(one('RsSterownik')).toMatchObject({ essential: 'sterownik', canUninstall: false })
  for (const id of ['RsUkryty', 'RsCzesc', 'RsPusty']) expect(one(id), id).toBeUndefined()

  const theirs = ps(`
    $all = foreach ($k in 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*') { Get-ItemProperty $k -ErrorAction SilentlyContinue }
    $all | Where-Object { $_.DisplayName -and $_.DisplayName.Trim() -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and -not $_.ReleaseType } | ForEach-Object { $_.DisplayName.Trim() } | Sort-Object -Unique`).split(/\r?\n/).filter(Boolean)
  const ours = new Set(entries.filter((e) => e.id.startsWith('hklm')).map((e) => e.name))
  expect(theirs.length).toBeGreaterThan(5)
  expect([...ours].sort()).toEqual([...new Set(theirs)].sort())
  for (const e of entries) expect(e.folder ?? 'x', e.name).not.toMatch(/^C:\\(Windows|Program Files( \(x86\))?|ProgramData)?$/i)
  console.log(entries.filter((e) => e.essential).map((e) => `${e.essential}: ${e.name}`).join('\n'))
})

test('lista programów czyta się także wtedy, gdy inny program zakłada i usuwa klucze w rejestrze', async () => {
  // Says so after one whole round: a key that could not be opened would leave nothing to go wrong.
  const busy = spawn('powershell.exe', ['-NoProfile', '-Command', `
    $ErrorActionPreference = 'Stop'
    $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall')
    function Round { foreach ($i in 1..60) { $k.CreateSubKey("RsZnika$i").Close() }; foreach ($i in 1..60) { $k.DeleteSubKey("RsZnika$i") } }
    Round; 'jest'
    while ($true) { Round }`])
  try {
    const said = await Promise.race([new Promise((r) => busy.stdout.once('data', (b) => r(String(b).trim()))), new Promise((r) => busy.once('exit', () => r('koniec')))])
    expect(said).toBe('jest')
    const failed: string[] = []
    for (let i = 0; i < 40; i++) {
      const r = await agent.ask('programs.list')
      if (!r.ok) failed.push(String(r.error))
    }
    expect(failed).toEqual([])
    expect(busy.exitCode).toBeNull()
  } finally {
    const gone = busy.exitCode === null ? new Promise((r) => busy.once('exit', r)) : null
    busy.kill()
    await gone
  }
})

test('a program installed through a link is where the link leads, and its files have both names', async () => {
  const real = `${APPS}\\Na innym dysku\\Program`
  const link = `${APPS}\\Dowiązany`
  mkdirSync(`${real}\\bin`, { recursive: true })
  for (const f of ['program.exe', 'bin\\pomoc.exe']) copyFileSync('C:\\Windows\\System32\\where.exe', `${real}\\${f}`)
  symlinkSync(real, link, 'junction')
  // An address nobody answers at: whoever goes there waits for more than 20 seconds.
  symlinkSync('\\\\192.0.2.1\\programy\\x', `${APPS}\\Sieciowy`, 'dir')
  ps(`
    function Add($key, $values) { New-Item "${UNINSTALL}\\$key" -Force | Out-Null; foreach ($n in $values.Keys) { Set-ItemProperty "${UNINSTALL}\\$key" $n $values[$n] } }
    Add RsLink @{ DisplayName = 'Przez dowiązanie'; InstallLocation = '${link}\\'; UninstallString = 'x' }
    Add RsLinkIkona @{ DisplayName = 'Ikona przez dowiązanie'; DisplayIcon = '${link}\\program.exe,0'; UninstallString = 'x' }
    Add RsLinkUkryty @{ DisplayName = 'Ukryty przez dowiązanie'; SystemComponent = 1; InstallLocation = '${link}\\bin' }
    Add RsLinkSiec @{ DisplayName = 'W sieci'; InstallLocation = '${APPS}\\Sieciowy'; DisplayIcon = '${APPS}\\Sieciowy\\program.exe'; UninstallString = '${APPS}\\Sieciowy\\usun.exe /x' }`)
  // The first list of all reads the Store for the first time, and that takes longer than any of these links.
  await agent.ask('programs.list')
  const from = Date.now()
  const { entries, hidden } = await programs()
  expect(Date.now() - from).toBeLessThan(5_000)
  const one = (id: string): ProgramEntry => entries.find((e) => e.id === `hkcu:${id}`)!
  const both = [link, real].flatMap((d) => [`${d}\\bin\\pomoc.exe`, `${d}\\program.exe`]).sort()
  for (const id of ['RsLink', 'RsLinkIkona']) {
    expect(one(id).folder, id).toBe(real)
    expect([...one(id).executables].sort(), id).toEqual(both)
  }
  expect(hidden).toContainEqual({ name: 'Ukryty przez dowiązanie', publisher: null, folder: `${real}\\bin` })
  expect(one('RsLinkSiec')).toMatchObject({ folder: null, executables: [] })
})

test('apps of the Store are the packages of the account that have something to open', async () => {
  const { entries } = await programs()
  const theirs = ps(`Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.IsResourcePackage -and $_.SignatureKind -ne 'System' -and $_.InstallLocation -and $_.InstallLocation -notlike 'C:\\Windows\\*' } | ForEach-Object { 'store:' + $_.PackageFamilyName }`).split(/\r?\n/).filter(Boolean)
  const ours = entries.filter((e) => e.id.startsWith('store:'))
  console.log(`Sklep: Windows ${theirs.length}, RS ${ours.length}: ${ours.map((e) => e.name).join(', ')}`)
  for (const e of ours) {
    expect(theirs, e.name).toContain(e.id)
    expect(`${e.name} ${e.publisher}`).not.toMatch(/ms-resource|@\{/)
    expect(e.executables.some((x) => x.includes('!')), e.name).toBe(true)
  }
})

test('games come from the libraries of Steam and Epic, with the day of the last play', async () => {
  const steam = `${ROOT}\\Steam`
  const second = `${ROOT}\\Gry`
  for (const d of [`${steam}\\steamapps\\common\\Pierwsza gra`, `${steam}\\userdata\\1\\config`, `${second}\\steamapps\\common\\Druga`, `${APPS}\\EpicGra`]) mkdirSync(d, { recursive: true })
  const slash = (p: string): string => p.replace(/\\/g, '\\\\')
  writeFileSync(`${steam}\\steamapps\\libraryfolders.vdf`, `"libraryfolders"\n{\n"0"\n{\n"path" "${slash(steam)}"\n}\n"1"\n{\n"path" "${slash(second)}"\n}\n}`)
  writeFileSync(`${steam}\\steamapps\\appmanifest_10.acf`, '"AppState"\n{\n"appid" "10"\n"name" "Gra pierwsza"\n"installdir" "Pierwsza gra"\n"LastPlayed" "1700000000"\n}')
  writeFileSync(`${second}\\steamapps\\appmanifest_20.acf`, '"AppState"\n{\n"appid" "20"\n"name" "Gra druga"\n"installdir" "Druga"\n"LastPlayed" "0"\n}')
  writeFileSync(`${steam}\\userdata\\1\\config\\localconfig.vdf`, '"UserLocalConfigStore"\n{\n"Software"\n{\n"Valve"\n{\n"Steam"\n{\n"apps"\n{\n"10"\n{\n"LastPlayed" "1710000000"\n}\n}\n}\n}\n}\n}')
  mkdirSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests', { recursive: true })
  writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\a.item', JSON.stringify({ DisplayName: 'Gra Epic', AppName: 'abc', AppVersionString: '3', InstallLocation: `${APPS}\\EpicGra` }))
  writeFileSync('C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests\\b.item', '{ zepsuty')
  ps(`New-Item 'HKCU:\\Software\\Valve\\Steam' -Force | Out-Null; Set-ItemProperty 'HKCU:\\Software\\Valve\\Steam' SteamPath '${steam.replace(/\\/g, '/').toLowerCase()}'`)
  const { entries, gaps } = await programs()
  expect(gaps).toEqual([...storeGaps(), 'Jedna z gier Epic Games ma nieczytelny opis.'])
  expect(entries.find((e) => e.id === 'steam:10')).toMatchObject({ name: 'Gra pierwsza', source: 'steam', canUninstall: true })
  expect(entries.find((e) => e.id === 'steam:20')!.folder!.toLowerCase()).toBe(`${second}\\steamapps\\common\\Druga`.toLowerCase())
  expect(entries.find((e) => e.id === 'epic:abc')).toMatchObject({ name: 'Gra Epic', source: 'epic', version: '3', folder: `${APPS}\\EpicGra`, canUninstall: false })

  const COUNT = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count'
  // „{System32}\rs-slad.exe” and a full path, written as Explorer does.
  const rot = (s: string): string => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))
  ps(`
    if (-not (Test-Path '${COUNT}')) { New-Item '${COUNT}' -Force | Out-Null }
    $b = New-Object byte[] 72; [BitConverter]::GetBytes(([DateTime]'2025-02-03T04:05:06Z').ToFileTimeUtc()).CopyTo($b, 60)
    Set-ItemProperty '${COUNT}' '${rot('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\rs-slad.exe')}' $b -Type Binary
    Set-ItemProperty '${COUNT}' '${rot(`${APPS}\\Edytor\\edytor.exe`)}' $b -Type Binary
    Set-ItemProperty '${COUNT}' '${rot('UEME_CTLSESSION')}' $b -Type Binary`)
  const r = (await agent.ask('usage.user')) as unknown as Usage
  const at = Date.parse('2025-02-03T04:05:06Z')
  expect(r.traces).toContainEqual({ source: 'userassist', program: 'C:\\Windows\\system32\\rs-slad.exe', at })
  expect(r.traces).toContainEqual({ source: 'userassist', program: `${APPS}\\Edytor\\edytor.exe`, at })
  expect(r.traces.some((t) => t.program.startsWith('UEME'))).toBe(false)
  expect(r.traces.filter((t) => t.source === 'launcher').map((t) => t.at)).toEqual([1710000000000])
  expect(r.coverage).toEqual([{ source: 'launcher', since: 0 }])
})

test('an uninstaller is waited for to its end, and only an entry that is gone counts as removed', async () => {
  const dir = `${APPS}\\Do usuniecia`
  mkdirSync(dir, { recursive: true })
  // As the common installers do it: a copy in the temporary folder does the work, the first process ends at once.
  ps(`
    Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
      using System; using System.Diagnostics; using System.IO; using System.Threading; using Microsoft.Win32;
      static class P { static void Main(string[] a) {
        string me = Process.GetCurrentProcess().MainModule.FileName;
        if (a[0] == "/anuluj") return;
        if (a[0] == "/x") { string copy = Path.Combine(Path.GetTempPath(), "rs-unins-kopia.exe"); File.Copy(me, copy, true); Process.Start(new ProcessStartInfo(copy, "/kopia " + a[1]) { UseShellExecute = false }); return; }
        Thread.Sleep(4000);
        Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\" + a[1]);
      } }'
    foreach ($x in @('RsUsun', '/x RsUsun'), @('RsAnuluj', '/anuluj')) {
      New-Item "${UNINSTALL}\\$($x[0])" -Force | Out-Null
      Set-ItemProperty "${UNINSTALL}\\$($x[0])" DisplayName $x[0]
      Set-ItemProperty "${UNINSTALL}\\$($x[0])" UninstallString "${dir}\\unins000.exe $($x[1])"
    }
    New-Item "${UNINSTALL}\\RsBezPliku" -Force | Out-Null
    Set-ItemProperty "${UNINSTALL}\\RsBezPliku" DisplayName 'Bez pliku'
    Set-ItemProperty "${UNINSTALL}\\RsBezPliku" UninstallString '"${dir}\\nie-ma.exe" /x'`)
  const from = Date.now()
  const both = await Promise.all([agent.ask('programs.uninstall', { program: 'hkcu:RsUsun' }), agent.ask('programs.uninstall', { program: 'hkcu:RsAnuluj' })])
  expect(both.filter((r) => r.code === 'zajete'), JSON.stringify(both)).toHaveLength(1)
  const first = both.find((r) => r.ok)!
  // Whichever came first; the other one is asked for again.
  const usun = both[0]!.ok ? first : await agent.ask('programs.uninstall', { program: 'hkcu:RsUsun' })
  expect(usun).toMatchObject({ ok: true, gone: true, launcher: false, waited: true })
  expect(Date.now() - from).toBeGreaterThan(4000)
  expect(both[1]!.ok ? first : await agent.ask('programs.uninstall', { program: 'hkcu:RsAnuluj' })).toMatchObject({ ok: true, gone: false, waited: true })
  expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsUsun' })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsBezPliku' })).toMatchObject({ ok: false, code: 'brak' })
  // What the program left stays until it is chosen by hand.
  expect(existsSync(`${dir}\\unins000.exe`)).toBe(true)
})

test('an uninstaller that works longer than the waiting is said to be still working', async () => {
  const dir = `${APPS}\\Powolny`
  mkdirSync(dir, { recursive: true })
  ps(`
    Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
      using System.Threading; using Microsoft.Win32;
      static class P { static void Main() {
        Thread.Sleep(12000);
        Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\RsPowolny", false);
      } }'
    New-Item '${UNINSTALL}\\RsPowolny' -Force | Out-Null
    Set-ItemProperty '${UNINSTALL}\\RsPowolny' DisplayName 'RsPowolny'
    Set-ItemProperty '${UNINSTALL}\\RsPowolny' UninstallString '"${dir}\\unins000.exe"'`)
  const from = Date.now()
  expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsPowolny', waitMs: 2000 })).toMatchObject({ ok: true, gone: false, launcher: false, waited: false })
  expect(Date.now() - from).toBeLessThan(10_000)
  // The same when the person does not want to wait: only the waiting ends, and the next uninstaller may be opened.
  const waiting = agent.ask('programs.uninstall', { program: 'hkcu:RsPowolny' })
  await expect.poll(() => agent.lines.filter((l) => l.type === 'uninstall.started' && l.program === 'hkcu:RsPowolny').length, { timeout: 10_000 }).toBe(2)
  const stopped = Date.now()
  expect(await agent.ask('programs.uninstall.stop', { program: 'hkcu:RsInny' })).toMatchObject({ ok: true })
  expect(await agent.ask('programs.uninstall.stop', { program: 'hkcu:RsPowolny' })).toMatchObject({ ok: true })
  expect(await waiting).toMatchObject({ ok: true, launcher: false, waited: false })
  expect(Date.now() - stopped).toBeLessThan(5_000)
  // It was left alone: it finishes by itself.
  await expect.poll(async () => ((await agent.ask('programs.list')).entries as { id: string }[]).some((e) => e.id === 'hkcu:RsPowolny'), { timeout: 30_000 }).toBe(false)
})

test('a browser the uninstaller has opened is not waited for once the program is gone', async () => {
  const dir = `${APPS}\\Pozegnanie`
  const other = `${APPS}\\Przegladarka`
  for (const d of [dir, other]) mkdirSync(d, { recursive: true })
  ps(`
    Add-Type -OutputType WindowsApplication -OutputAssembly '${other}\\przegladarka.exe' -TypeDefinition 'static class B { static void Main() { System.Threading.Thread.Sleep(90000); } }'
    Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
      using System.Diagnostics; using System.Threading; using Microsoft.Win32;
      static class P { static void Main() {
        Process.Start(new ProcessStartInfo("${other.replace(/\\/g, '\\\\')}\\\\przegladarka.exe") { UseShellExecute = false });
        Thread.Sleep(5000);
        Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\RsPozegnanie");
        Thread.Sleep(3000);
      } }'
    New-Item '${UNINSTALL}\\RsPozegnanie' -Force | Out-Null
    Set-ItemProperty '${UNINSTALL}\\RsPozegnanie' DisplayName 'RsPozegnanie'
    Set-ItemProperty '${UNINSTALL}\\RsPozegnanie' InstallLocation '${dir}'
    Set-ItemProperty '${UNINSTALL}\\RsPozegnanie' UninstallString '"${dir}\\unins000.exe"'`)
  const opened = (): boolean => ps(`@(Get-Process przegladarka -ErrorAction SilentlyContinue).Count`).trim() !== '0'
  expect(await agent.ask('programs.there', { program: 'hkcu:RsPozegnanie' })).toMatchObject({ ok: true, there: true })
  const from = Date.now()
  try {
    expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsPozegnanie' })).toMatchObject({ ok: true, gone: true, launcher: false, waited: true })
    // Its own process is waited for after the entry is gone, the browser is not: and it is left open.
    expect(Date.now() - from).toBeGreaterThan(8_000)
    expect(Date.now() - from).toBeLessThan(40_000)
    expect(opened()).toBe(true)
  } finally {
    ps(`Get-Process przegladarka -ErrorAction SilentlyContinue | Stop-Process -Force`)
  }
})

test('a copy in the temporary folder is waited for also when the process that opened it came and went unseen, and another installer there is not', async () => {
  const dir = `${APPS}\\Lancuch`
  const other = `${APPS}\\Inny instalator`
  for (const d of [dir, other]) mkdirSync(d, { recursive: true })
  // As Firefox does it: helper.exe waits for uninstaller.exe, which lives for a moment and leaves Un_A.exe in the temporary folder.
  ps(`
    Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\pierwszy.exe' -TypeDefinition '
      using System; using System.Diagnostics; using System.IO; using System.Threading; using Microsoft.Win32;
      static class P {
        static void Open(string file, string rest) { Process.Start(new ProcessStartInfo(file, rest) { UseShellExecute = false }); }
        static void Main(string[] a) {
          string me = Process.GetCurrentProcess().MainModule.FileName, here = Path.GetDirectoryName(me);
          // Just after a look and long before the next one, whatever the time of the first look was.
          if (a[0] == "/x") { Thread.Sleep(1500); Open(Path.Combine(here, "srodkowy.exe"), a[1]); Thread.Sleep(600); return; }
          Thread.Sleep(6000);
          if (a[0] == "/kopia") Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\" + a[1]);
          else Thread.Sleep(60000);
        } }'
    Copy-Item '${dir}\\pierwszy.exe' "$env:TEMP\\rs-lancuch-kopia.exe" -Force
    Copy-Item '${dir}\\pierwszy.exe' "$env:TEMP\\rs-inny-instalator.exe" -Force
    Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\srodkowy.exe' -TypeDefinition '
      using System.Diagnostics; using System.IO;
      static class S { static void Main(string[] a) { Process.Start(new ProcessStartInfo(Path.Combine(Path.GetTempPath(), "rs-lancuch-kopia.exe"), "/kopia " + a[0] + " _?=${dir.replace(/\\/g, '\\\\')}") { UseShellExecute = false }); } }'
    Add-Type -OutputType WindowsApplication -OutputAssembly '${other}\\setup.exe' -TypeDefinition '
      using System.Diagnostics; using System.IO;
      static class S { static void Main() { Process.Start(new ProcessStartInfo(Path.Combine(Path.GetTempPath(), "rs-inny-instalator.exe"), "/inny \\"_?=${other.replace(/\\/g, '\\\\')}\\"") { UseShellExecute = false }); } }'
    foreach ($n in 1..5) {
      New-Item "${UNINSTALL}\\RsLancuch$n" -Force | Out-Null
      Set-ItemProperty "${UNINSTALL}\\RsLancuch$n" DisplayName "RsLancuch$n"
      Set-ItemProperty "${UNINSTALL}\\RsLancuch$n" InstallLocation '${dir}'
      Set-ItemProperty "${UNINSTALL}\\RsLancuch$n" UninstallString "\`"${dir}\\pierwszy.exe\`" /x RsLancuch$n"
    }`)
  const running = (name: string): number => Number(ps(`@(Get-Process '${name}' -ErrorAction SilentlyContinue).Count`).trim())
  try {
    // Whether the middle one is seen depends on the moment of the look, so once is not enough.
    for (let n = 1; n <= 5; n++) {
      const from = Date.now()
      const asked = agent.ask('programs.uninstall', { program: `hkcu:RsLancuch${n}` })
      await expect.poll(() => agent.lines.filter((l) => l.type === 'uninstall.started' && l.program === `hkcu:RsLancuch${n}`).length, { timeout: 10_000 }).toBe(1)
      spawn(`${other}\\setup.exe`, [], { stdio: 'ignore' })
      expect(await asked, `łańcuch ${n}`).toMatchObject({ ok: true, gone: true, launcher: false, waited: true })
      console.log(`łańcuch ${n}: ${Date.now() - from} ms`)
      expect(Date.now() - from).toBeLessThan(40_000)
      expect(running('rs-lancuch-kopia')).toBe(0)
      expect(running('rs-inny-instalator')).toBeGreaterThan(0)
    }
  } finally {
    ps(`Get-Process rs-inny-instalator, rs-lancuch-kopia -ErrorAction SilentlyContinue | Stop-Process -Force`)
  }
})

test('one program is asked about by its own entry, with the rules of the list', async () => {
  ps(`
    foreach ($x in @('RsJest', 0), @('RsUkryty', 1)) {
      New-Item "${UNINSTALL}\\$($x[0])" -Force | Out-Null
      Set-ItemProperty "${UNINSTALL}\\$($x[0])" DisplayName $x[0]
      Set-ItemProperty "${UNINSTALL}\\$($x[0])" SystemComponent $x[1]
    }`)
  const { entries } = await programs()
  const there = async (program: string): Promise<unknown> => (await agent.ask('programs.there', { program })).there
  const store = entries.find((e) => e.id.startsWith('store:'))
  const machine = entries.find((e) => e.id.startsWith('hklm'))!
  for (const id of ['hkcu:RsJest', machine.id, ...(store ? [store.id] : []), ...entries.filter((e) => /^(steam|epic):/.test(e.id)).map((e) => e.id)]) expect(await there(id), id).toBe(true)
  // Another letter case, a hidden part, a deeper key and a program nobody has.
  for (const id of ['hkcu:rsjest', 'hkcu:RsUkryty', 'hkcu:RsJest\\x', 'hkcu:', 'store:Nie.Ma_0000000000000', 'steam:999', '']) expect(await there(id), id).toBe(false)
})

test('the service reads the starts Windows wrote down, and says how far they reach', async () => {
  // A server keeps no Prefetch by itself, so a file of it is made here, packed the way Windows packs them.
  const made = Date.parse('2025-05-06T07:08:09Z')
  const name = 'RS-SLAD.EXE'
  ps(`
    Add-Type -Namespace Rs -Name Pack -MemberDefinition '
      [DllImport("ntdll.dll")] public static extern uint RtlGetCompressionWorkSpaceSize(ushort f, out uint a, out uint b);
      [DllImport("ntdll.dll")] public static extern uint RtlCompressBuffer(ushort f, byte[] i, int il, byte[] o, int ol, int chunk, out int n, byte[] w);'
    $serial = '{0:x8}' -f [Convert]::ToUInt32((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").VolumeSerialNumber, 16)
    $path = "\\VOLUME{01d5a1b2c3d4e5f6-$serial}\\RS-TEST\\${name}"
    $list = [Text.Encoding]::Unicode.GetBytes("$path\`0")
    $b = New-Object byte[] (0x130 + $list.Length)
    [BitConverter]::GetBytes(31).CopyTo($b, 0); [Text.Encoding]::ASCII.GetBytes('SCCA').CopyTo($b, 4); [Text.Encoding]::Unicode.GetBytes('${name}').CopyTo($b, 16)
    [BitConverter]::GetBytes(0x130).CopyTo($b, 0x64); [BitConverter]::GetBytes($list.Length).CopyTo($b, 0x68)
    [BitConverter]::GetBytes(([DateTime]'2025-05-06T07:08:09Z').ToFileTimeUtc()).CopyTo($b, 0x80); $list.CopyTo($b, 0x130)
    $a = [uint32]0; $f = [uint32]0; [Rs.Pack]::RtlGetCompressionWorkSpaceSize(4, [ref]$a, [ref]$f) | Out-Null
    $o = New-Object byte[] ($b.Length * 2 + 1024); $n = 0
    $s = [Rs.Pack]::RtlCompressBuffer(4, $b, $b.Length, $o, $o.Length, 4096, [ref]$n, (New-Object byte[] $a)); if ($s -ne 0) { throw "pakowanie: $s" }
    New-Item 'C:\\Windows\\Prefetch' -ItemType Directory -Force | Out-Null
    $w = [IO.File]::Create('C:\\Windows\\Prefetch\\${name}-0BADF00D.pf'); $w.Write([Text.Encoding]::ASCII.GetBytes('MAM'), 0, 3); $w.WriteByte(4); $w.Write([BitConverter]::GetBytes($b.Length), 0, 4); $w.Write($o, 0, $n); $w.Close()`)
  const first = (await agent.service('usage.system')) as unknown as Usage
  console.log(JSON.stringify({ coverage: first.coverage, gaps: first.gaps, n: first.traces.length, przyklad: first.traces.slice(0, 5) }))
  expect(first).toMatchObject({ ok: true, gaps: [] })
  expect(first.traces).toContainEqual({ source: 'prefetch', program: `C:\\RS-TEST\\${name}`, at: made })
  const prefetch = first.coverage.find((c) => c.source === 'prefetch')!
  expect(prefetch.since === null || prefetch.since <= Date.now()).toBe(true)

  // One file nobody can read may be about any program: nothing is said about what is missing.
  writeFileSync('C:\\Windows\\Prefetch\\RS-ZLY.EXE-00000001.pf', Buffer.from('4d414d0410000000ffff', 'hex'))
  const second = (await agent.service('usage.system')) as unknown as Usage
  expect(second.coverage.find((c) => c.source === 'prefetch')).toEqual({ source: 'prefetch', since: null })
  expect(second.gaps.join(' ')).toContain('Prefetch')
  rmSync('C:\\Windows\\Prefetch\\RS-ZLY.EXE-00000001.pf')
  rmSync(`C:\\Windows\\Prefetch\\${name}-0BADF00D.pf`)
})
