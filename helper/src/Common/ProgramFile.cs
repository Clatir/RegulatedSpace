// From a command line in the register to the program it starts, and who made that program. Nothing is run here.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public static class ProgramFile
    {
        [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
        static extern int SHLoadIndirectString(string source, StringBuilder text, int size, IntPtr reserved);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern uint GetFileAttributes(string path);

        const int FileNotFound = 2, PathNotFound = 3;

        /// <summary>The program of a command line; null = not a file that is there. Unquoted paths with spaces are tried the way Windows tries them.</summary>
        public static string Of(string command) { return Of(command, null); }

        /// <summary>`places`: nothing is looked for through a link that leads to a network, because that could take half a minute.</summary>
        public static string Of(string command, RealPlace places)
        {
            if (command == null) return null;
            string c = Environment.ExpandEnvironmentVariables(command.Trim());
            if (c.Length == 0) return null;
            // Services keep `\SystemRoot\…`, `\??\C:\…` and paths relative to the folder of Windows.
            if (c.StartsWith("\\??\\", StringComparison.Ordinal)) c = c.Substring(4);
            if (c.StartsWith("\\SystemRoot\\", StringComparison.OrdinalIgnoreCase)) c = Places.Windows + c.Substring(11);
            if (c.StartsWith("system32\\", StringComparison.OrdinalIgnoreCase)) c = Places.Windows + "\\" + c;
            if (c[0] == '"')
            {
                int end = c.IndexOf('"', 1);
                return end < 0 ? null : There(c.Substring(1, end - 1), places);
            }
            for (int at = c.IndexOf(' '); at >= 0; at = c.IndexOf(' ', at + 1))
            {
                string found = There(c.Substring(0, at), places);
                if (found != null) return found;
            }
            return There(c, places);
        }

        static string There(string path, RealPlace places)
        {
            try
            {
                if (path.IndexOf('\\') < 0)
                {
                    // A bare name is looked for by Windows in its own folders first; the user's PATH is not followed.
                    foreach (string dir in new[] { Places.System32, Places.Windows })
                        foreach (string ext in new[] { "", ".exe" })
                            if (File.Exists(dir + "\\" + path + ext)) return dir + "\\" + path + ext;
                    return null;
                }
                if (!Path.IsPathRooted(path) || path.StartsWith("\\\\", StringComparison.Ordinal)) return null;
                if (places != null && path.Length > 3 && path[1] == ':' && places.Of(Path.GetFullPath(path)) == null) return null;
                if (File.Exists(path)) return Path.GetFullPath(path);
                return File.Exists(path + ".exe") ? Path.GetFullPath(path + ".exe") : null;
            }
            catch (ArgumentException) { return null; }
            catch (NotSupportedException) { return null; }
            catch (PathTooLongException) { return null; }
        }

        /// <summary>
        /// The command names a file of a disk of this computer and Windows says that the file is not there. false also when nobody
        /// knows: a network, a disk that is not plugged in now, a folder this account may not look into.
        /// </summary>
        public static bool Gone(string command)
        {
            if (string.IsNullOrWhiteSpace(command) || Of(command) != null) return false;
            string c = Environment.ExpandEnvironmentVariables(command.Trim());
            string named = CommandLine.Named(c);
            if (named.Length < 4 || named[1] != ':' || named[2] != '\\' || Native.GetDriveType(named.Substring(0, 3)) != Native.DRIVE_FIXED) return false;
            foreach (string path in new[] { named, named + ".exe", c })
            {
                if (GetFileAttributes(path) != uint.MaxValue) return false;
                int why = Marshal.GetLastWin32Error();
                // 123: the whole command with its switches is not a name at all.
                if (why != FileNotFound && why != PathNotFound && !(why == 123 && path == c)) return false;
            }
            return true;
        }

        static FileVersionInfo Info(string file)
        {
            if (file == null) return null;
            try { return FileVersionInfo.GetVersionInfo(file); }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            catch (ArgumentException) { return null; }
        }

        static string Clean(string s) { return s == null || s.Trim().Length == 0 ? null : s.Trim(); }

        /// <summary>What the file says about its maker; not proof (no signature is checked), so it only describes and warns.</summary>
        public static string Publisher(string file)
        {
            FileVersionInfo i = Info(file);
            return i == null ? null : Clean(i.CompanyName);
        }

        public static string Title(string file)
        {
            FileVersionInfo i = Info(file);
            return i == null ? null : Clean(i.FileDescription) ?? Clean(i.ProductName);
        }

        /// <summary>`@%SystemRoot%\system32\x.dll,-100` and `@{Package?ms-resource://…}` → the text in the language of Windows.</summary>
        public static string Text(string raw)
        {
            raw = Clean(raw);
            if (raw == null || raw[0] != '@') return raw;
            StringBuilder sb = new StringBuilder(2048);
            return SHLoadIndirectString(raw, sb, sb.Capacity, IntPtr.Zero) == 0 ? Clean(sb.ToString()) : null;
        }
    }
}
