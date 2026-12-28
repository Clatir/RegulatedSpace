// adapted from RD helper/src/Common/Files.cs @ 36452d6
// A plain log file of a program with rights, in a folder only administrators can read: UTC times, never throws.
using System;
using System.Globalization;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public static class Log
    {
        const long Limit = 1024 * 1024;
        static string file;
        static readonly object Gate = new object();

        public static void Init(string path)
        {
            lock (Gate)
            {
                file = path;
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
                    File.AppendAllText(file, line, new UTF8Encoding(false));
                }
                catch { }
            }
        }

        public static void Info(string m) { Line("INFO", m); }
        public static void Warn(string m) { Line("WARN", m); }
        public static void Error(string m) { Line("ERROR", m); }
    }
}
