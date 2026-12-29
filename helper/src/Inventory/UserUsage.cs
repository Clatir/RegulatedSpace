// usage.user: when this account last started a program, as Explorer and the libraries of games wrote it down (D27).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class UserUsage
    {
        /// <summary>The list of programs; the one of shortcuts repeats it.</summary>
        const string Count = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count";

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);

        public static void Fill(JObj r)
        {
            List<object> traces = new List<object>(), coverage = new List<object>(), gaps = new List<object>();
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Count))
            {
                if (k == null) gaps.Add("Windows nie prowadzi na tym koncie spisu programów otwieranych z menu Start.");
                else foreach (string name in RegistryNames.Values(k))
                {
                    long at = LastRun(k.GetValue(name) as byte[]);
                    string program = at < 0 ? null : Place(Rot13(name));
                    if (program != null) traces.Add(Trace("userassist", program, at));
                }
            }
            bool library = false;
            foreach (Installed p in ProgramList.Read(new List<object>()))
            {
                library |= p.Source == "steam";
                if (p.LastPlayed > 0 && p.Folder != null) traces.Add(Trace("launcher", p.Folder + "\\", p.LastPlayed));
            }
            // Steam keeps the day of every game for as long as the game is installed.
            coverage.Add(new JObj().Set("source", "launcher").Set("since", library ? (object)0L : null));
            r.Set("traces", traces).Set("coverage", coverage).Set("gaps", gaps);
        }

        public static JObj Trace(string source, string program, long at) { return new JObj().Set("source", source).Set("program", program).Set("at", at); }

        /// <summary>A record of Windows 7 and later: 72 bytes, the time of the last start at 60.</summary>
        static long LastRun(byte[] b)
        {
            if (b == null || b.Length < 68) return -1;
            long t = BitConverter.ToInt64(b, 60);
            return t <= 0 || t > DateTime.MaxValue.ToFileTimeUtc() ? -1 : ProgramList.Ms(DateTime.FromFileTimeUtc(t));
        }

        public static string Rot13(string s)
        {
            StringBuilder sb = new StringBuilder(s.Length);
            foreach (char c in s) sb.Append(c >= 'a' && c <= 'z' ? (char)('a' + (c - 'a' + 13) % 26) : c >= 'A' && c <= 'Z' ? (char)('A' + (c - 'A' + 13) % 26) : c);
            return sb.ToString();
        }

        /// <summary>`{id of a folder}\app.exe` → the full path; an app of the Store stays as its name.</summary>
        static string Place(string name)
        {
            // The totals of the list itself.
            if (name.StartsWith("UEME_", StringComparison.Ordinal)) return null;
            if (name.Length < 39 || name[0] != '{' || name[37] != '}') return name;
            Guid id;
            if (!Guid.TryParse(name.Substring(0, 38), out id)) return name;
            string folder = KnownFolder(id);
            return folder == null ? null : folder + name.Substring(38);
        }

        /// <summary>Where Windows keeps a folder of this account now, also one the person moved; null = it does not say.</summary>
        public static string KnownFolder(Guid id)
        {
            IntPtr p;
            int r = SHGetKnownFolderPath(id, 0x4000, IntPtr.Zero, out p);
            string folder = r == 0 ? Marshal.PtrToStringUni(p) : null;
            Marshal.FreeCoTaskMem(p);
            return folder == null ? null : folder.TrimEnd('\\');
        }
    }
}
