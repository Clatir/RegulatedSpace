// startup.other: the rarer places Windows starts programs from, which Task Manager does not show: RunOnce (once, at the
// next logon), the policies and what Winlogon starts instead of or beside the usual. Only read: this program changes none.
using System;
using System.Collections.Generic;
using System.Security;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class StartupOther
    {
        const string Current = "Software\\Microsoft\\Windows\\CurrentVersion\\", Logon = "Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon";

        public static void Fill(JObj r)
        {
            List<object> entries = new List<object>(), gaps = new List<object>();
            Try("once-user", gaps, delegate() { Key(entries, "once-user", RegistryHive.CurrentUser, RegistryView.Registry64, Current + "RunOnce"); });
            Try("once-machine", gaps, delegate() { Key(entries, "once-machine", RegistryHive.LocalMachine, RegistryView.Registry64, Current + "RunOnce"); });
            Try("once-machine-32", gaps, delegate() { Key(entries, "once-machine-32", RegistryHive.LocalMachine, RegistryView.Registry32, Current + "RunOnce"); });
            Try("policy-user", gaps, delegate() { Key(entries, "policy-user", RegistryHive.CurrentUser, RegistryView.Registry64, Current + "Policies\\Explorer\\Run"); });
            Try("policy-machine", gaps, delegate() { Key(entries, "policy-machine", RegistryHive.LocalMachine, RegistryView.Registry64, Current + "Policies\\Explorer\\Run"); });
            Try("logon", gaps, delegate()
            {
                Winlogon(entries, "logon-shell-user", RegistryHive.CurrentUser, "Shell", Places.Windows + "\\explorer.exe");
                Winlogon(entries, "logon-shell", RegistryHive.LocalMachine, "Shell", Places.Windows + "\\explorer.exe");
                Winlogon(entries, "logon-init", RegistryHive.LocalMachine, "Userinit", Places.System32 + "\\userinit.exe");
            });
            r.Set("entries", entries).Set("gaps", gaps);
        }

        static void Try(string place, List<object> gaps, Action read)
        {
            try { read(); }
            catch (SecurityException) { gaps.Add("Windows nie pozwala odczytać części autostartu (" + place + ")."); }
            catch (UnauthorizedAccessException) { gaps.Add("Windows nie pozwala odczytać części autostartu (" + place + ")."); }
        }

        static JObj Row(string source, string name, string command)
        {
            string program = ProgramFile.Of(command);
            return new JObj().Set("id", source + ":" + name).Set("source", source).Set("name", ProgramFile.Title(program) ?? name).Set("command", command)
                .Set("program", program).Set("publisher", ProgramFile.MakerOf(program).Name).Set("gone", ProgramFile.Gone(command));
        }

        static void Key(List<object> entries, string source, RegistryHive hive, RegistryView view, string key)
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(hive, view))
            using (RegistryKey k = root.OpenSubKey(key))
            {
                if (k == null) return;
                foreach (string name in RegistryNames.Values(k))
                {
                    string command = k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
                    if (name.Length > 0 && !string.IsNullOrWhiteSpace(command)) entries.Add(Row(source, name, command));
                }
            }
        }

        /// <summary>A list of programs with commas between them. Only what Windows does not put there itself is an entry.</summary>
        static void Winlogon(List<object> entries, string source, RegistryHive hive, string name, string usual)
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
            using (RegistryKey k = root.OpenSubKey(Logon))
            {
                string value = k == null ? null : k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
                if (value == null) return;
                foreach (string part in value.Split(','))
                {
                    string command = part.Trim();
                    // `explorer.exe` alone and with its whole path are the same; with anything after it, it is not the usual one.
                    string bare = Environment.ExpandEnvironmentVariables(command).Trim('"');
                    if (bare.Length == 0 || string.Equals(bare, usual, StringComparison.OrdinalIgnoreCase) || string.Equals(bare, usual.Substring(usual.LastIndexOf('\\') + 1), StringComparison.OrdinalIgnoreCase)) continue;
                    entries.Add(Row(source, command, command));
                }
            }
        }
    }
}
