// One question per line of stdin (JSON), one answer per line: tests/unit/quarantine-rules.test.ts, quarantine-group.test.ts, quarantine-journal.test.ts and quarantine-record.test.ts.
using System;
using System.Collections.Generic;
using System.IO;

namespace RegulatedSpace.QuarantineCli
{
    static partial class Program
    {
        static int Main()
        {
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                Dictionary<string, object> q = Json.ParseObject(line);
                JObj a = new JObj();
                try { Answer(Json.Str(q, "of"), q, a); }
                catch (FormatException e) { a.Set("error", e.Message); }
                catch (BadRecord e) { a.Set("error", e.Message); }
                Console.WriteLine(Json.Write(a));
            }
            return 0;
        }

        static void Answer(string of, Dictionary<string, object> q, JObj a)
        {
            switch (of)
            {
                case "reason": a.Set("why", QuarantineRules.Reason(Json.Str(q, "path"), Json.Bool(q, "dir", false), Facts(Json.Obj(q, "facts")), Texts(q, "keep"))); break;
                case "system": a.Set("why", QuarantineRules.SystemReason(Json.Str(q, "path"), Facts(Json.Obj(q, "facts")))); break;
                case "own": a.Set("own", new OwnServer(Texts(q, "names"), Json.Str(q, "domain"), q.ContainsKey("addresses") ? Texts(q, "addresses").ConvertAll<byte[]>(OwnServer.Address) : null).Is(Json.Str(q, "share"))); break;
                case "guard": a.Set("why", Protected.Reason(Json.Str(q, "path"), "S-1-5-21-1")); break;
                case "inside": a.Set("why", QuarantineRules.InsideReason(Json.Str(q, "name"), Json.Bool(q, "dir", false), (uint)Json.Long(q, "attributes", 0), (uint)Json.Long(q, "tag", 0))); break;
                case "next": a.Set("name", QuarantineRules.NextName(Json.Str(q, "name"), Json.Bool(q, "dir", false), (int)Json.Long(q, "attempt", 0))); break;
                case "state": a.Set("state", QuarantineMeta.StateOf(Json.Bool(q, "item", false), Json.Bool(q, "meta", false), Json.Bool(q, "restoring", false), Json.Bool(q, "purging", false)).ToString()); break;
                case "summary": a.Set("text", QuarantineWords.Summary(Json.Long(q, "files", 0), Json.Long(q, "bytes", 0))); break;
                case "meta":
                    QuarantineMeta m = QuarantineMeta.Parse(Json.Str(q, "json"), Json.Str(q, "id"));
                    a.Set("json", m.ToJson()).Set("name", m.Name).Set("expired", Json.Long(q, "now", 0) >= m.Ends);
                    break;
                case "content":
                    List<long> numbers = new List<long>();
                    foreach (string s in Texts(q, "references")) numbers.Add(long.Parse(s));
                    byte[] b = QuarantineMeta.WriteContent(numbers);
                    Array.Resize(ref b, b.Length - (int)Json.Long(q, "cut", 0));
                    a.Set("count", QuarantineMeta.ReadContent(b).Count).Set("same", QuarantineMeta.ReadContent(b).SetEquals(numbers));
                    break;
                case "exit": Exit(a); break;
                case "beside":
                    try { a.Set("names", new DatabaseFiles().Of(Texts(q, "names"))); }
                    catch (Refusal e) { a.Set("code", e.Code); }
                    break;
                case "bare": a.Set("bare", QuarantineRules.Bare(Texts(q, "names"))); break;
                case "place": a.Set("place", QuarantineTexts.Place(Json.Str(q, "raw"), Facts(null))); break;
                case "vdf":
                    List<object> values = new List<object>();
                    foreach (string v in QuarantineTexts.Values(Json.Str(q, "text"), Json.Str(q, "key"))) values.Add(v);
                    a.Set("values", values);
                    break;
                case "consent":
                    string what = Json.Bool(q, "back", false) ? QuarantineWords.Back : QuarantineWords.Out;
                    List<string> asked = Texts(q, "paths");
                    List<string> fit = QuarantineWords.Fit(what, asked).ConvertAll<string>(delegate(int i) { return asked[i]; });
                    Said(a, QuarantineWords.Consent(what, Json.Long(q, "files", 0), Json.Long(q, "bytes", 0), fit));
                    a.Set("paths", fit.ConvertAll<object>(delegate(string p) { return p; }));
                    break;
                case "link":
                    byte[] link = Convert.FromBase64String(Json.Str(q, "bytes"));
                    a.Set("target", LinkTarget.Of(link, link.Length, Json.Str(q, "folder")));
                    break;
                case "programs":
                    List<object> programs = new List<object>();
                    foreach (string p in QuarantineTexts.Programs(Json.Str(q, "text"))) programs.Add(p);
                    a.Set("programs", programs);
                    break;
                case "through": a.Set("place", NetPlace.ThroughShare(Json.Str(q, "path"), Json.Str(q, "share"), Json.Str(q, "folder"))); break;
                case "net":
                    Dictionary<string, object> letters = Json.Obj(q, "letters");
                    NetPlace n = NetPlace.Of(Json.Str(q, "path"), delegate(string letter) { return Json.Str(letters, letter); });
                    a.Set("place", n == null ? null : new JObj().Set("share", n.Share).Set("address", n.Address).Set("root", n.Root).Set("rest", n.Rest).Set("path", n.Path).Set("unc", n.Unc).Set("exact", n.Exact));
                    break;
                case "netreason": NetReason(q, a); break;
                case "netabove": a.Set("why", NetRules.AboveReason(Texts(q, "names"))); break;
                case "netmeta":
                    NetMeta d = NetMeta.Parse(Json.Str(q, "json"));
                    a.Set("json", d.ToJson()).Set("name", d.Name).Set("expired", d.Expired(Json.Long(q, "now", 0)));
                    break;
                case "proof":
                    Dictionary<string, string> stamps = new Dictionary<string, string>();
                    foreach (string s in Texts(q, "stamps")) stamps[s.Split('|')[0]] = s.Split('|')[1];
                    a.Set("proof", NetMeta.Proof(stamps)).Set("valid", NetMeta.ValidProof(NetMeta.Proof(stamps)));
                    break;
                case "told": Told(new QuarantineTold(Texts(q, "lines")), Json.Str(q, "item"), q, a); break;
                case "cut": a.Set("text", new System.Text.UTF8Encoding(false).GetString(QuarantineCut.Half(new System.Text.UTF8Encoding(false).GetBytes(Json.Str(q, "text")), Json.Long(q, "now", 0)))); break;
                case "absent":
                    Refusal why = QuarantineTold.Absent(q["lines"] == null ? null : new QuarantineTold(Texts(q, "lines")), Json.Str(q, "item"), delegate(string path) { return Json.Bool(q, "others", false); });
                    a.Set("code", why.Code).Set("text", why.Message);
                    break;
                case "cleaned": a.Set("asked", CleanWords.Asked(Json.Str(q, "kind"), Texts(q, "letters"))).Set("text", CleanWords.Done(Json.Str(q, "kind"), Texts(q, "letters"), (int)Json.Long(q, "exit", 0))).Set("ok", CleanWords.Well((int)Json.Long(q, "exit", 0))); break;
                case "records": Records(Json.Str(q, "image"), Texts(q, "table"), Texts(q, "numbers"), a); break;
                default:
                    if (!Group(of, q, a) && !List(of, q, a)) throw new FormatException(of);
                    break;
            }
        }

        /// <summary>`share` and `root` = what lies in the shared folder and in the folder the letter stands for; no `share` = nobody may look there.</summary>
        static void NetReason(Dictionary<string, object> q, JObj a)
        {
            Dictionary<string, object> letters = Json.Obj(q, "letters");
            Func<string, NetPlace> place = delegate(string path) { return NetPlace.Of(path, delegate(string letter) { return Json.Str(letters, letter); }); };
            NetPlace p = place(Json.Str(q, "path"));
            List<string> share = Texts(q, "share"), root = Texts(q, "root");
            NetRules rules = new NetRules(p, q.ContainsKey("share") ? NetShape.Of(p.Share, share.Contains) : null, NetShape.Of(p.Address, root.Contains), "Test");
            foreach (string s in Texts(q, "programs")) rules.Program(place(s.Split('|')[0]), s.Split('|')[1]);
            foreach (string s in Texts(q, "services")) rules.Service(place(s.Split('|')[0]), s.Split('|')[1]);
            foreach (string s in Texts(q, "running")) rules.Running(place(s.Split('|')[0]), s.Split('|')[1]);
            foreach (string s in Texts(q, "synced")) rules.Synced(place(s));
            foreach (string s in Texts(q, "keep")) rules.Keep(place(s.Split('|')[0]), s.Split('|')[s.Split('|').Length - 1]);
            foreach (string s in Texts(q, "whole")) rules.Whole(place(s), s);
            a.Set("why", Json.Bool(q, "back", false) ? rules.SystemReason(p.Rest) : rules.Reason(p.Rest, Json.Bool(q, "dir", false)));
        }

        static object Sum(QuarantineSum s) { return s == null ? null : s.Whole(new JObj()).Set("nothing", s.Nothing).Set("onlyNames", s.OnlyNames); }

        static void Told(QuarantineTold told, string item, Dictionary<string, object> q, JObj a)
        {
            QuarantineSum first = QuarantineSum.From(Json.Obj(q, "first")), now = QuarantineSum.From(Json.Obj(q, "now")), gone;
            bool owes = told.Owes(item, first, now, out gone);
            a.Set("lies", told.Lies(item)).Set("ended", told.Ended(item)).Set("kept", told.Kept().Contains(item)).Set("path", told.PathOf(item)).Set("rest", Sum(told.Rest(item, first))).Set("owes", owes).Set("gone", Sum(gone));
            a.Set("short", told.Short).Set("settled", told.Settled(item, Json.Long(q, "movedAt", 0)));
        }

        static void Said(JObj a, string text) { a.Set("text", text).Set("valid", QuarantineWords.Valid(text)); }

        /// <summary>FILETIME in seconds since 1970, as the scan keeps it.</summary>
        static long Seconds(long time) { return (time - 116444736000000000L) / 10000000; }

        /// <summary>What the agent says for each exit code a program with rights can end with.</summary>
        static void Exit(JObj a)
        {
            List<object> all = new List<object>();
            foreach (Type t in new[] { typeof(ExitCode), typeof(QuarantineExit) })
                foreach (System.Reflection.FieldInfo f in t.GetFields(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Static))
                {
                    if (f.FieldType != typeof(int)) continue;
                    int code = (int)f.GetRawConstantValue();
                    all.Add(new JObj().Set("name", f.Name).Set("exit", code).Set("code", ExitCode.ProtocolCode(code)).Set("text", ExitCode.Text(code)));
                }
            a.Set("codes", all);
        }

        static List<string> Texts(Dictionary<string, object> q, string key)
        {
            List<string> all = new List<string>();
            object v;
            if (q != null && q.TryGetValue(key, out v) && v is List<object>) foreach (object o in (List<object>)v) all.Add((string)o);
            return all;
        }

        static void Named(Dictionary<string, object> q, string key, List<QuarantinePlace> into)
        {
            foreach (string s in Texts(q, key)) into.Add(new QuarantinePlace(s.Split('|')[0], s.Split('|')[1]));
        }

        static QuarantineFacts Facts(Dictionary<string, object> q)
        {
            QuarantineFacts f = new QuarantineFacts();
            f.Windows = "C:\\Windows";
            f.ProgramData = "C:\\ProgramData";
            f.Users = "C:\\Users";
            f.Profile = Json.Bool(q, "noProfile", false) ? null : "C:\\Users\\Test";
            f.ProgramFiles.Add("C:\\Program Files");
            f.ProgramFiles.Add("C:\\Program Files (x86)");
            f.OtherProfiles.Add("C:\\Users\\Obcy");
            f.OtherProfiles.Add("D:\\Profil trzeciego");
            f.Own.Add("C:\\Program Files\\RegulatedSpace");
            f.Own.Add("C:\\ProgramData\\RegulatedSpace");
            f.Synced.AddRange(Texts(q, "synced"));
            Named(q, "programs", f.Programs);
            Named(q, "services", f.Services);
            Named(q, "tasks", f.Tasks);
            Named(q, "scripts", f.Scripts);
            Named(q, "starts", f.Starts);
            Named(q, "running", f.Running);
            return f;
        }

        static void Records(string image, List<string> table, List<string> numbers, JObj a)
        {
            List<object> all = new List<object>();
            using (ImageRecords source = new ImageRecords(image, table))
            {
                RecordReader reader = new RecordReader(source);
                foreach (string n in numbers)
                {
                    RecordFacts f = reader.Read(long.Parse(n));
                    if (f == null) { all.Add(null); continue; }
                    List<object> names = new List<object>();
                    foreach (RecordName name in f.Names) names.Add(name.Parent + "|" + name.Name);
                    all.Add(new JObj().Set("record", f.Number).Set("seq", f.Sequence).Set("dir", f.Directory).Set("attributes", f.Attributes).Set("tag", f.Tag).Set("bytes", f.Bytes).Set("written", Seconds(f.Written)).Set("created", Seconds(f.Created)).Set("names", names));
                }
            }
            a.Set("records", all);
        }
    }

    /// <summary>The records of a small image of a disk, in place of the question to Windows.</summary>
    sealed class ImageRecords : IRecordSource, IDisposable
    {
        readonly FileStream file;
        readonly int recordBytes, clusterBytes;
        readonly long clusters;
        /// <summary>Pairs: the first cluster of a piece of the file table and its length.</summary>
        readonly List<long[]> table = new List<long[]>();

        public ImageRecords(string path, List<string> pieces)
        {
            file = File.OpenRead(path);
            byte[] boot = At(0, 512);
            int sector = BitConverter.ToUInt16(boot, 0x0b);
            clusterBytes = sector * (boot[0x0d] > 128 ? 1 << 256 - boot[0x0d] : boot[0x0d]);
            clusters = BitConverter.ToInt64(boot, 0x28) * sector / clusterBytes;
            sbyte r = (sbyte)boot[0x40];
            recordBytes = r > 0 ? r * clusterBytes : 1 << -r;
            foreach (string piece in pieces) table.Add(new[] { long.Parse(piece.Split('|')[0]), long.Parse(piece.Split('|')[1]) });
        }

        byte[] At(long offset, int count)
        {
            byte[] b = new byte[count];
            file.Position = offset;
            for (int at = 0, n; at < count; at += n) if ((n = file.Read(b, at, count - at)) == 0) throw new EndOfStreamException();
            return b;
        }

        public int ClusterBytes { get { return clusterBytes; } }
        public long Clusters { get { return clusters; } }
        public byte[] Read(long cluster, int count) { return At(cluster * clusterBytes, count * clusterBytes); }

        public byte[] Record(long number)
        {
            long offset = number * recordBytes;
            foreach (long[] piece in table)
            {
                if (offset < piece[1] * clusterBytes)
                {
                    byte[] b = At(piece[0] * clusterBytes + offset, recordBytes);
                    return (BitConverter.ToUInt16(b, 0x16) & 1) == 0 ? null : b;
                }
                offset -= piece[1] * clusterBytes;
            }
            return null;
        }

        public void Dispose() { file.Dispose(); }
    }
}
