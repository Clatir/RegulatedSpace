// From a command line in the register to the program it starts, and who made that program. Nothing is run here.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace RegulatedSpace
{
    public static class ProgramFile
    {
        /// <summary>ERROR_CANT_ACCESS_FILE.</summary>
        const int CantAccessFile = unchecked((int)0x80070780);
        /// <summary>ERROR_SHARING_VIOLATION.</summary>
        const int InUse = unchecked((int)0x80070020);

        [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
        static extern int SHLoadIndirectString(string source, StringBuilder text, int size, IntPtr reserved);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern uint GetFileAttributes(string path);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern int GetLongPathName(string path, StringBuilder full, int size);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern int GetFullPathName(string path, int size, StringBuilder full, IntPtr name);

        const int FileNotFound = 2, PathNotFound = 3;

        /// <summary>The program of a command line; null = not a file that is there. Unquoted paths with spaces are tried the way Windows tries them.</summary>
        public static string Of(string command) { return Of(command, null); }

        /// <summary>
        /// `places`: nothing is looked for through a link that leads to a network. That could take half a minute, and the service,
        /// which works as Windows itself, would greet that server with the account of the computer.
        /// </summary>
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
                if (!Path.IsPathRooted(path)) return null;
                // Made plain first: Windows reads `//server/share` as an address of a network too. The service works as Windows
                // itself, so only looking whether such a file is there would greet that server with the account of the computer.
                string full = Plain(path);
                if (full == null || full.Length < 4 || full[1] != ':' || (places != null && places.Of(full) == null)) return null;
                if (File.Exists(full)) return Long(full);
                return File.Exists(full + ".exe") ? Long(full + ".exe") : null;
            }
            catch (ArgumentException) { return null; }
            catch (NotSupportedException) { return null; }
            catch (PathTooLongException) { return null; }
        }

        /// <summary>
        /// Whether the one that starts is protected. `program`: its file, null = none was found; `named`: how the command calls it.
        /// Where nobody looked for it, nobody knows, and that is said.
        /// </summary>
        public static Guarded Guard(string program, string named, string command, RealPlace places)
        {
            Guarded g = Guarded.Find(null, program ?? named, LongIn(command), MakerOf(program));
            return program == null && places != null && Afar(named, places) ? Guarded.Stricter(g, Guarded.Afar) : g;
        }

        static bool Afar(string named, RealPlace places)
        {
            string full = named == null ? null : Plain(Environment.ExpandEnvironmentVariables(named));
            if (full == null || full.Length < 4) return false;
            return full[1] == ':' ? places.Of(full) == null : full.StartsWith("\\\\", StringComparison.Ordinal);
        }

        /// <summary>Only the text is changed. Path.GetFullPath looks up every name with „~”, also on a network.</summary>
        static string Plain(string path)
        {
            StringBuilder sb = new StringBuilder(path.Length + 1024);
            int n = GetFullPathName(path, sb.Capacity, sb, IntPtr.Zero);
            return n > 0 && n < sb.Capacity ? sb.ToString(0, n) : null;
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

        /// <summary>On a disk of this computer: the only files the service may open, for the same reason.</summary>
        public static bool OnDisk(string path)
        {
            return path != null && path.Length > 3 && path[1] == ':' && !OnNetwork(path);
        }

        public static bool OnNetwork(string path)
        {
            if (path == null || path.Length < 3) return false;
            if (path[1] == ':') return Native.GetDriveType(path.Substring(0, 2) + "\\") == Native.DRIVE_REMOTE;
            return path.StartsWith("\\\\", StringComparison.Ordinal) && path[2] != '?' && path[2] != '.';
        }

        /// <summary>
        /// Windows tells the file of a process the way it was started, and old programs write such names in the register:
        /// „C:\PROGRA~1\TAILSC~1\…” is in none of the folders the lists know.
        /// Unchanged when it cannot be looked up.
        /// </summary>
        public static string Long(string path)
        {
            const string Any = "\\\\?\\";
            if (path == null || path.IndexOf('~') < 0 || !OnDisk(path)) return path;
            StringBuilder sb = new StringBuilder(32768);
            int n = GetLongPathName(Any + path, sb, sb.Capacity);
            return n > Any.Length && n < sb.Capacity ? sb.ToString(Any.Length, n - Any.Length) : path;
        }

        /// <summary>Each up to the next one, with what stands between them: only its folders matter here.</summary>
        static readonly Regex Paths = new Regex("[a-z]:\\\\[^\"]*?(?=[a-z]:\\\\|\"|\\z)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        /// <summary>The same for the paths in a command that starts one program through another.</summary>
        public static string LongIn(string command)
        {
            if (command == null || command.IndexOf('~') < 0) return command;
            RealPlace places = new RealPlace(true);
            return Paths.Replace(command, delegate(Match m) { return m.Value.IndexOf('~') < 0 || places.Of(m.Value) == null ? m.Value : LongStart(m.Value); });
        }

        /// <summary>
        /// As much of it as there is: behind the name of a file there may be more („…\tray.dll,Start”), and the file itself may be
        /// gone while its folder still says whose it was.
        /// </summary>
        static string LongStart(string text)
        {
            for (int end = text.Length; end > 3; end = text.LastIndexOf('\\', end - 1))
            {
                string start = text.Substring(0, end), full = Long(start);
                if (full != start) return full + text.Substring(end);
            }
            return text;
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
                try { return MakerOf(file, false); }
                catch (IOException e) { if (e.HResult != InUse) throw; }
                return MakerOf(file, true);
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

        /// <summary>`written`: another program has it open for writing.</summary>
        static Maker MakerOf(string file, bool written)
        {
            // Windows calls a file it could not open one without a version. Held like this, it can be opened to the end of this.
            using (FileStream s = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete | (written ? FileShare.Write : 0)))
            {
                // A script, a shortcut, a document: no program, so no maker either.
                if (s.ReadByte() != 'M' || s.ReadByte() != 'Z') return Maker.Nobody;
                // Of a program that is being written Windows gives no version, as if it had none.
                if (written) return Maker.Unread;
                FileVersionInfo i = FileVersionInfo.GetVersionInfo(file);
                return new Maker(Clean(i.CompanyName), i.FileVersion);
            }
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
