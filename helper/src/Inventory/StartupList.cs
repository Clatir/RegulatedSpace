// startup.list: what starts with the account (D18, D19), from the same places and with the same state as Task Manager:
// the Run keys, both Startup folders and the apps of the Store. Where the switch lies: Explorer\StartupApproved.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace RegulatedSpace
{
    /// <summary>One of the places Windows starts programs from, and the place of its switches.</summary>
    public sealed class StartupPlace
    {
        public readonly string Source, Key, Approved;
        public readonly bool Machine;
        public readonly RegistryView View;

        StartupPlace(string source, bool machine, RegistryView view, string key, string approved)
        {
            Source = source;
            Machine = machine;
            View = view;
            Key = key;
            Approved = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\" + approved;
        }

        const string Run = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

        /// <summary>Key = null: a folder of shortcuts.</summary>
        public static readonly StartupPlace[] All =
        {
            new StartupPlace("run-user", false, RegistryView.Registry64, Run, "Run"),
            new StartupPlace("run-machine", true, RegistryView.Registry64, Run, "Run"),
            new StartupPlace("run-machine-32", true, RegistryView.Registry32, Run, "Run32"),
            new StartupPlace("folder-user", false, RegistryView.Registry64, null, "StartupFolder"),
            new StartupPlace("folder-common", true, RegistryView.Registry64, null, "StartupFolder")
        };

        public RegistryKey Hive() { return RegistryKey.OpenBaseKey(Machine ? RegistryHive.LocalMachine : RegistryHive.CurrentUser, View); }
        /// <summary>The switches lie in the 64-bit part also for 32-bit programs.</summary>
        public RegistryKey SwitchHive() { return RegistryKey.OpenBaseKey(Machine ? RegistryHive.LocalMachine : RegistryHive.CurrentUser, RegistryView.Registry64); }
        public string Folder() { return Environment.GetFolderPath(Machine ? Environment.SpecialFolder.CommonStartup : Environment.SpecialFolder.Startup); }

        /// <summary>The first byte: even = switched on. No entry = never switched, so it is on.</summary>
        public static bool On(byte[] value) { return value == null || value.Length == 0 || (value[0] & 1) == 0; }
    }

    public static class StartupList
    {
        const string AppData = "Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\SystemAppData";
        const string Packages = "Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages";

        public static void Fill(JObj r)
        {
            List<object> entries = new List<object>(), gaps = new List<object>();
            foreach (StartupPlace p in StartupPlace.All)
            {
                try
                {
                    if (p.Key != null) FromKey(p, entries);
                    else FromFolder(p, entries, gaps);
                }
                catch (System.Security.SecurityException) { gaps.Add("Windows nie pozwala odczytać części autostartu (" + p.Source + ")."); }
                catch (UnauthorizedAccessException) { gaps.Add("Windows nie pozwala odczytać części autostartu (" + p.Source + ")."); }
            }
            try { FromStore(entries); }
            catch (System.Security.SecurityException) { gaps.Add("Nie udało się odczytać autostartu aplikacji ze Sklepu."); }
            catch (UnauthorizedAccessException) { gaps.Add("Nie udało się odczytać autostartu aplikacji ze Sklepu."); }
            r.Set("entries", entries).Set("gaps", gaps);
        }

        static byte[] Switch(StartupPlace p, string name)
        {
            using (RegistryKey hive = p.SwitchHive())
            using (RegistryKey k = hive.OpenSubKey(p.Approved))
                return k == null ? null : k.GetValue(name) as byte[];
        }

        static JObj Row(string source, string name, string shown, string command, string program, bool on, bool gone)
        {
            Maker maker = ProgramFile.MakerOf(program);
            Guarded guard = Guarded.Find(null, program, ProgramFile.LongIn(command), maker);
            return new JObj().Set("id", source + ":" + name).Set("name", shown).Set("program", program).Set("publisher", maker.Name)
                .Set("protected", guard == null ? null : guard.ToJson()).Set("changeId", null)
                .Set("source", source).Set("command", command).Set("enabled", on).Set("delayMinutes", null).Set("gone", gone);
        }

        static void FromKey(StartupPlace p, List<object> entries)
        {
            using (RegistryKey hive = p.Hive())
            using (RegistryKey k = hive.OpenSubKey(p.Key))
            {
                if (k == null) return;
                foreach (string name in RegistryNames.Values(k))
                {
                    string command = k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
                    // Windows runs neither the default value nor an empty one.
                    if (name.Length == 0 || command == null || command.Trim().Length == 0) continue;
                    string program = ProgramFile.Of(command);
                    entries.Add(Row(p.Source, name, ProgramFile.Title(program) ?? name, command, program, StartupPlace.On(Switch(p, name)), ProgramFile.Gone(command)));
                }
            }
        }

        static void FromFolder(StartupPlace p, List<object> entries, List<object> gaps)
        {
            string folder = p.Folder();
            if (folder.Length == 0 || !Directory.Exists(folder)) return;
            foreach (string file in Directory.GetFiles(folder))
            {
                string name = Path.GetFileName(file);
                if (string.Equals(name, "desktop.ini", StringComparison.OrdinalIgnoreCase)) continue;
                string target = file, arguments = "";
                if (name.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) && !Shortcut(file, out target, out arguments))
                {
                    gaps.Add("Nie udało się odczytać skrótu „" + name + "” w folderze Autostart.");
                    target = file;
                }
                string program = File.Exists(target) ? ProgramFile.Long(target) : null;
                entries.Add(Row(p.Source, name, ProgramFile.Title(program) ?? Path.GetFileNameWithoutExtension(name), arguments.Length == 0 ? target : target + " " + arguments, program, StartupPlace.On(Switch(p, name)), ProgramFile.Gone("\"" + target + "\"")));
            }
        }

        /// <summary>Reads a shortcut without following it: the shell would otherwise look for a moved target, also on a network.</summary>
        static bool Shortcut(string file, out string target, out string arguments)
        {
            target = file;
            arguments = "";
            object shell = null, link = null;
            try
            {
                shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                link = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { file });
                string t = link.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, link, null) as string;
                arguments = link.GetType().InvokeMember("Arguments", BindingFlags.GetProperty, null, link, null) as string ?? "";
                if (string.IsNullOrEmpty(t)) return false;
                target = Environment.ExpandEnvironmentVariables(t);
                return true;
            }
            catch (COMException) { return false; }
            catch (TargetInvocationException) { return false; }
            catch (ArgumentException) { return false; }
            finally
            {
                if (link != null) Marshal.ReleaseComObject(link);
                if (shell != null) Marshal.ReleaseComObject(shell);
            }
        }

        static void FromStore(List<object> entries)
        {
            Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            using (RegistryKey packages = Registry.CurrentUser.OpenSubKey(Packages))
            {
                if (packages != null)
                {
                    foreach (string full in RegistryNames.Keys(packages))
                    {
                        // Name_Version_Architecture_Resource_Publisher → Name_Publisher
                        string[] part = full.Split('_');
                        if (part.Length != 5) continue;
                        using (RegistryKey k = packages.OpenSubKey(full))
                        {
                            string family = part[0] + "_" + part[4], shown = k == null ? null : ProgramList.StoreText(k.GetValue("DisplayName") as string, full, part[0]);
                            // Without a name of its own it still starts with Windows: then the name of its package stands for it. An older
                            // version and a part with the pictures or a language have no name, and say nothing of the one that has.
                            if (shown != null || !names.ContainsKey(family)) names[family] = shown ?? part[0];
                        }
                    }
                }
            }
            using (RegistryKey apps = Registry.CurrentUser.OpenSubKey(AppData))
            {
                if (apps == null) return;
                foreach (string family in RegistryNames.Keys(apps))
                {
                    // Leftovers of an app that is gone keep their switch.
                    string shown;
                    if (!names.TryGetValue(family, out shown)) continue;
                    using (RegistryKey app = apps.OpenSubKey(family))
                    {
                        if (app == null) continue;
                        foreach (string task in RegistryNames.Keys(app))
                        {
                            using (RegistryKey k = app.OpenSubKey(task))
                            {
                                object state = k == null ? null : k.GetValue("State");
                                // StartupTaskState: 0 off, 1 off by the user, 2 on, 3 off by policy, 4 on by policy.
                                if (state is int) entries.Add(Row("store", family + "\\" + task, shown, family + "!" + task, null, (int)state == 2 || (int)state == 4, false));
                            }
                        }
                    }
                }
            }
        }
    }
}
