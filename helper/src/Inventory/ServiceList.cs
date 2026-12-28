// services.list: the programs that run without a window (D18, D20). Settings from the register, the running state from
// Windows' service manager. Drivers are not listed: changing them is not this program's business.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class ServiceList
    {
        const string Root = "SYSTEM\\CurrentControlSet\\Services";
        const uint ENUMERATE = 4, WIN32 = 0x30, ALL_STATES = 3;
        /// <summary>A copy Windows makes of a user's service at every logon, with a number in its name.</summary>
        const int CopyForUser = 0x80;
        const int MoreData = 234;

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool EnumServicesStatusEx(ServiceHandle manager, int level, uint type, uint state, IntPtr buffer, int size, out int needed, out int count, ref int resume, string group);

        /// <summary>Name → { state, process }.</summary>
        static Dictionary<string, uint[]> Running()
        {
            Dictionary<string, uint[]> r = new Dictionary<string, uint[]>(StringComparer.OrdinalIgnoreCase);
            Each(delegate(string key, string shown, uint state, uint process) { r[key] = new[] { state, process }; });
            return r;
        }

        /// <summary>Process → the names, as Windows shows them, of the services that run in it now.</summary>
        public static Dictionary<long, List<string>> ByProcess()
        {
            Dictionary<long, List<string>> r = new Dictionary<long, List<string>>();
            Each(delegate(string key, string shown, uint state, uint process)
            {
                if (process == 0) return;
                List<string> names;
                if (!r.TryGetValue(process, out names)) r[process] = names = new List<string>();
                names.Add(string.IsNullOrWhiteSpace(shown) ? key : shown);
            });
            return r;
        }

        delegate void Seen(string key, string shown, uint state, uint process);

        static void Each(Seen seen)
        {
            using (ServiceHandle manager = ServiceControl.OpenSCManager(null, null, ServiceControl.SC_MANAGER_CONNECT | ENUMERATE))
            {
                if (manager.IsInvalid) throw new Win32Exception();
                int size = 256 * 1024, resume = 0;
                IntPtr b = Marshal.AllocHGlobal(size);
                try
                {
                    while (true)
                    {
                        int needed, count;
                        bool all = EnumServicesStatusEx(manager, 0, WIN32, ALL_STATES, b, size, out needed, out count, ref resume, null);
                        if (!all && Marshal.GetLastWin32Error() != MoreData) throw new Win32Exception();
                        // ENUM_SERVICE_STATUS_PROCESS: two pointers and nine numbers, padded to the size of a pointer.
                        int step = 2 * IntPtr.Size + 36;
                        step = (step + IntPtr.Size - 1) / IntPtr.Size * IntPtr.Size;
                        for (int i = 0; i < count; i++)
                        {
                            IntPtr at = new IntPtr(b.ToInt64() + (long)i * step);
                            int numbers = 2 * IntPtr.Size;
                            seen(Marshal.PtrToStringUni(Marshal.ReadIntPtr(at)), Marshal.PtrToStringUni(Marshal.ReadIntPtr(at, IntPtr.Size)), (uint)Marshal.ReadInt32(at, numbers + 4), (uint)Marshal.ReadInt32(at, numbers + 28));
                        }
                        if (all) return;
                    }
                }
                finally { Marshal.FreeHGlobal(b); }
            }
        }

        static object Value(RegistryKey k, string name) { return k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames); }
        static int Number(RegistryKey k, string name, int otherwise)
        {
            object v = Value(k, name);
            return v is int ? (int)v : otherwise;
        }

        public static bool InWindows(string file)
        {
            return file != null && file.StartsWith(Places.Windows + "\\", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>The file with the service's own code: for one that lives in svchost.exe its library.</summary>
        public static string CodeOf(RegistryKey service)
        {
            string program = ProgramFile.Of(Value(service, "ImagePath") as string);
            string dll = Value(service, "ServiceDll") as string;
            using (RegistryKey p = service.OpenSubKey("Parameters"))
                if (dll == null && p != null) dll = Value(p, "ServiceDll") as string;
            return ProgramFile.Of(dll) ?? program;
        }

        public static void Fill(JObj r)
        {
            Dictionary<string, uint[]> running = Running();
            List<object> entries = new List<object>(), gaps = new List<object>();
            using (RegistryKey root = Registry.LocalMachine.OpenSubKey(Root))
            {
                foreach (string key in root.GetSubKeyNames())
                {
                    try
                    {
                        using (RegistryKey k = root.OpenSubKey(key))
                        {
                            // The settings of a copy are those of the service it was made from, which is on the list.
                            if (k == null || (Number(k, "Type", 0) & WIN32) == 0 || (Number(k, "Type", 0) & CopyForUser) != 0) continue;
                            entries.Add(Row(key, k, running));
                        }
                    }
                    catch (System.Security.SecurityException) { gaps.Add("Usługa " + key + ": Windows nie pozwala odczytać jej ustawień."); }
                    catch (UnauthorizedAccessException) { gaps.Add("Usługa " + key + ": Windows nie pozwala odczytać jej ustawień."); }
                }
            }
            r.Set("entries", entries).Set("gaps", gaps);
        }

        /// <summary>The service itself or its running copy (`cbdhsvc` → `cbdhsvc_d3a22`).</summary>
        static uint[] StateOf(string key, bool ofUsers, Dictionary<string, uint[]> running)
        {
            uint[] own;
            running.TryGetValue(key, out own);
            if (!ofUsers) return own;
            foreach (KeyValuePair<string, uint[]> r in running)
                if (r.Value[0] != ServiceControl.STOPPED && r.Key.LastIndexOf('_') == key.Length && r.Key.StartsWith(key, StringComparison.OrdinalIgnoreCase)) return r.Value;
            return own;
        }

        static JObj Row(string key, RegistryKey k, Dictionary<string, uint[]> running)
        {
            string code = CodeOf(k), publisher = ProgramFile.Publisher(code);
            // 0x40: a service of each user's own.
            uint[] now = StateOf(key, (Number(k, "Type", 0) & 0x40) != 0, running);
            int start = Number(k, "Start", -1);
            // Without a file nobody knows whose it is; it is then treated as Windows' own and left alone.
            bool windows = code == null || InWindows(code), triggered;
            using (RegistryKey t = k.OpenSubKey("TriggerInfo")) triggered = t != null;
            Guarded guard = Guarded.Find(key, code, null, publisher);
            WindowsService listed = windows ? WindowsService.Find(key) : null;
            string changeable, why = null;
            if (guard != null && guard.Id == Guarded.Security) { changeable = "nie"; why = "To część zabezpieczeń komputera. Program nigdy ich nie zmienia."; }
            else if (listed != null)
            {
                changeable = listed.Approved ? "zgoda" : "nie";
                why = listed.Approved ? listed.Effect : listed.Effect + " Ta zmiana czeka na zatwierdzenie.";
            }
            else if (code == null) { changeable = "nie"; why = "Nie wiadomo, do jakiego programu należy ta usługa."; }
            else if (windows) { changeable = "nie"; why = "To usługa Windowsa spoza sprawdzonej listy."; }
            else if (guard != null) { changeable = "zgoda"; why = guard.Warning; }
            else changeable = "tak";
            return new JObj().Set("id", "service:" + key).Set("key", key).Set("name", ProgramFile.Text(Value(k, "DisplayName") as string) ?? key)
                .Set("program", code).Set("publisher", publisher).Set("protected", guard == null ? null : guard.ToJson()).Set("changeId", null)
                .Set("description", ProgramFile.Text(Value(k, "Description") as string))
                .Set("start", start == 2 ? Number(k, "DelayedAutostart", 0) == 1 ? "delayed" : "auto" : start == 4 ? "disabled" : "manual")
                .Set("triggered", triggered).Set("running", now != null && now[0] != ServiceControl.STOPPED)
                .Set("pid", now == null || now[1] == 0 ? null : (object)(long)now[1])
                .Set("windows", windows).Set("changeable", changeable).Set("why", why);
        }
    }
}
