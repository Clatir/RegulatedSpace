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
        /// <summary>How many names of files lie here, every one of them.</summary>
        public long Names;
        /// <summary>Some file has another name elsewhere, so its space does not come back.</summary>
        public bool Shared;
        public QuarantineSum Sum { get { return new QuarantineSum(Files, Bytes, Names); } }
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

        internal const int StampTop = 16, StampBelow = 32;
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
            return TraceOf(f, reference, path, written, changed);
        }

        internal static byte[] TraceOf(RecordFacts f, long reference, string path, long written, long changed)
        {
            return Joined(path, reference, f.Created, written, changed, f.Usn, f.Attributes, f.Tag, f.Bytes, f.Names.Count, path.Length);
        }

        /// <summary>What a rename leaves as it is. The date of its creation is not there: a new name may take that over from the file that had it before.</summary>
        internal static byte[] Lasting(RecordFacts f, long reference, SafeFileHandle folder)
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

        internal static string Hex(byte[] hash) { return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant(); }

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
            catch (BadRecord e) { throw new Refusal(Codes.Failed, "Wpis „" + asked.Inside(below) + "” w spisie plików jest uszkodzony (" + e.Message + "). Uruchom sprawdzanie dysku w Windowsie."); }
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
            if (!facts.Directory) Names++;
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
        /// Returns one thing that stayed and why; null = everything is gone. `folder`: what the thing is said to be, so that
        /// the right way of opening it is tried first. `threads`: how many files may go at a time.
        /// </summary>
        public static string Remove(SafeFileHandle parent, string name, long reference, bool folder, HashSet<long> allowed, PurgeSteps steps, int threads)
        {
            using (QuarantineRemoval r = new QuarantineRemoval(allowed, steps)) return r.Run(parent, name, reference, folder, threads);
        }
    }

    /// <summary>
    /// The marks of a file with one name as `QuarantineContent` has them, from its record alone: to open it and to count it as a thing of
    /// its own takes many times longer, and of a group there are a thousand. One thread at a time.
    /// </summary>
    public sealed class QuarantineMarks : IDisposable
    {
        readonly System.Security.Cryptography.SHA256 hash = System.Security.Cryptography.SHA256.Create();
        /// <summary>A file has nothing below it, and this is the mark of nothing.</summary>
        static readonly string Nothing = Below();

        static string Below()
        {
            using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create()) return QuarantineContent.Hex(h.ComputeHash(new byte[0])).Substring(0, QuarantineContent.StampBelow);
        }

        /// <summary>A whole mark from the part that says something, the only one a seal of a group has.</summary>
        public static string Whole(string top) { return top + Nothing; }
        public static string Top(string whole) { return whole.Substring(0, QuarantineContent.StampTop); }

        string Of(byte[] trace) { return Whole(QuarantineContent.Hex(hash.ComputeHash(trace)).Substring(0, QuarantineContent.StampTop)); }

        /// <summary>`Stamp`: with the dates an open handle says.</summary>
        public string Stamp(RecordFacts f, long reference, long written, long changed) { return Of(QuarantineContent.TraceOf(f, reference, "", written, changed)); }
        public string Seal(RecordFacts f, long reference) { return Stamp(f, reference, f.Written, f.Changed); }
        public string Kept(RecordFacts f, long reference) { return Of(QuarantineContent.Lasting(f, reference, null)); }

        public void Dispose() { ((IDisposable)hash).Dispose(); }
    }

    /// <summary>
    /// One removal. A disk answers to many questions at once, so several threads take the files of the folders, always from the
    /// folder that was entered last: few of them are open at a time. A folder goes when the last thing in it is done.
    /// </summary>
    sealed class QuarantineRemoval : IDisposable
    {
        const int Together = 32;
        /// <summary>How long one file in use may keep a thread, and how long all of them together: an antivirus looks for a moment, a program stays.</summary>
        const int Attempts = 20, WaitMs = 50, MostWaits = 400;

        sealed class Folder
        {
            public Folder Above;
            public SafeFileHandle Handle;
            /// <summary>Below the removed thing: „\Sub\Deeper”.</summary>
            public string Path;
            public List<FolderItem> Items;
            /// <summary>The first of Items nobody has taken, and how many are not done yet.</summary>
            public int Next, Left;
        }

        readonly HashSet<long> allowed;
        readonly PurgeSteps steps;
        /// <summary>Guards everything below, and the numbers in the folders.</summary>
        readonly object gate = new object();
        /// <summary>Folders with something to take, the last entered at the end; and all that are open.</summary>
        readonly List<Folder> ready = new List<Folder>();
        readonly HashSet<Folder> open = new HashSet<Folder>();
        string stayed;
        int waits;
        /// <summary>One thread ended with an error nobody foresaw: what it had taken is never done, and the others must not wait for it.</summary>
        bool broken;

        public QuarantineRemoval(HashSet<long> allowed, PurgeSteps steps)
        {
            this.allowed = allowed;
            this.steps = steps;
        }

        public string Run(SafeFileHandle parent, string name, long reference, bool folder, int threads)
        {
            Folder top = Enter(null, parent, name, reference, folder);
            if (top == null) return stayed;
            Open(top);
            if (threads > 1) AtOnce.Each(threads, delegate(int i) { Guarded(); });
            else Guarded();
            // Only now: while others were at the last things, a thread with nothing to do could not know whether they would end them.
            if (steps.Stopped && open.Count > 0) Stay("", PurgeSteps.StoppedWhy);
            return stayed;
        }

        /// <summary>One of many files of the same folder: what each of them waits for one in use counts together. null = it is gone.</summary>
        public string One(SafeFileHandle parent, string name, long reference)
        {
            stayed = null;
            Folder f = Enter(null, parent, name, reference, false);
            if (f == null) return stayed;
            f.Handle.Dispose();
            return "to już folder, a nie plik";
        }

        public void Dispose() { foreach (Folder f in open) f.Handle.Dispose(); }

        void Stay(string path, string why)
        {
            lock (gate) if (stayed == null) stayed = path == "" ? why : path.TrimStart('\\') + ": " + why;
        }

        /// <summary>One with nothing in it is done at once: no thread ever takes anything of it.</summary>
        void Open(Folder f)
        {
            f.Left = f.Items.Count;
            bool empty = f.Left == 0;
            lock (gate)
            {
                open.Add(f);
                if (!empty)
                {
                    ready.Add(f);
                    Monitor.PulseAll(gate);
                }
            }
            if (empty) Finish(f);
        }

        void Guarded()
        {
            bool whole = false;
            try
            {
                Work();
                whole = true;
            }
            finally
            {
                if (!whole)
                    lock (gate)
                    {
                        broken = true;
                        Monitor.PulseAll(gate);
                    }
            }
        }

        void Work()
        {
            for (Folder f; ; )
            {
                int from, to;
                lock (gate)
                {
                    while (ready.Count == 0 && open.Count > 0 && !steps.Stopped && !broken) Monitor.Wait(gate, WaitMs);
                    if (ready.Count == 0 || steps.Stopped || broken) return;
                    f = ready[ready.Count - 1];
                    from = f.Next;
                    // A folder ends what one thread takes: it goes down there, and the others take the rest.
                    for (to = from; to < f.Items.Count && to - from < Together; )
                        if ((f.Items[to++].Attributes & Native.ATTR_DIRECTORY) != 0) break;
                    f.Next = to;
                    if (to == f.Items.Count) ready.RemoveAt(ready.Count - 1);
                }
                int done = 0;
                for (int i = from; i < to; i++)
                {
                    if (steps.Stopped) break;
                    FolderItem item = f.Items[i];
                    Folder below = Enter(f, f.Handle, item.Name, item.Reference, (item.Attributes & Native.ATTR_DIRECTORY) != 0);
                    // Not done before everything in it is.
                    if (below == null) done++;
                    else Open(below);
                }
                Done(f, done);
            }
        }

        void Done(Folder f, int count)
        {
            if (count == 0) return;
            lock (gate) if ((f.Left -= count) > 0) return;
            Finish(f);
        }

        /// <summary>Nothing is left to do in it: it goes, and so may the ones above, as many as there are.</summary>
        void Finish(Folder f)
        {
            while (f != null)
            {
                Drop(f.Handle, f.Path, false);
                Folder above = f.Above;
                lock (gate)
                {
                    open.Remove(f);
                    if (open.Count == 0) Monitor.PulseAll(gate);
                    if (above != null && --above.Left > 0) return;
                }
                f = above;
            }
        }

        void Drop(SafeFileHandle h, string path, bool file)
        {
            int status = NtFile.DeleteNow(h);
            h.Dispose();
            if (status < 0) Stay(path, NtFile.Error(status, "usuwanie").Message);
            else if (file) steps.File_();
            QuarantinePoints.At("purge.deleted");
        }

        /// <summary>Removes a file or a link and returns null; a folder is returned open, with the list of what has to go first.</summary>
        Folder Enter(Folder above, SafeFileHandle parent, string name, long reference, bool asFolder)
        {
            string path = above == null ? "" : above.Path + "\\" + name;
            if (!allowed.Contains(reference))
            {
                Stay(path, "tej rzeczy nie było tu przy przeniesieniu do kwarantanny");
                return null;
            }
            SafeFileHandle h = null;
            Folder folder = null;
            try
            {
                int status = Opened(parent, name, asFolder, out h);
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
                if (status < 0) { Stay(path, NtFile.Error(status, "otwarcie").Message); return null; }
                BY_HANDLE_FILE_INFORMATION info;
                if (!Native.GetFileInformationByHandle(h, out info)) throw new Win32Exception(Marshal.GetLastWin32Error());
                if (((long)info.FileIndexHigh << 32 | info.FileIndexLow) != reference) { Stay(path, "to już inny plik"); return null; }
                uint tag = 0;
                bool directory = (info.FileAttributes & Native.ATTR_DIRECTORY) != 0;
                if (directory && (info.FileAttributes & Native.ATTR_REPARSE) != 0) Folders.Attributes(h, out tag);
                if (!directory || QuarantineRules.Link(tag)) { Drop(h, path, !directory); return null; }
                Folder f = new Folder();
                f.Above = above;
                f.Handle = h;
                f.Path = path;
                f.Items = QuarantineContent.List(h);
                return folder = f;
            }
            // One thing that cannot be looked at stays, and what is beside it still goes.
            catch (Win32Exception e) { Stay(path, e.Message); return null; }
            finally { if (folder == null && h != null) h.Dispose(); }
        }

        int Opened(SafeFileHandle parent, string name, bool asFolder, out SafeFileHandle h)
        {
            for (int i = 1; ; i++)
            {
                int status = OpenAs(parent, name, asFolder, out h);
                if (status == (asFolder ? NtFile.STATUS_NOT_A_DIRECTORY : NtFile.STATUS_FILE_IS_A_DIRECTORY)) status = OpenAs(parent, name, !asFolder, out h);
                if (status != NtFile.STATUS_SHARING_VIOLATION || i == Attempts || Interlocked.Increment(ref waits) > MostWaits) return status;
                // An antivirus or the index of Windows looks for a moment.
                Thread.Sleep(WaitMs);
            }
        }

        static int OpenAs(SafeFileHandle parent, string name, bool folder, out SafeFileHandle h)
        {
            // While a folder is open others may only read it: nobody can move a thing of somebody else into it.
            return folder ? NtFile.OpenExact(parent, name, Native.DELETE | QuarantineContent.FolderAccess, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, 1, out h)
                : NtFile.OpenExact(parent, name, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | QuarantineContent.OpenOptions, Native.SHARE_ALL, out h);
        }
    }
}
