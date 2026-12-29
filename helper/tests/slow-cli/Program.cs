// The pure parts of the service's „Co zamula”, asked line by line (JSON in, JSON out): tests/unit/slow-helper.test.ts.
using System;
using System.Collections.Generic;
using System.Diagnostics.Eventing.Reader;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;

namespace RegulatedSpace.SlowCli
{
    static class Program
    {
        static void Main()
        {
            StreamReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            string line;
            while ((line = input.ReadLine()) != null)
            {
                JObj r = new JObj();
                try { Answer(Json.ParseObject(line), r); }
                catch (FormatException e) { r = new JObj().Set("error", e.Message); }
                output.WriteLine(Json.Write(r));
                output.Flush();
            }
        }

        static byte[] Hex(string s)
        {
            byte[] b = new byte[s.Length / 2];
            for (int i = 0; i < b.Length; i++) b[i] = byte.Parse(s.Substring(2 * i, 2), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture);
            return b;
        }

        static List<long[]> Rows(object v)
        {
            List<long[]> all = new List<long[]>();
            foreach (object row in (List<object>)v)
            {
                List<object> r = (List<object>)row;
                all.Add(new[] { Convert.ToInt64(r[0], CultureInfo.InvariantCulture), Convert.ToInt64(r[1], CultureInfo.InvariantCulture), r.Count > 2 ? Convert.ToInt64(r[2], CultureInfo.InvariantCulture) : 0 });
            }
            return all;
        }

        static void Answer(Dictionary<string, object> q, JObj r)
        {
            switch (Json.Str(q, "of"))
            {
                case "split":
                    List<object> files = (List<object>)q["files"];
                    string program, arguments;
                    bool found = CommandLine.Split(Json.Str(q, "command"), delegate(string s) { return files.Contains(s) ? s : files.Contains(s + ".exe") ? s + ".exe" : null; }, out program, out arguments);
                    r.Set("found", found).Set("program", program).Set("arguments", arguments).Set("named", CommandLine.Named(Json.Str(q, "command")));
                    break;
                case "link":
                    ShellLink link = ShellLink.Read(Hex(Json.Str(q, "hex")));
                    r.Set("link", link == null ? null : new JObj().Set("target", link.Target).Set("arguments", link.Arguments).Set("folder", link.Folder).Set("elevated", link.Elevated).Set("installer", link.Installer));
                    break;
                case "guard":
                    Guarded g = Guarded.Find(Json.Str(q, "service"), Json.Str(q, "program"), null, MakerOf(q, "unread"));
                    if (q.ContainsKey("and")) g = Guarded.Stricter(g, Guarded.Find(null, Json.Str(q, "and"), null, MakerOf(q, "unreadToo")));
                    r.Set("guard", g == null ? null : g.Id);
                    break;
                case "task":
                    r.Set("name", DelayTask.NameFor(Json.Str(q, "name"), "0123456789abcdef"));
                    r.Set("xml", DelayTask.Xml(Json.Bool(q, "shared", false) ? null : "S-1-5-21-1-2-3-1001", Json.Str(q, "name"), Json.Str(q, "program"), Json.Str(q, "arguments"), Json.Str(q, "folder"), 5));
                    break;
                case "off":
                    r.Set("xml", DelayTask.SwitchedOff(Json.Str(q, "xml")));
                    break;
                case "starts":
                    List<StartKind> kinds = new List<StartKind>();
                    foreach (long[] x in Rows(q["kinds"])) { StartKind k = new StartKind(); k.At = x[0]; k.Type = (int)x[1]; kinds.Add(k); }
                    List<StartTime> times = new List<StartTime>();
                    foreach (long[] x in Rows(q["times"])) { StartTime t = new StartTime(); t.At = x[0]; t.Ms = x[1]; t.MainMs = x[2]; times.Add(t); }
                    List<object> rows = new List<object>();
                    foreach (WindowsStart s in BootStarts.Join(kinds, times)) rows.Add(new JObj().Set("at", s.At).Set("ms", s.Ms).Set("mainMs", s.MainMs).Set("kind", s.Kind));
                    r.Set("rows", rows);
                    break;
                case "impact":
                    List<object> all = new List<object>();
                    foreach (ProgramStart p in StartupInfoFile.Read(StartupInfoFile.Decode(Hex(Json.Str(q, "hex"))))) all.Add(new JObj().Set("program", p.Program).Set("disk", p.DiskBytes).Set("cpu", p.CpuMicroseconds));
                    r.Set("rows", all);
                    break;
                case "nvme":
                    Disk(r, DiskReport.Nvme(Hex(Json.Str(q, "hex"))));
                    break;
                case "smart":
                    string data = Json.Str(q, "hex");
                    Disk(r, DiskReport.Smart(Json.Bool(q, "failing", false), data == null ? null : Hex(data)));
                    break;
                case "delay":
                    DelayEvent delay = DelayEvent.From(LogEvent.Read(Json.Str(q, "xml")), Accounts(q));
                    r.Set("row", delay == null ? null : new JObj().Set("at", delay.At).Set("phase", delay.Phase).Set("kind", delay.Kind).Set("name", delay.Name).Set("path", delay.Path).Set("totalMs", delay.TotalMs).Set("extraMs", delay.ExtraMs));
                    break;
                case "delays":
                    EventLogReader.Events.Clear();
                    foreach (object x in (List<object>)q["events"]) EventLogReader.Events.Add((string)x);
                    EventLogReader.Then = Json.Str(q, "then");
                    BootDelays.Fill(r, Accounts(q));
                    break;
                case "trouble":
                    r.Set("row", TroubleEvent.From(LogEvent.Read(Json.Str(q, "xml"))));
                    break;
                case "troubles":
                    Troubles(q, r);
                    break;
                case "card":
                    r.Set("row", CardLimits.Row("Karta", (ulong)Json.Long(q, "why", 0)));
                    break;
                case "named":
                    DiskReport named = new DiskReport();
                    named.Name(Json.Str(q, "hex") == null ? null : Hex(Json.Str(q, "hex")));
                    r.Set("key", named.Key).Set("serial", named.Serial);
                    break;
                case "firmware":
                    FirmwareFacts f = FirmwareFacts.Read(Hex(Json.Str(q, "hex")));
                    List<object> modules = new List<object>();
                    foreach (MemoryModule m in f.Modules) modules.Add(new JObj().Set("bytes", m.Bytes).Set("declared", m.Declared).Set("running", m.Running).Set("place", m.Place));
                    r.Set("modules", modules).Set("slots", f.Slots).Set("date", f.BiosDate).Set("version", f.BiosVersion);
                    break;
                case "process":
                    ProcessFacts facts = new ProcessFacts();
                    facts.Pid = Json.Long(q, "pid", 0);
                    facts.Name = Json.Str(q, "name");
                    facts.Program = Json.Str(q, "program");
                    facts.Windows = Json.Str(q, "windows");
                    facts.Session = (uint)Json.Long(q, "session", 0);
                    facts.Ours = Json.Bool(q, "ours", false);
                    facts.Critical = Json.Bool(q, "critical", false);
                    facts.Shielded = Json.Bool(q, "shielded", false);
                    facts.Allowed = Json.Bool(q, "allowed", false);
                    facts.JudgedAgain = Json.Bool(q, "judgedAgain", false);
                    facts.Network = Json.Bool(q, "network", false);
                    facts.OfWindows = MakerOf(q, "unread").OfWindows;
                    facts.Guard = Guarded.OfProcess(facts.Program ?? facts.Name, MakerOf(q, "unread"), Json.Str(q, "package"));
                    if (q.ContainsKey("services")) foreach (object x in (List<object>)q["services"]) facts.Services.Add((string)x);
                    ProcessAnswer a = ProcessRules.Judge(facts);
                    r.Set("endable", a.Endable).Set("why", a.Why).Set("askable", a.Askable).Set("code", a.Code);
                    break;
                case "names":
                    int gone = (int)Json.Long(q, "gone", 0);
                    r.Set("names", new List<object>(RegistryNames.Steady(delegate()
                    {
                        if (gone-- > 0) throw new IOException("No more data is available.", (int)Json.Long(q, "code", 259));
                        return new[] { "a", "b" };
                    })));
                    break;
                case "pipe":
                    FakeService.Ask(q, r);
                    break;
                case "follow":
                    Computer.Answer(q, r);
                    break;
                case "uri":
                    r.Set("path", FileUri.PathOf(Json.Str(q, "uri")));
                    break;
                case "browser":
                    BrowserPage page = BrowserPage.Find(Json.Str(q, "where"));
                    if (page == null) throw new FormatException("nieznana przeglądarka");
                    if (!BrowserPage.ValidProfile(Json.Str(q, "profile"))) throw new FormatException("nazwa profilu");
                    r.Set("program", page.Program).Set("address", page.Address).Set("arguments", page.Arguments(Json.Str(q, "home"), Json.Str(q, "profile")));
                    break;
                case "rates":
                    List<long> listed = ((List<object>)q["listed"]).ConvertAll<long>(delegate(object x) { return Convert.ToInt64(x, CultureInfo.InvariantCulture); });
                    r.Set("still", RefreshRates.Still(Json.Long(q, "now", 0), Json.Long(q, "meant", 0), Json.Long(q, "other", 0))).Set("of", RefreshRates.Of(listed, Json.Long(q, "meant", 0)));
                    break;
                case "hibernation":
                    if (q.ContainsKey("file")) r.Set("text", HibernationState.Text(Json.Bool(q, "file", false), (int)Json.Long(q, "type", 0), (int)Json.Long(q, "percent", 0)));
                    else r.Set("steps", HibernationState.Steps(Json.Str(q, "now"), Json.Str(q, "wanted")).ConvertAll<object>(delegate(string x) { return x; }));
                    break;
                default:
                    throw new FormatException("nieznane pytanie");
            }
        }

        static Maker MakerOf(Dictionary<string, object> q, string unread) { return Json.Bool(q, unread, false) ? Maker.Unread : new Maker(Json.Str(q, "publisher"), Json.Str(q, "version")); }

        static OtherAccounts Accounts(Dictionary<string, object> q)
        {
            List<string> others = new List<string>();
            if (q.ContainsKey("others")) foreach (object o in (List<object>)q["others"]) others.Add((string)o);
            return new OtherAccounts(Json.Str(q, "own"), Json.Str(q, "profiles") ?? "C:\\Users", others);
        }

        /// <summary>The logs of a made-up computer, the newest event first, asked with the very queries Windows gets.</summary>
        static void Troubles(Dictionary<string, object> q, JObj r)
        {
            List<KeyValuePair<string, XmlDocument>> events = new List<KeyValuePair<string, XmlDocument>>();
            foreach (object o in (List<object>)q["events"])
            {
                Dictionary<string, object> e = (Dictionary<string, object>)o;
                XmlDocument d = new XmlDocument();
                // XPath of Windows knows nothing of namespaces.
                d.LoadXml(Regex.Replace(Json.Str(e, "xml"), " xmlns='[^']*'", ""));
                events.Add(new KeyValuePair<string, XmlDocument>(Json.Str(e, "log"), d));
            }
            string fails = Json.Str(q, "fails"), slow = Json.Str(q, "slow");
            int broken = (int)Json.Long(q, "broken", 0);
            object oldest;
            q.TryGetValue("oldest", out oldest);
            TroubleList.Fill(r, delegate(string log, string query, int most, Action<LogEvent> take)
            {
                LogRead got = new LogRead();
                got.Broken = broken;
                broken = 0;
                got.Failed = fails != null && query.Contains(fails);
                got.All = slow == null || !query.Contains(slow);
                if (got.Failed) return got;
                // The time of a slow one ends after `after` events.
                int end = got.All ? most : (int)Json.Long(q, "after", 0);
                // The age of an event is the only thing plain XPath cannot ask for.
                string plain = Regex.Replace(query, "TimeCreated\\[[^\\]]*\\]", "true()");
                if (plain == query) throw new FormatException("pytanie bez terminu");
                int taken = 0;
                foreach (KeyValuePair<string, XmlDocument> e in events)
                {
                    if (e.Key != log || e.Value.SelectSingleNode(plain) == null) continue;
                    if (taken++ == end) { got.All = false; break; }
                    LogEvent read = LogEvent.Read(e.Value.OuterXml);
                    got.Oldest = read.At;
                    take(read);
                }
                return got;
            }, delegate(string log) { return oldest == null || !((Dictionary<string, object>)oldest).ContainsKey(log) ? null : (long?)Json.Long((Dictionary<string, object>)oldest, log, 0); }, Json.Long(q, "now", 0));
        }

        static void Disk(JObj r, DiskReport d) { r.Set("health", d.Health).Set("celsius", d.Celsius).Set("detail", d.Detail).Set("numbers", new JObj().Set("used", d.Used).Set("spare", d.Spare).Set("errors", d.Errors).Set("written", d.Written).Set("moved", d.Moved).Set("waiting", d.Waiting).Set("lost", d.Lost)); }
    }
}
