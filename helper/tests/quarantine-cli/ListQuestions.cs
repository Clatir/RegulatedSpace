// The questions of tests/unit/quarantine-memory.test.ts.
using System;
using System.Collections.Generic;

namespace RegulatedSpace.QuarantineCli
{
    static partial class Program
    {
        /// <summary>false = it is no question about the list.</summary>
        static bool List(string of, Dictionary<string, object> q, JObj a)
        {
            switch (of)
            {
                case "changes":
                    List<object> touched = new List<object>();
                    a.Set("next", DiskChanges.Read(Convert.FromBase64String(Json.Str(q, "answer")), (int)Json.Long(q, "length", 0), delegate(long file, long folder) { touched.Add(new List<object> { Number(file), Number(folder) }); })).Set("touched", touched);
                    return true;
                case "memory": a.Set("looks", Remembered(Each(q, "steps"))); return true;
                case "lists": Lists(q, a); return true;
                default: return false;
            }
        }

        static string Number(long n) { return n.ToString(System.Globalization.CultureInfo.InvariantCulture); }

        static List<Dictionary<string, object>> Each(Dictionary<string, object> q, string key) { return ((List<object>)q[key]).ConvertAll<Dictionary<string, object>>(delegate(object o) { return (Dictionary<string, object>)o; }); }

        static List<object> Remembered(List<Dictionary<string, object>> steps)
        {
            QuarantineMemory memory = new QuarantineMemory();
            List<QuarantineMemory.Look> looks = new List<QuarantineMemory.Look>();
            List<object> told = new List<object>();
            foreach (Dictionary<string, object> step in steps)
            {
                Dictionary<string, object> s = step;
                if (s.ContainsKey("most")) memory = new QuarantineMemory((int)Json.Long(s, "most", 0));
                else if (s.ContainsKey("forget")) memory.Forget();
                else if (s.ContainsKey("only")) memory.Only(Texts(s, "only"));
                else if (s.ContainsKey("keep"))
                {
                    QuarantineMemory.Look l = looks[(int)Json.Long(s, "look", looks.Count - 1)];
                    List<QuarantineShown> things = s["things"] == null ? null : Texts(s, "things").ConvertAll<QuarantineShown>(delegate(string id) { return new QuarantineShown { Id = id }; });
                    memory.Keep(l, l.Places.Find(delegate(QuarantineMemory.Place p) { return p.Name == Json.Str(s, "keep"); }), long.Parse(Json.Str(s, "items") ?? "0"), things, Json.Bool(s, "done", false));
                }
                else
                {
                    bool asked = false;
                    QuarantineMemory.Look l = memory.See(Json.Str(s, "look"), Json.Str(s, "log"), 1000 + looks.Count, delegate(long from, Action<long, long> touched)
                    {
                        asked = true;
                        // Each look ends where the next one begins.
                        if (from < 1000 || from >= 1000 + looks.Count) throw new InvalidOperationException("od " + from);
                        if (s["touched"] == null) return null;
                        foreach (object o in (List<object>)s["touched"]) touched(long.Parse((string)((List<object>)o)[0]), long.Parse((string)((List<object>)o)[1]));
                        return 1000 + looks.Count;
                    }, delegate()
                    {
                        // The folder is listed after the log was read.
                        List<KeyValuePair<string, long>> there = new List<KeyValuePair<string, long>>();
                        foreach (Dictionary<string, object> p in Each(s, "places")) there.Add(new KeyValuePair<string, long>(Json.Str(p, "name"), long.Parse(Json.Str(p, "number"))));
                        return there;
                    });
                    looks.Add(l);
                    List<object> read = new List<object>(), due = new List<object>(), things = new List<object>();
                    foreach (QuarantineMemory.Place p in l.Places)
                    {
                        if (p.Things == null) read.Add(p.Name);
                        else foreach (QuarantineShown t in p.Things) things.Add(t.Id);
                        if (!p.Done) due.Add(p.Name);
                    }
                    if (!asked && things.Count > 0) throw new InvalidOperationException("dziennik zmian bez pytania");
                    told.Add(new JObj().Set("read", read).Set("due", due).Set("things", things));
                }
            }
            return told;
        }

        static void Lists(Dictionary<string, object> q, JObj a)
        {
            QuarantineListings remembered = new QuarantineListings((int)Json.Long(q, "most", QuarantineMemory.Most));
            List<QuarantineListing> lists = new List<QuarantineListing>();
            foreach (Dictionary<string, object> l in Each(q, "lists"))
            {
                List<QuarantineShown> all = Each(l, "items").ConvertAll<QuarantineShown>(delegate(Dictionary<string, object> i)
                {
                    return new QuarantineShown { Id = Json.Str(i, "id"), Path = Json.Str(i, "path"), Reason = Json.Str(i, "reason"), Folder = Json.Bool(i, "dir", false), Shared = Json.Bool(i, "shared", false), Partial = Json.Bool(i, "partial", false), Bytes = Json.Long(i, "bytes", 0), Files = Json.Long(i, "files", 0), MovedAt = Json.Long(i, "movedAt", 0), Ends = Json.Long(i, "ends", 0) };
                });
                QuarantineListing made = new QuarantineListing(all, new List<object>(), Json.Long(l, "now", 0));
                lists.Add(made);
                remembered.Add(made);
            }
            QuarantineListing last = lists[lists.Count - 1];
            a.Set("items", last.All.ConvertAll<object>(delegate(QuarantineShown t) { return t.ToJson(last.Now); })).Set("versions", lists.ConvertAll<object>(delegate(QuarantineListing l) { return l.Version; }))
                .Set("found", lists.ConvertAll<object>(delegate(QuarantineListing l) { return remembered.Of(l.Version) != null; }));
            if (lists.Count < 2) return;
            List<QuarantineShown> changed = new List<QuarantineShown>();
            List<string> gone = new List<string>();
            last.Since(lists[lists.Count - 2], changed, gone);
            a.Set("since", new JObj().Set("changed", changed.ConvertAll<object>(delegate(QuarantineShown t) { return t.ToJson(last.Now); })).Set("gone", gone.ConvertAll<object>(delegate(string g) { return g; })));
        }
    }
}
