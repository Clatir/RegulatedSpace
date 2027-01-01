// The scan of a disk whose file table cannot be read: a network folder or an internal disk that is not NTFS. It asks for
// the lists of folders only, never for a file, so nothing is opened, changed or fetched from a cloud. The result is the
// same RSSCAN01 as the full scan's (docs/kontrakty.md 2), with source „walk”. No Win32 calls here: tests run on Linux.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace.Walk
{
    public struct FolderEntry
    {
        public string Name;
        public long Alloc, Size;
        public uint Attributes, ReparseTag;
        /// <summary>FILETIME; 0 = not known.</summary>
        public long Created, Accessed, Modified;
        /// <summary>0 = the file system has none.</summary>
        public ulong FileId;
        /// <summary>ReFS numbers its files with 128 bits: the upper half, when the list gave it.</summary>
        public ulong FileIdHigh;
        public bool WideId;
    }

    /// <summary>
    /// The numbers a folder's own list gives for the folder itself (`.`) and for the one it lies in (`..`). A server that follows
    /// a link by itself (Samba does) shows the target like any other folder, and only the second number says that it lies elsewhere.
    /// </summary>
    public struct FolderPlace
    {
        public ulong Id, IdHigh, Up, UpHigh;

        public static bool Told(ulong id, ulong high) { return id != ulong.MaxValue && (id != 0 || high != 0); }

        /// <summary>The same number of the folder itself.</summary>
        public bool Same(FolderPlace other) { return Id == other.Id && IdHigh == other.IdHigh; }

        /// <summary>null = the server does not tell the numbers.</summary>
        public bool? In(FolderPlace parent)
        {
            if (!Told(Up, UpHigh) || !Told(parent.Id, parent.IdHigh)) return null;
            return Up == parent.Id && UpHigh == parent.IdHigh;
        }
    }

    /// <summary>Why a folder could not be listed; Reason as in docs/kontrakty.md 2.</summary>
    public sealed class FolderException : Exception
    {
        public readonly string Reason;
        public FolderException(string reason, string detail) : base(detail) { Reason = reason; }
    }

    public interface IFolderReader
    {
        /// <summary>Everything in the folder; `.` and `..` are the answer. FolderException when it cannot be listed.</summary>
        FolderPlace Read(string path, List<FolderEntry> into);
    }

    public sealed class WalkFacts
    {
        public string Letter, Path, Label, Fs, Serial, Kind;
        public long ClusterBytes, TotalBytes, UsedBefore, StartedAtMs;
        public bool System;
        /// <summary>The server marks what leads elsewhere by itself, as Windows does; then no number has to tell.</summary>
        public bool Marks;
        /// <summary>1, 0, -1 = not known.</summary>
        public int LastAccess;
    }

    public sealed class WalkAfter
    {
        public long UsedAfter, FreeAfter, FinishedAtMs;
    }

    public sealed class WalkCancelled : Exception { }

    /// <summary>
    /// How many folders are asked for at once. Windows gives up a question after a minute, and a server that answers one after
    /// another lets the last of many wait as long as all those before it take together: asked for too many it would seem gone.
    /// So there are more of them only while answers come quickly, and few after the first that never came.
    /// </summary>
    public sealed class WalkPace
    {
        public int First, Most, Few;
        /// <summary>A folder read within this time leaves room for more at once.</summary>
        public int QuickMs;
        public int RetryMs;

        /// <summary>Always the same number.</summary>
        public static WalkPace Steady(int threads, int retryMs) { return new WalkPace { First = threads, Most = threads, Few = threads, QuickMs = int.MaxValue, RetryMs = retryMs }; }

        /// <summary>`second` = how many milliseconds a second has; a test has shorter ones. Few are as many as it takes to say that the server is gone.</summary>
        public static WalkPace Network(int second) { return new WalkPace { First = 8, Most = 32, Few = 3, QuickMs = second, RetryMs = 2 * second }; }
    }

    public sealed class WalkScan
    {
        const uint Dir = 1, Reparse = 2, Sparse = 4, Compressed = 8, Wof = 16, Encrypted = 32, SystemFlag = 64, Hidden = 128, Cloud = 256, Recall = 512, Link = 1024, Multi = 2048, Denied = 32768, Pinned = 65536, Unpinned = 131072, Surrogate = 262144, ReadOnly = 524288;
        const uint TagSymlink = 0xA000000C, TagMountPoint = 0xA0000003, TagWof = 0x80000017, TagCloud = 0x9000001A, TagCloudMask = 0xFFFF0FFF, SurrogateBit = 0x20000000;
        const long UnixEpoch = 116444736000000000L;
        const int MaxSkipped = 5000;
        /// <summary>A network drive that went away answers nothing: after this many failures in a row the rest is given up.</summary>
        const int OfflineInARow = 3;
        /// <summary>A folder is asked for so many times at most, however much the server has to say to the others.</summary>
        const int Tries = 10;
        /// <summary>So many times longer than quick is slow.</summary>
        const int Slow = 5;

        struct Place
        {
            public int Node;
            public string Path;
            /// <summary>The folder it was found in.</summary>
            public FolderPlace From;
        }

        /// <summary>A folder that says it lies elsewhere, while nothing yet shows whether this server tells the truth.</summary>
        sealed class Doubt
        {
            public Place At;
            public FolderPlace Own;
            public List<FolderEntry> Entries;
        }

        readonly IFolderReader reader;
        readonly WalkFacts facts;
        readonly Action<string, long, long> report;
        readonly Func<bool> cancelled;
        readonly WalkPace pace;

        readonly object gate = new object();
        readonly Stack<Place> waiting = new Stack<Place>();
        readonly Stack<Doubt> doubts = new Stack<Doubt>();
        /// <summary>A folder below the root has told where it lies, and it was true.</summary>
        bool trusted;
        /// <summary>A folder was entered although the server does not tell where it lies, or makes that up: it may be a link.</summary>
        bool unsure;
        /// <summary>Threads that have a folder in hand, and those of them the server owes an answer now; at most `limit` of these.</summary>
        int working, asking;
        int limit, most;
        /// <summary>Quick answers in a row.</summary>
        int quick;
        /// <summary>
        /// So many more times is a silent server asked once it has been asked for more than at first: one that became slow with all of
        /// these on their way works on for nobody, and whoever asks again stands behind them.
        /// </summary>
        volatile int patience;
        readonly Stopwatch clock = Stopwatch.StartNew();
        long lastAnswer;
        int offlineInARow;
        bool gone;
        /// <summary>Folders left unread by a disk that went away, besides those named one by one.</summary>
        int unreached;
        Exception failure;

        readonly List<string> name = new List<string>();
        readonly List<int> parent = new List<int>();
        readonly List<long> alloc = new List<long>(), size = new List<long>();
        readonly List<uint> flags = new List<uint>(), modified = new List<uint>(), accessed = new List<uint>(), created = new List<uint>();
        readonly List<ulong> fileId = new List<ulong>(), fileIdHigh = new List<ulong>();
        /// <summary>A file was listed without the upper half of its number.</summary>
        bool narrow;
        int[] primary;
        readonly List<string[]> skipped = new List<string[]>();
        int moreSkipped;

        WalkScan(IFolderReader reader, WalkFacts facts, Action<string, long, long> report, Func<bool> cancelled, WalkPace pace)
        {
            this.reader = reader;
            this.facts = facts;
            this.report = report;
            this.cancelled = cancelled;
            this.pace = pace;
            limit = pace.First;
            most = pace.Most;
        }

        public static void Run(IFolderReader reader, WalkFacts facts, Func<WalkAfter> readAfter, Stream output, Action<string, long, long> report, Func<bool> cancelled, WalkPace pace, Action ready = null)
        {
            WalkScan w = new WalkScan(reader, facts, report, cancelled, pace);
            w.Walk();
            w.FindLinks();
            WalkAfter after = readAfter();
            if (ready != null) ready();
            w.Write(after, output);
        }

        // ------------------------------------------------------------ folders

        void Walk()
        {
            Add(new FolderEntry { Name = "", Attributes = 0x10 }, -1);
            waiting.Push(new Place { Node = 0, Path = facts.Path });
            Thread[] all = new Thread[pace.Most];
            for (int i = 0; i < all.Length; i++)
            {
                all[i] = new Thread(Work);
                all[i].IsBackground = true;
                all[i].Start();
            }
            foreach (Thread t in all)
            {
                while (!t.Join(200))
                {
                    long n;
                    lock (gate) n = name.Count;
                    report("walk", n, 0);
                }
            }
            if (failure != null) throw new InvalidOperationException(failure.Message, failure);
            if (cancelled()) throw new WalkCancelled();
            if (!gone) return;
            foreach (Place p in waiting) Unreached(p);
            foreach (Doubt d in doubts) Unreached(d.At);
            // One line instead of one for each folder.
            Skip(facts.Path, "offline", "Dysk przestał odpowiadać. Folderów, do których skan nie dotarł: " + unreached.ToString(CultureInfo.InvariantCulture) + ".");
        }

        void Unreached(Place at)
        {
            flags[at.Node] |= Denied;
            unreached++;
        }

        void Work()
        {
            List<FolderEntry> entries = new List<FolderEntry>();
            while (true)
            {
                Place at;
                lock (gate)
                {
                    while ((waiting.Count == 0 ? working > 0 : asking >= limit) && !Over()) Monitor.Wait(gate, 200);
                    if (waiting.Count == 0 && doubts.Count > 0 && !Over())
                    {
                        // Everything else has been read, so nobody will say more about this server.
                        Doubt d = doubts.Pop();
                        if (trusted) Linked(d.At.Node, d.At.Path, Elsewhere);
                        else Enter(d.At, d.Entries, d.Own, false);
                        Monitor.PulseAll(gate);
                        continue;
                    }
                    if (waiting.Count == 0 || Over())
                    {
                        Monitor.PulseAll(gate);
                        return;
                    }
                    at = waiting.Pop();
                    working++;
                    asking++;
                }
                try { ReadOne(at, entries); }
                catch (Exception e)
                {
                    lock (gate) if (failure == null) failure = e;
                }
                finally
                {
                    lock (gate)
                    {
                        working--;
                        asking--;
                        Monitor.PulseAll(gate);
                    }
                }
            }
        }

        bool Over() { return failure != null || gone || cancelled(); }

        void ReadOne(Place at, List<FolderEntry> entries)
        {
            FolderPlace own;
            Stopwatch took = new Stopwatch();
            for (int tries = 1, silent = 0; ; tries++)
            {
                entries.Clear();
                took.Restart();
                try
                {
                    own = reader.Read(at.Path, entries);
                    Answered(took.ElapsedMilliseconds);
                    break;
                }
                catch (FolderException e)
                {
                    if (e.Reason != "offline") Answered(took.ElapsedMilliseconds);
                    else if (!Queued(took.ElapsedMilliseconds)) silent++;
                    if (e.Reason == "offline" && silent < OfflineInARow + patience && tries < Tries && Again()) continue;
                    Failed(at, e);
                    return;
                }
            }
            // The disks of this computer mark every link, and so does a server with the links it wants the client to follow.
            bool asked = facts.Kind == "network" && !facts.Marks && at.Node != 0 && !Marked(at.Node);
            bool? inside = true;
            // What is in it has been read; when it cannot be asked again, nobody knows only where it lies.
            if (asked)
                try { inside = ServerLinks.Inside(reader, at.Path, own, at.From); }
                catch (FolderException) { inside = null; }
            bool? honest = inside == false ? ServerLinks.Honest(reader, at.Path, entries, own) : null;
            lock (gate)
            {
                offlineInARow = 0;
                if (honest == true || asked && inside == true && parent[at.Node] != 0) trusted = true;
                if (honest == true) Linked(at.Node, at.Path, Elsewhere);
                else if (inside == false && honest == null) doubts.Push(new Doubt { At = at, Own = own, Entries = new List<FolderEntry>(entries) });
                else Enter(at, entries, own, inside == true);
                Monitor.PulseAll(gate);
            }
        }

        void Answered(long ms)
        {
            lock (gate)
            {
                lastAnswer = clock.ElapsedMilliseconds;
                if (ms <= pace.QuickMs)
                {
                    if (++quick < limit || limit >= most) return;
                    limit = Math.Min(most, 2 * limit);
                    if (limit > pace.First) patience = 2;
                }
                else if (ms > (long)Slow * pace.QuickMs) limit = Math.Min(limit, pace.First);
                quick = 0;
                Monitor.PulseAll(gate);
            }
        }

        /// <summary>
        /// The answer never came. True = the server was answering others until now, so this one only stood in a queue, and that says
        /// nothing about the server being gone. Either way few are asked from now on, and never again more than at first.
        /// </summary>
        bool Queued(long ms)
        {
            lock (gate)
            {
                most = pace.First;
                limit = pace.Few;
                quick = 0;
                return ms > pace.QuickMs && clock.ElapsedMilliseconds - lastAnswer < ms / 2;
            }
        }

        /// <summary>Waits until this folder may be asked for once more. False = it does not matter any more.</summary>
        bool Again()
        {
            lock (gate)
            {
                // The few keep their turn, so that a server that is gone is asked about the same folders and soon given up.
                if (asking > limit)
                {
                    asking--;
                    while (asking >= limit && !Over()) Monitor.Wait(gate, 200);
                    asking++;
                }
                if (Over()) return false;
            }
            Thread.Sleep(pace.RetryMs);
            return !cancelled();
        }

        bool Marked(int node) { lock (gate) return (flags[node] & Reparse) != 0; }

        const string Elsewhere = "skrót na serwerze: prowadzi do innego miejsca";

        /// <summary>What is behind it has a place of its own, and is counted there if that is on this disk. Its server calls it a folder like any other, so it is told that nobody went in.</summary>
        void Linked(int node, string path, string why)
        {
            flags[node] |= Reparse | Surrogate;
            Skip(path, "link", why);
        }

        void Enter(Place at, List<FolderEntry> entries, FolderPlace own, bool sure)
        {
            if (!sure && entries.Count > 0) unsure = true;
            HashSet<int> twice = facts.Kind == "network" && !facts.Marks ? ServerLinks.Twice(entries) : null;
            for (int i = 0; i < entries.Count; i++)
            {
                FolderEntry e = entries[i];
                string path = at.Path + e.Name;
                if (e.Name.Length > 255)
                {
                    Skip(path, "damaged", "nazwa dłuższa niż 255 znaków");
                    continue;
                }
                int node = Add(e, at.Node);
                if ((e.Attributes & 0x10) == 0 || (flags[node] & Surrogate) != 0) continue;
                if (LeadsBack(node)) Linked(node, path + "\\", Elsewhere);
                else if (twice != null && twice.Contains(i)) Linked(node, path + "\\", "skrót na serwerze: druga nazwa folderu obok, który jest policzony");
                else waiting.Push(new Place { Node = node, Path = path + "\\", From = own });
            }
        }

        /// <summary>A server may follow links by itself (Samba does): the folder then looks like any other, and only its number says that
        /// we are already inside it. The dates have to agree too, because some servers make the numbers up.</summary>
        bool LeadsBack(int node)
        {
            ulong id = fileId[node];
            if (id == 0 || id == ulong.MaxValue || modified[node] == 0) return false;
            for (int up = parent[node]; up > 0; up = parent[up])
            {
                if (fileId[up] == id && fileIdHigh[up] == fileIdHigh[node] && created[up] == created[node] && modified[up] == modified[node]) return true;
            }
            return false;
        }

        void Failed(Place at, FolderException e)
        {
            lock (gate)
            {
                if (gone) { Unreached(at); return; }
                if (e.Reason != "offline") offlineInARow = 0;
                else if (++offlineInARow >= OfflineInARow || at.Node == 0)
                {
                    gone = true;
                    Unreached(at);
                    return;
                }
                // Whatever the reason, what is inside is not known, and that is not the same as nothing.
                flags[at.Node] |= Denied;
                Skip(at.Path, e.Reason, e.Message);
            }
        }

        void Skip(string path, string reason, string detail)
        {
            if (skipped.Count < MaxSkipped) skipped.Add(new[] { path, reason, detail });
            else moreSkipped++;
        }

        int Add(FolderEntry e, int parentNode)
        {
            int node = name.Count;
            bool dir = (e.Attributes & 0x10) != 0;
            name.Add(e.Name);
            parent.Add(parentNode);
            // The list of a folder tells the size of the folder's own list too, on some file systems: that is not a file.
            alloc.Add(dir ? 0 : Math.Max(0, e.Alloc));
            size.Add(dir ? 0 : Math.Max(0, e.Size));
            flags.Add(FlagsOf(e));
            modified.Add(Seconds(e.Modified));
            accessed.Add(Seconds(e.Accessed));
            created.Add(Seconds(e.Created));
            fileId.Add(e.FileId);
            fileIdHigh.Add(e.FileIdHigh);
            if (!dir && !e.WideId) narrow = true;
            return node;
        }

        static uint FlagsOf(FolderEntry e)
        {
            uint a = e.Attributes, f = 0;
            if ((a & 0x1) != 0) f |= ReadOnly;
            if ((a & 0x2) != 0) f |= Hidden;
            if ((a & 0x4) != 0) f |= SystemFlag;
            if ((a & 0x10) != 0) f |= Dir;
            if ((a & 0x200) != 0) f |= Sparse;
            if ((a & 0x800) != 0) f |= Compressed;
            if ((a & 0x4000) != 0) f |= Encrypted;
            if ((a & (0x1000 | 0x40000 | 0x400000)) != 0) f |= Recall;
            if ((a & 0x80000) != 0) f |= Pinned;
            if ((a & 0x100000) != 0) f |= Unpinned;
            if ((a & 0x400) == 0) return f;
            f |= Reparse;
            uint tag = e.ReparseTag;
            // Any tag with the surrogate bit stands for another place; what has the tag unread is not entered either.
            if (tag == 0 || tag == TagSymlink || tag == TagMountPoint || (tag & SurrogateBit) != 0) f |= Surrogate;
            if (tag == TagWof) f |= Wof;
            if ((tag & TagCloudMask) == TagCloud) f |= Cloud;
            return f;
        }

        static uint Seconds(long fileTime)
        {
            long s = (fileTime - UnixEpoch) / 10000000;
            return s <= 0 || s > uint.MaxValue ? 0 : (uint)s;
        }

        // ------------------------------------------------------------ files with more than one name

        /// <summary>A plain pair of numbers would put most files of a folder into one slot of the dictionary.</summary>
        struct FileKey : IEquatable<FileKey>
        {
            public ulong High, Low;
            public bool Equals(FileKey other) { return High == other.High && Low == other.Low; }
            public override bool Equals(object other) { return other is FileKey && Equals((FileKey)other); }
            public override int GetHashCode() { return unchecked((High * 0x9E3779B97F4A7C15UL + Low).GetHashCode()); }
        }

        /// <summary>
        /// The number of a file is trusted only on NTFS, on ReFS when every list gave all of it, and only when the names agree about
        /// its size: other file systems and servers give zeros or numbers of their own invention.
        /// </summary>
        void FindLinks()
        {
            primary = new int[name.Count];
            for (int i = 0; i < primary.Length; i++) primary[i] = -1;
            if (facts.Fs != "NTFS" && (facts.Fs != "ReFS" || narrow)) return;
            Dictionary<FileKey, int> first = new Dictionary<FileKey, int>();
            Dictionary<FileKey, List<int>> many = new Dictionary<FileKey, List<int>>();
            for (int i = 1; i < name.Count; i++)
            {
                FileKey id = new FileKey { High = fileIdHigh[i], Low = fileId[i] };
                if (id.High == 0 && id.Low == 0 || id.Low == ulong.MaxValue || (flags[i] & Dir) != 0) continue;
                int one;
                if (!first.TryGetValue(id, out one)) { first[id] = i; continue; }
                List<int> list;
                if (!many.TryGetValue(id, out list)) many[id] = list = new List<int> { one };
                list.Add(i);
            }
            foreach (List<int> list in many.Values)
            {
                bool same = true;
                foreach (int i in list) same = same && size[i] == size[list[0]] && alloc[i] == alloc[list[0]];
                if (!same) continue;
                int main = list[0];
                foreach (int i in list) if (Before(i, main)) main = i;
                foreach (int i in list)
                {
                    primary[i] = main;
                    if (i == main) { flags[i] |= Multi; continue; }
                    flags[i] |= Link;
                    alloc[i] = 0;
                }
            }
        }

        /// <summary>The order of T8: outside WinSxS, then the shorter path, then by characters.</summary>
        bool Before(int a, int b)
        {
            string x = PathOf(a), y = PathOf(b);
            bool sx = x.StartsWith("\\Windows\\WinSxS\\", StringComparison.OrdinalIgnoreCase), sy = y.StartsWith("\\Windows\\WinSxS\\", StringComparison.OrdinalIgnoreCase);
            if (sx != sy) return sy;
            if (x.Length != y.Length) return x.Length < y.Length;
            return string.CompareOrdinal(x, y) < 0;
        }

        string PathOf(int node)
        {
            List<string> parts = new List<string>();
            for (int i = node; i > 0; i = parent[i]) parts.Add(name[i]);
            parts.Reverse();
            return "\\" + string.Join("\\", parts.ToArray());
        }

        // ------------------------------------------------------------ the file

        void Write(WalkAfter after, Stream output)
        {
            int n = name.Count;
            report("write", 0, n);
            long units = 0;
            foreach (string s in name) units += s.Length;
            byte[] header = Encoding.UTF8.GetBytes(Header(after));
            BinaryWriter w = new BinaryWriter(output);
            w.Write(Encoding.ASCII.GetBytes("RSSCAN01"));
            w.Write((uint)header.Length);
            w.Write((uint)n);
            w.Write((uint)units);
            w.Write((uint)0);
            w.Write(header);
            long at = Pad(w, 24 + header.Length);
            foreach (long v in alloc) w.Write((double)v);
            foreach (long v in size) w.Write((double)v);
            at += 16L * n;
            foreach (int v in parent) w.Write(v);
            at = Pad(w, at + 4L * n);
            foreach (int v in primary) w.Write(v);
            at = Pad(w, at + 4L * n);
            for (int i = 0; i < n; i++) w.Write((flags[i] & Dir) != 0 ? 0u : unchecked((uint)fileId[i]));
            at = Pad(w, at + 4L * n);
            uint nameAt = 0;
            foreach (string s in name) { w.Write(nameAt); nameAt += (uint)s.Length; }
            at = Pad(w, at + 4L * n);
            foreach (List<uint> column in new[] { flags, modified, accessed, created })
            {
                foreach (uint v in column) w.Write(v);
                at = Pad(w, at + 4L * n);
            }
            for (int i = 0; i < n; i++) w.Write((ushort)0);
            at = Pad(w, at + 2L * n);
            foreach (string s in name) w.Write((byte)s.Length);
            at = Pad(w, at + n);
            // Unit by unit: an encoder would replace a lone surrogate, and then the name would not be the one on the disk.
            foreach (string s in name) foreach (char c in s) w.Write((ushort)c);
            Pad(w, at + 2 * units);
            w.Flush();
            report("write", n, n);
        }

        static long Pad(BinaryWriter w, long at)
        {
            while ((at & 7) != 0) { w.Write((byte)0); at++; }
            return at;
        }

        string Header(WalkAfter after)
        {
            if (moreSkipped > 0) skipped.Add(new[] { facts.Path, "too-many", moreSkipped.ToString(CultureInfo.InvariantCulture) });
            StringBuilder j = new StringBuilder(1024);
            j.Append("{\"format\":1,\"source\":\"walk\"");
            Number(j, "startedAt", facts.StartedAtMs);
            Number(j, "finishedAt", after.FinishedAtMs);
            j.Append(",\"volume\":{\"letter\":");
            Text(j, facts.Letter);
            j.Append(",\"path\":");
            Text(j, facts.Path);
            j.Append(",\"label\":");
            Text(j, facts.Label ?? "");
            j.Append(",\"fs\":");
            Text(j, facts.Fs ?? "");
            j.Append(",\"serial\":");
            Text(j, facts.Serial ?? "");
            Number(j, "clusterBytes", facts.ClusterBytes);
            Number(j, "totalBytes", facts.TotalBytes);
            j.Append(",\"kind\":");
            Text(j, facts.Kind);
            j.Append(",\"system\":").Append(facts.System ? "true" : "false").Append("},\"windows\":{\"usedBefore\":").Append(facts.UsedBefore.ToString(CultureInfo.InvariantCulture));
            Number(j, "usedAfter", after.UsedAfter);
            Number(j, "freeAfter", after.FreeAfter);
            j.Append("},\"bitmapUsed\":null,\"accounts\":[],\"skipped\":[");
            for (int i = 0; i < skipped.Count; i++)
            {
                if (i > 0) j.Append(',');
                j.Append("{\"path\":");
                Text(j, skipped[i][0]);
                j.Append(",\"reason\":");
                Text(j, skipped[i][1]);
                j.Append(",\"detail\":");
                Text(j, skipped[i][2]);
                j.Append('}');
            }
            j.Append("],\"lastAccessOn\":").Append(facts.LastAccess < 0 ? "null" : facts.LastAccess > 0 ? "true" : "false");
            if (unsure) j.Append(",\"serverLinks\":\"unknown\"");
            j.Append('}');
            return j.ToString();
        }

        static void Number(StringBuilder j, string key, long value)
        {
            j.Append(",\"").Append(key).Append("\":").Append(value.ToString(CultureInfo.InvariantCulture));
        }

        static void Text(StringBuilder j, string s)
        {
            if (s == null) { j.Append("null"); return; }
            j.Append('"');
            foreach (char c in s)
            {
                if (c == '"' || c == '\\') j.Append('\\').Append(c);
                else if (c < ' ' || c >= 0xD800 && c < 0xE000) j.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                else j.Append(c);
            }
            j.Append('"');
        }
    }
}
