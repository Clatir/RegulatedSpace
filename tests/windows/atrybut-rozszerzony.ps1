<#
Gives a file or a folder an extended attribute, as Windows itself does with every program it has checked before its start
($KERNEL.PURGE.ESBCACHE): its record then has the bit 0x40000, which in a list of a folder means „only in the cloud”.

  atrybut-rozszerzony.ps1 -Sciezka C:\rs-test\plik.exe
#>
param([Parameter(Mandatory)][string]$Sciezka)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class Ea {
  [StructLayout(LayoutKind.Sequential)] struct Io { public IntPtr Status, Information; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template);
  [DllImport("ntdll.dll")] static extern int NtSetEaFile(SafeFileHandle file, out Io io, byte[] buffer, int length);
  public static void Set(string path) {
    // FILE_WRITE_EA and SYNCHRONIZE; BACKUP_SEMANTICS opens a folder as well.
    using (SafeFileHandle h = CreateFileW(path, 0x100010, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
      if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
      byte[] b = new byte[16];
      b[5] = 6;
      b[6] = 1;
      Encoding.ASCII.GetBytes("RSTEST").CopyTo(b, 8);
      b[15] = 1;
      Io io;
      int status = NtSetEaFile(h, out io, b, b.Length);
      if (status < 0) throw new InvalidOperationException("NtSetEaFile 0x" + status.ToString("X8"));
    }
  }
}
'@
[Ea]::Set($Sciezka)
if (-not ((fsutil.exe file queryEA $Sciezka) -match 'RSTEST')) { throw "$Sciezka nie ma atrybutu rozszerzonego" }
