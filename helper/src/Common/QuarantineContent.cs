// Counts what a file or folder holds, by handles and by the file table, and removes exactly what was counted. No link is
// followed and no file is opened for its content.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class FolderItem
    {
        public string Name;
        public long Reference;
        public uint Attributes;
    }

    public sealed class QuarantineContent
    {
        public const uint FolderAccess = Native.FILE_READ_DATA | Native.FILE_TRAVERSE | Native.FILE_READ_ATTRIBUTES;
        public const uint OpenOptions = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;
        /// <summary>For what has to be a folder: Windows does not take „no recall” together with that, a folder has no content to fetch.</summary>
        public const uint FolderOptions = NtFile.FILE_DIRECTORY_FILE | NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT;
        const long NumberMask = 0xFFFFFFFFFFFFL;

        /// <summary>Files and size on disk, each file with more than one name once and at its main name, as in the scan (T8).</summary>
        public long Files, Bytes;
        /// <summary>Some file has another name elsewhere, so its space does not come back.</summary>
        public bool Shared;
        /// <summary>Every file and folder, the top one included.</summary>
        public readonly HashSet<long> References = new HashSet<long>();
        /// <summary>
        /// Two counts of a thing nobody changed between them have the same: made of the name, number, dates (not that of the last
        /// reading), attributes and last change of everything in it. No content is read for it.
        /// </summary>
        public string Stamp { get { return now + inside; } }
        /// <summary>
        /// What a seal is made of. The same as `Stamp` but for a single file: its dates are those of the file table, as they were in
        /// the versions before.
        /// </summary>
        public string Seal { get { return top + inside; } }
        /// <summary>The same without what a rename changes in the thing itself: what is the same after one, only got another name.</summary>
        public string Kept { get { return kept + inside; } }
        /// <summary>The same without the one file `Count` was told to leave out; null = none was.</summary>
        public string Rest;
        /// <summary>The number of the last change of the thing itself, and the newest one of what lies in it (DiskLog).</summary>
        public long Last, Newest;
        /// <summary>The latest date of coming to be or of change among everything counted, the thing itself included (FILETIME).</summary>
        public long NewestDate;

        const int StampTop = 16, StampBelow = 32;
        string now, top, kept, inside;
        long except;
        System.Security.Cryptography.SHA256 below = System.Security.Cryptography.SHA256.Create(), rest = System.Security.Cryptography.SHA256.Create();

        public static bool ValidStamp(string text)
        {
            if (text == null || text.Length != StampTop + StampBelow) return false;
            foreach (char c in text) if ((c < '0' || c > '9') && (c < 'a' || c > 'f')) return false;
            return true;
        }

        /// <summary>
        /// `open`: the thing opened, when its dates are to be those of now. A change gives new ones at once, but Windows writes them
        /// to the file table some time later, even after our own first look, so they are taken from Windows itself.
        /// </summary>
        byte[] Trace(RecordFacts f, long reference, string path, SafeFileHandle open)
        {
            long written = f.Written, changed = f.Changed;
            if (open != null) Dates(open, out written, out changed);
            NewestDate = Math.Max(NewestDate, Math.Max(f.Created, written));
            return Joined(path, reference, f.Created, written, changed, f.Usn, f.Attributes, f.Tag, f.Bytes, f.Names.Count, path.Length);
        }

        /// <summary>What a rename leaves as it is. The date of its creation is not there: a new name may take that over from the file that had it before.</summary>
        static byte[] Lasting(RecordFacts f, long reference, SafeFileHandle folder)
        {
            const uint archive = 0x20;
            long written = f.Written, changed;
            if (folder != null) Dates(folder, out written, out changed);
            return Joined("", reference, written, f.Attributes & ~archive, f.Tag, f.Names.Count, f.Security);
        }

        static byte[] Joined(string path, params long[] numbers)
        {
            byte[] b = new byte[numbers.Length * 8 + path.Length * 2];
            for (int i = 0; i < numbers.Length; i++) BitConverter.GetBytes(numbers[i]).CopyTo(b, i * 8);
            // Not through Encoding: half of a surrogate pair must stay what it is.
            for (int i = 0; i < path.Length; i++) BitConverter.GetBytes(path[i]).CopyTo(b, numbers.Length * 8 + i * 2);
            return b;
        }

        static void Dates(SafeFileHandle open, out long written, out long changed)
        {
            long[] times = new long[4];
            uint attributes;
            QuarantineFile.Basic(open, times, out attributes);
            written = times[2];
            changed = times[3];
        }

        void Note(RecordFacts f, long reference, string path, SafeFileHandle folder)
        {
            byte[] trace = Trace(f, reference, path, folder);
            below.TransformBlock(trace, 0, trace.Length, trace, 0);
            if (reference != except) rest.TransformBlock(trace, 0, trace.Length, trace, 0);
            Newest = Math.Max(Newest, f.Usn);
        }

        static string Hex(byte[] hash) { return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant(); }

        static string Mark(byte[] of)
        {
            using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create()) return Hex(h.ComputeHash(of)).Substring(0, StampTop);
        }

        static string Ended(System.Security.Cryptography.SHA256 h)
        {
            h.TransformFinalBlock(new byte[0], 0, 0);
            return Hex(h.Hash).Substring(0, StampBelow);
        }

        static Refusal Changing()
        {
            return new Refusal(Codes.Changed, "Zawartość zmienia się w tej chwili, więc nie da się jej policzyć. Zamknij program, który tam pisze, i spróbuj jeszcze raz.");
        }

        // ------------------------------------------------------------ the folder's own list

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int infoClass, IntPtr info, int size);

        public static List<FolderItem> List(SafeFileHandle folder)
        {
            const int first = 11, next = 10, size = 64 * 1024, noMoreFiles = 18, notFound = 2;
            List<FolderItem> all = new List<FolderItem>();
            IntPtr b = Marshal.AllocHGlobal(size);
            try
            {
                for (int what = first; GetFileInformationByHandleEx(folder, what, b, size); what = next)
                {
                    // FILE_ID_BOTH_DIR_INFO
                    for (int at = 0; ; )
                    {
                        FolderItem e = new FolderItem();
                        e.Name = Marshal.PtrToStringUni(IntPtr.Add(b, at + 104), Marshal.ReadInt32(b, at + 60) / 2);
                        e.Attributes = (uint)Marshal.ReadInt32(b, at + 56);
                        e.Reference = Marshal.ReadInt64(b, at + 96);
                        if (e.Name != "." && e.Name != "..") all.Add(e);
                        int step = Marshal.ReadInt32(b, at);
                        if (step == 0) break;
                        at += step;
                    }
                }
                int error = Marshal.GetLastWin32Error();
                if (error != noMoreFiles && error != notFound) throw new Win32Exception(error);
                return all;
            }
            finally { Marshal.FreeHGlobal(b); }
        }

        public static long ReferenceOf(SafeFileHandle h)
        {
            BY_HANDLE_FILE_INFORMATION info;
            if (!Native.GetFileInformationByHandle(h, out info)) throw new Win32Exception(Marshal.GetLastWin32Error());
            return (long)info.FileIndexHigh << 32 | info.FileIndexLow;
        }

        // ------------------------------------------------------------ counting

        sealed class Folder
        {
            public SafeFileHandle Handle;
            /// <summary>Below the counted thing: „\Sub\Deeper”.</summary>
            public string Path = "";
            public List<FolderItem> Items = new List<FolderItem>();
            /// <summary>For counting: what the file table said about each of Items.</summary>
            public readonly List<RecordFacts> Facts = new List<RecordFacts>();
            public int Next;
        }

        /// <summary>A file with more than one name, and those of them that lie in the counted thing.</summary>
        sealed class ManyNames
        {
            public RecordFacts Facts;
            public readonly List<string> Inside = new List<string>();
        }

        /// <summary>What Count was asked about.</summary>
        sealed class Asked
        {
            /// <summary>The name it is counted under, without the letter: for a thing in the quarantine the one it had before.</summary>
            public string Path;
            /// <summary>The folder it lies in, by its number; -1 = the one its path names.</summary>
            public long Parent;
            public QuarantineVolume Volume;
            /// <summary>May refuse for something inside; null = nothing is refused.</summary>
            public Func<FolderItem, RecordFacts, string> Check;
            public readonly Dictionary<long, ManyNames> Many = new Dictionary<long, ManyNames>();
            public readonly HashSet<long> Folders = new HashSet<long>();

            /// <summary>For the window: the last name of the counted thing and the way down from it.</summary>
            public string Inside(string below) { return Path.Substring(Path.LastIndexOf('\\') + 1) + below; }
        }

        /// <summary>
        /// `except`: the number of a file that is left out of `Rest`; 0 = none. Files inside a folder have the dates of the file
        /// table: to open each would take longer than to count them.
        /// </summary>
        public static QuarantineContent Count(SafeFileHandle top, long reference, string path, long parent, QuarantineVolume volume, Func<FolderItem, RecordFacts, string> check, long except)
        {
            QuarantineContent c = new QuarantineContent();
            c.except = except;
            Asked asked = new Asked();
            asked.Path = path;
            asked.Parent = parent;
            asked.Volume = volume;
            asked.Check = check;
            RecordFacts facts = Facts(asked, reference, "");
            c.Add(asked, facts, reference, "");
            bool walk = facts.Directory && !QuarantineRules.Link(facts.Tag);
            c.Last = facts.Usn;
            c.now = Mark(c.Trace(facts, reference, "", top));
            c.top = walk ? c.now : Mark(c.Trace(facts, reference, "", null));
            c.kept = Mark(Lasting(facts, reference, walk ? top : null));
            using (c.below)
            using (c.rest)
            {
                if (walk) c.Walk(asked, top, facts);
                c.inside = Ended(c.below);
                c.Rest = except == 0 ? null : (reference == except ? "" : c.top) + Ended(c.rest);
            }
            c.Finish(asked);
            return c;
        }

        static RecordFacts Facts(Asked asked, long reference, string below)
        {
            RecordFacts facts;
            try { facts = asked.Volume.Facts(reference); }
            catch (BadRecord e) { throw new Refusal(Codes.Failed, "Wpis „" + asked.Inside(below) + "” w tablicy plików jest uszkodzony (" + e.Message + "). Uruchom sprawdzanie dysku w Windowsie."); }
            if (facts == null) throw Changing();
            // Listing such a folder would fetch it from the cloud.
            if (facts.Directory && !QuarantineRules.Link(facts.Tag) && QuarantineRules.Cloud(facts.Attributes, facts.Tag)) throw new Refusal(Codes.Refused, QuarantineRules.SyncedWhy + " (" + asked.Inside(below) + ")");
            return facts;
        }

        void Walk(Asked asked, SafeFileHandle top, RecordFacts facts)
        {
            List<Folder> open = new List<Folder>();
            Folder f = new Folder();
            f.Handle = top;
            open.Add(f);
            asked.Folders.Add(facts.Number);
            try
            {
                Look(asked, f);
                while (open.Count > 0)
                {
                    f = open[open.Count - 1];
                    if (f.Next == f.Items.Count)
                    {
                        if (f.Handle != top) f.Handle.Dispose();
                        open.RemoveAt(open.Count - 1);
                        continue;
                    }
                    RecordFacts known = f.Facts[f.Next];
                    FolderItem item = f.Items[f.Next++];
                    Folder below = new Folder();
                    int status = NtFile.OpenExact(f.Handle, item.Name, FolderAccess, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, out below.Handle);
                    if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_NOT_A_DIRECTORY) throw Changing();
                    if (status < 0) throw new Refusal(Codes.Failed, "Folder „" + asked.Inside(f.Path + "\\" + item.Name) + "” nie dał się przeczytać (" + NtFile.Error(status, "folder").Message + ").");
                    open.Add(below);
                    if (ReferenceOf(below.Handle) != item.Reference) throw Changing();
                    below.Path = f.Path + "\\" + item.Name;
                    asked.Folders.Add(item.Reference & NumberMask);
                    Note(known, item.Reference, below.Path, below.Handle);
                    Look(asked, below);
                }
            }
            finally { foreach (Folder x in open) if (x.Handle != null && x.Handle != top) x.Handle.Dispose(); }
        }

        /// <summary>Counts everything right in the folder and leaves the folders to enter in its list.</summary>
        void Look(Asked asked, Folder f)
        {
            List<FolderItem> items = List(f.Handle);
            if (asked.Check != null && QuarantineRules.Bare(items.ConvertAll<string>(delegate(FolderItem i) { return i.Name; })))
                throw new Refusal(Codes.Refused, QuarantineRules.RepositoryWhy + (f.Path == "" ? "" : " (" + asked.Inside(f.Path) + ")"));
            foreach (FolderItem item in items)
            {
                string below = f.Path + "\\" + item.Name;
                RecordFacts facts = Facts(asked, item.Reference, below);
                string why = asked.Check == null ? null : asked.Check(item, facts);
                if (why != null) throw new Refusal(Codes.Refused, why + " (" + asked.Inside(below) + ")");
                Add(asked, facts, item.Reference, below);
                if (facts.Directory && !QuarantineRules.Link(facts.Tag))
                {
                    f.Items.Add(item);
                    f.Facts.Add(facts);
                }
                else Note(facts, item.Reference, below, null);
            }
        }

        void Add(Asked asked, RecordFacts facts, long reference, string below)
        {
            bool again = !References.Add(reference);
            if (!facts.Directory && facts.Names.Count > 1)
            {
                ManyNames m;
                if (!asked.Many.TryGetValue(facts.Number, out m)) asked.Many[facts.Number] = m = new ManyNames();
                m.Facts = facts;
                m.Inside.Add(asked.Path + below);
                return;
            }
            // Twice under its only name: it was moved while the folders were read.
            if (again) throw Changing();
            Bytes += facts.Bytes;
            if (!facts.Directory) Files++;
        }

        static bool InStore(string path) { return path.StartsWith("\\Windows\\WinSxS\\", StringComparison.OrdinalIgnoreCase); }

        /// <summary>The main name of two (T8): outside of the store of Windows, then the shorter one, then by the characters.</summary>
        static bool Better(string a, string b)
        {
            if (InStore(a) != InStore(b)) return !InStore(a);
            return a.Length != b.Length ? a.Length < b.Length : string.CompareOrdinal(a, b) < 0;
        }

        /// <summary>A file with more than one name counts here only when its main name lies here.</summary>
        void Finish(Asked asked)
        {
            if (asked.Many.Count == 0) return;
            using (SafeFileHandle root = PathGuard.OpenRoot(asked.Volume.Volume))
            {
                foreach (ManyNames m in asked.Many.Values)
                {
                    string best = m.Inside[0];
                    foreach (string p in m.Inside) if (Better(p, best)) best = p;
                    bool here = true;
                    if (m.Inside.Count < m.Facts.Names.Count)
                    {
                        Shared = true;
                        foreach (string p in Outside(asked, m, root)) if (Better(p, best)) here = false;
                    }
                    if (!here) continue;
                    Files++;
                    Bytes += m.Facts.Bytes;
                }
            }
        }

        /// <summary>
        /// The full paths of the names that do not lie in the counted thing; one that lies in the quarantine as it was before, so
        /// that a file is counted at the same name wherever its names went.
        /// </summary>
        static List<string> Outside(Asked asked, ManyNames m, SafeFileHandle root)
        {
            List<string> all = new List<string>();
            foreach (RecordName n in m.Facts.Names)
            {
                if (asked.Folders.Contains(n.Parent)) continue;
                // A counted file lies in no counted folder: one of its names is the one that was asked about.
                bool alone = asked.Folders.Count == 0;
                if (alone && n.Parent == asked.Parent) continue;
                RecordFacts folder = asked.Volume.FactsNow(n.Parent);
                if (folder == null) throw Changing();
                using (SafeFileHandle h = PathGuard.OpenById(root, (long)folder.Sequence << 48 | folder.Number))
                {
                    if (h == null) throw new Refusal(Codes.Refused, "Plik „" + n.Name + "” ma jeszcze inną nazwę, której folderu nie udało się sprawdzić.");
                    string full = PathGuard.PathOnVolume(h, asked.Volume.Volume).TrimEnd('\\') + "\\" + n.Name;
                    if (!(alone && full == asked.Path)) all.Add(asked.Volume.Origin == null ? full : asked.Volume.Origin(full));
                }
            }
            return all;
        }

        // ------------------------------------------------------------ removing

        /// <summary>
        /// Removes `name` from the folder `parent` with everything below, but only what is in `allowed`: a thing that somebody
        /// put there after the count stays, and so do the folders around it. What cannot be removed is left, the rest goes on.
        /// Returns the first thing that stayed and why; null = everything is gone.
        /// </summary>
        public static string Remove(SafeFileHandle parent, string name, long reference, HashSet<long> allowed)
        {
            string stayed = null;
            List<Folder> open = new List<Folder>();
            try
            {
                Folder f = Enter(parent, name, reference, allowed, "", ref stayed);
                if (f != null) open.Add(f);
                while (open.Count > 0)
                {
                    f = open[open.Count - 1];
                    if (f.Next < f.Items.Count)
                    {
                        FolderItem item = f.Items[f.Next++];
                        Folder below = Enter(f.Handle, item.Name, item.Reference, allowed, f.Path, ref stayed);
                        if (below != null) open.Add(below);
                        continue;
                    }
                    Drop(f.Handle, f.Path, ref stayed);
                    open.RemoveAt(open.Count - 1);
                }
            }
            finally { foreach (Folder f in open) f.Handle.Dispose(); }
            return stayed;
        }

        static void Stay(ref string stayed, string path, string why)
        {
            if (stayed == null) stayed = path.TrimStart('\\') + ": " + why;
        }

        static void Drop(SafeFileHandle h, string path, ref string stayed)
        {
            int status = NtFile.DeleteNow(h);
            h.Dispose();
            if (status < 0) Stay(ref stayed, path, NtFile.Error(status, "usuwanie").Message);
            QuarantinePoints.At("purge.deleted");
        }

        /// <summary>Removes a file or a link and returns null; a folder is returned open, with the list of what has to go first.</summary>
        static Folder Enter(SafeFileHandle parent, string name, long reference, HashSet<long> allowed, string above, ref string stayed)
        {
            string path = above + "\\" + name;
            if (!allowed.Contains(reference))
            {
                Stay(ref stayed, path, "tej rzeczy nie było tu przy przeniesieniu do kwarantanny");
                return null;
            }
            SafeFileHandle h = null;
            int status = 0;
            for (int i = 0; i < 20; i++)
            {
                // While it is open others may only read the folder: nobody can move a thing of somebody else into it.
                status = NtFile.OpenExact(parent, name, Native.DELETE | FolderAccess, NtFile.FILE_OPEN, FolderOptions, 1, out h);
                if (status == NtFile.STATUS_NOT_A_DIRECTORY)
                    status = NtFile.OpenExact(parent, name, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | OpenOptions, Native.SHARE_ALL, out h);
                if (status != NtFile.STATUS_SHARING_VIOLATION) break;
                // An antivirus or the index of Windows looks for a moment.
                Thread.Sleep(50);
            }
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) { Stay(ref stayed, path, NtFile.Error(status, "otwarcie").Message); return null; }
            Folder folder = null;
            try
            {
                if (ReferenceOf(h) != reference) { Stay(ref stayed, path, "to już inny plik"); return null; }
                uint tag;
                uint attributes = Folders.Attributes(h, out tag);
                if ((attributes & Native.ATTR_DIRECTORY) == 0 || ((attributes & Native.ATTR_REPARSE) != 0 && QuarantineRules.Link(tag))) { Drop(h, path, ref stayed); return null; }
                folder = new Folder();
                folder.Handle = h;
                folder.Path = path;
                folder.Items = List(h);
                return folder;
            }
            finally { if (folder == null || folder.Items == null) h.Dispose(); }
        }
    }
}
