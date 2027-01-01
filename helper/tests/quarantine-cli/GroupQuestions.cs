// The questions of tests/unit/quarantine-group.test.ts.
using System;
using System.Collections.Generic;
using System.Text;

namespace RegulatedSpace.QuarantineCli
{
    static partial class Program
    {
        /// <summary>false = it is no question about a group.</summary>
        static bool Group(string of, Dictionary<string, object> q, JObj a)
        {
            string id = Json.Str(q, "id");
            switch (of)
            {
                case "group.new": a.Set("id", QuarantineGroupId.New()); return true;
                case "group.id":
                    int n = (int)Json.Long(q, "n", 0);
                    a.Set("group", QuarantineGroupId.IsGroup(id)).Set("thing", QuarantineGroupId.Of(id, n)).Set("name", QuarantineGroupId.NameOf(n)).Set("of", QuarantineGroupId.GroupOf(id)).Set("number", QuarantineGroupId.NumberOf(id));
                    return true;
                case "group.named": a.Set("n", QuarantineGroupId.Named(Json.Str(q, "name"))); return true;
                case "ranges":
                    if (q.ContainsKey("write")) a.Set("text", QuarantineRanges.Write(Numbers(q, "write")));
                    else a.Set("n", QuarantineRanges.Read(Json.Str(q, "read"), (int)Json.Long(q, "most", 0)).ConvertAll<object>(delegate(int i) { return i; }));
                    return true;
                case "group.meta":
                    QuarantineGroupMeta m = QuarantineGroupMeta.Parse(Json.Str(q, "json"), id);
                    a.Set("json", m.ToJson()).Set("most", QuarantineGroupMeta.MostBytes).Set("things", m.Things.ConvertAll<object>(delegate(QuarantineThing t) { return m.Of(t).ToJson(); }));
                    foreach (QuarantineThing t in m.Things) if (m.Thing(t.N) != t) throw new FormatException("numer");
                    return true;
                case "group.copies":
                    Dictionary<string, object> files = Json.Obj(q, "files");
                    int read = 0;
                    string hash;
                    QuarantineGroupMeta it = QuarantineGroupMeta.Read(id, Json.Str(q, "sealed"), delegate(string name)
                    {
                        read++;
                        string text = Json.Str(files, name);
                        return text == null ? null : Encoding.UTF8.GetBytes(text);
                    }, out hash);
                    a.Set("json", it == null ? null : it.ToJson()).Set("hash", hash).Set("read", read);
                    return true;
                case "group.log": Written(q, a); return true;
                case "group.state": a.Set("state", QuarantineGroupLog.StateOf(Json.Bool(q, "item", false), Json.Str(q, "last"), Json.Bool(q, "known", false)).ToString()); return true;
                case "group.seal":
                    QuarantineGroupSeal seal = new QuarantineGroupSeal(id);
                    foreach (string line in Texts(q, "lines")) seal.Take(Json.ParseObject(line));
                    List<object> stamps = new List<object>(), doubt = new List<object>();
                    foreach (int i in Numbers(q, "ask"))
                    {
                        stamps.Add(seal.Of(i));
                        doubt.Add(seal.Doubted(i));
                    }
                    a.Set("meta", seal.Meta).Set("log", seal.Log).Set("stamps", stamps).Set("doubt", doubt);
                    return true;
                case "group.ticket":
                    QuarantineGroupTicket t2 = QuarantineGroupTicket.Parse(Json.Obj(q, "ticket"));
                    a.Set("ticket", t2.ToJson()).Set("things", new List<int>(t2.Things.Keys).ConvertAll<object>(delegate(int k)
                    {
                        QuarantineGroupCount c = t2.Things[k];
                        return new JObj().Set("n", k).Set("files", c.Files).Set("bytes", c.Bytes).Set("kept", c.Kept).Set("same", c.Same(t2.Things[(int)Json.Long(q, "as", 0)]));
                    }));
                    return true;
                default: return false;
            }
        }

        static List<int> Numbers(Dictionary<string, object> q, string key) { return Texts(q, key).ConvertAll<int>(int.Parse); }

        /// <summary>The file as the service writes it: every line over what lies at `End`. Then what the test does to it, and how it is read.</summary>
        static void Written(Dictionary<string, object> q, JObj a)
        {
            byte[] file = q.ContainsKey("bytes") ? Convert.FromBase64String(Json.Str(q, "bytes")) : QuarantineGroupLog.Begun();
            QuarantineGroupLog log = QuarantineGroupLog.Read(file);
            foreach (object o in (List<object>)q["steps"])
            {
                Dictionary<string, object> step = (Dictionary<string, object>)o, as_ = Json.Obj(step, "names"), was = Json.Obj(step, "was");
                Dictionary<int, object> names = new Dictionary<int, object>();
                if (as_ != null) foreach (KeyValuePair<string, object> one in as_) names[int.Parse(one.Key)] = one.Value;
                if (was != null)
                    foreach (KeyValuePair<string, object> one in was)
                    {
                        List<object> two = (List<object>)one.Value;
                        names[int.Parse(one.Key)] = new QuarantineSum((long)(double)two[0], (long)(double)two[1], 1);
                    }
                int at = log.End;
                byte[] line = log.Add(Json.Str(step, "what"), Json.Long(step, "at", 0), Numbers(step, "n"), names);
                if (file.Length < log.Length) Array.Resize(ref file, log.Length);
                line.CopyTo(file, at);
            }
            HashSet<int> lies = new HashSet<int>(Numbers(q, "lies"));
            if (Json.Bool(q, "anew", false)) file = log.Anew(lies.Contains, out log);
            // In the place of a file of this length.
            int within = (int)Json.Long(q, "within", 0);
            if (within > 0) file = log.Within(file, within);
            if (file == null)
            {
                a.Set("words", null);
                return;
            }
            int cut = (int)Json.Long(q, "cut", file.Length);
            for (int i = cut; i < file.Length; i++) file[i] = (byte)'\n';
            List<int> damage = Numbers(q, "damage");
            if (damage.Count > 0) file[damage[0]] = (byte)damage[1];
            QuarantineGroupLog again = QuarantineGroupLog.Read(file);
            JObj words = new JObj();
            foreach (int n in new SortedSet<int>(again.Told))
            {
                QuarantineGroupLog.Word w = again.Of(n);
                JObj word = new JObj().Set("what", w.What).Set("at", w.AtMs);
                if (w.Was != null) word.Set("was", new List<object> { w.Was.Files, w.Was.Bytes });
                words.Set(n.ToString(), w.Name == null ? word : word.Set("name", w.Name));
            }
            a.Set("words", words).Set("end", again.End).Set("length", file.Length).Set("bytes", Convert.ToBase64String(file));
        }
    }
}
