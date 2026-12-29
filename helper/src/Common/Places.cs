// The fixed places of the helper. Never from environment variables: a program of the user's account can set them for the
// elevated programs too (HKCU\Environment), so „ProgramFiles” from there could be any folder.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class Places
    {
        static string windows;

        public static string Windows
        {
            get
            {
                if (windows == null)
                {
                    StringBuilder sb = new StringBuilder(300);
                    uint n = Native.GetSystemWindowsDirectory(sb, 300);
                    if (n == 0 || n >= 300) throw new Win32Exception(Marshal.GetLastWin32Error());
                    windows = sb.ToString().TrimEnd('\\');
                }
                return windows;
            }
        }

        /// <summary>„C:”</summary>
        public static string SystemDrive { get { return Windows.Substring(0, 2); } }
        public static string System32 { get { return Windows + "\\System32"; } }

        static string Machine(string key, string name)
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey k = root.OpenSubKey(key))
            {
                string raw = k == null ? null : k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
                return raw == null ? null : Expand(raw);
            }
        }

        static string Expand(string raw)
        {
            foreach (string[] v in new[] { new[] { "%SystemDrive%", SystemDrive }, new[] { "%SystemRoot%", Windows }, new[] { "%windir%", Windows } })
            {
                int at;
                while ((at = raw.IndexOf(v[0], StringComparison.OrdinalIgnoreCase)) >= 0) raw = raw.Substring(0, at) + v[1] + raw.Substring(at + v[0].Length);
            }
            if (raw.IndexOf('%') >= 0 || raw.Length < 4 || raw[1] != ':' || raw[2] != '\\') throw new IOException("nieoczekiwana ścieżka systemowa: " + raw);
            return raw.TrimEnd('\\');
        }

        static string Need(string value, string what)
        {
            if (value == null) throw new IOException("brak w rejestrze: " + what);
            return value;
        }

        public static string ProgramFiles { get { return Need(Machine("SOFTWARE\\Microsoft\\Windows\\CurrentVersion", "ProgramFilesDir"), "ProgramFilesDir"); } }
        public static string ProgramData { get { return Need(Machine("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList", "ProgramData"), "ProgramData"); } }

        /// <summary>The user's folder of an account; null = the account has none on this computer.</summary>
        public static string Profile(string sid)
        {
            try { return Machine("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\" + sid, "ProfileImagePath"); }
            catch (IOException) { return null; }
        }

        /// <summary>The folders of the other accounts, as seen by this one.</summary>
        public static OtherAccounts OthersThan(string sid)
        {
            const string list = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList";
            List<string> others = new List<string>();
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey k = root.OpenSubKey(list))
                if (k != null)
                    foreach (string other in RegistryNames.Keys(k))
                    {
                        // Only people: the accounts of services have theirs inside Windows.
                        if (string.Equals(other, sid, StringComparison.OrdinalIgnoreCase) || !other.StartsWith("S-1-5-21-", StringComparison.Ordinal) && !other.StartsWith("S-1-12-1-", StringComparison.Ordinal)) continue;
                        string folder = Profile(other);
                        if (folder != null) others.Add(folder);
                    }
            return new OtherAccounts(Profile(sid), Need(Machine(list, "ProfilesDirectory"), "ProfilesDirectory"), others);
        }

        public static string Programs { get { return ProgramFiles + "\\" + Names.Folder; } }
        public static string Data { get { return ProgramData + "\\" + Names.Folder; } }
        public static string Scans { get { return Data + "\\scans"; } }
        public static string Tickets { get { return Data + "\\tickets"; } }
        public static string Journal { get { return Data + "\\journal"; } }
        public static string Seals { get { return Data + "\\seals"; } }
        public static string LogFolder { get { return Data + "\\log"; } }
        public static string Config { get { return Data + "\\config.json"; } }
        public static string ServiceExe { get { return Programs + "\\" + Names.ServiceExe; } }
        public static string PresentMon { get { return Programs + "\\" + Build.PresentMon; } }
        public static string AdminExe { get { return Programs + "\\" + Names.AdminExe; } }
        /// <summary>The copy only the measurement of a start runs; the window has its own beside itself.</summary>
        public static string AgentExe { get { return Programs + "\\" + Names.AgentExe; } }
    }
}
