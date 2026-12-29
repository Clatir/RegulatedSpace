// The calls of Windows for files on another computer. The handle of a folder is of less use there than here: a rename needs
// the whole path of the new name, and links on the way are followed by the server itself. So every folder on the way is
// opened as it is and held, without letting anybody rename it, for as long as its path is used (NetWay).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    static class NetFile
    {
        /// <summary>What a folder is held with: the sharing of files counts only for those who may read it.</summary>
        public const uint Look = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES;
        /// <summary>Others may read and write, and nobody may rename or remove.</summary>
        public const uint Stay = 3;
        const uint OpenReparsePoint = 0x200000, WriteThrough = 0x80000000, CreateNew = 1;
        public const int DiskFull = 112;
        const int NotFound = 2, PathNotFound = 3, AccessDenied = 5, NotSameDevice = 17, WriteProtected = 19, Sharing = 32, Locked = 33, HandleFull = 39, QuotaFull = 1295, NotSupported = 50, FileExists = 80, InvalidParameter = 87, InvalidLevel = 124, AlreadyExists = 183, DeletePending = 303, UserMapped = 1224;
        const uint ReadOnly = 1, Hidden = 2;
        const int STATUS_NOT_SUPPORTED = unchecked((int)0xC00000BB), STATUS_NO_SUCH_FILE = unchecked((int)0xC000000F), STATUS_NO_MORE_FILES = unchecked((int)0x80000006);

        [StructLayout(LayoutKind.Sequential)]
        struct IO_STATUS_BLOCK
        {
            public IntPtr Status, Information;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct UNICODE_STRING
        {
            public ushort Length, MaximumLength;
            public IntPtr Buffer;
        }

        [DllImport("ntdll.dll")]
        static extern int NtQueryDirectoryFile(SafeFileHandle folder, IntPtr ended, IntPtr routine, IntPtr context, out IO_STATUS_BLOCK io, byte[] info, int length, int infoClass, bool one, ref UNICODE_STRING name, bool restart);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool CreateDirectory(string path, IntPtr security);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool RemoveDirectory(string path);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern uint GetFileAttributes(string path);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool SetFileAttributes(string path, uint attributes);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool FlushFileBuffers(SafeFileHandle file);

        // ------------------------------------------------------------ opening

        /// <summary>Opens what has exactly this name, a link as itself. null = it did not open, and `error` says why.</summary>
        static SafeFileHandle Try(string path, uint access, uint share, uint disposition, uint flags, out int error)
        {
            NetAsk.Beat();
            SafeFileHandle h = Native.CreateFile(NetPlace.Exactly(path), access, share, IntPtr.Zero, disposition, flags, IntPtr.Zero);
            error = h.IsInvalid ? Marshal.GetLastWin32Error() : 0;
            try { NetAsk.Beat(); }
            catch { h.Dispose(); throw; }
            if (error == 0) return h;
            h.Dispose();
            return null;
        }

        /// <summary>The same with patience: an antivirus or an index looks at a file for a moment.</summary>
        public static SafeFileHandle Try(string path, uint access, uint share, out int error)
        {
            for (int i = 0; ; i++)
            {
                SafeFileHandle h = Try(path, access, share, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS | OpenReparsePoint, out error);
                if (h != null || (error != Sharing && error != DeletePending) || i == 10) return h;
                System.Threading.Thread.Sleep(50);
            }
        }

        /// <summary>A folder, held where it is. `shown` = how a sentence calls it.</summary>
        public static SafeFileHandle Hold(string path, string shown)
        {
            int error;
            SafeFileHandle h = Try(path, Look, Stay, out error);
            if (h == null) throw Problem(error, shown);
            bool passed = false;
            try
            {
                OfflineFiles.Refuse(h);
                uint a = Info(h, shown).FileAttributes;
                if ((a & Native.ATTR_DIRECTORY) == 0) throw new Refusal(Codes.Missing, "Nie ma takiego folderu: „" + shown + "”.");
                if ((a & Native.ATTR_REPARSE) != 0 && IsLink(h)) throw new Refusal(Codes.Refused, "Na tej ścieżce jest dowiązanie do innego miejsca („" + shown + "”).");
                passed = true;
                return h;
            }
            finally { if (!passed) h.Dispose(); }
        }

        /// <summary>What the server does not tell the tag of is taken for a link.</summary>
        public static bool IsLink(SafeFileHandle h)
        {
            FILE_ATTRIBUTE_TAG_INFO info;
            NetAsk.Beat();
            bool told = Native.GetFileTag(h, 9, out info, Marshal.SizeOf(typeof(FILE_ATTRIBUTE_TAG_INFO)));
            NetAsk.Beat();
            return !told || info.ReparseTag == 0 || QuarantineRules.Link(info.ReparseTag);
        }

        public static BY_HANDLE_FILE_INFORMATION Info(SafeFileHandle h, string shown)
        {
            BY_HANDLE_FILE_INFORMATION info;
            NetAsk.Beat();
            bool told = Native.GetFileInformationByHandle(h, out info);
            int error = Marshal.GetLastWin32Error();
            NetAsk.Beat();
            if (!told) throw Problem(error, shown);
            return info;
        }

        /// <summary>One folder under two addresses has the same: the disk, the number on it and the moment it was made.</summary>
        public static string MarkOf(SafeFileHandle h, string shown)
        {
            BY_HANDLE_FILE_INFORMATION i = Info(h, shown);
            return i.VolumeSerialNumber.ToString("x") + "-" + i.FileIndexHigh.ToString("x") + "-" + i.FileIndexLow.ToString("x") + "-" + Time(i.CreationTime).ToString("x");
        }

        static long Time(FILETIME_ t) { return (long)t.High << 32 | t.Low; }

        /// <summary>The handle is of the thing its folder listed. Only a file has a size, and a folder gets another date by what happens in it.</summary>
        public static bool Same(BY_HANDLE_FILE_INFORMATION now, FolderEntry listed)
        {
            const uint kind = Native.ATTR_DIRECTORY | Native.ATTR_REPARSE;
            if ((now.FileAttributes & kind) != (listed.Attributes & kind)) return false;
            if ((now.FileAttributes & Native.ATTR_DIRECTORY) != 0) return true;
            return ((long)now.FileSizeHigh << 32 | now.FileSizeLow) == listed.Size && Time(now.LastWriteTime) == listed.Modified;
        }

        // ------------------------------------------------------------ names

        /// <summary>One thing as its folder lists it: the very numbers of the scan. False = there is none of this name.</summary>
        public static bool Entry(string folder, string name, string shown, out FolderEntry e)
        {
            const int idBothDirectory = 37;
            e = new FolderEntry();
            int error;
            // A handle of its own: it remembers the first name it was asked about.
            using (SafeFileHandle h = Try(folder, Look, Native.SHARE_ALL, out error))
            {
                if (h == null) throw Problem(error, shown);
                char[] text = name.ToCharArray();
                byte[] b = new byte[2048];
                GCHandle pin = GCHandle.Alloc(text, GCHandleType.Pinned);
                int status;
                try
                {
                    UNICODE_STRING us = new UNICODE_STRING();
                    us.Length = us.MaximumLength = (ushort)(text.Length * 2);
                    us.Buffer = pin.AddrOfPinnedObject();
                    IO_STATUS_BLOCK io;
                    NetAsk.Beat();
                    status = NtQueryDirectoryFile(h, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, out io, b, b.Length, idBothDirectory, true, ref us, true);
                }
                finally { pin.Free(); }
                NetAsk.Beat();
                if (status == STATUS_NO_SUCH_FILE || status == STATUS_NO_MORE_FILES || status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return false;
                if (status < 0) throw Problem(NtFile.Error(status, name).NativeErrorCode, shown);
                e.Created = BitConverter.ToInt64(b, 8);
                e.Accessed = BitConverter.ToInt64(b, 16);
                e.Modified = BitConverter.ToInt64(b, 24);
                e.Size = BitConverter.ToInt64(b, 40);
                e.Alloc = BitConverter.ToInt64(b, 48);
                e.Attributes = BitConverter.ToUInt32(b, 56);
                e.ReparseTag = BitConverter.ToUInt32(b, 64);
                e.FileId = BitConverter.ToUInt64(b, 96);
                char[] real = new char[BitConverter.ToInt32(b, 60) / 2];
                Buffer.BlockCopy(b, 104, real, 0, real.Length * 2);
                e.Name = new string(real);
                return true;
            }
        }

        /// <summary>It is there, it is not (false), or nobody can tell (null).</summary>
        public static bool? Exists(string path)
        {
            NetAsk.Beat();
            uint a = GetFileAttributes(NetPlace.Exactly(path));
            int error = Marshal.GetLastWin32Error();
            NetAsk.Beat();
            if (a != uint.MaxValue) return true;
            return error == NotFound || error == PathNotFound ? false : (bool?)null;
        }

        /// <summary>The same for a question whose „no” takes a protection away: a server that is gone gives no answer to it.</summary>
        public static bool Has(string path)
        {
            NetAsk.Beat();
            uint a = GetFileAttributes(NetPlace.Exactly(path));
            int error = Marshal.GetLastWin32Error();
            NetAsk.Beat();
            if (a == uint.MaxValue && FolderReader.Gone(error)) throw Problem(error, path);
            return a != uint.MaxValue;
        }

        /// <summary>False = it was there already.</summary>
        public static bool MakeFolder(string path, string shown)
        {
            NetAsk.Beat();
            bool made = CreateDirectory(NetPlace.Exactly(path), IntPtr.Zero);
            int error = Marshal.GetLastWin32Error();
            NetAsk.Beat();
            if (!made && error != AlreadyExists) throw Problem(error, shown);
            return made;
        }

        /// <summary>Only an empty one goes.</summary>
        public static bool RemoveFolder(string path)
        {
            NetAsk.Beat();
            bool gone = RemoveDirectory(NetPlace.Exactly(path));
            NetAsk.Beat();
            return gone;
        }

        /// <summary>One of the agent's own small files.</summary>
        public static void RemoveFile(string path)
        {
            int error;
            using (SafeFileHandle h = Try(path, Native.DELETE | Native.FILE_READ_ATTRIBUTES, 0, out error)) if (h != null) Remove(h, 0);
        }

        /// <summary>A server that does not know hidden folders shows it, and that is all.</summary>
        public static void Hide(string path)
        {
            NetAsk.Beat();
            SetFileAttributes(NetPlace.Exactly(path), Hidden);
            NetAsk.Beat();
        }

        /// <summary>
        /// By the handle, to a full path on the same disk; a name that is taken is never replaced. 0 = done, otherwise the error of
        /// Windows.
        /// </summary>
        public static int Rename(SafeFileHandle h, string to)
        {
            NetAsk.Beat();
            int status = NtFile.Rename(h, "\\??\\" + NetPlace.Exactly(to).Substring(4));
            NetAsk.Beat();
            return status < 0 ? NtFile.Error(status, "nazwa").NativeErrorCode : 0;
        }

        /// <summary>The same with patience: for a moment an antivirus or an index stands in the way, and of a folder Windows then says „denied”.</summary>
        public static int Rename(SafeFileHandle h, string to, bool folder)
        {
            for (int i = 0; ; i++)
            {
                int error = Rename(h, to);
                if (i == 10 || !(InUse(error) || folder && Denied(error))) return error;
                System.Threading.Thread.Sleep(50);
            }
        }

        public static bool Taken(int error) { return error == FileExists || error == AlreadyExists; }
        public static bool Denied(int error) { return error == AccessDenied; }
        public static bool NotThere(int error) { return error == NotFound || error == PathNotFound; }
        public static bool InUse(int error) { return error == Sharing || error == Locked || error == DeletePending || error == UserMapped; }

        /// <summary>
        /// Removes by the handle what `Same` has looked at. 0 = done. The way that leaves no name behind at once is one a server
        /// need not know, and then a file that may only be read has to be told first that it may be more.
        /// </summary>
        public static int Remove(SafeFileHandle h, uint attributes)
        {
            NetAsk.Beat();
            int status;
            // Only for a test: the disks there know this way.
            try
            {
                QuarantinePoints.Asked("net.delete.now");
                status = NtFile.DeleteNow(h);
            }
            catch (IOException) { status = STATUS_NOT_SUPPORTED; }
            NetAsk.Beat();
            int error = status < 0 ? NtFile.Error(status, "usuwanie").NativeErrorCode : 0;
            // In use or not empty: the other way would say the same.
            if (error == 0 || InUse(error) || error == 145 || FolderReader.Gone(error)) return error;
            if ((attributes & ReadOnly) != 0) Plain(h, attributes & ~ReadOnly);
            NetAsk.Beat();
            status = NtFile.Delete(h);
            NetAsk.Beat();
            // Also when it goes: under a link of the server, or another name, lies a file that stays.
            if ((attributes & ReadOnly) != 0) Plain(h, attributes);
            if (status >= 0) return 0;
            return NtFile.Error(status, "usuwanie").NativeErrorCode;
        }

        static void Plain(SafeFileHandle h, uint attributes)
        {
            NetAsk.Beat();
            // 0 would mean „leave them as they are”.
            try { FileApi.SetBasic(h, 0, 0, 0, attributes == 0 ? 0x80 : attributes); }
            catch (Win32Exception) { }
            NetAsk.Beat();
        }

        sealed class Opened : INetOpen
        {
            readonly NetDisk disk;
            readonly SafeFileHandle handle;
            readonly string path;

            public Opened(NetDisk disk, SafeFileHandle handle, string path)
            {
                this.disk = disk;
                this.handle = handle;
                this.path = path;
            }

            public bool Same(FolderEntry listed) { return NetFile.Same(Info(handle, path), listed); }
            public bool? Is(FolderEntry listed) { return disk.Is(handle, listed); }
            public FolderPlace Place() { return disk.PlaceOf(handle, path); }
            public void List(List<FolderEntry> into) { disk.List(handle, path, into); }
            public int Remove(uint attributes) { return NetFile.Remove(handle, attributes); }
            public int Rename(string to) { return NetFile.Rename(handle, to, true); }
            public void Dispose() { handle.Dispose(); }
        }

        sealed class Hands_ : INetHands
        {
            readonly NetDisk disk;
            public Hands_(NetDisk disk) { this.disk = disk; }

            public INetOpen Open(string path, NetHold hold, uint attributes, out int error)
            {
                uint access = Native.FILE_READ_ATTRIBUTES | (hold == NetHold.Place ? 0 : Native.DELETE) | (hold == NetHold.Loose ? 0 : Native.FILE_READ_DATA);
                if ((attributes & ReadOnly) != 0 && hold != NetHold.Place) access |= Native.FILE_WRITE_ATTRIBUTES;
                SafeFileHandle h = Try(path, access, hold == NetHold.Loose ? Native.SHARE_ALL : Stay, out error);
                if (h == null) return null;
                bool passed = false;
                try
                {
                    OfflineFiles.Refuse(h);
                    passed = true;
                    return new Opened(disk, h, path);
                }
                finally { if (!passed) h.Dispose(); }
            }

            public bool? Exists(string path) { return NetFile.Exists(path); }
            public Refusal Problem(int error, string shown) { return NetFile.Problem(error, shown); }
        }

        /// <summary>For NetRemoval.</summary>
        public static INetHands Hands(NetDisk disk) { return new Hands_(disk); }

        /// <summary>The same view of a folder that is held already; it stays the holder's to close.</summary>
        public static INetOpen Held(NetDisk disk, SafeFileHandle folder, string path) { return new Opened(disk, folder, path); }

        // ------------------------------------------------------------ small files

        /// <summary>A new file with this text, on the disk of the server and not only on the way there; still open, and nobody else may change it.</summary>
        public static SafeFileHandle Write(string path, byte[] text, string shown)
        {
            int error;
            SafeFileHandle h = Try(path, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES | Native.DELETE, 1, CreateNew, WriteThrough, out error);
            if (h == null) throw Problem(error, shown);
            bool written = false;
            try
            {
                NetAsk.Beat();
                FileStream f = new FileStream(new SafeFileHandle(h.DangerousGetHandle(), false), FileAccess.Write, 1, false);
                f.Write(text, 0, text.Length);
                f.Flush();
                bool flushed = FlushFileBuffers(h);
                error = Marshal.GetLastWin32Error();
                NetAsk.Beat();
                if (!flushed) throw Problem(error, shown);
                written = true;
                return h;
            }
            catch (IOException e)
            {
                error = Marshal.GetHRForException(e) & 0xFFFF;
                throw Problem(error, shown);
            }
            finally
            {
                if (!written)
                {
                    NtFile.Delete(h);
                    h.Dispose();
                }
            }
        }

        /// <summary>A new file with nothing in it, which a full disk takes too. 0 = done.</summary>
        public static int Touch(string path)
        {
            int error;
            using (SafeFileHandle h = Try(path, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, 1, CreateNew, WriteThrough, out error)) return error;
        }

        public static bool Full(int error) { return error == DiskFull || error == HandleFull || error == QuotaFull; }

        /// <summary>All of a small file; null = there is none.</summary>
        public static byte[] Read(string path, int most, string shown)
        {
            int error;
            using (SafeFileHandle h = Try(path, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, out error))
            {
                if (h == null)
                {
                    if (NotThere(error)) return null;
                    throw Problem(error, shown);
                }
                BY_HANDLE_FILE_INFORMATION info = Info(h, shown);
                if ((info.FileAttributes & (Native.ATTR_DIRECTORY | Native.ATTR_REPARSE)) != 0 || info.FileSizeHigh != 0 || info.FileSizeLow > most) throw new FormatException("to nie jest opis");
                byte[] b = new byte[info.FileSizeLow];
                NetAsk.Beat();
                try
                {
                    using (FileStream f = new FileStream(h, FileAccess.Read, 1, false))
                        for (int at = 0, n; at < b.Length; at += n) if ((n = f.Read(b, at, b.Length - at)) == 0) throw new FormatException("opis urwany");
                }
                catch (IOException e) { throw Problem(Marshal.GetHRForException(e) & 0xFFFF, shown); }
                NetAsk.Beat();
                return b;
            }
        }

        // ------------------------------------------------------------ in words

        public const string NoRight = "Serwer nie pozwala na to Twojemu kontu. Zgoda Windowsa na tym komputerze nic tu nie zmieni: o prawo trzeba poprosić tego, kto prowadzi serwer.";
        const string UsedWhy = "To jest teraz otwarte w jakimś programie, na tym komputerze albo na innym. Zamknij go i spróbuj jeszcze raz.";

        /// <summary>`shown` = the path the sentence is about.</summary>
        public static Refusal Problem(int error, string shown)
        {
            if (FolderReader.Gone(error)) return new NetGone(new Win32Exception(error).Message.Trim());
            if (InUse(error)) return new Refusal(QuarantineExit.InUse, UsedWhy + " („" + shown + "”)");
            switch (error)
            {
                case NotFound:
                case PathNotFound: return new Refusal(Codes.Missing, "Nie ma takiego pliku ani folderu: „" + shown + "”.");
                case AccessDenied: return new Refusal(Codes.Refused, NoRight + " („" + shown + "”)");
                case WriteProtected: return new Refusal(Codes.Refused, "Ten dysk sieciowy jest tylko do odczytu, więc nic nie da się na nim zmienić.");
                case NotSameDevice: return new Refusal(Codes.Refused, "To leży na innym dysku serwera niż kwarantanna, więc nie da się tego przenieść bez kopiowania. („" + shown + "”)");
                case HandleFull:
                case QuotaFull:
                case DiskFull: return new Refusal(Codes.Failed, "Na dysku sieciowym nie ma miejsca nawet na opis rzeczy, więc nic nie zostało przeniesione.");
                default: return new Refusal(Codes.Failed, "Serwer odmówił: " + new Win32Exception(error).Message.Trim() + " („" + shown + "”)");
            }
        }
    }

    /// <summary>The folders that lead to one thing, each looked at and held, so its path cannot lead elsewhere while this lives.</summary>
    sealed class NetWay : IDisposable
    {
        readonly NetDisk disk;
        readonly List<SafeFileHandle> held = new List<SafeFileHandle>();
        readonly List<string> made = new List<string>();
        /// <summary>The folders above it without the root of the disk, as their folders list them.</summary>
        public readonly List<FolderEntry> Above = new List<FolderEntry>();
        /// <summary>Where the last of them lies.</summary>
        public FolderPlace Place;
        /// <summary>The path of the folder the way leads to, without a backslash at the end.</summary>
        public string Folder;
        /// <summary>The same below the root of the disk.</summary>
        public string Rest = "";

        /// <summary>`rest` = a folder below the root of the disk; "" = the root. `make` = what is not there is made anew.</summary>
        public NetWay(NetDisk disk, string rest, bool make)
        {
            this.disk = disk;
            Folder = disk.Shown;
            bool passed = false;
            try
            {
                held.Add(NetFile.Hold(disk.Place.Root, disk.Place.Root));
                Place = disk.PlaceOf(held[0], disk.Place.Root);
                if (rest.Length > 0) foreach (string name in rest.Split('\\')) Down(name, make);
                passed = true;
            }
            finally { if (!passed) { Dispose(); Unmake(); } }
        }

        void Down(string name, bool make)
        {
            string path = Folder + "\\" + name;
            FolderEntry e;
            bool there = NetFile.Entry(Folder + "\\", name, Folder, out e);
            if (!there && make)
            {
                if (NetFile.MakeFolder(path, path)) made.Add(path);
                there = NetFile.Entry(Folder + "\\", name, Folder, out e);
            }
            if (!there) throw new Refusal(Codes.Missing, "Nie ma takiego pliku ani folderu.");
            Named(e, name);
            if ((e.Attributes & Native.ATTR_DIRECTORY) == 0) throw make ? new Refusal(Codes.Refused, "Tam, gdzie był folder „" + path + "”, leży teraz plik.") : new Refusal(Codes.Missing, "Nie ma takiego pliku ani folderu.");
            SafeFileHandle h = NetFile.Hold(path, path);
            held.Add(h);
            FolderPlace place = disk.PlaceOf(h, path);
            if (disk.Linked(e, path, place, Place)) throw new Refusal(Codes.Refused, "Na tej ścieżce serwer idzie za dowiązaniem do innego miejsca („" + path + "”). Program nic tam nie rusza.");
            Place = place;
            Above.Add(e);
            Folder += "\\" + e.Name;
            Rest += (Rest.Length > 0 ? "\\" : "") + e.Name;
        }

        /// <summary>A server finds a thing by its short 8.3 name too, and by that no rule would know it.</summary>
        static void Named(FolderEntry e, string name)
        {
            if (!string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Refused, "Ścieżka prowadzi do innego pliku, niż mówi jej nazwa (skrócona nazwa 8.3 albo dowiązanie).");
        }

        /// <summary>What is called so in the folder the way leads to, with the name as it is written there.</summary>
        public FolderEntry Find(string name)
        {
            FolderEntry e;
            if (!NetFile.Entry(Folder + "\\", name, Folder, out e)) throw new Refusal(Codes.Missing, "Nie ma takiego pliku ani folderu.");
            Named(e, name);
            return e;
        }

        /// <summary>NetFile.MarkOf the folder it leads to.</summary>
        public string Mark { get { return NetFile.MarkOf(held[held.Count - 1], Folder); } }

        /// <summary>What was to be put there did not come: the folders made for it go, if nothing else is in them.</summary>
        public void Unmake()
        {
            for (int i = made.Count - 1; i >= 0; i--) NetFile.RemoveFolder(made[i]);
            made.Clear();
        }

        public void Dispose()
        {
            for (int i = held.Count - 1; i >= 0; i--) held[i].Dispose();
            held.Clear();
        }
    }
}
