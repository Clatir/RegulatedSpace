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
    /// <summary>One side of the move being asked: an error of Windows comes back with the disk it came from.</summary>
    class DiskAsk
    {
        public readonly bool Copy;

        public DiskAsk(bool copy) { Copy = copy; }

        public DiskProblem Problem(int error)
        {
            string text = new Win32Exception(error).Message.Trim();
            return new DiskProblem(Copy, error, text.EndsWith(".", StringComparison.Ordinal) ? text : text + ".");
        }

        public static int Code(int status) { return NtFile.Error(status, "").NativeErrorCode; }

        public DiskProblem Refused(int status) { return Failed(Code(status)); }

        public virtual DiskProblem Failed(int error) { return Problem(error); }

        /// <summary>The call itself: a disk of this computer always answers, a server is given only so much time.</summary>
        protected virtual T Call<T>(Func<T> what) { return what(); }

        /// <summary>Also this is a question to a server, which may be silent just then.</summary>
        public virtual void Close(SafeFileHandle h) { h.Dispose(); }

        public T Ask<T>(Func<T> what)
        {
            try { return Call(what); }
            catch (Win32Exception e) { throw Failed(e.NativeErrorCode); }
        }

        public void Do(Action what)
        {
            Ask(delegate
            {
                what();
                return 0;
            });
        }

        /// <summary>
        /// The answer to an opening. Tried for a while when somebody has the file open: an antivirus and the search of Windows
        /// look at every new file for a moment.
        /// </summary>
        public int Open(Func<int> open, params int[] passing)
        {
            for (int i = 0; ; i++)
            {
                int status = Call(open);
                if (status >= 0 || i == 20 || Array.IndexOf(passing, status) < 0) return status;
                Thread.Sleep(100);
            }
        }

        public delegate int Opening(out SafeFileHandle h);

        /// <summary>What is open here is closed also when nobody waits for it any more (MoveAsk.Call).</summary>
        sealed class Opened : IDisposable
        {
            public SafeFileHandle Handle;
            public void Dispose() { if (Handle != null) Handle.Dispose(); }
        }

        public int Open(out SafeFileHandle h, Opening open, params int[] passing)
        {
            Opened o = null;
            for (int i = 0; ; i++)
            {
                int status = 0;
                o = Call(delegate
                {
                    Opened now = new Opened();
                    status = open(out now.Handle);
                    return now;
                });
                h = o.Handle;
                if (status >= 0 || i == 20 || Array.IndexOf(passing, status) < 0) return status;
                Thread.Sleep(100);
            }
        }

        /// <summary>The date of the last reading stays as it is, whatever is read through this handle.</summary>
        public virtual void KeepAccessed(SafeFileHandle h)
        {
            try { FileApi.SetBasic(h, 0, -1, 0, 0); }
            // Only the date of the last opening is then today's: no reason to leave the file where it is.
            catch (Win32Exception) { }
        }
    }

    class DiskItem : IMoveItem
    {
        public readonly SafeFileHandle Handle;
        protected readonly DiskAsk disk;
        protected readonly bool dated;
        protected readonly int cluster;
        readonly string account;
        readonly uint main;

        /// <summary>
        /// `dated`: the handle may write attributes, so reading can leave no trace in the dates. `main`: what this very handle may do
        /// with the main stream, Native.FILE_READ_DATA past the memory of Windows or FILE_WRITE_DATA; 0 = neither. Each opening less
        /// is one question less for an antivirus and for a server.
        /// </summary>
        public DiskItem(SafeFileHandle handle, DiskAsk disk, bool dated, int cluster, string account, uint main)
        {
            this.account = account;
            this.main = main;
            Handle = handle;
            this.disk = disk;
            this.dated = dated;
            this.cluster = cluster;
        }

        public virtual ItemFacts Facts() { return disk.Ask(delegate { return FileApi.Facts(Handle); }); }

        public virtual List<Listed> List() { return disk.Ask(delegate { return FileApi.List(Handle); }); }

        public virtual byte[] Rights() { return disk.Ask(delegate { return FileApi.OwnRights(Handle); }); }

        public virtual byte[] Extra() { return disk.Ask(delegate { return FileApi.Extra(Handle); }); }

        public virtual bool LetterCase() { return FileApi.LetterCase(Handle); }

        public virtual List<DataFacts> Data()
        {
            return disk.Ask(delegate
            {
                List<DataFacts> all = FileApi.Streams(Handle, cluster, false);
                foreach (DataFacts d in all) Kind(d);
                return all;
            });
        }

        /// <summary>The kind belongs to each stream; the attributes of the file only say that one of them has it.</summary>
        protected void Kind(DataFacts d)
        {
            SafeFileHandle h = d.Name.Length == 0 ? Handle : Stream(d.Name, Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, 0);
            try
            {
                uint tag;
                d.Sparse = (FileApi.Attributes(h, out tag) & ItemFacts.Sparse) != 0;
                d.Compressed = FileApi.Compressed(h);
            }
            finally { if (h != Handle) disk.Close(h); }
        }

        /// <summary>To be asked inside disk.Ask.</summary>
        SafeFileHandle Stream(string name, uint access, uint share, uint options)
        {
            SafeFileHandle h = null;
            int status = disk.Open(out h, delegate(out SafeFileHandle o)
            {
                return NtFile.Open(Handle, name.Length == 0 ? "" : ":" + name + ":$DATA", access, disk.Copy && name.Length > 0 && (access & Native.FILE_WRITE_DATA) != 0 ? NtFile.FILE_CREATE : NtFile.FILE_OPEN,
                    options | NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_NO_RECALL, share, null, out o);
            }, NtFile.STATUS_SHARING_VIOLATION);
            if (status < 0) throw NtFile.Error(status, "strumień");
            return h;
        }

        /// <summary>
        /// Set for a copy on a disk without an arm: what is large is written past the memory of Windows. An arm that also has the
        /// original under it would go to and fro with every block, and Windows gathers more before it writes.
        /// </summary>
        public bool Armless;

        protected virtual bool Direct(bool large) { return large && Armless; }

        public IMoveData Open(string stream, bool write, bool large)
        {
            bool direct = write && Direct(large);
            if (stream.Length == 0 && !direct && main == (write ? Native.FILE_WRITE_DATA : Native.FILE_READ_DATA)) return DataOf(Handle, false, false);
            return disk.Ask(delegate
            {
                if (write) return DataOf(Stream(stream, Native.FILE_READ_DATA | Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES, Native.SHARE_ALL, direct ? FileApi.FILE_NO_INTERMEDIATE_BUFFERING : FileApi.FILE_SEQUENTIAL_ONLY), true, direct);
                uint access = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | (dated ? Native.FILE_WRITE_ATTRIBUTES : 0);
                SafeFileHandle h = Stream(stream, access, disk.Copy ? Native.SHARE_ALL : 1, FileApi.FILE_NO_INTERMEDIATE_BUFFERING);
                bool ready = false;
                try
                {
                    if (dated) disk.KeepAccessed(h);
                    ready = true;
                    return DataOf(h, true, false);
                }
                finally { if (!ready) disk.Close(h); }
            });
        }

        /// <summary>`own`: opened for the data alone, and closed with them. `direct`: for writing past the memory of Windows.</summary>
        protected virtual IMoveData DataOf(SafeFileHandle h, bool own, bool direct) { return new DiskData(h, disk, own, direct); }

        readonly int[] gives = new int[2];

        /// <summary>FileApi.GivesRights of this folder of the copy, asked once: its rights stay until everything is in it.</summary>
        public bool Gives(bool toFolders)
        {
            int which = toFolders ? 1 : 0;
            if (gives[which] == 0) gives[which] = FileApi.GivesRights(Handle, toFolders) ? 1 : -1;
            return gives[which] > 0;
        }

        public void SetExtra(byte[] extra) { disk.Do(delegate { FileApi.SetExtra(Handle, extra); }); }

        public void SetLetterCase() { disk.Do(delegate { FileApi.SetLetterCase(Handle); }); }

        public virtual void SetRights(byte[] rights) { disk.Do(delegate { FileApi.SetOwnRights(Handle, rights, account); }); }

        public virtual bool HasRights(byte[] rights) { return disk.Ask(delegate { return FileApi.HasOwnRights(Handle, rights); }); }

        protected const uint Settable = ItemFacts.ReadOnly | ItemFacts.Hidden | ItemFacts.SystemFile | ItemFacts.Archive | ItemFacts.Temporary | ItemFacts.NotIndexed;
        /// <summary>„None of them”: zero would mean „leave as it is”.</summary>
        protected const uint Normal = 0x80;

        public virtual void Finish(ItemFacts like)
        {
            disk.Do(delegate
            {
                bool packed = (like.Attributes & ItemFacts.Compressed) != 0;
                // New files in a compressed folder are compressed; the folder itself may have taken that from the one above.
                if (like.Folder && FileApi.Compressed(Handle) != packed) FileApi.SetCompressed(Handle, packed);
                uint attributes = like.Attributes & Settable;
                FileApi.SetBasic(Handle, like.Created, like.Accessed, like.Written, attributes != 0 ? attributes : Normal);
            });
        }

        public virtual void Stamp(long written) { disk.Do(delegate { FileApi.SetBasic(Handle, 0, 0, written, 0); }); }

        public void Dispose() { disk.Close(Handle); }
    }

    class DiskData : IMoveData
    {
        protected readonly SafeFileHandle h;
        protected readonly DiskAsk disk;
        readonly bool own, direct;

        public DiskData(SafeFileHandle h, DiskAsk disk, bool own, bool direct)
        {
            this.direct = direct;
            this.h = h;
            this.disk = disk;
            this.own = own;
        }

        public virtual List<Span> Parts() { return disk.Ask(delegate { return FileApi.Parts(h); }); }

        public virtual int Read(long at, Block into, int count) { return disk.Ask(delegate { return FileApi.Read(h, at, into, count); }); }

        public virtual void Shape(DataFacts like)
        {
            disk.Do(delegate
            {
                // Both ways: a new file takes the compression of its folder.
                if (FileApi.Compressed(h) != like.Compressed) FileApi.SetCompressed(h, like.Compressed);
                if (like.Sparse) FileApi.SetSparse(h);
                // The whole length now: a disk without enough space says so at once, and holes need no writing.
                FileApi.SetEnd(h, like.Size);
            });
        }

        public void Write(long at, Block from, int count)
        {
            disk.Do(delegate
            {
                // Past the memory of Windows only whole pages can be written: the last one has zeros after the data, and End cuts them off.
                if (direct)
                {
                    int whole = (count + 4095) / 4096 * 4096;
                    FileApi.Clear(from, count, whole);
                    count = whole;
                }
                FileApi.Write(h, at, from, count);
            });
        }

        public virtual void End(long size) { if (direct) disk.Do(delegate { FileApi.SetEnd(h, size); }); }

        public void Dispose() { if (own) disk.Close(h); }
    }

    class DiskSource : IMoveSource
    {
        protected readonly DiskAsk disk;
        protected readonly SafeFileHandle top;
        protected readonly int cluster;
        readonly Func<SafeFileHandle> root;
        readonly string below;

        /// <summary>`root` opens the root of its disk anew, and `below` is the path of the thing from there.</summary>
        protected DiskSource(DiskAsk disk, SafeFileHandle top, int cluster, Func<SafeFileHandle> root, string below)
        {
            this.disk = disk;
            this.top = top;
            this.cluster = cluster;
            this.root = root;
            this.below = below;
        }

        public DiskSource(GuardedPath top) : this(new DiskAsk(false), top.Handle, (int)top.Volume.ClusterBytes, delegate { return PathGuard.OpenRoot(top.Volume); }, top.Path.Substring(3)) { }

        public virtual bool Sure { get { return true; } }
        /// <summary>On a disk of this computer a link is seen as one.</summary>
        public virtual string Link(IMoveItem folder, IMoveItem item, string below) { return null; }
        public virtual string Doubt(IMoveItem item) { return null; }

        protected virtual DiskItem Item(SafeFileHandle h, bool dated, uint main) { return new DiskItem(h, disk, dated, cluster, null, main); }

        /// <summary>What is asked for when something of the original is opened.</summary>
        protected virtual uint Reading { get { return Native.FILE_READ_DATA | FileApi.FILE_READ_EA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL; } }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use)
        {
            if (use == Use.Look) return There(folder, name);
            // Another window that shows a folder does not change it. A file has to be free: a program may hold more of it in its memory.
            uint share = name.Folder ? Native.SHARE_ALL : use == Use.Alone ? 0u : 1u;
            uint access = Reading;
            SafeFileHandle root = folder == null ? top : ((DiskItem)folder).Handle, h = null;
            // An empty name opens the same file again.
            string text = folder == null ? "" : name.Name;
            uint options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL, main = use == Use.Read && !name.Folder ? Native.FILE_READ_DATA : 0;
            // What is read comes from the disk itself. Nobody may write to the original meanwhile.
            if (main != 0) options |= FileApi.FILE_NO_INTERMEDIATE_BUFFERING;
            bool dated = true;
            int status = disk.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(root, text, access | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_OPEN, options, share, null, out o); }, NtFile.STATUS_SHARING_VIOLATION);
            if (status == NtFile.STATUS_ACCESS_DENIED)
            {
                dated = false;
                status = disk.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(root, text, access, NtFile.FILE_OPEN, options, share, null, out o); }, NtFile.STATUS_SHARING_VIOLATION);
            }
            if (status == NtFile.STATUS_SHARING_VIOLATION) throw new DiskProblem(false, DiskProblem.SharingViolation, UsedBy(root, text, options));
            if (status < 0) throw disk.Refused(status);
            bool ready = false;
            try
            {
                // Only where something is read: a file's data now, the list of a folder always.
                if (dated && (main != 0 || name.Folder)) disk.KeepAccessed(h);
                ready = true;
                return Item(h, dated, main);
            }
            finally { if (!ready) disk.Close(h); }
        }

        DiskItem There(IMoveItem folder, Listed name)
        {
            const int deletePending = unchecked((int)0xC0000056);
            const uint options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;
            SafeFileHandle fresh = null, h = null;
            try
            {
                // By its path: the handle that is open follows a thing that somebody has moved, also into the bin.
                if (folder == null) fresh = disk.Ask(root);
                int status = disk.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(fresh ?? ((DiskItem)folder).Handle, folder == null ? below : name.Name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out o); });
                if (status == NtFile.STATUS_NOT_A_DIRECTORY || status == deletePending) throw disk.Problem(DiskProblem.FileNotFound);
                if (status < 0) throw disk.Refused(status);
                DiskItem item = Item(h, false, 0);
                bool same = false;
                try
                {
                    uint tag;
                    same = disk.Ask(delegate { return (FileApi.Attributes(h, out tag) & Native.ATTR_DIRECTORY) != 0; }) == name.Folder;
                    // A folder in the place of a file, or the other way: not this thing.
                    if (!same) throw disk.Problem(DiskProblem.FileNotFound);
                    return item;
                }
                finally { if (!same) item.Dispose(); }
            }
            catch (Refusal e) { throw new DiskProblem(false, 0, e.Message); }
            finally { if (fresh != null) disk.Close(fresh); }
        }

        /// <summary>„Używa go teraz: …” or nothing.</summary>
        protected virtual string UsedBy(SafeFileHandle root, string text, uint options)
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
        static readonly DiskAsk disk = new DiskAsk(true);
        static readonly MoveLimits All = new MoveLimits();

        const uint Options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;

        readonly SafeFileHandle chosen;
        readonly VolumeFacts volume;
        readonly string account;
        /// <summary>Says how large files are written (DiskItem.Armless).</summary>
        public bool Armless;

        public DiskTarget(SafeFileHandle chosen, VolumeFacts volume, string account)
        {
            Armless = FileApi.Armless(volume.Letter);
            this.chosen = chosen;
            this.volume = volume;
            this.account = account;
        }

        public int ClusterBytes { get { return (int)volume.ClusterBytes; } }
        /// <summary>NTFS compresses only on clusters up to 4 KB.</summary>
        public bool CanCompress { get { return volume.ClusterBytes <= 4096; } }
        public MoveLimits Limits { get { return All; } }
        /// <summary>NTFS keeps every name and date a disk or a server gives.</summary>
        public string Reason(string name, ItemFacts facts) { return null; }
        public bool Holds(long size) { return true; }
        public string Doubt(IMoveItem item) { return null; }
        public string Disk { get { return volume.Letter + ":"; } }
        public bool SystemDisk { get { return volume.System; } }

        public long Free()
        {
            ulong available, total, free;
            if (!Native.GetDiskFreeSpaceEx(volume.Root, out available, out total, out free)) throw disk.Problem(Marshal.GetLastWin32Error());
            return (long)available;
        }

        SafeFileHandle Of(IMoveItem folder) { return folder == null ? chosen : ((DiskItem)folder).Handle; }

        DiskItem Item(SafeFileHandle h, uint main) { return new DiskItem(h, disk, false, ClusterBytes, account, main) { Armless = Armless }; }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use, long reference)
        {
            SafeFileHandle h = null;
            uint access = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | (use == Use.Remove ? Native.DELETE : FileApi.FILE_READ_EA | Native.FILE_WRITE_ATTRIBUTES | Native.WRITE_DAC);
            // Changing the compression of a folder needs it; a read-only file would refuse.
            if (use == Use.Copy && name.Folder) access |= Native.FILE_WRITE_DATA;
            // The data is read through another handle (DiskItem.Open). An antivirus looks at the new file at this opening, and past the
            // memory of Windows that took it twice as long.
            Func<int> open = delegate { return NtFile.Open(Of(folder), name.Name, access, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out h); };
            int status = disk.Open(open, NtFile.STATUS_SHARING_VIOLATION);
            if (status == NtFile.STATUS_ACCESS_DENIED && use == Use.Remove && Unlock(Of(folder), name.Name, reference)) status = open();
            if (status < 0) throw disk.Refused(status);
            if (Same(h, reference)) return Item(h, 0);
            h.Dispose();
            throw disk.Problem(DiskProblem.FileNotFound);
        }

        static bool Same(SafeFileHandle h, long reference) { return disk.Ask(delegate { return FileApi.Facts(h).Reference; }) == reference; }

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
            int status = NtFile.Open(Of(folder), name, access, NtFile.FILE_CREATE, isFolder ? NtFile.FILE_DIRECTORY_FILE : NtFile.FILE_NON_DIRECTORY_FILE | FileApi.FILE_SEQUENTIAL_ONLY, Native.SHARE_ALL, null, out h);
            if (status < 0) throw disk.Refused(status);
            DiskItem made = Item(h, isFolder ? 0 : Native.FILE_WRITE_DATA), up = folder as DiskItem;
            try
            {
                disk.Do(delegate { FileApi.SetWorkingRights(h, rights, account, rights != null && (up == null ? FileApi.GivesRights(chosen, isFolder) : up.Gives(isFolder))); });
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
            disk.Do(delegate { FileApi.Link(((DiskItem)file).Handle, Of(folder), name); });
        }

        public void Rename(IMoveItem item, string name)
        {
            int status = NtFile.Rename(((DiskItem)item).Handle, name);
            if (status < 0) throw disk.Refused(status);
        }

        /// <summary>What was on its way when a disk of this computer goes away is on it or is not; nobody can look.</summary>
        public string Which(string before, string after) { return null; }

        /// <summary>
        /// Comparing read every part past the memory of Windows, which writes it out first; what is left is the journal of NTFS
        /// with the names, dates and lengths, and the memory of the disk itself.
        /// </summary>
        public void Flush(IMoveItem item) { disk.Do(delegate { FileApi.Flush(((DiskItem)item).Handle); }); }

        public void Remove(IMoveItem item) { disk.Do(delegate { FileApi.Remove(((DiskItem)item).Handle); }); }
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
            lock (all) all.Add(b);
            return b;
        }

        public bool Same(Block a, Block b, int count) { return FileApi.Same(a, b, count); }

        /// <summary>Windows may still be writing into it for a server that has not answered: it stays until the program ends.</summary>
        public void Leave() { all.Clear(); }

        public void Dispose()
        {
            foreach (Block b in all) Native.VirtualFree(b.Address, UIntPtr.Zero, Release);
            all.Clear();
        }
    }
}
