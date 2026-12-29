// The pure parts of the service's „Co zamula”, asked line by line (JSON in, JSON out): tests/unit/slow-helper.test.ts.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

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
                case "process":
                    ProcessFacts f = new ProcessFacts();
                    f.Pid = Json.Long(q, "pid", 0);
                    f.Name = Json.Str(q, "name");
                    f.Program = Json.Str(q, "program");
                    f.Windows = Json.Str(q, "windows");
                    f.Session = (uint)Json.Long(q, "session", 0);
                    f.Ours = Json.Bool(q, "ours", false);
                    f.Critical = Json.Bool(q, "critical", false);
                    f.Shielded = Json.Bool(q, "shielded", false);
                    f.Allowed = Json.Bool(q, "allowed", false);
                    f.JudgedAgain = Json.Bool(q, "judgedAgain", false);
                    f.Network = Json.Bool(q, "network", false);
                    f.OfWindows = MakerOf(q, "unread").OfWindows;
                    f.Guard = Guarded.OfProcess(f.Program ?? f.Name, MakerOf(q, "unread"), Json.Str(q, "package"));
                    if (q.ContainsKey("services")) foreach (object x in (List<object>)q["services"]) f.Services.Add((string)x);
                    ProcessAnswer a = ProcessRules.Judge(f);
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
                default:
                    throw new FormatException("nieznane pytanie");
            }
        }

        static Maker MakerOf(Dictionary<string, object> q, string unread) { return Json.Bool(q, unread, false) ? Maker.Unread : new Maker(Json.Str(q, "publisher"), Json.Str(q, "version")); }

        static void Disk(JObj r, DiskReport d) { r.Set("health", d.Health).Set("celsius", d.Celsius).Set("detail", d.Detail); }
    }
}
