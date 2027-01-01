// The list of a folder from Windows, with the size on disk, the number of the file and the tag of a link in one answer: no
// file is opened. The folder itself is opened as it is, so a link put in its place is not followed.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace.Walk
{
    public sealed class FolderReader : IFolderReader, IPlaceReader
    {
        const uint ListDirectory = 1, ShareAll = 7, OpenExisting = 3, BackupSemantics = 0x02000000, OpenReparsePoint = 0x00200000;
        const int IdBothDirectoryInfo = 10, IdBothDirectoryRestartInfo = 11, IdExtdDirectoryInfo = 19, IdExtdDirectoryRestartInfo = 20;
        const int InvalidFunction = 1, InvalidLevel = 124, NoMoreFiles = 18, FileNotFound = 2, PathNotFound = 3, AccessDenied = 5, NotReady = 21, SharingViolation = 32, NotSupported = 50, InvalidParameter = 87, DirectoryName = 267, LogonFailure = 1326;
        /// <summary>
        /// What Windows answers when a server or the way to it is gone, also after it has given up waiting or the file that was open
        /// (6, 995, 1460). The one list of it: whoever does not know one of them takes silence for a refusal.
        /// </summary>
        static readonly HashSet<int> Offline = new HashSet<int> { 6, 51, 53, 54, 55, 58, 59, 64, 67, 70, 71, 121, 170, 240, 995, 1167, 1201, 1203, 1222, 1225, 1231, 1232, 1233, 1236, 1237, 1265, 1326, 1460, 2250, 2404 };

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int infoClass, byte[] info, int size);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle file, byte[] info);

        [ThreadStatic]
        static byte[] buffer;

        /// <summary>Said after each answer of Windows: a long list from a slow server is many of them, and that is not silence.</summary>
        public Action Answered;

        /// <summary>`C:\folder` → `\\?\C:\folder`, `\\serwer\udział` → `\\?\UNC\serwer\udział`: no limit of length, no rewriting of names.</summary>
        static string Exact(string path)
        {
            return path.StartsWith("\\\\", StringComparison.Ordinal) ? "\\\\?\\UNC\\" + path.Substring(2) : "\\\\?\\" + path;
        }

        /// <summary>
        /// ReFS numbers its files with 128 bits, and only another form of the list has room for them. The same one question: no file
        /// is opened for its number. False again for good when this Windows does not know that form.
        /// </summary>
        volatile bool wide;
        /// <summary>This disk has no numbers for its folders, so it is not asked again.</summary>
        volatile bool numberless;

        public FolderReader(string fs) { wide = fs == "ReFS"; }

        static SafeFileHandle Open(string path)
        {
            SafeFileHandle h = CreateFile(Exact(path), ListDirectory, ShareAll, IntPtr.Zero, OpenExisting, BackupSemantics | OpenReparsePoint, IntPtr.Zero);
            if (!h.IsInvalid) return h;
            int error = Marshal.GetLastWin32Error();
            h.Dispose();
            throw Problem(error);
        }

        public FolderPlace Place(string path) { using (SafeFileHandle h = Open(path)) return PlaceOf(h); }

        public FolderPlace Read(string path, List<FolderEntry> into)
        {
            using (SafeFileHandle h = Open(path))
            {
                FolderPlace place = new FolderPlace();
                Read(h, into, ref place, false);
                Own(h, ref place);
                return place;
            }
        }

        /// <summary>The numbers alone, of a folder that is open already.</summary>
        public FolderPlace PlaceOf(SafeFileHandle folder)
        {
            FolderPlace place = new FolderPlace();
            Read(folder, new List<FolderEntry>(), ref place, true);
            Own(folder, ref place);
            return place;
        }

        /// <summary>The root of a disk has no `.` in its list, and then the folder itself is asked.</summary>
        void Own(SafeFileHandle h, ref FolderPlace place)
        {
            if (numberless || place.Id != 0 || place.IdHigh != 0) return;
            Number(h, wide, out place.Id, out place.IdHigh);
            if (place.Id == 0 && place.IdHigh == 0) numberless = true;
        }

        void Number(SafeFileHandle h, bool wide, out ulong id, out ulong high)
        {
            byte[] info = new byte[52];
            const int fileIdInfo = 18;
            id = high = 0;
            if (wide)
            {
                if (GetFileInformationByHandleEx(h, fileIdInfo, info, 24)) { id = BitConverter.ToUInt64(info, 8); high = BitConverter.ToUInt64(info, 16); }
            }
            else if (GetFileInformationByHandle(h, info)) id = (ulong)BitConverter.ToUInt32(info, 44) << 32 | BitConverter.ToUInt32(info, 48);
            if (Answered != null) Answered();
        }

        /// <summary>Whether this is open under the number a list told; null = one of them is not known.</summary>
        public bool? Is(SafeFileHandle h, FolderEntry listed)
        {
            ulong id, high;
            if (!FolderPlace.Told(listed.FileId, listed.FileIdHigh)) return null;
            Number(h, listed.WideId, out id, out high);
            return FolderPlace.Told(id, high) ? id == listed.FileId && high == listed.FileIdHigh : (bool?)null;
        }

        /// <summary>All that is in a folder that is open already.</summary>
        public void List(SafeFileHandle folder, List<FolderEntry> into)
        {
            FolderPlace place = new FolderPlace();
            Read(folder, into, ref place, false);
        }

        void Read(SafeFileHandle h, List<FolderEntry> into, ref FolderPlace place, bool placeOnly)
        {
            if (buffer == null) buffer = new byte[256 * 1024];
            int error;
            if (wide)
            {
                if (List(h, true, into, ref place, placeOnly, out error)) { Check(error); return; }
                wide = false;
            }
            List(h, false, into, ref place, placeOnly, out error);
            Check(error);
        }

        static void Check(int error)
        {
            // An empty root of a disk has no `.`, so the first question already ends.
            if (error != NoMoreFiles && error != FileNotFound) throw Problem(error);
        }

        /// <summary>False = Windows does not know this form of the list, and nothing was added.</summary>
        bool List(SafeFileHandle h, bool wide, List<FolderEntry> into, ref FolderPlace place, bool placeOnly, out int error)
        {
            byte[] b = buffer;
            int what = wide ? IdExtdDirectoryRestartInfo : IdBothDirectoryRestartInfo;
            while (GetFileInformationByHandleEx(h, what, b, b.Length))
            {
                if (Answered != null) Answered();
                what = wide ? IdExtdDirectoryInfo : IdBothDirectoryInfo;
                // Both stand at the beginning, as every server known does it, but no rule says so.
                if (Take(b, wide, into, ref place) && placeOnly) { error = NoMoreFiles; return true; }
            }
            error = Marshal.GetLastWin32Error();
            return !wide || what != IdExtdDirectoryRestartInfo || error != InvalidFunction && error != NotSupported && error != InvalidParameter && error != InvalidLevel;
        }

        /// <summary>One answer to the question about a list, as Windows and the servers write it. True = `..`, which comes after `.`, was in it.</summary>
        public static bool Take(byte[] b, bool wide, List<FolderEntry> into, ref FolderPlace place)
        {
            // Up to the lengths both forms are the same.
            int tagAt = wide ? 68 : 64, idAt = wide ? 72 : 96, nameAt = wide ? 88 : 104;
            bool told = false;
            for (int at = 0; ; )
            {
                FolderEntry e = new FolderEntry();
                int next = BitConverter.ToInt32(b, at);
                e.Created = BitConverter.ToInt64(b, at + 8);
                e.Accessed = BitConverter.ToInt64(b, at + 16);
                e.Modified = BitConverter.ToInt64(b, at + 24);
                e.Size = BitConverter.ToInt64(b, at + 40);
                e.Alloc = BitConverter.ToInt64(b, at + 48);
                e.Attributes = BitConverter.ToUInt32(b, at + 56);
                int nameBytes = BitConverter.ToInt32(b, at + 60);
                e.ReparseTag = BitConverter.ToUInt32(b, at + tagAt);
                e.FileId = BitConverter.ToUInt64(b, at + idAt);
                if (wide) e.FileIdHigh = BitConverter.ToUInt64(b, at + idAt + 8);
                e.WideId = wide;
                char[] name = new char[nameBytes / 2];
                Buffer.BlockCopy(b, at + nameAt, name, 0, nameBytes);
                e.Name = new string(name);
                if (e.Name == ".") { place.Id = e.FileId; place.IdHigh = e.FileIdHigh; }
                else if (e.Name == "..") { place.Up = e.FileId; place.UpHigh = e.FileIdHigh; told = true; }
                else into.Add(e);
                if (next == 0) return told;
                at += next;
            }
        }

        /// <summary>The server or the way to it is gone.</summary>
        public static bool Gone(int error) { return error == NotReady || Offline.Contains(error); }

        static FolderException Problem(int error)
        {
            string detail = new Win32Exception(error).Message.Trim();
            return new FolderException(Reason(error), error == NotSupported || error == InvalidParameter ? "Ten dysk nie podaje listy plików w potrzebnej postaci. " + detail : detail);
        }

        /// <summary>Why one folder was not read. A few of `offline` in a row end the whole walk (WalkScan.Failed).</summary>
        public static string Reason(int error)
        {
            // A folder that leads to another server (DFS), which does not know this account: that one has answered, and the disk is there.
            if (error == AccessDenied || error == LogonFailure) return "denied";
            if (error == FileNotFound || error == PathNotFound || error == DirectoryName) return "changed";
            if (error == SharingViolation) return "busy";
            return Gone(error) ? "offline" : "damaged";
        }
    }
}
