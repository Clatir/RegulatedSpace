// Creating, changing and removing the service (rs-setup only).
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class ServiceSetup
    {
        const uint ALL = 0xF01FF, WIN32_OWN_PROCESS = 0x10, DEMAND_START = 3, DISABLED = 4, ERROR_NORMAL = 1, NO_CHANGE = 0xFFFFFFFF;
        const int CONFIG_DESCRIPTION = 1, CONFIG_REQUIRED_PRIVILEGES = 6;
        const int DOES_NOT_EXIST = 1060, MARKED_FOR_DELETE = 1072, NOT_ACTIVE = 1062, CANNOT_ACCEPT_CTRL = 1061;

        [StructLayout(LayoutKind.Sequential)]
        struct SERVICE_STATUS
        {
            public uint Type, State, Controls, Win32ExitCode, SpecificExitCode, CheckPoint, WaitHint;
        }

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern ServiceHandle CreateService(ServiceHandle manager, string name, string display, uint access, uint type, uint start, uint error, string command, string group, IntPtr tag, string dependencies, string account, string password);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool ChangeServiceConfig(ServiceHandle service, uint type, uint start, uint error, string command, string group, IntPtr tag, string dependencies, string account, string password, string display);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ChangeServiceConfig2(ServiceHandle service, int level, ref IntPtr info);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool QueryServiceConfig2(ServiceHandle service, int level, IntPtr info, int size, out int needed);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetServiceObjectSecurity(ServiceHandle service, uint what, byte[] descriptor);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool ControlService(ServiceHandle service, uint control, out SERVICE_STATUS status);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool DeleteService(ServiceHandle service);

        static ServiceHandle Manager()
        {
            ServiceHandle m = ServiceControl.OpenSCManager(null, null, ServiceControl.SC_MANAGER_CONNECT | ServiceControl.SC_MANAGER_CREATE_SERVICE);
            if (m.IsInvalid) throw new Win32Exception();
            return m;
        }

        /// <summary>null = there is no such service.</summary>
        static ServiceHandle Open(ServiceHandle manager)
        {
            ServiceHandle s = ServiceControl.OpenService(manager, Names.Service, ALL);
            if (!s.IsInvalid) return s;
            int e = Marshal.GetLastWin32Error();
            if (e == DOES_NOT_EXIST) return null;
            throw new Win32Exception(e);
        }

        /// <summary>The account that installed the helper may start the service and read its state; administrators and Windows everything; nobody else anything.</summary>
        static string Rights(string owner)
        {
            return "O:BAG:SYD:P(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCRPRC;;;" + owner + ")";
        }

        static void Text(ServiceHandle s, int level, string text)
        {
            IntPtr p = Marshal.StringToHGlobalUni(text);
            try
            {
                IntPtr info = p;
                if (!ChangeServiceConfig2(s, level, ref info)) throw new Win32Exception();
            }
            finally { Marshal.FreeHGlobal(p); }
        }

        // Out of everything LocalSystem could do, only what the commands of the service need. SeCreatePagefilePrivilege is what
        // Windows asks for before it makes or removes the file of hibernation.
        const string Few = "SeChangeNotifyPrivilege\0SeBackupPrivilege\0SeRestorePrivilege\0SeImpersonatePrivilege\0SeCreatePagefilePrivilege\0";
        // These start PresentMon on LocalService; the service gives SeTcbPrivilege up before its first client (FramesAccount).
        const string Needed = Few + "SeAssignPrimaryTokenPrivilege\0SeIncreaseQuotaPrivilege\0SeTcbPrivilege\0";

        /// <summary>The privileges the service has now, each with a zero after it; null = no service, or none are named.</summary>
        public static string Privileges()
        {
            using (ServiceHandle manager = Manager())
            using (ServiceHandle s = Open(manager))
            {
                if (s == null) return null;
                int size;
                QueryServiceConfig2(s, CONFIG_REQUIRED_PRIVILEGES, IntPtr.Zero, 0, out size);
                if (size <= 0) return null;
                IntPtr b = Marshal.AllocHGlobal(size);
                try
                {
                    if (!QueryServiceConfig2(s, CONFIG_REQUIRED_PRIVILEGES, b, size, out size)) throw new Win32Exception();
                    IntPtr p = Marshal.ReadIntPtr(b);
                    string all = "";
                    while (p != IntPtr.Zero)
                    {
                        string one = Marshal.PtrToStringUni(p);
                        if (one.Length == 0) break;
                        all += one + "\0";
                        p = new IntPtr(p.ToInt64() + 2 * (one.Length + 1));
                    }
                    return all == "" ? null : all;
                }
                finally { Marshal.FreeHGlobal(b); }
            }
        }

        /// <summary>The service with everything this version needs.</summary>
        public static void Install(string owner) { Install(owner, Needed); }

        /// <summary>
        /// For the previous helper, when its update is undone: `privileges` is what it had, and when that is not known, no more
        /// than every version needs. `owner`: null = nobody knows whose it was, so nothing else changes.
        /// </summary>
        public static void GiveBack(string owner, string privileges)
        {
            if (owner != null) { Install(owner, privileges ?? Few); return; }
            using (ServiceHandle manager = Manager())
            using (ServiceHandle s = Open(manager))
                if (s != null) Text(s, CONFIG_REQUIRED_PRIVILEGES, privileges ?? Few);
            Allow();
        }

        static void Install(string owner, string privileges)
        {
            // In quotes: without them „C:\Program.exe” would be tried first.
            string command = "\"" + Places.ServiceExe + "\"";
            using (ServiceHandle manager = Manager())
            {
                ServiceHandle s = Open(manager);
                try
                {
                    Stopwatch time = Stopwatch.StartNew();
                    while (s == null)
                    {
                        s = CreateService(manager, Names.Service, Names.Display, ALL, WIN32_OWN_PROCESS, DEMAND_START, ERROR_NORMAL, command, null, IntPtr.Zero, null, null, null);
                        if (!s.IsInvalid) break;
                        int e = Marshal.GetLastWin32Error();
                        s = null;
                        // The previous one disappears once the last program that looks at it closes its handle.
                        if (e != MARKED_FOR_DELETE || time.ElapsedMilliseconds > 15000) throw new Win32Exception(e);
                        Thread.Sleep(250);
                    }
                    if (!ChangeServiceConfig(s, WIN32_OWN_PROCESS, DEMAND_START, ERROR_NORMAL, command, "", IntPtr.Zero, "\0", "LocalSystem", "", Names.Display)) throw new Win32Exception();
                    Text(s, CONFIG_DESCRIPTION, "Skanuje dysk dla programu RegulatedSpace. Startuje, gdy program o to poprosi, i kończy się po jego zamknięciu.");
                    Text(s, CONFIG_REQUIRED_PRIVILEGES, privileges);
                    if (!SetServiceObjectSecurity(s, 1 | 4, Folders.Descriptor(Rights(owner)))) throw new Win32Exception();
                }
                finally { if (s != null) s.Dispose(); }
            }
        }

        /// <summary>From now on nobody can start the service, not even the account that owns the helper; what runs goes on.</summary>
        public static void Block() { StartAs(DISABLED); }

        public static void Allow() { StartAs(DEMAND_START); }

        static void StartAs(uint start)
        {
            using (ServiceHandle manager = Manager())
            using (ServiceHandle s = Open(manager))
            {
                if (s != null && !ChangeServiceConfig(s, NO_CHANGE, start, NO_CHANGE, null, null, IntPtr.Zero, null, null, null, null) && Marshal.GetLastWin32Error() != MARKED_FOR_DELETE) throw new Win32Exception();
            }
        }

        /// <summary>Stops the service and waits for the end of its process, because a running file cannot be replaced; false = it did not end.</summary>
        public static bool Stop()
        {
            using (ServiceHandle manager = Manager())
            using (ServiceHandle s = Open(manager))
            {
                if (s == null) return true;
                Stopwatch time = Stopwatch.StartNew();
                IntPtr process = IntPtr.Zero;
                try
                {
                    while (true)
                    {
                        SERVICE_STATUS_PROCESS now = ServiceControl.Status(s);
                        if (process == IntPtr.Zero && now.ProcessId != 0) process = Native.OpenProcess(Native.SYNCHRONIZE, false, now.ProcessId);
                        if (now.State == ServiceControl.STOPPED) return process == IntPtr.Zero || Native.WaitForSingleObject(process, 10000) == 0;
                        SERVICE_STATUS ignored;
                        if (now.State == ServiceControl.RUNNING && !ControlService(s, 1, out ignored))
                        {
                            int e = Marshal.GetLastWin32Error();
                            if (e != NOT_ACTIVE && e != CANNOT_ACCEPT_CTRL) throw new Win32Exception(e);
                        }
                        if (time.ElapsedMilliseconds > 30000) return false;
                        Thread.Sleep(100);
                    }
                }
                finally { if (process != IntPtr.Zero) Native.CloseHandle(process); }
            }
        }

        public static void Remove()
        {
            using (ServiceHandle manager = Manager())
            using (ServiceHandle s = Open(manager))
            {
                if (s != null && !DeleteService(s) && Marshal.GetLastWin32Error() != MARKED_FOR_DELETE) throw new Win32Exception();
            }
        }
    }
}
