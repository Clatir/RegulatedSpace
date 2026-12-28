// What a link on a disk says about where it leads, read from the bytes Windows keeps for it. Without any call of Windows:
// tests/unit/quarantine-rules.test.ts.
using System;
using System.Collections.Generic;
using System.Text;

namespace RegulatedSpace
{
    public static class LinkTarget
    {
        const uint MountPoint = 0xA0000003, Symbolic = 0xA000000C;
        /// <summary>The beginning of the name of a disk that is mounted in a folder.</summary>
        public const string VolumeName = "\\\\?\\Volume{";

        /// <summary>
        /// A full path with a letter, or one that begins with the name of a disk (VolumeName); null = a network, a device or a
        /// kind of link this program does not know. `folder` = where the link lies, for one written from there.
        /// </summary>
        public static string Of(byte[] b, int length, string folder)
        {
            if (length < 20) return null;
            uint tag = BitConverter.ToUInt32(b, 0);
            if (tag != MountPoint && tag != Symbolic) return null;
            int names = tag == Symbolic ? 20 : 16, at = names + BitConverter.ToUInt16(b, 8), size = BitConverter.ToUInt16(b, 10);
            if (size < 2 || at + size > length) return null;
            string text = Encoding.Unicode.GetString(b, at, size);
            if (tag == Symbolic && (BitConverter.ToUInt32(b, 16) & 1) != 0) return Whole(text[0] == '\\' ? folder.Substring(0, 2) + text : folder.TrimEnd('\\') + "\\" + text);
            if (!text.StartsWith("\\??\\", StringComparison.Ordinal)) return null;
            text = text.Substring(4);
            if (text.StartsWith("Volume{", StringComparison.OrdinalIgnoreCase)) return "\\\\?\\" + text;
            return Whole(text);
        }

        /// <summary>„C:\a\..\b\” → „C:\b”; null = no path with a letter.</summary>
        static string Whole(string path)
        {
            if (path.Length < 3 || path[1] != ':' || path[2] != '\\' || !((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z'))) return null;
            List<string> parts = new List<string>();
            foreach (string p in path.Substring(3).Split('\\'))
            {
                if (p.Length == 0 || p == ".") continue;
                if (p != "..") parts.Add(p);
                else if (parts.Count > 0) parts.RemoveAt(parts.Count - 1);
            }
            return path.Substring(0, 3) + string.Join("\\", parts.ToArray());
        }
    }
}
