#requires -Version 7
<#
A folder of a made-up cloud with one file that is not on the disk (Cloud Files API). No program stands behind the cloud, so
any reading of the file fails and any fetching of it would be seen. For CI machines only.

  chmura.ps1 -Zbuduj -Folder C:\rs-test\chmura      writes 100 MB file „tylko w chmurze.bin”
  chmura.ps1 -Sprzatnij -Folder C:\rs-test\chmura
#>
param([switch]$Zbuduj, [switch]$Sprzatnij, [Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Cf {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Registration {
    public uint Size; public string Name; public string Version; public IntPtr RootIdentity; public uint RootIdentityLength; public IntPtr FileIdentity; public uint FileIdentityLength; public Guid Id;
  }
  [StructLayout(LayoutKind.Sequential)] struct Policies {
    public uint Size; public ushort Hydration, HydrationModifier, Population, PopulationModifier; public uint InSync, HardLink, Management;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Placeholder {
    public string Name; public long Created, Accessed, Written, Changed; public uint Attributes; public uint Padding; public long FileSize; public IntPtr Identity; public uint IdentityLength; public uint Flags; public int Result; public long Usn;
  }
  [DllImport("cldapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CfRegisterSyncRoot(string path, ref Registration r, ref Policies p, uint flags);
  [DllImport("cldapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CfUnregisterSyncRoot(string path);
  [DllImport("cldapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CfCreatePlaceholders(string folder, [In, Out] Placeholder[] all, uint count, uint flags, out uint done);
  public static void Make(string folder, string name, long size) {
    var r = new Registration { Name = "RegulatedSpace test", Version = "1", Id = new Guid("6f0f3c5a-5f0e-4a70-9a1e-3d1c0e6d2a11") };
    r.Size = (uint)Marshal.SizeOf(r);
    // Fetching only whole files; the list of files is complete, nobody will be asked for it.
    var p = new Policies { Hydration = 2, Population = 3 };
    p.Size = (uint)Marshal.SizeOf(p);
    CfRegisterSyncRoot(folder, ref r, ref p, 0);
    long now = DateTime.UtcNow.ToFileTimeUtc();
    IntPtr id = Marshal.StringToHGlobalUni("1");
    var all = new[] { new Placeholder { Name = name, Created = now, Accessed = now, Written = now, Changed = now, Attributes = 0x80, FileSize = size, Identity = id, IdentityLength = 4, Flags = 2 } };
    uint done;
    CfCreatePlaceholders(folder, all, 1, 0, out done);
    if (all[0].Result < 0) Marshal.ThrowExceptionForHR(all[0].Result);
  }
  public static void Forget(string folder) { CfUnregisterSyncRoot(folder); }
}
'@
if ($Zbuduj) {
  New-Item -ItemType Directory $Folder -Force | Out-Null
  [Cf]::Make($Folder, 'tylko w chmurze.bin', 100MB)
}
if ($Sprzatnij) {
  [Cf]::Forget($Folder)
  Remove-Item $Folder -Recurse -Force
}
