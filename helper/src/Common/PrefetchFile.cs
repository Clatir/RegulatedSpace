// One unpacked file of Prefetch (versions 30 and 31, Windows 10 and 11). Pure: any bytes give an answer or null.
using System;
using System.Collections.Generic;
using System.Text;

namespace RegulatedSpace
{
    public sealed class PrefetchFile
    {
        public string Name;
        /// <summary>`\VOLUME{…}\…`, null when the list of files does not hold the program itself.</summary>
        public string Path;
        /// <summary>ms UTC of the last of up to eight starts.</summary>
        public long LastRun = -1;

        const int LongestName = 29;

        public static PrefetchFile Parse(byte[] b)
        {
            if (b.Length < 0xC4 || b[4] != 'S' || b[5] != 'C' || b[6] != 'C' || b[7] != 'A') return null;
            int version = BitConverter.ToInt32(b, 0);
            if (version != 30 && version != 31) return null;
            PrefetchFile p = new PrefetchFile();
            string name = Encoding.Unicode.GetString(b, 16, 60);
            int end = name.IndexOf('\0');
            p.Name = end < 0 ? name : name.Substring(0, end);
            if (p.Name.Length == 0) return null;
            for (int i = 0; i < 8; i++)
            {
                long t = BitConverter.ToInt64(b, 0x80 + i * 8);
                if (t > 0 && t < DateTime.MaxValue.ToFileTimeUtc()) p.LastRun = Math.Max(p.LastRun, (DateTime.FromFileTimeUtc(t).Ticks - 621355968000000000) / 10000);
            }
            long at = BitConverter.ToUInt32(b, 0x64), size = BitConverter.ToUInt32(b, 0x68);
            if (at + size > b.Length) return p;
            string[] files = Encoding.Unicode.GetString(b, (int)at, (int)size).Split('\0');
            foreach (string f in files)
            {
                int slash = f.LastIndexOf('\\');
                if (slash < 0) continue;
                string last = f.Substring(slash + 1);
                // A longer name is cut in the header.
                if (string.Equals(last, p.Name, StringComparison.OrdinalIgnoreCase) || p.Name.Length >= LongestName && last.StartsWith(p.Name, StringComparison.OrdinalIgnoreCase))
                {
                    p.Path = f;
                    break;
                }
            }
            return p;
        }

        /// <summary>The path with a letter, or the bare name when the disk is not known.</summary>
        public string PathWith(IDictionary<string, string> letters)
        {
            // \VOLUME{01d5a1b2c3d4e5f6-9a8b7c6d}\…: the day the volume was made and its serial number.
            int close = Path == null ? -1 : Path.IndexOf('}');
            string letter;
            if (close < 9 || !Path.StartsWith("\\VOLUME{", StringComparison.OrdinalIgnoreCase) || !letters.TryGetValue(Path.Substring(close - 8, 8), out letter)) return Name;
            return letter + Path.Substring(close + 1);
        }
    }
}
