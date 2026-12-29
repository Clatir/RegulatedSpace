// services.list: the programs that run without a window (D18, D20). Settings from the register, the running state from
// Windows' service manager. Drivers are not listed: changing them is not this program's business.
using System;
using System.Collections.Generic;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class ServiceList
    {
        const string Root = "SYSTEM\\CurrentControlSet\\Services";
        const uint WIN32 = 0x30;
        /// <summary>A copy Windows makes of a user's service at every logon, with a number in its name.</summary>
        const int CopyForUser = 0x80;

        /// <summary>Process → the names, as Windows shows them, of the services that run in it now.</summary>
        public static Dictionary<long, List<string>> ByProcess()
        {
            Dictionary<long, List<string>> r = new Dictionary<long, List<string>>();
            foreach (ServiceNow s in ServiceTable.All())
            {
                if (s.Pid == 0) continue;
                List<string> names;
                if (!r.TryGetValue(s.Pid, out names)) r[s.Pid] = names = new List<string>();
                names.Add(s.Name);
            }
            return r;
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
            Dictionary<string, ServiceNow> running = new Dictionary<string, ServiceNow>(StringComparer.OrdinalIgnoreCase);
            foreach (ServiceNow s in ServiceTable.All()) running[s.Key] = s;
            List<object> entries = new List<object>(), gaps = new List<object>();
            string[] keys;
            using (RegistryKey root = Registry.LocalMachine.OpenSubKey(Root)) keys = RegistryNames.Keys(root);
            // The file of each is opened and read for its maker: one after another, they take seconds after a start of the computer.
            JObj[] rows = new JObj[keys.Length];
            bool[] closed = new bool[keys.Length];
            AtOnce.Each(keys.Length, delegate(int i)
            {
                try
                {
                    using (RegistryKey k = Registry.LocalMachine.OpenSubKey(Root + "\\" + keys[i]))
                    {
                        // The settings of a copy are those of the service it was made from, which is on the list.
                        if (k != null && (Number(k, "Type", 0) & WIN32) != 0 && (Number(k, "Type", 0) & CopyForUser) == 0) rows[i] = Row(keys[i], k, running);
                    }
                }
                catch (System.Security.SecurityException) { closed[i] = true; }
                catch (UnauthorizedAccessException) { closed[i] = true; }
            });
            for (int i = 0; i < keys.Length; i++)
            {
                if (rows[i] != null) entries.Add(rows[i]);
                if (closed[i]) gaps.Add("Usługa " + keys[i] + ": Windows nie pozwala odczytać jej ustawień.");
            }
            r.Set("entries", entries).Set("gaps", gaps);
        }

        /// <summary>The service itself or its running copy (`cbdhsvc` → `cbdhsvc_d3a22`).</summary>
        static ServiceNow StateOf(string key, bool ofUsers, Dictionary<string, ServiceNow> running)
        {
            ServiceNow own;
            running.TryGetValue(key, out own);
            if (!ofUsers) return own;
            foreach (ServiceNow s in running.Values)
                if (s.State != ServiceControl.STOPPED && s.Key.LastIndexOf('_') == key.Length && s.Key.StartsWith(key, StringComparison.OrdinalIgnoreCase)) return s;
            return own;
        }

        static JObj Row(string key, RegistryKey k, Dictionary<string, ServiceNow> running)
        {
            string code = CodeOf(k);
            Maker maker = ProgramFile.MakerOf(code);
            // 0x40: a service of each user's own.
            ServiceNow now = StateOf(key, (Number(k, "Type", 0) & 0x40) != 0, running);
            int start = Number(k, "Start", -1);
            bool windows = ServiceRules.OfWindows(code, maker), triggered;
            using (RegistryKey t = k.OpenSubKey("TriggerInfo")) triggered = t != null;
            Guarded guard = Guarded.Find(key, code, null, maker);
            WindowsService listed = windows ? WindowsService.Find(key) : null;
            string changeable, why = null;
            if (guard != null && guard.Never != null) { changeable = "nie"; why = guard.Never.Message; }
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
                .Set("program", code).Set("publisher", maker.Name).Set("protected", guard == null ? null : guard.ToJson()).Set("changeId", null)
                .Set("description", ProgramFile.Text(Value(k, "Description") as string))
                .Set("start", start == 2 ? Number(k, "DelayedAutostart", 0) == 1 ? "delayed" : "auto" : start == 4 ? "disabled" : "manual")
                .Set("triggered", triggered).Set("running", now != null && now.State != ServiceControl.STOPPED)
                .Set("pid", now == null || now.Pid == 0 ? null : (object)(long)now.Pid)
                .Set("windows", windows).Set("changeable", changeable).Set("why", why)
                // Of an approved service of Windows only this one change was checked (D20); ServiceRules takes no other.
                .Set("only", listed != null && changeable == "zgoda" ? listed.Start : null);
        }
    }
}
