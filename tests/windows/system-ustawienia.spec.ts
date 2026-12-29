/** Windows' own settings and their „Cofnij” (docs/kontrakty.md 10, D54) on real Windows. Windows CI only. */
import { test } from '@playwright/test'
import { makeAccount, prepare, ps, psAs, run } from './tools'

const PROBE = `
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class Q {
  [DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredACPowerMode(out Guid g);
  [DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredDCPowerMode(out Guid g);
  [DllImport("powrprof.dll")] public static extern uint PowerSetUserConfiguredACPowerMode(ref Guid g);
  [DllImport("powrprof.dll")] public static extern uint PowerGetEffectiveOverlayScheme(out Guid g);
  [DllImport("powrprof.dll")] public static extern uint PowerGetActualOverlayScheme(out Guid g);
  [DllImport("powrprof.dll")] public static extern uint PowerSetActiveOverlayScheme(Guid g);
  [DllImport("powrprof.dll")] public static extern uint PowerSetActiveScheme(IntPtr r, ref Guid g);
  [DllImport("powrprof.dll")] static extern bool DevicePowerEnumDevices(uint i, uint how, uint what, byte[] b, ref uint size);
  [DllImport("powrprof.dll")] static extern bool DevicePowerOpen(uint f);
  [DllImport("powrprof.dll")] static extern bool DevicePowerClose();
  [DllImport("powrprof.dll")] public static extern uint CallNtPowerInformation(int level, byte[] i, int n, byte[] o, int m);
  [DllImport("ntdll.dll")] static extern int RtlAdjustPrivilege(int p, bool on, bool thread, out bool was);
  public static string Mode(string n) { Guid g; try { uint r = n == "ac" ? PowerGetUserConfiguredACPowerMode(out g) : n == "dc" ? PowerGetUserConfiguredDCPowerMode(out g) : n == "eff" ? PowerGetEffectiveOverlayScheme(out g) : PowerGetActualOverlayScheme(out g); return n + " " + r + " " + g; } catch (Exception e) { return n + " " + e.GetType().Name; } }
  public static string SetAc(string s) { Guid g = new Guid(s); try { return "setac " + PowerSetUserConfiguredACPowerMode(ref g); } catch (Exception e) { return "setac " + e.GetType().Name; } }
  public static string SetPlan(string s) { Guid g = new Guid(s); return "setplan " + PowerSetActiveScheme(IntPtr.Zero, ref g); }
  public static string Devices(uint how, uint what) { StringBuilder s = new StringBuilder("devices " + how.ToString("X") + ": open " + DevicePowerOpen(0) + "; "); for (uint i = 0; i < 200; i++) { byte[] b = new byte[2048]; uint n = 2048; if (!DevicePowerEnumDevices(i, how, what, b, ref n)) { s.Append("koniec " + Marshal.GetLastWin32Error()); break; } s.Append(Encoding.Unicode.GetString(b, 0, (int)n).TrimEnd((char)0) + " | "); } DevicePowerClose(); return s.ToString(); }
  public static string Caps() { byte[] o = new byte[76]; uint r = CallNtPowerInformation(4, null, 0, o, o.Length); return "caps " + r.ToString("X") + " " + BitConverter.ToString(o); }
  public static string Hib(bool on) { bool was; int p = RtlAdjustPrivilege(15, true, false, out was); return "hib " + on + " priv " + p.ToString("X") + " -> " + CallNtPowerInformation(10, new byte[] { (byte)(on ? 1 : 0) }, 1, null, 0).ToString("X"); }
}
'@
function T($what, $do) { try { $r = & $do 2>&1 | Out-String } catch { $r = "BŁĄD $_" }; WRITE "== $($what): $($r.Trim())" }
$hib = { $k = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power'; "on=$($k.HibernateEnabled) def=$($k.HibernateEnabledDefault) type=$($k.HiberFileType) percent=$($k.HiberFileSizePercent) boot=$((Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power').HiberbootEnabled) plik=$((Get-ChildItem C:\\ -Force -Filter hiberfil.sys).Length)" }
$over = { Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes' | Select-Object Active* | Format-List }
T 'plany' { powercfg /l }
T 'stany' { powercfg /a }
foreach ($q in 'wake_armed','wake_programmable','wake_from_any') { T $q { powercfg /devicequery $q } }
foreach ($m in 'ac','dc','eff','act') { T 'tryb' { [Q]::Mode($m) } }
T 'nakladki' $over
T 'wake enabled' { [Q]::Devices(0x28000000, 0) }
T 'wake programmable' { [Q]::Devices(0x24000000, 0) }
T 'wake programmable id' { [Q]::Devices(0xA4000000L, 0) }
T 'wmi' { Get-CimInstance -Namespace root/wmi MSPower_DeviceWakeEnable | Format-List InstanceName, Enable, Active }
T 'wmi enable' { Get-CimInstance -Namespace root/wmi MSPower_DeviceEnable | Format-List InstanceName, Enable }
T 'caps' { [Q]::Caps() }
T 'hib' $hib
`
const CHANGES = `
T 'plan 1' { [Q]::SetPlan('381b4222-f694-41f0-9685-ff5bb260df2e') }
foreach ($m in 'ac','dc','eff','act') { T 'tryb przy zrownowazonym' { [Q]::Mode($m) } }
T 'ac wydajny' { [Q]::SetAc('ded574b5-45a0-4f42-8737-46345c09c238') }
foreach ($m in 'ac','dc','eff','act') { T 'tryb po zmianie' { [Q]::Mode($m) } }
T 'nakladki' $over
T 'ac zly' { [Q]::SetAc('11111111-45a0-4f42-8737-46345c09c238') }
T 'plan 2' { [Q]::SetPlan('8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c') }
foreach ($m in 'ac','eff','act') { T 'tryb przy wydajnym planie' { [Q]::Mode($m) } }
T 'ac przy wydajnym planie' { [Q]::SetAc('961cc777-2547-4f9d-8174-7d86181b8a7a') }
T 'tryb' { [Q]::Mode('ac') }
T 'ac z powrotem' { [Q]::SetAc('00000000-0000-0000-0000-000000000000') }
T 'zly plan' { [Q]::SetPlan('11111111-f694-41f0-9685-ff5bb260df2e') }
T 'hib on api' { [Q]::Hib($true) }
T 'hib' $hib
T 'hib on powercfg' { powercfg /hibernate on; "kod $LASTEXITCODE" }
T 'hib' $hib
T 'caps' { [Q]::Caps() }
T 'hib type' { powercfg /hibernate /type reduced; "kod $LASTEXITCODE" }
T 'hib size' { powercfg /hibernate /size 60; "kod $LASTEXITCODE" }
T 'hib' $hib
T 'hib off' { powercfg /hibernate off; "kod $LASTEXITCODE" }
T 'hib' $hib
`

test('PRÓBA: co ten Windows wie o zasilaniu', () => {
  prepare()
  const a = makeAccount('rs-wlasciciel')
  console.log(ps(PROBE.replaceAll('WRITE', 'Write-Output') + CHANGES.replaceAll('WRITE', 'Write-Output')))
  console.log('#### zwykłe konto\n' + psAs(a, PROBE.replaceAll('WRITE', 'Say')))
  console.log(ps(`
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class M {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct D { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string N; public ushort S, V, Size, X; public uint F; public int PX, PY; public uint O, FO; public short C, Du, Y, T, Co; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string FN; public ushort L; public uint B, W, H, Fl, Hz, a, b, c, d, e, f, g, h; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsEx(string n, uint i, ref D d, uint f);
  public static string All(string n) { StringBuilder s = new StringBuilder(); for (uint i = 0; i < 500; i++) { D d = new D(); d.Size = (ushort)Marshal.SizeOf(typeof(D)); if (!EnumDisplaySettingsEx(n, i == 0 ? 0xFFFFFFFF : i - 1, ref d, 0)) break; s.Append(d.W + "x" + d.H + "x" + d.B + "@" + d.Hz + " f" + d.Fl + "; "); } return s.ToString(); }
}
'@
[M]::All('\\\\.\\DISPLAY1')
"sesja $((Get-Process -Id $PID).SessionId), $([Environment]::UserInteractive)"`))
  console.log(run('powercfg.exe', ['/?']).out.slice(0, 200))
})
