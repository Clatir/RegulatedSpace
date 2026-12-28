// Moves a file or folder to another disk up to the point where the original may go (docs/kontrakty.md 9): looks at
// everything, copies under a temporary name, reads both sides again and compares, makes sure that the original is still what
// it was, and only then gives the copy its name. It never removes the original: that is the quarantine's work. Whatever stops
// it, the original is whole and there is nothing at the new place that looks finished and is not.
using System;
using System.Collections.Generic;
using System.Globalization;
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
        const int BlockBytes = 4 << 20, Page = 4096;
        /// <summary>Below this a second thread costs more than it saves.</summary>
        const int Alongside = 1 << 20;
        const long Reserve = 100L << 20, ReserveOfSystem = 5L << 30;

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
            /// <summary>The number of the copy, so that nothing else is taken for it later.</summary>
            public long Copy;
        }

        sealed class Step
        {
            public int Index;
            public IMoveItem From, To;
        }

        readonly IMoveSource source;
        readonly IMoveTarget target;
        readonly IMoveMemory memory;
        readonly Listed top;
        readonly string temporary, name;

        /// <summary>Called with the phase („check”, „copy”, „compare”) and the bytes done of all there is to do.</summary>
        public Action<string, long, long> Report = delegate { };
        public Func<bool> Cancelled = delegate { return false; };
        /// <summary>The copy exists now, with this number.</summary>
        public Action<long> Created = delegate { };
        /// <summary>The moments between the parts, for tests.</summary>
        public Action<string> At = delegate { };

        List<Entry> all;
        IMoveItem copy;
        readonly Dictionary<int, IMoveItem> held = new Dictionary<int, IMoveItem>();
        Block a, b;
        long done, total;
        string phase = "check";
        /// <summary>What the last thing asked of a disk was about.</summary>
        string about = "";

        public Mover(IMoveSource source, IMoveTarget target, IMoveMemory memory, Listed top, string temporary, string name)
        {
            this.source = source;
            this.target = target;
            this.memory = memory;
            this.top = top;
            this.temporary = temporary;
            this.name = name;
        }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        // ------------------------------------------------------------ looking

        /// <summary>Everything that can be refused before anything is written. A refusal of its own is the answer to the user.</summary>
        public void Look()
        {
            try
            {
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
                        long bytes = d.Sparse || d.Compressed ? Math.Min(d.Alloc, d.Size) : d.Size;
                        need += (bytes + cluster - 1) / cluster * cluster;
                        total += 2 * bytes;
                    }
                }
                need += target.SystemDisk ? ReserveOfSystem : Math.Max(Reserve, need / 100);
                long free = target.Free();
                if (free < need) throw No("Na dysku " + target.Disk + " jest za mało miejsca: potrzeba " + Size(need) + " razem z zapasem, a wolne jest " + Size(free) + ".");
            }
            catch (DiskProblem p) { throw Sentence(p); }
        }

        static string Size(long bytes)
        {
            string[] units = { "B", "KB", "MB", "GB", "TB" };
            double v = bytes;
            int u = 0;
            while (v >= 1024 && u < units.Length - 1) { v /= 1024; u++; }
            return v.ToString(u == 0 || v >= 100 ? "0" : "0.0", CultureInfo.InvariantCulture).Replace('.', ',') + " " + units[u];
        }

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
                why = MoveRules.KindReason(e.Facts.Attributes, e.Facts.Tag);
                if (why != null) throw No(why + Where());
                if (e.Facts.Folder != listed.Folder) throw Changed();
                int first;
                if (!e.Facts.Folder && e.Facts.Links > 1 && firsts.TryGetValue(e.Facts.Reference, out first))
                {
                    e.First = first;
                    found[first].More++;
                }
                else
                {
                    if (!e.Facts.Folder && e.Facts.Links > 1) firsts[e.Facts.Reference] = found.Count;
                    e.Data = item.Data();
                    e.Data.Sort(ByName);
                    foreach (DataFacts d in e.Data)
                        if (d.Compressed && !target.CanCompress) throw No("Dysk " + target.Disk + " nie obsługuje kompresji plików, a ten plik jest skompresowany, więc kopia zajęłaby więcej miejsca." + Where());
                    if ((e.Facts.Attributes & ItemFacts.Compressed) != 0 && !target.CanCompress) throw No("Dysk " + target.Disk + " nie obsługuje kompresji plików, a to jest skompresowane." + Where());
                    e.Rights = Once(rights, item.Rights());
                    e.Extra = item.Extra();
                    e.LetterCase = e.Facts.Folder && item.LetterCase();
                }
                found.Add(e);
                if (parent >= 0) found[parent].Children++;
                if (!e.Facts.Folder) return;
                List<Listed> inside = item.List();
                inside.Sort(delegate(Listed x, Listed y) { return string.CompareOrdinal(x.Name, y.Name); });
                Step s = new Step();
                s.Index = found.Count - 1;
                s.From = item;
                way.Push(s);
                names.Push(new Queue<Listed>(inside));
                kept = true;
            }
            finally { if (!kept) item.Dispose(); }
        }

        static int ByName(DataFacts x, DataFacts y) { return string.CompareOrdinal(x.Name, y.Name); }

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

        Refusal Sentence(DiskProblem p)
        {
            Technical = (p.Copy ? "cel" : "źródło") + ", etap " + phase + ", błąd " + p.Error.ToString(CultureInfo.InvariantCulture) + ": " + p.Message + " " + p.StackTrace;
            string disk = p.Copy ? "Dysk " + target.Disk : "Dysk z oryginałem";
            if (p.Copy && p.Full) return new Refusal(Codes.Failed, "Na dysku " + target.Disk + " skończyło się miejsce.");
            if (p.Lost) return new Refusal(Codes.Failed, disk + " przestał odpowiadać. " + p.Message);
            if (p.Error == DiskProblem.SharingViolation) return new Refusal(MoveCodes.InUse, "Plik jest otwarty w innym programie. Zamknij go i spróbuj jeszcze raz." + (p.Message.Length > 0 ? " " + p.Message : "") + Where());
            if (!p.Copy && p.Gone) return Changed();
            if (p.Error == DiskProblem.AccessDenied) return new Refusal(Codes.Failed, (p.Copy ? "Windows nie pozwala zapisać kopii na dysku " + target.Disk + "." : "Twoje konto nie ma dostępu do całości oryginału.") + Where());
            return new Refusal(Codes.Failed, disk + " zwrócił błąd. " + p.Message + Where());
        }

        // ------------------------------------------------------------ the whole way

        public MoveResult Run()
        {
            bool named = false, finished = false;
            try
            {
                if (all == null) Look();
                At("checked");
                a = memory.Take(BlockBytes);
                b = memory.Take(BlockBytes);
                phase = "copy";
                Walk(CopyOne, delegate { });
                At("copied");
                phase = "compare";
                Walk(CompareOne, FinishFolder);
                At("compared");
                Unchanged();
                about = "";
                target.Flush(copy);
                Going();
                At("ready");
                try { target.Rename(copy, name); }
                catch (DiskProblem p)
                {
                    if (p.Error == DiskProblem.AlreadyExists || p.Error == DiskProblem.FileExists) throw No("W folderze docelowym pojawiło się w międzyczasie coś o nazwie „" + name + "”.");
                    throw;
                }
                named = true;
                // A new name marks a file as not archived; the original's mark comes back.
                copy.Finish(all[0].Facts);
                Faithful(copy, all[0]);
                target.Flush(copy);
                At("named");
                MoveResult r = new MoveResult();
                r.Reference = all[0].Facts.Reference;
                foreach (Entry e in all)
                {
                    if (e.First >= 0) continue;
                    foreach (DataFacts d in e.Data) r.Bytes += d.Alloc;
                    if (e.Facts.Folder) continue;
                    r.Files++;
                    if (e.Facts.Links > e.More + 1) r.Shared = true;
                }
                finished = true;
                return r;
            }
            catch (DiskProblem p) { throw Sentence(p); }
            finally
            {
                foreach (IMoveItem i in held.Values) i.Dispose();
                held.Clear();
                if (copy != null)
                {
                    if (!finished) Left = !Clean() ? named ? name : temporary : null;
                    copy.Dispose();
                    copy = null;
                }
            }
        }

        /// <summary>The name under which a part of the copy stayed, because it could not be removed; null = nothing stayed.</summary>
        public string Left { get; private set; }

        bool Clean()
        {
            try
            {
                RemoveTree(target, copy, all[0].Facts.Folder);
                return true;
            }
            // Why the move failed is said by the first problem, not by this one.
            catch (Exception) { return false; }
        }

        /// <summary>One way down and up with both sides open: `visit` for every entry, `leave` for a folder after all that is in it.</summary>
        void Walk(Func<int, Step, Step> visit, Action<Step> leave)
        {
            Stack<Step> way = new Stack<Step>();
            try
            {
                for (int i = 0; i < all.Count; i++)
                {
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
                if (!from.Facts().SameAs(e.Facts)) throw Changed();
                return from;
            }
            catch
            {
                from.Dispose();
                throw;
            }
        }

        // ------------------------------------------------------------ copying

        Step CopyOne(int i, Step up)
        {
            Entry e = all[i];
            IMoveItem from = Original(e, up), to = null;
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
                to = target.Create(up == null ? null : up.To, up == null ? temporary : e.Name.Name, e.Facts.Folder, e.Rights);
                // Held to the end: the copy is renamed or removed by this handle, never by its name.
                if (up == null) copy = to;
                e.Copy = to.Facts().Reference;
                if (up == null) Created(e.Copy);
                if (e.LetterCase) to.SetLetterCase();
                foreach (DataFacts d in e.Data) CopyData(from, to, d);
                if (e.Extra != null) to.SetExtra(e.Extra);
                if (e.Facts.Folder)
                {
                    open = true;
                    return Both(i, from, to);
                }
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
                foreach (Span piece in Pieces(input.Parts(), d.Size))
                {
                    Going();
                    Span writing = last, reading = piece;
                    Block full = now, empty = next;
                    // The disks are two, so one writes while the other reads the next part.
                    Together(piece.Length, delegate { if (writing.Length > 0) output.Write(writing.From, full, (int)writing.Length); }, delegate { ReadAll(input, reading, empty); });
                    now = empty;
                    next = full;
                    last = piece;
                    Forward(piece.Length);
                }
                if (last.Length > 0) output.Write(last.From, now, (int)last.Length);
                output.End(d.Size);
            }
        }

        void ReadAll(IMoveData from, Span piece, Block into)
        {
            // Shorter than a moment ago.
            if (from.Read(piece.From, into, (int)piece.Length) != piece.Length) throw Changed();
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
            Entry e = all[i];
            Listed copied = e.Name;
            if (up == null) copied.Name = temporary;
            IMoveItem from = Original(e, up), to = null;
            bool open = false;
            try
            {
                to = Copied(up == null ? null : up.To, copied, e.First >= 0 ? all[e.First].Copy : e.Copy);
                if (e.First >= 0) return null;
                List<DataFacts> data = to.Data();
                data.Sort(ByName);
                bool same = data.Count == e.Data.Count;
                for (int k = 0; same && k < data.Count; k++) same = data[k].SameAs(e.Data[k]);
                if (!same) throw Unfaithful("ma inne strumienie danych albo inny rozmiar");
                foreach (DataFacts d in e.Data) CompareData(from, to, d, e.Facts);
                if (!Equal(to.Extra(), e.Extra)) throw Unfaithful("ma inne atrybuty rozszerzone");
                if (e.Facts.Folder)
                {
                    if (to.LetterCase() != e.LetterCase) throw Unfaithful("inaczej rozróżnia wielkość liter");
                    open = true;
                    return Both(i, from, to);
                }
                to.SetRights(e.Rights);
                to.Finish(e.Facts);
                Faithful(to, e);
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
            IMoveItem to;
            try { to = target.Open(folder, listed, Use.Copy); }
            catch (DiskProblem p)
            {
                if (p.Gone) throw Unfaithful("ktoś ją usunął albo zmienił jej nazwę");
                throw;
            }
            if (to.Facts().Reference == reference) return to;
            to.Dispose();
            throw Unfaithful("ktoś podmienił plik");
        }

        void FinishFolder(Step s)
        {
            Entry e = all[s.Index];
            // Nothing but what was copied: every entry was opened by its name, so the number is enough.
            if (s.To.List().Count != e.Children) throw Unfaithful("w folderze jest coś, czego nie ma w oryginale");
            s.To.SetRights(e.Rights);
            s.To.Finish(e.Facts);
            Faithful(s.To, e);
        }

        static void Differences(ItemFacts now, ItemFacts was, List<string> wrong)
        {
            if ((now.Attributes & ItemFacts.Kept) != (was.Attributes & ItemFacts.Kept)) wrong.Add("atrybuty");
            if (now.Created != was.Created) wrong.Add("data utworzenia");
            if (now.Written != was.Written) wrong.Add("data zmiany");
            if (now.Accessed != was.Accessed) wrong.Add("data otwarcia");
        }

        void Faithful(IMoveItem to, Entry e)
        {
            List<string> wrong = new List<string>();
            Differences(to.Facts(), e.Facts, wrong);
            if (!to.HasRights(e.Rights)) wrong.Add("uprawnienia");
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
                foreach (Span piece in Pieces(Joined(input.Parts(), output.Parts()), d.Size))
                {
                    Going();
                    int got = 0;
                    Together(piece.Length, delegate { got = output.Read(piece.From, b, (int)piece.Length); }, delegate { ReadAll(input, piece, a); });
                    if (got != piece.Length || !memory.Same(a, b, got))
                    {
                        if (!from.Facts().SameAs(was)) throw Changed();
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
        /// to the quarantine without a copy.
        /// </summary>
        void Unchanged()
        {
            List<Entry> now = Tree(Use.Read);
            for (int i = 0; i < Math.Min(now.Count, all.Count); i++)
            {
                about = Below(now, i);
                if (now[i].Parent != all[i].Parent || now[i].Name.Name != all[i].Name.Name || !now[i].Facts.SameAs(all[i].Facts)) throw Changed();
                if (all[i].First >= 0) continue;
                if (now[i].Data.Count != all[i].Data.Count) throw Changed();
                for (int k = 0; k < now[i].Data.Count; k++) if (!now[i].Data[k].SameAs(all[i].Data[k])) throw Changed();
            }
            about = "";
            if (now.Count != all.Count) throw Changed();
        }

        // ------------------------------------------------------------ removing a copy

        /// <summary>Removes a copy with everything in it, by handles. Throws DiskProblem when something has to stay.</summary>
        public static void RemoveTree(IMoveTarget target, IMoveItem top, bool folder)
        {
            Stack<Step> way = new Stack<Step>();
            Stack<Queue<Listed>> names = new Stack<Queue<Listed>>();
            try
            {
                if (folder)
                {
                    way.Push(Both(0, null, top));
                    names.Push(new Queue<Listed>(top.List()));
                }
                while (way.Count > 0)
                {
                    if (names.Peek().Count > 0)
                    {
                        Listed n = names.Peek().Dequeue();
                        IMoveItem item = target.Open(way.Peek().To, n, Use.Remove);
                        bool inside = false;
                        try
                        {
                            // A link put here by somebody goes as a link.
                            if (n.Folder && (n.Attributes & ItemFacts.Reparse) == 0)
                            {
                                Queue<Listed> list = new Queue<Listed>(item.List());
                                way.Push(Both(0, null, item));
                                names.Push(list);
                                inside = true;
                            }
                            else target.Remove(item);
                        }
                        finally { if (!inside) item.Dispose(); }
                        continue;
                    }
                    names.Pop();
                    Step s = way.Pop();
                    if (s.To == top) break;
                    try { target.Remove(s.To); }
                    finally { s.To.Dispose(); }
                }
                target.Remove(top);
            }
            finally { while (way.Count > 0) { Step s = way.Pop(); if (s.To != top) s.To.Dispose(); } }
        }
    }
}
