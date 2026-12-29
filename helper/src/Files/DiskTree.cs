// The two real disks behind Mover.cs. Everything below the chosen file or folder is opened relative to a handle that is
// already open, so a link put on the way a moment later leads nowhere.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace.Files
{
    /// <summary>What both sides share: the error of Windows with the disk it came from.</summary>
    static class Disk
    {
        public static DiskProblem Problem(bool copy, int error)
        {
            string text = new Win32Exception(error).Message.Trim();
            return new DiskProblem(copy, error, text.EndsWith(".", StringComparison.Ordinal) ? text : text + ".");
        }

        public static T Ask<T>(bool copy, Func<T> what)
        {
            try { return what(); }
            catch (Win32Exception e) { throw Problem(copy, e.NativeErrorCode); }
        }

        public static void Do(bool copy, Action what)
        {
            try { what(); }
            catch (Win32Exception e) { throw Problem(copy, e.NativeErrorCode); }
        }

        public static int Code(int status) { return NtFile.Error(status, "").NativeErrorCode; }

        /// <summary>
        /// Tried for a while when somebody has the file open: an antivirus and the search of Windows look at every new file for
        /// a moment.
        /// </summary>
        public static int Patiently(Func<int> open, params int[] passing)
        {
            for (int i = 0; ; i++)
            {
                int status = open();
                if (status >= 0 || i == 20 || Array.IndexOf(passing, status) < 0) return status;
                Thread.Sleep(100);
            }
        }

        /// <summary>The date of the last reading stays as it is, whatever is read through this handle.</summary>
        public static void KeepAccessed(SafeFileHandle h)
        {
            try { FileApi.SetBasic(h, 0, -1, 0, 0); }
            // Only the date of the last opening is then today's: no reason to leave the file where it is.
            catch (Win32Exception) { }
        }
    }

    sealed class DiskItem : IMoveItem
    {
        public readonly SafeFileHandle Handle;
        readonly bool copy, dated;
        readonly int cluster;
        readonly string account;

        /// <summary>`dated`: the handle may write attributes, so reading can leave no trace in the dates.</summary>
        public DiskItem(SafeFileHandle handle, bool copy, bool dated, int cluster, string account)
        {
            this.account = account;
            Handle = handle;
            this.copy = copy;
            this.dated = dated;
            this.cluster = cluster;
        }

        public ItemFacts Facts() { return Disk.Ask(copy, delegate { return FileApi.Facts(Handle); }); }

        public List<Listed> List() { return Disk.Ask(copy, delegate { return FileApi.List(Handle); }); }

        public byte[] Rights() { return Disk.Ask(copy, delegate { return FileApi.OwnRights(Handle); }); }

        public byte[] Extra() { return Disk.Ask(copy, delegate { return FileApi.Extra(Handle); }); }

        public bool LetterCase() { return FileApi.LetterCase(Handle); }

        public List<DataFacts> Data()
        {
            return Disk.Ask(copy, delegate
            {
                List<DataFacts> all = FileApi.Streams(Handle, cluster);
                foreach (DataFacts d in all)
                {
                    // The kind belongs to each stream; the attributes of the file only say that one of them has it.
                    using (SafeFileHandle h = Stream(d.Name, Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, 0))
                    {
                        uint tag;
                        d.Sparse = (Folders.Attributes(h, out tag) & ItemFacts.Sparse) != 0;
                        d.Compressed = FileApi.Compressed(h);
                    }
                }
                return all;
            });
        }

        SafeFileHandle Stream(string name, uint access, uint share, uint options)
        {
            SafeFileHandle h = null;
            int status = Disk.Patiently(delegate
            {
                return NtFile.Open(Handle, name.Length == 0 ? "" : ":" + name + ":$DATA", access, copy && name.Length > 0 && (access & Native.FILE_WRITE_DATA) != 0 ? NtFile.FILE_CREATE : NtFile.FILE_OPEN,
                    options | NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_NO_RECALL, share, null, out h);
            }, NtFile.STATUS_SHARING_VIOLATION);
            if (status < 0) throw NtFile.Error(status, "strumień");
            return h;
        }

        public IMoveData Open(string stream, bool write)
        {
            return Disk.Ask(copy, delegate
            {
                if (write) return new DiskData(Stream(stream, Native.FILE_READ_DATA | Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES, Native.SHARE_ALL, FileApi.FILE_SEQUENTIAL_ONLY), copy);
                // Past the memory of Windows: what comes back was really on the disk. Nobody may write to the original meanwhile.
                uint access = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | (dated ? Native.FILE_WRITE_ATTRIBUTES : 0);
                SafeFileHandle h = Stream(stream, access, copy ? Native.SHARE_ALL : 1, FileApi.FILE_NO_INTERMEDIATE_BUFFERING);
                if (dated) Disk.KeepAccessed(h);
                return new DiskData(h, copy);
            });
        }

        public void SetExtra(byte[] extra) { Disk.Do(copy, delegate { FileApi.SetExtra(Handle, extra); }); }

        public void SetLetterCase() { Disk.Do(copy, delegate { FileApi.SetLetterCase(Handle); }); }

        public void SetRights(byte[] rights) { Disk.Do(copy, delegate { FileApi.SetOwnRights(Handle, rights, account); }); }

        public bool HasRights(byte[] rights) { return Disk.Ask(copy, delegate { return FileApi.HasOwnRights(Handle, rights); }); }

        public void Finish(ItemFacts like)
        {
            const uint settable = ItemFacts.ReadOnly | ItemFacts.Hidden | ItemFacts.SystemFile | ItemFacts.Archive | ItemFacts.Temporary | ItemFacts.NotIndexed;
            // „None of them”: zero would mean „leave as it is”.
            const uint normal = 0x80;
            Disk.Do(copy, delegate
            {
                bool packed = (like.Attributes & ItemFacts.Compressed) != 0;
                // New files in a compressed folder are compressed; the folder itself may have taken that from the one above.
                if (like.Folder && FileApi.Compressed(Handle) != packed) FileApi.SetCompressed(Handle, packed);
                uint attributes = like.Attributes & settable;
                FileApi.SetBasic(Handle, like.Created, like.Accessed, like.Written, attributes != 0 ? attributes : normal);
            });
        }

        public void Stamp(long written) { Disk.Do(copy, delegate { FileApi.SetBasic(Handle, 0, 0, written, 0); }); }

        public void Dispose() { Handle.Dispose(); }
    }

    sealed class DiskData : IMoveData
    {
        readonly SafeFileHandle h;
        readonly bool copy;

        public DiskData(SafeFileHandle h, bool copy)
        {
            this.h = h;
            this.copy = copy;
        }

        public List<Span> Parts()
        {
            return Disk.Ask(copy, delegate
            {
                byte[] standard = new byte[24];
                // FILE_STANDARD_INFO: allocated, length.
                if (!Native.GetFileInformationByHandleEx(h, 1, standard, standard.Length)) throw new Win32Exception(Marshal.GetLastWin32Error());
                long size = BitConverter.ToInt64(standard, 8);
                uint tag;
                if ((Folders.Attributes(h, out tag) & ItemFacts.Sparse) != 0) return FileApi.Allocated(h, size);
                List<Span> all = new List<Span>();
                all.Add(new Span(0, size));
                return all;
            });
        }

        public int Read(long at, Block into, int count) { return Disk.Ask(copy, delegate { return FileApi.Read(h, at, into, count); }); }

        public void Shape(DataFacts like)
        {
            Disk.Do(copy, delegate
            {
                // Both ways: a new file takes the compression of its folder.
                if (FileApi.Compressed(h) != like.Compressed) FileApi.SetCompressed(h, like.Compressed);
                if (like.Sparse) FileApi.SetSparse(h);
                // The whole length now: a disk without enough space says so at once, and holes need no writing.
                FileApi.SetEnd(h, like.Size);
            });
        }

        public void Write(long at, Block from, int count) { Disk.Do(copy, delegate { FileApi.Write(h, at, from, count); }); }

        public void End(long size) { }

        public void Dispose() { h.Dispose(); }
    }

    sealed class DiskSource : IMoveSource
    {
        readonly GuardedPath top;

        public DiskSource(GuardedPath top) { this.top = top; }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use)
        {
            if (use == Use.Look) return There(folder, name);
            // Another window that shows a folder does not change it. A file has to be free: a program may hold more of it in its memory.
            uint share = name.Folder ? Native.SHARE_ALL : use == Use.Alone ? 0u : 1u;
            uint access = Native.FILE_READ_DATA | FileApi.FILE_READ_EA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL;
            SafeFileHandle root = folder == null ? top.Handle : ((DiskItem)folder).Handle, h = null;
            // An empty name opens the same file again.
            string text = folder == null ? "" : name.Name;
            uint options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;
            bool dated = true;
            int status = Disk.Patiently(delegate { return NtFile.Open(root, text, access | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_OPEN, options, share, null, out h); }, NtFile.STATUS_SHARING_VIOLATION);
            if (status == NtFile.STATUS_ACCESS_DENIED)
            {
                dated = false;
                status = Disk.Patiently(delegate { return NtFile.Open(root, text, access, NtFile.FILE_OPEN, options, share, null, out h); }, NtFile.STATUS_SHARING_VIOLATION);
            }
            if (status == NtFile.STATUS_SHARING_VIOLATION) throw new DiskProblem(false, DiskProblem.SharingViolation, UsedBy(root, text, options));
            if (status < 0) throw Disk.Problem(false, Disk.Code(status));
            if (dated) Disk.KeepAccessed(h);
            return new DiskItem(h, false, dated, (int)top.Volume.ClusterBytes, null);
        }

        DiskItem There(IMoveItem folder, Listed name)
        {
            const int deletePending = unchecked((int)0xC0000056);
            const uint options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;
            SafeFileHandle root = null, h;
            try
            {
                // By its path: the handle that is open follows a thing that somebody has moved, also into the bin.
                if (folder == null) root = PathGuard.OpenRoot(top.Volume);
                int status = NtFile.Open(root ?? ((DiskItem)folder).Handle, folder == null ? top.Path.Substring(3) : name.Name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out h);
                if (status == NtFile.STATUS_NOT_A_DIRECTORY || status == deletePending) throw Disk.Problem(false, DiskProblem.FileNotFound);
                if (status < 0) throw Disk.Problem(false, Disk.Code(status));
                DiskItem item = new DiskItem(h, false, false, (int)top.Volume.ClusterBytes, null);
                bool same = false;
                try
                {
                    uint tag;
                    same = Disk.Ask(false, delegate { return (Folders.Attributes(h, out tag) & Native.ATTR_DIRECTORY) != 0; }) == name.Folder;
                    // A folder in the place of a file, or the other way: not this thing.
                    if (!same) throw Disk.Problem(false, DiskProblem.FileNotFound);
                    return item;
                }
                finally { if (!same) item.Dispose(); }
            }
            catch (Refusal e) { throw new DiskProblem(false, 0, e.Message); }
            finally { if (root != null) root.Dispose(); }
        }

        static string UsedBy(SafeFileHandle root, string text, uint options)
        {
            SafeFileHandle h;
            if (NtFile.Open(root, text, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out h) < 0) return "";
            using (h)
            {
                List<string> names = FileApi.Users(h);
                return names.Count == 0 ? "" : "Używa go teraz: " + string.Join(", ", names.ToArray()) + ".";
            }
        }
    }

    sealed class DiskTarget : IMoveTarget
    {
        const uint Options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;

        readonly SafeFileHandle chosen;
        readonly VolumeFacts volume;
        readonly string account;

        public DiskTarget(SafeFileHandle chosen, VolumeFacts volume, string account)
        {
            this.chosen = chosen;
            this.volume = volume;
            this.account = account;
        }

        public int ClusterBytes { get { return (int)volume.ClusterBytes; } }
        /// <summary>NTFS compresses only on clusters up to 4 KB.</summary>
        public bool CanCompress { get { return volume.ClusterBytes <= 4096; } }
        public string Disk { get { return volume.Letter + ":"; } }
        public bool SystemDisk { get { return volume.System; } }

        public long Free()
        {
            ulong available, total, free;
            if (!Native.GetDiskFreeSpaceEx(volume.Root, out available, out total, out free)) throw Files.Disk.Problem(true, Marshal.GetLastWin32Error());
            return (long)available;
        }

        SafeFileHandle Of(IMoveItem folder) { return folder == null ? chosen : ((DiskItem)folder).Handle; }

        DiskItem Item(SafeFileHandle h) { return new DiskItem(h, true, false, ClusterBytes, account); }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use, long reference)
        {
            SafeFileHandle h = null;
            uint access = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | (use == Use.Remove ? Native.DELETE : FileApi.FILE_READ_EA | Native.FILE_WRITE_ATTRIBUTES | Native.WRITE_DAC);
            // Changing the compression of a folder needs it; a read-only file would refuse.
            if (use == Use.Copy && name.Folder) access |= Native.FILE_WRITE_DATA;
            Func<int> open = delegate { return NtFile.Open(Of(folder), name.Name, access, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out h); };
            int status = Files.Disk.Patiently(open, NtFile.STATUS_SHARING_VIOLATION);
            if (status == NtFile.STATUS_ACCESS_DENIED && use == Use.Remove && Unlock(Of(folder), name.Name, reference)) status = open();
            if (status < 0) throw Files.Disk.Problem(true, Files.Disk.Code(status));
            if (Same(h, reference)) return Item(h);
            h.Dispose();
            throw Files.Disk.Problem(true, DiskProblem.FileNotFound);
        }

        static bool Same(SafeFileHandle h, long reference) { return Files.Disk.Ask(true, delegate { return FileApi.Facts(h).Reference; }) == reference; }

        /// <summary>A finished copy may have rights that forbid removing it, as its original has; its owner may change them.</summary>
        bool Unlock(SafeFileHandle folder, string name, long reference)
        {
            SafeFileHandle h;
            if (NtFile.Open(folder, name, Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | Native.WRITE_DAC, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out h) < 0) return false;
            using (h)
            {
                if (!Same(h, reference)) return false;
                try { FileApi.SetWorkingRights(h, null, account, false); }
                catch (Win32Exception) { return false; }
                return true;
            }
        }

        public IMoveItem Create(IMoveItem folder, string name, bool isFolder, byte[] rights, out long reference)
        {
            reference = 0;
            SafeFileHandle h;
            uint access = Native.FILE_READ_DATA | Native.FILE_WRITE_DATA | FileApi.FILE_APPEND_DATA | FileApi.FILE_READ_EA | FileApi.FILE_WRITE_EA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES
                | Native.READ_CONTROL | Native.WRITE_DAC | Native.DELETE;
            int status = NtFile.Open(Of(folder), name, access, NtFile.FILE_CREATE, isFolder ? NtFile.FILE_DIRECTORY_FILE : NtFile.FILE_NON_DIRECTORY_FILE, Native.SHARE_ALL, null, out h);
            if (status < 0) throw Files.Disk.Problem(true, Files.Disk.Code(status));
            DiskItem made = Item(h);
            try
            {
                Files.Disk.Do(true, delegate { FileApi.SetWorkingRights(h, rights, account, rights != null && FileApi.GivesRights(Of(folder), isFolder)); });
                reference = made.Facts().Reference;
            }
            catch
            {
                // Nobody else knows of it yet.
                try { FileApi.Remove(h); }
                catch (Win32Exception) { }
                made.Dispose();
                throw;
            }
            return made;
        }

        public void Link(IMoveItem file, IMoveItem folder, string name)
        {
            Files.Disk.Do(true, delegate { FileApi.Link(((DiskItem)file).Handle, Of(folder), name); });
        }

        public void Rename(IMoveItem item, string name)
        {
            int status = NtFile.Rename(((DiskItem)item).Handle, name);
            if (status < 0) throw Files.Disk.Problem(true, Files.Disk.Code(status));
        }

        /// <summary>
        /// Comparing read every part past the memory of Windows, which writes it out first; what is left is the journal of NTFS
        /// with the names, dates and lengths, and the memory of the disk itself.
        /// </summary>
        public void Flush(IMoveItem item) { Files.Disk.Do(true, delegate { FileApi.Flush(((DiskItem)item).Handle); }); }

        public void Remove(IMoveItem item) { Files.Disk.Do(true, delegate { FileApi.Remove(((DiskItem)item).Handle); }); }
    }

    sealed class DiskMemory : IMoveMemory, IDisposable
    {
        const uint Commit = 0x3000, ReadWrite = 4, Release = 0x8000;
        readonly List<Block> all = new List<Block>();

        /// <summary>From Windows itself, because reading past its memory needs an address on a page.</summary>
        public Block Take(int bytes)
        {
            Block b = new Block();
            b.Address = Native.VirtualAlloc(IntPtr.Zero, new UIntPtr((uint)bytes), Commit, ReadWrite);
            if (b.Address == IntPtr.Zero) throw new Refusal(Codes.Failed, "Komputerowi brakuje wolnej pamięci.");
            all.Add(b);
            return b;
        }

        public bool Same(Block a, Block b, int count) { return FileApi.Same(a, b, count); }

        public void Dispose()
        {
            foreach (Block b in all) Native.VirtualFree(b.Address, UIntPtr.Zero, Release);
            all.Clear();
        }
    }
}
