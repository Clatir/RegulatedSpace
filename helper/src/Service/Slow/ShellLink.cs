// What a shortcut (.lnk) starts, read from its bytes ([MS-SHLLINK]). Not through the shell: that one runs a lot of code on a
// file any program of the user could have made, and here it would run with the rights of Windows. Pure (helper/tests/slow-cli).
using System;
using System.Text;

namespace RegulatedSpace
{
    public sealed class ShellLink
    {
        /// <summary>null = the shortcut does not lead to a file (an app of the Store, a folder of the shell).</summary>
        public string Target;
        public string Arguments = "";
        /// <summary>null = none.</summary>
        public string Folder;
        /// <summary>„Run as administrator”.</summary>
        public bool Elevated;
        /// <summary>Windows Installer finds the program itself (and mends it first); the file named here is often only the icon.</summary>
        public bool Installer;

        const int HasIdList = 1, HasLinkInfo = 2, HasName = 4, HasRelativePath = 8, HasWorkingDir = 0x10, HasArguments = 0x20, HasIcon = 0x40, IsUnicode = 0x80, HasExpString = 0x200, HasDarwinId = 0x1000, RunAsUser = 0x2000;
        const uint EnvironmentBlock = 0xA0000001;

        static readonly byte[] Head = { 0x4C, 0, 0, 0, 0x01, 0x14, 0x02, 0, 0, 0, 0, 0, 0xC0, 0, 0, 0, 0, 0, 0, 0x46 };

        /// <summary>null = not a shortcut, or a broken one.</summary>
        public static ShellLink Read(byte[] b)
        {
            try { return Parse(b); }
            catch (ArgumentException) { return null; }
            catch (IndexOutOfRangeException) { return null; }
        }

        static ShellLink Parse(byte[] b)
        {
            if (b.Length < 76) return null;
            for (int i = 0; i < Head.Length; i++) if (b[i] != Head[i]) return null;
            int flags = BitConverter.ToInt32(b, 20), at = 76;
            ShellLink link = new ShellLink();
            link.Elevated = (flags & RunAsUser) != 0;
            link.Installer = (flags & HasDarwinId) != 0;
            if ((flags & HasIdList) != 0) at += 2 + BitConverter.ToUInt16(b, at);
            if ((flags & HasLinkInfo) != 0)
            {
                link.Target = LocalPath(b, at);
                at = Forward(b, at, BitConverter.ToInt32(b, at));
            }
            foreach (int text in new[] { HasName, HasRelativePath, HasWorkingDir, HasArguments, HasIcon })
            {
                if ((flags & text) == 0) continue;
                int count = BitConverter.ToUInt16(b, at), size = (flags & IsUnicode) != 0 ? 2 * count : count;
                string s = ((flags & IsUnicode) != 0 ? Encoding.Unicode : Encoding.Default).GetString(b, at + 2, size);
                if (text == HasArguments) link.Arguments = s.Trim();
                if (text == HasWorkingDir && s.Trim().Length > 0) link.Folder = s.Trim();
                at += 2 + size;
            }
            // The path with variables (%ProgramFiles%) is the one the shell follows first.
            while ((flags & HasExpString) != 0 && at + 8 <= b.Length)
            {
                int size = BitConverter.ToInt32(b, at);
                if (size < 8) break;
                if (BitConverter.ToUInt32(b, at + 4) == EnvironmentBlock && size >= 0x314)
                {
                    string s = Until(Encoding.Unicode.GetString(b, at + 8 + 260, 520));
                    if (s.Length > 0) link.Target = s;
                }
                at = Forward(b, at, size);
            }
            return link;
        }

        static int Forward(byte[] b, int at, int size)
        {
            if (size < 4 || size > b.Length - at) throw new ArgumentException("rozmiar");
            return at + size;
        }

        static string Until(string s)
        {
            int end = s.IndexOf('\0');
            return end < 0 ? s : s.Substring(0, end);
        }

        /// <summary>LinkInfo: the path on a disk of this computer; null = on a network.</summary>
        static string LocalPath(byte[] b, int at)
        {
            int size = BitConverter.ToInt32(b, at), header = BitConverter.ToInt32(b, at + 4), flags = BitConverter.ToInt32(b, at + 8);
            Forward(b, at, size);
            if ((flags & 1) == 0) return null;
            if (header >= 0x24)
            {
                string wide = Wide(b, at, size, BitConverter.ToInt32(b, at + 28)) + Wide(b, at, size, BitConverter.ToInt32(b, at + 32));
                if (wide.Length > 0) return wide;
            }
            string plain = Narrow(b, at, size, BitConverter.ToInt32(b, at + 16)) + Narrow(b, at, size, BitConverter.ToInt32(b, at + 24));
            return plain.Length == 0 ? null : plain;
        }

        static string Wide(byte[] b, int at, int size, int from)
        {
            return from <= 0 || from >= size ? "" : Until(Encoding.Unicode.GetString(b, at + from, (size - from) & ~1));
        }

        static string Narrow(byte[] b, int at, int size, int from)
        {
            return from <= 0 || from >= size ? "" : Until(Encoding.Default.GetString(b, at + from, size - from));
        }
    }
}
