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
        /// <summary>The caller holds the lock. Every entry is opened, so with many of them this takes seconds.</summary>
        public static void Run(List<QuarantineStore> stores)
        {
            QuarantineJournal.Owed = false;
            HashSet<string> journal = null;
            bool unread = false;
            foreach (QuarantineStore s in stores)
                foreach (string id in s.Ids(null))
                    try
                    {
                        s.Mend(id);
                        if (!unread) One(s, id, ref journal);
                    }
                    catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
                    // The journal cannot be read or a mark not written: what is there stays as it is until a later time.
                    catch (IOException e) { unread |= journal == null; Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
                    catch (UnauthorizedAccessException e) { unread |= journal == null; Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
            if (unread) QuarantineJournal.Owed = true;
        }

        /// <summary>
        /// The part of it a thing needs that is about to leave, when all the rest was gone through a moment ago: its rights come
        /// back when somebody was let into it meanwhile.
        /// </summary>
        public static void Mend(List<QuarantineStore> stores, List<string> ids)
        {
            foreach (QuarantineStore s in stores)
                foreach (string id in ids)
                    try { s.Mend(id); }
                    catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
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

        static void One(QuarantineStore s, string id, ref HashSet<string> journal)
        {
            using (QuarantineEntry e = s.Open(id))
            {
                if (e == null || e.State == QuarantineState.Unknown) return;
                if (journal == null) journal = QuarantineJournal.Done(QuarantineJournal.Read());
                string what = e.State == QuarantineState.Restored ? QuarantineJournal.Restored : e.State == QuarantineState.Purged ? QuarantineJournal.Purged : QuarantineJournal.Moved;
                if (e.State != QuarantineState.NotMoved && e.Meta != null && !journal.Contains(QuarantineJournal.Mark(what, id)))
                {
                    if (!QuarantineJournal.TryAdd(what, id, s.Volume.Letter + ":" + (e.State == QuarantineState.Restored ? WentTo(e) : e.Meta.Path), e.Meta.Files, e.Meta.Bytes, true, what == QuarantineJournal.Moved ? e.Meta.MovedAtMs : Tickets.NowMs())) return;
                    Log.Info("dziennik uzupełniony po przerwaniu: " + what + " " + id);
                    if (e.Kept && QuarantineSeal.Unfinished(id)) Log.Warn("wpis kwarantanny " + id + ": przeniesienie przerwane, zanim powstała pieczęć, więc rzecz nie wróci sama w miejsce administratora");
                }
                if (!e.Kept) s.Clear(e);
            }
        }

        static string WentTo(QuarantineEntry e)
        {
            try
            {
                byte[] b = QuarantineFile.Read(e.Folder, QuarantineMeta.Restoring, 1024 * 1024);
                string path = b == null ? null : Json.Str(Json.ParseObject(new System.Text.UTF8Encoding(false).GetString(b).TrimEnd('\n')), "path");
                if (path != null && path.StartsWith("\\", StringComparison.Ordinal)) return path;
            }
            catch (FormatException) { }
            return e.Meta.Path;
        }
    }
}
