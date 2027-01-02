// A disk that is only in memory: it behaves like NTFS where the mover depends on it (dates that move by themselves, the
// archive mark after a new name, numbers of files), and it can fail, fill up, change or stop at any operation.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using RegulatedSpace.Files;
using RegulatedSpace.Walk;

namespace RegulatedSpace.MoveCli
{
    /// <summary>The program was ended: no line of it runs any more, so every later call ends the same way.</summary>
    public sealed class Killed : Exception { }

    public sealed class Made
    {
        public bool Folder, LetterCase, OpenElsewhere;
        /// <summary>The disk will not remove it.</summary>
        public bool Stuck;
        public long Id, Created, Accessed, Written, Changed, Usn;
        /// <summary>How many have it open so that nobody else may.</summary>
        public int Alone;
        public uint Attributes;
        public int Links;
        public byte[] Rights, Extra;
        /// <summary>Set by Create and taken away by SetRights, like the entry the real disk adds for the time of the work.</summary>
        public bool Unfinished;
        public readonly SortedDictionary<string, Made> Inside = new SortedDictionary<string, Made>(StringComparer.Ordinal);
        public readonly SortedDictionary<string, MadeData> Data = new SortedDictionary<string, MadeData>(StringComparer.Ordinal);
    }

    public sealed class MadeData
    {
        public byte[] Bytes = new byte[0];
        public bool Sparse, Compressed;
        /// <summary>How much was written to it, and read from it.</summary>
        public long Put, Got;
    }

    /// <summary>Both disks with one clock and one count of operations.</summary>
    public sealed class World
    {
        public long Now = 1000, NextId = 100;
        public int Operations, KillAt = -1, FailAt = -1, ActAt = -1;
        public bool Dead;
        public Action Act;
        /// <summary>Before every operation, with the one whose data is being read from the original just then.</summary>
        public Action Each = delegate { };
        public Made Reading;
        public int FailWith = 1117;
        public bool FailRemoving;
        /// <summary>From this operation on the disk with the original does not answer.</summary>
        public int GoneAt = -1;
        /// <summary>The server with the original says that there are holes where there are none.</summary>
        public bool FalseHoles;
        /// <summary>The server with the original gives no numbers of files.</summary>
        public bool NoNumbers;
        /// <summary>It forgets the numbers it gave and gives new ones, as a network disk with exFAT does.</summary>
        public bool Renumbers;
        long given = 1L << 40;
        public long NumberOf(Made m) { return NoNumbers ? 0 : Renumbers ? ++given : m.Id; }
        /// <summary>From this operation on Windows works on its own copy of the server: everything goes well and nothing gets there.</summary>
        public int AsideAt = -1, AsideFromAt = -1;
        public string Doubt(bool copy) { int at = copy ? AsideAt : AsideFromAt; return at >= 0 && Operations >= at ? copy ? "Kopia tylko tutaj." : "Stara kopia." : null; }

        /// <summary>The copy has something that was not put on the disk yet: with its name it has to be there whole, also after a power cut.</summary>
        public bool Unsaved;

        /// <summary>Files of the original being copied or compared, without empty ones, and their bytes: now, and the most there was of both.</summary>
        public int Files, MostFiles;
        public long Bytes, MostBytes;
        /// <summary>More than this at once only of one file alone; `Crowded`: it was not so.</summary>
        public long Together = long.MaxValue;
        public bool Crowded;

        public void Goes(int files, long bytes)
        {
            lock (this)
            {
                Files += files;
                Bytes += bytes;
                MostFiles = Math.Max(MostFiles, Files);
                MostBytes = Math.Max(MostBytes, Bytes);
                Crowded |= Files > 1 && Bytes > Together;
            }
        }

        /// <summary>How many operations were going on at once; each one takes `Takes` ms, and how long it takes may depend on that.</summary>
        public int Most;
        public Func<int, int> Takes;
        int now;
        /// <summary>The threads that have said that they begin; null = nobody looks at that.</summary>
        public HashSet<int> Begun;
        public void Begin() { lock (this) if (Begun != null) Begun.Add(Thread.CurrentThread.ManagedThreadId); }

        /// <summary>One operation of a disk: several threads ask it, and what it does with its memory it does one after another.</summary>
        public Going In()
        {
            int many = Interlocked.Increment(ref now);
            if (Takes != null) Thread.Sleep(Takes(many));
            Monitor.Enter(this);
            Most = Math.Max(Most, many);
            bool ready = Begun == null || Begun.Contains(Thread.CurrentThread.ManagedThreadId);
            if (ready) return new Going(this);
            new Going(this).Dispose();
            throw new InvalidOperationException("wątek, który się nie przygotował");
        }

        public struct Going : IDisposable
        {
            readonly World w;
            public Going(World w) { this.w = w; }
            public void Dispose() { Monitor.Exit(w); Interlocked.Decrement(ref w.now); }
        }

        public void Count(bool copy, bool removing)
        {
            if (Dead) throw new Killed();
            int at = Operations++;
            Each();
            if (at == KillAt) { Dead = true; throw new Killed(); }
            if (at == ActAt && Act != null) Act();
            if (!copy && GoneAt >= 0 && at >= GoneAt) throw new DiskProblem(false, 59, "Cisza.");
            if (copy && FailAt >= 0 && at >= FailAt && (at == FailAt || FailRemoving) && (!removing || FailRemoving)) throw new DiskProblem(true, FailWith, "Awaria.");
        }

        public void Touch(Made m, bool content)
        {
            Now += 10;
            m.Changed = Now;
            m.Usn = Now;
            if (content) { m.Written = Now; if (!m.Folder) m.Attributes |= ItemFacts.Archive; }
        }
    }

    public sealed class MadeItem : IMoveItem
    {
        public readonly Made M;
        /// <summary>A copy that was opened: its folder and the name in it. A file may have more of both.</summary>
        public Made Up;
        public string Name;
        public long Longest = long.MaxValue;
        public bool Alone;
        /// <summary>So many bytes of it are counted in World.Bytes; −1 = it is not counted.</summary>
        public long Goes = -1;
        readonly World world;
        readonly bool copy;
        /// <summary>A server keeps only what these say, and does not say when it leaves something out.</summary>
        readonly MoveLimits limits;

        public MadeItem(Made m, World world, bool copy) : this(m, world, copy, new MoveLimits()) { }
        public MadeItem(Made m, World world, bool copy, MoveLimits limits) { M = m; this.world = world; this.copy = copy; this.limits = limits; }

        void Op() { world.Count(copy, false); }
        void Change() { if (!copy) throw new InvalidOperationException("zmiana oryginału"); Op(); world.Unsaved = true; }

        public ItemFacts Facts()
        {
            using (world.In())
            {
                Op();
                return new ItemFacts { Folder = M.Folder, Reference = copy ? M.Id : world.NumberOf(M), Attributes = M.Attributes, Created = M.Created, Accessed = M.Accessed, Written = M.Written, Changed = M.Changed, Usn = M.Usn, Links = M.Links };
            }
        }

        public List<DataFacts> Data()
        {
            using (world.In())
            {
                Op();
                return M.Data.Select(d => new DataFacts { Name = d.Key, Size = d.Value.Bytes.Length, Alloc = d.Value.Bytes.Length, Sparse = d.Value.Sparse && !limits.Remote, Compressed = d.Value.Compressed }).Reverse().ToList();
            }
        }

        public List<Listed> List()
        {
            using (world.In())
            {
                Op();
                if (copy) M.Accessed = world.Now += 10;
                return M.Inside.Select(c => new Listed { Name = c.Key, Folder = c.Value.Folder, Attributes = c.Value.Attributes, Reference = copy || !world.NoNumbers && !world.Renumbers ? c.Value.Id : 0 }).ToList();
            }
        }

        public byte[] Rights() { using (world.In()) { Op(); return M.Unfinished ? new byte[] { 255 } : M.Rights; } }
        public byte[] Extra() { using (world.In()) { Op(); return M.Extra; } }
        public bool LetterCase() { using (world.In()) { Op(); return M.LetterCase; } }
        public void SetExtra(byte[] extra) { using (world.In()) { Change(); Must(limits.Extra); M.Extra = extra; world.Touch(M, false); } }
        public void SetLetterCase() { using (world.In()) { Change(); Must(limits.LetterCase); if (M.Inside.Count > 0) throw new InvalidOperationException("folder nie jest pusty"); M.LetterCase = true; } }

        public void SetRights(byte[] rights)
        {
            using (world.In())
            {
                Change();
                Must(limits.Rights);
                if (!M.Unfinished) throw new InvalidOperationException("uprawnienia nadane drugi raz");
                world.Touch(M, false);
                M.Rights = rights;
                M.Unfinished = false;
            }
        }

        public bool HasRights(byte[] rights)
        {
            byte[] now = Rights();
            return now == null || rights == null ? now == rights : now.SequenceEqual(rights);
        }

        public void Finish(ItemFacts like)
        {
            using (world.In())
            {
                Change();
                world.Touch(M, false);
                uint kept = M.Folder ? limits.OfFolders : limits.Attributes;
                M.Attributes = (like.Attributes & kept) | (M.Attributes & ~kept);
                M.Created = Kept(like.Created, M.Created, limits.Created);
                M.Written = Kept(like.Written, M.Written, limits.Written);
                M.Accessed = Kept(like.Accessed, M.Accessed, limits.Accessed);
            }
        }

        static long Kept(long given, long own, long step) { return step == MoveLimits.Own ? own : step == 0 ? given : given / step * step; }

        void Must(bool can) { if (!can) throw new InvalidOperationException("tego ten serwer nie umie"); }

        public void Stamp(long written)
        {
            using (world.In())
            {
                Change();
                world.Touch(M, false);
                M.Written = Kept(written, M.Written, limits.Written);
            }
        }

        public IMoveData Open(string stream, bool write, bool large)
        {
            using (world.In())
            {
                if (write) Change(); else Op();
                MadeData d;
                if (!M.Data.TryGetValue(stream, out d))
                {
                    if (!write) throw new DiskProblem(copy, DiskProblem.FileNotFound, "nie ma strumienia");
                    Must(limits.Streams);
                    M.Data[stream] = d = new MadeData();
                }
                return new MadeStream(this, d, world, copy, limits) { Longest = Longest };
            }
        }

        public void Dispose()
        {
            if (Alone) Interlocked.Decrement(ref M.Alone);
            Alone = false;
            if (Goes >= 0) world.Goes(-1, -Goes);
            Goes = -1;
        }
    }

    public sealed class MadeStream : IMoveData
    {
        const int Unit = 64;
        readonly MadeItem item;
        readonly MadeData d;
        readonly World world;
        readonly bool copy;
        readonly MoveLimits limits;
        long size = -1;
        public long Longest;

        public MadeStream(MadeItem item, MadeData d, World world, bool copy, MoveLimits limits) { this.limits = limits; this.item = item; this.d = d; this.world = world; this.copy = copy; }

        void Op() { world.Count(copy, false); }

        public List<Span> Parts()
        {
            using (world.In())
            {
                Op();
                if (!d.Sparse) return new List<Span> { new Span(0, d.Bytes.Length) };
                List<Span> r = new List<Span>();
                for (int at = 0; at < d.Bytes.Length; at += Unit)
                {
                    int n = Math.Min(Unit, d.Bytes.Length - at);
                    if (d.Bytes.Skip(at).Take(n).Any(x => x != 0)) r.Add(new Span(at, n));
                }
                if (world.FalseHoles && !copy && r.Count > 0) r.RemoveAt(r.Count / 2);
                return r;
            }
        }

        public int Read(long at, Block into, int count)
        {
            using (world.In())
            {
                world.Reading = copy ? null : item.M;
                try { Op(); }
                finally { world.Reading = null; }
                if (copy) item.M.Accessed = world.Now += 10;
                int n = (int)Math.Max(0, Math.Min(count, d.Bytes.Length - at));
                Buffer.BlockCopy(d.Bytes, (int)at, into.Bytes, into.At, n);
                d.Got += n;
                return n;
            }
        }

        public void Shape(DataFacts like) { using (world.In()) { Op(); if (like.Size > Longest) throw new DiskProblem(true, 112, "Pełny."); d.Sparse = like.Sparse && limits.Sparse; d.Compressed = like.Compressed && !limits.Unpacks; size = like.Size; d.Bytes = new byte[like.Size]; world.Unsaved = true; world.Touch(item.M, true); } }

        public void Write(long at, Block from, int count)
        {
            using (world.In())
            {
                Op();
                if (size < 0) throw new InvalidOperationException("zapis przed Shape");
                Buffer.BlockCopy(from.Bytes, from.At, d.Bytes, (int)at, count);
                d.Put += count;
                world.Unsaved = true;
                world.Touch(item.M, true);
            }
        }

        public void End(long length) { using (world.In()) { Op(); if (length != d.Bytes.Length) throw new InvalidOperationException("inna długość"); size = -1; } }
        public void Dispose() { }
    }

    public enum Numbers { True, MadeUp, None, Changing }

    /// <summary>A server that follows its links by itself: a folder is then in two places, and only its numbers may tell which is its own.</summary>
    public sealed class MadeShare : IFolderReader
    {
        public readonly Made Root;
        public readonly Numbers Kind;
        public readonly MoveLinks Links;
        /// <summary>Where each folder really lies.</summary>
        readonly Dictionary<Made, Made> home = new Dictionary<Made, Made>();
        ulong invented = 1 << 20;
        /// <summary>Changing: what each folder is called until the server forgets it.</summary>
        readonly Dictionary<Made, ulong> now = new Dictionary<Made, ulong>();
        readonly Random forgets;

        /// <summary>Before any link is made in it.</summary>
        public MadeShare(Made root, Numbers kind, int seed)
        {
            forgets = new Random(seed);
            Root = root;
            Kind = kind;
            Links = new MoveLinks(this, "S:\\");
            Settle(root);
        }

        void Settle(Made m) { foreach (Made c in m.Inside.Values) if (c.Folder) { home[c] = m; Settle(c); } }

        ulong Number(Made m)
        {
            if (Kind == Numbers.None || m == null) return 0;
            if (Kind == Numbers.True) return (ulong)m.Id;
            if (Kind == Numbers.MadeUp) return ++invented;
            ulong n;
            if (!now.TryGetValue(m, out n)) now[m] = n = ++invented;
            return n;
        }

        public FolderPlace List(Made m, List<FolderEntry> into)
        {
            Made up;
            home.TryGetValue(m, out up);
            if (forgets.Next(3) == 0) now.Clear();
            foreach (KeyValuePair<string, Made> c in m.Inside) into.Add(new FolderEntry { Name = c.Key, Attributes = c.Value.Attributes, FileId = Number(c.Value), Created = c.Value.Created, Modified = c.Value.Written });
            return new FolderPlace { Id = Number(m), Up = Number(up) };
        }

        public FolderPlace Read(string path, List<FolderEntry> into)
        {
            Made m = Root;
            foreach (string name in path.Substring(3).Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries)) if (!m.Inside.TryGetValue(name, out m)) throw new FolderException("changed", "nie ma");
            return List(m, into);
        }
    }

    public sealed class MadeSource : IMoveSource
    {
        readonly Made top;
        readonly World world;
        /// <summary>Somebody took the thing itself away: what holds it open still reads it, but its place is empty.</summary>
        public bool Taken;
        /// <summary>It does not say what is there.</summary>
        public bool Silent;
        /// <summary>It is a server: its numbers prove nothing.</summary>
        public bool Remote;
        public bool Sure { get { return !Remote; } }
        /// <summary>The whole shared folder, with the thing in it under this name; null = no such links are tried.</summary>
        public MadeShare Share;
        public string Under;

        public string Link(IMoveItem folder, IMoveItem item, string below)
        {
            if (Share == null) return null;
            List<FolderEntry> list = new List<FolderEntry>();
            FolderPlace own = Share.List(((MadeItem)item).M, list);
            return Share.Links.Find("S:\\" + Under + below, Share.List(folder == null ? Share.Root : ((MadeItem)folder).M, new List<FolderEntry>()), folder == null, own, list);
        }
        public string Doubt(IMoveItem item) { return world.Doubt(false); }
        public MadeSource(Made top, World world) { this.top = top; this.world = world; }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use)
        {
            using (world.In())
            {
                world.Count(false, false);
                if (use == Use.Look && Silent) throw new DiskProblem(false, DiskProblem.AccessDenied, "cisza");
                if (use == Use.Look && folder == null && Taken) throw new DiskProblem(false, DiskProblem.FileNotFound, "nie ma");
                Made m = top;
                if (folder != null && !((MadeItem)folder).M.Inside.TryGetValue(name.Name, out m)) throw new DiskProblem(false, DiskProblem.FileNotFound, "nie ma");
                if (use == Use.Look && m.Folder != name.Folder) throw new DiskProblem(false, DiskProblem.FileNotFound, "nie ma");
                if ((m.OpenElsewhere || m.Alone > 0) && use != Use.Look) throw new DiskProblem(false, DiskProblem.SharingViolation, "");
                MadeItem item = new MadeItem(m, world, false) { Alone = use == Use.Alone && !m.Folder && !world.NoNumbers && !world.Renumbers };
                if (item.Alone) Interlocked.Increment(ref m.Alone);
                if (use == Use.Read && !m.Folder && m.Data[""].Bytes.Length > 0) world.Goes(1, item.Goes = m.Data[""].Bytes.Length);
                return item;
            }
        }
    }

    public sealed class MadeTarget : IMoveTarget
    {
        /// <summary>The chosen folder.</summary>
        public readonly Made Root = new Made { Folder = true };
        public readonly World World;
        public long FreeBytes = 1L << 40;
        public bool Compresses = true;
        /// <summary>Called with the path of what is removed, just before it is.</summary>
        public Action<string> Removing = delegate { };
        /// <summary>So many times something inside is still open when the copy is to get its name.</summary>
        public int Busy;

        /// <summary>What it does with a new name, or with a new copy, when it stops answering just then: null = it answers.</summary>
        public bool? NamesInSilence, MakesInSilence;
        /// <summary>After that nobody can find out what it did.</summary>
        public bool StaysSilent;
        public string Refused;
        public MoveLimits Limits { get; private set; }

        public MadeTarget(World world) : this(world, new MoveLimits()) { }
        public MadeTarget(World world, MoveLimits limits) { World = world; Limits = limits; }

        /// <summary>The longest file, and whether it says so before.</summary>
        public long Longest = long.MaxValue;
        public bool TellsLongest;
        public bool Holds(long size) { return !TellsLongest || size <= Longest; }
        public string Doubt(IMoveItem item) { return World.Doubt(true); }

        public string Reason(string name, ItemFacts facts) { return name == Refused ? "Serwer nie przyjmuje takiej nazwy." : null; }

        /// <summary>The server is gone and everything that was open on it is dead.</summary>
        DiskProblem Silence() { World.FailAt = World.Operations; World.FailRemoving = true; World.FailWith = 59; return new DiskProblem(true, 59, "Cisza."); }

        public string Which(string before, string after) { return StaysSilent ? null : Root.Inside.ContainsKey(after) ? after : before; }

        bool Has(Made up, string name)
        {
            return Limits.LetterCase || up.LetterCase ? up.Inside.ContainsKey(name) : up.Inside.Keys.Any(k => string.Equals(k, name, StringComparison.OrdinalIgnoreCase));
        }

        public long Free() { using (World.In()) { World.Count(true, false); return FreeBytes; } }
        public int ClusterBytes { get { return 4096; } }
        public bool CanCompress { get { return Compresses; } }
        public string Disk { get { return "D:"; } }
        public bool SystemDisk { get { return false; } }

        Made Of(IMoveItem folder) { return folder == null ? Root : ((MadeItem)folder).M; }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use, long reference)
        {
            using (World.In())
            {
                World.Count(true, use == Use.Remove);
                Made m;
                if (!Of(folder).Inside.TryGetValue(name.Name, out m) || m.Id != reference) throw new DiskProblem(true, DiskProblem.FileNotFound, "nie ma");
                return new MadeItem(m, World, true, Limits) { Up = Of(folder), Name = name.Name };
            }
        }

        public IMoveItem Create(IMoveItem folder, string name, bool isFolder, byte[] rights, out long reference)
        {
            using (World.In())
            {
                reference = 0;
                World.Count(true, false);
                Made up = Of(folder);
                if (Has(up, name)) throw new DiskProblem(true, DiskProblem.AlreadyExists, "jest");
                if (MakesInSilence == false) throw Silence();
                long now = World.Now += 10;
                Made m = new Made { Folder = isFolder, Id = ++World.NextId, Links = 1, Created = now, Written = now, Accessed = now, Changed = now, Usn = now, Attributes = isFolder ? ItemFacts.Directory : ItemFacts.Archive, Rights = rights, Unfinished = Limits.Rights };
                if (Limits.HidesDots && name[0] == '.') m.Attributes |= ItemFacts.Hidden;
                if (!isFolder) m.Data[""] = new MadeData();
                up.Inside[name] = m;
                World.Unsaved = true;
                World.Touch(up, true);
                if (MakesInSilence == true) throw Silence();
                reference = m.Id;
                return new MadeItem(m, World, true, Limits) { Longest = Longest };
            }
        }

        public void Link(IMoveItem file, IMoveItem folder, string name)
        {
            using (World.In())
            {
                World.Count(true, false);
                if (!Limits.Links) throw new InvalidOperationException("tego ten serwer nie umie");
                Made m = ((MadeItem)file).M, up = Of(folder);
                if (Has(up, name)) throw new DiskProblem(true, DiskProblem.AlreadyExists, "jest");
                up.Inside[name] = m;
                m.Links++;
                World.Unsaved = true;
                World.Touch(m, false);
                World.Touch(up, true);
            }
        }

        public void Rename(IMoveItem item, string name)
        {
            using (World.In())
            {
                World.Count(true, false);
                if (Root.Inside.ContainsKey(name)) throw new DiskProblem(true, DiskProblem.AlreadyExists, "jest");
                if (World.Unsaved) throw new InvalidOperationException("nazwa przed zrzutem kopii na dysk");
                if (Busy > 0) { Busy--; throw new DiskProblem(true, DiskProblem.AccessDenied, "otwarte"); }
                if (NamesInSilence == false) throw Silence();
                Made m = ((MadeItem)item).M;
                Root.Inside.Remove(Root.Inside.First(c => c.Value == m).Key);
                Root.Inside[name] = m;
                if (NamesInSilence == true) throw Silence();
                if (!m.Folder) m.Attributes |= ItemFacts.Archive;
                World.Unsaved = true;
                World.Touch(m, false);
            }
        }

        public void Flush(IMoveItem item) { using (World.In()) { World.Count(true, false); if (Root.Inside.ContainsValue(((MadeItem)item).M)) World.Unsaved = false; } }

        public void Remove(IMoveItem item)
        {
            using (World.In())
            {
                World.Count(true, true);
                Made m = ((MadeItem)item).M;
                if (m.Inside.Count > 0) throw new DiskProblem(true, 145, "folder nie jest pusty");
                if (m.Stuck) throw new DiskProblem(true, DiskProblem.SharingViolation, "używane");
                // The copy itself is held from its creation on, whatever its name is now.
                Made up = ((MadeItem)item).Up ?? Root;
                string name = ((MadeItem)item).Name ?? Root.Inside.First(c => c.Value == m).Key, path = PathOf(Root, up, "");
                Made there;
                if (path == null || !up.Inside.TryGetValue(name, out there) || there != m) throw new DiskProblem(true, DiskProblem.FileNotFound, "nie ma");
                Removing(path + name);
                up.Inside.Remove(name);
                m.Links--;
            }
        }

        static string PathOf(Made folder, Made wanted, string path)
        {
            if (folder == wanted) return path;
            return folder.Inside.Where(c => c.Value.Folder).Select(c => PathOf(c.Value, wanted, path + c.Key + "\\")).FirstOrDefault(p => p != null);
        }
    }

    public sealed class PlainMemory : IMoveMemory
    {
        public Block Take(int bytes) { return new Block { Bytes = new byte[bytes] }; }

        public bool Same(Block a, Block b, int count)
        {
            return a.Bytes.AsSpan(a.At, count).SequenceEqual(b.Bytes.AsSpan(b.At, count));
        }
    }
}
