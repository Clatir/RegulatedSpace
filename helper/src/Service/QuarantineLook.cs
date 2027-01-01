// What the rules of the quarantine have to know about this computer: where Windows, accounts, programs, services and clouds
// have their folders, and what runs now. The texts come also from places the account can write to: they are compared with
// paths, so an entry that lies can protect more, not less.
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

        /// <summary>
        /// The places nothing is taken from and nothing is put back to: all that QuarantineRules.PlaceReason and SystemReason ask
        /// about. Quick, for every question about a size; who uses a place is in `Uses`.
        /// </summary>
        public static QuarantineFacts Closed(string owner)
        {
            QuarantineFacts f = new QuarantineFacts();
            f.Windows = Places.Windows;
            f.ProgramData = Places.ProgramData;
            f.Profile = Places.Profile(owner);
            QuarantineNames names = new QuarantineNames(f);
            using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey users = RegistryKey.OpenBaseKey(RegistryHive.Users, RegistryView.Registry64))
            using (RegistryKey user = users.OpenSubKey(owner))
            {
                using (RegistryKey k = machine.OpenSubKey(CurrentVersion))
                    foreach (string name in new[] { "ProgramFilesDir", "ProgramFilesDir (x86)", "ProgramW6432Dir" })
                    {
                        string p = names.Place(Text(k, name));
                        if (p != null && !f.ProgramFiles.Contains(p)) f.ProgramFiles.Add(p);
                    }
                Accounts(machine, owner, f, names);
                f.Own.Add(Places.Programs);
                f.Own.Add(Places.Data);
                Synced(machine, user, f, names);
            }
            return f;
        }

        /// <summary>
        /// Who uses what: the rest QuarantineRules.Reason asks about. Only before something is taken, because it reads every
        /// installed program, game, service, running program and scheduled task. `f` is from `Closed`.
        /// </summary>
        public static void Uses(QuarantineFacts f, string owner)
        {
            // Each writes lists of its own. The window waits for this before every part of what it takes.
            Action<QuarantineNames>[] all = { delegate(QuarantineNames n) { Installed(f, owner, n); }, delegate(QuarantineNames n) { Services(f, n); }, delegate(QuarantineNames n) { Tasks(f, n); } };
            AtOnce.Each(all.Length, delegate(int i) { all[i](new QuarantineNames(f)); });
            // Last: a program that starts while the rest is read is seen as well.
            Running(f);
        }

        static void Installed(QuarantineFacts f, string owner, QuarantineNames names)
        {
            using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey machine32 = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            using (RegistryKey users = RegistryKey.OpenBaseKey(RegistryHive.Users, RegistryView.Registry64))
            using (RegistryKey user = users.OpenSubKey(owner))
            {
                foreach (RegistryKey root in new[] { machine, machine32, user }) if (root != null) Programs(root, f, names);
                QuarantineGames.Add(machine32, user, f, names);
            }
        }

        /// <summary>
        /// The programs of the scheduled tasks. A scheduler that does not answer starts no task either, so nothing is lost without
        /// its list.
        /// </summary>
        static void Tasks(QuarantineFacts f, QuarantineNames names)
        {
            try
            {
                foreach (string[] task in TaskWatch.Commands())
                {
                    string program = Exe(task[1], names);
                    Note(program == null || program.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? f.Tasks : f.Scripts, program, task[0], f, names);
                    foreach (string script in QuarantineTexts.Programs(task[2])) Note(f.Scripts, names.Place(script), task[0], f, names);
                    Note(f.Starts, names.Place(task[3]), task[0], f, names);
                }
            }
            catch (COMException e) { Log.Warn("zaplanowane zadania: " + e.Message); }
            catch (IOException e) { Log.Warn("zaplanowane zadania: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("zaplanowane zadania: " + e.Message); }
        }

        /// <summary>A place that can never be asked about need not be known.</summary>
        static void Note(List<QuarantinePlace> into, string place, string name, QuarantineFacts f, QuarantineNames names)
        {
            if (place != null && MayGo(place, f)) names.Note(into, place, name);
        }

        /// <summary>Only whose folder is whose: quick, for a list.</summary>
        public static QuarantineFacts Accounts(string owner)
        {
            QuarantineFacts f = new QuarantineFacts();
            f.Windows = Places.Windows;
            f.ProgramData = Places.ProgramData;
            f.Profile = Places.Profile(owner);
            using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) Accounts(machine, owner, f, new QuarantineNames(f));
            return f;
        }

        internal static string Text(RegistryKey k, string name)
        {
            return k == null ? null : k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
        }

        /// <summary>One key after another; a key that cannot be read is passed over.</summary>
        internal static void Each(RegistryKey root, string path, Action<string, RegistryKey> look)
        {
            using (RegistryKey k = root.OpenSubKey(path))
            {
                if (k == null) return;
                foreach (string name in RegistryNames.Keys(k))
                {
                    try { using (RegistryKey one = k.OpenSubKey(name)) if (one != null) look(name, one); }
                    catch (SecurityException) { }
                    catch (UnauthorizedAccessException) { }
                    catch (IOException) { }
                }
            }
        }

        static void Accounts(RegistryKey machine, string owner, QuarantineFacts f, QuarantineNames names)
        {
            using (RegistryKey k = machine.OpenSubKey(Profiles)) f.Users = names.Place(Text(k, "ProfilesDirectory"));
            if (f.Users == null) f.Users = Places.SystemDrive + "\\Users";
            Each(machine, Profiles, delegate(string sid, RegistryKey k)
            {
                string p = names.Place(Text(k, "ProfileImagePath"));
                if (p != null && !string.Equals(sid, owner, StringComparison.OrdinalIgnoreCase) && !string.Equals(p, f.Profile, StringComparison.OrdinalIgnoreCase)) names.Note(f.OtherProfiles, p);
            });
        }

        static void Synced(RegistryKey machine, RegistryKey user, QuarantineFacts f, QuarantineNames names)
        {
            Action<RegistryKey> values = delegate(RegistryKey k)
            {
                foreach (string name in RegistryNames.Values(k)) names.Note(f.Synced, names.Place(Text(k, name)));
            };
            Each(machine, CurrentVersion + "\\Explorer\\SyncRootManager", delegate(string name, RegistryKey k)
            {
                using (RegistryKey roots = k.OpenSubKey("UserSyncRoots")) if (roots != null) values(roots);
            });
            if (user == null) return;
            Each(user, "Software\\Microsoft\\OneDrive\\Accounts", delegate(string name, RegistryKey k)
            {
                names.Note(f.Synced, names.Place(Text(k, "UserFolder")));
            });
            Each(user, "Software\\SyncEngines\\Providers", delegate(string name, RegistryKey k)
            {
                foreach (string s in RegistryNames.Keys(k))
                    using (RegistryKey one = k.OpenSubKey(s)) names.Note(f.Synced, names.Place(Text(one, "MountPoint")));
            });
        }

        static string FolderOf(string file)
        {
            return file == null || file.LastIndexOf('\\') < 3 ? null : file.Substring(0, file.LastIndexOf('\\'));
        }

        static void Programs(RegistryKey root, QuarantineFacts f, QuarantineNames names)
        {
            Each(root, CurrentVersion + "\\Uninstall", delegate(string key, RegistryKey k)
            {
                string name = Text(k, "DisplayName");
                if (string.IsNullOrEmpty(name)) name = key;
                List<string> places = new List<string>();
                places.Add(names.Place(Text(k, "InstallLocation")));
                // Many programs leave that empty, but their icon and their uninstaller lie with them.
                string icon = Text(k, "DisplayIcon");
                if (icon != null)
                {
                    int comma = icon.LastIndexOf(',');
                    places.Add(FolderOf(names.Place(comma > 0 ? icon.Substring(0, comma) : icon)));
                }
                places.Add(FolderOf(Exe(Text(k, "UninstallString"), names)));
                foreach (string p in places) names.Note(f.Programs, p, name);
            });
        }

        /// <summary>The program of a command line, from the text alone: whether it is there does not matter.</summary>
        static string Exe(string command, QuarantineNames names)
        {
            if (string.IsNullOrEmpty(command)) return null;
            string c = command.Trim();
            if (c[0] == '"')
            {
                int end = c.IndexOf('"', 1);
                return end < 0 ? null : names.Place(c.Substring(1, end - 1));
            }
            foreach (string ending in new[] { ".exe", ".sys", ".dll" })
            {
                int at = c.IndexOf(ending, StringComparison.OrdinalIgnoreCase);
                if (at > 0) return names.Place(c.Substring(0, at + 4));
            }
            return names.Place(c);
        }

        /// <summary>Below the Windows folder only what is cleaned can be asked about, for example a driver a tool left in Temp.</summary>
        static bool MayGo(string file, QuarantineFacts f)
        {
            return !Protected.Within(file, f.Windows) || WindowsPlaces.Allowed(file, f.Windows, f.ProgramData);
        }

        static void Services(QuarantineFacts f, QuarantineNames names)
        {
            using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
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
                        string file = Exe(c, names);
                        Note(f.Services, file, shown, f, names);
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
            // Its description is a text from a file anybody may have made, but only a text. A program from a network has only its name.
            return file == null ? null : (ProgramFile.OnDisk(file) ? ProgramFile.Title(file) : null) ?? file.Substring(file.LastIndexOf('\\') + 1);
        }
    }
}
