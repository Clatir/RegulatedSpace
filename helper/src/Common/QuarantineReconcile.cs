// What a cut-off operation left behind: finished in the journal and tidied, never decided anew. The state of an entry says
// what happened (QuarantineMeta.StateOf), so this can be done at any later time and any number of times.
using System;
using System.Collections.Generic;
using System.ComponentModel;

namespace RegulatedSpace
{
    public static class QuarantineReconcile
    {
        /// <summary>The caller holds the lock.</summary>
        public static void Run(List<QuarantineStore> stores)
        {
            HashSet<string> journal = null;
            foreach (QuarantineStore s in stores)
                foreach (string id in s.Ids(null))
                    try { One(s, id, ref journal); }
                    catch (Win32Exception e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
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
                    Log.Info("dziennik uzupełniony po przerwaniu: " + what + " " + id);
                    QuarantineJournal.Add(what, id, s.Volume.Letter + ":" + (e.State == QuarantineState.Restored ? WentTo(e) : e.Meta.Path), e.Meta.Files, e.Meta.Bytes, true, what == QuarantineJournal.Moved ? e.Meta.MovedAtMs : Tickets.NowMs());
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
