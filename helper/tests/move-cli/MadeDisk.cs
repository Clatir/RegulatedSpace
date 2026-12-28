// A disk that is only in memory: it behaves like NTFS where the mover depends on it (dates that move by themselves, the
// archive mark after a new name, numbers of files), and it can fail, fill up, change or stop at any operation.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using RegulatedSpace.Files;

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
    }

    /// <summary>Both disks with one clock and one count of operations.</summary>
    public sealed class World
    {
        public long Now = 1000, NextId = 100;
        public int Operations, KillAt = -1, FailAt = -1, ActAt = -1;
        public bool Dead;
        public Action Act;
        public int FailWith = 1117;
        public bool FailRemoving;

        public void Count(bool copy, bool removing)
        {
            if (Dead) throw new Killed();
            int now = Operations++;
            if (now == KillAt) { Dead = true; throw new Killed(); }
            if (now == ActAt && Act != null) Act();
            if (copy && FailAt >= 0 && now >= FailAt && (now == FailAt || FailRemoving) && (!removing || FailRemoving)) throw new DiskProblem(true, FailWith, "Awaria.");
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
        readonly World world;
        readonly bool copy;

        public MadeItem(Made m, World world, bool copy) { M = m; this.world = world; this.copy = copy; }

        void Op() { world.Count(copy, false); }
        void Change() { if (!copy) throw new InvalidOperationException("zmiana oryginału"); Op(); }

        public ItemFacts Facts()
        {
            Op();
            return new ItemFacts { Folder = M.Folder, Reference = M.Id, Attributes = M.Attributes, Created = M.Created, Accessed = M.Accessed, Written = M.Written, Changed = M.Changed, Usn = M.Usn, Links = M.Links };
        }

        public List<DataFacts> Data()
        {
            Op();
            return M.Data.Select(d => new DataFacts { Name = d.Key, Size = d.Value.Bytes.Length, Alloc = d.Value.Bytes.Length, Sparse = d.Value.Sparse, Compressed = d.Value.Compressed }).Reverse().ToList();
        }

        public List<Listed> List()
        {
            Op();
            if (copy) M.Accessed = world.Now += 10;
            return M.Inside.Select(c => new Listed { Name = c.Key, Folder = c.Value.Folder, Attributes = c.Value.Attributes }).ToList();
        }

        public byte[] Rights() { Op(); return M.Unfinished ? new byte[] { 255 } : M.Rights; }
        public byte[] Extra() { Op(); return M.Extra; }
        public bool LetterCase() { Op(); return M.LetterCase; }
        public void SetExtra(byte[] extra) { Change(); M.Extra = extra; world.Touch(M, false); }
        public void SetLetterCase() { Change(); if (M.Inside.Count > 0) throw new InvalidOperationException("folder nie jest pusty"); M.LetterCase = true; }

        public void SetRights(byte[] rights)
        {
            Change();
            world.Touch(M, false);
            M.Rights = rights;
            M.Unfinished = false;
        }

        public bool HasRights(byte[] rights)
        {
            byte[] now = Rights();
            return now == null || rights == null ? now == rights : now.SequenceEqual(rights);
        }

        public void Finish(ItemFacts like)
        {
            Change();
            world.Touch(M, false);
            M.Attributes = like.Attributes;
            M.Created = like.Created;
            M.Written = like.Written;
            M.Accessed = like.Accessed;
        }

        public void Stamp(long written)
        {
            Change();
            world.Touch(M, false);
            M.Written = written;
        }

        public IMoveData Open(string stream, bool write)
        {
            if (write) Change(); else Op();
            MadeData d;
            if (!M.Data.TryGetValue(stream, out d))
            {
                if (!write) throw new DiskProblem(copy, DiskProblem.FileNotFound, "nie ma strumienia");
                M.Data[stream] = d = new MadeData();
            }
            return new MadeStream(this, d, world, copy);
        }

        public void Dispose() { }
    }

    public sealed class MadeStream : IMoveData
    {
        const int Unit = 64;
        readonly MadeItem item;
        readonly MadeData d;
        readonly World world;
        readonly bool copy;
        long size = -1;

        public MadeStream(MadeItem item, MadeData d, World world, bool copy) { this.item = item; this.d = d; this.world = world; this.copy = copy; }

        void Op() { world.Count(copy, false); }

        public List<Span> Parts()
        {
            Op();
            if (!d.Sparse) return new List<Span> { new Span(0, d.Bytes.Length) };
            List<Span> r = new List<Span>();
            for (int at = 0; at < d.Bytes.Length; at += Unit)
            {
                int n = Math.Min(Unit, d.Bytes.Length - at);
                if (d.Bytes.Skip(at).Take(n).Any(x => x != 0)) r.Add(new Span(at, n));
            }
            return r;
        }

        public int Read(long at, Block into, int count)
        {
            Op();
            if (copy) item.M.Accessed = world.Now += 10;
            int n = (int)Math.Max(0, Math.Min(count, d.Bytes.Length - at));
            Buffer.BlockCopy(d.Bytes, (int)at, into.Bytes, into.At, n);
            return n;
        }

        public void Shape(DataFacts like) { Op(); d.Sparse = like.Sparse; d.Compressed = like.Compressed; size = like.Size; d.Bytes = new byte[like.Size]; world.Touch(item.M, true); }

        public void Write(long at, Block from, int count)
        {
            Op();
            if (size < 0) throw new InvalidOperationException("zapis przed Shape");
            Buffer.BlockCopy(from.Bytes, from.At, d.Bytes, (int)at, count);
            world.Touch(item.M, true);
        }

        public void End(long length) { Op(); if (length != d.Bytes.Length) throw new InvalidOperationException("inna długość"); size = -1; }
        public void Dispose() { }
    }

    public sealed class MadeSource : IMoveSource
    {
        readonly Made top;
        readonly World world;
        /// <summary>Somebody took the thing itself away: what holds it open still reads it, but its place is empty.</summary>
        public bool Taken;
        /// <summary>It does not say what is there.</summary>
        public bool Silent;
        public MadeSource(Made top, World world) { this.top = top; this.world = world; }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use)
        {
            world.Count(false, false);
            if (use == Use.Look && Silent) throw new DiskProblem(false, DiskProblem.AccessDenied, "cisza");
            if (use == Use.Look && folder == null && Taken) throw new DiskProblem(false, DiskProblem.FileNotFound, "nie ma");
            Made m = top;
            if (folder != null && !((MadeItem)folder).M.Inside.TryGetValue(name.Name, out m)) throw new DiskProblem(false, DiskProblem.FileNotFound, "nie ma");
            if (use == Use.Look && m.Folder != name.Folder) throw new DiskProblem(false, DiskProblem.FileNotFound, "nie ma");
            if (m.OpenElsewhere && use != Use.Look) throw new DiskProblem(false, DiskProblem.SharingViolation, "");
            return new MadeItem(m, world, false);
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

        public MadeTarget(World world) { World = world; }

        public long Free() { World.Count(true, false); return FreeBytes; }
        public int ClusterBytes { get { return 4096; } }
        public bool CanCompress { get { return Compresses; } }
        public string Disk { get { return "D:"; } }
        public bool SystemDisk { get { return false; } }

        Made Of(IMoveItem folder) { return folder == null ? Root : ((MadeItem)folder).M; }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use, long reference)
        {
            World.Count(true, use == Use.Remove);
            Made m;
            if (!Of(folder).Inside.TryGetValue(name.Name, out m) || m.Id != reference) throw new DiskProblem(true, DiskProblem.FileNotFound, "nie ma");
            return new MadeItem(m, World, true) { Up = Of(folder), Name = name.Name };
        }

        public IMoveItem Create(IMoveItem folder, string name, bool isFolder, byte[] rights, out long reference)
        {
            reference = 0;
            World.Count(true, false);
            Made up = Of(folder);
            if (up.Inside.ContainsKey(name)) throw new DiskProblem(true, DiskProblem.AlreadyExists, "jest");
            long now = World.Now += 10;
            Made m = new Made { Folder = isFolder, Id = ++World.NextId, Links = 1, Created = now, Written = now, Accessed = now, Changed = now, Usn = now, Attributes = isFolder ? ItemFacts.Directory : ItemFacts.Archive, Rights = rights, Unfinished = true };
            if (!isFolder) m.Data[""] = new MadeData();
            up.Inside[name] = m;
            World.Touch(up, true);
            reference = m.Id;
            return new MadeItem(m, World, true);
        }

        public void Link(IMoveItem file, IMoveItem folder, string name)
        {
            World.Count(true, false);
            Made m = ((MadeItem)file).M, up = Of(folder);
            if (up.Inside.ContainsKey(name)) throw new DiskProblem(true, DiskProblem.AlreadyExists, "jest");
            up.Inside[name] = m;
            m.Links++;
            World.Touch(m, false);
            World.Touch(up, true);
        }

        public void Rename(IMoveItem item, string name)
        {
            World.Count(true, false);
            if (Root.Inside.ContainsKey(name)) throw new DiskProblem(true, DiskProblem.AlreadyExists, "jest");
            if (Busy > 0) { Busy--; throw new DiskProblem(true, DiskProblem.AccessDenied, "otwarte"); }
            Made m = ((MadeItem)item).M;
            Root.Inside.Remove(Root.Inside.First(c => c.Value == m).Key);
            Root.Inside[name] = m;
            if (!m.Folder) m.Attributes |= ItemFacts.Archive;
            World.Touch(m, false);
        }

        public void Flush(IMoveItem item) { World.Count(true, false); }

        public void Remove(IMoveItem item)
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
