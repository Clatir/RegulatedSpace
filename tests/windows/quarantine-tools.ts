/**
 * What the tests of the quarantine need of the machine: a disk of their own and a program that says everything Windows knows about a file.
 */
import { spawn } from 'node:child_process'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { ROOT, TEST, run } from './tools'

/** `stamp <file>`, `snap <file or folder>`, `half <folder>`; made by `buildTool`. */
export const TOOL = `${ROOT}\\migawka.exe`

export function diskpart(lines: string[]): void {
  writeFileSync(`${ROOT}\\diskpart.txt`, lines.join('\r\n'))
  const r = run('diskpart.exe', ['/s', `${ROOT}\\diskpart.txt`])
  if (r.code !== 0) throw new Error(r.out)
}
export function detach(file: string): void {
  if (!existsSync(file)) return
  try { diskpart([`select vdisk file=${file}`, 'detach vdisk']) } catch { /* it was not attached */ }
  rmSync(file, { force: true })
}
export function attach(file: string, letter: string, fs: string): void {
  detach(file)
  diskpart([`create vdisk file=${file} maximum=900 type=expandable`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RSTEST`, `assign letter=${letter}`])
  // As on the disk with Windows: without it nobody could tell a change from dates that were put back.
  if (fs !== 'ntfs') return
  const r = run('fsutil.exe', ['usn', 'createjournal', 'm=8388608', 'a=1048576', `${letter}:`])
  if (r.code !== 0) throw new Error(r.out)
}

/** Everything Windows knows about each thing of a folder except the time of the last look, one line per thing. */
const SOURCE = String.raw`
using System; using System.Collections.Generic; using System.Globalization; using System.IO; using System.Runtime.InteropServices; using System.Security.AccessControl; using System.Text; using Microsoft.Win32.SafeHandles;
static class Tool {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] b, int size, out int needed);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Found { public uint Attributes; public long A, B, C; public uint High, Low, R0, R1; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string Short; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr FindFirstFileW(string path, byte[] data);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool FindNextFileW(IntPtr h, byte[] data);
  [DllImport("kernel32.dll")] static extern bool FindClose(IntPtr h);
  [DllImport("ntdll.dll")] static extern int RtlAdjustPrivilege(int privilege, bool enable, bool thread, out bool before);
  static string Text(byte[] b, int at, int most) { StringBuilder s = new StringBuilder(); for (int i = 0; i < most; i++) { char c = (char)BitConverter.ToUInt16(b, at + i * 2); if (c == 0) break; s.Append(c); } return s.ToString(); }
  static string Plain(string t) { StringBuilder s = new StringBuilder(); foreach (char c in t) if (c < 127) s.Append(c); else s.Append("\\u" + ((int)c).ToString("x4")); return s.ToString(); }
  static void One(string full, string shown, string shortName) {
    using (SafeFileHandle h = CreateFileW(full, 0x20080, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero)) {
      if (h.IsInvalid) { Console.WriteLine(Plain(shown) + " | BŁĄD " + Marshal.GetLastWin32Error()); return; }
      byte[] basic = new byte[40], standard = new byte[24], id = new byte[24], streams = new byte[65536], sd = new byte[65536]; int n;
      GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24); GetKernelObjectSecurity(h, 7, sd, sd.Length, out n);
      List<string> all = new List<string>();
      if (GetFileInformationByHandleEx(h, 7, streams, streams.Length)) for (int at = 0; ; ) { all.Add(Encoding.Unicode.GetString(streams, at + 24, BitConverter.ToInt32(streams, at + 4)) + "=" + BitConverter.ToInt64(streams, at + 8) + "/" + BitConverter.ToInt64(streams, at + 16)); int step = BitConverter.ToInt32(streams, at); if (step == 0) break; at += step; }
      all.Sort(StringComparer.Ordinal);
      Console.WriteLine(Plain(shown + " | " + BitConverter.ToUInt32(basic, 32).ToString("x") + " | " + BitConverter.ToInt64(basic, 0) + " " + BitConverter.ToInt64(basic, 16) + " " + BitConverter.ToInt64(basic, 24) + " | " + shortName + " | " + BitConverter.ToUInt32(standard, 16) + " | " + BitConverter.ToString(id, 8).Replace("-", "") + " | " + new RawSecurityDescriptor(sd, 0).GetSddlForm(AccessControlSections.Access | AccessControlSections.Owner | AccessControlSections.Group) + " | " + string.Join(" ", all.ToArray())));
    }
  }
  static void Walk(string folder, string shown) {
    byte[] d = new byte[592]; IntPtr h = FindFirstFileW(folder + "\\*", d); if (h == new IntPtr(-1)) return;
    List<string[]> below = new List<string[]>();
    do { string name = Text(d, 44, 260); if (name == "." || name == "..") continue; uint a = BitConverter.ToUInt32(d, 0); below.Add(new[] { name, Text(d, 564, 14), (a & 0x10) != 0 && (a & 0x400) == 0 ? "d" : "" }); } while (FindNextFileW(h, d));
    FindClose(h); below.Sort(delegate(string[] x, string[] y) { return string.CompareOrdinal(x[0], y[0]); });
    foreach (string[] b in below) { One(folder + "\\" + b[0], shown + "\\" + b[0], b[1]); if (b[2] == "d") Walk(folder + "\\" + b[0], shown + "\\" + b[0]); }
  }
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] input, int inputSize, byte[] output, int outputSize, out int got, IntPtr overlapped);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] sd);
  static SafeFileHandle Open(string path, uint access) { SafeFileHandle h = CreateFileW("\\\\?\\" + path, access, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero); if (h.IsInvalid) throw new System.ComponentModel.Win32Exception(); return h; }
  static long Asked(SafeFileHandle h, uint code, int at) { byte[] b = new byte[1024]; int n; if (!DeviceIoControl(h, code, null, 0, b, b.Length, out n, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(); return BitConverter.ToInt64(b, at); }
  static long Usn(SafeFileHandle h) { return Asked(h, 0x900eb, 24); }
  static string Hash(byte[] b, int most) { using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create()) return BitConverter.ToString(h.ComputeHash(b)).Replace("-", "").ToLowerInvariant().Substring(0, most); }
  // The mark of one file as the helper counts it (QuarantineContent.Trace): anybody can.
  static string Stamp(string path) {
    using (SafeFileHandle h = Open(path, 0x80)) {
      byte[] basic = new byte[40], standard = new byte[24], id = new byte[24];
      GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24);
      long[] numbers = { BitConverter.ToInt64(id, 8), BitConverter.ToInt64(basic, 0), BitConverter.ToInt64(basic, 16), BitConverter.ToInt64(basic, 24), Usn(h), BitConverter.ToUInt32(basic, 32), 0, BitConverter.ToInt64(standard, 0), BitConverter.ToUInt32(standard, 16), 0 };
      List<byte> all = new List<byte>(); foreach (long n in numbers) all.AddRange(BitConverter.GetBytes(n));
      return Hash(all.ToArray(), 16) + Hash(new byte[0], 32);
    }
  }
  static void Rights(SafeFileHandle h, string sddl) { RawSecurityDescriptor sd = new RawSecurityDescriptor(sddl); byte[] b = new byte[sd.BinaryLength]; sd.GetBinaryForm(b, 0); if (!SetKernelObjectSecurity(h, 4, b)) throw new System.ComponentModel.Win32Exception(); }
  static int Main(string[] a) {
    if (a[0] == "stamp") { Console.WriteLine(Stamp(a[1])); return 0; }
    // Backup: also what an administrator has no right to look at.
    bool before; RtlAdjustPrivilege(17, true, false, out before);
    if (a[0] == "half") { using (SafeFileHandle h = CreateFileW("\\\\?\\" + a[1] + "\\pol\ud800znaku.txt", 0x40000000, 0, IntPtr.Zero, 1, 0x80, IntPtr.Zero)) return h.IsInvalid ? Marshal.GetLastWin32Error() : 0; }
    string path = "\\\\?\\" + a[1]; byte[] d = new byte[592]; IntPtr f = FindFirstFileW(path, d); if (f == new IntPtr(-1)) { Console.WriteLine("nie ma"); return 0; } FindClose(f);
    One(path, ".", Text(d, 564, 14)); if ((BitConverter.ToUInt32(d, 0) & 0x410) == 0x10) Walk(path, "."); return 0;
  }
}`

export function buildTool(): void {
  if (existsSync(TOOL)) return
  writeFileSync(`${ROOT}\\migawka.cs`, `\ufeff${SOURCE}`)
  const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/nowarn:0649,0169', `/out:${TOOL}`, `${ROOT}\\migawka.cs`])
  if (r.code !== 0) throw new Error(r.out)
}
export function snap(path: string): string[] {
  const { out } = run(TOOL, ['snap', path])
  // Two equal errors would look like two equal files.
  if (/\| B.{1,2}D \d+/.test(out)) throw new Error(out)
  return out.trim().split(/\r?\n/)
}

// ------------------------------------------------------------------ the removal for good

export interface TicketLine {
  ticketId: string
  files: number
  bytes: number
  paths: string[]
  summary: string
}
export interface Purging {
  state: string
  things: number
  ofThings: number
  files: number
  ofFiles: number
  gone: number
  bytes: number
  left: { id: string; path?: string; error: string }[]
}
export const ADMIN = `${TEST.programs}\\rs-admin.exe`
type Agreed = Pick<TicketLine, 'ticketId' | 'files' | 'bytes'>
export const purgeArgs = (t: Agreed): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
export const purge = (t: Agreed): number | null => run(ADMIN, purgeArgs(t)).code
/** rs-admin beside the test, so that the service can be asked meanwhile. */
export function purgeBeside(t: TicketLine): Promise<number | null> {
  const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  return new Promise((go) => child.once('exit', go))
}
