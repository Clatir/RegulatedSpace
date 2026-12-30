// Moves a file or folder to another disk up to the point where the original may go (docs/kontrakty.md 9): looks at
// everything, copies under a temporary name, reads both sides again and compares, makes sure that the original is still what
// it was, and only then gives the copy its name. A file somebody wrote to meanwhile is copied and compared again, alone. It
// never removes the original: that is the quarantine's work. Whatever stops it, the original is whole and there is nothing at
// the new place that looks finished and is not. A copy goes only while its original is there: somebody may have removed it
// meanwhile.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Threading;

namespace RegulatedSpace.Files
{
    public sealed class MoveResult
    {
        public long Reference, Bytes, Files;
        /// <summary>Some file has another name outside, so its space will not come back.</summary>
        public bool Shared;
    }

    public sealed class Mover
    {
        const int BlockBytes = 4 << 20, Page = 4096, Hole = 64 << 10;
        /// <summary>Below this a second thread costs more than it saves.</summary>
        const int Alongside = 1 << 20;
        const long Reserve = 100L << 20, ReserveOfSystem = 5L << 30;
        /// <summary>How long a ready copy waits for its name while something in it is open, and how often it asks.</summary>
        const int NamingMs = 60000;
        /// <summary>How many times one file is copied again, and how many times the last look at all of them may send for some.</summary>
        const int Again = 3;
        public const int PauseMs = 250;

        sealed class Entry
        {
            public Listed Name;
            public int Parent;
            public ItemFacts Facts;
            public List<DataFacts> Data;
            public byte[] Rights, Extra;
            public bool LetterCase;
            /// <summary>The entry with the same file under its first name; -1 = this is the first.</summary>
            public int First = -1;
            /// <summary>Of a first name: how many more there are, and how many of them the copy still waits for.</summary>
            public int More, Waiting;
            public int Children;
            /// <summary>Of a folder on a server: a digest of the names in it.</summary>
            public ulong Names;
            /// <summary>The number of the copy, so that nothing else is taken for it later.</summary>
            public long Copy;
            /// <summary>The copy of a file has all its data and the date of the original: a later change shows.</summary>
            public bool Whole;
            /// <summary>How many times it was copied again.</summary>
            public int Repeated;
            /// <summary>The copy has the rights of the original already.</summary>
            public bool Given;
        }

        /// <summary>The original of the file being read is not what it was: it may be copied again.</summary>
        sealed class Rewritten : Exception { }

        sealed class Step
        {
            public int Index;
            public IMoveItem From, To;
        }

        readonly IMoveSource source;
        readonly IMoveTarget target;
        readonly IMoveMemory memory;
        readonly MoveLimits limits;
        readonly Listed top;
        readonly string temporary, name;

        /// <summary>Called with the phase („check”, „copy”, „compare”) and the bytes done of all there is to do.</summary>
        public Action<string, long, long> Report = delegate { };
        public Func<bool> Cancelled = delegate { return false; };
        /// <summary>The copy exists now, with this number.</summary>
        public Action<long> Created = delegate { };
        /// <summary>This folder of the original, with what lies in it, is the chosen folder of the copy: one place under two names.</summary>
        public Func<IMoveItem, ItemFacts, List<Listed>, bool> Itself = delegate { return false; };
        /// <summary>
        /// Something was copied in a later state than `Look` found. Called before the last look at all of it: numbers taken now are those
        /// of what has a copy, if that look finds nothing new.
        /// </summary>
        public Action Recount = delegate { };
        /// <summary>The moments between the parts, for tests.</summary>
        public Action<string> At = delegate { };
        public Action Pause = delegate { Thread.Sleep(PauseMs); };

        List<Entry> all;
        /// <summary>What was asked last came from a copy Windows keeps here of a server that is away.</summary>
        bool aside;
        IMoveItem copy;
        readonly Dictionary<int, IMoveItem> held = new Dictionary<int, IMoveItem>();
        Block a, b, zeros;
        long done, total;
        bool renewed;
        string phase = "check";
        /// <summary>What the last thing asked of a disk was about, and the named stream of it that is being written.</summary>
        string about = "", stream = "";
        /// <summary>The length of what is being written; 0 = nothing is.</summary>
        long length;

        public Mover(IMoveSource source, IMoveTarget target, IMoveMemory memory, Listed top, string temporary, string name)
        {
            this.source = source;
            this.target = target;
            limits = target.Limits;
            this.memory = memory;
            this.top = top;
            this.temporary = under = temporary;
            this.name = name;
        }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        // ------------------------------------------------------------ looking

        /// <summary>Everything that can be refused before anything is written. A refusal of its own is the answer to the user.</summary>
        public void Look()
        {
            try
            {
                Real(null, null);
                all = Tree(Use.Alone);
                long need = 0;
                total = 0;
                int cluster = target.ClusterBytes;
                foreach (Entry e in all)
                {
                    // The record in the file table, and what the lists of folders grow by.
                    need += e.Facts.Folder ? cluster + 1024 : 1024;
                    if (e.First >= 0) continue;
                    foreach (DataFacts d in e.Data)
                    {
                        need += (There(d) + cluster - 1) / cluster * cluster;
                        total += Work(d);
                    }
                }
                need += target.SystemDisk ? ReserveOfSystem : Math.Max(Reserve, need / 100);
                long free = target.Free();
                if (free < need) throw No("Na dysku " + target.Disk + " jest za mało miejsca: potrzeba " + Size(need) + " razem z zapasem, a wolne jest " + Size(free) + ".");
            }
            catch (DiskProblem p) { throw Ended(p); }
        }

        static long Here(DataFacts d) { return d.Sparse || d.Compressed ? Math.Min(d.Alloc, d.Size) : d.Size; }

        long There(DataFacts d) { return (d.Sparse && !limits.Sparse) || (d.Compressed && !target.CanCompress) ? d.Size : Here(d); }

        /// <summary>What a server says of holes is not relied on, so of its files everything is read, twice.</summary>
        long Work(DataFacts d) { return source.Sure ? Here(d) + There(d) : 2 * d.Size; }

        static string Size(long bytes)
        {
            string[] units = { "B", "KB", "MB", "GB", "TB" };
            double v = bytes;
            int u = 0;
            while (v >= 1024 && u < units.Length - 1) { v /= 1024; u++; }
            return v.ToString(u == 0 || v >= 100 ? "0" : "0.0", CultureInfo.InvariantCulture).Replace('.', ',') + " " + units[u];
        }

        /// <summary>
        /// Both sides are the disks themselves. Asked again and again, because Windows may put its own copy in the place of a server
        /// at any moment, and everything then goes on as if nothing had happened.
        /// </summary>
        void Real(IMoveItem from, IMoveItem to)
        {
            string why = target.Doubt(to);
            // Then a removal would be one only on this computer too.
            aside |= why != null;
            why = why ?? source.Doubt(from);
            if (why != null) throw No(why);
        }

        bool Untouched(ItemFacts now, ItemFacts was) { return source.Sure ? now.SameAs(was) : now.SameOnServer(was); }

        void Going()
        {
            if (Cancelled()) throw new MoveCancelled();
        }

        List<Entry> Tree(Use use)
        {
            List<Entry> found = new List<Entry>();
            Dictionary<long, int> firsts = new Dictionary<long, int>();
            Dictionary<string, byte[]> rights = new Dictionary<string, byte[]>();
            Stack<Step> way = new Stack<Step>();
            Stack<Queue<Listed>> names = new Stack<Queue<Listed>>();
            try
            {
                Take(found, firsts, rights, null, top, -1, use, way, names);
                while (way.Count > 0)
                {
                    Going();
                    if (names.Peek().Count == 0)
                    {
                        names.Pop();
                        way.Pop().From.Dispose();
                        continue;
                    }
                    Step up = way.Peek();
                    Take(found, firsts, rights, up.From, names.Peek().Dequeue(), up.Index, use, way, names);
                    if (found.Count % 256 == 0) Report(phase, done, total);
                }
                return found;
            }
            finally { while (way.Count > 0) way.Pop().From.Dispose(); }
        }

        void Take(List<Entry> found, Dictionary<long, int> firsts, Dictionary<string, byte[]> rights, IMoveItem folder, Listed listed, int parent, Use use, Stack<Step> way, Stack<Queue<Listed>> names)
        {
            about = parent < 0 ? "" : Below(found, parent) + "\\" + listed.Name;
            string why = parent < 0 ? null : MoveRules.InsideReason(listed.Name);
            if (why == null && !listed.Folder) why = MoveRules.FileReason(listed.Name);
            if (why == null) why = MoveRules.KindReason(listed.Attributes, listed.Tag);
            // Before it is opened: opening could already fetch a file from its cloud.
            if (why != null) throw No(why + Where());
            IMoveItem item = source.Open(folder, listed, use);
            bool kept = false;
            try
            {
                Entry e = new Entry();
                e.Name = listed;
                e.Parent = parent;
                e.Facts = item.Facts();
                Movable(e.Facts);
                if (e.Facts.Folder != listed.Folder) throw Changed();
                why = phase != "check" ? null : target.Reason(parent < 0 ? name : listed.Name, e.Facts);
                if (why != null) throw No(why + Where());
                Dated(e.Facts);
                int first;
                bool named = limits.Links && !e.Facts.Folder && e.Facts.Links > 1 && e.Facts.Reference != 0;
                if (named && firsts.TryGetValue(e.Facts.Reference, out first) && found[first].Facts.SameAs(e.Facts))
                {
                    e.First = first;
                    found[first].More++;
                }
                else
                {
                    if (named) firsts[e.Facts.Reference] = found.Count;
                    Content(e, item, rights);
                    e.LetterCase = e.Facts.Folder && item.LetterCase();
                }
                found.Add(e);
                if (parent >= 0) found[parent].Children++;
                if (!e.Facts.Folder) return;
                List<Listed> inside = item.List();
                inside.Sort(delegate(Listed x, Listed y) { return string.CompareOrdinal(x.Name, y.Name); });
                // A server that follows its links by itself shows such a folder as any other; only where it lies gives it away.
                string link = source.Sure ? null : source.Link(folder, item, Below(found, found.Count - 1)) ?? (Repeats(found, inside) ? "" : null);
                if (link != null)
                {
                    about += link;
                    throw No(MoveRules.Link + Where());
                }
                if (phase == "check" && Itself(item, e.Facts, inside)) throw No(MoveNet.Itself);
                if (e.LetterCase ? !limits.LetterCase : !source.Sure) AllDifferent(inside);
                Step s = new Step();
                s.Index = found.Count - 1;
                s.From = item;
                way.Push(s);
                names.Push(new Queue<Listed>(inside));
                kept = true;
            }
            finally { if (!kept) item.Dispose(); }
        }

        void Movable(ItemFacts f)
        {
            string why = MoveRules.KindReason(f.Attributes, f.Tag);
            if (why != null) throw No(why + Where());
        }

        /// <summary>To Windows such a date means „leave what is there”, so no copy can have it.</summary>
        void Dated(ItemFacts f)
        {
            if (f.Created <= 0 || f.Written <= 0 || f.Accessed <= 0) throw No("Windows nie potrafi nadać kopii pustej daty, a tutaj jedna z dat jest pusta." + Where());
        }

        /// <summary>What it holds besides other files, and why the new disk could not have it.</summary>
        void Content(Entry e, IMoveItem item, Dictionary<string, byte[]> rights)
        {
            e.Data = item.Data();
            e.Data.Sort(ByName);
            if (!limits.Streams) e.Data.RemoveAll(Dispensable);
            foreach (DataFacts d in e.Data)
                if (!target.Holds(d.Size)) throw No(MoveNet.TooLong + Where());
            foreach (DataFacts d in e.Data)
                if (d.Compressed && !target.CanCompress && !limits.Unpacks) throw No("Dysk " + target.Disk + " nie obsługuje kompresji plików, a ten plik jest skompresowany, więc kopia zajęłaby więcej miejsca." + Where());
            if ((e.Facts.Attributes & ItemFacts.Compressed) != 0 && !target.CanCompress && !limits.Unpacks) throw No("Dysk " + target.Disk + " nie obsługuje kompresji plików, a to jest skompresowane." + Where());
            if (limits.Rights) e.Rights = Once(rights, item.Rights());
            e.Extra = item.Extra();
            if (e.Extra != null && !limits.Extra) throw No("Serwer nie przechowuje atrybutów rozszerzonych, a tutaj są. W kopii by ich zabrakło." + Where());
        }

        /// <summary>
        /// The last folder found is one of those it lies in: the server has followed a link that leads back, and the way down would
        /// never end. One number and one date say it at once; of a server that gives no numbers, or makes them up, the same dates
        /// and the same names again and again.
        /// </summary>
        static bool Repeats(List<Entry> found, List<Listed> inside)
        {
            const int enough = 5;
            Entry e = found[found.Count - 1];
            ulong names = 14695981039346656037;
            foreach (Listed n in inside) foreach (char c in n.Name + "\\") names = unchecked((names ^ c) * 1099511628211);
            e.Names = names;
            int times = 0;
            for (int i = e.Parent; i >= 0; i = found[i].Parent)
            {
                ItemFacts a = found[i].Facts, b = e.Facts;
                if (a.Created != b.Created || a.Written != b.Written) continue;
                if ((a.Reference == b.Reference && a.Reference != 0) || (found[i].Names == names && inside.Count > 0 && ++times == enough)) return true;
            }
            return false;
        }

        /// <summary>
        /// How many names of each file go away together. More tells only of those the copy has as one file, and a server that
        /// knows no second names gets them as files of their own.
        /// </summary>
        Dictionary<long, int> Names()
        {
            Dictionary<long, int> names = new Dictionary<long, int>();
            foreach (Entry e in all)
            {
                int n;
                if (e.Facts.Folder || e.Facts.Links < 2 || e.Facts.Reference == 0) continue;
                names.TryGetValue(e.Facts.Reference, out n);
                names[e.Facts.Reference] = n + 1;
            }
            return names;
        }

        static int ByName(DataFacts x, DataFacts y) { return string.CompareOrdinal(x.Name, y.Name); }

        /// <summary>For a disk without streams: whether nobody would miss this one. Any other means that nothing is moved.</summary>
        bool Dispensable(DataFacts d)
        {
            if (d.Name.Length == 0) return false;
            if (d.Size == 0 || string.Equals(d.Name, "Zone.Identifier", StringComparison.OrdinalIgnoreCase)) return true;
            throw No("Serwer nie przechowuje dodatkowych danych dołączonych do plików, a tutaj są (strumień „" + d.Name + "”). W kopii by ich zabrakło." + Where());
        }

        /// <summary>A server may keep „a” and „A” side by side; on the new disk the second one would find its name taken.</summary>
        void AllDifferent(List<Listed> inside)
        {
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (Listed n in inside)
                if (!seen.Add(n.Name)) throw No("W jednym folderze są dwie nazwy, które różnią się tylko wielkością liter („" + n.Name + "”). Na nowym miejscu zmieściłaby się tylko jedna." + Where());
        }

        /// <summary>Thousands of files have the same rights: kept in memory once.</summary>
        static byte[] Once(Dictionary<string, byte[]> all, byte[] rights)
        {
            if (rights == null) return null;
            string key = Convert.ToBase64String(rights);
            byte[] same;
            if (!all.TryGetValue(key, out same)) all[key] = same = rights;
            return same;
        }

        static string Below(List<Entry> found, int index)
        {
            string path = "";
            for (int i = index; i > 0; i = found[i].Parent) path = "\\" + found[i].Name.Name + path;
            return path;
        }

        /// <summary>„ (Folder\plik.txt)” for the end of a sentence; nothing for the thing itself.</summary>
        string Where() { return about.Length == 0 ? "" : " (" + top.Name + about + ")"; }

        Refusal Changed() { return new Refusal(MoveCodes.Changed, "Oryginał zmienił się w trakcie kopiowania, więc kopia nie byłaby taka sama. Zamknij program, który go zmienia, i spróbuj jeszcze raz." + Where()); }

        Refusal Unfaithful(string what) { return new Refusal(Codes.Failed, "Kopia różni się od oryginału: " + what + "." + Where()); }

        /// <summary>What Windows itself said, for the log; null = nothing went wrong on a disk.</summary>
        public string Technical { get; private set; }

        /// <summary>A server that says nothing is given up at once when the user has called it off: that is then the reason.</summary>
        Exception Ended(DiskProblem p)
        {
            Refusal why = Sentence(p);
            return p.Lost && Cancelled() ? (Exception)new MoveCancelled() : why;
        }

        Refusal Sentence(DiskProblem p)
        {
            Technical = (p.Copy ? "cel" : "źródło") + ", etap " + phase + ", błąd " + p.Error.ToString(CultureInfo.InvariantCulture) + ": " + p.Message + " " + p.StackTrace;
            string disk = p.Copy ? "Dysk " + target.Disk : "Dysk z oryginałem";
            // Some servers have room for only a few kilobytes of them and then say that the disk is full.
            if (p.Copy && limits.Remote && stream.Length > 0 && !p.Lost) return new Refusal(Codes.Failed, "Serwer nie przyjął dodatkowych danych dołączonych do pliku (strumień „" + stream + "”)." + Where());
            if (p.Copy && p.Full) return Full();
            if (p.Lost) return new Refusal(Codes.Failed, disk + " przestał odpowiadać. " + p.Message);
            if (p.Error == DiskProblem.SharingViolation) return new Refusal(MoveCodes.InUse, "Plik jest otwarty w innym programie. Zamknij go i spróbuj jeszcze raz." + (p.Message.Length > 0 ? " " + p.Message : "") + Where());
            if (!p.Copy && p.Gone) return Changed();
            if (p.Error == DiskProblem.AccessDenied) return new Refusal(Codes.Failed, (p.Copy ? "Windows nie pozwala zapisać kopii na dysku " + target.Disk + "." : "Twoje konto nie ma dostępu do całości oryginału.") + Where());
            return new Refusal(Codes.Failed, disk + " zwrócił błąd. " + p.Message + Where());
        }

        Refusal Full()
        {
            long free = -1;
            try { if (limits.Remote && length > 0) free = target.Free(); }
            catch (DiskProblem) { }
            if (free <= length || free == long.MaxValue) return new Refusal(Codes.Failed, "Na dysku " + target.Disk + " skończyło się miejsce.");
            return new Refusal(Codes.Failed, "Serwer nie przyjął tego pliku (" + Size(length) + "), choć podaje, że wolnego miejsca ma dość (" + Size(free) + "). Może ograniczać miejsce Twojego konta albo długość pliku: dysk w formacie FAT32 przyjmuje pliki krótsze niż 4 GB." + Where());
        }

        // ------------------------------------------------------------ the whole way

        public MoveResult Run()
        {
            bool finished = false;
            try
            {
                if (all == null) Look();
                At("checked");
                a = memory.Take(BlockBytes);
                b = memory.Take(BlockBytes);
                phase = "copy";
                Walk(CopyOne, delegate { }, null);
                At("copied");
                phase = "compare";
                Walk(CompareOne, FinishFolder, null);
                At("compared");
                for (int looks = 0; ; looks++)
                {
                    if (renewed) Recount();
                    renewed = false;
                    bool[] changed = Unchanged(looks < Again);
                    if (changed == null) break;
                    Walk(CompareOne, FinishFolder, changed);
                }
                about = "";
                target.Flush(copy);
                Going();
                At("ready");
                Real(null, copy);
                // The last moment for it: from here on the copy has its name.
                Going();
                Name();
                under = name;
                At("renamed");
                // A new name marks a file as not archived; the original's mark comes back.
                copy.Finish(all[0].Facts);
                Faithful(copy, all[0]);
                target.Flush(copy);
                string why = target.Doubt(copy);
                if (why != null)
                {
                    // All of it is there; the new name may be known only on this computer.
                    Ready = true;
                    OrNamed = name;
                    under = temporary;
                    throw No(why);
                }
                At("named");
                MoveResult r = new MoveResult();
                if (source.Sure) r.Reference = all[0].Facts.Reference;
                Dictionary<long, int> names = Names();
                foreach (Entry e in all)
                {
                    if (e.First >= 0) continue;
                    foreach (DataFacts d in e.Data) r.Bytes += d.Alloc;
                    if (e.Facts.Folder) continue;
                    r.Files++;
                    int here;
                    if (e.Facts.Links > 1 && e.Facts.Links > (names.TryGetValue(e.Facts.Reference, out here) ? here : 1)) r.Shared = true;
                }
                finished = true;
                return r;
            }
            catch (DiskProblem p)
            {
                // Compared and with its name, so nothing of it is missing; the last marks may be. A server that has just gone cannot remove it.
                if (p.Lost && limits.Remote && under == name) Ready = true;
                throw Ended(p);
            }
            finally
            {
                foreach (IMoveItem i in held.Values) i.Dispose();
                held.Clear();
                if (copy != null)
                {
                    if (!finished)
                    {
                        Left = under;
                        if (Ready || aside) { using (Still(null, 0)) { } }
                        else Clean();
                    }
                    copy.Dispose();
                    copy = null;
                }
            }
        }

        /// <summary>
        /// What stayed of the copy, from the chosen folder: the first thing that is not this program's or could not be removed,
        /// or the whole copy; null = nothing stayed.
        /// </summary>
        public string Left { get; private set; }

        /// <summary>
        /// The original of what is at `Left` is not at its place, so this may be the only one: the path below the thing itself,
        /// „” for all of it; null = every copy whose original is gone would be here, and there is none.
        /// </summary>
        public string Missing { get; private set; }

        /// <summary>Whether the original of what is at `Left` is at its place, the disk did not say.</summary>
        public bool Unsure { get; private set; }

        /// <summary>The copy is complete and compared; at most its name is missing.</summary>
        public bool Ready { get; private set; }

        /// <summary>The disk stopped answering while the copy was made: at `Left` there is one, or nothing.</summary>
        public bool Perhaps { get; private set; }

        /// <summary>The disk stopped answering while it gave the name: the copy at `Left` may have this one already. null = it has not.</summary>
        public string OrNamed { get; private set; }

        /// <summary>
        /// Nobody can rename a folder while anything in it is open, and an antivirus, the index of Windows or a preview opens
        /// every new file. Hours of work are worth a minute of waiting.
        /// </summary>
        void Name()
        {
            for (int waited = 0; ; waited += PauseMs)
            {
                try
                {
                    target.Rename(copy, name);
                    return;
                }
                catch (DiskProblem p)
                {
                    if (p.Error == DiskProblem.AlreadyExists || p.Error == DiskProblem.FileExists) throw No("W folderze docelowym pojawiło się w międzyczasie coś o nazwie „" + name + "”.");
                    if (p.Lost && limits.Remote)
                    {
                        // The question went out and no answer came: only the folder can tell.
                        Ready = true;
                        string now = target.Which(temporary, name);
                        if (now == null) OrNamed = name;
                        else under = now;
                        throw;
                    }
                    if (p.Error != DiskProblem.AccessDenied && p.Error != DiskProblem.SharingViolation) throw;
                    if (waited >= NamingMs)
                    {
                        Ready = true;
                        Sentence(p);
                        throw new Refusal(MoveCodes.InUse, "Kopia jest gotowa, ale nie dostała swojej nazwy: przez minutę coś w niej było otwarte w innym programie.");
                    }
                }
                Going();
                Pause();
            }
        }

        /// <summary>
        /// One way down and up with both sides open: `visit` for every entry, `leave` for a folder after all that is in it. `only` = these
        /// alone, with every folder on the way to them; null = all.
        /// </summary>
        void Walk(Func<int, Step, Step> visit, Action<Step> leave, bool[] only)
        {
            Stack<Step> way = new Stack<Step>();
            try
            {
                for (int i = 0; i < all.Count; i++)
                {
                    if (only != null && !only[i]) continue;
                    Going();
                    while (way.Count > 0 && way.Peek().Index != all[i].Parent) Up(way, leave);
                    about = Below(all, i);
                    Step s = visit(i, way.Count > 0 ? way.Peek() : null);
                    if (s != null) way.Push(s);
                }
                while (way.Count > 0) Up(way, leave);
            }
            finally
            {
                while (way.Count > 0)
                {
                    Step s = way.Pop();
                    s.From.Dispose();
                    if (s.To != copy) s.To.Dispose();
                }
            }
        }

        void Up(Stack<Step> way, Action<Step> leave)
        {
            about = Below(all, way.Peek().Index);
            leave(way.Peek());
            Step s = way.Pop();
            s.From.Dispose();
            if (s.To != copy) s.To.Dispose();
        }

        IMoveItem Original(Entry e, Step up)
        {
            IMoveItem from = source.Open(up == null ? null : up.From, e.Name, Use.Read);
            try
            {
                if (!Untouched(from.Facts(), e.Facts)) throw new Rewritten();
                return from;
            }
            catch
            {
                from.Dispose();
                throw;
            }
        }

        /// <summary>
        /// Only a file with one name that is still the same file: a change of a folder is a change of what is in it, and a file with more
        /// names would have to be copied under all of them. The thing itself is not one either, for then it would all be done again.
        /// </summary>
        bool Repeats(Entry e, ItemFacts now)
        {
            return e.Parent >= 0 && !e.Facts.Folder && e.First < 0 && e.More == 0 && e.Facts.Links <= 1 && now.SameThing(e.Facts, !source.Sure);
        }

        /// <summary>The file as it is now, open; `now` = what is to be copied of it.</summary>
        IMoveItem Later(Entry e, Step up, out Entry now)
        {
            IMoveItem from = source.Open(up == null ? null : up.From, e.Name, Use.Read);
            bool ready = false;
            try
            {
                now = new Entry();
                now.Facts = from.Facts();
                if (!Repeats(e, now.Facts)) throw Changed();
                Movable(now.Facts);
                Dated(now.Facts);
                Content(now, from, new Dictionary<string, byte[]>());
                ready = true;
                return from;
            }
            finally { if (!ready) from.Dispose(); }
        }

        void Renew(Entry e, Entry now)
        {
            foreach (DataFacts d in now.Data) total += Work(d);
            e.Facts = now.Facts;
            e.Data = now.Data;
            e.Rights = now.Rights;
            e.Extra = now.Extra;
            renewed = true;
        }

        /// <summary>The copy of this one file goes and another one is made. What somebody did to the copy is not thrown away.</summary>
        void CopyAgain(Entry e, Step up)
        {
            if (++e.Repeated > Again) throw Changed();
            Entry now;
            using (IMoveItem from = Later(e, up, out now))
            {
                using (IMoveItem old = Copied(up.To, e.Name, e.Copy))
                {
                    if (e.Whole && (!MoveLimits.Near(old.Facts().Written, e.Facts.Written, limits.Written) || !SameData(old, e))) throw Unfaithful("ktoś ją zmienił");
                    Real(from, old);
                }
                using (IMoveItem old = target.Open(up.To, e.Name, Use.Remove, e.Copy)) target.Remove(old);
                e.Whole = e.Given = false;
                Renew(e, now);
                long number;
                using (IMoveItem to = target.Create(up.To, e.Name.Name, false, e.Rights, out number))
                {
                    e.Copy = number;
                    if (Fill(e, from, to)) Dress(e, to);
                }
            }
        }

        /// <summary>The data. false = the original became shorter meanwhile; the comparison finds that and copies it again.</summary>
        bool Fill(Entry e, IMoveItem from, IMoveItem to)
        {
            bool whole = true;
            try
            {
                foreach (DataFacts d in e.Data)
                {
                    stream = d.Name;
                    length = d.Size;
                    CopyData(from, to, d);
                }
            }
            catch (Rewritten)
            {
                if (!Repeats(e, from.Facts())) throw Changed();
                whole = false;
            }
            stream = "";
            length = 0;
            return whole;
        }

        /// <summary>The rest of a file, after its data.</summary>
        void Dress(Entry e, IMoveItem to)
        {
            if (e.Extra != null) to.SetExtra(e.Extra);
            to.Stamp(e.Facts.Written);
            e.Whole = true;
        }

        // ------------------------------------------------------------ copying

        Step CopyOne(int i, Step up)
        {
            Entry e = all[i];
            IMoveItem from, to = null;
            try { from = Original(e, up); }
            catch (Rewritten)
            {
                // Nothing of it is copied yet, so it is as if the first look had come later.
                Entry now;
                from = Later(e, up, out now);
                foreach (DataFacts d in e.Data) total -= Work(d);
                Renew(e, now);
            }
            bool open = false;
            try
            {
                if (e.First >= 0)
                {
                    target.Link(held[e.First], up.To, e.Name.Name);
                    if (--all[e.First].Waiting == 0)
                    {
                        held[e.First].Dispose();
                        held.Remove(e.First);
                    }
                    return null;
                }
                try { to = target.Create(up == null ? null : up.To, up == null ? temporary : e.Name.Name, e.Facts.Folder, e.Rights, out e.Copy); }
                catch (DiskProblem p)
                {
                    // The server may have made it before the connection broke.
                    if (up == null && p.Lost && limits.Remote)
                    {
                        Left = temporary;
                        Perhaps = true;
                    }
                    throw;
                }
                // Held to the end: the copy is renamed or removed by this handle, never by its name.
                if (up == null)
                {
                    copy = to;
                    Created(e.Copy);
                }
                if (e.LetterCase && limits.LetterCase) to.SetLetterCase();
                if (!Fill(e, from, to)) return null;
                if (e.Facts.Folder)
                {
                    if (e.Extra != null) to.SetExtra(e.Extra);
                    open = true;
                    return Both(i, from, to);
                }
                Dress(e, to);
                if (e.More > 0)
                {
                    e.Waiting = e.More;
                    held[i] = to;
                    to = null;
                }
                return null;
            }
            finally
            {
                if (!open)
                {
                    from.Dispose();
                    if (to != null && to != copy) to.Dispose();
                }
            }
        }

        static Step Both(int i, IMoveItem from, IMoveItem to)
        {
            Step s = new Step();
            s.Index = i;
            s.From = from;
            s.To = to;
            return s;
        }

        void CopyData(IMoveItem from, IMoveItem to, DataFacts d)
        {
            using (IMoveData input = from.Open(d.Name, false))
            using (IMoveData output = to.Open(d.Name, true))
            {
                output.Shape(d);
                Block now = a, next = b;
                Span last = new Span(0, 0);
                // Zeros read where a server says nothing certain are not written: there the copy has a hole.
                bool holes = d.Sparse && !source.Sure;
                if (holes && zeros == null) zeros = memory.Take(Hole);
                foreach (Span piece in Pieces(Parts(input, d), d.Size))
                {
                    Going();
                    Span writing = last, reading = piece;
                    Block full = now, empty = next;
                    // The disks are two, so one writes while the other reads the next part.
                    Together(piece.Length, delegate { Put(output, writing, full, holes); }, delegate { ReadAll(input, reading, empty); });
                    now = empty;
                    next = full;
                    last = piece;
                    Forward(piece.Length);
                }
                Put(output, last, now, holes);
                output.End(d.Size);
            }
        }

        /// <summary>`holes`: without the zeros, in pieces as large as the smallest hole Windows makes.</summary>
        void Put(IMoveData output, Span part, Block from, bool holes)
        {
            int size = (int)part.Length, first = 0;
            for (int at = 0; holes && at < size; at += Hole)
            {
                if (!memory.Same(from.From(at), zeros, Math.Min(Hole, size - at))) continue;
                if (at > first) output.Write(part.From + first, from.From(first), at - first);
                first = at + Hole;
            }
            if (size > first) output.Write(part.From + first, from.From(first), size - first);
        }

        /// <summary>
        /// The parts of the original that may hold something. Servers have been known to call a hole what was written a moment ago
        /// (ZFS), so from them it is all of it.
        /// </summary>
        List<Span> Parts(IMoveData input, DataFacts d)
        {
            if (source.Sure) return input.Parts();
            List<Span> whole = new List<Span>();
            whole.Add(new Span(0, d.Size));
            return whole;
        }

        void ReadAll(IMoveData from, Span piece, Block into)
        {
            // Shorter than a moment ago.
            if (from.Read(piece.From, into, (int)piece.Length) != piece.Length) throw new Rewritten();
        }

        /// <summary>The parts cut into blocks that begin on a page, as reading past the cache of Windows needs.</summary>
        static IEnumerable<Span> Pieces(List<Span> parts, long size)
        {
            long at = 0;
            foreach (Span p in parts)
            {
                long from = Math.Max(at, p.From / Page * Page), end = Math.Min(size, (p.From + p.Length + Page - 1) / Page * Page);
                for (; from < end; from += BlockBytes) yield return new Span(from, Math.Min(BlockBytes, end - from));
                at = Math.Max(at, end);
            }
        }

        static void Together(long bytes, Action here, Action there)
        {
            if (bytes < Alongside)
            {
                here();
                there();
                return;
            }
            Exception failed = null;
            using (ManualResetEvent ended = new ManualResetEvent(false))
            {
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try { there(); }
                    catch (Exception e) { failed = e; }
                    finally { ended.Set(); }
                });
                try { here(); }
                finally { ended.WaitOne(); }
            }
            if (failed != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(failed).Throw();
        }

        void Forward(long bytes)
        {
            done = Math.Min(total, done + bytes);
            Report(phase, done, total);
        }

        // ------------------------------------------------------------ comparing

        Step CompareOne(int i, Step up)
        {
            for (;;)
            {
                try { return Compared(i, up); }
                catch (Rewritten) { }
                CopyAgain(all[i], up);
            }
        }

        Step Compared(int i, Step up)
        {
            Entry e = all[i];
            Listed copied = e.Name;
            if (up == null) copied.Name = temporary;
            IMoveItem from = Original(e, up), to = null;
            bool open = false;
            try
            {
                to = Copied(up == null ? null : up.To, copied, e.First >= 0 ? all[e.First].Copy : e.Copy);
                if (e.First >= 0)
                {
                    // The word of a server that both names are one file is not enough.
                    if (source.Sure) return null;
                    foreach (DataFacts d in all[e.First].Data) CompareData(from, to, d, e.Facts);
                    // The file had its dates by then, and this reading may count as an opening of it.
                    to.Finish(all[e.First].Facts);
                    Faithful(to, all[e.First]);
                    return null;
                }
                if (!SameData(to, e)) throw Unfaithful("ma inne strumienie danych albo inny rozmiar");
                foreach (DataFacts d in e.Data) CompareData(from, to, d, e.Facts);
                if (!Equal(to.Extra(), e.Extra)) throw Unfaithful("ma inne atrybuty rozszerzone");
                if (e.Facts.Folder)
                {
                    if (limits.LetterCase && to.LetterCase() != e.LetterCase) throw Unfaithful("inaczej rozróżnia wielkość liter");
                    open = true;
                    return Both(i, from, to);
                }
                GiveRights(to, e);
                to.Finish(e.Facts);
                Faithful(to, e);
                Real(from, to);
                return null;
            }
            finally
            {
                if (!open)
                {
                    from.Dispose();
                    if (to != null) to.Dispose();
                }
            }
        }

        IMoveItem Copied(IMoveItem folder, Listed listed, long reference)
        {
            try { return target.Open(folder, listed, Use.Copy, reference); }
            catch (DiskProblem p)
            {
                if (p.Gone) throw Unfaithful("ktoś ją usunął, podmienił albo zmienił jej nazwę");
                throw;
            }
        }

        bool SameData(IMoveItem copy, Entry e)
        {
            List<DataFacts> data = copy.Data();
            data.Sort(ByName);
            bool same = data.Count == e.Data.Count;
            for (int k = 0; same && k < data.Count; k++)
            {
                DataFacts x = data[k], y = e.Data[k];
                // Which of its streams has holes a server may know late or not at all; what is in them is compared anyway.
                same = x.Name == y.Name && x.Size == y.Size && (limits.Remote || x.Sparse == y.Sparse) && (!target.CanCompress || x.Compressed == y.Compressed);
            }
            if (!same) Technical = "strumienie kopii:" + Shown(data) + ", oryginału:" + Shown(e.Data);
            return same;
        }

        static string Shown(List<DataFacts> data)
        {
            StringBuilder s = new StringBuilder();
            foreach (DataFacts d in data) s.Append(" [").Append(d.Name).Append(' ').Append(d.Size).Append(d.Sparse ? " rzadki" : "").Append(d.Compressed ? " skompresowany" : "").Append(']');
            return s.ToString();
        }

        void FinishFolder(Step s)
        {
            Entry e = all[s.Index];
            // Nothing but what was copied: every entry was opened by its name, so the number is enough.
            if (s.To.List().Count != e.Children) throw Unfaithful("w folderze jest coś, czego nie ma w oryginale");
            GiveRights(s.To, e);
            s.To.Finish(e.Facts);
            Faithful(s.To, e);
            Real(s.From, s.To);
        }

        /// <summary>Once for each copy; a folder is finished again after a file in it was copied again.</summary>
        void GiveRights(IMoveItem to, Entry e)
        {
            if (limits.Rights && !e.Given) to.SetRights(e.Rights);
            e.Given = true;
        }

        void Differences(ItemFacts now, Entry e, List<string> wrong)
        {
            ItemFacts was = e.Facts;
            uint kept = was.Folder ? limits.OfFolders : limits.Attributes;
            // Such a server hides these by itself; the copy of the thing itself has two names on its way.
            if (limits.HidesDots && (e.Name.Name[0] == '.' || (e.Parent < 0 && name[0] == '.'))) kept &= ~ItemFacts.Hidden;
            if ((now.Attributes & kept) != (was.Attributes & kept)) wrong.Add("atrybuty");
            if (!MoveLimits.Near(now.Created, was.Created, limits.Created)) wrong.Add("data utworzenia");
            if (!MoveLimits.Near(now.Written, was.Written, limits.Written)) wrong.Add("data zmiany");
            if (!MoveLimits.Near(now.Accessed, was.Accessed, limits.Accessed)) wrong.Add("data otwarcia");
        }

        void Faithful(IMoveItem to, Entry e)
        {
            List<string> wrong = new List<string>();
            Differences(to.Facts(), e, wrong);
            if (limits.Rights && !to.HasRights(e.Rights)) wrong.Add("uprawnienia");
            if (wrong.Count > 0) throw Unfaithful("nie udało się przenieść: " + string.Join(", ", wrong.ToArray()));
        }

        static bool Equal(byte[] x, byte[] y)
        {
            if (x == null || y == null) return x == y;
            if (x.Length != y.Length) return false;
            for (int i = 0; i < x.Length; i++) if (x[i] != y[i]) return false;
            return true;
        }

        void CompareData(IMoveItem from, IMoveItem to, DataFacts d, ItemFacts was)
        {
            using (IMoveData input = from.Open(d.Name, false))
            using (IMoveData output = to.Open(d.Name, false))
            {
                foreach (Span piece in Pieces(Joined(Parts(input, d), output.Parts()), d.Size))
                {
                    Going();
                    int got = 0;
                    Together(piece.Length, delegate { got = output.Read(piece.From, b, (int)piece.Length); }, delegate { ReadAll(input, piece, a); });
                    if (got != piece.Length || !memory.Same(a, b, got))
                    {
                        if (!Untouched(from.Facts(), was)) throw new Rewritten();
                        throw Unfaithful("dysk " + target.Disk + " zapisał inne dane niż te, które dostał. Sprawdź ten dysk");
                    }
                    Forward(piece.Length);
                }
            }
        }

        /// <summary>What has a place on either disk: a hole on both sides holds zeros on both.</summary>
        static List<Span> Joined(List<Span> x, List<Span> y)
        {
            List<Span> all = new List<Span>(x);
            all.AddRange(y);
            all.Sort(delegate(Span p, Span q) { return p.From.CompareTo(q.From); });
            List<Span> r = new List<Span>();
            foreach (Span s in all)
            {
                if (s.Length <= 0) continue;
                Span last = r.Count > 0 ? r[r.Count - 1] : new Span(-1, 0);
                if (r.Count > 0 && s.From <= last.From + last.Length) r[r.Count - 1] = new Span(last.From, Math.Max(last.From + last.Length, s.From + s.Length) - last.From);
                else r.Add(s);
            }
            return r;
        }

        /// <summary>
        /// The original once more, all of it: what was added, renamed or written after its part was compared would otherwise go
        /// to the quarantine without a copy. null = nothing; otherwise the files to copy again, with the folders on the way to them,
        /// when they `may` be.
        /// </summary>
        bool[] Unchanged(bool may)
        {
            List<Entry> now = Tree(Use.Read);
            bool[] changed = null;
            for (int i = 0; i < Math.Min(now.Count, all.Count); i++)
            {
                about = Below(now, i);
                if (now[i].Parent != all[i].Parent || now[i].Name.Name != all[i].Name.Name) throw Changed();
                bool same = Untouched(now[i].Facts, all[i].Facts);
                if (same && all[i].First >= 0) continue;
                same = same && now[i].Data.Count == all[i].Data.Count;
                for (int k = 0; same && k < now[i].Data.Count; k++) same = now[i].Data[k].SameAs(all[i].Data[k]);
                if (same) continue;
                if (!may || !Repeats(all[i], now[i].Facts)) throw Changed();
                changed = changed ?? new bool[all.Count];
                for (int up = i; up >= 0 && !changed[up]; up = all[up].Parent) changed[up] = true;
            }
            about = "";
            if (now.Count != all.Count) throw Changed();
            return changed;
        }

        // ------------------------------------------------------------ removing a copy

        /// <summary>
        /// Removes what this program made and nobody changed since, each thing by its number and only while its original is there.
        /// What somebody put into the copy or worked on stays, with the folders on the way to it.
        /// </summary>
        void Clean()
        {
            Stack<Step> way = new Stack<Step>();
            try
            {
                IMoveItem there = Still(null, 0);
                if (there == null) return;
                way.Push(Both(0, there, copy));
                for (int i = 1; i < all.Count; i++)
                {
                    long number = Made(i).Copy;
                    // The copying ended here.
                    if (number == 0) break;
                    while (way.Peek().Index > all[i].Parent) Leave(way);
                    // The folder it is in did not open, or stays.
                    if (way.Peek().Index < all[i].Parent) continue;
                    IMoveItem item;
                    try { item = target.Open(way.Peek().To, all[i].Name, Use.Remove, number); }
                    catch (DiskProblem p)
                    {
                        if (p.Lost) throw;
                        // Under this name there is nothing of this program any more.
                        if (!p.Gone) Stays(i, null);
                        continue;
                    }
                    there = all[i].Facts.Folder ? Still(way.Peek().From, i) : null;
                    if (there == null && all[i].Facts.Folder)
                    {
                        item.Dispose();
                        continue;
                    }
                    way.Push(Both(i, there, item));
                    if (!all[i].Facts.Folder) Leave(way);
                }
                while (way.Count > 0) Leave(way);
            }
            // Why the move failed is said by the first problem, not by this one.
            catch (Exception) { }
            finally { while (way.Count > 0) Close(way.Pop()); }
        }

        void Close(Step s)
        {
            if (s.From != null) s.From.Dispose();
            if (s.To != copy) s.To.Dispose();
        }

        /// <summary>
        /// The original under its name; what is in it does not matter, for somebody saves his work there. null = it is not there
        /// or nobody can tell, so its copy stays.
        /// </summary>
        IMoveItem Still(IMoveItem folder, int i)
        {
            bool missing;
            IMoveItem there = null;
            try
            {
                there = source.Open(folder, all[i].Name, Use.Look);
                if (source.Doubt(there) == null) return there;
                there.Dispose();
                missing = false;
            }
            catch (DiskProblem p) { missing = p.Gone; }
            // One that is gone says more than one nobody can tell about.
            if (Missing != null || (Unsure && !missing)) return null;
            if (missing) Missing = Below(all, i);
            Unsure = !missing;
            kept = true;
            Left = under + Below(all, i);
            return null;
        }

        /// <summary>The entry the copy was made for: the first name of the file.</summary>
        Entry Made(int i) { return all[all[i].First >= 0 ? all[i].First : i]; }

        void Leave(Stack<Step> way)
        {
            Step s = way.Pop();
            Entry e = Made(s.Index);
            try
            {
                if (e.Whole && (!MoveLimits.Near(s.To.Facts().Written, e.Facts.Written, limits.Written) || !SameData(s.To, e)))
                {
                    Stays(s.Index, null);
                    return;
                }
                // At the last moment, also of a folder that was there on the way down.
                using (IMoveItem there = Still(way.Count > 0 ? way.Peek().From : null, s.Index)) if (there == null) return;
                target.Remove(s.To);
                if (s.Index == 0) Left = null;
            }
            catch (DiskProblem p)
            {
                if (p.Lost) throw;
                Stays(s.Index, e.Facts.Folder ? s.To.List() : null);
            }
            finally { Close(s); }
        }

        bool kept;
        /// <summary>The name the copy has now.</summary>
        string under;

        /// <summary>Only the first is remembered: one path is enough to find the rest.</summary>
        void Stays(int i, List<Listed> inside)
        {
            if (kept) return;
            kept = true;
            Left += Below(all, i) + (inside != null && inside.Count > 0 ? "\\" + inside[0].Name : "");
        }
    }
}
