// Reads made-up folders from stdin and writes the scan of them: tests/ntfs/walk.test.ts.
//   D|path[|id[|created]]   an empty folder     E|path|reason|times   listing it fails, `times` times (0 = always)
//   L|path|target|id        a folder that shows what the target holds: a link the server follows by itself
//   M|path|target      a folder with another one mounted over it: it lies where it is, holds what the target holds, and gets no other name
//   S                  the server marks its links, as Windows does
//   Z|name             a folder of this name does not get it back once it has another one
//   G|name|error       a folder of this name gets no other name, and the server says this error
//   F|path|alloc|size|attributes(hex)|tag(hex)|id[|upper half of a 128-bit id]
//   R|n                after every n lists the server gives all folders and files new numbers, but not to what somebody has open
//   U|real, U|root, U|self   what the server says in `..`: where the folder lies, always the root (1), the folder itself; without a line: 0
//   B|path|base64            the list of a folder as a server has sent it, in place of all of the above
//   P|path             the numbers the list of a folder tells of itself and of the one it lies in, on stdout: id|up|how many names
//   V|path             the first folder on this way that is a link the server follows, on stdout; „-” = there is none
//   N|path[|check]   what the quarantine of network disks counts there, on stdout: files|bytes|stamp|content|link|unsure, or code|sentence
//   Q|ms|n|second|last[|after|then]   the server answers `n` questions at once, the others wait, and each answer takes it so long; after `last` of
//                    them (0 = never) it is gone. A second of the walk has so many milliseconds: who has waited for 60 of them gives
//                    up, and the server works on for nobody. After the scan, on stdout: how many were asked for at once at most |
//                    how many gave up | how many of these were asked for again at once. After `after` answers each takes `then`
//   K              „yes” to the removal of a link, and nothing happens, as Samba does with `wide links`
//   Y|path|names       the other name of the same thing in its folder, „-” = none; `names` = how many names the file says it has
//   H|path             gives back the names a removal has left changed, then the files left on the disk
//   T|path             „yes” to the removal of this file, and nothing happens, as Samba does where the account may not write
//   X|path[|when|target]   removes it for good, on stdout: what went and what stayed, files|bytes|things|sentence, or code|sentence of a
//                    refusal; then the files left on the disk. When it has been counted (`W`) or the first file in it is about to be
//                    opened (`O`), the first folder in it becomes a link to the target
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Threading;
using RegulatedSpace.Files;
using RegulatedSpace.Walk;

namespace RegulatedSpace.WalkCli
{
    sealed class Made : IFolderReader, INetHands
    {
        public readonly Dictionary<string, List<FolderEntry>> Folders = new Dictionary<string, List<FolderEntry>>();
        public readonly Dictionary<string, string> Fail = new Dictionary<string, string>();
        public readonly Dictionary<string, int> Times = new Dictionary<string, int>();
        public readonly Dictionary<string, string> Links = new Dictionary<string, string>();

        public readonly Dictionary<string, ulong> Ids = new Dictionary<string, ulong>();
        public readonly Dictionary<string, byte[]> Raw = new Dictionary<string, byte[]>();
        public readonly HashSet<string> Mounts = new HashSet<string>();
        public readonly HashSet<string> Kept = new HashSet<string>();
        public string Up, Stuck;
        public readonly Dictionary<string, int> Stiff = new Dictionary<string, int>();
        public bool Marks;

        /// <summary>How many lists between new numbers; 0 = they last.</summary>
        public int Lasts;
        int lists;

        /// <summary>The number at this moment; `path` of a folder ends with a backslash.</summary>
        ulong Current(string path, ulong id)
        {
            Opened o = Now.Find(delegate(Opened x) { return x.Real == path; });
            return id <= 1 || Lasts == 0 ? id : id + 1000000 * (ulong)(o == null ? lists / Lasts : o.Since);
        }
        public int Turn { get { return Lasts == 0 ? 0 : lists / Lasts; } }

        public ulong IdOf(string path)
        {
            ulong id;
            Ids.TryGetValue(path, out id);
            return Current(path, id);
        }

        /// <summary>`from` = where a mounted one stands.</summary>
        public FolderPlace PlaceOf(string path, string from)
        {
            FolderPlace p = new FolderPlace();
            if (Up == null) return p;
            p.Id = IdOf(path);
            if (from != null) { p.Up = IdOf(from); return p; }
            if (Up == "self") p.Up = p.Id;
            else if (Up == "root" || path.Length == 3) p.Up = 1;
            else p.Up = IdOf(path.Substring(0, path.LastIndexOf('\\', path.Length - 2) + 1));
            return p;
        }

        /// <summary>A server gives up on a path with too many links in it, as Linux does.</summary>
        public string Follow(string path)
        {
            for (int hops = 0; ; hops++)
            {
                string link = null;
                foreach (string l in Links.Keys) if (path.StartsWith(l, StringComparison.Ordinal)) link = l;
                if (link == null) return path;
                if (hops == 12) throw new FolderException("changed", "za dużo dowiązań");
                path = Links[link] + path.Substring(link.Length);
            }
        }

        public bool Mounted(string path) { return path.Length > 3 && Mounts.Contains(Real(path.TrimEnd('\\')) + "\\"); }

        /// <summary>The folder a mounted one stands in, also when a link leads to it; null = no mounted one there.</summary>
        public string MountedIn(string path)
        {
            for (string next = path; next.Length > 3; )
            {
                string real = Real(next.TrimEnd('\\'));
                if (Mounts.Contains(real + "\\")) return real.Substring(0, real.LastIndexOf('\\') + 1);
                if (!Links.TryGetValue(real + "\\", out next)) return null;
            }
            return null;
        }

        // ------------------------------------------------------------ removing

        public string Real(string path)
        {
            int cut = path.LastIndexOf('\\') + 1;
            return Follow(path.Substring(0, cut)) + path.Substring(cut);
        }

        public FolderEntry? Listed(string path)
        {
            int cut = path.LastIndexOf('\\') + 1;
            List<FolderEntry> list = new List<FolderEntry>();
            Read(path.Substring(0, cut), list);
            foreach (FolderEntry e in list) if (e.Name == path.Substring(cut)) return e;
            return null;
        }

        public void Take(string path)
        {
            path = Real(path);
            int cut = path.LastIndexOf('\\') + 1;
            Folders[path.Substring(0, cut)].RemoveAll(delegate(FolderEntry e) { return e.Name == path.Substring(cut); });
            if (!Links.Remove(path + "\\")) Folders.Remove(path + "\\");
        }

        static void Keys<T>(Dictionary<string, T> of, string from, string to)
        {
            foreach (string key in new List<string>(of.Keys))
                if (key.StartsWith(from, StringComparison.Ordinal))
                {
                    of[to + key.Substring(from.Length)] = of[key];
                    of.Remove(key);
                }
        }

        public void Move(string from, string to)
        {
            from = Real(from);
            to = Real(to);
            int cut = from.LastIndexOf('\\') + 1;
            List<FolderEntry> list = Folders[from.Substring(0, cut)];
            int at = list.FindIndex(delegate(FolderEntry x) { return x.Name == from.Substring(cut); });
            FolderEntry e = list[at];
            e.Name = to.Substring(cut);
            list[at] = e;
            Keys(Links, from + "\\", to + "\\");
            Keys(Folders, from + "\\", to + "\\");
            Keys(Ids, from + "\\", to + "\\");
            foreach (Opened o in Now) if ((o.Real + "\\").StartsWith(from + "\\", StringComparison.Ordinal)) o.Real = to + o.Real.Substring(from.Length);
        }

        public void Swap(string path, string target)
        {
            Move(path, path + " przedtem");
            FolderEntry e = Listed(target.TrimEnd('\\')).Value;
            e.Name = path.Substring(path.LastIndexOf('\\') + 1);
            Folders[path.Substring(0, path.LastIndexOf('\\') + 1)].Add(e);
            Links[path + "\\"] = target;
        }

        public bool KeepsLinks;
        public readonly List<Opened> Now = new List<Opened>();
        public Action<string> Opening;

        public INetOpen Open(string path, NetHold hold, uint attributes, out int error)
        {
            if (Opening != null) Opening(path);
            FolderEntry? e = Listed(path);
            error = e == null ? 2 : 0;
            if (e == null) return null;
            Opened o = new Opened(this, path, (e.Value.Attributes & 0x10) != 0, hold);
            // Held without leave to remove it, under whatever name.
            if (o.Folder && Now.Exists(delegate(Opened other) { return other.Real == o.Real && other.Hold != NetHold.Loose; })) { error = 32; return null; }
            Now.Add(o);
            return o;
        }

        public bool? Exists(string path) { return Listed(path) != null; }
        public Refusal Problem(int error, string shown) { return new Refusal(Codes.Failed, "błąd " + error + " („" + shown + "”)"); }

        public string Left()
        {
            List<string> all = new List<string>();
            foreach (KeyValuePair<string, List<FolderEntry>> f in Folders) foreach (FolderEntry e in f.Value) if ((e.Attributes & 0x10) == 0 || Links.ContainsKey(f.Key + e.Name + "\\")) all.Add(f.Key.Substring(3) + e.Name);
            all.Sort(StringComparer.Ordinal);
            return string.Join(",", all.ToArray());
        }

        public FolderPlace Read(string path, List<FolderEntry> into)
        {
            lock (Folders)
            {
                string asked = path;
                path = Follow(path);
                string why;
                if (Fail.TryGetValue(path, out why))
                {
                    int left = Times[path];
                    if (left != 1)
                    {
                        if (left > 1) Times[path] = left - 1;
                        throw new FolderException(why, "powód");
                    }
                }
                byte[] raw;
                if (Raw.TryGetValue(path, out raw))
                {
                    FolderPlace said = new FolderPlace();
                    FolderReader.Take(raw, false, into, ref said);
                    return said;
                }
                List<FolderEntry> list;
                if (!Folders.TryGetValue(path, out list)) throw new FolderException("changed", "nie ma");
                // As Samba does: a link that leads nowhere is not shown.
                foreach (FolderEntry e in list) if (!Links.ContainsKey(asked + e.Name + "\\") || Folders.ContainsKey(Follow(asked + e.Name + "\\"))) into.Add(e);
                for (int i = 0; i < into.Count; i++)
                {
                    FolderEntry e = into[i];
                    e.FileId = Current((e.Attributes & 0x10) != 0 ? Follow(path + e.Name + "\\") : path + e.Name, e.FileId);
                    into[i] = e;
                }
                FolderPlace at = PlaceOf(path, MountedIn(asked));
                lists++;
                return at;
            }
        }
    }

    /// <summary>A file, a folder or a link the server follows, opened on the made-up disk; a link by what it leads to, as Samba opens it.</summary>
    sealed class Opened : INetOpen
    {
        readonly Made made;
        readonly bool folder;
        string path;
        /// <summary>Where it lies, also when its path has meanwhile been led elsewhere; of a folder with a backslash at the end.</summary>
        public string Real;
        public readonly NetHold Hold;
        readonly string stands;
        readonly bool mounted;
        /// <summary>The turn of the numbers when it was opened: it keeps its own.</summary>
        public readonly int Since;
        public bool Folder { get { return folder; } }

        public Opened(Made made, string path, bool folder, NetHold hold)
        {
            this.made = made;
            this.path = path;
            this.folder = folder;
            Real = folder ? made.Follow(path + "\\") : made.Real(path);
            stands = folder ? made.MountedIn(path + "\\") : null;
            mounted = folder && made.Mounted(path + "\\");
            Hold = hold;
            Since = made.Turn;
        }

        FolderEntry Facts { get { return made.Listed(folder ? path : Real).Value; } }
        public bool Same(FolderEntry e) { return (Facts.Attributes & 0x410) == (e.Attributes & 0x410) && (folder || Facts.Size == e.Size && Facts.Modified == e.Modified); }
        public bool? Is(FolderEntry e)
        {
            if (e.FileId == 0) return null;
            return (folder ? made.IdOf(Real) : Facts.FileId) == e.FileId;
        }
        public FolderPlace Place() { return made.PlaceOf(Real, stands); }
        public void List(List<FolderEntry> into) { made.Read(Real, into); }

        public int Remove(uint attributes)
        {
            if (mounted) return 5;
            if (folder && made.Folders[Real].Count > 0) return 145;
            // A link goes itself; what else is open goes from where it lies by now.
            bool link = folder && made.Links.ContainsKey(path + "\\");
            if (!folder && made.Kept.Contains(Real)) return 0;
            if (!made.KeepsLinks || !link) made.Take(link ? path : Real.TrimEnd('\\'));
            return 0;
        }

        public int Rename(string to)
        {
            if (mounted || made.Stuck != null && to.EndsWith("\\" + made.Stuck, StringComparison.Ordinal)) return 5;
            int no;
            if (made.Stiff.TryGetValue(path.Substring(path.LastIndexOf('\\') + 1), out no)) return no;
            // As Samba and Windows: not into a folder that somebody has open to be removed.
            string into = made.Follow(to.Substring(0, to.LastIndexOf('\\') + 1));
            if (made.Now.Exists(delegate(Opened o) { return o.Real == into && o.Hold != NetHold.Place; })) return 32;
            made.Move(path, to);
            path = to;
            return 0;
        }

        public void Dispose() { made.Now.Remove(this); }
    }

    /// <summary>The same folders behind a server with a queue, and a client that waits for a minute, as Windows does.</summary>
    sealed class Queued : IFolderReader
    {
        public readonly int Second;
        readonly IFolderReader of;
        readonly int ms, last, after, then;
        readonly long[] freeAt;
        readonly object gate = new object();
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly HashSet<string> late = new HashSet<string>();
        int now, again, answers;
        public int Most, Late, Again;

        public Queued(IFolderReader of, string[] line)
        {
            this.of = of;
            ms = int.Parse(line[1], CultureInfo.InvariantCulture);
            freeAt = new long[int.Parse(line[2], CultureInfo.InvariantCulture)];
            Second = int.Parse(line[3], CultureInfo.InvariantCulture);
            last = int.Parse(line[4], CultureInfo.InvariantCulture);
            after = line.Length > 5 ? int.Parse(line[5], CultureInfo.InvariantCulture) : int.MaxValue;
            then = line.Length > 5 ? int.Parse(line[6], CultureInfo.InvariantCulture) : ms;
        }

        public FolderPlace Read(string path, List<FolderEntry> into)
        {
            long wait;
            bool repeated;
            lock (gate)
            {
                int first = 0;
                for (int i = 1; i < freeAt.Length; i++) if (freeAt[i] < freeAt[first]) first = i;
                freeAt[first] = Math.Max(freeAt[first], clock.ElapsedMilliseconds) + (++answers > after ? then : ms);
                wait = last > 0 && answers > last ? long.MaxValue : freeAt[first] - clock.ElapsedMilliseconds;
                Most = Math.Max(Most, ++now);
                repeated = late.Contains(path);
                if (repeated) Again = Math.Max(Again, ++again);
            }
            Thread.Sleep((int)Math.Max(0, Math.Min(wait, 60 * Second)));
            lock (gate)
            {
                now--;
                if (repeated) again--;
                if (wait > 60 * Second)
                {
                    Late++;
                    late.Add(path);
                    throw new FolderException("offline", "nie odpowiada");
                }
                return of.Read(path, into);
            }
        }
    }

    static class Program
    {
        static int Main(string[] args)
        {
            Made made = new Made();
            const string root = "N:\\";
            made.Folders[root] = new List<FolderEntry>();
            made.Ids[root] = 1;
            List<string[]> asked = new List<string[]>();
            Queued queued = null;
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string[] p = line.Split('|');
                if (p[0] == "E")
                {
                    made.Fail[root + p[1]] = p[2];
                    int times = int.Parse(p[3], CultureInfo.InvariantCulture);
                    made.Times[root + p[1]] = times == 0 ? 0 : times + 1;
                    continue;
                }
                if (p[0] == "N" || p[0] == "P" || p[0] == "X" || p[0] == "V" || p[0] == "H" || p[0] == "Y") { asked.Add(p); continue; }
                if (p[0] == "U") { made.Up = p[1]; continue; }
                if (p[0] == "Q") { queued = new Queued(made, p); continue; }
                if (p[0] == "K") { made.KeepsLinks = true; continue; }
                if (p[0] == "T") { made.Kept.Add(root + p[1]); continue; }
                if (p[0] == "S") { made.Marks = true; continue; }
                if (p[0] == "Z") { made.Stuck = p[1]; continue; }
                if (p[0] == "G") { made.Stiff[p[1]] = int.Parse(p[2], CultureInfo.InvariantCulture); continue; }
                if (p[0] == "R") { made.Lasts = int.Parse(p[1], CultureInfo.InvariantCulture); continue; }
                if (p[0] == "B") { made.Raw[root + p[1]] = Convert.FromBase64String(p[2]); continue; }
                int cut = p[1].LastIndexOf('\\');
                FolderEntry e = new FolderEntry();
                e.Name = p[1].Substring(cut + 1);
                e.Modified = 133000000000000000L;
                e.Attributes = 0x10;
                if (p[0] == "D")
                {
                    made.Folders[root + p[1] + "\\"] = new List<FolderEntry>();
                    if (p.Length > 2) made.Ids[root + p[1] + "\\"] = e.FileId = ulong.Parse(p[2], CultureInfo.InvariantCulture);
                    if (p.Length > 3) e.Created = long.Parse(p[3], CultureInfo.InvariantCulture);
                    if (p.Length > 4) e.Modified = long.Parse(p[4], CultureInfo.InvariantCulture);
                }
                else if (p[0] == "L" || p[0] == "M")
                {
                    if (p[0] == "M") made.Mounts.Add(root + p[1] + "\\");
                    made.Links[root + p[1] + "\\"] = root + (p[2].Length > 0 ? p[2] + "\\" : "");
                    e.FileId = p.Length > 3 ? ulong.Parse(p[3], CultureInfo.InvariantCulture) : made.Ids[made.Links[root + p[1] + "\\"]];
                }
                else
                {
                    e.Alloc = long.Parse(p[2], CultureInfo.InvariantCulture);
                    e.Size = long.Parse(p[3], CultureInfo.InvariantCulture);
                    e.Attributes = uint.Parse(p[4], NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    e.ReparseTag = uint.Parse(p[5], NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    e.FileId = ulong.Parse(p[6], CultureInfo.InvariantCulture);
                    if (p.Length > 7) { e.FileIdHigh = ulong.Parse(p[7], CultureInfo.InvariantCulture); e.WideId = true; }
                }
                made.Folders[root + p[1].Substring(0, cut + 1)].Add(e);
            }
            WalkFacts f = new WalkFacts { Letter = "N", Path = root, Label = "Dane \"wspólne\"", Fs = args[1], Serial = "1-2", Kind = "network", ClusterBytes = 4096, TotalBytes = 1L << 40, UsedBefore = 5, StartedAtMs = 1000, LastAccess = -1, Marks = made.Marks };
            using (FileStream s = File.Create(args[0]))
                WalkScan.Run(queued == null ? (IFolderReader)made : queued, f, delegate { return new WalkAfter { UsedAfter = 7, FreeAfter = 8, FinishedAtMs = 2000 }; }, s, delegate { }, delegate { return false; }, queued == null ? WalkPace.Steady(4, 1) : WalkPace.Network(queued.Second));
            if (queued != null) Console.WriteLine(queued.Most + "|" + queued.Late + "|" + queued.Again);
            foreach (string[] q in asked)
            {
                if (q[0] == "X") Removed(made, args[1], q);
                if (q[0] == "Y")
                {
                    int slash = q[1].LastIndexOf('\\') + 1;
                    List<FolderEntry> beside = new List<FolderEntry>();
                    made.Read(root + q[1].Substring(0, slash), beside);
                    Console.WriteLine(ServerLinks.Double(beside, q[1].Substring(slash), delegate() { return uint.Parse(q[2], CultureInfo.InvariantCulture); }) ?? "-");
                }
                if (q[0] == "H")
                {
                    FolderPlace from;
                    bool proven;
                    made.Stuck = null;
                    NetRemoval.Mend(made, Count(made, args[1], q[1], false, out from, out proven).Top, "N:\\" + q[1], Aside);
                    Console.WriteLine(made.Left());
                }
                if (q[0] == "V") Console.WriteLine(Way(made, q[1]));
                if (q[0] != "P") continue;
                List<FolderEntry> list = new List<FolderEntry>();
                FolderPlace at = made.Read(root + q[1], list);
                Console.WriteLine(at.Id + "|" + at.Up + "|" + list.Count);
            }
            foreach (string[] q in asked) if (q[0] == "N") Console.WriteLine(Counted(made, args[1], q[1], q.Length > 2));
            return 0;
        }

        const string Aside = "~1a2b3c4d";

        static NetContent Count(Made made, string fs, string path, bool check, out FolderPlace from, out bool proven)
        {
            List<FolderEntry> above = new List<FolderEntry>();
            FolderEntry top = new FolderEntry();
            string folder = "N:\\";
            from = new FolderPlace();
            proven = false;
            foreach (string name in path.Split('\\'))
            {
                if (folder.Length > 3) above.Add(top);
                List<FolderEntry> list = new List<FolderEntry>();
                FolderPlace place = made.Read(folder, list);
                proven = place.In(from) == true;
                from = place;
                top = list.Find(delegate(FolderEntry e) { return e.Name == name; });
                folder += name + "\\";
            }
            bool known = proven;
            return NetContent.Count(made, fs, top, "N:\\" + path, above, from, made.Marks ? (Func<bool>)null : delegate() { return known || ServerLinks.Trusted(made, "N:\\"); }, check ? QuarantineRules.InsideReason : (Func<string, bool, uint, uint, string>)null);
        }

        static string Way(Made made, string path)
        {
            string folder = "N:\\";
            List<FolderEntry> list = new List<FolderEntry>();
            FolderPlace from = made.Read(folder, list);
            foreach (string name in path.Split('\\'))
            {
                FolderEntry e = list.Find(delegate(FolderEntry x) { return x.Name == name; });
                folder += name + "\\";
                list = new List<FolderEntry>();
                FolderPlace place = made.Read(folder, list);
                if (ServerLinks.Leads(made, e, folder, list, place, ServerLinks.Inside(made, folder, place, from), delegate() { return ServerLinks.Trusted(made, "N:\\"); })) return name;
                from = place;
            }
            return "-";
        }

        static string Counted(Made made, string fs, string path, bool check)
        {
            try
            {
                FolderPlace from;
                bool proven;
                NetContent c = Count(made, fs, path, check, out from, out proven);
                return c.Files + "|" + c.Bytes + "|" + c.Stamp + "|" + c.Content + "|" + (c.Link ?? "-") + "|" + (c.Unsure ?? "-");
            }
            catch (Refusal e) { return e.Code + "|" + e.Message; }
        }

        static void Removed(Made made, string fs, string[] q)
        {
            try
            {
                FolderPlace from;
                bool proven;
                NetContent c = Count(made, fs, q[1], false, out from, out proven);
                NetRemoval.Check(c, q[1].Substring(q[1].LastIndexOf('\\') + 1), proven, false);
                if (q.Length > 2)
                {
                    string first = "N:\\" + q[1] + "\\" + c.Top.Inside.Find(delegate(NetEntry e) { return e.Directory; }).Facts.Name, target = "N:\\" + q[3] + "\\";
                    if (q[2] == "W") made.Swap(first, target);
                    else made.Opening = delegate(string path)
                    {
                        if (!path.StartsWith(first + "\\", StringComparison.Ordinal)) return;
                        made.Opening = null;
                        made.Swap(first, target);
                    };
                }
                NetRemoval.Gone gone = new NetRemoval.Gone();
                string where = "N:\\" + q[1];
                int error;
                Refusal stayed;
                using (INetOpen under = made.Open(where.Substring(0, where.LastIndexOf('\\')), NetHold.Place, 0, out error)) stayed = NetRemoval.Remove(made, c.Top, where, under, made.Marks ? null : Aside, gone);
                Console.WriteLine(gone.Files + "|" + gone.Bytes + "|" + gone.Things + "|" + (stayed == null ? "" : stayed.Message));
            }
            catch (Refusal e) { Console.WriteLine(e.Code + "|" + e.Message); }
            Console.WriteLine(made.Left());
        }
    }
}
