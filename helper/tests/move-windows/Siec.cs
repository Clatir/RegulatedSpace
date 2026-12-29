// What Windows really does with a shared folder, asked with the calls of the mover. For CI machines only.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace;
using RegulatedSpace.Files;

[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")]

static class Siec
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool GetVolumeInformationByHandleW(SafeFileHandle h, StringBuilder label, int n, out uint serial, out uint max, out uint flags, StringBuilder fs, int m);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool CancelSynchronousIo(IntPtr thread);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentThread();
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool DuplicateHandle(IntPtr a, IntPtr h, IntPtr b, out IntPtr to, uint access, bool inherit, uint options);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool WriteFile(SafeFileHandle file, byte[] buffer, int count, out int written, IntPtr at);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool ReadFile(SafeFileHandle file, IntPtr buffer, int count, out int read, IntPtr at);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetFilePointerEx(SafeFileHandle file, long to, IntPtr now, int from);
    [DllImport("ntdll.dll")] static extern int NtSetInformationFile(SafeFileHandle file, out Io io, byte[] info, int length, int infoClass);
    [StructLayout(LayoutKind.Sequential)] struct Io { public IntPtr Status, Information; }

    const uint All = 1 | 2 | 4 | 8 | 0x10 | 0x80 | 0x100 | 0x20000 | 0x10000;
    const uint Opts = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT;

    static void Say(string what, Func<object> f)
    {
        Stopwatch w = Stopwatch.StartNew();
        string r;
        try { r = Convert.ToString(f()); }
        catch (Win32Exception e) { r = "BŁĄD " + e.NativeErrorCode + ": " + e.Message; }
        catch (Exception e) { r = "BŁĄD " + e.GetType().Name + ": " + e.Message; }
        Console.WriteLine(what + " → " + r + (w.ElapsedMilliseconds > 300 ? "   [" + w.ElapsedMilliseconds + " ms]" : ""));
    }

    static SafeFileHandle Nt(SafeFileHandle root, string name, uint access, uint disposition, uint options)
    {
        SafeFileHandle h;
        int s = NtFile.Open(root, name, access, disposition, options, 7, null, out h);
        if (s < 0) throw new Exception("0x" + s.ToString("X8") + " " + NtFile.Error(s, "").NativeErrorCode);
        return h;
    }

    static string St(int s) { return "0x" + s.ToString("X8") + (s < 0 ? " (" + NtFile.Error(s, "").NativeErrorCode + ")" : ""); }

    static SafeFileHandle Root(string path)
    {
        SafeFileHandle h = Native.CreateFile(path, 1 | 0x80 | 0x20000, 7, IntPtr.Zero, 3, Native.FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero);
        if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
        return h;
    }

    static string Final(SafeFileHandle h, uint flags)
    {
        StringBuilder sb = new StringBuilder(1000);
        uint n = Native.GetFinalPathNameByHandle(h, sb, 1000, flags);
        return n == 0 ? "błąd " + Marshal.GetLastWin32Error() : sb.ToString();
    }

    static string Facts(SafeFileHandle h)
    {
        ItemFacts f = FileApi.Facts(h);
        return "nr " + f.Reference.ToString("x") + " atr " + f.Attributes.ToString("x") + " utw " + f.Created + " otw " + f.Accessed + " zm " + f.Written + " rek " + f.Changed + " usn " + f.Usn + " nazw " + f.Links;
    }

    static int Set(SafeFileHandle h, SafeFileHandle root, string name, int what, int flags)
    {
        byte[] n = Encoding.Unicode.GetBytes(name), b = new byte[20 + n.Length + 8];
        BitConverter.GetBytes(flags).CopyTo(b, 0);
        if (root != null) BitConverter.GetBytes(root.DangerousGetHandle().ToInt64()).CopyTo(b, 8);
        BitConverter.GetBytes(n.Length).CopyTo(b, 16);
        n.CopyTo(b, 20);
        Io io;
        return NtSetInformationFile(h, out io, b, b.Length, what);
    }

    static void Put(SafeFileHandle h, int n)
    {
        int put;
        if (!WriteFile(h, new byte[n], n, out put, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
    }

    static object Get(SafeFileHandle h, long at)
    {
        IntPtr p = Native.VirtualAlloc(IntPtr.Zero, new UIntPtr(65536), 0x3000, 4);
        int got;
        SetFilePointerEx(h, at, IntPtr.Zero, 0);
        if (!ReadFile(h, p, 65536, out got, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
        return got + " bajtów";
    }

    /// <summary>`root`: „N:\” or „\\server\share\”; `unc`: „\\server\share”; `local`: the folder behind it.</summary>
    static void Look(string root, string unc, string local)
    {
        string exact = root.StartsWith("\\\\") ? "\\\\?\\UNC\\" + root.Substring(2) : "\\\\?\\" + root;
        SafeFileHandle top = null, dir = null, file = null, copy = null;
        Say("korzeń", delegate { top = Root(exact); return Final(top, 0) + " | " + Final(top, 2) + " | " + Final(top, 8); });
        Say("dysk", delegate
        {
            StringBuilder l = new StringBuilder(261), fs = new StringBuilder(261);
            uint serial, max, flags;
            if (!GetVolumeInformationByHandleW(top, l, 261, out serial, out max, out flags, fs, 261)) throw new Win32Exception(Marshal.GetLastWin32Error());
            return fs + " „" + l + "” numer " + serial.ToString("x8") + " nazwa do " + max + " flagi " + flags.ToString("x");
        });
        Say("numer korzenia", delegate { return Facts(top); });
        Say("numer korzenia lokalnie", delegate { using (SafeFileHandle h = Root("\\\\?\\" + local)) return Facts(h); });
        Say("FileIdInfo", delegate { byte[] id = new byte[24]; if (!Native.GetFileInformationByHandleEx(top, 18, id, 24)) throw new Win32Exception(Marshal.GetLastWin32Error()); return BitConverter.ToString(id); });
        Say("folder względem uchwytu", delegate { dir = Nt(top, "folder", All, NtFile.FILE_CREATE, NtFile.FILE_DIRECTORY_FILE); return Facts(dir); });
        Say("plik względem uchwytu", delegate { file = Nt(dir, "plik.txt", All, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE); Put(file, 5000); return Facts(file); });
        Say("ten sam plik pustą nazwą", delegate { using (SafeFileHandle h = Nt(file, "", 0x80, 1, Opts)) return Facts(h); });
        Say("plik lokalnie", delegate { using (SafeFileHandle h = Root("\\\\?\\" + local + "\\folder\\plik.txt")) return Facts(h); });
        Say("strumień względem uchwytu", delegate { using (SafeFileHandle h = Nt(file, ":dodatek:$DATA", 0x183, 2, 0)) Put(h, 700); return string.Join(", ", FileApi.Streams(file, 4096).ConvertAll(delegate(DataFacts d) { return d.Name + "=" + d.Size + "/" + d.Alloc; }).ToArray()); });
        Say("strumień folderu", delegate { using (SafeFileHandle h = Nt(dir, ":nafolderze:$DATA", 0x183, 2, 0)) Put(h, 70); return FileApi.Streams(dir, 4096).Count; });
        Say("strumienie folderu bez strumieni", delegate { return FileApi.Streams(top, 4096).Count; });
        Say("daty co do 100 ns", delegate { FileApi.SetBasic(file, 130000000001234567, 130000000001234568, 130000000001234569, 0x20 | 2 | 4 | 1 | 0x2000); return Facts(file); });
        Say("daty z nowego uchwytu", delegate { using (SafeFileHandle h = Nt(dir, "plik.txt", 0x80, 1, Opts)) return Facts(h); });
        Say("daty lokalnie", delegate { using (SafeFileHandle h = Root("\\\\?\\" + local + "\\folder\\plik.txt")) return Facts(h); });
        Say("bez śladu otwarcia", delegate { using (SafeFileHandle h = Nt(dir, "plik.txt", 0x181, 1, Opts)) { FileApi.SetBasic(h, 0, -1, 0, 0); Get(h, 0); } using (SafeFileHandle h = Nt(dir, "plik.txt", 0x80, 1, Opts)) return Facts(h); });
        Say("bez pamięci podręcznej", delegate { using (SafeFileHandle h = Nt(file, "", 0x181, 1, FileApi.FILE_NO_INTERMEDIATE_BUFFERING)) return Get(h, 0) + ", " + Get(h, 4096); });
        Say("atrybuty rozszerzone brak", delegate { return FileApi.Extra(file) == null; });
        Say("atrybuty rozszerzone zapis", delegate { byte[] ea = new byte[8 + 4 + 1 + 3]; ea[5] = 4; ea[6] = 3; Encoding.ASCII.GetBytes("RS.T").CopyTo(ea, 8); ea[13] = 7; FileApi.SetExtra(file, ea); return FileApi.Extra(file).Length; });
        Say("wielkość liter", delegate { using (SafeFileHandle h = Nt(top, "litery", All, 2, 1)) { FileApi.SetLetterCase(h); return FileApi.LetterCase(h); } });
        Say("kompresja", delegate { FileApi.SetCompressed(file, true); return FileApi.Compressed(file) + " " + Facts(file); });
        Say("rzadki", delegate { using (SafeFileHandle h = Nt(dir, "rzadki.bin", All, 2, 0x40)) { FileApi.SetSparse(h); FileApi.SetEnd(h, 10 << 20); Put(h, 10); return FileApi.Allocated(h, 10 << 20).Count + " " + Facts(h); } });
        Say("prawa", delegate { return FileApi.OnlyOwnRights(file) + " " + (FileApi.OwnRights(file) == null) + " " + string.Join(",", FileApi.Readers(file, false).ToArray()); });
        Say("miejsce", delegate { ulong a, t, f; if (!Native.GetDiskFreeSpaceEx(root, out a, out t, out f)) throw new Win32Exception(Marshal.GetLastWin32Error()); return a + " z " + t; });
        Say("miejsce folderu", delegate { ulong a, t, f; if (!Native.GetDiskFreeSpaceEx(exact + "folder\\", out a, out t, out f)) throw new Win32Exception(Marshal.GetLastWin32Error()); return a + " z " + t; });
        Say("klaster", delegate { uint a, b, c, d; if (!Native.GetDiskFreeSpace(root, out a, out b, out c, out d)) throw new Win32Exception(Marshal.GetLastWin32Error()); return a * b; });
        Say("po numerze", delegate { using (SafeFileHandle h = PathById(top, FileApi.Facts(file).Reference)) return Facts(h) + Final(h, 0); });

        Say("nazwa prosta", delegate { return St(NtFile.Rename(file, "nowa1.txt")) + " " + File.Exists(local + "\\folder\\nowa1.txt"); });
        Say("nazwa z uchwytem folderu", delegate { return St(NtFile.Move(file, dir, "nowa2.txt")) + " " + File.Exists(local + "\\folder\\nowa2.txt"); });
        Say("nazwa pełna UNC", delegate { return St(NtFile.Rename(file, "\\??\\UNC\\" + unc.Substring(2) + "\\folder\\nowa3.txt")) + " " + File.Exists(local + "\\folder\\nowa3.txt"); });
        Say("nazwa pełna litera", delegate { return St(NtFile.Rename(file, "\\??\\" + root + "folder\\nowa4.txt")) + " " + File.Exists(local + "\\folder\\nowa4.txt"); });
        Say("nazwa zajęta", delegate { File.WriteAllText(local + "\\folder\\zajęta.txt", "x"); return St(NtFile.Rename(file, "zajęta.txt")) + " " + St(NtFile.Rename(file, "\\??\\UNC\\" + unc.Substring(2) + "\\folder\\zajęta.txt")) + " " + File.ReadAllText(local + "\\folder\\zajęta.txt"); });
        Say("nazwa folderu prosta", delegate { return St(NtFile.Rename(dir, "folder2")) + " " + Directory.Exists(local + "\\folder2"); });
        Say("nazwa folderu z otwartym plikiem w środku i po", delegate { if (file != null) file.Dispose(); int s = NtFile.Rename(dir, "folder3"); string r = St(s) + " " + Directory.Exists(local + "\\folder3"); int back = NtFile.Rename(dir, "folder"); return r + " " + St(back); });
        string name = File.Exists(local + "\\folder\\nowa4.txt") ? "nowa4.txt" : File.Exists(local + "\\folder\\nowa3.txt") ? "nowa3.txt" : Path.GetFileName(Directory.GetFiles(local + "\\folder")[0]);
        file = null;
        Say("bez tylko do odczytu", delegate { using (SafeFileHandle h = Nt(dir, name, 0x180, 1, Opts)) FileApi.SetBasic(h, 0, 0, 0, 0x80); return "ok"; });
        Say("ponownie " + name, delegate { file = Nt(dir, name, All, 1, Opts); return Facts(file); });
        Say("rozmiar atrybutów rozszerzonych", delegate { return EaSize(file); });
        Say("zapis atrybutów rozszerzonych lokalnie", delegate { using (SafeFileHandle h = Native.CreateFile("\\\\?\\" + local + "\\folder\\" + name, 0x18, 7, IntPtr.Zero, 3, Native.FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero)) { FileApi.SetExtra(h, Ea()); return FileApi.Extra(h).Length + " " + EaSize(h); } });
        Say("rozmiar atrybutów rozszerzonych po", delegate { return EaSize(file); });
        foreach (int size in new[] { 512, 4096, 65535, 65536, 71680 })
            foreach (bool single in new[] { false, true })
            {
                int n = size;
                bool one = single;
                Say("odczyt atrybutów rozszerzonych " + n + " " + one, delegate { byte[] b = new byte[n]; Io io; return St(NtQueryEaFile(file, out io, b, n, one, IntPtr.Zero, 0, IntPtr.Zero, true)) + " " + BitConverter.ToString(b, 0, 20); });
            }
        Say("zapis atrybutów rozszerzonych zdalnie", delegate { FileApi.SetExtra(file, Ea()); return EaSize(file); });
        Say("miejsce z uchwytu", delegate { byte[] b = new byte[32]; Io io; string t = St(NtQueryVolumeInformationFile(dir, out io, b, 32, 7)); return t + " " + BitConverter.ToInt64(b, 0) + " " + BitConverter.ToInt64(b, 8) + " " + BitConverter.ToInt32(b, 24) + "×" + BitConverter.ToInt32(b, 28); });
        Say("opróżnienie folderu", delegate { FileApi.Flush(dir); return "ok"; });
        Say("dowiązanie z uchwytem", delegate { return St(Set(file, dir, "druga1.txt", 11, 0)) + " " + File.Exists(local + "\\folder\\druga1.txt"); });
        Say("dowiązanie pełne", delegate { return St(Set(file, null, "\\??\\UNC\\" + unc.Substring(2) + "\\folder\\druga2.txt", 11, 0)) + " " + File.Exists(local + "\\folder\\druga2.txt"); });
        Say("dowiązanie proste", delegate { return St(Set(file, null, "druga3.txt", 11, 0)) + " " + File.Exists(local + "\\folder\\druga3.txt") + " " + Facts(file); });
        Say("dowiązanie zajęte", delegate { return St(Set(file, null, "\\??\\UNC\\" + unc.Substring(2) + "\\folder\\zajęta.txt", 11, 0)); });

        Say("usunięcie nowym sposobem", delegate { using (SafeFileHandle h = Nt(dir, "a.txt", All, 2, 0x40)) return St(NtFile.DeleteNow(h)) + " " + File.Exists(local + "\\folder\\a.txt"); });
        Say("usunięcie zwykłe", delegate { SafeFileHandle h = Nt(dir, "b.txt", All, 2, 0x40); string r = St(NtFile.Delete(h)) + " " + File.Exists(local + "\\folder\\b.txt"); h.Dispose(); return r + " po zamknięciu " + File.Exists(local + "\\folder\\b.txt"); });
        Say("usunięcie tylko do odczytu", delegate { SafeFileHandle h = Nt(dir, "c.txt", All, 2, 0x40); FileApi.SetBasic(h, 0, 0, 0, 1); string r = St(NtFile.Delete(h)); FileApi.SetBasic(h, 0, 0, 0, 0x80); r += " " + St(NtFile.Delete(h)); h.Dispose(); return r + " " + File.Exists(local + "\\folder\\c.txt"); });
        Say("znika po zamknięciu", delegate { SafeFileHandle h = Nt(dir, "d.txt", All, 2, 0x40 | 0x1000); string r = "" + File.Exists(local + "\\folder\\d.txt"); using (SafeFileHandle g = Nt(dir, "d.txt", 0x80, 1, Opts)) r += " " + Facts(g); h.Dispose(); return r + " po zamknięciu " + File.Exists(local + "\\folder\\d.txt"); });
        Say("nazwa z kropką", delegate { using (SafeFileHandle h = Nt(dir, "kropka.", All, 2, 0x40 | 0x1000)) return string.Join("|", Directory.GetFiles(local + "\\folder", "kropka*")) + Final(h, 0); });
        Say("nazwa ze spacją", delegate { using (SafeFileHandle h = Nt(dir, "spacja ", All, 2, 0x40 | 0x1000)) return Final(h, 0); });
        Say("nazwa CON", delegate { using (SafeFileHandle h = Nt(dir, "CON", All, 2, 0x40 | 0x1000)) return Final(h, 0); });

        Say("junction: sam", delegate { using (SafeFileHandle h = Nt(top, "łącze", 0x80, 1, Opts)) return Facts(h); });
        Say("junction: przez nie", delegate { using (SafeFileHandle h = Nt(top, "łącze\\win.ini", 0x80, 1, Opts)) return Facts(h) + Final(h, 0); });
        Say("symlink: sam", delegate { using (SafeFileHandle h = Nt(top, "symlink", 0x80, 1, Opts)) return Facts(h); });
        Say("symlink: przez nie", delegate { using (SafeFileHandle h = Nt(top, "symlink\\win.ini", 0x80, 1, Opts)) return Facts(h) + Final(h, 0); });
        Say("lista", delegate { return string.Join(", ", FileApi.List(top).ConvertAll(delegate(Listed e) { return e.Name + ":" + e.Attributes.ToString("x") + ":" + e.Tag.ToString("x"); }).ToArray()); });
        Say("kto używa", delegate { return FileApi.Users(file).Count; });
        Say("wyłączność", delegate { SafeFileHandle h; int s = NtFile.Open(dir, name, 1, 1, Opts, 0, null, out h); return St(s); });
        foreach (SafeFileHandle h in new[] { file, dir, top }) if (h != null) h.Dispose();
    }

    [DllImport("ntdll.dll")] static extern int NtQueryEaFile(SafeFileHandle file, out Io io, byte[] buffer, int length, bool single, IntPtr list, int listLength, IntPtr index, bool restart);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationFile(SafeFileHandle file, out Io io, byte[] info, int length, int infoClass);
    [DllImport("ntdll.dll")] static extern int NtQueryVolumeInformationFile(SafeFileHandle file, out Io io, byte[] info, int length, int infoClass);

    static string EaSize(SafeFileHandle h)
    {
        byte[] b = new byte[4];
        Io io;
        return St(NtQueryInformationFile(h, out io, b, 4, 7)) + " " + BitConverter.ToInt32(b, 0);
    }

    static byte[] Ea()
    {
        byte[] ea = new byte[8 + 4 + 1 + 3];
        ea[5] = 4;
        ea[6] = 3;
        Encoding.ASCII.GetBytes("RS.T").CopyTo(ea, 8);
        ea[13] = 7;
        return ea;
    }

    static SafeFileHandle PathById(SafeFileHandle root, long id)
    {
        byte[] b = BitConverter.GetBytes(id);
        SafeFileHandle h;
        int s = NtFile.Open(root, new string(new[] { (char)BitConverter.ToUInt16(b, 0), (char)BitConverter.ToUInt16(b, 2), (char)BitConverter.ToUInt16(b, 4), (char)BitConverter.ToUInt16(b, 6) }), 0x80, 1, 0x2000 | Opts, 7, null, out h);
        if (s < 0) throw new Exception(St(s));
        return h;
    }

    static void Shell(string script)
    {
        ProcessStartInfo i = new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -Command \"" + script + "\"");
        i.UseShellExecute = false;
        i.EnvironmentVariables.Remove("PSModulePath");
        using (Process p = Process.Start(i)) p.WaitForExit();
    }

    static IntPtr Me()
    {
        IntPtr to;
        DuplicateHandle(Native.GetCurrentProcess(), GetCurrentThread(), Native.GetCurrentProcess(), out to, 0, false, 2);
        return to;
    }

    /// <summary>Every step with its own limit: what is still waiting after it is told to stop.</summary>
    static void Limited(string what, Func<object> f, int seconds)
    {
        IntPtr me = Me();
        bool ended = false;
        int told = 0;
        Thread t = new Thread(delegate()
        {
            for (int i = 0; !ended && i < 2000; i++)
            {
                Thread.Sleep(100);
                if (i >= seconds * 10 && i % 10 == 0 && !ended) { if (CancelSynchronousIo(me)) told++; }
            }
        });
        t.IsBackground = true;
        t.Start();
        Say(what, f);
        ended = true;
        t.Join();
        if (told > 0) Console.WriteLine("      (przerwane na żądanie: " + told + ")");
        Native.CloseHandle(me);
    }

    static void Broken(string root, string name, Action cut, Action mend, int seconds)
    {
        string exact = root.StartsWith("\\\\") ? "\\\\?\\UNC\\" + root.Substring(2) : "\\\\?\\" + root;
        Console.WriteLine("=== zerwanie: " + name);
        SafeFileHandle top = Root(exact), dir = Nt(top, "zerwany " + name, All, 2, 1);
        SafeFileHandle through = Nt(dir, "a.bin", All, 2, 0x40 | NtFile.FILE_WRITE_THROUGH), cached = Nt(dir, "b.bin", All, 2, 0x40), idle = Nt(dir, "c.bin", All, 2, 0x40);
        Put(through, 1 << 20);
        Put(cached, 1 << 20);
        Put(idle, 1 << 20);
        FileApi.Flush(idle);
        cut();
        Limited("zapis od razu", delegate { Put(through, 1 << 20); return "ok"; }, seconds);
        Limited("zapis przez pamięć", delegate { Put(cached, 1 << 20); return "ok"; }, seconds);
        Limited("opróżnienie", delegate { FileApi.Flush(cached); return "ok"; }, seconds);
        Limited("odczyt", delegate { return Get(idle, 0); }, seconds);
        Limited("fakty", delegate { return Facts(idle); }, seconds);
        Limited("daty", delegate { FileApi.SetBasic(idle, 0, 0, 130000000000000000, 0); return "ok"; }, seconds);
        Limited("nowe otwarcie", delegate { using (SafeFileHandle h = Nt(dir, "c.bin", 0x81, 1, Opts)) return Get(h, 0); }, seconds);
        Limited("nowe otwarcie korzenia", delegate { using (SafeFileHandle h = Root(exact)) return "ok"; }, seconds);
        Limited("lista", delegate { return FileApi.List(dir).Count; }, seconds);
        Limited("nazwa", delegate { return St(NtFile.Rename(dir, "zerwany po " + name)); }, seconds);
        Limited("usunięcie", delegate { return St(NtFile.Delete(idle)); }, seconds);
        Limited("zamknięcie", delegate { through.Dispose(); cached.Dispose(); idle.Dispose(); return "ok"; }, seconds);
        mend();
        Thread.Sleep(2000);
        Limited("po powrocie: stary uchwyt folderu", delegate { return FileApi.List(dir).Count; }, seconds);
        Limited("po powrocie: nowy korzeń", delegate { using (SafeFileHandle h = Root(exact)) return FileApi.List(h).Count; }, seconds);
        Limited("po powrocie: nowe otwarcie", delegate { using (SafeFileHandle h = Root(exact)) using (SafeFileHandle g = Nt(h, "zerwany " + name, 0x81, 1, Opts)) return string.Join(",", FileApi.List(g).ConvertAll(delegate(Listed e) { return e.Name; }).ToArray()); }, seconds);
        dir.Dispose();
        top.Dispose();
    }

    sealed class Between
    {
        readonly TcpListener listener;
        readonly List<Socket> all = new List<Socket>();
        public volatile bool Frozen;

        public Between(int port)
        {
            listener = new TcpListener(IPAddress.Any, port);
            listener.Start();
            Thread t = new Thread(delegate()
            {
                try
                {
                    for (; ; )
                    {
                        Socket a = listener.AcceptSocket(), b = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
                        b.Connect(IPAddress.Loopback, 445);
                        a.NoDelay = b.NoDelay = true;
                        lock (all) { all.Add(a); all.Add(b); }
                        Pump(a, b);
                        Pump(b, a);
                    }
                }
                catch (SocketException) { }
            });
            t.IsBackground = true;
            t.Start();
        }

        void Pump(Socket a, Socket b)
        {
            Thread t = new Thread(delegate()
            {
                byte[] buffer = new byte[1 << 20];
                try
                {
                    for (int n; (n = a.Receive(buffer)) > 0; )
                    {
                        while (Frozen) Thread.Sleep(50);
                        b.Send(buffer, n, SocketFlags.None);
                    }
                }
                catch (SocketException) { }
                catch (ObjectDisposedException) { }
                a.Close();
                b.Close();
            });
            t.IsBackground = true;
            t.Start();
        }

        public void Drop() { lock (all) { foreach (Socket s in all) s.Close(); all.Clear(); } }
    }

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        if (args[0] == "look") Look(args[1], args[2], args[3]);
        if (args[0] == "broken")
        {
            string share = args[2], local = args[3];
            string make = "New-SmbShare -Name " + share + " -Path '" + local + "' -FullAccess (whoami) | Out-Null";
            Broken(args[1], "udział", delegate { Shell("Remove-SmbShare " + share + " -Force"); }, delegate { Shell(make); }, 40);
            Broken(args[1], "sesja", delegate { Shell("Get-SmbSession | Close-SmbSession -Force"); }, delegate { }, 40);
        }
        if (args[0] == "frozen")
        {
            Between between = new Between(10445);
            Shell("net use " + args[1].Substring(0, 2) + " " + args[2] + " /tcpport:10445");
            Broken(args[1], "cisza", delegate { between.Frozen = true; }, delegate { between.Frozen = false; }, 100);
            Broken(args[1], "cisza z przerwaniem", delegate { between.Frozen = true; }, delegate { between.Frozen = false; }, 5);
            Broken(args[1], "rozłączenie", delegate { between.Drop(); }, delegate { }, 40);
            Shell("net use " + args[1].Substring(0, 2) + " /delete /y");
        }
        return 0;
    }
}
