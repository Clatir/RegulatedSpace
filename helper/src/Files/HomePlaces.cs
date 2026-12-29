// The facts for MoveRules: where this account, Windows, the programs, the services and the clouds keep their files. What
// cannot be read is left out: these are the reasons to say no early, and the quarantine looks at the original once more.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace RegulatedSpace.Files
{
    static class HomePlaces
    {
        const string CurrentVersion = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion", Uninstall = CurrentVersion + "\\Uninstall";

        /// <summary>Desktop, Documents, Downloads, Music, Pictures, Videos, Favorites, Links, Contacts, Saved Games, Searches, 3D Objects, Screenshots, Camera Roll, and the public ones.</summary>
        static readonly string[] KnownFolders =
        {
            "B4BFCC3A-DB2C-424C-B029-7FE99A87C641", "FDD39AD0-238F-46AF-ADB4-6C85480369C7", "374DE290-123F-4565-9164-39C4925E467B", "4BD8D571-6D19-48D3-BE97-422220080E43",
            "33E28130-4E1E-4676-835A-98395C3BC3BB", "18989B1D-99B5-455B-841C-AB7C74E4DDFC", "1777F761-68AD-4D8A-87BD-30B759FA33DD", "BFB9D5E0-C6A9-404C-B2B2-AE6DB6AF4968",
            "56784854-C6CB-462B-8169-88E350ACB882", "4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4", "7D1D3A04-DEBB-4115-95CF-2F29DA2920DA", "31C0DD25-9439-4F12-BF41-7FF4EDA38722",
            "B7BEDE81-DF94-4682-A7D8-57A52620B86F", "AB5FB87B-7CE2-4F83-915D-550846C9537B",
            "DFDF76A2-C82A-4D63-906A-5644AC457385", "C4AA340D-F20F-4863-AFEF-F87EF2E6BA25", "ED4824AF-DCE4-45A8-81E2-FC7965083634", "3D644C9B-1FB8-4F30-9B45-F670235F79C0",
            "3214FAB5-9757-4298-BB61-92A9DEAA44FF", "B6EBFB86-6907-413C-9AF7-4FC2ABF07CC5", "2400183A-6185-49FB-A2D8-4A392A602BA3"
        };

        [DllImport("shell32.dll")]
        static extern int SHGetKnownFolderPath(ref Guid id, uint flags, IntPtr token, out IntPtr path);

        /// <summary>The user's own folders and the public ones, wherever they are.</summary>
        public static List<string> Known()
        {
            List<string> all = new List<string>();
            foreach (string id in KnownFolders) Add(all, Full(Known(id)));
            return all;
        }

        /// <summary>The same as Windows says them: a folder „Dokumenty” may lie on a server.</summary>
        public static List<string> KnownAnywhere()
        {
            List<string> all = new List<string>();
            foreach (string id in KnownFolders) Add(all, Known(id));
            return all;
        }

        static string Known(string id)
        {
            // KF_FLAG_DONT_VERIFY: only the answer, nothing is created.
            const uint dontVerify = 0x4000;
            Guid g = new Guid(id);
            IntPtr p;
            int hr = SHGetKnownFolderPath(ref g, dontVerify, IntPtr.Zero, out p);
            try { return hr < 0 ? null : Marshal.PtrToStringUni(p); }
            finally { Marshal.FreeCoTaskMem(p); }
        }

        /// <summary>A path of the register made plain; null = not a path of a disk.</summary>
        static string Full(object value)
        {
            string s = value as string;
            if (s == null) return null;
            s = s.Trim().Trim('"').Replace('/', '\\');
            // `\\server\folder` too: the documents of a company account often lie there.
            bool server = s.Length > 4 && s[0] == '\\' && s[1] == '\\' && s[2] != '?' && s[2] != '.' && s.IndexOf('\\', 2) > 2;
            if (!server && (s.Length < 3 || s[1] != ':' || s[2] != '\\')) return null;
            try { return Path.GetFullPath(s).TrimEnd('\\'); }
            catch (ArgumentException) { return null; }
            catch (NotSupportedException) { return null; }
            catch (IOException) { return null; }
        }

        static void Add(List<string> all, string path)
        {
            if (path != null) all.Add(path);
        }

        /// <summary>Every subkey that can be opened.</summary>
        static void Each(RegistryKey root, string key, Action<string, RegistryKey> what)
        {
            try
            {
                using (RegistryKey top = root.OpenSubKey(key))
                {
                    if (top == null) return;
                    foreach (string name in RegistryNames.Keys(top))
                    {
                        try
                        {
                            using (RegistryKey k = top.OpenSubKey(name)) if (k != null) what(name, k);
                        }
                        catch (System.Security.SecurityException) { }
                        catch (UnauthorizedAccessException) { }
                    }
                }
            }
            catch (System.Security.SecurityException) { }
            catch (UnauthorizedAccessException) { }
        }

        public static MovePlaces Read(string owner)
        {
            MovePlaces p = new MovePlaces();
            p.Windows = Places.Windows;
            p.ProgramData = Places.ProgramData;
            p.Profile = Places.Profile(owner);
            using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey machine32 = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            {
                using (RegistryKey k = machine.OpenSubKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList")) p.Users = Full(k == null ? null : k.GetValue("ProfilesDirectory"));
                using (RegistryKey k = machine.OpenSubKey(CurrentVersion))
                    foreach (string name in new[] { "ProgramFilesDir", "ProgramFilesDir (x86)" }) Add(p.ProgramFiles, Full(k == null ? null : k.GetValue(name)));
                if (p.Users == null || p.Profile == null || p.ProgramFiles.Count == 0) throw new Refusal(Codes.Failed, "Nie udało się ustalić, gdzie Windows trzyma foldery kont i programów, więc nic nie zostało przeniesione.");

                Action<string, RegistryKey> program = delegate(string name, RegistryKey k)
                {
                    string folder = Full(k.GetValue("InstallLocation"));
                    if (folder != null) p.Programs.Add(new MovePlace(folder, ProgramFile.Text(k.GetValue("DisplayName") as string) ?? name));
                };
                Each(machine, Uninstall, program);
                Each(machine32, Uninstall, program);
                Each(Registry.CurrentUser, Uninstall, program);
                Each(machine, "SYSTEM\\CurrentControlSet\\Services", delegate(string name, RegistryKey k)
                {
                    string code = ServiceList.CodeOf(k);
                    if (code != null && !ServiceList.InWindows(code)) p.Services.Add(new MovePlace(code, ProgramFile.Text(k.GetValue("DisplayName") as string) ?? name));
                });
                Each(machine, CurrentVersion + "\\Explorer\\SyncRootManager", delegate(string name, RegistryKey k)
                {
                    using (RegistryKey roots = k.OpenSubKey("UserSyncRoots"))
                        if (roots != null) foreach (string v in RegistryNames.Values(roots)) Add(p.Synced, Full(roots.GetValue(v)));
                });
            }
            Each(Registry.CurrentUser, "Software\\Microsoft\\OneDrive\\Accounts", delegate(string name, RegistryKey k) { Add(p.Synced, Full(k.GetValue("UserFolder"))); });
            p.Known.AddRange(Known());
            foreach (long pid in ProcessTable.Read().Keys)
            {
                string path = pid <= 4 ? null : ProcessTable.PathOf(pid);
                if (path != null && !ServiceList.InWindows(path)) p.Running.Add(new MovePlace(path, path.Substring(path.LastIndexOf('\\') + 1)));
            }
            return p;
        }

        /// <summary>The first of these marks beside or above this path; null = there is none.</summary>
        public static string MarkAbove(string path, IEnumerable<string> marks)
        {
            for (int cut = path.LastIndexOf('\\'); cut > 0; cut = path.LastIndexOf('\\', cut - 1))
            {
                string folder = "\\\\?\\" + path.Substring(0, cut) + "\\";
                foreach (string mark in marks) if (File.Exists(folder + mark) || Directory.Exists(folder + mark)) return mark;
            }
            return null;
        }

        /// <summary>A folder above this path is a repository without a working folder, which has no mark but all of these.</summary>
        public static bool InBareRepository(string path)
        {
            for (int cut = path.LastIndexOf('\\'); cut > 0; cut = path.LastIndexOf('\\', cut - 1))
            {
                string folder = "\\\\?\\" + path.Substring(0, cut) + "\\";
                if (Array.TrueForAll(QuarantineRules.BareMarks, delegate(string mark) { return File.Exists(folder + mark) || Directory.Exists(folder + mark); })) return true;
            }
            return false;
        }
    }
}
