// The guard of paths: turns a text from an unknown program into an open handle of exactly that file, or refuses. Everything
// that follows (moving, deleting, reading rights) has to use the handle, never the text again.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class GuardedPath : IDisposable
    {
        public SafeFileHandle Handle;
        /// <summary>„C:\Folder\file.txt”: the name read back from the handle.</summary>
        public string Path;
        public VolumeFacts Volume;
        public ulong VolumeSerial;
        /// <summary>The 128-bit number of the file on its volume, as hexadecimal text.</summary>
        public string FileId;
        /// <summary>The number of the record in the file table (the lower 48 bits) and its sequence, as in the scan.</summary>
        public long Reference;
        public bool Directory;
        public int Links;

        public void Dispose()
        {
            if (Handle != null) Handle.Dispose();
        }
    }

    public class PathGuard
    {
        readonly string owner;
        /// <summary>What the disk of a letter is, or a refusal. Whoever asks about many paths at once may remember it.</summary>
        internal Func<string, VolumeFacts> Disk = Volumes.NeedInternalNtfs;
#if RS_TEST
        /// <summary>A test build refuses everything outside of this folder.</summary>
        readonly string testRoot;

        public PathGuard(string owner, string testRoot)
        {
            this.owner = owner;
            this.testRoot = testRoot;
        }
#else
        public PathGuard(string owner)
        {
            this.owner = owner;
        }
#endif

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        /// <summary>The rules for the text alone; the parts of the path after „C:\”.</summary>
        internal static string[] Parts(string path, bool exact)
        {
            if (string.IsNullOrEmpty(path)) throw new Refusal(Codes.Argument, "Brak ścieżki.");
            if (path.Length > 32000) throw No("Ścieżka jest za długa.");
            if (path.Length < 3 || path[0] < 'A' || (path[0] > 'Z' && path[0] < 'a') || path[0] > 'z' || path[1] != ':' || path[2] != '\\')
                throw No("Ścieżka musi zaczynać się od litery dysku, na przykład C:\\Folder. Adresy sieciowe i ścieżki urządzeń są niedozwolone.");
            for (int i = 3; i < path.Length; i++)
            {
                char c = path[i];
                if (c == ':') throw No("Dodatkowe strumienie danych (plik:strumień) są niedozwolone.");
                if (c < 32 || c == '/' || c == '"' || c == '<' || c == '>' || c == '|' || c == '*' || c == '?') throw No("Ścieżka zawiera niedozwolony znak.");
            }
            if (path.Length == 3) throw No("To cały dysk. Program nigdy nie rusza korzenia dysku.");
            string[] parts = path.Substring(3).Split('\\');
            foreach (string p in parts)
            {
                if (p.Length == 0) throw No("Ścieżka ma pusty człon.");
                if (p == "." || p == "..") throw No("Ścieżka z „.” albo „..” jest niedozwolona.");
                // Win32 drops them, NTFS does not: „Windows.” would pass the check of the text and open „Windows”.
                if (!exact && (p[p.Length - 1] == '.' || p[p.Length - 1] == ' ')) throw No("Nazwa zakończona kropką albo spacją jest niedozwolona.");
            }
            return parts;
        }

        internal static SafeFileHandle OpenRoot(VolumeFacts v)
        {
            SafeFileHandle root;
            int status = NtFile.Open(null, v.Device + "\\", Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | Native.FILE_TRAVERSE, NtFile.FILE_OPEN,
                NtFile.FILE_DIRECTORY_FILE | NtFile.FILE_OPEN_FOR_BACKUP_INTENT, Native.SHARE_ALL, null, out root);
            if (status < 0) throw new Refusal(Codes.Failed, "Dysk " + v.Letter + ": nie dał się otworzyć (" + NtFile.Error(status, "korzeń").Message + ").");
            return root;
        }

        /// <summary>`\Folder\file` of the handle, as NTFS writes it.</summary>
        internal static string PathOnVolume(SafeFileHandle h, VolumeFacts v)
        {
            StringBuilder sb = new StringBuilder(33000);
            uint n = Native.GetFinalPathNameByHandle(h, sb, (uint)sb.Capacity, 2);
            if (n == 0 || n >= sb.Capacity) throw new Refusal(Codes.Failed, "Nie udało się potwierdzić ścieżki otwartego pliku.");
            string full = sb.ToString();
            if (!full.StartsWith(v.Device + "\\", StringComparison.OrdinalIgnoreCase)) throw No("Ścieżka prowadzi na inny dysk.");
            return full.Substring(v.Device.Length);
        }

        static void Identify(GuardedPath g)
        {
            byte[] id = new byte[24];
            if (!Native.GetFileInformationByHandleEx(g.Handle, 18, id, id.Length)) throw new Refusal(Codes.Failed, "Nie udało się odczytać numeru pliku.");
            g.VolumeSerial = BitConverter.ToUInt64(id, 0);
            StringBuilder sb = new StringBuilder(32);
            for (int i = 23; i >= 8; i--) sb.Append(id[i].ToString("x2", System.Globalization.CultureInfo.InvariantCulture));
            g.FileId = sb.ToString();
            BY_HANDLE_FILE_INFORMATION info;
            if (!Native.GetFileInformationByHandle(g.Handle, out info)) throw new Refusal(Codes.Failed, "Nie udało się odczytać danych pliku.");
            g.Directory = (info.FileAttributes & Native.ATTR_DIRECTORY) != 0;
            g.Links = (int)info.NumberOfLinks;
            g.Reference = (long)info.FileIndexHigh << 32 | info.FileIndexLow;
        }

        /// <summary>Every other name of the file has to pass too: its data and rights are one with the file in the protected place.</summary>
        void CheckNames(GuardedPath g, SafeFileHandle root)
        {
            foreach (NtFile.Link link in NtFile.Links(g.Handle))
            {
                using (SafeFileHandle parent = OpenById(root, link.Parent))
                {
                    if (parent == null) throw No("Plik ma jeszcze inną nazwę, której folderu nie udało się sprawdzić.");
                    string folder = PathOnVolume(parent, g.Volume).TrimEnd('\\');
                    if (Protected.Reason(g.Volume.Letter + ":" + folder + "\\" + link.Name, owner) != null)
                        throw No("Ten plik ma drugą nazwę w chronionym miejscu, więc to ten sam plik.");
                }
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        struct FILE_ID_DESCRIPTOR
        {
            public int Size, Type;
            public long FileId, High;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern SafeFileHandle OpenFileById(SafeFileHandle volume, ref FILE_ID_DESCRIPTOR id, uint access, uint share, IntPtr security, uint flags);

        internal static SafeFileHandle OpenById(SafeFileHandle root, long id)
        {
            FILE_ID_DESCRIPTOR d = new FILE_ID_DESCRIPTOR();
            d.Size = Marshal.SizeOf(typeof(FILE_ID_DESCRIPTOR));
            d.FileId = id;
            SafeFileHandle h = OpenFileById(root, ref d, Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, IntPtr.Zero, Native.FILE_FLAG_BACKUP_SEMANTICS | 0x200000);
            if (!h.IsInvalid) return h;
            h.Dispose();
            return null;
        }

        /// <summary>
        /// Opens the file or folder of this path with `access` and proves that it is the one named, or throws a Refusal. Links
        /// (symbolic, junction, mount point) are refused on every level, the last one included.
        /// </summary>
        public GuardedPath Open(string path, uint access)
        {
            return Open(path, access, Native.SHARE_ALL, false);
        }

        /// <summary>`exact`: the name comes from the disk itself and is never handed to Win32, so it may end with a dot or a space.</summary>
        public GuardedPath Open(string path, uint access, uint share, bool exact)
        {
            string[] parts = Parts(path, exact);
            string letter = path.Substring(0, 1).ToUpperInvariant();
            string wanted = letter + ":\\" + string.Join("\\", parts);
            string reason = Protected.Reason(wanted, owner);
            if (reason != null) throw No(reason);
            VolumeFacts volume = Disk(letter);
            using (SafeFileHandle root = OpenRoot(volume))
            {
                GuardedPath g = new GuardedPath();
                g.Volume = volume;
                bool passed = false;
                try
                {
                    int status = NtFile.Open(root, string.Join("\\", parts), access | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN,
                        NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL, share, null, out g.Handle);
                    if (status < 0) throw Failure(status);
                    uint tag;
                    uint attributes = Folders.Attributes(g.Handle, out tag);
                    // Bit 29 = the tag stands for another name (symbolic link, junction); others (OneDrive, compression) are the file itself.
                    if ((attributes & Native.ATTR_REPARSE) != 0 && (tag & 0x20000000) != 0) throw No("To dowiązanie do innego miejsca, a nie plik ani folder.");
                    string real = PathOnVolume(g.Handle, volume);
                    // A short 8.3 name opens the file too, but reads back as the long one.
                    if (!string.Equals(real, wanted.Substring(2), StringComparison.OrdinalIgnoreCase)) throw No("Ścieżka prowadzi do innego pliku, niż mówi jej nazwa (skrócona nazwa 8.3 albo dowiązanie).");
                    g.Path = letter + ":" + real;
                    reason = Protected.Reason(g.Path, owner);
                    if (reason != null) throw No(reason);
                    Identify(g);
                    if (g.Links > 1 && !g.Directory) CheckNames(g, root);
#if RS_TEST
                    if (testRoot == null || !Protected.Within(g.Path, testRoot) || g.Path.Length <= testRoot.TrimEnd('\\').Length)
                        throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
#endif
                    passed = true;
                    return g;
                }
                finally
                {
                    if (!passed) g.Dispose();
                }
            }
        }

        /// <summary>
        /// The folder a thing of this path lies in, opened to be listed; the thing itself may be gone. The rules are those of the
        /// thing: its folder may be one that never leaves its place, as `Temp`.
        /// </summary>
        internal SafeFileHandle OpenAround(string path)
        {
            string[] parts = Parts(path, true);
            string letter = path.Substring(0, 1).ToUpperInvariant(), folder = string.Join("\\", parts, 0, parts.Length - 1);
            string reason = Protected.Reason(letter + ":\\" + string.Join("\\", parts), owner);
            if (reason != null) throw No(reason);
            VolumeFacts volume = Disk(letter);
            SafeFileHandle h = null;
            bool passed = false;
            try
            {
                using (SafeFileHandle root = OpenRoot(volume))
                {
                    int status = folder.Length == 0 ? NtFile.Open(null, volume.Device + "\\", QuarantineContent.FolderAccess, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, null, out h)
                        : NtFile.Open(root, folder, QuarantineContent.FolderAccess, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, null, out h);
                    if (status < 0) throw Failure(status);
                }
                uint tag;
                uint attributes = Folders.Attributes(h, out tag);
                if ((attributes & Native.ATTR_REPARSE) != 0 && (tag & 0x20000000) != 0) throw No("Na tej ścieżce jest dowiązanie do innego miejsca.");
                string real = PathOnVolume(h, volume).Trim('\\');
                if (!string.Equals(real, folder, StringComparison.OrdinalIgnoreCase)) throw No("Ścieżka prowadzi do innego folderu, niż mówi jej nazwa (skrócona nazwa 8.3 albo dowiązanie).");
                reason = Protected.Reason(letter + ":\\" + (real.Length == 0 ? "" : real + "\\") + parts[parts.Length - 1], owner);
                if (reason != null) throw No(reason);
#if RS_TEST
                if (testRoot == null || !Protected.Within(letter + ":\\" + real, testRoot)) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
#endif
                passed = true;
                return h;
            }
            finally { if (!passed && h != null) h.Dispose(); }
        }

        internal static Refusal Failure(int status)
        {
            switch (status)
            {
                case NtFile.STATUS_REPARSE_POINT_ENCOUNTERED: return No("Na tej ścieżce jest dowiązanie do innego miejsca.");
                case NtFile.STATUS_OBJECT_NAME_NOT_FOUND:
                case NtFile.STATUS_OBJECT_PATH_NOT_FOUND:
                case NtFile.STATUS_NOT_A_DIRECTORY: return new Refusal(Codes.Missing, "Nie ma takiego pliku ani folderu.");
                case NtFile.STATUS_OBJECT_NAME_INVALID: return No("Ścieżka zawiera niedozwolony znak.");
                case NtFile.STATUS_SHARING_VIOLATION: return new Refusal(Codes.Busy, "Plik jest używany przez inny program.");
                default: return new Refusal(Codes.Failed, "Plik nie dał się otworzyć (" + NtFile.Error(status, "otwarcie").Message + ").");
            }
        }

#if RS_TEST
        /// <summary>The place of a test: a real folder on a fixed NTFS disk, or the root of one that Windows does not start from.</summary>
        public static string ValidTestRoot(string path, string owner)
        {
            if (path != null && path.Length == 3 && path.EndsWith(":\\", StringComparison.Ordinal))
            {
                VolumeFacts v = Volumes.NeedInternalNtfs(path.Substring(0, 1));
                if (v.System) throw No("Miejscem testu nie może być cały dysk systemowy.");
                return path;
            }
            string[] parts = Parts(path, false);
            PathGuard open = new PathGuard(owner, path.Substring(0, 3));
            using (GuardedPath g = open.Open(path.Substring(0, 3) + string.Join("\\", parts), 0))
            {
                if (!g.Directory) throw No("Miejsce testu nie jest folderem.");
                return g.Path;
            }
        }
#endif
    }
}
