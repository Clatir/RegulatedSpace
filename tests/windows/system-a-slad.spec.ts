/**
 * Tymczasowo: co robi `cleanmgr /sagerun`, gdy nie kończy pracy (procesor, dysk, okna, wątki, procesy pod nim, folder,
 * który ma zniknąć). Każda odmiana ma swój limit; po nim ślad zostaje w dzienniku, a proces próby się kończy.
 */
import { expect, test } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { ps, ROOT, sleep } from './tools'

const OLD = 'C:\\Windows.old'
const KEY = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
const WATCH = `
$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition '
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class W {
  public delegate bool V(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(V v, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, V v, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  static string T(IntPtr h) { StringBuilder a = new StringBuilder(300), c = new StringBuilder(100); GetWindowText(h, a, 300); GetClassName(h, c, 100); return c + "[" + a + "]"; }
  public static string Of(int[] pids) { List<string> r = new List<string>(); EnumWindows(delegate(IntPtr h, IntPtr p) { uint pid; GetWindowThreadProcessId(h, out pid); if (Array.IndexOf(pids, (int)pid) < 0) return true;
    StringBuilder s = new StringBuilder(pid + ":" + T(h) + (IsWindowVisible(h) ? " widoczne" : " ukryte") + (IsHungAppWindow(h) ? " NIE ODPOWIADA" : "")); EnumChildWindows(h, delegate(IntPtr k, IntPtr q) { s.Append(" > " + T(k)); return true; }, IntPtr.Zero); r.Add(s.ToString()); return true; }, IntPtr.Zero); return String.Join("\\n      ", r.ToArray()); } }'
$start = Get-Date
$seen = @{}
while (-not (Test-Path '${ROOT}\\stop')) {
  $all = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(cleanmgr|dismhost|TiWorker|TrustedInstaller|rs-admin|SetupCleanupTask|setupcln|sfc|poqexec|vssvc|WerFault|consent)' })
  $left = if (Test-Path '${OLD}') { @(Get-ChildItem '${OLD}' -Recurse -Force -ErrorAction SilentlyContinue).Count } else { 'nie ma' }
  "== $([int]((Get-Date) - $start).TotalSeconds) s, Windows.old: $left, sesja $((Get-Process -Id $PID).SessionId)"
  foreach ($p in $all) {
    $t = @(Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue | ForEach-Object { $_.Threads } | Group-Object { "$($_.ThreadState)/$($_.WaitReason)" } | ForEach-Object { "$($_.Count)x $($_.Name)" }) -join ', '
    "   $($p.Name) $($p.ProcessId) pod $($p.ParentProcessId) sesja $($p.SessionId), cpu $([Math]::Round(($p.KernelModeTime + $p.UserModeTime) / 1e7, 2)) s, odczyt $($p.ReadOperationCount)/$([int]($p.ReadTransferCount / 1KB)) KB, zapis $($p.WriteOperationCount), inne $($p.OtherOperationCount), watki: $t"
    if (-not $seen[$p.ProcessId]) { $seen[$p.ProcessId] = 1; "     $($p.CommandLine)" }
    if ($p.Name -eq 'cleanmgr.exe') { $m = @(Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue | ForEach-Object { $_.Modules.ModuleName }) -join ' '; if ($seen['m'] -ne $m) { $seen['m'] = $m; "     moduly: $m" } }
  }
  if ($all.Count) { "      " + [W]::Of([int[]]@($all | ForEach-Object { $_.ProcessId })) }
  Start-Sleep -Seconds 5
}`

const old = (): void => {
  mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
  writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
}

test('ślad cleanmgr', async () => {
  test.setTimeout(25 * 60_000)
  mkdirSync(ROOT, { recursive: true })
  console.log(ps(`
    Get-Volume | Format-Table DriveLetter, DriveType, FileSystem, Size, SizeRemaining -AutoSize | Out-String -Width 200
    Get-ChildItem '${KEY}' | ForEach-Object { "$($_.PSChildName): $($_.GetValue('')) $(@($_.GetValueNames() | Where-Object { $_ -like 'StateFlags*' }) -join ' ')" }
    (Get-Item C:\\Windows\\System32\\cleanmgr.exe).VersionInfo.FileVersion`))
  const bare = { SystemDrive: 'C:', SystemRoot: 'C:\\Windows', windir: 'C:\\Windows', ProgramData: 'C:\\ProgramData', ProgramFiles: 'C:\\Program Files', TEMP: 'C:\\Windows\\Temp', TMP: 'C:\\Windows\\Temp', PATH: 'C:\\Windows\\System32;C:\\Windows;C:\\Windows\\System32\\Wbem', PATHEXT: '.COM;.EXE', ComSpec: 'C:\\Windows\\System32\\cmd.exe' }
  const variants: { name: string; args: string[]; env: NodeJS.ProcessEnv; hide: boolean; folder: boolean }[] = [
    { name: 'jak rs-admin: czyste środowisko, bez okna', args: ['/sagerun:7413'], env: bare as unknown as NodeJS.ProcessEnv, hide: true, folder: true },
    { name: 'zwykłe środowisko', args: ['/sagerun:7413'], env: process.env, hide: false, folder: true },
    { name: 'nic do usunięcia', args: ['/sagerun:7413'], env: process.env, hide: false, folder: false },
    { name: 'drugi raz jak rs-admin', args: ['/sagerun:7413'], env: bare as unknown as NodeJS.ProcessEnv, hide: true, folder: true }
  ]
  writeFileSync(`${ROOT}\\slad.ps1`, `\ufeff${WATCH}`)
  for (const v of variants) {
    rmSync(OLD, { recursive: true, force: true })
    rmSync(`${ROOT}\\stop`, { force: true })
    if (v.folder) old()
    ps(`Set-ItemProperty -LiteralPath '${KEY}\\Previous Installations' -Name StateFlags7413 -Value 2 -Type DWord`)
    const watch: ChildProcess = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `& '${ROOT}\\slad.ps1' *> '${ROOT}\\slad.txt'`], { stdio: 'ignore', env: { ...process.env, PSModulePath: undefined } })
    await sleep(6000)
    const from = Date.now()
    const tool = spawn('C:\\Windows\\System32\\cleanmgr.exe', v.args, { env: v.env, stdio: 'ignore', windowsHide: v.hide })
    let code: number | null | undefined
    tool.on('exit', (c) => (code = c))
    let gone: number | null = null
    while (code === undefined && Date.now() - from < 4 * 60_000) {
      if (gone === null && v.folder && !existsSync(OLD)) gone = Date.now() - from
      await sleep(500)
    }
    console.log(`\n#### ${v.name}: kod ${String(code)}, ${Math.round((Date.now() - from) / 1000)} s, folder zniknął po ${gone === null ? 'nie zniknął' : `${gone} ms`}, jest: ${existsSync(OLD)}`)
    writeFileSync(`${ROOT}\\stop`, '')
    await sleep(8000)
    if (code === undefined) tool.kill()
    watch.kill()
    const text = readFileSync(`${ROOT}\\slad.txt`, 'utf16le')
    console.log(text.length > 14_000 ? `${text.slice(0, 9000)}\n…\n${text.slice(-5000)}` : text)
  }
  console.log(ps(`Get-WinEvent -FilterHashtable @{ LogName = 'Application', 'System'; StartTime = (Get-Date).AddMinutes(-20) } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match 'cleanmgr|setupcln|dismhost' } | Select-Object -First 10 TimeCreated, Id, ProviderName, Message | Format-List | Out-String -Width 300`))
  ps(`Remove-ItemProperty -LiteralPath '${KEY}\\Previous Installations' -Name StateFlags7413 -ErrorAction SilentlyContinue`)
  rmSync(OLD, { recursive: true, force: true })
  expect(existsSync(OLD)).toBe(false)
})
