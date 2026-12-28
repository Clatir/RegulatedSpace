// The measurement of tests/windows/helper-zgoda-proba.spec.ts, built there with csc.exe: when does Windows put together the
// environment of a program that starts after its consent? For the machines of CI only. C# 5.
//   child <file>                     writes down which of the measured variables it got
//   ask <log> <program> <arguments>  asks for the consent, as the agent does, and waits for the program
//   desk <session> <log> <go>        as Windows itself: starts „yes” on the desktop of this session
//   yes <log> <go>                   waits for the consent window, says so, and agrees once the file `go` exists
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Windows.Automation;

[assembly: AssemblyTitle("RS pomiar zgody")]

static class Consent
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct SHELLEXECUTEINFO
    {
        public int Size;
        public uint Mask;
        public IntPtr Window;
        public string Verb, File, Parameters, Directory;
        public int Show;
        public IntPtr InstApp, IdList;
        public string Class;
        public IntPtr ClassKey;
        public uint HotKey;
        public IntPtr Icon, Process;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct STARTUPINFO
    {
        public int Size;
        public string Reserved, Desktop, Title;
        public int X, Y, W, H, Cw, Ch, Fill, Flags;
        public short Show, R2;
        public IntPtr R3, In, Out, Err;
    }
    [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr Process, Thread; public int Pid, Tid; }
    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Privilege { public int Count; public long Luid; public int Attributes; }

    [DllImport("shell32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ShellExecuteEx(ref SHELLEXECUTEINFO info);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool DuplicateTokenEx(IntPtr token, uint access, IntPtr security, int level, int type, out IntPtr copy);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetTokenInformation(IntPtr token, int what, ref int value, int size);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessAsUser(IntPtr token, string program, StringBuilder command, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr environment, string folder, ref STARTUPINFO start, out PROCESS_INFORMATION made);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool LookupPrivilegeValue(string system, string name, out long luid);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool AdjustTokenPrivileges(IntPtr token, bool off, ref Privilege p, int size, IntPtr was, IntPtr needed);

    static string log;

    static void Say(string text)
    {
        for (int i = 0; ; i++)
            try { File.AppendAllText(log, DateTime.UtcNow.ToString("HH:mm:ss.fff") + " " + text + "\n", new UTF8Encoding(false)); return; }
            catch (IOException) { if (i == 50) throw; Thread.Sleep(20); }
    }

    static int Main(string[] a)
    {
        log = a[0] == "desk" ? a[2] : a[1];
        try
        {
            switch (a[0])
            {
                case "child": return Child(a[1]);
                case "ask": return Ask(a[2], a[3]);
                case "desk": return Desk(int.Parse(a[1]), a[2], a[3]);
                case "yes": return Yes(a[2]);
            }
            return 2;
        }
        catch (Exception e) { Say("BŁĄD " + a[0] + ": " + e.GetType().Name + " " + e.Message); return 1; }
    }

    static int Child(string file)
    {
        StringBuilder sb = new StringBuilder();
        foreach (string n in new[] { "RS_PRZED", "RS_W_TRAKCIE", "RS_SESJA", "RS_PO", "RS_RODZIC" }) sb.Append(n + "=" + (Environment.GetEnvironmentVariable(n) ?? "-") + "\n");
        using (WindowsIdentity me = WindowsIdentity.GetCurrent())
            sb.Append("administrator=" + new WindowsPrincipal(me).IsInRole(WindowsBuiltInRole.Administrator) + "\nkonto=" + me.Name + "\nstart=" + Process.GetCurrentProcess().StartTime.ToUniversalTime().ToString("HH:mm:ss.fff") + "\n");
        File.WriteAllText(file + ".tmp", sb.ToString());
        File.Move(file + ".tmp", file);
        return 7;
    }

    static int Ask(string program, string arguments)
    {
        using (WindowsIdentity me = WindowsIdentity.GetCurrent())
            Say("prosi: " + me.Name + ", administrator " + new WindowsPrincipal(me).IsInRole(WindowsBuiltInRole.Administrator) + ", sesja " + Process.GetCurrentProcess().SessionId);
        Environment.SetEnvironmentVariable("RS_RODZIC", "tak");
        SHELLEXECUTEINFO info = new SHELLEXECUTEINFO();
        info.Size = Marshal.SizeOf(typeof(SHELLEXECUTEINFO));
        info.Mask = 0x40 | 0x100 | 0x400;
        info.Verb = "runas";
        info.File = program;
        info.Parameters = arguments;
        info.Directory = Environment.SystemDirectory;
        bool ok = false;
        int error = 0, code = -1;
        Thread t = new Thread(delegate() { ok = ShellExecuteEx(ref info); error = Marshal.GetLastWin32Error(); });
        t.SetApartmentState(ApartmentState.STA);
        t.Start();
        t.Join();
        Say(ok ? "zgoda jest" : "zgody nie ma: " + error);
        if (!ok) return 1;
        WaitForSingleObject(info.Process, 60000);
        GetExitCodeProcess(info.Process, out code);
        Say("koniec programu: " + code);
        return 0;
    }

    static int Desk(int session, string file, string go)
    {
        IntPtr mine, copy;
        if (!OpenProcessToken(Process.GetCurrentProcess().Handle, 0xF01FF, out mine)) throw new Win32Exception();
        foreach (string n in new[] { "SeTcbPrivilege", "SeAssignPrimaryTokenPrivilege", "SeIncreaseQuotaPrivilege" })
        {
            Privilege p = new Privilege { Count = 1, Attributes = 2 };
            if (LookupPrivilegeValue(null, n, out p.Luid)) AdjustTokenPrivileges(mine, false, ref p, 0, IntPtr.Zero, IntPtr.Zero);
        }
        if (!DuplicateTokenEx(mine, 0xF01FF, IntPtr.Zero, 2, 1, out copy)) throw new Win32Exception();
        if (!SetTokenInformation(copy, 12, ref session, 4)) throw new Win32Exception();
        STARTUPINFO start = new STARTUPINFO { Desktop = "winsta0\\default" };
        start.Size = Marshal.SizeOf(typeof(STARTUPINFO));
        PROCESS_INFORMATION made;
        string self = Assembly.GetExecutingAssembly().Location;
        if (!CreateProcessAsUser(copy, self, new StringBuilder("\"" + self + "\" yes \"" + file + "\" \"" + go + "\""), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref start, out made)) throw new Win32Exception();
        Say("czuwa proces " + made.Pid + " w sesji " + session);
        return 0;
    }

    static int Yes(string go)
    {
        Stopwatch time = Stopwatch.StartNew();
        AutomationElement button = null;
        string seen = null;
        while (button == null && time.ElapsedMilliseconds < 90000)
        {
            Thread.Sleep(200);
            foreach (Process p in Process.GetProcessesByName("consent"))
                using (p)
                {
                    StringBuilder tree = new StringBuilder("consent " + p.Id + ":");
                    foreach (AutomationElement w in AutomationElement.RootElement.FindAll(TreeScope.Children, new PropertyCondition(AutomationElement.ProcessIdProperty, p.Id)))
                    {
                        tree.Append(" [" + w.Current.ClassName + "|" + w.Current.Name + "]");
                        foreach (AutomationElement b in w.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button)))
                        {
                            tree.Append(" (" + b.Current.AutomationId + "|" + b.Current.Name + ")");
                            if (b.Current.Name == "Yes" || b.Current.Name == "Tak" || b.Current.AutomationId == "OkButton") button = b;
                        }
                    }
                    if (tree.ToString() != seen) Say(seen = tree.ToString());
                }
        }
        if (button == null) { Say("okna zgody nie było"); return 1; }
        Say("okno zgody czeka");
        while (!File.Exists(go) && time.ElapsedMilliseconds < 110000) Thread.Sleep(50);
        ((InvokePattern)button.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
        Say("kliknięte Tak");
        return 0;
    }
}
