// What a cut-off operation left behind: finished in the journal and tidied, never decided anew. The state of an entry says
// what happened (QuarantineMeta.StateOf), so this can be done at any later time and any number of times.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;

namespace RegulatedSpace
{
    public static class QuarantineReconcile
    {
        /// <summary>
        /// Things whose removal was broken off and about which the journal is right as long as nobody else works in the quarantine: rs-admin
        /// alone removes. To know it, all of a thing is counted, and that is not to be done again every minute.
        /// </summary>
        static readonly HashSet<string> Right = new HashSet<string>();

        /// <summary>
        /// A program that was ended, and no loss of power, leaves what it did in the memory of Windows: a line on another disk could
        /// outlive it. So that disk is waited for, once, and only when there is a line to write.
        /// </summary>
        sealed class Disks
        {
            readonly Dictionary<QuarantineStore, bool> settled = new Dictionary<QuarantineStore, bool>();

            public bool Settled(QuarantineStore s, QuarantineEntry e, string mark) { return Settled(s, delegate() { QuarantineFile.Settle(e.Folder, mark); }); }

            public bool Settled(QuarantineStore s, Action wait)
            {
                lock (settled)
                {
                    bool done;
                    if (!settled.TryGetValue(s, out done)) settled[s] = done = QuarantineJournal.On(s.Volume.Device) || QuarantineJournal.Settled(wait);
                    return done;
                }
            }
        }

        /// <summary>A place of the quarantine about which nothing is left to do: the entry, or the group under this name. Told by many threads at once.</summary>
        public delegate void Finished(QuarantineStore s, string name, QuarantineEntry e, QuarantineGroup g);

        /// <summary>The caller holds the lock. Every entry is opened, so with many of them this takes seconds.</summary>
        static void Run(List<QuarantineStore> stores)
        {
            List<KeyValuePair<QuarantineStore, string>> all = new List<KeyValuePair<QuarantineStore, string>>();
            foreach (QuarantineStore s in stores) foreach (string id in s.FolderNames(null)) all.Add(new KeyValuePair<QuarantineStore, string>(s, id));
            Run(all, true, delegate { });
        }

        /// <summary>
        /// The caller holds the lock, and with the rest nothing has happened since the last time. `others` = another program may have held
        /// it since then.
        /// </summary>
        public static void Run(List<KeyValuePair<QuarantineStore, string>> all, bool others, Finished finished)
        {
            QuarantineJournal.Owed = false;
            if (others) lock (Right) Right.Clear();
            if (all.Count == 0) return;
            QuarantineTold journal = null;
            try { journal = new QuarantineTold(QuarantineJournal.Read()); }
            // What is there stays as it is until a later time; only the rights come back.
            catch (IOException e) { Log.Warn("dziennik: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("dziennik: " + e.Message); }
            Disks disks = new Disks();
            // Most of it is waiting for the disk, and nothing of one entry depends on another.
            using (QuarantineJournal.Many())
            using (QuarantineTables tables = new QuarantineTables())
                AtOnce.Some(all.Count, delegate(int i)
                {
                    string id = all[i].Value;
                    try
                    {
                        all[i].Key.Mend(id);
                        if (journal == null) return;
                        QuarantineStore s = all[i].Key;
                        QuarantineGroup g = s.Group(id);
                        if (g == null) One(s, id, journal, tables, disks, finished);
                        else if (QuarantineGroupTidy.Run(s, g, journal, delegate() { return disks.Settled(s, g.Settle); })) finished(s, id, null, g);
                    }
                    catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
                    catch (IOException e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
                    catch (UnauthorizedAccessException e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
                });
            if (journal == null) QuarantineJournal.Owed = true;
        }

        /// <summary>
        /// The part of it a thing needs that is about to leave, when all the rest was gone through a moment ago: its rights come
        /// back when somebody was let into it meanwhile.
        /// </summary>
        public static void Mend(List<QuarantineStore> stores, List<string> ids)
        {
            foreach (QuarantineStore s in stores)
                AtOnce.Some(ids.Count, delegate(int i)
                {
                    try { s.Mend(ids[i]); }
                    catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + ids[i] + ": " + e.Message); }
                });
        }

        /// <summary>
        /// For rs-setup, when nothing lies in the quarantine and the service is gone: what a cut-off left would stay on the disk for
        /// ever. A failure here must not stop the removal.
        /// </summary>
        public static void Leave(string testRoot)
        {
            const int waitMs = 5000;
            try
            {
                // In a folder that is not ours nobody takes the lock, and nothing is written.
                bool journal = Folders.DistrustAt(Places.Data) == null && Folders.DistrustAt(Places.Journal) == null;
                using (QuarantineLock held = journal ? QuarantineLock.Take(waitMs) : null)
                {
                    if (journal && held == null) { Log.Warn("kwarantanna zajęta, więc jej pusty folder mógł zostać"); return; }
                    List<QuarantineStore> stores = QuarantineStore.All(testRoot, null);
                    try
                    {
                        if (journal) Run(stores);
                        QuarantineStore.Tidy(stores);
                    }
                    finally { foreach (QuarantineStore s in stores) s.Dispose(); }
                }
            }
            catch (Exception e) { Log.Error("porządek po kwarantannie: " + e.Message); }
        }

        static void One(QuarantineStore s, string id, QuarantineTold journal, QuarantineTables tables, Disks disks, Finished finished)
        {
            using (QuarantineEntry e = s.Open(id))
            {
                if (e == null || e.State == QuarantineState.Unknown) return;
                if (e.State != QuarantineState.NotMoved && e.Meta != null)
                {
                    if (!Whole(s, e, journal, disks)) return;
                    if (e.State == QuarantineState.PartlyPurged) Partly(s, e, journal, tables, disks);
                }
                if (!e.Kept) s.Clear(e);
                else if (e.State == QuarantineState.Held) finished(s, id, e, null);
            }
        }

        /// <summary>The line about all of the thing: that it came, went back or is gone. false = there should be one and it could not be written.</summary>
        static bool Whole(QuarantineStore s, QuarantineEntry e, QuarantineTold journal, Disks disks)
        {
            string what = e.State == QuarantineState.Restored ? QuarantineJournal.Restored : e.State == QuarantineState.Purged ? QuarantineJournal.Purged : QuarantineJournal.Moved;
            if (what == QuarantineJournal.Moved ? journal.Settled(e.Id, e.Meta.MovedAtMs) : journal.Says(what, e.Id)) return true;
            string path = e.Meta.Path;
            QuarantineSum sum = QuarantineSum.Came(e.Meta);
            if (what == QuarantineJournal.Purged) sum = journal.Rest(e.Id, Before(e));
            else if (what == QuarantineJournal.Restored)
            {
                Dictionary<string, object> mark = MarkOf(e, QuarantineMeta.Restoring);
                string to = Json.Str(mark, "path");
                if (to != null && to.StartsWith("\\", StringComparison.Ordinal)) path = to;
                // Only a thing that lay there in part has numbers of its own in the mark.
                if (Json.Has(mark, "files")) sum = QuarantineSum.From(mark);
            }
            if (!disks.Settled(s, e, what == QuarantineJournal.Restored ? QuarantineMeta.Restoring : what == QuarantineJournal.Purged ? QuarantineMeta.Purging : QuarantineMeta.File)) return false;
            if (!QuarantineJournal.TryAdd(what, e.Id, s.Volume.Letter + ":" + path, sum, what == QuarantineJournal.Moved ? e.Meta.MovedAtMs : Tickets.NowMs(), what == QuarantineJournal.Purged ? e.Meta.MovedAtMs : 0)) return false;
            QuarantinePoints.At("reconcile.journal");
            Log.Info("dziennik uzupełniony po przerwaniu: " + what + " " + e.Id);
            if (e.Kept && QuarantineSeal.Unfinished(e.Id)) Log.Warn("wpis kwarantanny " + e.Id + ": przeniesienie przerwane, zanim powstała pieczęć, więc rzecz nie wróci sama w miejsce administratora");
            return true;
        }

        /// <summary>A removal that was cut off before it could say how much is gone.</summary>
        static void Partly(QuarantineStore s, QuarantineEntry e, QuarantineTold journal, QuarantineTables tables, Disks disks)
        {
            lock (Right) if (Right.Contains(e.Id)) return;
            QuarantineSum now = tables.Sum(s, e), gone;
            if (journal.Owes(e.Id, Before(e), now, out gone))
            {
                if (!disks.Settled(s, e, QuarantineMeta.Purging)) return;
                if (!QuarantineJournal.TryAddPartly(e.Id, s.Volume.Letter + ":" + e.Meta.Path, gone, now)) return;
                QuarantinePoints.At("reconcile.journal");
                Log.Info("dziennik uzupełniony po przerwanym usuwaniu: " + e.Id);
            }
            // Not counted this time: what went since the last line is still to be told.
            else if (now == null) return;
            lock (Right) Right.Add(e.Id);
        }

        /// <summary>What there was when its first removal began. The mark of an older version, or of a file after a loss of power, does not say.</summary>
        static QuarantineSum Before(QuarantineEntry e) { return QuarantineSum.From(MarkOf(e, QuarantineMeta.Purging)) ?? QuarantineSum.Came(e.Meta); }

        /// <summary>
        /// What a mark says; empty = nothing. The one of a removal is from rs-admin, so Windows does not own it, and it gives only
        /// numbers for the journal. The one of a restoring says where the thing is.
        /// </summary>
        static Dictionary<string, object> MarkOf(QuarantineEntry e, string name)
        {
            const int most = 1024 * 1024;
            try
            {
                byte[] b = name == QuarantineMeta.Purging ? QuarantineFile.ReadAny(e.Folder, name, most) : QuarantineFile.Read(e.Folder, name, most);
                if (b != null) return Json.ParseObject(new System.Text.UTF8Encoding(false).GetString(b).TrimEnd('\n'));
            }
            catch (FormatException) { }
            return new Dictionary<string, object>();
        }
    }
}
