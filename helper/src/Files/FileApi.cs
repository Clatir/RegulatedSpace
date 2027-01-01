// The calls of Windows only the mover needs. All of them work on a handle that is already open, so none can be led elsewhere
// by a name.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    public static class FileApi
    {
        public const uint FILE_READ_EA = 8, FILE_WRITE_EA = 0x10, FILE_APPEND_DATA = 4;
        public const uint FILE_SEQUENTIAL_ONLY = 4, FILE_NO_INTERMEDIATE_BUFFERING = 8;
        const uint FSCTL_GET_COMPRESSION = 0x9003C, FSCTL_SET_COMPRESSION = 0x9C040, FSCTL_SET_SPARSE = 0x900C4, FSCTL_QUERY_ALLOCATED_RANGES = 0x940CF, FSCTL_READ_FILE_USN_DATA = 0x900EB;
        const int FileBasicInfo = 0, FileEndOfFileInfo = 6, FileStreamInfo = 7, FileDispositionInfoEx = 21, FileCaseSensitiveInfo = 23;
        const int FileLinkInformation = 11, FileProcessIdsUsingFileInformation = 47;
        const int STATUS_NO_EAS_ON_FILE = unchecked((int)0xC0000052);
        const int NoMoreFiles = 18, FileNotFound = 2, HandleEof = 38, MoreData = 234;

        [StructLayout(LayoutKind.Sequential)]
        struct IO_STATUS_BLOCK
        {
            public IntPtr Status, Information;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetFileInformationByHandle(SafeFileHandle file, int infoClass, byte[] info, int size);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int infoClass, IntPtr info, int size);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool WriteFile(SafeFileHandle file, IntPtr buffer, int count, out int written, ref System.Threading.NativeOverlapped at);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool FlushFileBuffers(SafeFileHandle file);
        [DllImport("ntdll.dll")]
        static extern int NtQueryEaFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] buffer, int length, bool single, IntPtr list, int listLength, IntPtr index, bool restart);
        [DllImport("ntdll.dll")]
        static extern int NtSetEaFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] buffer, int length);
        [DllImport("ntdll.dll")]
        static extern int NtSetInformationFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] info, int length, int infoClass);
        [DllImport("ntdll.dll")]
        static extern int NtQueryInformationFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] info, int length, int infoClass);
        [DllImport("ntdll.dll")]
        static extern int NtQueryVolumeInformationFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] info, int length, int infoClass);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool GetVolumeInformationByHandleW(SafeFileHandle file, IntPtr label, int labelSize, out uint serial, out uint maxComponent, out uint flags, IntPtr fs, int fsSize);
        [DllImport("ntdll.dll")]
        static extern IntPtr RtlCompareMemory(IntPtr a, IntPtr b, IntPtr length);

        static Win32Exception Last() { return new Win32Exception(Marshal.GetLastWin32Error()); }

        static void Need(bool ok) { if (!ok) throw Last(); }

        static void Need(int status, string what) { if (status < 0) throw NtFile.Error(status, what); }

        // ------------------------------------------------------------ facts

        /// <summary>Of a file on a disk of this computer. One question instead of four, where Windows knows it.</summary>
        public static ItemFacts Facts(SafeFileHandle h)
        {
            const int fileStatInformation = 68;
            // FILE_STAT_INFORMATION: number, four dates, allocated, length, attributes, tag, links, access.
            byte[] b = new byte[72];
            IO_STATUS_BLOCK io;
            if (NtQueryInformationFile(h, out io, b, b.Length, fileStatInformation) < 0) return Facts(h, true);
            ItemFacts f = new ItemFacts();
            f.Reference = BitConverter.ToInt64(b, 0);
            f.Created = BitConverter.ToInt64(b, 8);
            f.Accessed = BitConverter.ToInt64(b, 16);
            f.Written = BitConverter.ToInt64(b, 24);
            f.Changed = BitConverter.ToInt64(b, 32);
            f.Attributes = BitConverter.ToUInt32(b, 56);
            f.Tag = BitConverter.ToUInt32(b, 60);
            f.Links = BitConverter.ToInt32(b, 64);
            f.Folder = (f.Attributes & Native.ATTR_DIRECTORY) != 0;
            f.Usn = Usn(h);
            return f;
        }

        /// <summary>USN_RECORD_V2.Usn. A disk without a journal has none, and the dates have to do.</summary>
        static long Usn(SafeFileHandle h)
        {
            byte[] usn = new byte[1024];
            int got;
            return Native.DeviceIoControl(h, FSCTL_READ_FILE_USN_DATA, null, 0, usn, usn.Length, out got, IntPtr.Zero) && got >= 32 ? BitConverter.ToInt64(usn, 24) : 0;
        }

        /// <summary>`journal`: whether to ask for the place in the journal of the disk, which a server is asked for separately.</summary>
        public static ItemFacts Facts(SafeFileHandle h, bool journal)
        {
            int extra;
            return Facts(h, journal, out extra);
        }

        /// <summary>`extra`: how long the extended attributes are; −1 = it was not said. To a server this is one question.</summary>
        public static ItemFacts Facts(SafeFileHandle h, bool journal, out int extra)
        {
            const int fileAllInformation = 18, bufferOverflow = unchecked((int)0x80000005);
            extra = -1;
            // FILE_ALL_INFORMATION: dates and attributes, lengths and links, the number, extended attributes. The name at its end has no room here.
            byte[] b = new byte[104];
            IO_STATUS_BLOCK io;
            int status = NtQueryInformationFile(h, out io, b, b.Length, fileAllInformation);
            ItemFacts f = new ItemFacts();
            if (status >= 0 || status == bufferOverflow)
            {
                f.Created = BitConverter.ToInt64(b, 0);
                f.Accessed = BitConverter.ToInt64(b, 8);
                f.Written = BitConverter.ToInt64(b, 16);
                f.Changed = BitConverter.ToInt64(b, 24);
                f.Attributes = BitConverter.ToUInt32(b, 32);
                if ((f.Attributes & Native.ATTR_REPARSE) != 0) Attributes(h, out f.Tag);
                f.Folder = (f.Attributes & Native.ATTR_DIRECTORY) != 0;
                f.Links = BitConverter.ToInt32(b, 56);
                f.Reference = BitConverter.ToInt64(b, 64);
                extra = BitConverter.ToInt32(b, 72);
                if (journal) f.Usn = Usn(h);
                return f;
            }
            byte[] basic = new byte[40];
            Need(Native.GetFileInformationByHandleEx(h, FileBasicInfo, basic, basic.Length));
            f.Created = BitConverter.ToInt64(basic, 0);
            f.Accessed = BitConverter.ToInt64(basic, 8);
            f.Written = BitConverter.ToInt64(basic, 16);
            f.Changed = BitConverter.ToInt64(basic, 24);
            f.Attributes = Attributes(h, out f.Tag);
            f.Folder = (f.Attributes & Native.ATTR_DIRECTORY) != 0;
            BY_HANDLE_FILE_INFORMATION info;
            Need(Native.GetFileInformationByHandle(h, out info));
            f.Reference = (long)info.FileIndexHigh << 32 | info.FileIndexLow;
            f.Links = (int)info.NumberOfLinks;
            if (journal) f.Usn = Usn(h);
            return f;
        }

        /// <summary>FAT32 and exFAT, here or on a server, know no links and refuse the question about them.</summary>
        public static uint Attributes(SafeFileHandle h, out uint tag)
        {
            const int invalidParameter = 87;
            try { return Folders.Attributes(h, out tag); }
            catch (Win32Exception e)
            {
                byte[] basic = new byte[40];
                if (e.NativeErrorCode != invalidParameter || !Native.GetFileInformationByHandleEx(h, FileBasicInfo, basic, basic.Length)) throw;
                tag = 0;
                return BitConverter.ToUInt32(basic, 32);
            }
        }

        /// <summary>Attributes and dates; a date of 0 stays as it is, −1 = this handle no longer changes it by itself.</summary>
        public static void SetBasic(SafeFileHandle h, long created, long accessed, long written, uint attributes)
        {
            byte[] b = new byte[40];
            BitConverter.GetBytes(created).CopyTo(b, 0);
            BitConverter.GetBytes(accessed).CopyTo(b, 8);
            BitConverter.GetBytes(written).CopyTo(b, 16);
            BitConverter.GetBytes(attributes).CopyTo(b, 32);
            Need(SetFileInformationByHandle(h, FileBasicInfo, b, b.Length));
        }

        /// <summary>The list of a folder on a server as the scan has it: with the numbers and dates, and where the folder says that it lies.</summary>
        /// <summary>`numbers`: only what it says of itself, which stands at the beginning.</summary>
        public static List<FolderEntry> Entries(SafeFileHandle folder, bool numbers, out FolderPlace place)
        {
            const int first = 11, next = 10;
            List<FolderEntry> all = new List<FolderEntry>();
            byte[] b = new byte[64 * 1024];
            place = new FolderPlace();
            for (int what = first; Native.GetFileInformationByHandleEx(folder, what, b, b.Length); what = next) 
            {
                FolderReader.Take(b, false, all, ref place);
                if (numbers) return all;
            }
            int error = Marshal.GetLastWin32Error();
            if (error != NoMoreFiles && error != FileNotFound) throw new Win32Exception(error);
            return all;
        }

        /// <summary>The list of a folder with the tag of each link (FILE_ID_BOTH_DIR_INFO).</summary>
        public static List<Listed> List(SafeFileHandle folder)
        {
            const int first = 11, next = 10, size = 64 * 1024;
            List<Listed> all = new List<Listed>();
            IntPtr b = Marshal.AllocHGlobal(size);
            try
            {
                for (int what = first; GetFileInformationByHandleEx(folder, what, b, size); what = next)
                {
                    for (int at = 0; ; )
                    {
                        Listed e = new Listed();
                        e.Name = Marshal.PtrToStringUni(IntPtr.Add(b, at + 104), Marshal.ReadInt32(b, at + 60) / 2);
                        e.Attributes = (uint)Marshal.ReadInt32(b, at + 56);
                        e.Folder = (e.Attributes & Native.ATTR_DIRECTORY) != 0;
                        e.Reference = Marshal.ReadInt64(b, at + 96);
                        // For a link this field holds its tag, otherwise the size of extended attributes.
                        if ((e.Attributes & Native.ATTR_REPARSE) != 0) e.Tag = (uint)Marshal.ReadInt32(b, at + 64);
                        if (e.Name != "." && e.Name != "..") all.Add(e);
                        int step = Marshal.ReadInt32(b, at);
                        if (step == 0) break;
                        at += step;
                    }
                }
                int error = Marshal.GetLastWin32Error();
                if (error != NoMoreFiles && error != FileNotFound) throw new Win32Exception(error);
                return all;
            }
            finally { Marshal.FreeHGlobal(b); }
        }

        /// <summary>Names and sizes of the streams of data. `cluster`: a size on disk that is not in whole clusters lies in the file table.</summary>
        public static List<DataFacts> Streams(SafeFileHandle h, int cluster)
        {
            for (int size = 1024; ; size *= 4)
            {
                byte[] b = new byte[size];
                List<DataFacts> all = new List<DataFacts>();
                if (!Native.GetFileInformationByHandleEx(h, FileStreamInfo, b, size))
                {
                    int error = Marshal.GetLastWin32Error();
                    // A folder without streams.
                    if (error == HandleEof) return all;
                    if (error == MoreData && size < 64 << 20) continue;
                    throw new Win32Exception(error);
                }
                for (int at = 0; ; )
                {
                    int step = BitConverter.ToInt32(b, at);
                    string name = Encoding.Unicode.GetString(b, at + 24, BitConverter.ToInt32(b, at + 4));
                    if (name.EndsWith(":$DATA", StringComparison.OrdinalIgnoreCase))
                    {
                        DataFacts d = new DataFacts();
                        d.Name = name.Substring(1, name.Length - 7);
                        d.Size = BitConverter.ToInt64(b, at + 8);
                        d.Alloc = BitConverter.ToInt64(b, at + 16);
                        if (d.Alloc % cluster != 0) d.Alloc = 0;
                        all.Add(d);
                    }
                    if (step == 0) return all;
                    at += step;
                }
            }
        }

        /// <summary>Free for this account where this handle is, and the size of a cluster; false = the disk does not say.</summary>
        public static bool Space(SafeFileHandle h, out long free, out int cluster)
        {
            const int fullSizeInformation = 7, most = 2 << 20;
            // FILE_FS_FULL_SIZE_INFORMATION: all, free for the caller, free, sectors in a cluster, bytes in a sector.
            byte[] b = new byte[32];
            IO_STATUS_BLOCK io;
            free = 0;
            cluster = 4096;
            if (NtQueryVolumeInformationFile(h, out io, b, b.Length, fullSizeInformation) < 0) return false;
            long unit = (long)BitConverter.ToUInt32(b, 24) * BitConverter.ToUInt32(b, 28);
            if (unit <= 0 || BitConverter.ToInt64(b, 0) <= 0) return false;
            free = BitConverter.ToInt64(b, 8) * unit;
            if (unit >= 512 && unit <= most) cluster = (int)unit;
            return true;
        }

        /// <summary>What the disk with this handle says about itself: FILE_NAMED_STREAMS and so on, its number, the longest name, „NTFS” or „FAT32”.</summary>
        public static uint DiskFlags(SafeFileHandle h, out uint serial, out uint longest, out string kind)
        {
            const int most = 64;
            uint flags;
            IntPtr b = Marshal.AllocHGlobal(most * 2);
            try
            {
                Need(GetVolumeInformationByHandleW(h, IntPtr.Zero, 0, out serial, out longest, out flags, b, most));
                kind = Marshal.PtrToStringUni(b);
            }
            finally { Marshal.FreeHGlobal(b); }
            return flags;
        }

        // ------------------------------------------------------------ rights and extended attributes

        /// <summary>What was given to this file itself: the inherited entries come again from the new folder. null = nothing.</summary>
        public static byte[] OwnRights(SafeFileHandle h)
        {
            RawSecurityDescriptor sd = Rights(h);
            bool alone = (sd.ControlFlags & ControlFlags.DiscretionaryAclProtected) != 0;
            RawAcl own = null;
            if (sd.DiscretionaryAcl != null)
            {
                own = new RawAcl(sd.DiscretionaryAcl.Revision, 4);
                foreach (GenericAce ace in sd.DiscretionaryAcl) if ((ace.AceFlags & AceFlags.Inherited) == 0) own.InsertAce(own.Count, ace);
                if (own.Count == 0 && !alone) return null;
            }
            return Bytes(own, alone ? ControlFlags.DiscretionaryAclProtected : ControlFlags.None);
        }

        static RawSecurityDescriptor Rights(SafeFileHandle h)
        {
            // Most lists are shorter, and then there is one question instead of two.
            byte[] b = new byte[1024];
            int needed;
            return Native.GetKernelObjectSecurity(h, Dacl, b, b.Length, out needed) ? new RawSecurityDescriptor(b, 0) : Folders.SecurityOf(h, Dacl);
        }

        static byte[] Bytes(RawAcl acl, ControlFlags flags)
        {
            RawSecurityDescriptor sd = new RawSecurityDescriptor(ControlFlags.SelfRelative | ControlFlags.DiscretionaryAclPresent | flags, null, null, null, acl);
            byte[] b = new byte[sd.BinaryLength];
            sd.GetBinaryForm(b, 0);
            return b;
        }

        static CommonAce Working(string account) { return new CommonAce(AceFlags.None, AceQualifier.AccessAllowed, 0x1F01FF, new SecurityIdentifier(account), false, null); }

        /// <summary>
        /// The rights a copy has until it is finished, set right after it was made and so has only what the folder above gives:
        /// first all rights for this account to this one thing, or a folder nobody may write to could not be filled, then those
        /// of the original, because what is made inside takes them over. They are not given at the creation, because Windows
        /// then leaves out those of the folder above when that one has no mark of inheriting, as a freshly formatted disk.
        /// `given` = the folder above has something to give; otherwise there is only the usual list of this account.
        /// </summary>
        public static void SetWorkingRights(SafeFileHandle h, byte[] own, string account, bool given)
        {
            RawSecurityDescriptor now = Rights(h), want = own == null ? null : new RawSecurityDescriptor(own, 0);
            // No list at all = everybody may do everything.
            if (want != null ? want.DiscretionaryAcl == null : now.DiscretionaryAcl == null) return;
            if (want != null && now.DiscretionaryAcl != null)
            {
                if (!given) while (now.DiscretionaryAcl.Count > 0) now.DiscretionaryAcl.RemoveAce(0);
                foreach (GenericAce ace in now.DiscretionaryAcl) ace.AceFlags |= AceFlags.Inherited;
            }
            RawAcl acl = Joined(now, want);
            acl.InsertAce(0, Working(account));
            SetRights(h, acl, now, want);
        }

        /// <summary>Takes the working entry away: the own entries stay exactly as in the original, then those of the new folder.</summary>
        public static void SetOwnRights(SafeFileHandle h, byte[] own, string account)
        {
            RawSecurityDescriptor now = Rights(h), want = own == null ? null : new RawSecurityDescriptor(own, 0);
            if (now.DiscretionaryAcl != null && now.DiscretionaryAcl.Count > 0 && now.DiscretionaryAcl[0].Equals(Working(account))) now.DiscretionaryAcl.RemoveAce(0);
            SetRights(h, want != null && want.DiscretionaryAcl == null ? null : Joined(now, want), now, want);
        }

        /// <summary>
        /// The own entries and none but inherited ones. A file that had no own entries keeps what Windows gave a new one there,
        /// which on a disk without the mark of inheriting is not told apart from own entries.
        /// </summary>
        public static bool HasOwnRights(SafeFileHandle h, byte[] own)
        {
            byte[] now = OwnRights(h);
            if (now == null || own == null)
            {
                if (now == own) return true;
                if (own != null) return false;
                foreach (GenericAce ace in Rights(h).DiscretionaryAcl) if ((ace.AceFlags & AceFlags.Inherited) != 0) return false;
                return true;
            }
            if (now.Length != own.Length) return false;
            for (int i = 0; i < now.Length; i++) if (now[i] != own[i]) return false;
            return true;
        }

        /// <summary>A new file or a new folder in this folder takes over some rights.</summary>
        public static bool GivesRights(SafeFileHandle folder, bool toFolders)
        {
            RawSecurityDescriptor sd = Rights(folder);
            if (sd.DiscretionaryAcl == null) return false;
            foreach (GenericAce ace in sd.DiscretionaryAcl) if ((ace.AceFlags & (toFolders ? AceFlags.ContainerInherit | AceFlags.ObjectInherit : AceFlags.ObjectInherit)) != 0) return true;
            return false;
        }

        /// <summary>Takes nothing over from the folder it lies in, so a copy will not either.</summary>
        public static bool OnlyOwnRights(SafeFileHandle h) { return Alone(Rights(h)); }

        /// <summary>Who may read this, or (`made`) what will be made in this folder; null = the list has entries of kinds this does not weigh.</summary>
        public static List<string> Readers(SafeFileHandle h, bool made)
        {
            const uint reading = Native.FILE_READ_DATA | 0x90000000;
            List<string> who = new List<string>();
            RawSecurityDescriptor sd = Rights(h);
            if (sd.DiscretionaryAcl == null)
            {
                who.Add("S-1-1-0");
                return who;
            }
            foreach (GenericAce ace in sd.DiscretionaryAcl)
            {
                if (made ? (ace.AceFlags & (AceFlags.ContainerInherit | AceFlags.ObjectInherit)) == 0 : (ace.AceFlags & AceFlags.InheritOnly) != 0) continue;
                CommonAce a = ace as CommonAce;
                if (a == null || a.IsCallback || a.AceQualifier != AceQualifier.AccessAllowed) return null;
                if (((uint)a.AccessMask & reading) != 0) who.Add(a.SecurityIdentifier.Value);
            }
            return who;
        }

        const uint Dacl = 4;

        static bool Alone(RawSecurityDescriptor sd) { return sd != null && (sd.ControlFlags & ControlFlags.DiscretionaryAclProtected) != 0; }

        static RawAcl Joined(RawSecurityDescriptor now, RawSecurityDescriptor want)
        {
            RawAcl acl = new RawAcl(want != null ? want.DiscretionaryAcl.Revision : now.DiscretionaryAcl == null ? (byte)2 : now.DiscretionaryAcl.Revision, 8);
            if (want != null) foreach (GenericAce ace in want.DiscretionaryAcl) acl.InsertAce(acl.Count, ace);
            if (!Alone(want) && now.DiscretionaryAcl != null)
                foreach (GenericAce ace in now.DiscretionaryAcl) if (want == null || (ace.AceFlags & AceFlags.Inherited) != 0) acl.InsertAce(acl.Count, ace);
            return acl;
        }

        static void SetRights(SafeFileHandle h, RawAcl acl, RawSecurityDescriptor now, RawSecurityDescriptor want)
        {
            const uint protectedDacl = 0x80000000, unprotectedDacl = 0x20000000;
            bool alone = Alone(want);
            // The mark of inheriting stays as Windows gave it, unless the entries now tell their own from the inherited.
            bool marked = want != null || (now.ControlFlags & ControlFlags.DiscretionaryAclAutoInherited) != 0;
            byte[] b = Bytes(acl, (marked ? ControlFlags.DiscretionaryAclAutoInheritRequired | ControlFlags.DiscretionaryAclAutoInherited : ControlFlags.None) | (alone ? ControlFlags.DiscretionaryAclProtected : ControlFlags.None));
            Need(Native.SetKernelObjectSecurity(h, Dacl | (alone ? protectedDacl : unprotectedDacl), b));
        }

        /// <summary>What they take on the disk, those of the kernel too; 0 = there are none, or this disk knows no such thing.</summary>
        public static int ExtraBytes(SafeFileHandle h)
        {
            int bytes;
            return ExtraBytes(h, out bytes) ? bytes : 0;
        }

        /// <summary>False = Windows did not say.</summary>
        static bool ExtraBytes(SafeFileHandle h, out int bytes)
        {
            const int fileEaInformation = 7;
            byte[] b = new byte[4];
            IO_STATUS_BLOCK io;
            bool told = NtQueryInformationFile(h, out io, b, b.Length, fileEaInformation) >= 0;
            bytes = BitConverter.ToInt32(b, 0);
            return told;
        }

        /// <summary>Extended attributes, without those only the kernel may set; null = there are none.</summary>
        public static byte[] Extra(SafeFileHandle h)
        {
            int bytes;
            return ExtraBytes(h, out bytes) && bytes == 0 ? null : Extra(h, 70 * 1024);
        }

        /// <summary>`most`: over a network Windows refuses to ask for more than 64 KB at once.</summary>
        public static byte[] Extra(SafeFileHandle h, int most)
        {
            byte[] b = new byte[most];
            IO_STATUS_BLOCK io;
            int status = NtQueryEaFile(h, out io, b, b.Length, false, IntPtr.Zero, 0, IntPtr.Zero, true);
            if (status == STATUS_NO_EAS_ON_FILE) return null;
            Need(status, "atrybuty rozszerzone");
            List<byte> all = new List<byte>();
            int last = -1;
            for (int at = 0; ; )
            {
                // FILE_FULL_EA_INFORMATION: next, flags, length of the name, length of the value, name, 0, value.
                int step = BitConverter.ToInt32(b, at), nameLength = b[at + 5], length = 8 + nameLength + 1 + BitConverter.ToUInt16(b, at + 6);
                if (!Encoding.ASCII.GetString(b, at + 8, nameLength).StartsWith("$KERNEL.", StringComparison.OrdinalIgnoreCase))
                {
                    while (all.Count % 4 != 0) all.Add(0);
                    if (last >= 0) Put(all, last, all.Count - last);
                    last = all.Count;
                    for (int i = 0; i < length; i++) all.Add(i < 4 ? (byte)0 : b[at + i]);
                }
                if (step == 0) break;
                at += step;
            }
            return all.Count == 0 ? null : all.ToArray();
        }

        static void Put(List<byte> all, int at, int value)
        {
            for (int i = 0; i < 4; i++) all[at + i] = (byte)(value >> 8 * i);
        }

        public static void SetExtra(SafeFileHandle h, byte[] extra)
        {
            IO_STATUS_BLOCK io;
            Need(NtSetEaFile(h, out io, extra, extra.Length), "atrybuty rozszerzone");
        }

        // ------------------------------------------------------------ data

        public static bool Compressed(SafeFileHandle h)
        {
            byte[] b = new byte[2];
            int got;
            return Native.DeviceIoControl(h, FSCTL_GET_COMPRESSION, null, 0, b, 2, out got, IntPtr.Zero) && got == 2 && BitConverter.ToUInt16(b, 0) != 0;
        }

        public static void SetCompressed(SafeFileHandle h, bool on)
        {
            int got;
            Need(Native.DeviceIoControl(h, FSCTL_SET_COMPRESSION, BitConverter.GetBytes((ushort)(on ? 1 : 0)), 2, null, 0, out got, IntPtr.Zero));
        }

        public static void SetSparse(SafeFileHandle h)
        {
            int got;
            Need(Native.DeviceIoControl(h, FSCTL_SET_SPARSE, null, 0, null, 0, out got, IntPtr.Zero));
        }

        public static void SetEnd(SafeFileHandle h, long size)
        {
            Need(SetFileInformationByHandle(h, FileEndOfFileInfo, BitConverter.GetBytes(size), 8));
        }

        /// <summary>The length and the size on disk of the stream this handle has open.</summary>
        public static DataFacts MainData(SafeFileHandle h)
        {
            byte[] standard = new byte[24];
            // FILE_STANDARD_INFO: allocated, length.
            Need(Native.GetFileInformationByHandleEx(h, 1, standard, standard.Length));
            DataFacts d = new DataFacts();
            d.Alloc = BitConverter.ToInt64(standard, 0);
            d.Size = BitConverter.ToInt64(standard, 8);
            return d;
        }

        /// <summary>The parts of a stream that have a place on the disk.</summary>
        public static List<Span> Parts(SafeFileHandle h)
        {
            long size = MainData(h).Size;
            uint tag;
            if ((Attributes(h, out tag) & ItemFacts.Sparse) != 0) return Allocated(h, size);
            List<Span> all = new List<Span>();
            all.Add(new Span(0, size));
            return all;
        }

        /// <summary>The same of a stream known to be sparse.</summary>
        public static List<Span> Allocated(SafeFileHandle h, long size)
        {
            List<Span> all = new List<Span>();
            byte[] answer = new byte[16 * 1024];
            for (long from = 0; from < size; )
            {
                byte[] ask = new byte[16];
                BitConverter.GetBytes(from).CopyTo(ask, 0);
                BitConverter.GetBytes(size - from).CopyTo(ask, 8);
                int got;
                bool whole = Native.DeviceIoControl(h, FSCTL_QUERY_ALLOCATED_RANGES, ask, 16, answer, answer.Length, out got, IntPtr.Zero);
                if (!whole && Marshal.GetLastWin32Error() != MoreData) throw Last();
                for (int at = 0; at + 16 <= got; at += 16)
                {
                    Span s = new Span(BitConverter.ToInt64(answer, at), BitConverter.ToInt64(answer, at + 8));
                    all.Add(s);
                    from = s.From + s.Length;
                }
                if (whole || got < 16) break;
            }
            return all;
        }

        static System.Threading.NativeOverlapped Place(long at)
        {
            System.Threading.NativeOverlapped o = new System.Threading.NativeOverlapped();
            o.OffsetLow = unchecked((int)(at & 0xFFFFFFFF));
            o.OffsetHigh = (int)(at >> 32);
            return o;
        }

        /// <summary>As many bytes as there are, up to `count`.</summary>
        public static int Read(SafeFileHandle h, long at, Block into, int count)
        {
            int done = 0;
            while (done < count)
            {
                System.Threading.NativeOverlapped o = Place(at + done);
                int got;
                // Past the cache only whole pages can be read; the end of the data comes back shorter.
                if (!Native.ReadFile(h, IntPtr.Add(into.Address, done), (count - done + 4095) / 4096 * 4096, out got, ref o))
                {
                    if (Marshal.GetLastWin32Error() == HandleEof) break;
                    throw Last();
                }
                if (got == 0) break;
                done += got;
                if (got % 4096 != 0) break;
            }
            return Math.Min(done, count);
        }

        public static void Write(SafeFileHandle h, long at, Block from, int count)
        {
            for (int done = 0; done < count; )
            {
                System.Threading.NativeOverlapped o = Place(at + done);
                int put;
                Need(WriteFile(h, IntPtr.Add(from.Address, done), count - done, out put, ref o));
                if (put == 0) throw new Win32Exception(DiskProblem.DiskFull);
                done += put;
            }
        }

        /// <summary>A disk without an arm that has to go from one file to another; false also when Windows does not know.</summary>
        public static bool Armless(string letter)
        {
            const uint ioctlStorageQueryProperty = 0x2D1400;
            const int seekPenalty = 7;
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\" + letter + ":", 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) return false;
                // DEVICE_SEEK_PENALTY_DESCRIPTOR: version, size, whether there is one.
                byte[] query = new byte[12], answer = new byte[12];
                BitConverter.GetBytes(seekPenalty).CopyTo(query, 0);
                int got;
                return Native.DeviceIoControl(h, ioctlStorageQueryProperty, query, query.Length, answer, answer.Length, out got, IntPtr.Zero) && got >= 9 && answer[8] == 0;
            }
        }

        /// <summary>Zeros in this memory between two places.</summary>
        public static void Clear(Block b, int from, int to)
        {
            if (to > from) Marshal.Copy(new byte[to - from], 0, IntPtr.Add(b.Address, from), to - from);
        }

        public static bool Same(Block a, Block b, int count)
        {
            return RtlCompareMemory(a.Address, b.Address, new IntPtr(count)).ToInt64() == count;
        }

        // ------------------------------------------------------------ names

        /// <summary>One more name of the file in this folder; a name that is taken ends with an error.</summary>
        public static void Link(SafeFileHandle file, SafeFileHandle folder, string newName)
        {
            byte[] name = Encoding.Unicode.GetBytes(newName);
            int lengthAt = IntPtr.Size * 2;
            byte[] info = new byte[lengthAt + 4 + name.Length + 8];
            BitConverter.GetBytes(name.Length).CopyTo(info, lengthAt);
            name.CopyTo(info, lengthAt + 4);
            bool held = false;
            try
            {
                folder.DangerousAddRef(ref held);
                BitConverter.GetBytes(folder.DangerousGetHandle().ToInt64()).CopyTo(info, IntPtr.Size);
                IO_STATUS_BLOCK io;
                Need(NtSetInformationFile(file, out io, info, info.Length, FileLinkInformation), "druga nazwa pliku");
            }
            finally { if (held) folder.DangerousRelease(); }
        }

        /// <summary>The name is gone at once, also while an antivirus still reads the file, and a read-only file goes too.</summary>
        public static void Remove(SafeFileHandle h)
        {
            const int DELETE = 1, POSIX_SEMANTICS = 2, IGNORE_READONLY_ATTRIBUTE = 0x10;
            Need(SetFileInformationByHandle(h, FileDispositionInfoEx, BitConverter.GetBytes(DELETE | POSIX_SEMANTICS | IGNORE_READONLY_ATTRIBUTE), 4));
        }

        public static bool LetterCase(SafeFileHandle folder)
        {
            byte[] b = new byte[4];
            return Native.GetFileInformationByHandleEx(folder, FileCaseSensitiveInfo, b, 4) && (b[0] & 1) != 0;
        }

        public static void SetLetterCase(SafeFileHandle folder)
        {
            Need(SetFileInformationByHandle(folder, FileCaseSensitiveInfo, new byte[] { 1, 0, 0, 0 }, 4));
        }

        public static void Flush(SafeFileHandle h) { Need(FlushFileBuffers(h)); }

        /// <summary>The names of the programs that have the file open, for the window; an empty list = Windows does not say.</summary>
        public static List<string> Users(SafeFileHandle h)
        {
            List<string> names = new List<string>();
            byte[] b = new byte[8192];
            IO_STATUS_BLOCK io;
            if (NtQueryInformationFile(h, out io, b, b.Length, FileProcessIdsUsingFileInformation) < 0) return names;
            int count = Math.Min(BitConverter.ToInt32(b, 0), (b.Length - IntPtr.Size) / IntPtr.Size);
            for (int i = 0; i < count; i++)
            {
                uint pid = BitConverter.ToUInt32(b, IntPtr.Size * (i + 1));
                string path = pid == Native.GetCurrentProcessId() ? null : ProcessTable.PathOf(pid);
                if (path == null) continue;
                string name = ProgramFile.Title(path) ?? path.Substring(path.LastIndexOf('\\') + 1);
                if (!names.Contains(name)) names.Add(name);
            }
            return names;
        }
    }
}
