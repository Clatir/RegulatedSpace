// The start of a service: read from the register as it is written there, changed through Windows' service manager, which
// keeps its own copy in memory. What the manager writes in other words is put back byte for byte afterwards.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class ServiceSettings
    {
        public const string Root = "SYSTEM\\CurrentControlSet\\Services";
        /// <summary>The word of the protocol for a start that never happens.</summary>
        public const string Off = "disabled";
        const string None = "-";
        public const int StartOff = 4;
        const uint NO_CHANGE = 0xFFFFFFFF, DEMAND_START = 3;
        const int CONFIG_DELAYED_AUTO_START = 3;

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool ChangeServiceConfig(ServiceHandle service, uint type, uint start, uint error, string command, string group, IntPtr tag, string dependencies, string account, string password, string display);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "ChangeServiceConfig2W")]
        static extern bool ChangeDelay(ServiceHandle service, int level, ref int delayed);

        /// <summary>A name that is one key below the services, and nothing else.</summary>
        public static bool ValidKey(string key)
        {
            if (string.IsNullOrEmpty(key) || key.Length > 256) return false;
            foreach (char c in key) if (c == '\\' || c == '/' || char.IsControl(c)) return false;
            return true;
        }

        static string PathOf(string key)
        {
            if (!ValidKey(key)) throw new Refusal(Codes.Argument, "Nieprawidłowa nazwa usługi.");
            // CurrentControlSet is itself a link; Select says which one it is.
            int? now = RawKey.AsNumber(RawKey.Get(RawKey.Machine, null, "SYSTEM\\Select", "Current"));
            if (now == null) throw new Refusal(Codes.Failed, "Windows nie podał, które ustawienia usług są w użyciu.");
            return "SYSTEM\\ControlSet" + now.Value.ToString("000", System.Globalization.CultureInfo.InvariantCulture) + "\\Services\\" + key;
        }

        /// <summary>`Start|DelayedAutostart` as RawKey writes them, „-” for a value that is not there; null = no such service.</summary>
        public static string Now(string key)
        {
            using (SafeRegistryHandle k = RawKey.Open(RawKey.Machine, null, PathOf(key), RawKey.Read, false))
                return k == null ? null : (RawKey.Get(k, "Start") ?? None) + "|" + (RawKey.Get(k, "DelayedAutostart") ?? None);
        }

        static string Raw(string setting, int part)
        {
            string s = setting.Split('|')[part];
            return s == None ? null : s;
        }

        public static int Start(string setting) { return RawKey.AsNumber(Raw(setting, 0)) ?? -1; }
        public static bool Delayed(string setting) { return (RawKey.AsNumber(Raw(setting, 1)) ?? 0) == 1; }

        /// <summary>The same start, whatever words it is written in.</summary>
        public static bool Same(string a, string b)
        {
            return a != null && b != null && Start(a) == Start(b) && Delayed(a) == Delayed(b);
        }

        /// <summary>What will be written for `delayed`, `manual` or `disabled`, for the journal.</summary>
        public static string Planned(string now, string start)
        {
            return start == "delayed" ? Raw(now, 0) + "|" + RawKey.OfNumber(1) : RawKey.OfNumber(start == Off ? StartOff : (int)DEMAND_START) + "|" + now.Split('|')[1];
        }

        /// <summary>Makes the service start as `setting` says, then its two values the same to the byte.</summary>
        public static void Put(string key, string setting)
        {
            string now = Now(key);
            if (now == null) throw new Refusal(Codes.Missing, "Nie ma już usługi „" + key + "”.");
            using (ServiceHandle manager = ServiceControl.OpenSCManager(null, null, ServiceControl.SC_MANAGER_CONNECT))
            {
                if (manager.IsInvalid) throw new Win32Exception();
                using (ServiceHandle s = ServiceControl.OpenService(manager, key, ServiceControl.CHANGE_CONFIG | ServiceControl.QUERY_CONFIG))
                {
                    if (s.IsInvalid) throw Failure(key);
                    if (Start(now) != Start(setting) && !ChangeServiceConfig(s, NO_CHANGE, (uint)Start(setting), NO_CHANGE, null, null, IntPtr.Zero, null, null, null, null)) throw Failure(key);
                    int delayed = Delayed(setting) ? 1 : 0;
                    if (Delayed(now) != Delayed(setting) && !ChangeDelay(s, CONFIG_DELAYED_AUTO_START, ref delayed)) throw Failure(key);
                }
            }
            if (Now(key) == setting) return;
            using (SafeRegistryHandle k = RawKey.Open(RawKey.Machine, null, PathOf(key), RawKey.Read | RawKey.Write, false))
            {
                if (k == null) throw new Refusal(Codes.Missing, "Nie ma już usługi „" + key + "”.");
                if (RawKey.Get(k, "Start") != Raw(setting, 0)) RawKey.Set(k, "Start", Raw(setting, 0));
                if (RawKey.Get(k, "DelayedAutostart") != Raw(setting, 1)) RawKey.Set(k, "DelayedAutostart", Raw(setting, 1));
            }
        }

        static Refusal Failure(string key)
        {
            Win32Exception e = new Win32Exception(Marshal.GetLastWin32Error());
            // Programs that guard themselves (antiviruses) take this right away from everybody.
            if (e.NativeErrorCode == 5) return new Refusal(Codes.Refused, "Windows nie pozwala zmienić usługi „" + key + "”: jej program na to nie zezwala.");
            return new Refusal(Codes.Failed, "Windows nie zmienił usługi „" + key + "”: " + e.Message);
        }
    }
}
