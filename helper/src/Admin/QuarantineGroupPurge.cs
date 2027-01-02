// The removal for good of things that came together (docs/kontrakty.md 6, D60): the same checks for each of them as for a thing with an
// entry of its own, and one word on the disk for all of them before the first one goes.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static partial class QuarantinePurge
    {
        /// <summary>The things of groups the ticket names.</summary>
        static List<Thing> Together(Ticket t)
        {
            List<Thing> things = new List<Thing>();
            object v;
            List<object> groups = t.Body.TryGetValue("groups", out v) ? v as List<object> : null;
            foreach (object o in groups ?? new List<object>())
            {
                QuarantineGroupTicket g;
                try { g = QuarantineGroupTicket.Parse(o as Dictionary<string, object> ?? new Dictionary<string, object>()); }
                catch (FormatException e) { throw new Stop(ExitCode.NotFromService, e.Message); }
                if (!Volumes.Letter(g.Letter)) throw new Stop(ExitCode.NotFromService, "zawartość biletu");
                foreach (KeyValuePair<int, QuarantineGroupCount> one in g.Things)
                {
                    Thing x = new Thing();
                    x.Id = QuarantineGroupId.Of(g.Id, one.Key);
                    x.Letter = g.Letter;
                    x.Serial = g.Serial;
                    x.Files = one.Value.Files;
                    x.Bytes = one.Value.Bytes;
                    x.Of = g;
                    x.N = one.Key;
                    things.Add(x);
                }
            }
            return things;
        }

        /// <summary>Those of these things that lie in groups, each group apart.</summary>
        static List<List<Thing>> Groups(List<Thing> things)
        {
            Dictionary<QuarantineGroupTicket, List<Thing>> all = new Dictionary<QuarantineGroupTicket, List<Thing>>();
            List<List<Thing>> groups = new List<List<Thing>>();
            foreach (Thing x in things)
            {
                if (x.Of == null) continue;
                List<Thing> here;
                if (!all.TryGetValue(x.Of, out here)) groups.Add(all[x.Of] = here = new List<Thing>());
                here.Add(x);
            }
            return groups;
        }

        /// <summary>As `Check` of one thing, for those of one group.</summary>
        static void Check(QuarantineStore s, List<Thing> things, PurgeSteps steps)
        {
            string all = null;
            QuarantineGroup g = null;
            QuarantineGroupCounter counter = null;
            try
            {
                g = s.Group(things[0].Of.Id);
                if (g == null) all = None;
                // Nobody can say then which of the files is the one that was agreed to.
                else if (g.MetaHash != things[0].Of.Meta) all = "opis rzeczy przeniesionych razem zmienił się od pytania o zgodę";
                else if (!g.Lists) all = "spis rzeczy przeniesionych razem jest nieczytelny";
                else
                {
                    QuarantinePoints.Asked("purge.counter");
                    counter = new QuarantineGroupCounter(s);
                }
            }
            catch (Exception e) { all = Why(e, null); }
            if (all != null)
            {
                Log.Error("nie usuwam grupy " + things[0].Of.Id + ", rzeczy " + things.Count + ": " + all);
                foreach (Thing x in things)
                {
                    x.Stayed = all;
                    steps.Thing();
                }
                return;
            }
            using (counter)
                foreach (Thing x in things)
                {
                    if (steps.Stopped) x.Stayed = PurgeSteps.StoppedWhy;
                    else
                        try
                        {
                            x.Entry = g.Entry(x.Id, x.N);
                            if (x.Entry == null || !x.Entry.Kept) Stays(x, None);
                            else
                            {
                                x.Path = x.Letter + ":" + x.Entry.Meta.Path;
                                QuarantineGroupCount now = counter.Of(x.Entry);
                                x.Names = now.Names;
                                if (!now.Same(x.Of.Things[x.N])) Stays(x, Other);
                            }
                        }
                        catch (Exception e) { Stays(x, Why(e, null)); }
                    steps.Thing();
                }
        }

        static void Stays(Thing x, string why)
        {
            x.Stayed = why;
            Log.Error("nie usuwam " + x.Id + ": " + why);
        }

        /// <summary>
        /// All groups of one disk. That they are about to go is said in each before, and is on the disk then: it is written into a file, whose
        /// content NTFS keeps in no order with what is done to other files (T761). One thread: several in one folder only wait for
        /// each other (T753). A group whose list somebody holds stays, and the others go. `gone`: one of them is done.
        /// </summary>
        static void Remove(QuarantineStore s, List<List<Thing>> groups, PurgeSteps steps, Action<Thing> gone)
        {
            if (groups.Count == 0) return;
            string why = steps.Stopped ? PurgeSteps.StoppedWhy : null;
            List<List<Thing>> said = new List<List<Thing>>();
            if (why == null)
                foreach (List<Thing> g in groups)
                    try
                    {
                        QuarantinePoints.Asked("purge.mark");
                        g[0].Entry.Group.Say(QuarantineGroupLog.Purge, g.ConvertAll<int>(delegate(Thing x) { return x.N; }), Changed(g), false);
                        said.Add(g);
                    }
                    // The others have lists of their own.
                    catch (Exception e)
                    {
                        string alone = Why(e, s.Volume.Letter);
                        Log.Warn("zostają w kwarantannie, grupa " + g[0].Of.Id + ": " + alone);
                        foreach (Thing x in g) x.Stayed = alone;
                    }
            if (said.Count > 0)
                try
                {
                    QuarantinePoints.At("purge.said");
                    QuarantineGroup.Settle(said.ConvertAll<QuarantineGroup>(delegate(List<Thing> g) { return g[0].Entry.Group; }));
                    QuarantinePoints.At("purge.marked");
                }
                catch (Exception e)
                {
                    why = Why(e, s.Volume.Letter);
                    Log.Warn("zostają w kwarantannie, grup " + said.Count + ": " + why);
                }
            foreach (List<Thing> g in groups)
            {
                HashSet<long> allowed = new HashSet<long>();
                foreach (Thing x in g) allowed.Add(x.Entry.Item);
                using (QuarantineRemoval removal = new QuarantineRemoval(allowed, steps))
                    foreach (Thing x in g)
                    {
                        x.Stayed = x.Stayed ?? why ?? (steps.Stopped ? PurgeSteps.StoppedWhy : null);
                        if (x.Stayed == null)
                        {
                            x.Begun = true;
                            try { x.Stayed = removal.One(x.Entry.Place, x.Entry.Name, x.Entry.Item); }
                            catch (Exception e) { x.Stayed = Why(e, s.Volume.Letter); }
                            if (x.Stayed == null) x.Entry.Group.Left(x.N);
                            else Log.Warn("zostało w kwarantannie: " + x.Id + ": " + x.Stayed);
                            QuarantinePoints.At("purge.gone");
                            gone(x);
                        }
                        steps.Thing();
                    }
            }
        }

        /// <summary>
        /// The numbers of those that are not as they came. Should the program end before the journal has them, they are written from here, as
        /// those of a single thing are from its mark.
        /// </summary>
        static Dictionary<int, object> Changed(List<Thing> things)
        {
            Dictionary<int, object> all = new Dictionary<int, object>();
            foreach (Thing x in things) if (x.Files != 1 || x.Bytes != x.Entry.Meta.Bytes) all[x.N] = x.Was;
            return all;
        }

        /// <summary>
        /// The journal knows the end of those that are gone. The group goes with its last thing, unless its list tells of one the journal knows
        /// nothing of: that is all there is left to write its line from.
        /// </summary>
        static void Clear(QuarantineStore s, List<Thing> things)
        {
            HashSet<int> over = new HashSet<int>();
            foreach (Thing x in things) if (x.Told) over.Add(x.N);
            if (over.Count == 0) return;
            QuarantineGroup g = things[0].Entry.Group;
            if (g.Anything || !g.Known(over)) g.Closed(over);
            else QuarantineGroupTidy.Drop(s, g);
        }
    }
}
