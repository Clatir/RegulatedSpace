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

        /// <summary>The caller holds the lock, and the rights of the group are as they should be.</summary>
        public static void Run(QuarantineStore s, QuarantineGroup g, QuarantineTold journal)
        {
            if (g.Meta != null && !Told(s, g, journal)) return;
            g.Unsay();
            Drop(s, g);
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
        static bool Told(QuarantineStore s, QuarantineGroup g, QuarantineTold journal)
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
                switch (state)
                {
                    case QuarantineState.Lost:
                        missing++;
                        goto case QuarantineState.Held;
                    // One that went without this program had come all the same; that it is not here now the window sees by itself.
                    case QuarantineState.Held:
                        if (!journal.Says(QuarantineJournal.Moved, id)) lines.Add(delegate() { return QuarantineJournal.TryAddMoved(g.Meta.Of(t), path); });
                        break;
                    case QuarantineState.Restored:
                        over.Add(t.N);
                        string to = w.Name == null ? path : path.Substring(0, path.LastIndexOf('\\') + 1) + w.Name;
                        if (!journal.Says(QuarantineJournal.Restored, id)) lines.Add(delegate() { return QuarantineJournal.TryAddRestored(id, to, new QuarantineSum(1, t.Bytes)); });
                        break;
                    case QuarantineState.Purged:
                        over.Add(t.N);
                        if (!journal.Says(QuarantineJournal.Purged, id)) lines.Add(delegate() { return QuarantineJournal.TryAddPurged(id, path, new QuarantineSum(1, t.Bytes), g.Meta.MovedAtMs); });
                        break;
                }
            }
            if (missing > 0) lock (Missing) if (Missing.Add(g.Id)) Log.Warn("grupa w kwarantannie " + g.Id + ": " + missing + " rzeczy nie ma, a ten program ich nie przywrócił ani nie usunął");
            if (lines.Count > 0)
            {
                // A program that was ended, and no loss of power, leaves what it did in the memory of Windows: a line on another disk could outlive it.
                if (!QuarantineJournal.On(s.Volume.Device)) g.Settle();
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
