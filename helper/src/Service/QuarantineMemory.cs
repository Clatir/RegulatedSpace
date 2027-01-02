// What the service remembers of the quarantine between two lists (docs/kontrakty.md 6, T758): for each disk its folders with the things
// in them, and how far the log of the disk was read. The log says what anybody has touched since, and only that is read again. This
// serves the list alone: whoever moves or removes a thing looks at the disk. Nothing here calls Windows.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    /// <summary>A thing as the window sees it; never changed once it is made.</summary>
    public sealed class QuarantineShown
    {
        public string Id, Path, Reason;
        public bool Folder, Shared, Partial;
        public long Bytes, Files, MovedAt;
        /// <summary>From this moment on its time is over.</summary>
        public long Ends;

        public JObj ToJson(long now)
        {
            JObj o = new JObj().Set("id", Id).Set("path", Path).Set("dir", Folder).Set("bytes", Bytes).Set("files", Files).Set("movedAt", MovedAt).Set("expired", now >= Ends).Set("reason", Reason);
            if (Shared) o.Set("shared", true);
            return Partial ? o.Set("partial", true) : o;
        }

        /// <summary>The window would see the same, had it asked at these two moments.</summary>
        public static bool Same(QuarantineShown a, long then, QuarantineShown b, long now)
        {
            if ((then >= a.Ends) != (now >= b.Ends)) return false;
            return a == b || (a.Id == b.Id && a.Path == b.Path && a.Reason == b.Reason && a.Folder == b.Folder && a.Shared == b.Shared && a.Partial == b.Partial && a.Bytes == b.Bytes && a.Files == b.Files && a.MovedAt == b.MovedAt);
        }
    }

    public sealed class QuarantineMemory
    {
        /// <summary>So many things, and no more folders than that; the rest is read each time.</summary>
        public const int Most = 100000;

        /// <summary>One folder of the quarantine, an entry or a group, as it was at one moment; never changed, another one takes its place.</summary>
        public sealed class Place
        {
            public readonly string Name;
            public readonly long Number;
            /// <summary>null = it has to be read.</summary>
            public readonly List<QuarantineShown> Things;
            /// <summary>There is nothing unfinished about it, and the journal knows that it came.</summary>
            public readonly bool Done;
            /// <summary>For a group: the folder its things lie in.</summary>
            internal readonly long Items;

            internal Place(string name, long number) { Name = name; Number = number; }

            internal Place(Place was, long items, List<QuarantineShown> things, bool done) : this(was.Name, was.Number)
            {
                Items = items;
                Things = things;
                Done = done;
            }
        }

        sealed class Disk
        {
            public string Log;
            /// <summary>The first change that was not looked at.</summary>
            public long At;
            /// <summary>How many times it was looked at.</summary>
            public long Turn;
            public Dictionary<string, Place> Names = new Dictionary<string, Place>();
            public readonly Dictionary<long, Place> Numbers = new Dictionary<long, Place>();
        }

        /// <summary>What lay on a disk at one moment.</summary>
        public sealed class Look
        {
            public readonly List<Place> Places = new List<Place>();
            internal object Of;
            internal long Turn;
        }

        /// <summary>Tells of every change from `from` on, and returns where the next one will begin; null = the log does not reach back that far.</summary>
        public delegate long? Changes(long from, Action<long, long> touched);

        readonly int most;
        readonly Dictionary<string, Disk> disks = new Dictionary<string, Disk>();
        int things;

        public QuarantineMemory() : this(Most) { }
        public QuarantineMemory(int most) { this.most = most; }

        /// <summary>
        /// Looks at a disk once more. `log`: which log it has; null = none, and then nothing of it is remembered. `end`: where the next
        /// change will begin, asked before this. `folders` is asked after the log, so what changes in between is told the next time.
        /// </summary>
        public Look See(string disk, string log, long end, Changes changes, Func<List<KeyValuePair<string, long>>> folders)
        {
            lock (disks)
            {
                Disk d;
                if (disks.TryGetValue(disk, out d))
                {
                    long? next = d.Log == log ? changes(d.At, delegate(long file, long folder)
                    {
                        Drop(d, file);
                        Drop(d, folder);
                    }) : null;
                    if (next == null) Away(disk);
                    else d.At = next.Value;
                    if (next == null) d = null;
                }
                List<KeyValuePair<string, long>> there = folders();
                if (d == null)
                {
                    d = new Disk();
                    d.Log = log;
                    d.At = end;
                    if (log != null) disks[disk] = d;
                }
                d.Turn++;
                Look look = new Look();
                look.Of = d;
                look.Turn = d.Turn;
                Dictionary<string, Place> names = new Dictionary<string, Place>();
                foreach (KeyValuePair<string, long> f in there)
                {
                    Place p;
                    if (d.Names.TryGetValue(f.Key, out p) && p.Number == f.Value) d.Names.Remove(f.Key);
                    else p = new Place(f.Key, f.Value);
                    names[f.Key] = p;
                    look.Places.Add(p);
                }
                foreach (Place gone in d.Names.Values) Leave(d, gone);
                d.Names = names;
                foreach (Place p in look.Places) d.Numbers[p.Number] = p;
                if (names.Count > most) Away(disk);
                // Nobody looks here again, so what would be kept of it would take its room for ever.
                if (log == null)
                {
                    d.Names.Clear();
                    d.Numbers.Clear();
                }
                return look;
            }
        }

        /// <summary>
        /// What was read of a place of this look, unless somebody has touched it since. `items`: the folder of the things of a group, 0 = it is
        /// none. Until now nobody knew that it belongs to it, and a change is told once: so of a group only when nobody has looked since.
        /// </summary>
        public void Keep(Look look, Place p, long items, List<QuarantineShown> read, bool done)
        {
            lock (disks)
            {
                Disk d = (Disk)look.Of;
                Place now;
                if (!d.Names.TryGetValue(p.Name, out now) || now != p || (items != 0 && d.Turn != look.Turn)) return;
                Leave(d, p);
                if (read != null && things + read.Count > most) read = null;
                if (read != null) things += read.Count;
                d.Names[p.Name] = now = new Place(p, items, read, done);
                d.Numbers[p.Number] = now;
                if (items != 0) d.Numbers[items] = now;
            }
        }

        /// <summary>What lies on the other disks is not known any more: they were away, and nobody knows where.</summary>
        public void Only(ICollection<string> there)
        {
            lock (disks) foreach (string disk in new List<string>(disks.Keys)) if (!there.Contains(disk)) Away(disk);
        }

        public void Forget()
        {
            lock (disks) foreach (string disk in new List<string>(disks.Keys)) Away(disk);
        }

        /// <summary>Somebody has touched what has this number.</summary>
        void Drop(Disk d, long number)
        {
            Place p;
            if (!d.Numbers.TryGetValue(number, out p)) return;
            Leave(d, p);
            d.Names[p.Name] = d.Numbers[p.Number] = new Place(p.Name, p.Number);
        }

        void Leave(Disk d, Place p)
        {
            if (p.Things != null) things -= p.Things.Count;
            d.Numbers.Remove(p.Number);
            if (p.Items != 0) d.Numbers.Remove(p.Items);
        }

        void Away(string disk)
        {
            Disk d;
            if (!disks.TryGetValue(disk, out d)) return;
            foreach (Place p in d.Names.Values) if (p.Things != null) things -= p.Things.Count;
            d.Names.Clear();
            d.Numbers.Clear();
            d.Turn++;
            disks.Remove(disk);
        }
    }
}
