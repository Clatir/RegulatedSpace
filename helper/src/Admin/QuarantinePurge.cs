// The only place where the program removes anything for good (docs/kontrakty.md 6): things in the quarantine, those the
// ticket names, and of them each one the disk still holds exactly as the ticket and the consent window said. One that has
// changed since stays with its reason, and the rest goes: that is less than what was agreed to, never more. What is different with
// things that came together is in QuarantineGroupPurge.cs.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;

namespace RegulatedSpace
{
    public static partial class QuarantinePurge
    {
        public const string Kind = "purge";
        /// <summary>The service holds the lock for as long as one part of a move takes.</summary>
        const int WaitMs = 60000;
        const string Other = "zawartość zmieniła się od pytania o zgodę", None = "nie ma tego w kwarantannie";
        const int Few = AtOnce.Few, Threads = 8;
        /// <summary>A folder with so many files goes alone, and its files several at a time.</summary>
        const long Big = 2000;
        /// <summary>With fewer files than these it is not worth the threads.</summary>
        const long Some = 64;

        sealed class Thing
        {
            public string Id, Letter, Serial, Path;
            /// <summary>Why something of it is still there; null = nothing is, or nobody has tried yet.</summary>
            public string Stayed;
            /// <summary>As the ticket says; the names of its files from the count after the consent.</summary>
            public long Files, Bytes, Names;
            public HashSet<long> Allowed;
            /// <summary>Open from the count until the end: nobody but Windows and administrators can change it, and they wait for the lock.</summary>
            public QuarantineEntry Entry;
            /// <summary>Of a thing of a group: what the ticket says of it; null = it has an entry of its own.</summary>
            public QuarantineGroupTicket Of;
            public int N;

            /// <summary>It has its mark, so something of it may be gone.</summary>
            public bool Begun;
            /// <summary>All of it is gone and the journal has its line.</summary>
            public bool Told;

            public QuarantineSum Was { get { return new QuarantineSum(Files, Bytes, Names); } }
        }

        /// <summary>rs-admin purge --ticket … --files … --bytes …</summary>
        public static int Run(string[] args)
        {
            long files, bytes;
            if (args.Length != 7 || args[1] != "--ticket" || args[3] != "--files" || args[5] != "--bytes" || !Number(args[4], out files) || !Number(args[6], out bytes)) return ExitCode.Arguments;
            using (QuarantineLock held = QuarantineLock.Take(WaitMs))
            {
                // Before the ticket: it can be used once, and nothing would come of it now.
                if (held == null) return QuarantineExit.Busy;
                Ticket t = Tickets.Take(args[2], null);
                if (t.Kind != Kind) return ExitCode.UnknownKind;
                if (Json.Long(t.Body, "files", -1) != files || Json.Long(t.Body, "bytes", -1) != bytes) return ExitCode.OtherSummary;
                using (PurgeSteps steps = new PurgeSteps(t)) return Purge(t, steps);
            }
        }

        /// <summary>The same for a ticket taken by „run --ticket … --summary …”: there the numbers are in the description.</summary>
        public static int Run(Ticket t)
        {
            using (PurgeSteps steps = new PurgeSteps(t))
            using (QuarantineLock held = QuarantineLock.Take(WaitMs, delegate() { return steps.Stopped; }))
                return held != null ? Purge(t, steps) : steps.Stopped ? QuarantineExit.Stopped : QuarantineExit.Busy;
        }

        static bool Number(string text, out long n)
        {
            return long.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out n);
        }

        static int Purge(Ticket t, PurgeSteps steps)
        {
            QuarantinePoints.Begin();
            // Folders whose rights leave administrators out are in the quarantine as well.
            if (!Hardening.Privilege("SeBackupPrivilege") || !Hardening.Privilege("SeRestorePrivilege")) Log.Warn("brak uprawnień do kopii i przywracania");
            string testRoot = Config.Load().TestRoot;
            List<Thing> things = ThingsOf(t);
            Dictionary<string, QuarantineStore> stores = new Dictionary<string, QuarantineStore>();
            try
            {
                foreach (Thing x in things)
                {
                    QuarantineStore s;
                    if (!stores.TryGetValue(x.Letter, out s)) stores[x.Letter] = s = StoreOf(x, testRoot);
                    // Another disk may have this letter now.
                    if (s == null || s.Volume.Serial != x.Serial) x.Stayed = "na dysku " + x.Letter + ": nie ma teraz tej kwarantanny";
                }
                // Everything is counted again before the first thing goes: a file with several names counts by all of them.
                steps.Phase(PurgeSteps.Counts, things.Count);
                foreach (List<Thing> together in Groups(things.FindAll(Left))) Check(stores[together[0].Letter], together, steps);
                using (QuarantineTables tables = new QuarantineTables())
                    Every(things.FindAll(delegate(Thing x) { return Left(x) && x.Of == null; }), delegate(Thing x)
                    {
                        if (steps.Stopped) x.Stayed = PurgeSteps.StoppedWhy;
                        else Check(stores[x.Letter], x, tables);
                        steps.Thing();
                    });
                List<Thing> good = things.FindAll(Left);
                steps.Phase(PurgeSteps.Removes, good.Count);
                if (good.Count > 0) Remove(good, stores, steps);
                Result(t, things);
                QuarantineStore.Tidy(new List<QuarantineStore>(new List<QuarantineStore>(stores.Values).FindAll(delegate(QuarantineStore s) { return s != null; })));
                if (things.TrueForAll(Left)) return ExitCode.Ok;
                return steps.Stopped ? QuarantineExit.Stopped : good.Count == 0 ? QuarantineExit.OtherContent : QuarantineExit.PartlyRemoved;
            }
            finally
            {
                foreach (Thing x in things) if (x.Entry != null) x.Entry.Dispose();
                foreach (QuarantineStore s in stores.Values) if (s != null) s.Dispose();
            }
        }

        /// <summary>Nothing speaks against it so far.</summary>
        static bool Left(Thing x) { return x.Stayed == null; }

        static QuarantineStore StoreOf(Thing x, string testRoot)
        {
            if (testRoot != null && !testRoot.StartsWith(x.Letter, StringComparison.OrdinalIgnoreCase)) return null;
            try { return QuarantineStore.Open(Volumes.NeedInternalNtfs(x.Letter), testRoot, false); }
            catch (Refusal e) { Log.Error(e.Code + ": " + e.Message); }
            catch (Win32Exception e) { Log.Error("kwarantanna na " + x.Letter + ": " + e.Message); }
            return null;
        }

        /// <summary>
        /// Several at a time: a folder waits for the disk before its first file goes. The entries go last, when the journal is on the
        /// disk, and one wait is enough for that: after a cut-off QuarantineReconcile does with them what was left to do. The log of NTFS
        /// keeps the order of what is done on one disk; the line about a thing on another one than the journal could outlive the
        /// removal it tells of, so these lines come last, after one wait for each such disk.
        /// </summary>
        static void Remove(List<Thing> good, Dictionary<string, QuarantineStore> stores, PurgeSteps steps)
        {
            using (QuarantineJournal.Many())
            using (QuarantineTables tables = new QuarantineTables())
            {
                List<QuarantineStore> apart = new List<QuarantineStore>();
                foreach (QuarantineStore s in stores.Values) if (s != null && !QuarantineJournal.On(s.Volume.Device)) apart.Add(s);
                Action<Thing, int> remove = delegate(Thing x, int threads)
                {
                    QuarantineStore s = stores[x.Letter];
                    Remove(x, s, steps, threads);
                    if (x.Begun && !apart.Contains(s)) Tell(x, s, tables);
                };
                List<Thing> small = new List<Thing>();
                foreach (Thing x in good.FindAll(delegate(Thing x) { return x.Of == null; }))
                    if (x.Files < Big) small.Add(x);
                    else remove(x, Threads);
                bool alone = small.Count < Few;
                Every(small, delegate(Thing x) { remove(x, alone && x.Files > Some ? Threads : 1); });
                List<List<Thing>> groups = Groups(good);
                foreach (QuarantineStore s in stores.Values)
                    if (s != null) Remove(s, groups.FindAll(delegate(List<Thing> g) { return stores[g[0].Letter] == s; }), steps, delegate(Thing x) { if (!apart.Contains(s)) Tell(x, s, tables); });
                foreach (QuarantineStore s in apart)
                {
                    List<Thing> begun = good.FindAll(delegate(Thing x) { return x.Begun && stores[x.Letter] == s; });
                    if (begun.Count > 0 && (begun[0].Of == null ? QuarantineJournal.Settled(begun[0].Entry, QuarantineMeta.Purging) : QuarantineJournal.Settled(begun[0].Entry.Group.Settle))) Every(begun, delegate(Thing x) { Tell(x, s, tables); });
                }
                if (!QuarantineJournal.Save()) return;
                Every(good.FindAll(delegate(Thing x) { return x.Told && x.Of == null; }), delegate(Thing x) { Clear(stores[x.Letter], x); });
                foreach (List<Thing> g in groups) Clear(stores[g[0].Letter], g);
            }
        }

        static void Every(List<Thing> things, Action<Thing> work) { AtOnce.Some(things.Count, delegate(int i) { work(things[i]); }); }

        static List<Thing> ThingsOf(Ticket t)
        {
            List<Thing> things = new List<Thing>();
            HashSet<string> seen = new HashSet<string>();
            object v;
            long files = 0, bytes = 0;
            List<object> items = t.Body.TryGetValue("items", out v) ? v as List<object> : null;
            foreach (object o in items ?? new List<object>())
            {
                Dictionary<string, object> i = o as Dictionary<string, object>;
                Thing x = new Thing();
                x.Id = Json.Str(i, "id");
                x.Letter = Json.Str(i, "letter");
                x.Serial = Json.Str(i, "serial");
                x.Files = Json.Long(i, "files", -1);
                x.Bytes = Json.Long(i, "bytes", -1);
                if (!Tickets.ValidId(x.Id) || !Volumes.Letter(x.Letter) || x.Files < 0 || x.Bytes < 0 || !seen.Add(x.Id)) throw new Stop(ExitCode.NotFromService, "zawartość biletu");
                files += x.Files;
                bytes += x.Bytes;
                things.Add(x);
            }
            foreach (Thing x in Together(t))
            {
                if (!seen.Add(x.Id)) throw new Stop(ExitCode.NotFromService, "zawartość biletu");
                files += x.Files;
                bytes += x.Bytes;
                things.Add(x);
            }
            if (things.Count == 0) throw new Stop(ExitCode.NotFromService, "pusty bilet");
            // The consent window has shown the sum, so it has to be the sum of these.
            if (files != Json.Long(t.Body, "files", -1) || bytes != Json.Long(t.Body, "bytes", -1)) throw new Stop(QuarantineExit.OtherContent, "suma w bilecie");
            return things;
        }

        /// <summary>Counts it again. `x.Stayed` says afterwards why it may not go.</summary>
        static void Check(QuarantineStore s, Thing x, QuarantineTables tables)
        {
            try
            {
                x.Entry = s.Open(x.Id);
                if (x.Entry == null || !x.Entry.Kept) x.Stayed = None;
                // The ticket says that it has an entry of its own.
                else if (x.Entry.Group != null) x.Stayed = Other;
                else
                {
                    x.Path = x.Letter + ":" + x.Entry.Meta.Path;
                    HashSet<long> came = QuarantineStore.ContentOf(x.Entry);
                    QuarantineContent now = tables.Count(s, x.Entry);
                    if (!now.References.IsSubsetOf(came)) x.Stayed = "przybyło tu plików, których nie było przy przeniesieniu";
                    else if (now.Files != x.Files || now.Bytes != x.Bytes) x.Stayed = Other;
                    // Nothing that comes after this moment may go either, not even one that was here once.
                    x.Allowed = now.References;
                    x.Names = now.Names;
                }
            }
            // Whatever goes wrong with one thing, nothing of it has gone yet, and it is no reason to keep the others.
            catch (Exception e) { x.Stayed = Why(e, null); }
            if (x.Stayed != null) Log.Error("nie usuwam " + x.Id + ": " + x.Stayed);
        }

        /// <summary>`x.Stayed` says afterwards why something is still there; null = nothing is.</summary>
        static void Remove(Thing x, QuarantineStore s, PurgeSteps steps, int threads)
        {
            // One that nobody has begun stays whole and without a mark.
            if (steps.Stopped) { x.Stayed = PurgeSteps.StoppedWhy; return; }
            QuarantineEntry e = x.Entry;
            try
            {
                QuarantineFile.Remove(e.Folder, QuarantineMeta.Restoring);
                if (e.State != QuarantineState.PartlyPurged) Mark(e, x);
                x.Begun = true;
                QuarantinePoints.At("purge.marked");
                x.Stayed = QuarantineContent.Remove(e.Folder, QuarantineMeta.Item, e.Item, e.Meta.Directory, x.Allowed, steps, threads);
                QuarantinePoints.At("purge.gone");
            }
            // A mark that could not be written (a full disk), for one: this one stays, and the others still go.
            catch (Exception why) { x.Stayed = Why(why, s.Volume.Letter); }
            steps.Thing();
            if (x.Stayed != null) Log.Warn("zostało w kwarantannie: " + x.Id + ": " + x.Stayed);
        }

        /// <summary>
        /// The line about a thing whose removal has begun. One of which something stayed is counted once more, because what stopped
        /// the removal says nothing of how far it got.
        /// </summary>
        static void Tell(Thing x, QuarantineStore s, QuarantineTables tables)
        {
            try
            {
                QuarantinePoints.Asked("purge.journal.line");
                if (x.Stayed == null) x.Told = QuarantineJournal.TryAddPurged(x.Id, x.Path, x.Was, x.Entry.Meta.MovedAtMs);
                else
                {
                    QuarantinePoints.At("purge.partly");
                    QuarantineSum left = tables.Sum(s, x.Entry);
                    QuarantineJournal.TryAddPartly(x.Id, x.Path, left == null ? null : x.Was.Without(left), left);
                }
                QuarantinePoints.At("purge.journal");
            }
            // The disk is as it is by now, and QuarantineReconcile writes the line from it: no reason to leave the other things undone.
            catch (Exception e) { Log.Error("dziennik po usuwaniu " + x.Id + ": " + e); }
        }

        /// <summary>`disk` = the letter of the one that is written to meanwhile; null = none is.</summary>
        static string Why(Exception e, string disk)
        {
            if (!(e is Refusal || e is Win32Exception || e is IOException || e is UnauthorizedAccessException)) Log.Error("usuwanie: " + e);
            if (disk == null || !DiskFull.Is(e)) return e.Message;
            Log.Error("pełny dysk: " + e.Message);
            return new DiskFull(disk).Message;
        }

        /// <summary>
        /// Says that the removal has begun. A folder can be cut off half way, so its mark is on the disk before the first file goes. A
        /// file is there or not, and NTFS keeps the order of the two in its own log: when the file is missing, the mark is there. The
        /// numbers are for the journal, should the program end before it says how much is gone.
        /// </summary>
        static void Mark(QuarantineEntry e, Thing x)
        {
            JObj mark = x.Was.Whole(new JObj().Set("at", Tickets.NowMs()));
            QuarantinePoints.Asked("purge.mark");
            if (e.Meta.Directory) QuarantineFile.Write(e.Folder, QuarantineMeta.Purging, mark, false);
            else QuarantineFile.Mark(e.Folder, QuarantineMeta.Purging, Lines.Bytes(Json.Write(mark)));
        }

        /// <summary>The thing is gone and the journal says so. An entry that does not go now goes with the next operation.</summary>
        static void Clear(QuarantineStore s, Thing x)
        {
            try { s.Clear(x.Entry); }
            catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + x.Id + ": " + e.Message); }
            catch (IOException e) { Log.Warn("wpis kwarantanny " + x.Id + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("wpis kwarantanny " + x.Id + ": " + e.Message); }
        }

        /// <summary>For the service, which tells the window what stayed and why (q.purging).</summary>
        static void Result(Ticket t, List<Thing> things)
        {
            List<object> items = new List<object>();
            foreach (Thing x in things) items.Add(new JObj().Set("id", x.Id).Set("path", x.Path).Set("files", x.Files).Set("bytes", x.Bytes).Set("ok", x.Stayed == null).Set("stayed", x.Stayed));
            byte[] b = Lines.Bytes(Json.Write(new JObj().Set("ticketId", t.Id).Set(QuarantineConsent.Client, Json.Str(t.Body, QuarantineConsent.Client)).Set("at", Tickets.NowMs()).Set("items", items)));
            try
            {
                using (FileStream f = new FileStream(Places.Tickets + "\\" + t.Id + PurgeSteps.Ended, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush(true);
                }
            }
            catch (IOException e) { Log.Warn("wynik operacji: " + e.Message); }
        }
    }
}
