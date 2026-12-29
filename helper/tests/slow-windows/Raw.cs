// The hands of tests/windows/system-zmiany.spec.ts, built there with csc.exe: values of the registry byte for byte, links in
// it, a pipe made by somebody else, and a program harmless enough to be started, delayed and made a service. C# 5.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

[assembly: AssemblyTitle("RS program testowy")]
[assembly: AssemblyCompany("RS test")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Raw
{
    const int OPEN_LINK = 8, BACKUP = 4, CREATE_LINK = 2, ALL = 0xF003F | 0x100, READ = 0x20019 | 0x100, REG_LINK = 6;

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegOpenKeyEx(IntPtr k, string name, int options, int access, out IntPtr key);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegCreateKeyEx(IntPtr k, string name, int r, string type, int options, int access, IntPtr security, out IntPtr key, out int how);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegQueryValueEx(IntPtr k, string name, IntPtr r, out int type, byte[] data, ref int size);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegSetValueEx(IntPtr k, string name, int r, int type, byte[] data, int size);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegDeleteValue(IntPtr k, string name);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegDeleteTree(IntPtr k, string name);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern int RegEnumValue(IntPtr k, int i, StringBuilder name, ref int length, IntPtr r, out int type, byte[] data, ref int size);
    [DllImport("ntdll.dll")] static extern int NtDeleteKey(IntPtr k);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr process, int access, out IntPtr token);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool LookupPrivilegeValue(string system, string name, out long luid);
    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Privilege { public int Count; public long Luid; public int Attributes; }
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool AdjustTokenPrivileges(IntPtr token, bool off, ref Privilege p, int size, IntPtr was, IntPtr needed);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFile(string name, uint access, int share, IntPtr security, int how, uint flags, IntPtr template);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool ImpersonateNamedPipeClient(SafePipeHandle pipe);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool RevertToSelf();

    [StructLayout(LayoutKind.Sequential)] struct Counted { public ushort Length, Max; public IntPtr Text; }
    [StructLayout(LayoutKind.Sequential)] struct Named { public int Length; public IntPtr Root, Name; public int Attributes; public IntPtr Security, Quality; }
    [DllImport("ntdll.dll")] static extern int NtCreateSymbolicLinkObject(out IntPtr link, int access, ref Named name, ref Counted target);
    [DllImport("ntdll.dll")] static extern int NtClose(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern int QueryDosDevice(string name, StringBuilder target, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(SafeFileHandle h, uint code, IntPtr i, int isize, IntPtr o, int osize, IntPtr got, IntPtr overlapped);

    sealed class Quiet : ServiceBase
    {
        public int StartMs, StopMs;
        protected override void OnStart(string[] args) { Thread.Sleep(StartMs); }
        protected override void OnStop() { Thread.Sleep(StopMs); }
    }

    // A service without .NET around it: only one like this can keep Windows waiting for the answer to an order.
    delegate void Started(int count, IntPtr names);
    delegate int Ordered(int order, int type, IntPtr data, IntPtr context);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Row { public string Name; public Started Main; }
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool StartServiceCtrlDispatcher([In] Row[] table);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr RegisterServiceCtrlHandlerEx(string name, Ordered handler, IntPtr context);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetServiceStatus(IntPtr service, int[] status);

    /// <summary>Answers the order to stop only after so many milliseconds, and stops so many later: until then it runs for Windows.</summary>
    static void Deaf(int ms, int later)
    {
        const int own = 0x10, stopped = 1, running = 4, stop = 1;
        ManualResetEvent done = new ManualResetEvent(false);
        IntPtr service = IntPtr.Zero;
        Ordered ordered = delegate(int order, int type, IntPtr data, IntPtr context)
        {
            if (order != stop) return 0;
            Thread.Sleep(ms);
            new Thread(delegate()
            {
                Thread.Sleep(later);
                SetServiceStatus(service, new[] { own, stopped, 0, 0, 0, 0, 0 });
                done.Set();
            }).Start();
            return 0;
        };
        Started started = delegate(int count, IntPtr names)
        {
            service = RegisterServiceCtrlHandlerEx("", ordered, IntPtr.Zero);
            SetServiceStatus(service, new[] { own, running, stop, 0, 0, 0, 0 });
            done.WaitOne();
        };
        if (!StartServiceCtrlDispatcher(new[] { new Row { Name = "", Main = started }, new Row() })) throw new Exception("usługa " + Marshal.GetLastWin32Error());
        GC.KeepAlive(ordered);
    }

    static void Check(int e, string what) { if (e != 0) throw new Exception(what + ": " + e); }

    static void Enable(string name)
    {
        IntPtr token;
        Privilege p = new Privilege { Count = 1, Attributes = 2 };
        if (OpenProcessToken(GetCurrentProcess(), 0x28, out token) && LookupPrivilegeValue(null, name, out p.Luid)) AdjustTokenPrivileges(token, false, ref p, 0, IntPtr.Zero, IntPtr.Zero);
    }

    static IntPtr Hive(string name) { return new IntPtr(unchecked((int)(name == "HKLM" ? 0x80000002 : name == "HKCU" ? 0x80000001 : 0x80000003))); }

    /// <summary>Past the rights of a key (only what the test has made is written to): the register of apps belongs to Windows.</summary>
    static IntPtr Open(string hive, string path, bool make)
    {
        IntPtr k;
        int how;
        if (make) Check(RegCreateKeyEx(Hive(hive), path, 0, null, BACKUP, ALL, IntPtr.Zero, out k, out how), path);
        else if (RegOpenKeyEx(Hive(hive), path, 0, READ, out k) != 0) return IntPtr.Zero;
        return k;
    }

    static string Text(int type, byte[] b, int size)
    {
        StringBuilder sb = new StringBuilder(type + ":");
        for (int i = 0; i < size; i++) sb.Append(b[i].ToString("x2"));
        return sb.ToString();
    }

    static void Server(string name)
    {
        using (NamedPipeServerStream s = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous))
        {
            Console.WriteLine("czeka");
            while (true)
            {
                s.WaitForConnection();
                Console.WriteLine("od razu " + Become(s.SafePipeHandle));
                byte[] b = new byte[100];
                int got = 0;
                try
                {
                    IAsyncResult r = s.BeginRead(b, 0, b.Length, null, null);
                    if (r.AsyncWaitHandle.WaitOne(3000)) got = s.EndRead(r);
                }
                catch (IOException) { }
                Console.WriteLine("bajty " + got);
                Console.WriteLine("po odczycie " + Become(s.SafePipeHandle));
                s.Disconnect();
                Console.WriteLine("czeka");
            }
        }
    }

    static int Become(SafePipeHandle pipe)
    {
        if (!ImpersonateNamedPipeClient(pipe)) return Marshal.GetLastWin32Error();
        RevertToSelf();
        return 0;
    }

    static string Line(Stream s)
    {
        List<byte> b = new List<byte>();
        for (int c = s.ReadByte(); c >= 0 && c != '\n'; c = s.ReadByte()) b.Add((byte)c);
        return Encoding.UTF8.GetString(b.ToArray());
    }

    static void Say(Stream s, string line)
    {
        byte[] b = Encoding.UTF8.GetBytes(line.Trim() + "\n");
        s.Write(b, 0, b.Length);
    }

    /// <summary>A line sent to the service while the letter C: of this sign-in leads to another folder. `there`: a file only that folder has.</summary>
    static void Remap(string pipe, string folder, string line, string there)
    {
        StringBuilder device = new StringBuilder(1024);
        if (QueryDosDevice(folder.Substring(0, 2), device, device.Capacity) == 0) throw new Exception("litera " + Marshal.GetLastWin32Error());
        string target = device + folder.Substring(2).TrimEnd('\\');
        using (NamedPipeClientStream s = new NamedPipeClientStream(".", pipe, PipeAccessRights.ReadData | PipeAccessRights.WriteData | PipeAccessRights.ReadAttributes | PipeAccessRights.WriteAttributes | PipeAccessRights.ReadPermissions | PipeAccessRights.Synchronize, PipeOptions.Asynchronous, TokenImpersonationLevel.Impersonation, HandleInheritability.None))
        {
            s.Connect(20000);
            // Once without it: everything this program needs from the real C: is loaded then.
            Say(s, "{\"id\":1,\"cmd\":\"hello\"}");
            Line(s);
            // Among the letters of this sign-in, which come before those of the computer. (DefineDosDevice refuses the disk of Windows.)
            Counted letter = Of("\\??\\C:"), to = Of(target);
            Named n = new Named { Length = Marshal.SizeOf(typeof(Named)), Attributes = 0x40, Name = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Counted))) };
            Marshal.StructureToPtr(letter, n.Name, false);
            IntPtr link;
            string answer;
            int status = NtCreateSymbolicLinkObject(out link, 0xF0001, ref n, ref to);
            if (status != 0) throw new Exception("C: 0x" + status.ToString("x"));
            try { Say(s, line); answer = File.Exists(there) + "\n" + Line(s); }
            finally { NtClose(link); }
            Console.WriteLine(answer);
        }
    }

    static Counted Of(string s) { return new Counted { Length = (ushort)(2 * s.Length), Max = (ushort)(2 * s.Length + 2), Text = Marshal.StringToHGlobalUni(s) }; }

    // The scheduler and the shell by name, as any script would use them.
    static object Com(object o, string name, BindingFlags how, params object[] args)
    {
        try { return o.GetType().InvokeMember(name, how, null, o, args); }
        catch (TargetInvocationException e) { throw e.InnerException; }
    }
    static object Call(object o, string name, params object[] args) { return Com(o, name, BindingFlags.InvokeMethod, args); }
    static object Ask(object o, string name) { return Com(o, name, BindingFlags.GetProperty); }
    static void Put(object o, string name, object value) { Com(o, name, BindingFlags.SetProperty, value); }
    static object Made(string name) { return Activator.CreateInstance(Type.GetTypeFromProgID(name)); }
    static object Tasks()
    {
        object s = Made("Schedule.Service");
        Call(s, "Connect");
        return Call(s, "GetFolder", "\\");
    }

    static int Main(string[] a)
    {
        // Not through Console.OutputEncoding: a service and a task have no console.
        StreamWriter w = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        w.AutoFlush = true;
        Console.SetOut(w);
        try { return Do(a); }
        catch (Exception e)
        {
            Console.WriteLine("BŁĄD " + e.Message);
            if (a.Length > 0 && a[0] == "touch") File.AppendAllText(Assembly.GetExecutingAssembly().Location + ".txt", string.Join("|", a) + "\r\n" + e + "\r\n");
            return 1;
        }
    }

    static int Do(string[] a)
    {
        Enable("SeBackupPrivilege");
        Enable("SeRestorePrivilege");
        IntPtr k;
        int type, size, how;
        switch (a[0])
        {
            case "service":
                ServiceBase.Run(new Quiet());
                return 0;
            case "stubborn":
                // Takes no order to stop.
                ServiceBase.Run(new Quiet { CanStop = false });
                return 0;
            case "slow":
                // Starts for so many milliseconds. An order to stop it gets meanwhile is taken and forgotten.
                ServiceBase.Run(new Quiet { StartMs = int.Parse(a[1]) });
                return 0;
            case "hang":
                // Takes the order to stop and goes on for so many milliseconds.
                ServiceBase.Run(new Quiet { StopMs = int.Parse(a[1]) });
                return 0;
            case "deaf":
                Deaf(int.Parse(a[1]), int.Parse(a[2]));
                return 0;
            case "wait":
                System.Threading.Thread.Sleep(600000);
                return 0;
            case "touch":
                File.WriteAllText(a[1], string.Join("|", a, 2, a.Length - 2) + "|" + Environment.CurrentDirectory);
                return 0;
            case "get":
                k = Open(a[1], a[2], false);
                size = 1 << 20;
                byte[] b = new byte[size];
                Console.WriteLine(k == IntPtr.Zero || RegQueryValueEx(k, a[3], IntPtr.Zero, out type, b, ref size) != 0 ? "-" : Text(type, b, size));
                return 0;
            case "set":
                k = Open(a[1], a[2], true);
                if (a[4] == "-") { RegDeleteValue(k, a[3]); return 0; }
                string hex = a[4].Substring(a[4].IndexOf(':') + 1);
                byte[] v = new byte[hex.Length / 2];
                for (int i = 0; i < v.Length; i++) v[i] = Convert.ToByte(hex.Substring(2 * i, 2), 16);
                Check(RegSetValueEx(k, a[3], 0, int.Parse(a[4].Substring(0, a[4].IndexOf(':'))), v, v.Length), a[3]);
                return 0;
            case "dump":
                k = Open(a[1], a[2], false);
                List<string> all = new List<string>();
                for (int i = 0; k != IntPtr.Zero; i++)
                {
                    StringBuilder name = new StringBuilder(16384);
                    int length = name.Capacity;
                    byte[] d = new byte[size = 1 << 20];
                    if (RegEnumValue(k, i, name, ref length, IntPtr.Zero, out type, d, ref size) != 0) break;
                    all.Add(name + "=" + Text(type, d, size));
                }
                all.Sort(StringComparer.Ordinal);
                foreach (string s in all) Console.WriteLine(s);
                return 0;
            case "remove":
                RegDeleteTree(Hive(a[1]), a[2]);
                return 0;
            case "link":
                Check(RegCreateKeyEx(Hive(a[1]), a[2], 0, null, CREATE_LINK, 0x22 | 0x100, IntPtr.Zero, out k, out how), a[2]);
                byte[] to = Encoding.Unicode.GetBytes(a[3]);
                Check(RegSetValueEx(k, "SymbolicLinkValue", 0, REG_LINK, to, to.Length), "SymbolicLinkValue");
                return 0;
            case "unlink":
                Check(RegOpenKeyEx(Hive(a[1]), a[2], OPEN_LINK, 0x10000 | 0x100, out k), a[2]);
                return NtDeleteKey(k);
            case "task-make":
                // path, file with the definition, rights or „-”
                Call(Tasks(), "RegisterTask", a[1], File.ReadAllText(a[2]), 6, null, null, 3, a[3] == "-" ? null : a[3]);
                return 0;
            case "task-run":
                Call(Call(Tasks(), "GetTask", a[1]), "Run", new object[] { null });
                return 0;
            case "task-result":
                Console.WriteLine(Ask(Call(Tasks(), "GetTask", a[1]), "LastTaskResult"));
                return 0;
            case "task-rights":
                Console.WriteLine(Call(Call(Tasks(), "GetTask", a[1]), "GetSecurityDescriptor", 7));
                return 0;
            case "task-switch":
                Put(Call(Tasks(), "GetTask", a[1]), "Enabled", a[2] == "on");
                return 0;
            case "tasks-drop":
                object folder;
                try { folder = Call(Tasks(), "GetFolder", a[1]); }
                catch (IOException) { return 0; }
                object all1 = Call(folder, "GetTasks", 1);
                List<string> names = new List<string>();
                for (int i = 1; i <= Convert.ToInt32(Ask(all1, "Count")); i++) names.Add((string)Ask(Com(all1, "Item", BindingFlags.GetProperty, i), "Name"));
                foreach (string n in names) Call(folder, "DeleteTask", n, 0);
                Call(Tasks(), "DeleteFolder", a[1], 0);
                return 0;
            case "shortcut":
                object link = Call(Made("WScript.Shell"), "CreateShortcut", a[1]);
                Put(link, "TargetPath", a[2]);
                Put(link, "Arguments", a[3]);
                if (a.Length > 4) Put(link, "WorkingDirectory", a[4]);
                Call(link, "Save");
                return 0;
            case "remap":
                // pipe, folder that C: becomes, file with the line, file to look for
                Remap(a[1], a[2], File.ReadAllText(a[3]), a[4]);
                return 0;
            case "hold":
                // Nobody can replace or remove the file meanwhile; „sam”: nor read it. The lock too, because rs-setup has been
                // seen to open and read a file that was only not shared. „pisze”: it is open for writing, and others may read it.
                bool alone = a.Length > 3 && a[3] == "sam", writes = a.Length > 3 && a[3] == "pisze";
                if (a.Length > 3 && !alone && !writes) throw new ArgumentException("hold: " + a[3]);
                using (FileStream held = new FileStream(a[1], FileMode.Open, writes ? FileAccess.ReadWrite : FileAccess.Read, alone ? FileShare.None : writes ? FileShare.Read : FileShare.ReadWrite))
                {
                    if (alone) held.Lock(0, long.MaxValue);
                    Console.WriteLine("trzyma");
                    Thread.Sleep(int.Parse(a[2]));
                }
                return 0;
            case "alias":
                // What an app of the Store leaves in its folder WindowsApps, so that it can be started by a name
                // (IO_REPARSE_TAG_APPEXECLINK): a file that is there and that nobody can open.
                File.WriteAllText(a[1], "");
                byte[] package = Encoding.Unicode.GetBytes("Rs.Test_0123456789abc\0Rs.Test_0123456789abc!App\0C:\\nie ma\\app.exe\0" + "0\0");
                byte[] sign = new byte[12 + package.Length];
                BitConverter.GetBytes(0x8000001Bu).CopyTo(sign, 0);
                BitConverter.GetBytes((ushort)(4 + package.Length)).CopyTo(sign, 4);
                BitConverter.GetBytes(3).CopyTo(sign, 8);
                package.CopyTo(sign, 12);
                // FILE_FLAG_OPEN_REPARSE_POINT
                using (SafeFileHandle f = CreateFile(a[1], 0x40000000, 0, IntPtr.Zero, 3, 0x200000, IntPtr.Zero))
                {
                    IntPtr input = Marshal.AllocHGlobal(sign.Length), got = Marshal.AllocHGlobal(4);
                    Marshal.Copy(sign, 0, input, sign.Length);
                    // FSCTL_SET_REPARSE_POINT
                    if (f.IsInvalid || !DeviceIoControl(f, 0x900A4, input, sign.Length, IntPtr.Zero, 0, got, IntPtr.Zero)) throw new Exception("nazwa aplikacji " + Marshal.GetLastWin32Error());
                }
                return 0;
            case "oplock":
                // Whoever opens the file waits until this program lets go: it never does, until it is ended.
                using (SafeFileHandle o = CreateFile(a[1], 0x80000000, 7, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero))
                {
                    if (o.IsInvalid) throw new Exception("plik " + Marshal.GetLastWin32Error());
                    IntPtr overlapped = Marshal.AllocHGlobal(64);
                    for (int i = 0; i < 64; i++) Marshal.WriteByte(overlapped, i, 0);
                    // FSCTL_REQUEST_OPLOCK_LEVEL_1, answered only when somebody comes: ERROR_IO_PENDING until then.
                    if (DeviceIoControl(o, 0x90000, IntPtr.Zero, 0, IntPtr.Zero, 0, IntPtr.Zero, overlapped) || Marshal.GetLastWin32Error() != 997) throw new Exception("oplock " + Marshal.GetLastWin32Error());
                    Console.WriteLine("trzyma");
                    Thread.Sleep(Timeout.Infinite);
                }
                return 0;
            case "key-deny":
                // This account cannot read the values of a key it has made: on | off
                using (RegistryKey denied = Registry.CurrentUser.OpenSubKey(a[2], RegistryKeyPermissionCheck.ReadWriteSubTree, RegistryRights.ReadPermissions | RegistryRights.ChangePermissions))
                {
                    RegistrySecurity s = denied.GetAccessControl(AccessControlSections.Access);
                    RegistryAccessRule no = new RegistryAccessRule(WindowsIdentity.GetCurrent().User, RegistryRights.QueryValues, AccessControlType.Deny);
                    if (a[3] == "on") s.AddAccessRule(no); else s.RemoveAccessRule(no);
                    denied.SetAccessControl(s);
                }
                return 0;
            case "pipe":
                Server(a[1]);
                return 0;
            case "connect":
                // Connects with these flags and leaves at once, the way the agent does with a pipe that is not the service's.
                using (SafeFileHandle h = CreateFile("\\\\.\\pipe\\" + a[1], 0x12019B, 0, IntPtr.Zero, 3, Convert.ToUInt32(a[2], 16), IntPtr.Zero)) Console.WriteLine(h.IsInvalid ? "nie" : "połączony");
                return 0;
        }
        return 2;
    }
}
