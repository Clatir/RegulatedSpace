// What a cut-off operation left behind in a group: as QuarantineReconcile, for all its things with one wait for the disk. The
// state of each follows from what lies there and from what was said of it (QuarantineGroupLog.StateOf), so nothing is decided anew.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;

namespace RegulatedSpace
{
    public static class QuarantineGroupTidy
    {
        /// <summary>The groups from which something went without this program: told to the log once, and not every minute.</summary>
        static readonly HashSet<string> Missing = new HashSet<string>();

        /// <summary>
        /// The caller holds the lock, and the rights of the group are as they should be. `settled`: waits for the disk of the group, once for
        /// all that lies there, if a line of the journal could outlive what it tells of; false = it may not be written. true = nothing of it
        /// is left to do, now or later.
        /// </summary>
        public static bool Run(QuarantineStore s, QuarantineGroup g, QuarantineTold journal, Func<bool> settled)
        {
            if (g.Meta != null && !Told(s, g, journal, settled)) return false;
            g.Unsay();
            Drop(s, g);
            return g.Finished;
        }

        /// <summary>The group goes when nothing lies in it any more. What fails now happens with the next operation.</summary>
        public static void Drop(QuarantineStore s, QuarantineGroup g)
        {
            try { if (g.Empty) s.Clear(g); }
            catch (Win32Exception e) { Log.Warn("grupa w kwarantannie " + g.Id + ": " + e.Message); }
            catch (IOException e) { Log.Warn("grupa w kwarantannie " + g.Id + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("grupa w kwarantannie " + g.Id + ": " + e.Message); }
        }

        /// <summary>The lines that are missing from the journal. false = they could not be written, so the group stays as it is.</summary>
        static bool Told(QuarantineStore s, QuarantineGroup g, QuarantineTold journal, Func<bool> settled)
        {
            List<Func<bool>> lines = new List<Func<bool>>();
            List<int> over = new List<int>();
            int missing = 0;
            string disk = s.Volume.Letter + ":";
            foreach (QuarantineThing thing in g.Meta.Things)
            {
                QuarantineThing t = thing;
                string id = QuarantineGroupId.Of(g.Id, t.N), path = disk + g.Meta.PathOf(t);
                QuarantineState state = g.StateOf(t.N, journal.Says(QuarantineJournal.Moved, id));
                QuarantineGroupLog.Word w = g.WordOf(t.N);
                // Of this one the list has lost its last word, and the journal has not.
                if (state == QuarantineState.Lost && journal.Ended(id))
                {
                    over.Add(t.N);
                    continue;
                }
                switch (state)
                {
                    case QuarantineState.Lost:
                        missing++;
                        goto case QuarantineState.Held;
                    // One that went without this program had come all the same; that it is not here now the window sees by itself.
                    case QuarantineState.Held:
                        if (!journal.Settled(id, g.Meta.MovedAtMs)) lines.Add(delegate() { return QuarantineJournal.TryAddMoved(g.Meta.Of(t), path); });
                        break;
                    case QuarantineState.Restored:
                        over.Add(t.N);
                        string to = w.Name == null ? path : path.Substring(0, path.LastIndexOf('\\') + 1) + w.Name;
                        if (!journal.Says(QuarantineJournal.Restored, id)) lines.Add(delegate() { return QuarantineJournal.TryAddRestored(id, to, new QuarantineSum(1, t.Bytes, 1)); });
                        break;
                    case QuarantineState.Purged:
                        over.Add(t.N);
                        if (!journal.Says(QuarantineJournal.Purged, id)) lines.Add(delegate() { return QuarantineJournal.TryAddPurged(id, path, w.Was ?? new QuarantineSum(1, t.Bytes, 1), g.Meta.MovedAtMs); });
                        break;
                }
            }
            if (missing > 0) lock (Missing) if (Missing.Add(g.Id)) Log.Warn("grupa w kwarantannie " + g.Id + ": " + missing + " rzeczy nie ma, a ten program ich nie przywrócił ani nie usunął");
            if (lines.Count > 0)
            {
                if (!settled()) return false;
                foreach (Func<bool> line in lines) if (!line()) return false;
                if (!QuarantineJournal.Save()) return false;
                QuarantinePoints.At("group.tidied");
                Log.Info("dziennik uzupełniony po przerwaniu: grupa " + g.Id + ", wierszy " + lines.Count);
            }
            if (over.Count > 0) g.Over(over);
            return true;
        }
    }
}
