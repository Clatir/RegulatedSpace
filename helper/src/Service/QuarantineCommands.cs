// The commands of the quarantine (docs/kontrakty.md 6). One changing operation at a time; every thing in a list on its own.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;

namespace RegulatedSpace
{
    public sealed class QuarantineCommands
    {
        const int MostItems = 2000, MostIds = 20000, MostPaths = 200, MostKeep = 5000, MostLines = 2000;
        /// <summary>One consent for all of it (D24), asked for in parts of `MostIds`.</summary>
        const int MostPurged = 200000;
        /// <summary>Another part of the window may just be looking at the quarantine, and that takes a moment.</summary>
        const int WaitMs = 3000;
        /// <summary>An answer has to fit into one line of the protocol (1 MB).</summary>
        const int MostText = 600 * 1024;
        /// <summary>One line of an answer, without a rest for the names of its fields; and what one number takes of it.</summary>
        const int MostLine = 900 * 1024, NumberText = 42;
        const long NumberMask = 0xFFFFFFFFFFFFL;
        /// <summary>For so long what was gone through counts as gone through, as far as only this service has worked on it since.</summary>
        const int FreshMs = 60000;

        readonly Config config;
        readonly object once = new object();
        bool ready;

        // These are read and written only under QuarantineLock, which another thread of this service cannot take either.
        /// <summary>Runs since the last time every entry was gone through; stopped = something may have been left unfinished since.</summary>
        readonly Stopwatch whole = new Stopwatch();
        /// <summary>Another program had the quarantine since then: rs-admin, or this service before it was started.</summary>
        bool others = true;
        /// <summary>A step failed in a way nobody foresaw, so it may have left something half done.</summary>
        volatile bool broken;
        /// <summary>Grows with everything that may change what the list says.</summary>
        long changes;
        /// <summary>The list that has more pages than were asked for so far; null = none.</summary>
        volatile QuarantineListing listing;
        /// <summary>What lies there, as it was read the last time, and the last lists that were told.</summary>
        readonly QuarantineWatch watch = new QuarantineWatch();
        readonly QuarantineListings told = new QuarantineListings();

        public QuarantineCommands(Config config)
        {
            this.config = config;
        }

        // ------------------------------------------------------------ common

        /// <summary>
        /// At the start of the service, in the background: what a cut-off left behind goes at once, not with the first command, or
        /// the uninstaller would see a quarantine that holds nothing. A failure here is told by the first command.
        /// </summary>
        public void Start()
        {
            System.Threading.Thread t = new System.Threading.Thread(delegate()
            {
                try { Ready(); }
                catch (Exception e) { Log.Error("porządek w kwarantannie po starcie: " + e); }
            });
            t.IsBackground = true;
            t.Start();
        }

        /// <summary>Once after the start; a command waits here for its end.</summary>
        void Ready()
        {
            lock (once)
            {
                if (ready) return;
                if (!Hardening.Privilege("SeRestorePrivilege")) Log.Warn("brak uprawnienia SeRestorePrivilege: krótkie nazwy i właściciele odtworzonych folderów mogą nie wrócić");
                foreach (string f in Directory.GetFiles(Places.Tickets, "*.result"))
                    try { if (File.GetCreationTimeUtc(f) < DateTime.UtcNow.AddDays(-1)) File.Delete(f); }
                    catch (IOException) { }
                Stores(null, delegate(List<QuarantineStore> stores) { Tidied(stores, true); });
                ready = true;
            }
        }

        delegate void Work(List<QuarantineStore> stores);

        /// <summary>
        /// Everything a cut-off left behind is put in order. On a disk without a log of its changes that opens every entry, so with thousands
        /// of them one operation in many parts would do little else: while it is only this service that has worked on them since, and it
        /// has finished all it began, once a minute is enough. `anew` = now, whatever was done before.
        /// </summary>
        void InOrder(List<QuarantineStore> stores, QuarantineLock held, bool anew)
        {
            // Asked in any case: who held the lock before is said only once.
            bool fresh = Fresh(held);
            if (!anew && fresh) return;
            changes++;
            whole.Reset();
            // Something is left half done, or the journal does not know of it, and nobody can say which thing it is.
            if (broken || QuarantineJournal.Owed) watch.Forget();
            broken = false;
            watch.Order(stores, others);
            others = false;
            whole.Start();
        }

        bool Fresh(QuarantineLock held)
        {
            if (held.AfterOther) others = true;
            if (others) whole.Reset();
            return !broken && whole.IsRunning && whole.ElapsedMilliseconds < FreshMs && !QuarantineJournal.Owed;
        }

        void Alone(Work work) { Alone(null, work); }

        /// <summary>Under the lock, with everything in order first. `leaving`: the only entries the work is about; null = all of them.</summary>
        void Alone(List<string> leaving, Work work)
        {
            Ready();
            using (QuarantineLock held = QuarantineLock.Take(WaitMs))
            {
                if (held == null) throw new Refusal(Codes.Busy, "Trwa inna operacja na kwarantannie. Poczekaj, aż się skończy.");
                QuarantinePoints.Begin();
                CleanJournal.Collect();
                using (QuarantineJournal.Many())
                try
                {
                    Stores(null, delegate(List<QuarantineStore> stores)
                    {
                        InOrder(stores, held, leaving == null);
                        if (leaving != null) QuarantineReconcile.Mend(stores, leaving);
                        changes++;
                        bool done = false;
                        try
                        {
                            work(stores);
                            done = true;
                        }
                        finally { if (!done) whole.Reset(); }
                    });
                }
                // Looked for anew: a thing that did not come in after all may have made a folder on a disk that had none.
                finally { Stores(null, QuarantineStore.Tidy); }
            }
        }

        /// <summary>Somebody at work now puts things in order himself. Returns `changes` after that; -1 = somebody is at work.</summary>
        long Tidied(List<QuarantineStore> stores, bool anew)
        {
            using (QuarantineLock held = QuarantineLock.Take(0))
            {
                if (held == null) return -1;
                CleanJournal.Collect();
                InOrder(stores, held, anew);
                QuarantineStore.Tidy(stores);
                return changes;
            }
        }

        void Stores(QuarantineGaps gaps, Work work)
        {
            List<QuarantineStore> stores = QuarantineStore.All(config.TestRoot, gaps);
            try { work(stores); }
            finally { foreach (QuarantineStore s in stores) s.Dispose(); }
        }

        static List<object> ListOf(Dictionary<string, object> args, string key, int most)
        {
            object v;
            List<object> list = args.TryGetValue(key, out v) ? v as List<object> : null;
            if (list == null || list.Count == 0) throw new Refusal(Codes.Argument, "Brak listy „" + key + "”.");
            if (list.Count > most) throw new Refusal(Codes.Argument, "Za dużo rzeczy naraz (najwyżej " + most + ").");
            return list;
        }

        static List<string> Ids(Dictionary<string, object> args)
        {
            List<string> ids = new List<string>();
            HashSet<string> seen = new HashSet<string>();
            foreach (object o in ListOf(args, "ids", MostIds))
            {
                string id = o as string;
                if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer rzeczy w kwarantannie.");
                if (seen.Add(id)) ids.Add(id);
            }
            return ids;
        }

        static void Fits(IEnumerable<string> texts)
        {
            long all = 0;
            foreach (string t in texts) all += t == null ? 0 : 3L * t.Length;
            if (all > MostText) throw new Refusal(Codes.Argument, "Za dużo rzeczy naraz. Podziel je na części.");
        }

        /// <summary>
        /// One thing of a list: what goes wrong with it is its own result. `disk` = the letter of the one that is written to meanwhile;
        /// null = none is.
        /// </summary>
        static JObj Each(JObj result, string disk, Action work)
        {
            try { work(); }
            catch (Refusal e)
            {
                result.Set("code", e.Code).Set("error", e.Message);
                QuarantineBusy busy = e as QuarantineBusy;
                if (busy != null && busy.Program != null) result.Set("detail", busy.Program);
                QuarantineStranded stranded = e as QuarantineStranded;
                if (stranded != null) result.Set("id", stranded.Id);
            }
            catch (Win32Exception e) { Failed(result, disk, e); }
            catch (IOException e) { Failed(result, disk, e); }
            catch (UnauthorizedAccessException e) { Failed(result, disk, e); }
            catch (BadRecord e) { Failed(result, disk, e); }
            return result;
        }

        /// <summary>The same for a thing that is on its way: only a refusal says that nothing of it is left half done.</summary>
        void Step(JObj result, string disk, Action work)
        {
            bool sure = false;
            Each(result, disk, delegate()
            {
                try { work(); }
                catch (Refusal)
                {
                    sure = true;
                    throw;
                }
                sure = true;
            });
            if (!sure) broken = true;
        }

        /// <summary>For an answer that has only the sentence: the program that holds the thing has to be in it.</summary>
        static JObj InWords(JObj one)
        {
            if (!one.Contains("detail")) return one;
            one.Set("error", QuarantineBusy.Words((string)one["detail"]));
            one.Remove("detail");
            return one;
        }

        /// <summary>
        /// One thing of those a consent is asked for: what goes wrong with it refuses all of them, so the window has to be told
        /// which one it is to ask again about the others. `path` = „C:\\Folder\\plik.txt: ”.
        /// </summary>
        static void Named(string path, Action work)
        {
            JObj one = InWords(Each(new JObj(), null, work));
            if (one.Contains("code")) throw new Refusal((string)one["code"], path + (string)one["error"]);
        }

        static string LetterOf(string path) { return path.Length > 1 && path[1] == ':' ? path.Substring(0, 1) : null; }

        static void Failed(JObj result, string disk, Exception e)
        {
            Log.Error("kwarantanna: " + e);
            Refusal full = disk != null && DiskFull.Is(e) ? new DiskFull(disk) : null;
            result.Set("code", full == null ? Codes.Failed : full.Code).Set("error", full == null ? "Nie udało się: " + e.Message : full.Message);
        }

        /// <summary>The ticket lies on the disk with Windows, which can be full as well.</summary>
        static Ticket Prepared(string kind, string summary, JObj body)
        {
            return DiskFull.Said(Places.SystemDrive.Substring(0, 1), delegate() { return Tickets.Create(kind, summary, body); });
        }

        // ------------------------------------------------------------ q.put, q.allow, files.measure

        /// <summary>What is to be moved: from the client's line, or from the ticket Windows has consented to.</summary>
        sealed class Order
        {
            public readonly List<QuarantineWish> Wishes = new List<QuarantineWish>();
            public string Reason;
            public List<string> Keep;
        }

        static Order OrderOf(Dictionary<string, object> args)
        {
            Order order = new Order();
            List<QuarantineWish> wishes = order.Wishes;
            foreach (object o in ListOf(args, "items", MostItems))
            {
                Dictionary<string, object> i = o as Dictionary<string, object>;
                QuarantineWish w = new QuarantineWish();
                w.Path = Json.Str(i, "path");
                long record = Json.Long(i, "record", -1), seq = Json.Long(i, "seq", -1);
                w.Bytes = Json.Long(i, "bytes", -1);
                w.Files = Json.Long(i, "files", -1);
                object stamp;
                if (i != null && i.TryGetValue("stamp", out stamp) && stamp != null && !QuarantineContent.ValidStamp(w.Stamp = stamp as string)) throw new Refusal(Codes.Argument, "Nieprawidłowy znacznik na liście „items”.");
                if (w.Path == null || record < 0 || record > NumberMask || seq < 0 || seq > 0xFFFF || w.Bytes < 0 || w.Files < 0) throw new Refusal(Codes.Argument, "Nieprawidłowa pozycja na liście „items”.");
                w.Reference = seq << 48 | record;
                wishes.Add(w);
            }
            order.Reason = Json.Str(args, "reason");
            if (order.Reason == null || order.Reason.Length > 1000) throw new Refusal(Codes.Argument, "Brak powodu przeniesienia.");
            order.Keep = Keep(args);
            Fits(wishes.ConvertAll<string>(delegate(QuarantineWish w) { return w.Path; }));
            return order;
        }

        static string SidOf(Client c)
        {
            string sid = null;
            c.As(delegate(ClientAccount who) { sid = who.Sid; });
            return sid;
        }

        /// <summary>
        /// Prepares the consent for things the client could not move itself. The ticket keeps the very wishes, so what the consent
        /// window says is what `q.put` with its number moves, or nothing. It names every folder, so it may cover only a part of
        /// what was asked for; the answer says which.
        /// </summary>
        public Action Allow(Client c, Dictionary<string, object> args, JObj r)
        {
            Order order = OrderOf(args);
            Once(order.Wishes);
            Ready();
            long files = 0, bytes = 0;
            bool shared = false;
            List<string> paths = new List<string>();
            List<object> items = new List<object>();
            using (QuarantineMover mover = new QuarantineMover(config))
                foreach (int i in QuarantineWords.Fit(QuarantineWords.Out, order.Wishes.ConvertAll<string>(delegate(QuarantineWish x) { return x.Path; })))
                {
                    QuarantineWish w = order.Wishes[i];
                    Named(w.Path + ": ", delegate() { shared |= mover.Check(w, order.Keep).Shared; });
                    files += w.Files;
                    bytes += w.Bytes;
                    paths.Add(w.Path);
                    JObj item = new JObj().Set("path", w.Path).Set("record", w.Reference & NumberMask).Set("seq", w.Reference >> 48 & 0xFFFF).Set("bytes", w.Bytes).Set("files", w.Files);
                    items.Add(w.Stamp == null ? item : item.Set("stamp", w.Stamp));
                }
            string summary = QuarantineWords.Consent(QuarantineWords.Out, files, bytes, paths);
            Ticket t = Prepared(QuarantineConsent.Out, summary, new JObj().Set(QuarantineConsent.Client, SidOf(c)).Set("files", files).Set("bytes", bytes).Set("items", items)
                .Set("reason", order.Reason).Set("keep", order.Keep.ConvertAll<object>(delegate(string k) { return k; })));
            r.Set("ticketId", t.Id).Set("paths", paths.ConvertAll<object>(delegate(string p) { return p; })).Set("summary", summary).Set("files", files).Set("bytes", bytes);
            if (shared) r.Set("warning", "Są tu pliki, które mają też inne nazwy. Jeśli po przeniesieniu któraś z nich zniknie albo coś się pod nią zmieni, program nie wstawi tych plików z powrotem w miejsce administratora.");
            return null;
        }

        /// <summary>Nothing twice and nothing inside another thing of the list: the numbers of the consent would count it twice.</summary>
        static void Once(List<QuarantineWish> wishes)
        {
            HashSet<string> paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (QuarantineWish w in wishes) if (!paths.Add(w.Path)) throw new Refusal(Codes.Argument, "Na liście jest dwa razy to samo: " + w.Path);
            foreach (QuarantineWish w in wishes)
                for (int at = w.Path.LastIndexOf('\\'); at > 0; at = w.Path.LastIndexOf('\\', at - 1))
                    if (paths.Contains(w.Path.Substring(0, at))) throw new Refusal(Codes.Argument, "Na liście jest i folder, i rzecz, która w nim leży: " + w.Path);
        }

        public Action Put(Client c, Dictionary<string, object> args, JObj r)
        {
            QuarantineAccess who = null;
            Order order;
            if (args.ContainsKey("ticketId"))
            {
                if (args.ContainsKey("items") || args.ContainsKey("reason") || args.ContainsKey("keep")) throw new Refusal(Codes.Argument, "Podaj albo listę rzeczy, albo numer operacji ze zgodą.");
                order = OrderOf(QuarantineConsent.Take(Json.Str(args, "ticketId"), QuarantineConsent.Out, SidOf(c)).Body);
            }
            else
            {
                order = OrderOf(args);
                who = new QuarantineAccess(c);
            }
            List<object> results = order.Wishes.ConvertAll<object>(delegate(QuarantineWish w) { return new JObj().Set("path", w.Path); });
            Alone(new List<string>(), delegate(List<QuarantineStore> stores)
            {
                try
                {
                    using (QuarantineCrew crew = new QuarantineCrew(config, QuarantineCrew.Waiting))
                    {
                        Dictionary<int, QuarantineOutcome> together = crew.Mover.PutTogether(order.Wishes, order.Reason, order.Keep, who);
                        for (int i = 0; i < results.Count; i++)
                        {
                            QuarantineWish w = order.Wishes[i];
                            JObj one = (JObj)results[i];
                            QuarantineOutcome went;
                            if (together.TryGetValue(i, out went))
                            {
                                Step(one, LetterOf(w.Path), delegate() { one.Set("id", Ended(went).Id); });
                                continue;
                            }
                            crew.Do(w.Path, crew.Mover.Apart(w), delegate(QuarantineMover mover)
                            {
                                Step(one, LetterOf(w.Path), delegate()
                                {
                                    bool shared;
                                    string id = mover.Put(w, order.Reason, order.Keep, who, out shared);
                                    one.Set("id", id);
                                    if (shared) one.Set("shared", true);
                                });
                            });
                        }
                        crew.Finish();
                    }
                }
                finally { QuarantineJournal.Save(); }
            });
            r.Set("results", results);
            return null;
        }

        static QuarantineOutcome Ended(QuarantineOutcome went)
        {
            if (went.Why != null) throw went.Why;
            return went;
        }

        /// <summary>The places of „nie ruszać” and of code. The list has to be there: without it nobody knows whether the window asked.</summary>
        static List<string> Keep(Dictionary<string, object> args)
        {
            object v;
            List<object> list = args.TryGetValue("keep", out v) ? v as List<object> : null;
            if (list == null || list.Count > MostKeep) throw new Refusal(Codes.Argument, "Brak listy miejsc „nie ruszać”.");
            List<string> keep = new List<string>();
            foreach (object o in list)
            {
                string p = o as string;
                if (p == null || p.Length < 3 || p[1] != ':' || p[2] != '\\') throw new Refusal(Codes.Argument, "Nieprawidłowe miejsce na liście „nie ruszać”.");
                keep.Add(p.Length == 3 ? p : p.TrimEnd('\\'));
            }
            return keep;
        }

        static List<string> Paths(Dictionary<string, object> args, string key)
        {
            List<string> paths = new List<string>();
            foreach (object o in ListOf(args, key, MostPaths))
            {
                if (!(o is string)) throw new Refusal(Codes.Argument, "Nieprawidłowa ścieżka na liście „" + key + "”.");
                paths.Add((string)o);
            }
            Fits(paths);
            return paths;
        }

        sealed class Counting { public volatile bool Off; }

        /// <summary>
        /// The measurements by the numbers the window gave them, the last ones. The word to stop comes another way and may be here
        /// first, so it makes an entry too.
        /// </summary>
        readonly Dictionary<string, Counting> counting = new Dictionary<string, Counting>(StringComparer.Ordinal);
        readonly Queue<string> countingOrder = new Queue<string>();
        const int MostCounting = 64, MostSeconds = 3600;

        Counting CountingOf(string id)
        {
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer pomiaru.");
            lock (counting)
            {
                Counting it;
                if (counting.TryGetValue(id, out it)) return it;
                if (countingOrder.Count >= MostCounting) counting.Remove(countingOrder.Dequeue());
                countingOrder.Enqueue(id);
                return counting[id] = new Counting();
            }
        }

        public Action MeasureStop(Client c, Dictionary<string, object> args, JObj r)
        {
            CountingOf(Json.Str(args, "measureId")).Off = true;
            return null;
        }

        /// <summary>Long, and nothing is changed by it: the other commands of this window do not wait for it.</summary>
        public Action<JObj> Measure(Client c, Dictionary<string, object> args)
        {
            List<string> paths = Paths(args, "paths"), beside = args.ContainsKey("beside") ? Paths(args, "beside") : null;
            bool leaving = Json.Bool(args, "leaving", false), rulesOnly = Json.Bool(args, "rulesOnly", false);
            Counting it = args.ContainsKey("measureId") ? CountingOf(Json.Str(args, "measureId")) : new Counting();
            long seconds = Json.Long(args, "seconds", MostSeconds);
            if (seconds < 1 || seconds > MostSeconds) throw new Refusal(Codes.Argument, "Nieprawidłowy limit czasu.");
            return delegate(JObj r)
            {
                Stopwatch clock = Stopwatch.StartNew();
                Action going = delegate()
                {
                    if (it.Off) throw new Refusal(QuarantineExit.Ended, "Przerwano liczenie.");
                    if (clock.ElapsedMilliseconds > seconds * 1000) throw new Refusal(Codes.Failed, "Liczenie trwało za długo, więc program je przerwał i to zostaje na miejscu.");
                };
                object[] items = new object[paths.Count];
                using (QuarantineCrew crew = new QuarantineCrew(config, QuarantineCrew.Counting))
                {
                    crew.Mover.Going = going;
                    if (beside != null)
                    {
                        DatabaseFiles files = new DatabaseFiles();
                        r.Set("beside", beside.ConvertAll<object>(delegate(string p)
                        {
                            JObj one = new JObj().Set("path", p);
                            return Each(one, null, delegate() { one.Set("names", files.Of(crew.Mover.Around(p))); });
                        }));
                    }
                    if (leaving) crew.Mover.Learn();
                    for (int i = 0; i < items.Length; i++)
                    {
                        int at = i;
                        string p = paths[i];
                        // Nothing is changed, so nothing of one depends on another.
                        crew.Do(p, true, delegate(QuarantineMover mover)
                        {
                            JObj measured = null;
                            JObj failed = Each(new JObj().Set("path", p), null, delegate()
                            {
                                going();
                                measured = mover.Measure(p, leaving, rulesOnly);
                            });
                            items[at] = measured ?? failed;
                        });
                    }
                    crew.Finish();
                }
                r.Set("items", new List<object>(items));
            };
        }

        // ------------------------------------------------------------ q.list

        /// <summary>
        /// The next pages come from what the first one has read. Only while nobody has worked on the quarantine since; otherwise the list
        /// is made anew, and its version says whether the pages fit together.
        /// </summary>
        QuarantineListing Same()
        {
            QuarantineListing last = listing;
            if (last == null) return null;
            using (QuarantineLock held = QuarantineLock.Take(0)) return held != null && Fresh(held) && last.At == changes ? last : null;
        }

        public Action List(Client c, Dictionary<string, object> args, JObj r)
        {
            long offset = Json.Long(args, "offset", 0);
            if (offset < 0) throw new Refusal(Codes.Argument, "Nieprawidłowe miejsce na liście.");
            string since = Json.Str(args, "since");
            if (Json.Has(args, "since") && (offset > 0 || !Tickets.ValidId(since))) throw new Refusal(Codes.Argument, "Nieprawidłowa wersja listy.");
            Ready();
            QuarantineListing l = (offset == 0 ? null : Same()) ?? Whole(offset == 0 && since == null);
            QuarantineListing was = since == null ? null : told.Of(since);
            told.Add(l);
            r.Set("total", l.All.Count).Set("version", l.Version).Set("gaps", l.Told);
            if (was != null && Difference(was, l, r.Set("since", since))) return null;
            r.Remove("since");
            long next = offset;
            List<object> page = new List<object>();
            for (int text = 0; next < l.All.Count; next++)
            {
                text += Room(l.All[(int)next]);
                if (text > MostText) break;
                page.Add(l.All[(int)next].ToJson(l.Now));
            }
            // The last page: nobody asks for more, and with many things it is much memory.
            listing = next < l.All.Count && l.At >= 0 ? l : null;
            r.Set("items", page);
            return null;
        }

        /// <summary>How much of an answer a thing takes at most.</summary>
        static int Room(QuarantineShown t) { return 300 + 3 * (t.Path.Length + t.Reason.Length); }

        /// <summary>false = it does not fit in one answer.</summary>
        static bool Difference(QuarantineListing was, QuarantineListing l, JObj r)
        {
            const int number = 40;
            List<QuarantineShown> changed = new List<QuarantineShown>();
            List<string> gone = new List<string>();
            l.Since(was, changed, gone);
            long text = (long)number * gone.Count;
            foreach (QuarantineShown t in changed) text += Room(t);
            if (text > MostText) return false;
            r.Set("changed", changed.ConvertAll<object>(delegate(QuarantineShown t) { return t.ToJson(l.Now); })).Set("gone", gone.ConvertAll<object>(delegate(string id) { return id; }));
            return true;
        }

        /// <summary>`anew`: whatever is remembered of it is read once more.</summary>
        QuarantineListing Whole(bool anew)
        {
            long at = -1, now = 0;
            List<QuarantineShown> all = new List<QuarantineShown>();
            List<string> said = new List<string>();
            QuarantineFacts accounts = QuarantineLook.Accounts(config.Owner);
            QuarantineGaps gaps = new QuarantineGaps(delegate(string path) { return QuarantineRules.OtherAccount(path, accounts); });
            int others = 0;
            Dictionary<string, string> places = new Dictionary<string, string>();
            Stores(gaps, delegate(List<QuarantineStore> stores)
            {
                if (anew) watch.Forget();
                at = Tidied(stores, true);
                now = Tickets.NowMs();
                // Asked once more: what was just put in order has changed by that.
                Dictionary<QuarantineStore, QuarantineMemory.Look> looks = watch.Look(stores);
                List<KeyValuePair<QuarantineStore, string>> ids = new List<KeyValuePair<QuarantineStore, string>>();
                List<KeyValuePair<QuarantineStore, QuarantineShown>> shown = new List<KeyValuePair<QuarantineStore, QuarantineShown>>();
                foreach (QuarantineStore s in stores)
                {
                    QuarantineMemory.Look look;
                    if (!looks.TryGetValue(s, out look))
                    {
                        foreach (string id in s.Ids(gaps)) ids.Add(new KeyValuePair<QuarantineStore, string>(s, id));
                        continue;
                    }
                    List<string> unknown = new List<string>();
                    foreach (QuarantineMemory.Place p in look.Places)
                        if (p.Things == null) unknown.Add(p.Name);
                        else foreach (QuarantineShown t in p.Things) shown.Add(new KeyValuePair<QuarantineStore, QuarantineShown>(s, t));
                    foreach (string id in s.IdsIn(unknown)) ids.Add(new KeyValuePair<QuarantineStore, string>(s, id));
                }
                QuarantinePoints.Opened("list", ids.Count);
                // null = it is not there any more.
                QuarantineShown[] read = new QuarantineShown[ids.Count];
                using (QuarantineTables tables = new QuarantineTables())
                    AtOnce.Some(ids.Count, delegate(int i)
                    {
                        QuarantineStore s = ids[i].Key;
                        using (QuarantineEntry e = s.OpenOrTell(ids[i].Value, gaps))
                            if (e != null && e.Kept) read[i] = QuarantineRules.OtherAccount(s.Volume.Letter + ":" + e.Meta.Path, accounts) ? QuarantineWatch.Shown(s, e) : Counted(s, e, tables);
                    });
                for (int i = 0; i < read.Length; i++) if (read[i] != null) shown.Add(new KeyValuePair<QuarantineStore, QuarantineShown>(ids[i].Key, read[i]));
                foreach (KeyValuePair<QuarantineStore, QuarantineShown> one in shown)
                {
                    string letter = one.Key.Volume.Letter, first;
                    if (places.TryGetValue(one.Value.Id, out first))
                    {
                        string copy = "Dysk " + letter + ": ma kopię kwarantanny z dysku " + first + ":. Odłącz jeden z nich.";
                        if (!said.Contains(copy)) said.Add(copy);
                        continue;
                    }
                    places[one.Value.Id] = letter;
                    if (QuarantineRules.OtherAccount(one.Value.Path, accounts)) others++;
                    else all.Add(one.Value);
                }
            });
            if (others > 0) said.Add(OthersWhy(others));
            said.AddRange(gaps.Ours);
            // Last: with many of them, what could not be read is the more important.
            said.AddRange(gaps.Strange);
            List<object> sentences = new List<object>();
            for (int i = 0; i < said.Count && i < QuarantineGaps.Most; i++) sentences.Add(said[i]);
            int more = said.Count - sentences.Count + gaps.More;
            if (more > 0) sentences.Add("I jeszcze " + more + " innych rzeczy, których nie da się odczytać. Nadal leżą w kwarantannie.");
            QuarantineListing l = new QuarantineListing(all, sentences, now);
            l.At = at;
            return l;
        }

        /// <summary>How many, and not what: names of files of another account are none of this one's business.</summary>
        static string OthersWhy(int n)
        {
            int tens = n % 100;
            bool few = n % 10 >= 2 && n % 10 <= 4 && !(tens >= 12 && tens <= 14);
            return n + (n == 1 ? " rzecz" : " rzeczy") + " innego konta Windowsa " + (few ? "leżą" : "leży") + " w kwarantannie. Stąd nie da się " + (n == 1 ? "jej" : "ich") + " przywrócić ani usunąć.";
        }

        static QuarantineShown Counted(QuarantineStore s, QuarantineEntry e, QuarantineTables tables)
        {
            QuarantineShown t = QuarantineWatch.Shown(s, e);
            t.Partial = e.State == QuarantineState.PartlyPurged;
            if (!t.Partial && !t.Shared) return t;
            // Part of it is gone, or another name of a file is and the file counts here now: the numbers of the day it came are
            // not true any more, and those of the removal would never agree with them.
            try
            {
                QuarantineContent left = tables.Count(s, e);
                t.Files = left.Files;
                t.Bytes = left.Bytes;
            }
            catch (Win32Exception x) { Log.Warn("wpis kwarantanny " + e.Id + ": " + x.Message); }
            catch (Refusal x) { Log.Warn("wpis kwarantanny " + e.Id + ": " + x.Message); }
            return t;
        }

        // ------------------------------------------------------------ q.restore, q.allowBack

        static List<string> SomeIds(Dictionary<string, object> args)
        {
            List<string> ids = Ids(args);
            if (ids.Count > MostItems) throw new Refusal(Codes.Argument, "Za dużo rzeczy naraz (najwyżej " + MostItems + ").");
            return ids;
        }

        /// <summary>
        /// Prepares the consent for things that go where the client could not put them itself. It names every folder, so it may
        /// cover only a part of what was asked for; the answer says which.
        /// </summary>
        public Action AllowBack(Client c, Dictionary<string, object> args, JObj r)
        {
            List<string> ids = SomeIds(args);
            QuarantineFacts accounts = QuarantineLook.Accounts(config.Owner);
            Alone(delegate(List<QuarantineStore> stores)
            {
                long files = 0, bytes = 0;
                List<object> covered = new List<object>(), items = new List<object>();
                List<QuarantineStore> homes = ids.ConvertAll<QuarantineStore>(new QuarantineHomes(stores, config.Owner).Of);
                List<string> places = new List<string>(), paths = new List<string>();
                HashSet<string> taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                List<QuarantineEntry> entries = new List<QuarantineEntry>();
                using (QuarantineMover mover = new QuarantineMover(config))
                try
                {
                    for (int i = 0; i < ids.Count; i++)
                    {
                        string id = ids[i], place = null;
                        QuarantineStore s = homes[i];
                        Named(PathOf(s, id, accounts), delegate() { entries.Add(mover.WayBack(s, id, taken, out place)); });
                        places.Add(place);
                    }
                    long text = 0;
                    foreach (int i in QuarantineWords.Fit(QuarantineWords.Back, places))
                    {
                        // As much as one answer of `Restore` has room for: what was agreed to has to come back.
                        if ((text += 3L * places[i].Length) > MostText && covered.Count > 0) break;
                        QuarantineEntry e = entries[i];
                        QuarantineStore s = homes[i];
                        Named(PathOf(s, e.Id, accounts), delegate()
                        {
                            QuarantineContent now = mover.CheckBack(s, e);
                            files += now.Files;
                            bytes += now.Bytes;
                        });
                        paths.Add(places[i]);
                        covered.Add(e.Id);
                        items.Add(new JObj().Set("id", e.Id).Set("path", places[i]).Set("meta", e.MetaHash));
                    }
                }
                finally { foreach (QuarantineEntry e in entries) e.Dispose(); }
                string summary = QuarantineWords.Consent(QuarantineWords.Back, files, bytes, paths);
                Ticket t = Prepared(QuarantineConsent.Back, summary, new JObj().Set(QuarantineConsent.Client, SidOf(c)).Set("files", files).Set("bytes", bytes).Set("items", items));
                r.Set("ticketId", t.Id).Set("ids", covered).Set("summary", summary).Set("files", files).Set("bytes", bytes);
            });
            return null;
        }

        /// <summary>„C:\Folder\plik.txt: ”, the beginning of a sentence; nothing when it cannot be read or is another account's.</summary>
        static string PathOf(QuarantineStore s, string id, QuarantineFacts accounts)
        {
            using (QuarantineEntry e = s.Open(id))
            {
                string path = e == null || e.Meta == null ? null : s.Volume.Letter + ":" + e.Meta.Path;
                return path == null || QuarantineRules.OtherAccount(path, accounts) ? "" : path + ": ";
            }
        }

        /// <summary>What was agreed to, in its order.</summary>
        static List<QuarantineWayBack> Agreed(Dictionary<string, object> ticket)
        {
            List<QuarantineWayBack> all = new List<QuarantineWayBack>();
            foreach (object o in ListOf(ticket, "items", MostItems))
            {
                Dictionary<string, object> i = o as Dictionary<string, object>;
                QuarantineWayBack back = new QuarantineWayBack();
                back.Id = Json.Str(i, "id");
                back.Path = Json.Str(i, "path");
                back.Meta = Json.Str(i, "meta");
                if (!Tickets.ValidId(back.Id) || back.Path == null || back.Meta == null) throw new Refusal(Codes.Argument, "Nieprawidłowa pozycja w przygotowanej operacji.");
                all.Add(back);
            }
            return all;
        }

        public Action Restore(Client c, Dictionary<string, object> args, JObj r)
        {
            QuarantineAccess who = null;
            List<QuarantineWayBack> order;
            if (args.ContainsKey("ticketId"))
            {
                if (args.ContainsKey("ids")) throw new Refusal(Codes.Argument, "Podaj albo listę rzeczy, albo numer operacji ze zgodą.");
                order = Agreed(QuarantineConsent.Take(Json.Str(args, "ticketId"), QuarantineConsent.Back, SidOf(c)).Body);
            }
            else
            {
                order = SomeIds(args).ConvertAll<QuarantineWayBack>(delegate(string id)
                {
                    QuarantineWayBack back = new QuarantineWayBack();
                    back.Id = id;
                    return back;
                });
                who = new QuarantineAccess(c);
            }
            List<object> results = order.ConvertAll<object>(delegate(QuarantineWayBack back) { return new JObj().Set("id", back.Id); });
            Alone(order.ConvertAll<string>(delegate(QuarantineWayBack back) { return back.Id; }), delegate(List<QuarantineStore> stores)
            {
                int text = 0;
                QuarantineHomes homes = new QuarantineHomes(stores, config.Owner);
                // The things of a group go together, in the place of the last of them: what was asked for before it may have made their folders.
                Dictionary<string, int> last = new Dictionary<string, int>();
                for (int i = 0; i < order.Count; i++) last[QuarantineGroupId.GroupOf(order[i].Id) ?? ""] = i;
                Dictionary<QuarantineGroup, List<int>> groups = new Dictionary<QuarantineGroup, List<int>>();
                Dictionary<QuarantineGroup, QuarantineStore> on = new Dictionary<QuarantineGroup, QuarantineStore>();
                using (QuarantineCrew crew = new QuarantineCrew(config, QuarantineCrew.Waiting))
                {
                    Action<string> together = delegate(string id)
                    {
                        foreach (QuarantineGroup g in new List<QuarantineGroup>(groups.Keys))
                        {
                            if (g.Id != id) continue;
                            crew.Finish();
                            List<int> some = groups[g];
                            groups.Remove(g);
                            QuarantineOutcome[] went = crew.Mover.RestoreTogether(on[g], g, some.ConvertAll<QuarantineWayBack>(delegate(int i) { return order[i]; }), who);
                            for (int k = 0; k < went.Length; k++)
                            {
                                JObj one = (JObj)results[some[k]];
                                QuarantineOutcome it = went[k];
                                Step(one, on[g].Volume.Letter, delegate() { one.Set("path", Ended(it).Path); });
                                InWords(one);
                            }
                        }
                    };
                    for (int i = 0; i < results.Count; i++)
                    {
                        QuarantineWayBack back = order[i];
                        JObj one = (JObj)results[i];
                        QuarantineStore s = null;
                        string home = QuarantineGroupId.GroupOf(back.Id);
                        QuarantineGroup group = null;
                        Each(one, null, delegate()
                        {
                            s = homes.Of(back.Id);
                            if (home != null) using (QuarantineEntry e = s.Open(back.Id)) group = e == null ? null : e.Group;
                        });
                        if (group != null)
                            Step(one, s.Volume.Letter, delegate()
                            {
                                NeedPlace(back, s, text);
                                text += 3 * group.Meta.PathOf(group.Meta.Thing(QuarantineGroupId.NumberOf(back.Id))).Length;
                                if (!groups.ContainsKey(group)) groups[group] = new List<int>();
                                groups[group].Add(i);
                                on[group] = s;
                            });
                        if (home != null && last[home] == i) together(home);
                        if (s == null || group != null) continue;
                        // Asked after the one before it went back, if that one went alone: it may have made the folder of this one.
                        string from = crew.Mover.ApartBack(s, back.Id);
                        crew.Do(from, from != null, delegate(QuarantineMover mover)
                        {
                            Step(one, s.Volume.Letter, delegate()
                            {
                                NeedPlace(back, s, System.Threading.Thread.VolatileRead(ref text));
                                string path = mover.Restore(s, back, who);
                                System.Threading.Interlocked.Add(ref text, 3 * path.Length);
                                one.Set("path", path);
                            });
                            InWords(one);
                        });
                    }
                    crew.Finish();
                }
            });
            r.Set("results", results);
            return null;
        }

        /// <summary>`text`: how much of the answer is taken already.</summary>
        static void NeedPlace(QuarantineWayBack back, QuarantineStore s, int text)
        {
            if (text > MostText) throw new Refusal(Codes.Busy, "Za dużo rzeczy naraz. Przywróć resztę osobno.");
            if (back.Path != null && !back.Path.StartsWith(s.Volume.Letter + ":", StringComparison.Ordinal)) throw new Refusal(Codes.Changed, "Ten dysk ma teraz inną literę niż przed Twoją zgodą, więc nic nie zostało przywrócone. Spróbuj jeszcze raz.");
        }

        // ------------------------------------------------------------ q.ticket, q.purging, q.purgeStop

        /// <summary>What one consent is to be about, while its parts come in. Nothing but numbers that are counted once more later.</summary>
        sealed class Draft
        {
            public readonly string Id = Guid.NewGuid().ToString("N");
            public string Client;
            public readonly HashSet<string> Seen = new HashSet<string>();
            public readonly List<object> Items = new List<object>();
            /// <summary>The same for the things of groups, by the letter of the disk and the number of the group: a part may end in the middle of one.</summary>
            public readonly Dictionary<string, QuarantineGroupTicket> Groups = new Dictionary<string, QuarantineGroupTicket>();
            /// <summary>So many things in both.</summary>
            public int Count;
            /// <summary>The first ones, for the window; those two have them all.</summary>
            public readonly List<string> Paths = new List<string>();
            public long Files, Bytes, Text;
            /// <summary>Why the first of those that stay may not go.</summary>
            public Refusal First;
        }

        /// <summary>The one that waits for its next part; null = none. Whoever works on one has taken it from here.</summary>
        Draft draft;

        /// <summary>
        /// Counts what is to go for good and prepares the consent. What may not go is named with its reason and the rest gets its
        /// ticket; when nothing is left, that reason is the answer. With `more` this is only a part, and the next one brings the `draft`.
        /// </summary>
        public Action Ticket(Client c, Dictionary<string, object> args, JObj r)
        {
            List<string> ids = Ids(args);
            string client = SidOf(c), number = Json.Str(args, "draft");
            Draft d = System.Threading.Interlocked.Exchange(ref draft, null);
            if (number == null) d = new Draft { Client = client };
            else if (d == null || d.Id != number || d.Client != client) throw new Refusal(Codes.Changed, "Przygotowanie usuwania zaczęło się od nowa. Nic nie zostało usunięte. Spróbuj jeszcze raz.");
            ids.RemoveAll(delegate(string id) { return !d.Seen.Add(id); });
            if (d.Seen.Count > MostPurged) throw new Refusal(Codes.Argument, "Za dużo rzeczy naraz (najwyżej " + MostPurged + "). Usuń część z nich, a potem resztę.");
            QuarantineFacts accounts = QuarantineLook.Accounts(config.Owner);
            JObj[] found = new JObj[ids.Count];
            Refusal[] refused = new Refusal[ids.Count];
            Action<int, Action> each = delegate(int i, Action work)
            {
                JObj failed = Each(new JObj(), null, work);
                if (failed.Contains("code")) refused[i] = new Refusal((string)failed["code"], (string)failed["error"]);
            };
            Alone(ids, delegate(List<QuarantineStore> stores)
            {
                QuarantineHomes homes = new QuarantineHomes(stores, config.Owner);
                List<int> alone = new List<int>();
                for (int i = 0; i < ids.Count; i++)
                {
                    found[i] = new JObj().Set("id", ids[i]);
                    if (QuarantineGroupId.GroupOf(ids[i]) == null) alone.Add(i);
                }
                Together(homes, accounts, found, alone, each, d);
                using (QuarantineTables tables = new QuarantineTables())
                    AtOnce.Some(alone.Count, delegate(int k) { each(alone[k], delegate() { Count(homes, tables, accounts, found[alone[k]]); }); });
            });
            List<object> left = new List<object>();
            // Whatever stays has its number in the answer, or it would be taken for gone. The reasons and the paths share what is then left of the line.
            long room = Math.Min(MostText, MostLine - NumberText * ids.Count), text = 0;
            for (int i = 0; i < found.Length; i++)
            {
                string path = found[i].Contains("path") ? (string)found[i]["path"] : null;
                if (refused[i] != null)
                {
                    d.First = d.First ?? refused[i];
                    JObj why = new JObj().Set("id", ids[i]);
                    long more = 60 + 3L * ((path ?? "").Length + refused[i].Message.Length);
                    if (text + more <= room)
                    {
                        text += more;
                        why.Set("code", refused[i].Code).Set("error", refused[i].Message);
                        if (path != null) why.Set("path", path);
                    }
                    left.Add(why);
                    continue;
                }
                d.Files += (long)found[i]["files"];
                d.Bytes += (long)found[i]["bytes"];
                found[i].Remove("path");
                d.Count++;
                if (found[i].Contains("letter")) d.Items.Add(found[i]);
                d.Text += 3L * path.Length;
                if (d.Text <= MostText) d.Paths.Add(path);
            }
            r.Set("left", left).Set("files", d.Files).Set("bytes", d.Bytes);
            if (Json.Bool(args, "more", false))
            {
                System.Threading.Interlocked.Exchange(ref draft, d);
                r.Set("draft", d.Id);
                return null;
            }
            if (d.Count == 0) throw d.First;
            string summary = QuarantineWords.Summary(d.Files, d.Bytes);
            Ticket t = Prepared("purge", summary, new JObj().Set(QuarantineConsent.Client, client).Set("files", d.Files).Set("bytes", d.Bytes).Set("items", d.Items).Set("groups", new List<QuarantineGroupTicket>(d.Groups.Values).ConvertAll<object>(delegate(QuarantineGroupTicket g) { return g.ToJson(); })));
            List<object> paths = new List<object>();
            foreach (string p in d.Paths)
            {
                if ((text += 3 + 3L * p.Length) > room) break;
                paths.Add(p);
            }
            r.Set("ticketId", t.Id).Set("paths", paths).Set("summary", summary);
            if (paths.Count < d.Count) r.Set("morePaths", d.Count - paths.Count);
            return null;
        }

        static string ToldPath(QuarantineStore s, QuarantineEntry e, QuarantineFacts accounts)
        {
            string path = s.Volume.Letter + ":" + e.Meta.Path;
            if (QuarantineRules.OtherAccount(path, accounts)) throw new Refusal(Codes.Refused, "To rzecz innego konta Windowsa. Usunąć ją może tylko ono.");
            return path;
        }

        /// <summary>
        /// Those whose number may be that of a thing in a group, group after group with one thread: their disk is asked for records of its file
        /// table only. What they are goes to the draft at once. Those that turn out to have an entry of their own are added to `alone`.
        /// </summary>
        static void Together(QuarantineHomes homes, QuarantineFacts accounts, JObj[] found, List<int> alone, Action<int, Action> each, Draft d)
        {
            Dictionary<QuarantineStore, QuarantineGroupCounter> counters = new Dictionary<QuarantineStore, QuarantineGroupCounter>();
            try
            {
                for (int i = 0; i < found.Length; i++)
                {
                    string id = (string)found[i]["id"];
                    if (QuarantineGroupId.GroupOf(id) == null) continue;
                    JObj one = found[i];
                    bool single = false;
                    each(i, delegate()
                    {
                        QuarantineStore s = homes.Of(id);
                        using (QuarantineEntry e = s.Open(id))
                        {
                            single = e != null && e.Group == null;
                            if (single) return;
                            if (e == null || !e.Kept) throw QuarantineTold.Over();
                            one.Set("path", ToldPath(s, e, accounts));
                            QuarantineGroupCounter counter;
                            if (!counters.TryGetValue(s, out counter)) counters[s] = counter = new QuarantineGroupCounter(s);
                            QuarantineGroupCount now = counter.Of(e);
                            string key = s.Volume.Letter + e.Group.Id;
                            QuarantineGroupTicket t;
                            if (!d.Groups.TryGetValue(key, out t))
                            {
                                e.Group.NeedList();
                                d.Groups[key] = t = new QuarantineGroupTicket { Id = e.Group.Id, Letter = s.Volume.Letter, Serial = s.Volume.Serial, Meta = e.MetaHash };
                            }
                            // Between two parts of one consent somebody has changed it.
                            else if (t.Meta != e.MetaHash || t.Serial != s.Volume.Serial) throw new Refusal(Codes.Changed, "Opis tych rzeczy w kwarantannie zmienił się w trakcie. Spróbuj jeszcze raz.");
                            t.Things[e.N] = now;
                            one.Set("files", now.Files).Set("bytes", now.Bytes);
                        }
                    });
                    if (single) alone.Add(i);
                }
            }
            finally { foreach (QuarantineGroupCounter c in counters.Values) c.Dispose(); }
        }

        /// <summary>Fills in what the ticket says of one thing with an entry of its own, and its path as soon as that may be told.</summary>
        static void Count(QuarantineHomes homes, QuarantineTables tables, QuarantineFacts accounts, JObj one)
        {
            string id = (string)one["id"];
            QuarantineStore s = homes.Of(id);
            using (QuarantineEntry e = s.Open(id))
            {
                if (e == null || !e.Kept) throw QuarantineTold.Over();
                string path = ToldPath(s, e, accounts);
                one.Set("path", path);
                QuarantineContent now = tables.Count(s, e);
                if (!now.References.IsSubsetOf(QuarantineStore.ContentOf(e))) throw new Refusal(Codes.Changed, "W kwarantannie przybyło plików, których nie było przy przeniesieniu: " + path + ". Przywróć tę rzecz i sprawdź, co to jest.");
                one.Set("letter", s.Volume.Letter).Set("serial", s.Volume.Serial).Set("files", now.Files).Set("bytes", now.Bytes);
            }
        }

        static string TicketId(Dictionary<string, object> args)
        {
            string id = Json.Str(args, "ticketId");
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer operacji.");
            return id;
        }

        /// <summary>
        /// How far rs-admin is with a ticket of this account: `state` „zgoda” (it does not work yet, or not any more), one of PurgeSteps
        /// or „koniec”, and then what has stayed and why. Needs no lock: it only reads what rs-admin writes.
        /// </summary>
        public Action Purging(Client c, Dictionary<string, object> args, JObj r)
        {
            string id = TicketId(args), client = SidOf(c);
            Dictionary<string, object> end = PurgeSteps.Result(id, client);
            if (end == null)
            {
                Dictionary<string, object> now = PurgeSteps.Now(id, client);
                r.Set("state", now == null ? "zgoda" : Json.Str(now, "what"));
                foreach (string key in new[] { "things", "ofThings", "files", "ofFiles" }) r.Set(key, now == null ? 0 : Json.Long(now, key, 0));
                return null;
            }
            List<object> left = new List<object>();
            long gone = 0, files = 0, bytes = 0, more = 0;
            int text = 0;
            object v;
            foreach (object o in (end.TryGetValue("items", out v) ? v as List<object> : null) ?? new List<object>())
            {
                Dictionary<string, object> i = o as Dictionary<string, object>;
                if (Json.Bool(i, "ok", false))
                {
                    gone++;
                    files += Json.Long(i, "files", 0);
                    bytes += Json.Long(i, "bytes", 0);
                    continue;
                }
                string path = Json.Str(i, "path"), why = Json.Str(i, "stayed") ?? "";
                text += 100 + 3 * ((path ?? "").Length + why.Length);
                if (text > MostText) more++;
                else left.Add(new JObj().Set("id", Json.Str(i, "id")).Set("path", path).Set("error", why));
            }
            r.Set("state", "koniec").Set("gone", gone).Set("files", files).Set("bytes", bytes).Set("left", left);
            if (more > 0) r.Set("moreLeft", more);
            return null;
        }

        /// <summary>What has not gone yet stays in the quarantine, whole or, of a folder, in part.</summary>
        public Action PurgeStop(Client c, Dictionary<string, object> args, JObj r)
        {
            r.Set("stopping", PurgeSteps.Stop(TicketId(args), SidOf(c)));
            return null;
        }

        // ------------------------------------------------------------ journal.list

        public Action Journal(Client c, Dictionary<string, object> args, JObj r)
        {
            long offset = Json.Long(args, "offset", 0), limit = Json.Long(args, "limit", 100);
            if (offset < 0 || limit < 1 || limit > MostLines) throw new Refusal(Codes.Argument, "Nieprawidłowy zakres dziennika.");
            Ready();
            HashSet<string> kept = new HashSet<string>();
            QuarantineFacts accounts = QuarantineLook.Accounts(config.Owner);
            List<string> lines = null;
            Stores(null, delegate(List<QuarantineStore> stores)
            {
                Tidied(stores, false);
                // rs-admin may be at work beside this. A thing has its line before its folder goes, and its folder before its line comes.
                Action look = delegate() { foreach (QuarantineStore s in stores) foreach (string id in s.Ids(null)) kept.Add(id); };
                look();
                lines = QuarantineJournal.Read();
                foreach (QuarantineStore s in stores) s.Forget();
                look();
            });
            List<object> entries = new List<object>();
            // That one tells of no thing.
            int oldest = lines.Count > 0 && QuarantineCut.Of(lines[0]) != null ? 1 : 0;
            QuarantineTold told = null;
            Func<string, bool> away = delegate(string item)
            {
                // A group whose description cannot be read does not tell what is in it, but its disk is here.
                string group = QuarantineGroupId.GroupOf(item);
                return !kept.Contains(item) && (group == null || !kept.Contains(group)) && (told = told ?? ToldBy(lines)).Lies(item);
            };
            int text = 0;
            for (long i = lines.Count - 1 - offset; i >= oldest && entries.Count < limit && text < MostText; i--)
            {
                text += 3 * lines[(int)i].Length;
                try { entries.Add(Entry(Json.ParseObject(lines[(int)i]), kept, away, accounts)); }
                catch (FormatException) { }
            }
            r.Set("entries", entries).Set("total", lines.Count - oldest);
            return null;
        }

        /// <summary>
        /// The window asks for the journal page after page, and each page needs all of it. Forgotten as soon as Windows wants the
        /// memory: for a full journal it is some tens of megabytes.
        /// </summary>
        QuarantineTold ToldBy(List<string> lines)
        {
            // Lines are only added, and the one time the older half goes the first one is another.
            string key = lines.Count + lines[0] + lines[lines.Count - 1];
            QuarantineTold told = toldKey == key ? (QuarantineTold)lastTold.Target : null;
            if (told != null) return told;
            told = new QuarantineTold(lines);
            lastTold = new WeakReference(told);
            toldKey = key;
            return told;
        }

        string toldKey;
        WeakReference lastTold;

        /// <summary>What another account did keeps its line, or the pages of the journal would not fit together, but it names nothing.</summary>
        static JObj Entry(Dictionary<string, object> o, HashSet<string> kept, Func<string, bool> away, QuarantineFacts accounts)
        {
            string item = Json.Str(o, "item"), what = Json.Str(o, "what"), path = Json.Str(o, "path"), summary = Json.Str(o, "summary");
            bool other = path != null && QuarantineRules.OtherAccount(path, accounts);
            if (other) summary = "Rzecz innego konta Windowsa";
            JObj undo = !other && what == QuarantineJournal.Moved && item != null && kept.Contains(item) ? new JObj().Set("kind", "kwarantanna").Set("id", item) : null;
            long moved = Json.Long(o, "movedAt", 0);
            JObj entry = new JObj().Set("id", Json.Str(o, "id")).Set("at", Json.Long(o, "at", 0)).Set("what", what).Set("summary", summary).Set("path", other ? null : path)
                .Set("files", Json.Long(o, "files", 0)).Set("bytes", Json.Long(o, "bytes", 0)).Set("ok", Json.Bool(o, "ok", false)).Set("undo", undo);
            if (!other && item != null && (what == QuarantineJournal.Moved || what == QuarantineJournal.Restored || what == QuarantineJournal.Purged)) entry.Set("item", item);
            if (Json.Bool(o, "unsized", false)) entry.Set("unsized", true);
            // Names of files went and no file did: then the numbers above are 0 and do not say so.
            if (Json.Long(o, "names", 0) > 0) entry.Set("names", Json.Long(o, "names", 0));
            object stayed;
            if (o.TryGetValue("stayed", out stayed))
            {
                QuarantineSum left = QuarantineSum.From(stayed as Dictionary<string, object>);
                entry.Set("stayed", left == null ? null : left.Into(new JObj()));
            }
            // Before 1.1.5 such a line had the numbers of the whole thing, and how much of it had gone nobody wrote down.
            else if (what == QuarantineJournal.Purged && !Json.Bool(o, "ok", false)) entry.Set("files", 0L).Set("bytes", 0L).Set("stayed", null);
            // On a disk that is not connected now, or cannot be read: nobody knows whether it can still go back.
            if (!other && what == QuarantineJournal.Moved && item != null && undo == null && away(item)) entry.Set("away", true);
            return moved > 0 ? entry.Set("movedAt", moved) : entry;
        }
    }
}
