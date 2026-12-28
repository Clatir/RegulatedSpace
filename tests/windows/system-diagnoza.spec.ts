/** What the logs and the hardware of a real Windows look like, for „Diagnoza”. Windows CI only. */
import { test } from '@playwright/test'
import { ps } from './tools'

const show = (name: string, script: string): void =>
  test(name, () => {
    const from = Date.now()
    try {
      console.log(`${name}: ${ps(script)}`)
    } catch (e) {
      console.log(`${name}: BŁĄD ${String(e).slice(0, 1500)}`)
    }
    console.log(`${name}: ${Date.now() - from} ms`)
  })

const FIELDS = `function Pola($t) { if (-not $t) { return '-' }; $x = [xml]$t; ($x.GetElementsByTagName('*') | ForEach-Object { if ($_.name) { $_.LocalName[0] + ':' + $_.name + '=' + ($_.inType -replace 'win:','') } }) -join ' ' }`
const provider = (p: string, ids = ''): string => `${FIELDS}
  (Get-WinEvent -ListProvider '${p}').Events ${ids && `| Where-Object { $_.Id -in ${ids} }`} | ForEach-Object { '#{0} v{1} poziom {2} dziennik {3} | {4} | {5}' -f $_.Id, $_.Version, $_.Level.Value, $_.LogLink.LogName, (Pola $_.Template), (($_.Description -replace '\\s+', ' ') + '').Substring(0, [Math]::Min(160, (($_.Description -replace '\\s+', ' ') + '').Length)) }`

show('system', `(Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber | Format-List | Out-String).Trim()`)
show('wydajność', provider('Microsoft-Windows-Diagnostics-Performance'))
show('zasilanie', provider('Microsoft-Windows-Kernel-Power', '41, 105, 109, 172, 566'))
show('sprzęt', provider('Microsoft-Windows-WHEA-Logger'))
show('pamięć', provider('Microsoft-Windows-Resource-Exhaustion-Detector'))
show('szablon 2004', `(Get-WinEvent -ListProvider 'Microsoft-Windows-Resource-Exhaustion-Detector').Events | Where-Object Id -eq 2004 | ForEach-Object Template`)
show('procesor', provider('Microsoft-Windows-Kernel-Processor-Power', '37, 55'))
for (const p of ['Application Error', 'Application Hang', 'Display', 'disk', 'storahci', 'stornvme', 'storport', 'nvlddmkm']) show(p, provider(p, '1000, 1002, 4101, 129, 153, 7, 11, 51'))
show('dzienniki', `foreach ($l in 'System', 'Application', 'Microsoft-Windows-Diagnostics-Performance/Operational') { wevtutil gl $l | Out-String }`)
show('ostatnie 1000 i 1002', `Get-WinEvent -FilterXPath "*[System[(EventID=1000 or EventID=1002) and Provider[@Name='Application Error' or @Name='Application Hang']]]" -LogName Application -MaxEvents 3 -ErrorAction SilentlyContinue | ForEach-Object { $_.ToXml() }`)
show('prawdziwe zdarzenia', `Get-WinEvent -LogName System -FilterXPath "*[System[EventID=41 or EventID=4101 or EventID=129 or EventID=153 or EventID=2004 or EventID=37]]" -MaxEvents 5 -ErrorAction SilentlyContinue | ForEach-Object { $_.ToXml() }`)
show('wpis 101', `
  $v = (Get-WinEvent -ListProvider 'Microsoft-Windows-Diagnostics-Performance').Events | Where-Object Id -eq 101 | Select-Object -Last 1
  $names = ([xml]$v.Template).template.data
  $values = $names | ForEach-Object { switch -Wildcard ($_.inType) { '*FILETIME' { [DateTime]::UtcNow } '*UnicodeString' { 'proba.exe' } '*UInt32' { [uint32]1234 } '*UInt64' { [uint64]1234 } default { 1 } } }
  New-WinEvent -ProviderName 'Microsoft-Windows-Diagnostics-Performance' -Id 101 -Version $v.Version -Payload @($values)
  Start-Sleep 2
  Get-WinEvent -LogName 'Microsoft-Windows-Diagnostics-Performance/Operational' -MaxEvents 1 | ForEach-Object { $_.ToXml() }`)
show('wpis dysku', `
  foreach ($s in 'disk', 'storahci', 'stornvme', 'Display') { "$s : $([Diagnostics.EventLog]::SourceExists($s))"; if ([Diagnostics.EventLog]::SourceExists($s)) { [Diagnostics.EventLog]::LogNameFromSourceName($s, '.') } }
  $e = New-Object Diagnostics.EventLog 'System'
  $e.Source = 'disk'
  $e.WriteEvent((New-Object Diagnostics.EventInstance 153, 0, 'Warning'), $null, @('\\Device\\Harddisk0\\DR0', '0x1234', '0', '\\Device\\00000038'))
  Get-WinEvent -LogName System -MaxEvents 1 | ForEach-Object { $_.ToXml(); $_.Properties.Count; ($_.Properties | ForEach-Object Value) -join '|' }`)
show('awaria', `
  Add-Type -TypeDefinition 'public static class P { public static void Main() { System.Runtime.InteropServices.Marshal.WriteInt32(System.IntPtr.Zero, 1); } }' -OutputAssembly C:\\Windows\\Temp\\rs-awaria.exe -OutputType ConsoleApplication
  $p = Start-Process C:\\Windows\\Temp\\rs-awaria.exe -PassThru -WindowStyle Hidden; $p.WaitForExit(60000) | Out-Null
  Start-Sleep 5
  Get-WinEvent -LogName Application -FilterXPath "*[System[EventID=1000]]" -MaxEvents 1 | ForEach-Object { $_.ToXml(); ($_.Properties | ForEach-Object Value) -join '|' }`)
show('pamięć i BIOS', `Get-CimInstance Win32_PhysicalMemory | Select-Object BankLabel, DeviceLocator, Capacity, Speed, ConfiguredClockSpeed, SMBIOSMemoryType, FormFactor | Format-List | Out-String; Get-CimInstance Win32_BIOS | Select-Object ReleaseDate, SMBIOSBIOSVersion | Format-List | Out-String; Get-CimInstance Win32_PhysicalMemoryArray | Select-Object MemoryDevices, Use | Format-List | Out-String`)
show('ekrany', `Get-CimInstance Win32_VideoController | Select-Object Name, CurrentHorizontalResolution, CurrentVerticalResolution, CurrentRefreshRate, MaxRefreshRate, DriverDate | Format-List | Out-String`)
show('dyski', `Get-PhysicalDisk | Select-Object DeviceId, FriendlyName, MediaType, BusType, SpindleSpeed | Format-Table | Out-String; Get-Partition -DriveLetter C | Select-Object DiskNumber | Out-String`)
show('strefy cieplne', `try { (Get-Counter '\\Thermal Zone Information(*)\\*').CounterSamples | Format-Table Path, CookedValue -AutoSize | Out-String -Width 200 } catch { "brak: $_" }; (Get-Counter -ListSet 'Thermal Zone Information' -ErrorAction SilentlyContinue).Counter`)
show('bateria', `Get-CimInstance Win32_Battery | Out-String; powercfg /getactivescheme; Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes' | Out-String`)
show('autostart', `Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon' | Select-Object Shell, Userinit | Format-List | Out-String; foreach ($k in 'HKCU:', 'HKLM:') { foreach ($p in 'RunOnce', 'Policies\\Explorer\\Run') { "$k $p"; Get-ItemProperty "$k\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\$p" -ErrorAction SilentlyContinue | Out-String } }`)
