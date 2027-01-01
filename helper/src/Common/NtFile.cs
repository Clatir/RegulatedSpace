// Opening files relative to a folder's handle, without following any link on the way (OBJ_DONT_REPARSE). A path checked as
// text and then opened by Win32 can lead elsewhere a moment later; a handle cannot.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class NtFile
    {
        public const uint FILE_OPEN = 1, FILE_CREATE = 2;
        public const uint FILE_DIRECTORY_FILE = 1, FILE_WRITE_THROUGH = 2, FILE_SYNCHRONOUS_IO_NONALERT = 0x20, FILE_NON_DIRECTORY_FILE = 0x40;
        /// <summary>Another program may hold a file so that whoever opens it waits for that program; with this the answer is STATUS_SHARING_VIOLATION.</summary>
        public const uint FILE_COMPLETE_IF_OPLOCKED = 0x100;
        public const uint FILE_OPEN_FOR_BACKUP_INTENT = 0x4000, FILE_OPEN_REPARSE_POINT = 0x200000, FILE_OPEN_NO_RECALL = 0x400000;

        const uint OBJ_CASE_INSENSITIVE = 0x40, OBJ_DONT_REPARSE = 0x1000;
        const int FileRenameInformation = 10, FileDispositionInformation = 13, FileAlternateNameInformation = 21, FileShortNameInformation = 40;
        const int FileHardLinkInformation = 46, FileProcessIdsUsingFileInformation = 47, FileDispositionInformationEx = 64, FileRenameInformationEx = 65;

        public const int STATUS_REPARSE_POINT_ENCOUNTERED = unchecked((int)0xC000050B);
        public const int STATUS_OBJECT_NAME_INVALID = unchecked((int)0xC0000033);
        public const int STATUS_OBJECT_NAME_NOT_FOUND = unchecked((int)0xC0000034);
        public const int STATUS_OBJECT_NAME_COLLISION = unchecked((int)0xC0000035);
        public const int STATUS_OBJECT_PATH_NOT_FOUND = unchecked((int)0xC000003A);
        public const int STATUS_SHARING_VIOLATION = unchecked((int)0xC0000043);
        public const int STATUS_DISK_FULL = unchecked((int)0xC000007F);
        public const int STATUS_ACCESS_DENIED = unchecked((int)0xC0000022);
        public const int STATUS_NOT_A_DIRECTORY = unchecked((int)0xC0000103);
        public const int STATUS_FILE_IS_A_DIRECTORY = unchecked((int)0xC00000BA);
        public const int STATUS_DIRECTORY_NOT_EMPTY = unchecked((int)0xC0000101);
        /// <summary>Opened, but whoever has a claim on the file has not let go of it yet: a read would wait for them.</summary>
        public const int STATUS_OPLOCK_BREAK_IN_PROGRESS = 0x108;
        const int STATUS_BUFFER_OVERFLOW = unchecked((int)0x80000005);
        const int FullDirectoryInfo = 14, FullDirectoryRestartInfo = 15, NoMoreFiles = 18;

        [StructLayout(LayoutKind.Sequential)]
        struct UNICODE_STRING
        {
            public ushort Length, MaximumLength;
            public IntPtr Buffer;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct OBJECT_ATTRIBUTES
        {
            public int Length;
            public IntPtr RootDirectory;
            public IntPtr ObjectName;
            public uint Attributes;
            public IntPtr SecurityDescriptor;
            public IntPtr SecurityQualityOfService;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct IO_STATUS_BLOCK
        {
            public IntPtr Status, Information;
        }

        [DllImport("ntdll.dll")]
        static extern int NtCreateFile(out SafeFileHandle handle, uint access, ref OBJECT_ATTRIBUTES attributes, out IO_STATUS_BLOCK io, ref long allocation, uint fileAttributes, uint share, uint disposition, uint options, IntPtr ea, uint eaLength);
        [DllImport("ntdll.dll")]
        static extern int NtSetInformationFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] info, int length, int infoClass);
        [DllImport("ntdll.dll")]
        static extern int NtQueryInformationFile(SafeFileHandle file, out IO_STATUS_BLOCK io, byte[] info, int length, int infoClass);
        [DllImport("ntdll.dll")]
        static extern int RtlNtStatusToDosError(int status);

        /// <summary>The name as it is: half of a surrogate pair is a legal name for NTFS, but not for Encoding.</summary>
        static byte[] Raw(string name)
        {
            byte[] b = new byte[name.Length * 2];
            Buffer.BlockCopy(name.ToCharArray(), 0, b, 0, b.Length);
            return b;
        }

        /// <summary>
        /// Opens or creates `name` below `root` (null = `name` is a full NT path). A link anywhere on the way ends with
        /// STATUS_REPARSE_POINT_ENCOUNTERED; the last one is opened itself with FILE_OPEN_REPARSE_POINT.
        /// </summary>
        public static int Open(SafeFileHandle root, string name, uint access, uint disposition, uint options, uint share, byte[] security, out SafeFileHandle handle)
        {
            return Open(root, name, access, disposition, options, share, security, OBJ_CASE_INSENSITIVE, 0, out handle);
        }

        /// <summary>
        /// A file to be waited for with others (DiskFlush): it gets its place on the disk at once, for at least a cluster. A small one
        /// would lie in the file table otherwise, and to send it the disk first has to take the log of NTFS: for each file again. On a
        /// full disk it lies there all the same.
        /// </summary>
        public static int OpenApart(SafeFileHandle root, string name, uint access, uint disposition, uint options, uint share, byte[] security, int bytes, out SafeFileHandle handle)
        {
            int status = Open(root, name, access, disposition, options, share, security, OBJ_CASE_INSENSITIVE, Math.Max(4096, bytes), out handle);
            return status == STATUS_DISK_FULL ? Open(root, name, access, disposition, options, share, security, out handle) : status;
        }

        /// <summary>For a name read from the folder itself: in a folder where „a” and „A” are two files, it is this one.</summary>
        public static int OpenExact(SafeFileHandle root, string name, uint access, uint disposition, uint options, uint share, out SafeFileHandle handle)
        {
            return Open(root, name, access, disposition, options, share, null, 0, 0, out handle);
        }

        static int Open(SafeFileHandle root, string name, uint access, uint disposition, uint options, uint share, byte[] security, uint letterCase, long allocation, out SafeFileHandle handle)
        {
            byte[] text = Raw(name);
            if (text.Length > 65532) { handle = null; return STATUS_OBJECT_NAME_INVALID; }
            GCHandle textPin = GCHandle.Alloc(text, GCHandleType.Pinned);
            GCHandle namePin = new GCHandle();
            GCHandle securityPin = new GCHandle();
            bool held = false;
            try
            {
                UNICODE_STRING us = new UNICODE_STRING();
                us.Length = us.MaximumLength = (ushort)text.Length;
                us.Buffer = textPin.AddrOfPinnedObject();
                object boxed = us;
                namePin = GCHandle.Alloc(boxed, GCHandleType.Pinned);
                OBJECT_ATTRIBUTES oa = new OBJECT_ATTRIBUTES();
                oa.Length = Marshal.SizeOf(typeof(OBJECT_ATTRIBUTES));
                oa.ObjectName = namePin.AddrOfPinnedObject();
                oa.Attributes = letterCase | OBJ_DONT_REPARSE;
                if (root != null)
                {
                    root.DangerousAddRef(ref held);
                    oa.RootDirectory = root.DangerousGetHandle();
                }
                if (security != null)
                {
                    securityPin = GCHandle.Alloc(security, GCHandleType.Pinned);
                    oa.SecurityDescriptor = securityPin.AddrOfPinnedObject();
                }
                IO_STATUS_BLOCK io;
                int status = NtCreateFile(out handle, access | Native.SYNCHRONIZE, ref oa, out io, ref allocation, 0x80, share, disposition, options | FILE_SYNCHRONOUS_IO_NONALERT, IntPtr.Zero, 0);
                if (status < 0)
                {
                    if (handle != null) handle.SetHandleAsInvalid();
                    handle = null;
                }
                if (status != STATUS_OPLOCK_BREAK_IN_PROGRESS) return status;
                // It is open, but reading it would wait all the same.
                handle.Dispose();
                handle = null;
                return STATUS_SHARING_VIOLATION;
            }
            finally
            {
                if (held) root.DangerousRelease();
                if (securityPin.IsAllocated) securityPin.Free();
                if (namePin.IsAllocated) namePin.Free();
                textPin.Free();
            }
        }

        public static Win32Exception Error(int status, string what)
        {
            return new Win32Exception(RtlNtStatusToDosError(status), what + ": 0x" + status.ToString("X8", System.Globalization.CultureInfo.InvariantCulture));
        }

        /// <summary>The same for whoever expects what the files of .NET throw; the number of the error stays in it (DiskFull).</summary>
        public static IOException IoError(int status, string what)
        {
            Win32Exception e = Error(status, what);
            return new IOException(e.Message, unchecked((int)0x80070000) | e.NativeErrorCode);
        }

        /// <summary>Renames by the handle (opened with DELETE): within the same folder, or to a full NT path on the same volume.</summary>
        public static int Rename(SafeFileHandle file, string newName)
        {
            return Move(file, null, newName);
        }

        /// <summary>
        /// Moves by the handle (opened with DELETE) to a folder on the same volume, given by its handle too; null = the same
        /// folder. A name that is taken ends with STATUS_OBJECT_NAME_COLLISION, nothing is ever replaced.
        /// </summary>
        public static int Move(SafeFileHandle file, SafeFileHandle folder, string newName)
        {
            return Move(file, folder, newName, FileRenameInformation, 0);
        }

        /// <summary>
        /// Renames by the handle within the same folder, in place of the file that has the name now, also when somebody reads
        /// that one: they keep what they have opened.
        /// </summary>
        public static int Replace(SafeFileHandle file, string name)
        {
            const int REPLACE_IF_EXISTS = 1, POSIX_SEMANTICS = 2;
            return Move(file, null, name, FileRenameInformationEx, REPLACE_IF_EXISTS | POSIX_SEMANTICS);
        }

        static int Move(SafeFileHandle file, SafeFileHandle folder, string newName, int what, int flags)
        {
            byte[] name = Raw(newName);
            int lengthAt = IntPtr.Size * 2;
            byte[] info = new byte[lengthAt + 4 + name.Length + 8];
            BitConverter.GetBytes(flags).CopyTo(info, 0);
            BitConverter.GetBytes(name.Length).CopyTo(info, lengthAt);
            name.CopyTo(info, lengthAt + 4);
            bool held = false;
            try
            {
                if (folder != null)
                {
                    folder.DangerousAddRef(ref held);
                    BitConverter.GetBytes(folder.DangerousGetHandle().ToInt64()).CopyTo(info, IntPtr.Size);
                }
                IO_STATUS_BLOCK io;
                return NtSetInformationFile(file, out io, info, info.Length, what);
            }
            finally { if (held) folder.DangerousRelease(); }
        }

        /// <summary>Deletes by the handle (opened with DELETE): the file that was checked, not whatever now has its name.</summary>
        public static int Delete(SafeFileHandle file)
        {
            IO_STATUS_BLOCK io;
            return NtSetInformationFile(file, out io, new byte[] { 1 }, 1, FileDispositionInformation);
        }

        /// <summary>
        /// Like Delete, but the name is gone at once, also when somebody still reads the file, and a read-only file goes too.
        /// The other names of the file keep that attribute.
        /// </summary>
        public static int DeleteNow(SafeFileHandle file)
        {
            const int DELETE = 1, POSIX_SEMANTICS = 2, IGNORE_READONLY_ATTRIBUTE = 0x10;
            IO_STATUS_BLOCK io;
            return NtSetInformationFile(file, out io, BitConverter.GetBytes(DELETE | POSIX_SEMANTICS | IGNORE_READONLY_ATTRIBUTE), 4, FileDispositionInformationEx);
        }

        /// <summary>The short 8.3 name; null = there is none.</summary>
        public static string ShortName(SafeFileHandle file)
        {
            byte[] b = new byte[256];
            IO_STATUS_BLOCK io;
            int status = NtQueryInformationFile(file, out io, b, b.Length, FileAlternateNameInformation);
            if (status == STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) throw Error(status, "krótka nazwa");
            return Encoding.Unicode.GetString(b, 4, BitConverter.ToInt32(b, 0));
        }

        /// <summary>Needs SeRestorePrivilege and a handle with DELETE.</summary>
        public static int SetShortName(SafeFileHandle file, string name)
        {
            byte[] text = Raw(name);
            byte[] info = new byte[4 + text.Length + 4];
            BitConverter.GetBytes(text.Length).CopyTo(info, 0);
            text.CopyTo(info, 4);
            IO_STATUS_BLOCK io;
            return NtSetInformationFile(file, out io, info, info.Length, FileShortNameInformation);
        }

        /// <summary>The processes that have the file open, ours included; a hint, so an error is an empty list.</summary>
        public static int[] Users(SafeFileHandle file)
        {
            byte[] b = new byte[8192];
            IO_STATUS_BLOCK io;
            if (NtQueryInformationFile(file, out io, b, b.Length, FileProcessIdsUsingFileInformation) < 0) return new int[0];
            int[] ids = new int[Math.Min(BitConverter.ToInt32(b, 0), (b.Length - IntPtr.Size) / IntPtr.Size)];
            for (int i = 0; i < ids.Length; i++) ids[i] = BitConverter.ToInt32(b, IntPtr.Size * (i + 1));
            return ids;
        }

        /// <summary>
        /// Nobody but this process has it open, in whatever way: one that may change the rights is not seen by the sharing of
        /// files, and it stays good after the file has moved. Not being told counts as somebody.
        /// </summary>
        public static bool Alone(SafeFileHandle file)
        {
            byte[] b = new byte[8192];
            IO_STATUS_BLOCK io;
            if (NtQueryInformationFile(file, out io, b, b.Length, FileProcessIdsUsingFileInformation) < 0) return false;
            int me = (int)Native.GetCurrentProcessId();
            for (int i = BitConverter.ToInt32(b, 0); i > 0; i--) if (BitConverter.ToInt32(b, IntPtr.Size * i) != me) return false;
            return true;
        }

        /// <summary>The names in a folder, by its handle (opened with FILE_READ_DATA): not of what now stands at its path.</summary>
        public static List<string> Names(SafeFileHandle folder)
        {
            List<string> names = new List<string>();
            byte[] b = new byte[64 * 1024];
            for (int what = FullDirectoryRestartInfo; Native.GetFileInformationByHandleEx(folder, what, b, b.Length); what = FullDirectoryInfo)
            {
                int next;
                for (int at = 0; ; at += next)
                {
                    // FILE_FULL_DIR_INFO: NextEntryOffset, …, FileNameLength in bytes, EaSize, FileName.
                    next = BitConverter.ToInt32(b, at);
                    names.Add(Encoding.Unicode.GetString(b, at + 68, BitConverter.ToInt32(b, at + 60)));
                    if (next == 0) break;
                }
            }
            int e = Marshal.GetLastWin32Error();
            if (e != NoMoreFiles) throw new Win32Exception(e);
            return names;
        }

        public class Link
        {
            public long Parent;
            public string Name;
        }

        /// <summary>All names of the file: the number of the folder and the name in it.</summary>
        public static Link[] Links(SafeFileHandle file)
        {
            for (int size = 4096; ; size *= 4)
            {
                byte[] b = new byte[size];
                IO_STATUS_BLOCK io;
                int status = NtQueryInformationFile(file, out io, b, size, FileHardLinkInformation);
                if (status == STATUS_BUFFER_OVERFLOW && size < 64 * 1024 * 1024) continue;
                if (status < 0) throw Error(status, "nazwy pliku");
                if (status != 0) continue;
                Link[] links = new Link[BitConverter.ToInt32(b, 4)];
                // FILE_LINK_ENTRY_INFORMATION: NextEntryOffset, (padding), ParentFileId, FileNameLength in characters, FileName.
                int at = 8;
                for (int i = 0; i < links.Length; i++)
                {
                    links[i] = new Link();
                    links[i].Parent = BitConverter.ToInt64(b, at + 8);
                    links[i].Name = Encoding.Unicode.GetString(b, at + 20, 2 * BitConverter.ToInt32(b, at + 16));
                    at += BitConverter.ToInt32(b, at);
                }
                return links;
            }
        }
    }
}
