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
        /// <summary>ERROR_CANT_ACCESS_FILE.</summary>
        const int CantAccessFile = unchecked((int)0x80070780);

        [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
        static extern int SHLoadIndirectString(string source, StringBuilder text, int size, IntPtr reserved);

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

        static FileVersionInfo Info(string file)
        {
            if (file == null) return null;
            try { return FileVersionInfo.GetVersionInfo(file); }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            catch (ArgumentException) { return null; }
        }

        static string Clean(string s) { return s == null || s.Trim().Length == 0 ? null : s.Trim(); }

        public static Maker MakerOf(string file)
        {
            if (file == null) return Maker.Nobody;
            try
            {
                // Windows calls a file it could not open one without a version. Held like this, it can be opened to the end of this,
                // and nobody is writing it.
                using (new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete))
                {
                    FileVersionInfo i = FileVersionInfo.GetVersionInfo(file);
                    return new Maker(Clean(i.CompanyName), i.FileVersion);
                }
            }
            catch (FileNotFoundException) { return Maker.Nobody; }
            catch (DirectoryNotFoundException) { return Maker.Nobody; }
            catch (DriveNotFoundException) { return Maker.Nobody; }
            // The name by which an app of the Store is started from outside: a sign to its package, with no content anybody can read.
            catch (IOException e) { return e.HResult == CantAccessFile ? Maker.Nobody : Maker.Unread; }
            catch (UnauthorizedAccessException) { return Maker.Unread; }
            catch (ArgumentException) { return Maker.Nobody; }
            catch (NotSupportedException) { return Maker.Nobody; }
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
