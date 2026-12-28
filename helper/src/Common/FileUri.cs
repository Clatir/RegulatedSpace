// `file:///C:/Program%20Files/…` → the path. Not with System.Uri: its first use reads the settings of .NET from the disk, and
// the service asks as its client, for whom the letters of disks may lead elsewhere (AsClient).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public static class FileUri
    {
        const string Start = "file:///";

        /// <summary>null = not a file on a disk of this computer.</summary>
        public static string PathOf(string uri)
        {
            if (uri == null || !uri.StartsWith(Start, StringComparison.OrdinalIgnoreCase)) return null;
            string s = uri.Substring(Start.Length);
            List<byte> b = new List<byte>();
            for (int i = 0; i < s.Length; i++)
            {
                byte code;
                if (s[i] == '%' && i + 2 < s.Length && byte.TryParse(s.Substring(i + 1, 2), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out code))
                {
                    b.Add(code);
                    i += 2;
                    continue;
                }
                int length = char.IsHighSurrogate(s[i]) && i + 1 < s.Length ? 2 : 1;
                b.AddRange(Encoding.UTF8.GetBytes(s.Substring(i, length)));
                i += length - 1;
            }
            string path = Encoding.UTF8.GetString(b.ToArray()).Replace('/', '\\');
            return path.Length > 3 && path[1] == ':' && path[2] == '\\' ? path : null;
        }
    }
}
