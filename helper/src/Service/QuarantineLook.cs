// What the rules of the quarantine have to know about this computer: where Windows, accounts, programs, services and clouds
// have their folders, and what runs now. Texts from the registry only, also from the account's part of it: they are compared
// with paths and never opened, so an entry that lies can protect more, not less.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class QuarantineLook
    {
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref uint size);

        const string CurrentVersion = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion";
        const string Profiles = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList";

        public static QuarantineFacts Facts(string owner)
        {
            QuarantineFacts f = new QuarantineFacts();
            f.Windows = Places.Windows;
            f.ProgramData = Places.ProgramData;
            f.Profile = Places.Profile(owner);
            using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey machine32 = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            using (RegistryKey users = RegistryKey.OpenBaseKey(RegistryHive.Users, RegistryView.Registry64))
            using (RegistryKey user = users.OpenSubKey(owner))
            {
                using (RegistryKey k = machine.OpenSubKey(CurrentVersion))
                    foreach (string name in new[] { "ProgramFilesDir", "ProgramFilesDir (x86)", "ProgramW6432Dir" })
                    {
                        string p = Place(Text(k, name));
                        if (p != null && !f.ProgramFiles.Contains(p)) f.ProgramFiles.Add(p);
                    }
                Accounts(machine, owner, f);
                f.Own.Add(Places.Programs);
                f.Own.Add(Places.Data);
                Synced(machine, user, f);
                foreach (RegistryKey root in new[] { machine, machine32, user }) if (root != null) Programs(root, f);
                Services(machine, f);
            }
            Running(f);
            return f;
        }

        static string Text(RegistryKey k, string name)
        {
            return k == null ? null : k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
        }

        /// <summary>A full path of a folder without what may stand around it; null = something else.</summary>
        static string Place(string raw)
        {
            if (raw == null) return null;
            string p = raw.Trim().Trim('"').Replace('/', '\\');
            foreach (string[] v in new[] { new[] { "%SystemDrive%", Places.SystemDrive }, new[] { "%SystemRoot%", Places.Windows }, new[] { "%windir%", Places.Windows } })
                if (p.StartsWith(v[0], StringComparison.OrdinalIgnoreCase)) p = v[1] + p.Substring(v[0].Length);
            if (p.StartsWith("\\\\?\\", StringComparison.Ordinal) || p.StartsWith("\\??\\", StringComparison.Ordinal)) p = p.Substring(4);
            if (p.Length < 3 || p[1] != ':' || p[2] != '\\' || p.IndexOf('%') >= 0 || p.IndexOf(':', 2) >= 0 || p.IndexOf("\\..", StringComparison.Ordinal) >= 0) return null;
            while (p.IndexOf("\\\\", StringComparison.Ordinal) >= 0) p = p.Replace("\\\\", "\\");
            return p.TrimEnd('\\', ' ').Length <= 2 ? p.Substring(0, 3) : p.TrimEnd('\\', ' ');
        }

        /// <summary>One key after another; a key that cannot be read is passed over.</summary>
        static void Each(RegistryKey root, string path, Action<string, RegistryKey> look)
        {
            using (RegistryKey k = root.OpenSubKey(path))
            {
                if (k == null) return;
                foreach (string name in k.GetSubKeyNames())
                {
                    try { using (RegistryKey one = k.OpenSubKey(name)) if (one != null) look(name, one); }
                    catch (SecurityException) { }
                    catch (UnauthorizedAccessException) { }
                    catch (IOException) { }
                }
            }
        }

        static void Accounts(RegistryKey machine, string owner, QuarantineFacts f)
        {
            using (RegistryKey k = machine.OpenSubKey(Profiles)) f.Users = Place(Text(k, "ProfilesDirectory"));
            if (f.Users == null) f.Users = Places.SystemDrive + "\\Users";
            Each(machine, Profiles, delegate(string sid, RegistryKey k)
            {
                string p = Place(Text(k, "ProfileImagePath"));
                if (p != null && !string.Equals(sid, owner, StringComparison.OrdinalIgnoreCase) && !string.Equals(p, f.Profile, StringComparison.OrdinalIgnoreCase)) f.OtherProfiles.Add(p);
            });
        }

        static void Synced(RegistryKey machine, RegistryKey user, QuarantineFacts f)
        {
            Action<RegistryKey> values = delegate(RegistryKey k)
            {
                foreach (string name in k.GetValueNames())
                {
                    string p = Place(Text(k, name));
                    if (p != null) f.Synced.Add(p);
                }
            };
            Each(machine, CurrentVersion + "\\Explorer\\SyncRootManager", delegate(string name, RegistryKey k)
            {
                using (RegistryKey roots = k.OpenSubKey("UserSyncRoots")) if (roots != null) values(roots);
            });
            if (user == null) return;
            Each(user, "Software\\Microsoft\\OneDrive\\Accounts", delegate(string name, RegistryKey k)
            {
                string p = Place(Text(k, "UserFolder"));
                if (p != null) f.Synced.Add(p);
            });
            Each(user, "Software\\SyncEngines\\Providers", delegate(string name, RegistryKey k)
            {
                foreach (string s in k.GetSubKeyNames())
                    using (RegistryKey one = k.OpenSubKey(s))
                    {
                        string p = Place(Text(one, "MountPoint"));
                        if (p != null) f.Synced.Add(p);
                    }
            });
        }

        static string FolderOf(string file)
        {
            return file == null || file.LastIndexOf('\\') < 3 ? null : file.Substring(0, file.LastIndexOf('\\'));
        }

        static void Programs(RegistryKey root, QuarantineFacts f)
        {
            Each(root, CurrentVersion + "\\Uninstall", delegate(string key, RegistryKey k)
            {
                string name = Text(k, "DisplayName");
                if (string.IsNullOrEmpty(name)) name = key;
                List<string> places = new List<string>();
                places.Add(Place(Text(k, "InstallLocation")));
                // Many programs leave that empty, but their icon and their uninstaller lie with them.
                string icon = Text(k, "DisplayIcon");
                if (icon != null)
                {
                    int comma = icon.LastIndexOf(',');
                    places.Add(FolderOf(Place(comma > 0 ? icon.Substring(0, comma) : icon)));
                }
                places.Add(FolderOf(Exe(Text(k, "UninstallString"))));
                foreach (string p in places) if (p != null) f.Programs.Add(new QuarantinePlace(p, name));
            });
        }

        /// <summary>The program of a command line, from the text alone: the file is not looked for.</summary>
        static string Exe(string command)
        {
            if (string.IsNullOrEmpty(command)) return null;
            string c = command.Trim();
            if (c[0] == '"')
            {
                int end = c.IndexOf('"', 1);
                return end < 0 ? null : Place(c.Substring(1, end - 1));
            }
            foreach (string ending in new[] { ".exe", ".sys", ".dll" })
            {
                int at = c.IndexOf(ending, StringComparison.OrdinalIgnoreCase);
                if (at > 0) return Place(c.Substring(0, at + 4));
            }
            return Place(c);
        }

        /// <summary>Below the Windows folder only what is cleaned can be asked about, for example a driver a tool left in Temp.</summary>
        static bool MayGo(string file, QuarantineFacts f)
        {
            return !Protected.Within(file, f.Windows) || WindowsPlaces.Allowed(file, f.Windows, f.ProgramData);
        }

        static void Services(RegistryKey machine, QuarantineFacts f)
        {
            Each(machine, "SYSTEM\\CurrentControlSet\\Services", delegate(string key, RegistryKey k)
            {
                string shown = Text(k, "DisplayName");
                if (string.IsNullOrEmpty(shown) || shown[0] == '@') shown = key;
                string dll = null;
                using (RegistryKey p = k.OpenSubKey("Parameters")) dll = Text(p, "ServiceDll");
                foreach (string raw in new[] { Text(k, "ImagePath"), dll })
                {
                    if (raw == null) continue;
                    string c = raw.Trim();
                    if (c.StartsWith("system32\\", StringComparison.OrdinalIgnoreCase)) continue;
                    if (c.StartsWith("\\SystemRoot\\", StringComparison.OrdinalIgnoreCase)) c = f.Windows + c.Substring("\\SystemRoot".Length);
                    string file = Exe(c);
                    if (file != null && MayGo(file, f)) f.Services.Add(new QuarantinePlace(file, shown));
                }
            });
        }

        static void Running(QuarantineFacts f)
        {
            foreach (System.Diagnostics.Process p in System.Diagnostics.Process.GetProcesses())
                using (p)
                {
                    string file = FileOf(p.Id);
                    if (file != null && MayGo(file, f)) f.Running.Add(new QuarantinePlace(file, file.Substring(file.LastIndexOf('\\') + 1)));
                }
        }

        static string FileOf(int pid)
        {
            const uint queryLimited = 0x1000;
            IntPtr h = Native.OpenProcess(queryLimited, false, (uint)pid);
            if (h == IntPtr.Zero) return null;
            try
            {
                StringBuilder sb = new StringBuilder(33000);
                uint n = (uint)sb.Capacity;
                return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString() : null;
            }
            finally { Native.CloseHandle(h); }
        }

        /// <summary>The program behind this process in words for the window; null = not known, or it is this one.</summary>
        public static string ProgramOf(int pid)
        {
            if (pid == (int)Native.GetCurrentProcessId()) return null;
            string file = FileOf(pid);
            // Its description is a text from a file anybody may have made, but only a text.
            return file == null ? null : ProgramFile.Title(file) ?? file.Substring(file.LastIndexOf('\\') + 1);
        }
    }
}
