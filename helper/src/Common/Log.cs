// adapted from RD helper/src/Common/Files.cs @ 36452d6
// A plain log file of a program with rights, in a folder only administrators can read: UTC times, never throws.
using System;
using System.Globalization;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class Log
    {
        const long Limit = 1024 * 1024;
        const uint OpenAlways = 4, ReadShared = 1, OpenReparsePoint = 0x200000;
        static string file;
        static readonly object Gate = new object();

        /// <summary>null = nothing is written any more.</summary>
        public static void Init(string path)
        {
            lock (Gate)
            {
                file = path;
                if (path == null) return;
                try
                {
                    FileInfo fi = new FileInfo(path);
                    if (fi.Exists && fi.Length > Limit)
                    {
                        string old = Path.ChangeExtension(path, ".old.log");
                        File.Delete(old);
                        File.Move(path, old);
                    }
                }
                catch { }
            }
        }

        static void Line(string level, string message)
        {
            lock (Gate)
            {
                if (file == null) return;
                string line = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture) + " " + level + " " + message.Replace("\r", " ").Replace("\n", " | ") + "\n";
                try
                {
                    // A client can cause lines at will: the file stops growing at twice the limit.
                    FileInfo fi = new FileInfo(file);
                    if (fi.Exists && fi.Length > 2 * Limit) return;
                    Append(file, new UTF8Encoding(false).GetBytes(line));
                }
                catch { }
            }
        }

        /// <summary>
        /// Never through a link: whoever gets rights to the folder while the program runs could have a program with every right
        /// write into a file of their choice.
        /// </summary>
        static void Append(string path, byte[] line)
        {
            using (SafeFileHandle h = Native.CreateFile(path, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, ReadShared, IntPtr.Zero, OpenAlways, OpenReparsePoint, IntPtr.Zero))
            {
                uint tag;
                if (h.IsInvalid || (Folders.Attributes(h, out tag) & Native.ATTR_REPARSE) != 0) return;
                using (FileStream f = new FileStream(h, FileAccess.Write, 4096, false))
                {
                    f.Seek(0, SeekOrigin.End);
                    f.Write(line, 0, line.Length);
                }
            }
        }

        public static void Info(string m) { Line("INFO", m); }
        public static void Warn(string m) { Line("WARN", m); }
        public static void Error(string m) { Line("ERROR", m); }
    }
}
