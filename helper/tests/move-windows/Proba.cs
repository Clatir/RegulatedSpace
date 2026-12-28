// The other side of tests/windows/system-przenoszenie.spec.ts: makes a tree with everything a file can have, and writes down
// what a tree is, in its own way and not through the code under test. Built by the test with csc.exe. For CI machines only.
//
//   proba tree <folder> <MB>       a tree with streams, rights, holes, links …; what the machine refused is said, not hidden
//   proba picture <path> [exact]   one line per file; `exact` = also what only the original has (numbers, moment of change)
//   proba cloud-make <folder>      a made-up cloud without a program behind it; cloud-state, cloud-forget
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32.SafeHandles;

// Without it .NET refuses paths that begin with \\?\.
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")]

static class Proba
{
    [StructLayout(LayoutKind.Sequential)]
    struct Io { public IntPtr Status, Information; }
    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct HandleInfo { public uint Attributes; public long Created, Accessed, Written; public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct FindStream { public long Size; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 296)] public string Name; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandle(SafeFileHandle h, out HandleInfo info);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] info, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] info, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] input, int inputSize, byte[] output, int outputSize, out int got, IntPtr overlapped);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr FindFirstStreamW(string name, int level, out FindStream data, int flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool FindNextStreamW(IntPtr find, out FindStream data);
    [DllImport("kernel32.dll")] static extern bool FindClose(IntPtr find);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateHardLinkW(string name, string existing, IntPtr security);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetFileAttributesW(string name, uint attributes);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern uint GetFileAttributesW(string name);
    [DllImport("ntdll.dll")] static extern int NtQueryEaFile(SafeFileHandle h, out Io io, byte[] buffer, int length, bool single, IntPtr list, int listLength, IntPtr index, bool restart);
    [DllImport("ntdll.dll")] static extern int NtSetEaFile(SafeFileHandle h, out Io io, byte[] buffer, int length);
    [DllImport("ntdll.dll")] static extern sbyte RtlSetProcessPlaceholderCompatibilityMode(sbyte mode);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] descriptor, int size, out int needed);

    const uint ReadControl = 0x20000, Backup = 0x02000000, OpenReparse = 0x00200000, SetSparse = 0x900C4, SetCompression = 0x9C040, GetCompression = 0x9003C, Ranges = 0x940CF, ReadUsn = 0x900EB;

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        // Without it Windows says that a cloud file is an ordinary one.
        RtlSetProcessPlaceholderCompatibilityMode(2);
        try
        {
            switch (args[0])
            {
                case "tree": Tree(args[1], int.Parse(args[2])); break;
                case "experiment": Experiment(args[1]); break;
                case "picture": Picture(args[1], args.Length > 2); break;
                case "cloud-make": CloudTree.Make(args[1]); break;
                case "cloud-state": CloudTree.State(args[1]); break;
                case "cloud-forget": CloudTree.Forget(args[1]); break;
                default: return 2;
            }
            return 0;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e);
            return 1;
        }
    }

    // ------------------------------------------------------------ making

    static readonly Random Chance = new Random(20261228);

    static byte[] Bytes(int n)
    {
        byte[] b = new byte[n];
        Chance.NextBytes(b);
        return b;
    }

    static string Long(string path) { return path.StartsWith("\\\\?\\", StringComparison.Ordinal) ? path : "\\\\?\\" + path; }

    public static SafeFileHandle Open(string path, uint access, uint share)
    {
        SafeFileHandle h = CreateFileW(Long(path), access, share, IntPtr.Zero, 3, Backup | OpenReparse, IntPtr.Zero);
        if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
        return h;
    }

    static void Write(string path, byte[] data)
    {
        using (SafeFileHandle h = CreateFileW(Long(path), 0x40000000, 7, IntPtr.Zero, 4, 0, IntPtr.Zero))
        {
            if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
            using (FileStream s = new FileStream(h, FileAccess.Write)) { s.Write(data, 0, data.Length); s.SetLength(data.Length); }
        }
    }

    static void Control(string path, uint code, byte[] input)
    {
        using (SafeFileHandle h = CreateFileW(Long(path), 0xC0000000, 7, IntPtr.Zero, 3, Backup, IntPtr.Zero))
        {
            int got;
            if (h.IsInvalid || !DeviceIoControl(h, code, input, input == null ? 0 : input.Length, null, 0, out got, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
        }
    }

    static void Extra(string path, params string[] pairs)
    {
        List<byte> all = new List<byte>();
        for (int i = 0; i < pairs.Length; i += 2)
        {
            byte[] name = Encoding.ASCII.GetBytes(pairs[i]), value = Encoding.UTF8.GetBytes(pairs[i + 1]);
            int length = 8 + name.Length + 1 + value.Length, step = i + 2 < pairs.Length ? (length + 3) / 4 * 4 : 0;
            all.AddRange(BitConverter.GetBytes(step));
            all.Add(0);
            all.Add((byte)name.Length);
            all.AddRange(BitConverter.GetBytes((ushort)value.Length));
            all.AddRange(name);
            all.Add(0);
            all.AddRange(value);
            while (step > 0 && all.Count % 4 != 0) all.Add(0);
        }
        using (SafeFileHandle h = Open(path, 0x10 | 0x100, 7))
        {
            Io io;
            int status = NtSetEaFile(h, out io, all.ToArray(), all.Count);
            if (status < 0) throw new IOException("NtSetEaFile 0x" + status.ToString("X8"));
        }
    }

    static void Try(string what, Action make)
    {
        try
        {
            make();
            Console.WriteLine("jest: " + what);
        }
        catch (Exception e) { Console.WriteLine("BRAK: " + what + ": " + e.Message); }
    }

    static void Rights(string path, bool folder, bool alone, params FileSystemAccessRule[] rules)
    {
        FileSystemSecurity s = folder ? (FileSystemSecurity)Directory.GetAccessControl(path, AccessControlSections.Access) : File.GetAccessControl(path, AccessControlSections.Access);
        s.SetAccessRuleProtection(alone, false);
        foreach (FileSystemAccessRule r in rules) s.AddAccessRule(r);
        if (folder) Directory.SetAccessControl(path, (DirectorySecurity)s);
        else File.SetAccessControl(path, (FileSecurity)s);
    }

    static void Tree(string top, int megabytes)
    {
        Directory.CreateDirectory(top);
        SecurityIdentifier everyone = new SecurityIdentifier("S-1-1-0"), users = new SecurityIdentifier("S-1-5-32-545"), me = WindowsIdentity.GetCurrent().User;
        foreach (int n in new[] { 0, 1, 700, 4095, 4096, 4097, 65536, 1000003 }) Write(top + "\\plik " + n + ".bin", Bytes(n));
        for (int i = 0; i < Math.Max(1, megabytes / 8); i++) Write(top + "\\duży " + i + ".bin", Bytes(8 * 1024 * 1024 + 5 * i));
        string many = top + "\\Wiele małych";
        Directory.CreateDirectory(many);
        for (int i = 0; i < 300; i++) Write(many + "\\nr " + i + ".txt", Encoding.UTF8.GetBytes("Zażółć gęślą jaźń " + i));

        Try("puste foldery", delegate { Directory.CreateDirectory(top + "\\Pusty\\W środku\\Jeszcze głębiej"); });
        Try("strumienie", delegate
        {
            Write(top + "\\ze strumieniem.txt", Bytes(100));
            Write(top + "\\ze strumieniem.txt:Zone.Identifier", Encoding.ASCII.GetBytes("[ZoneTransfer]\r\nZoneId=3\r\n"));
            Write(top + "\\ze strumieniem.txt:duży strumień", Bytes(5000001));
            Write(top + "\\ze strumieniem.txt:pusty", new byte[0]);
            Write(top + "\\Wiele małych:strumień folderu", Bytes(70000));
        });
        Try("strumień na samym folderze", delegate { Write(top + ":na wierzchu", Bytes(3000)); });
        Try("plik rzadki", delegate
        {
            string f = top + "\\rzadki.bin";
            Write(f, new byte[0]);
            Control(f, SetSparse, null);
            using (FileStream s = new FileStream(f, FileMode.Open, FileAccess.ReadWrite))
            {
                s.SetLength(200L << 20);
                foreach (long at in new[] { 0L, 10L << 20, 199L << 20 }) { s.Position = at; s.Write(Bytes(100000), 0, 100000); }
            }
            Write(top + "\\rzadki strumień.txt", Bytes(10));
            Write(top + "\\rzadki strumień.txt:dziury", new byte[0]);
            Control(top + "\\rzadki strumień.txt:dziury", SetSparse, null);
            using (SafeFileHandle h = Open(top + "\\rzadki strumień.txt:dziury", 0x40000000, 7))
                if (!SetFileInformationByHandle(h, 6, BitConverter.GetBytes(50L << 20), 8)) throw new Win32Exception(Marshal.GetLastWin32Error());
        });
        Try("kompresja", delegate
        {
            string f = top + "\\Skompresowany";
            Directory.CreateDirectory(f);
            Control(f, SetCompression, new byte[] { 1, 0 });
            Write(f + "\\tekst.txt", Encoding.UTF8.GetBytes(new StringBuilder().Insert(0, "To samo zdanie wiele razy. ", 100000).ToString()));
            Write(f + "\\zwykły.bin", Bytes(50000));
            Control(f + "\\zwykły.bin", SetCompression, new byte[] { 0, 0 });
            Write(top + "\\skompresowany.txt", Encoding.UTF8.GetBytes(new StringBuilder().Insert(0, "abc ", 400000).ToString()));
            Control(top + "\\skompresowany.txt", SetCompression, new byte[] { 1, 0 });
        });
        Try("twarde dowiązania", delegate
        {
            Write(top + "\\nazwa A.bin", Bytes(123456));
            foreach (string n in new[] { top + "\\nazwa B.bin", many + "\\nazwa C.bin" }) if (!CreateHardLinkW(n, top + "\\nazwa A.bin", IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
        });
        Try("długa ścieżka", delegate
        {
            string f = Long(top + "\\Długa");
            for (int i = 0; i < 8; i++) { f += "\\" + i + new string('d', 200); Directory.CreateDirectory(f); Write(f + "\\plik.bin", Bytes(5000 + i)); }
        });
        Try("nietypowe nazwy", delegate
        {
            foreach (string n in new[] { "CON", "kropka na końcu.", "spacja na końcu ", "rodzina \ud83d\udc68\u200d\ud83d\udc69", new string('n', 255), "~RegulatedSpace cudzy.tmp" }) Write(top + "\\" + n, Bytes(900));
        });
        Try("wielkość liter", delegate
        {
            string f = top + "\\Wielkość liter";
            Directory.CreateDirectory(f);
            using (SafeFileHandle h = Open(f, 0x100, 7)) if (!SetFileInformationByHandle(h, 23, new byte[] { 1, 0, 0, 0 }, 4)) throw new Win32Exception(Marshal.GetLastWin32Error());
            Write(f + "\\plik.txt", Bytes(10));
            Write(f + "\\PLIK.txt", Bytes(20));
        });
        Try("atrybuty rozszerzone", delegate
        {
            Write(top + "\\z atrybutami.txt", Bytes(50));
            Extra(top + "\\z atrybutami.txt", "RS.TEST", "wartość", "RS.DRUGI", "x");
            Extra(many, "RS.FOLDER", "folder");
        });
        Try("uprawnienia", delegate
        {
            Write(top + "\\dla wszystkich.txt", Bytes(5));
            Rights(top + "\\dla wszystkich.txt", false, false, new FileSystemAccessRule(everyone, FileSystemRights.Modify, AccessControlType.Allow));
            string f = top + "\\Tylko odczyt";
            Directory.CreateDirectory(f);
            Write(f + "\\w środku.txt", Bytes(5));
            Directory.CreateDirectory(f + "\\głębiej");
            Write(f + "\\głębiej\\plik.txt", Bytes(6));
            Write(top + "\\z odmową.txt", Bytes(7));
            Rights(top + "\\z odmową.txt", false, false, new FileSystemAccessRule(new SecurityIdentifier("S-1-5-32-546"), FileSystemRights.Write, AccessControlType.Deny), new FileSystemAccessRule(me, FileSystemRights.FullControl, AccessControlType.Allow));
        });
        Try("atrybuty", delegate
        {
            uint[] kinds = { 1, 2, 4, 1 | 2 | 4 | 0x20, 0x100, 0x2000, 0x80 };
            foreach (uint a in kinds)
            {
                Write(top + "\\atrybuty " + a + ".txt", Bytes(30));
                if (!SetFileAttributesW(top + "\\atrybuty " + a + ".txt", a)) throw new Win32Exception(Marshal.GetLastWin32Error());
            }
            Directory.CreateDirectory(top + "\\Ukryty folder");
            SetFileAttributesW(top + "\\Ukryty folder", 1 | 2 | 0x2000);
        });
        Dates(top);
        Try("folder bez prawa zapisu", delegate
        {
            // No right to write or delete for anybody, the account that moves included: the copy has to end the same. After the
            // dates, which could not be set any more.
            Rights(top + "\\Tylko odczyt", true, true, new FileSystemAccessRule(everyone, FileSystemRights.ReadAndExecute, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        });
    }

    /// <summary>Dates of long ago for everything, the deepest first: a file made later would change that of its folder.</summary>
    static void Dates(string top)
    {
        List<string> all = new List<string>();
        Walk(top, delegate(string p) { all.Add(p); });
        all.Reverse();
        foreach (string p in all)
        {
            long day = 864000000000L, start = new DateTime(2015, 3, 1, 0, 0, 0, DateTimeKind.Utc).ToFileTimeUtc();
            byte[] b = new byte[40];
            // Down to the 100 ns that NTFS keeps.
            for (int i = 0; i < 3; i++) BitConverter.GetBytes(start + (i + 1) * 300 * day + Chance.Next(100000000)).CopyTo(b, 8 * i);
            using (SafeFileHandle h = Open(p, 0x100, 7)) if (!SetFileInformationByHandle(h, 0, b, 40)) throw new Win32Exception(Marshal.GetLastWin32Error(), p);
        }
    }

    [StructLayout(LayoutKind.Sequential)] struct Sa { public int Length; public IntPtr Sd; public int Inherit; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "CreateFileW")] static extern SafeFileHandle CreateWith(string name, uint access, uint share, ref Sa security, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateDirectoryW(string name, ref Sa security);
    [DllImport("ntdll.dll")] static extern int NtSetInformationFile(SafeFileHandle h, out Io io, byte[] info, int length, int what);

    static string Sddl(string path)
    {
        using (SafeFileHandle h = Open(path, ReadControl, 7))
        {
            int needed;
            GetKernelObjectSecurity(h, 7, null, 0, out needed);
            byte[] sd = new byte[needed];
            GetKernelObjectSecurity(h, 7, sd, needed, out needed);
            return new RawSecurityDescriptor(sd, 0).GetSddlForm(AccessControlSections.Access | AccessControlSections.Owner);
        }
    }

    static int LinkTo(SafeFileHandle file, SafeFileHandle folder, string name)
    {
        byte[] n = Encoding.Unicode.GetBytes(name), info = new byte[20 + n.Length + 8];
        if (folder != null) BitConverter.GetBytes(folder.DangerousGetHandle().ToInt64()).CopyTo(info, 8);
        BitConverter.GetBytes(n.Length).CopyTo(info, 16);
        n.CopyTo(info, 20);
        Io io;
        return NtSetInformationFile(file, out io, info, info.Length, 11);
    }

    static void Experiment(string top)
    {
        string me = WindowsIdentity.GetCurrent().User.Value;
        RawAcl acl = new RawAcl(2, 1);
        acl.InsertAce(0, new CommonAce(AceFlags.None, AceQualifier.AccessAllowed, 0x1F01FF, new SecurityIdentifier(me), false, null));
        RawSecurityDescriptor sd = new RawSecurityDescriptor(ControlFlags.SelfRelative | ControlFlags.DiscretionaryAclPresent, null, null, null, acl);
        byte[] b = new byte[sd.BinaryLength];
        sd.GetBinaryForm(b, 0);
        Sa sa = new Sa();
        sa.Length = Marshal.SizeOf(typeof(Sa));
        sa.Sd = Marshal.AllocHGlobal(b.Length);
        Marshal.Copy(b, 0, sa.Sd, b.Length);
        Console.WriteLine("ja " + me + " podane " + sd.GetSddlForm(AccessControlSections.Access));
        Console.WriteLine("folder z podanym opisem: " + CreateDirectoryW(top, ref sa) + " " + Sddl(top));
        using (SafeFileHandle h = CreateWith(top + "\\z opisem.txt", 0xC0010100, 7, ref sa, 1, 0, IntPtr.Zero)) Console.WriteLine("plik z podanym opisem: " + h.IsInvalid + " " + Sddl(top + "\\z opisem.txt"));
        File.WriteAllText(top + "\\bez opisu.txt", "x");
        Console.WriteLine("plik bez opisu: " + Sddl(top + "\\bez opisu.txt"));
        Directory.CreateDirectory(top + "-zwykły");
        File.WriteAllText(top + "-zwykły\\plik.txt", "x");
        Console.WriteLine("zwykły folder: " + Sddl(top + "-zwykły") + " plik " + Sddl(top + "-zwykły\\plik.txt"));
        foreach (string folder in new[] { top, top + "-zwykły" })
        {
            string file = folder == top ? top + "\\z opisem.txt" : top + "-zwykły\\plik.txt";
            foreach (uint fileAccess in new[] { 0x100u, 0x1F01FFu })
                foreach (uint folderAccess in new[] { 0x80u, 0x20u, 0x3u, 0x1F01FFu })
                    using (SafeFileHandle f = Open(file, fileAccess, 7))
                    using (SafeFileHandle d = Open(folder, folderAccess, 7))
                        Console.WriteLine(folder + " plik " + fileAccess.ToString("x") + " folder " + folderAccess.ToString("x") + ": uchwyt 0x" + LinkTo(f, d, "l" + fileAccess.ToString("x") + "-" + folderAccess.ToString("x")).ToString("X8") + ", pełna nazwa 0x" + LinkTo(f, null, "\\??\\" + folder + "\\p" + fileAccess.ToString("x") + "-" + folderAccess.ToString("x")).ToString("X8"));
            Console.WriteLine(folder + " CreateHardLink: " + CreateHardLinkW(folder + "\\zwykły link", file, IntPtr.Zero) + " " + Marshal.GetLastWin32Error());
        }
    }

    // ------------------------------------------------------------ describing

    static void Walk(string path, Action<string> visit)
    {
        visit(path);
        uint a = GetFileAttributesW(Long(path));
        if (a == uint.MaxValue) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
        if ((a & 0x10) == 0 || (a & 0x400) != 0) return;
        List<string> inside = new List<string>(Directory.GetFileSystemEntries(Long(path)));
        inside.Sort(StringComparer.Ordinal);
        foreach (string p in inside) Walk(p, visit);
    }

    /// <summary>Reading leaves the date of the last opening alone: the test looks at the original twice.</summary>
    static SafeFileHandle Quiet(string path, uint access)
    {
        SafeFileHandle h = CreateFileW(Long(path), access | 0x100, 7, IntPtr.Zero, 3, Backup | OpenReparse, IntPtr.Zero);
        if (h.IsInvalid) return Open(path, access, 7);
        byte[] b = new byte[40];
        BitConverter.GetBytes(-1L).CopyTo(b, 8);
        SetFileInformationByHandle(h, 0, b, 40);
        return h;
    }

    static string Hex(byte[] b, int n)
    {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < n; i++) s.Append(b[i].ToString("x2"));
        return s.ToString();
    }

    static List<string> Streams(string path)
    {
        List<string> names = new List<string>();
        FindStream d;
        IntPtr find = FindFirstStreamW(Long(path), 0, out d, 0);
        if (find == new IntPtr(-1)) return names;
        do { if (d.Name.EndsWith(":$DATA")) names.Add(d.Name.Substring(0, d.Name.Length - 6)); } while (FindNextStreamW(find, out d));
        FindClose(find);
        names.Sort(StringComparer.Ordinal);
        return names;
    }

    static void Picture(string top, bool exact)
    {
        Dictionary<ulong, int> numbers = new Dictionary<ulong, int>();
        StringBuilder all = new StringBuilder();
        int root = Long(top).Length;
        Walk(Long(top), delegate(string path)
        {
            StringBuilder s = new StringBuilder(path.Length == root ? "." : path.Substring(root));
            HandleInfo i;
            byte[] basic = new byte[40];
            using (SafeFileHandle h = Quiet(path, 0x80 | 8 | ReadControl))
            {
                if (!GetFileInformationByHandle(h, out i) || !GetFileInformationByHandleEx(h, 0, basic, 40)) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
                s.Append(" | atr ").Append((i.Attributes & ~0x80u).ToString("x")).Append(" | utw ").Append(i.Created).Append(" | zm ").Append(i.Written).Append(" | otw ").Append(i.Accessed);
                ulong id = (ulong)i.IndexHigh << 32 | i.IndexLow;
                if ((i.Attributes & 0x10) == 0)
                {
                    int n;
                    if (!numbers.TryGetValue(id, out n)) numbers[id] = n = numbers.Count;
                    s.Append(" | plik nr ").Append(n);
                }
                else
                {
                    byte[] letters = new byte[4];
                    if (GetFileInformationByHandleEx(h, 23, letters, 4) && letters[0] != 0) s.Append(" | rozróżnia wielkość liter");
                }
                Io io;
                byte[] ea = new byte[65536];
                int status = NtQueryEaFile(h, out io, ea, ea.Length, false, IntPtr.Zero, 0, IntPtr.Zero, true);
                if (status >= 0) s.Append(" | ea ").Append(Hex(ea, io.Information.ToInt32()));
                int needed;
                GetKernelObjectSecurity(h, 4, null, 0, out needed);
                byte[] sd = new byte[needed];
                if (!GetKernelObjectSecurity(h, 4, sd, needed, out needed)) throw new Win32Exception(Marshal.GetLastWin32Error(), path);
                RawSecurityDescriptor r = new RawSecurityDescriptor(sd, 0);
                s.Append(" | prawa ").Append((r.ControlFlags & ControlFlags.DiscretionaryAclProtected) != 0 ? "P" : "");
                if (r.DiscretionaryAcl == null) s.Append("brak listy");
                else foreach (GenericAce ace in r.DiscretionaryAcl)
                    if (exact || (ace.AceFlags & AceFlags.Inherited) == 0) { byte[] one = new byte[ace.BinaryLength]; ace.GetBinaryForm(one, 0); s.Append(Hex(one, one.Length)).Append(','); }
                if (exact)
                {
                    byte[] usn = new byte[1024];
                    int got;
                    s.Append(" | rekord ").Append(id).Append(" | nazw ").Append(i.Links).Append(" | zm.rekordu ").Append(BitConverter.ToInt64(basic, 24));
                    if (DeviceIoControl(h, ReadUsn, null, 0, usn, usn.Length, out got, IntPtr.Zero)) s.Append(" | usn ").Append(BitConverter.ToInt64(usn, 24));
                }
            }
            foreach (string name in Streams(path)) Stream(path, name, s);
            all.Append(s).Append('\n');
        });
        Console.Write(all.ToString());
    }

    static void Stream(string path, string name, StringBuilder s)
    {
        using (SafeFileHandle h = Quiet(path + (name == ":" ? "" : name), 0x80000000))
        {
            byte[] kind = new byte[2], tag = new byte[8];
            int got;
            bool packed = DeviceIoControl(h, GetCompression, null, 0, kind, 2, out got, IntPtr.Zero) && kind[0] != 0;
            GetFileInformationByHandleEx(h, 9, tag, 8);
            bool sparse = (BitConverter.ToUInt32(tag, 0) & 0x200) != 0;
            s.Append(" | strumień ").Append(name).Append(packed ? " skompresowany" : "").Append(sparse ? " rzadki" : "");
            using (FileStream f = new FileStream(h, FileAccess.Read))
            {
                s.Append(' ').Append(f.Length);
                if (sparse)
                {
                    byte[] ask = new byte[16], ranges = new byte[4096];
                    BitConverter.GetBytes(f.Length).CopyTo(ask, 8);
                    if (DeviceIoControl(h, Ranges, ask, 16, ranges, ranges.Length, out got, IntPtr.Zero))
                        for (int at = 0; at < got; at += 16) s.Append(" [").Append(BitConverter.ToInt64(ranges, at)).Append('+').Append(BitConverter.ToInt64(ranges, at + 8)).Append(']');
                }
                using (SHA256 sha = SHA256.Create()) s.Append(' ').Append(Hex(sha.ComputeHash(f), 12));
            }
        }
    }
}

/// <summary>A folder Windows takes for that of a cloud, as tests/windows/chmura.ps1 makes one, with a file of every kind.</summary>
static class CloudTree
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Registration { public uint Size; public string Name, Version; public IntPtr RootIdentity; public uint RootIdentityLength; public IntPtr FileIdentity; public uint FileIdentityLength; public Guid Id; }
    [StructLayout(LayoutKind.Sequential)]
    struct Policies { public uint Size; public ushort Hydration, HydrationModifier, Population, PopulationModifier; public uint InSync, HardLink, Management; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Placeholder { public string Name; public long Created, Accessed, Written, Changed; public uint Attributes, Padding; public long FileSize; public IntPtr Identity; public uint IdentityLength, Flags; public int Result; public long Usn; }

    [DllImport("cldapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CfRegisterSyncRoot(string path, ref Registration r, ref Policies p, uint flags);
    [DllImport("cldapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CfUnregisterSyncRoot(string path);
    [DllImport("cldapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CfCreatePlaceholders(string folder, [In, Out] Placeholder[] all, uint count, uint flags, out uint done);
    [DllImport("cldapi.dll", PreserveSig = false)] static extern void CfConvertToPlaceholder(SafeFileHandle h, IntPtr identity, uint identityLength, uint flags, IntPtr usn, IntPtr overlapped);
    [DllImport("cldapi.dll", PreserveSig = false)] static extern void CfSetPinState(SafeFileHandle h, int state, int flags, IntPtr overlapped);
    [DllImport("cldapi.dll")] static extern uint CfGetPlaceholderStateFromAttributeTag(uint attributes, uint tag);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] info, int size);

    const uint InSync = 1;

    static void Convert(string path, uint flags)
    {
        IntPtr id = Marshal.StringToHGlobalUni("1");
        using (SafeFileHandle h = Proba.Open(path, 0x80000000 | 2 | 0x100, 7)) CfConvertToPlaceholder(h, id, 4, flags, IntPtr.Zero, IntPtr.Zero);
    }

    static void Pin(string path)
    {
        using (SafeFileHandle h = Proba.Open(path, 0x80000000 | 0x100, 7)) CfSetPinState(h, 1, 0, IntPtr.Zero);
    }

    public static void Make(string folder)
    {
        Directory.CreateDirectory(folder + "\\Folder\\Głębiej");
        Registration r = new Registration();
        r.Name = "RegulatedSpace test";
        r.Version = "1";
        r.Id = new Guid("6f0f3c5a-5f0e-4a70-9a1e-3d1c0e6d2a12");
        r.Size = (uint)Marshal.SizeOf(typeof(Registration));
        Policies p = new Policies();
        p.Hydration = 2;
        p.Population = 3;
        p.Size = (uint)Marshal.SizeOf(typeof(Policies));
        CfRegisterSyncRoot(folder, ref r, ref p, 0);
        byte[] data = new byte[300000];
        new Random(5).NextBytes(data);
        foreach (string f in new[] { "zsynchronizowany.bin", "niezsynchronizowany.bin", "nowy.bin", "przypięty.bin", "Folder\\zsynchronizowany.bin", "Folder\\nowy.bin", "Folder\\Głębiej\\przypięty.bin", "Folder\\Głębiej\\niezsynchronizowany.bin" }) File.WriteAllBytes(folder + "\\" + f, data);
        foreach (string f in new[] { "Folder\\Głębiej", "Folder", "zsynchronizowany.bin", "przypięty.bin", "Folder\\zsynchronizowany.bin", "Folder\\Głębiej\\przypięty.bin" }) Convert(folder + "\\" + f, InSync);
        foreach (string f in new[] { "niezsynchronizowany.bin", "Folder\\Głębiej\\niezsynchronizowany.bin" }) Convert(folder + "\\" + f, 0);
        foreach (string f in new[] { "przypięty.bin", "Folder\\Głębiej", "Folder\\Głębiej\\przypięty.bin" }) Pin(folder + "\\" + f);
        long now = DateTime.UtcNow.ToFileTimeUtc();
        foreach (string f in new[] { folder, folder + "\\Folder" })
        {
            Placeholder one = new Placeholder();
            one.Name = "tylko w chmurze.bin";
            one.Created = one.Accessed = one.Written = one.Changed = now;
            one.Attributes = 0x80;
            one.FileSize = 100L << 20;
            one.Identity = Marshal.StringToHGlobalUni("1");
            one.IdentityLength = 4;
            // Marked as the same as in the cloud.
            one.Flags = 2;
            Placeholder[] all = { one };
            uint done;
            CfCreatePlaceholders(f, all, 1, 0, out done);
            if (all[0].Result < 0) Marshal.ThrowExceptionForHR(all[0].Result);
        }
    }

    /// <summary>„path | state | here (bytes on the disk) | pinned/unpinned/-” without reading any content.</summary>
    public static void State(string folder)
    {
        List<string> all = new List<string>(Directory.GetFileSystemEntries(folder, "*", SearchOption.AllDirectories));
        all.Sort(StringComparer.Ordinal);
        foreach (string f in all)
        {
            using (SafeFileHandle h = Proba.Open(f, 0x80, 7))
            {
                byte[] tag = new byte[8], standard = new byte[24];
                if (!GetFileInformationByHandleEx(h, 9, tag, 8) || !GetFileInformationByHandleEx(h, 1, standard, 24)) throw new Win32Exception(Marshal.GetLastWin32Error(), f);
                uint a = BitConverter.ToUInt32(tag, 0);
                Console.WriteLine(f.Substring(folder.Length + 1) + "|" + CfGetPlaceholderStateFromAttributeTag(a, BitConverter.ToUInt32(tag, 4)) + "|" + BitConverter.ToInt64(standard, 0) + "|" + ((a & 0x80000) != 0 ? "pinned" : (a & 0x100000) != 0 ? "unpinned" : "-") + "|" + ((a & 0x400000) != 0 ? "recall" : "-"));
            }
        }
    }

    public static void Forget(string folder) { CfUnregisterSyncRoot(folder); }
}
