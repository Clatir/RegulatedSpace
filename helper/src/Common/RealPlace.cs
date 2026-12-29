// Where a path really leads when a folder on it is a link: programs moved to another disk leave one behind, and Windows' list
// of programs keeps the old path. Every step is taken here and not by Windows, because a link may lead to a network or to a
// disk that does not answer, and nobody may go there or wait for it.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    /// <summary>For one look at the computer: which letter is which disk is asked once.</summary>
    public sealed class RealPlace
    {
        const uint Options = NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_COMPLETE_IF_OPLOCKED | NtFile.FILE_OPEN_NO_RECALL;
        const uint GetReparsePoint = 0x000900A8;
        const int MostLinks = 16, MostData = 16 * 1024;

        readonly bool sure;
        readonly Dictionary<string, VolumeFacts> volumes = new Dictionary<string, VolumeFacts>();

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool GetVolumeNameForVolumeMountPoint(string mountPoint, StringBuilder name, uint size);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern uint GetFileAttributes(string path);

        public RealPlace() : this(false) { }

        /// <summary>`sure`: for work done as Windows itself. A place that may lie behind a link nobody has followed is null too.</summary>
        public RealPlace(bool sure) { this.sure = sure; }

        /// <summary>null = not an internal NTFS disk.</summary>
        public VolumeFacts VolumeOf(string path)
        {
            string letter = path.Substring(0, 1).ToUpperInvariant();
            VolumeFacts v;
            if (volumes.TryGetValue(letter, out v)) return v;
            try { v = Volumes.NeedInternalNtfs(letter); }
            catch (Refusal) { v = null; }
            return volumes[letter] = v;
        }

        /// <summary>
        /// The path without links and short names, as far down as it is there. The path itself when its own disk is not an
        /// internal one or does not let itself be read; null = a link on it leads off the internal disks or in a circle.
        /// `path`: full, with a letter.
        /// </summary>
        public string Of(string path)
        {
            string at = path;
            for (int links = 0; links <= MostLinks; links++)
            {
                VolumeFacts v = VolumeOf(at);
                if (v == null) return links > 0 || sure && Behind(path) ? null : path;
                try
                {
                    string next;
                    if (Straight(v, at, out next)) return next;
                    if (next == null) return null;
                    if (next.StartsWith(LinkTarget.VolumeName, StringComparison.OrdinalIgnoreCase)) next = Lettered(next);
                    // A disk without a letter: this program has no other name for that place.
                    if (next == null) return sure ? null : path;
                    at = next;
                }
                catch (Refusal) { return sure ? null : path; }
                catch (Win32Exception) { return sure ? null : path; }
            }
            return null;
        }

        /// <summary>On a disk that is not an internal NTFS one: whether it is a network, or any folder on the way or the place itself is a link.</summary>
        static bool Behind(string path)
        {
            if (Native.GetDriveType(path.Substring(0, 2) + "\\") == Native.DRIVE_REMOTE) return true;
            // From the top, so that nothing is asked for through a link.
            for (int at = path.IndexOf('\\', 3); ; at = path.IndexOf('\\', at + 1))
            {
                uint a = GetFileAttributes(at < 0 ? path : path.Substring(0, at));
                if (a == uint.MaxValue) return false;
                if ((a & Native.ATTR_REPARSE) != 0) return true;
                if (at < 0) return false;
            }
        }

        /// <summary>
        /// true = no link is on the way and `next` is the place itself; false = `next` is where the first of them leads, with the
        /// rest of the path (null = to no place this program goes to).
        /// </summary>
        static bool Straight(VolumeFacts v, string path, out string next)
        {
            using (SafeFileHandle root = PathGuard.OpenRoot(v))
            {
                string end = "";
                for (string p = path; p.Length > 3; )
                {
                    SafeFileHandle h;
                    int status = NtFile.Open(root, p.Substring(3), Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out h);
                    if (status >= 0)
                        using (h)
                        {
                            next = v.Letter + ":" + PathGuard.PathOnVolume(h, v).TrimEnd('\\') + end;
                            return true;
                        }
                    if (status == NtFile.STATUS_REPARSE_POINT_ENCOUNTERED) return !Follow(root, p, end, out next);
                    int cut = p.LastIndexOf('\\');
                    end = p.Substring(cut) + end;
                    p = p.Substring(0, cut);
                }
                next = path;
                return true;
            }
        }

        /// <summary>false = there is no link after all, only a kind of file Windows opens in its own way (a cloud).</summary>
        static bool Follow(SafeFileHandle root, string path, string end, out string next)
        {
            string[] parts = path.Substring(3).Split('\\');
            for (int i = 1; i <= parts.Length; i++)
            {
                SafeFileHandle h;
                int status = NtFile.Open(root, string.Join("\\", parts, 0, i), Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options | NtFile.FILE_OPEN_REPARSE_POINT, Native.SHARE_ALL, null, out h);
                if (status < 0) throw NtFile.Error(status, path);
                using (h)
                {
                    uint tag, attributes = Folders.Attributes(h, out tag);
                    if ((attributes & Native.ATTR_REPARSE) == 0 || !QuarantineRules.Link(tag)) continue;
                    byte[] b = new byte[MostData];
                    int got;
                    if (!Native.DeviceIoControl(h, GetReparsePoint, null, 0, b, b.Length, out got, IntPtr.Zero)) throw new Win32Exception();
                    string target = LinkTarget.Of(b, got, path.Substring(0, 3) + string.Join("\\", parts, 0, i - 1));
                    string below = i < parts.Length ? "\\" + string.Join("\\", parts, i, parts.Length - i) : "";
                    next = target == null ? null : target.TrimEnd('\\') + below + end;
                    if (next != null && next.Length == 2) next += "\\";
                    return true;
                }
            }
            next = path + end;
            return false;
        }

        /// <summary>The same place by the letter of its disk; null = the disk has none, or is not an internal one.</summary>
        string Lettered(string path)
        {
            int close = path.IndexOf('}');
            if (close < 0) return null;
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                string root = (char)('A' + i) + ":\\";
                if ((letters & (1u << i)) == 0 || VolumeOf(root) == null) continue;
                StringBuilder name = new StringBuilder(64);
                if (GetVolumeNameForVolumeMountPoint(root, name, (uint)name.Capacity) && string.Equals(name.ToString().TrimEnd('\\'), path.Substring(0, close + 1), StringComparison.OrdinalIgnoreCase))
                    return root + path.Substring(close + 1).Trim('\\');
            }
            return null;
        }
    }
}
