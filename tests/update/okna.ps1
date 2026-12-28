<#
Answers the message boxes of the installer or the uninstaller one after another, as a person would, and tells what each of
them said. For CI machines only.

  okna.ps1 -Odpowiedzi OK,NIE   one answer per box: OK, TAK or NIE; one line of JSON per box on the output

The exit code is 1 when a box did not come within a minute, or has no such button.
#>
param([string]$Odpowiedzi)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Box {
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, StringBuilder s);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  static string TitleOf(IntPtr h) { StringBuilder s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static IntPtr Find(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr p) {
      StringBuilder c = new StringBuilder(64);
      GetClassName(h, c, 64);
      // The text of a message box is its item 65535: the window with the progress has none.
      if (c.ToString() == "#32770" && IsWindowVisible(h) && TitleOf(h).Contains(title) && GetDlgItem(h, 65535) != IntPtr.Zero) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string Text(IntPtr h) { StringBuilder s = new StringBuilder(8192); SendMessage(GetDlgItem(h, 65535), 0x000D, (IntPtr)8192, s); return s.ToString(); }
  /// The low word of DM_GETDEFID: the button Enter would press.
  public static int Default(IntPtr h) { return (int)((long)SendMessage(h, 0x0400, IntPtr.Zero, IntPtr.Zero) & 0xFFFF); }
  public static bool Press(IntPtr h, int id) {
    IntPtr b = GetDlgItem(h, id);
    return b != IntPtr.Zero && PostMessage(h, 0x0111, (IntPtr)id, b);
  }
}
'@
$numbers = @{ OK = 1; TAK = 6; NIE = 7 }
$names = @{ 1 = 'OK'; 2 = 'ANULUJ'; 6 = 'TAK'; 7 = 'NIE' }
foreach ($o in $Odpowiedzi.Split(',')) {
  $h = [IntPtr]::Zero
  for ($i = 0; $i -lt 240 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $h = [Box]::Find('RegulatedSpace') }
  if ($h -eq [IntPtr]::Zero) { Write-Output (@{ brak = $o } | ConvertTo-Json -Compress); exit 1 }
  Write-Output (@{ text = [Box]::Text($h); enter = $names[[Box]::Default($h)] } | ConvertTo-Json -Compress)
  # The only button of a box that merely tells something is IDCANCEL in some versions of Windows.
  if (-not [Box]::Press($h, $numbers[$o]) -and -not ($o -eq 'OK' -and [Box]::Press($h, 2))) { Write-Output (@{ brak = $o } | ConvertTo-Json -Compress); exit 1 }
  for ($i = 0; $i -lt 40 -and [Box]::IsWindow($h); $i++) { Start-Sleep -Milliseconds 250 }
}
