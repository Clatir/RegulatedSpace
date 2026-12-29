// The only place where the program removes anything for good (docs/kontrakty.md 6): things in the quarantine, those the
// ticket names, and only when the disk still holds exactly what the ticket and the consent window said.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;

namespace RegulatedSpace
{
    public static class QuarantinePurge
    {
        public const string Kind = "purge";
        const int WaitMs = 20000, Few = 8;

        sealed class Thing
        {
            public string Id, Letter, Serial, Path, Stayed;
            public long Files, Bytes;
            public HashSet<long> Allowed;
            /// <summary>All of it is gone and the journal has its line.</summary>
            public bool Told;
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
                return Purge(t);
            }
        }

        /// <summary>The same for a ticket taken by „run --ticket … --summary …”: there the numbers are in the description.</summary>
        public static int Run(Ticket t)
        {
            using (QuarantineLock held = QuarantineLock.Take(WaitMs)) return held == null ? QuarantineExit.Busy : Purge(t);
        }

        static bool Number(string text, out long n)
        {
            return long.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out n);
        }

        static int Purge(Ticket t)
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
                    if (stores.ContainsKey(x.Letter)) continue;
                    VolumeFacts v = Volumes.NeedInternalNtfs(x.Letter);
                    if (testRoot != null && !testRoot.StartsWith(x.Letter, StringComparison.OrdinalIgnoreCase)) return QuarantineExit.OtherContent;
                    QuarantineStore s = v.Serial == x.Serial ? QuarantineStore.Open(v, testRoot, false) : null;
                    if (s == null) return QuarantineExit.OtherContent;
                    stores[x.Letter] = s;
                }
                if (!Agrees(t, things, stores)) return QuarantineExit.OtherContent;
                // Several at a time: a folder waits for the disk before its first file goes. The entries go last, when the journal is on
                // the disk, and one wait is enough for that: after a cut-off QuarantineReconcile does with them what was left to do.
                Every(things, delegate(Thing x) { Remove(stores[x.Letter], x); });
                if (QuarantineJournal.Save()) Every(things.FindAll(delegate(Thing x) { return x.Told; }), delegate(Thing x) { Clear(stores[x.Letter], x); });
                bool all = things.TrueForAll(delegate(Thing x) { return x.Stayed == null; });
                Result(t, things);
                QuarantineStore.Tidy(new List<QuarantineStore>(stores.Values));
                return all ? ExitCode.Ok : QuarantineExit.PartlyRemoved;
            }
            catch (Refusal e)
            {
                Log.Error(e.Code + ": " + e.Message);
                return QuarantineExit.OtherContent;
            }
            finally { foreach (QuarantineStore s in stores.Values) s.Dispose(); }
        }

        static void Every(List<Thing> things, Action<Thing> work)
        {
            if (things.Count < Few) things.ForEach(work);
            else AtOnce.Each(things.Count, delegate(int i) { work(things[i]); });
        }

        static List<Thing> ThingsOf(Ticket t)
        {
            List<Thing> things = new List<Thing>();
            HashSet<string> seen = new HashSet<string>();
            object v;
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
                things.Add(x);
            }
            if (things.Count == 0) throw new Stop(ExitCode.NotFromService, "pusty bilet");
            return things;
        }

        /// <summary>Everything is counted again before the first thing goes.</summary>
        static bool Agrees(Ticket t, List<Thing> things, Dictionary<string, QuarantineStore> stores)
        {
            long files = 0, bytes = 0;
            Dictionary<string, QuarantineVolume> volumes = new Dictionary<string, QuarantineVolume>();
            try
            {
                foreach (Thing x in things)
                {
                    QuarantineVolume volume;
                    if (!volumes.TryGetValue(x.Letter, out volume))
                    {
                        volumes[x.Letter] = volume = new QuarantineVolume(stores[x.Letter].Volume);
                        volume.Origin = stores[x.Letter].Origin;
                    }
                    using (QuarantineEntry e = stores[x.Letter].Open(x.Id))
                    {
                        if (e == null || !e.Kept) { Log.Error("nie ma w kwarantannie: " + x.Id); return false; }
                        QuarantineContent now = QuarantineStore.Count(e, volume);
                        x.Path = x.Letter + ":" + e.Meta.Path;
                        x.Allowed = QuarantineStore.ContentOf(e);
                        if (now.Files != x.Files || now.Bytes != x.Bytes || !now.References.IsSubsetOf(x.Allowed)) { Log.Error("inna zawartość: " + x.Id); return false; }
                        // Nothing that comes after this moment may go either, not even one that was here once.
                        x.Allowed = now.References;
                        files += x.Files;
                        bytes += x.Bytes;
                    }
                }
            }
            finally { foreach (QuarantineVolume v in volumes.Values) v.Dispose(); }
            return files == Json.Long(t.Body, "files", -1) && bytes == Json.Long(t.Body, "bytes", -1);
        }

        /// <summary>`x.Stayed` says afterwards why something is still there; null = nothing is.</summary>
        static void Remove(QuarantineStore s, Thing x)
        {
            try
            {
                using (QuarantineEntry e = s.Open(x.Id))
                {
                    if (e == null || !e.Kept) { x.Stayed = "wpis zniknął"; return; }
                    QuarantineFile.Remove(e.Folder, QuarantineMeta.Restoring);
                    if (e.State != QuarantineState.PartlyPurged) Mark(e);
                    QuarantinePoints.At("purge.marked");
                    x.Stayed = QuarantineContent.Remove(e.Folder, QuarantineMeta.Item, e.Item, x.Allowed);
                    // Of one that stayed in part nobody could tell later what was tried, so its line waits for the disk at once.
                    if (x.Stayed == null) x.Told = QuarantineJournal.TryAddPurged(x.Id, x.Path, x.Files, x.Bytes);
                    else QuarantineJournal.TryAdd(QuarantineJournal.Purged, x.Id, x.Path, x.Files, x.Bytes, false, Tickets.NowMs());
                    QuarantinePoints.At("purge.journal");
                }
            }
            catch (Win32Exception e) { x.Stayed = e.Message; }
            if (x.Stayed != null) Log.Warn("zostało w kwarantannie: " + x.Id + ": " + x.Stayed);
        }

        /// <summary>
        /// Says that the removal has begun. A folder can be cut off half way, so its mark is on the disk before the first file goes. A
        /// file is there or not, and NTFS keeps the order of the two in its own log: when the file is missing, the mark is there.
        /// </summary>
        static void Mark(QuarantineEntry e)
        {
            JObj mark = new JObj().Set("at", Tickets.NowMs());
            if (e.Meta.Directory) QuarantineFile.Write(e.Folder, QuarantineMeta.Purging, mark);
            else QuarantineFile.Before(e.Folder, QuarantineMeta.Purging, Lines.Bytes(Json.Write(mark)));
        }

        /// <summary>The thing is gone and the journal says so. An entry that does not go now goes with the next operation.</summary>
        static void Clear(QuarantineStore s, Thing x)
        {
            try
            {
                using (QuarantineEntry e = s.Open(x.Id)) if (e != null && !e.Kept) s.Clear(e);
            }
            catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + x.Id + ": " + e.Message); }
            catch (IOException e) { Log.Warn("wpis kwarantanny " + x.Id + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("wpis kwarantanny " + x.Id + ": " + e.Message); }
        }

        static void Result(Ticket t, List<Thing> things)
        {
            List<object> items = new List<object>();
            foreach (Thing x in things) items.Add(new JObj().Set("id", x.Id).Set("path", x.Path).Set("files", x.Files).Set("bytes", x.Bytes).Set("ok", x.Stayed == null).Set("stayed", x.Stayed));
            byte[] b = Lines.Bytes(Json.Write(new JObj().Set("ticketId", t.Id).Set("at", Tickets.NowMs()).Set("items", items)));
            try
            {
                using (FileStream f = new FileStream(Places.Tickets + "\\" + t.Id + ".result", FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush(true);
                }
            }
            catch (IOException e) { Log.Warn("wynik operacji: " + e.Message); }
        }
    }
}
