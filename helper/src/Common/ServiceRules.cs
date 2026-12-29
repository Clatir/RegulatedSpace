// Whether the start of a service may be changed, and how (D20, D22, D24). The service asks before it prepares a change and
// rs-admin asks again before it makes one. The agent's list (Inventory/ServiceList.cs) shows the same answers in advance;
// tests/windows/system-zmiany.spec.ts holds the two together.
using System;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public sealed class ServiceFacts
    {
        public string Key, Name, Program;
        /// <summary>null = not a protected program.</summary>
        public Guarded Guard;
        /// <summary>Only with Windows' consent window.</summary>
        public bool Consent;
        /// <summary>Of a service of Windows from the short list: what its change does.</summary>
        public string Effect;
        /// <summary>ServiceSettings.Now</summary>
        public string Now;
    }

    public static class ServiceRules
    {
        const int WIN32 = 0x30, CopyForUser = 0x80;

        static object Value(RegistryKey k, string name) { return k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames); }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        /// <summary>The file with the service's own code: for one that lives in svchost.exe its library.</summary>
        static string CodeOf(RegistryKey service)
        {
            RealPlace places = new RealPlace(true);
            string program = ProgramFile.Of(Value(service, "ImagePath") as string, places), dll = Value(service, "ServiceDll") as string;
            using (RegistryKey p = service.OpenSubKey("Parameters"))
                if (dll == null && p != null) dll = Value(p, "ServiceDll") as string;
            return ProgramFile.Of(dll, places) ?? program;
        }

        /// <summary>
        /// A service of Windows itself. Some lie in „Program Files\Windows …”, others only say in their file that they were built with
        /// it. One without a file counts too: nobody knows whose it is.
        /// </summary>
        public static bool OfWindows(string program, Maker maker)
        {
            if (program == null || maker.OfWindows) return true;
            foreach (string start in new[] { Places.Windows + "\\", Places.ProgramFiles + "\\Windows ", Places.ProgramFiles + " (x86)\\Windows " })
                if (program.StartsWith(start, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>
        /// Throws a Refusal with a sentence when this is not allowed. `start`: `delayed`, `manual` or `disabled`; null = only
        /// stopping it now, with the start as it is. `stop`: it is to stop at once as well.
        /// </summary>
        public static ServiceFacts Judge(string key, string start, bool stop)
        {
            if (!ServiceSettings.ValidKey(key)) throw new Refusal(Codes.Argument, "Nieprawidłowa nazwa usługi.");
            if (start != null && start != "delayed" && start != "manual" && start != ServiceSettings.Off) throw new Refusal(Codes.Argument, "Usługa może startować później, ręcznie albo wcale.");
            using (RegistryKey root = Registry.LocalMachine.OpenSubKey(ServiceSettings.Root))
            using (RegistryKey k = root.OpenSubKey(key))
            {
                object type = k == null ? null : Value(k, "Type");
                if (!(type is int)) throw new Refusal(Codes.Missing, "Nie ma usługi „" + key + "”.");
                if (((int)type & WIN32) == 0) throw No("To sterownik, a nie usługa programu. Program nie zmienia sterowników.");
                if (((int)type & CopyForUser) != 0) throw No("To kopia usługi, którą Windows tworzy przy każdym logowaniu.");
                ServiceFacts f = new ServiceFacts();
                // The name as the register writes it: the lists compare it letter by letter.
                foreach (string n in RegistryNames.Keys(root)) if (string.Equals(n, key, StringComparison.OrdinalIgnoreCase)) f.Key = n;
                f.Name = ProgramFile.Text(Value(k, "DisplayName") as string) ?? f.Key;
                f.Program = CodeOf(k);
                Maker maker = ProgramFile.MakerOf(f.Program);
                f.Guard = Guarded.Find(f.Key, f.Program, null, maker);
                if (f.Key.StartsWith("RegulatedSpaceHelper", StringComparison.OrdinalIgnoreCase)) throw No("To pomocnik programu RegulatedSpace. Startuje tylko wtedy, gdy program o to poprosi.");
                if (f.Guard != null && f.Guard.Never != null) throw f.Guard.Never;
                if (OfWindows(f.Program, maker))
                {
                    WindowsService listed = WindowsService.Find(f.Key);
                    if (listed == null) throw No(f.Program == null ? "Nie wiadomo, do jakiego programu należy ta usługa." : "To usługa Windowsa spoza sprawdzonej listy.");
                    if (!listed.Approved) throw No("Zmiana tej usługi Windowsa czeka na zatwierdzenie.");
                    // The owner said yes to this one start, not to stopping it: that is another thing, and nobody checked it.
                    if (stop || listed.Start != start) throw No("Dla tej usługi Windowsa sprawdzona jest tylko inna zmiana.");
                    f.Consent = true;
                    f.Effect = listed.Effect;
                }
                else f.Consent = f.Guard != null;
                f.Now = ServiceSettings.Now(f.Key);
                if (f.Now == null) throw new Refusal(Codes.Missing, "Nie ma usługi „" + key + "”.");
                return f;
            }
        }

        /// <summary>The program only takes starts away: what does not start by itself stays as it is.</summary>
        public static void NeedLess(ServiceFacts f, string start)
        {
            int now = ServiceSettings.Start(f.Now);
            if (start == ServiceSettings.Off)
            {
                if (now == 4) throw No("Ta usługa jest już wyłączona.");
                return;
            }
            if (now != 2) throw No("Ta usługa nie startuje sama, więc nie ma czego zmieniać.");
            if (start == "delayed" && ServiceSettings.Delayed(f.Now)) throw No("Ta usługa już startuje z opóźnieniem.");
        }
    }
}
