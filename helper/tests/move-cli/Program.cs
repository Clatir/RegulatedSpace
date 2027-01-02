// tests/ntfs/przenoszenie.test.ts: `random <seed> <count>` moves made-up trees while something goes wrong, `server` does it
// with a shared folder on one side or on both; `rules`, `net` and `journal` answer line by line.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using RegulatedSpace.Files;

namespace RegulatedSpace.MoveCli
{
    static class Program
    {
        static int Main(string[] args)
        {
            switch (args[0])
            {
                case "random": case "server": return new Trial { Threads = args.Length > 3 ? int.Parse(args[3]) : 1 }.Run(int.Parse(args[1]), int.Parse(args[2]), args[0] == "server");
                case "net": return Net();
                case "rules": return Rules();
                case "journal": return Journal(args[1]);
                case "crew": return Crew.Run(args[1], int.Parse(args[2]));
                case "together": return Crew.Together(args[1], int.Parse(args[2]));
                case "line": return Crew.Line(int.Parse(args[1]), int.Parse(args[2]));
                case "between": return Crew.Between(args[1].Contains("serwer"), args[1].Contains("ramię"));
                case "pace": return Crew.Pace(args[1], int.Parse(args[2]), int.Parse(args[3]));
                case "streams": return Streams(args[1] == "serwer", args[2] == "urywa", int.Parse(args[3]));
                case "again": return Again(args[1], int.Parse(args[2]));
                default: return 2;
            }
        }

        /// <summary>A file with so many named streams, whose list Windows gives whole, or a server cuts without a word at the room it has.</summary>
        static int Streams(bool server, bool cuts, int count)
        {
            List<byte[]> all = new List<byte[]>();
            for (int i = 0; i <= count; i++)
            {
                string name = i == 0 ? "::$DATA" : ":strumień " + i.ToString("000") + ":$DATA";
                byte[] one = new byte[(24 + name.Length * 2 + 7) / 8 * 8];
                BitConverter.GetBytes(one.Length).CopyTo(one, 0);
                BitConverter.GetBytes(name.Length * 2).CopyTo(one, 4);
                BitConverter.GetBytes((long)i * 10).CopyTo(one, 8);
                Encoding.Unicode.GetBytes(name).CopyTo(one, 24);
                all.Add(one);
            }
            List<DataFacts> found = MoveStreams.List(delegate(byte[] into)
            {
                int at = 0, last = 0;
                foreach (byte[] one in all)
                {
                    if (at + one.Length > into.Length)
                    {
                        if (!cuts) return 234;
                        break;
                    }
                    one.CopyTo(into, last = at);
                    at += one.Length;
                }
                BitConverter.GetBytes(0).CopyTo(into, last);
                return 0;
            }, server, 4096);
            Console.WriteLine(found.Count - 1 + " z " + count + ", lista " + all.Sum(o => o.Length) + " bajtów, ostatni „" + found.Last().Name + "” ma " + found.Last().Size);
            return 0;
        }

        /// <summary>
        /// A hundred files, one of which is written to so many times: just before the copying, in the middle of its own reading, after
        /// the copying, or in the last look. How it ended, how many times that file and the others were read, and what is left.
        /// </summary>
        static int Again(string when, int times)
        {
            World w = new World();
            Made top = new Made { Folder = true, Id = 1, Links = 1, Created = 5, Written = 6, Accessed = 7, Attributes = ItemFacts.Directory }, inside = new Made { Folder = true, Id = 2, Links = 1, Created = 5, Written = 6, Accessed = 7, Attributes = ItemFacts.Directory };
            top.Inside["b"] = inside;
            for (int i = 0; i < 100; i++) (i % 2 == 0 ? top : inside).Inside["plik " + i.ToString("00")] = new Made { Id = 10 + i, Links = 1, Created = 5, Written = 6, Accessed = 7, Attributes = ItemFacts.Archive, Data = { { "", new MadeData { Bytes = Enumerable.Repeat((byte)i, 1000).ToArray() } } } };
            Made file = inside.Inside["plik 51"];
            MadeTarget target = new MadeTarget(w);
            Mover mover = new Mover(new MadeSource(top, w), target, new PlainMemory(), new Listed { Name = "Cel", Folder = true, Attributes = top.Attributes }, "~temp", "Cel");
            int counted = 0;
            Action change = delegate
            {
                if (times-- <= 0) return;
                MadeData d = file.Data[""];
                d.Bytes = Enumerable.Repeat((byte)(200 + times), when == "krótszy" ? d.Bytes.Length / 2 : 1500).ToArray();
                w.Touch(file, true);
            };
            mover.At = delegate(string point) { if (point == when || (when == "zawsze" && point == "copied")) change(); };
            mover.Recount = delegate { counted++; if (when == "zawsze") change(); };
            // In the first reading of it, so what was to be read is not there any more.
            if (when == "krótszy") w.Each = delegate { if (w.Reading == file) change(); };
            string code = "przeniesione";
            try { mover.Run(); }
            catch (Refusal e) { code = e.Code + (e.Message.EndsWith("(Cel\\b\\plik 51)") ? " z nazwą" : " " + e.Message); }
            Made moved;
            bool same = target.Root.Inside.TryGetValue("Cel", out moved) && moved.Inside["b"].Inside["plik 51"].Data[""].Bytes.SequenceEqual(file.Data[""].Bytes) && moved.Written == 6 && moved.Inside["b"].Written == 6;
            long others = top.Inside.Values.Concat(inside.Inside.Values).Where(m => !m.Folder && m != file).Max(m => m.Data[""].Got);
            Console.WriteLine(code + ", taka sama: " + (same ? "tak" : "nie") + ", inne czytane razy " + others / 1000 + ", policzone od nowa " + counted + ", resztek " + target.Root.Inside.Keys.Count(k => k != "Cel"));
            return 0;
        }

        static int Rules()
        {
            MovePlaces p = new MovePlaces { Windows = "C:\\Windows", ProgramData = "C:\\ProgramData", Users = "C:\\Users", Profile = "C:\\Users\\Test" };
            p.ProgramFiles.Add("C:\\Program Files");
            p.ProgramFiles.Add("C:\\Program Files (x86)");
            p.Known.Add("C:\\Users\\Test\\Desktop");
            p.Known.Add("E:\\Moje\\Dokumenty");
            p.Synced.Add("C:\\Users\\Test\\OneDrive");
            p.Programs.Add(new MovePlace("E:\\Gry\\Tetris", "Tetris"));
            p.Programs.Add(new MovePlace("C:\\Users\\Test\\Desktop", "Niedbały"));
            p.Services.Add(new MovePlace("E:\\Serwer\\bin\\serwer.exe", "Serwer"));
            p.Running.Add(new MovePlace("E:\\Narzedzia\\edytor.exe", "edytor.exe"));
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string text = line.Substring(2), why = null;
                switch (line[0])
                {
                    case 'S': why = MoveRules.SourceReason(text, p); break;
                    case 'T': why = MoveRules.TargetReason(text, p); break;
                    case 'I': why = MoveRules.InsideReason(text == "POŁOWA" ? "a\ud83d" : text); break;
                    case 'P': why = MoveRules.CodeReason(text.Split('|').Select(n => new Listed { Name = n.TrimEnd('\\'), Folder = n.EndsWith("\\") })); break;
                    case 'N': why = MoveRules.NameReason(text); break;
                    case 'F': why = MoveRules.FileReason(text); break;
                    case 'C': why = MoveRules.CloudNote(text, false, false); break;
                    // „who may read the original|who may read what lands there”, „?” = not known.
                    case 'R': why = MoveRules.ReadersNote(Accounts(text.Split('|')[0]), Accounts(text.Split('|')[1]), "S-1-5-21-1-2-3-1001"); break;
                    case 'K': why = MoveRules.KindReason(Convert.ToUInt32(text.Split(' ')[0], 16), Convert.ToUInt32(text.Split(' ')[1], 16)); break;
                }
                Console.WriteLine(why ?? "ok");
            }
            return 0;
        }

        /// <summary>
        /// `S rest`, `W rest` (its disk has a Windows), `T rest`, `P rest`; `K path` = a folder of this account that lies on a
        /// server; `D root,…,thing|root,…,folder|f:t …`: folders as number/date, and the pairs the proof is seen through;
        /// `N what` = the notes about a server that leaves `what` out.
        /// </summary>
        static int Net()
        {
            MovePlaces p = new MovePlaces { Windows = "C:\\Windows", ProgramData = "C:\\ProgramData", Users = "C:\\Users", Profile = "C:\\Users\\Test" };
            p.Synced.Add("N:\\Chmura");
            p.Programs.Add(new MovePlace("N:\\Gry\\Tetris", "Tetris"));
            p.Programs.Add(new MovePlace("N:\\", "Niedbały"));
            Func<string, NetPlace> of = path => NetPlace.Of(path, l => l == "N" ? "\\\\serwer\\dane" : l == "M" ? "\\\\SERWER\\dane\\Filmy" : l == "I" ? "\\\\serwer\\inne" : l == "X" || l == "Y" ? "" : null);
            MovePlaces net = MoveNet.OnNetwork(p, new[] { "\\\\serwer\\dane\\Dokumenty", "C:\\Users\\Test\\Desktop" }, of);
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string text = line.Substring(2), why = null;
                switch (line[0])
                {
                    case 'S': why = MoveNet.SourceReason(text, false); break;
                    case 'W': why = MoveNet.SourceReason(text, true); break;
                    case 'T': why = MoveNet.TargetReason(text, true); break;
                    case 'P': why = MoveNet.PathReason(text); break;
                    case 'U': string[] two = text.Split('|'); why = MoveNet.OneShare(of(two[0]), of(two[1])) ? "jeden" : "dwa"; break;
                    case 'Z': why = MoveNet.DoubtReason(text.Contains("mówi"), text.Contains("offline"), text.Contains("smb"), text.Contains("cel"), "Windows pracuje na kopii."); break;
                    case 'K': why = MoveRules.SourceReason(of(text).Unc, net); break;
                    case 'R': why = MoveNet.RenameReason(int.Parse(text.Split('|')[0]), text.Split('|')[1]); break;
                    case 'G': why = string.Join(" ", text.Split(' ').Select(int.Parse).Select(n => n + (RegulatedSpace.Walk.FolderReader.Gone(n) ? "+" : "-") + (new DiskProblem(true, n, "").Lost ? "+" : "-"))); break;
                    case 'Y': why = string.Join(" ", text.Split(' ').Select(int.Parse).Select(n => n + ":" + RegulatedSpace.Walk.FolderReader.Reason(n))); break;
                    case 'B': why = MoveNet.NameReason("CON", int.Parse(text.Split('|')[0]), text.Split('|')[1]); break;
                    case 'D':
                        string[] w = text.Split('|');
                        string[] seen = w[2].Split(' ');
                        why = MoveNet.SameReason(Way(w[0]), Way(w[1]), (f, t) => seen.Contains(f + ":" + t));
                        break;
                    case 'N':
                        MoveLimits l = new MoveLimits { Remote = true, Unpacks = true };
                        foreach (string s in text.Split(' '))
                        {
                            if (s == "strumienie") l.Streams = false;
                            if (s == "daty") l.Written = 20000000;
                            if (s == "utworzenie") l.Created = MoveLimits.Own;
                            if (s == "otwarcie") l.Accessed = MoveLimits.Own;
                            if (s == "ukryty") l.Attributes &= ~ItemFacts.Hidden;
                            if (s == "ukryty-folder") l.OfFolders &= ~ItemFacts.Hidden;
                            if (s == "nazwy") l.Links = false;
                            if (s == "dziury") l.Sparse = false;
                            if (s == "litery") l.LetterCase = false;
                            if (s == "fat") l.Largest = uint.MaxValue;
                        }
                        why = string.Join(" | ", MoveNet.TargetNotes(l, (text.Contains("spakowany") ? ItemFacts.Compressed : 0) | (text.StartsWith("folder") ? ItemFacts.Directory : 0) | (text.Contains("rzadki") ? ItemFacts.Sparse : 0), !text.Contains("miejsce"), text.Contains("jeden")));
                        break;
                }
                Console.WriteLine(why ?? "ok");
            }
            return 0;
        }

        static List<ItemFacts> Way(string text) { return text.Split(',').Select(t => new ItemFacts { Folder = !t.EndsWith("f"), Reference = long.Parse(t.Split('/')[0]), Created = long.Parse(t.Split('/')[1].TrimEnd('f')) }).ToList(); }

        static List<string> Accounts(string text) { return text == "?" ? null : text.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).ToList(); }

        /// <summary>Lines on stdin are done to the journal in the file: begin X, created X n, gone X, tear n (cut n bytes), list.</summary>
        static int Journal(string file)
        {
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string[] w = line.Split(' ');
                if (w[0] == "tear") { using (FileStream f = File.Open(file, FileMode.Open)) f.SetLength(f.Length - int.Parse(w[1])); continue; }
                if (w[0] == "write") { File.AppendAllText(file, line.Substring(6)); continue; }
                // Opened again each time, as after a restart.
                using (MoveJournal j = new MoveJournal(new FileStream(file, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None), delegate { }))
                {
                    Func<Leftover> it = () => j.Left.Find(l => l.Move == new string(w[1][0], 32));
                    if (w[0] == "begin") j.Begin(new Leftover { Move = new string(w[1][0], 32), Folder = "D:\\Folder \"x\"", Volume = "abc", From = w.Length > 2 ? w[2] : null });
                    if (w[0] == "created") j.Created(it(), long.Parse(w[2]));
                    if (w[0] == "gone") j.Gone(it());
                    if (w[0] == "list") Console.WriteLine(string.Join(" ", j.Left.Select(l => l.Move[0] + ":" + l.Reference + ":" + l.Folder.Length + (l.From == null ? "" : ":" + l.From))) + "|" + new FileInfo(file).Length);
                }
            }
            return 0;
        }
    }

    sealed class Trial
    {
        Random random;
        /// <summary>So many ask the disks at once.</summary>
        public int Threads = 1;
        int trial;

        Mover Crew(World w, Mover m)
        {
            if (Threads == 1) return m;
            w.Begun = new HashSet<int>();
            w.Begin();
            m.Starting = w.Begin;
            m.Pace = delegate { return new MovePace(Threads, Threads); };
            // In every second trial only so much of files at once, which some of them are longer than.
            m.AtOnce = w.Together = trial % 2 == 0 ? long.MaxValue : 500;
            return m;
        }

        readonly SortedDictionary<string, int> seen = new SortedDictionary<string, int>();

        void Saw(string what) { int n; seen.TryGetValue(what, out n); seen[what] = n + 1; }

        public int Run(int seed, int count, bool server)
        {
            for (int i = 0; i < count; i++)
            {
                random = new Random(unchecked(seed * 1000003 + i));
                trial = i;
                string wrong;
                try { wrong = !server ? One() : i % 8 == 7 ? Shortcuts() : i % 80 == 4 ? Holes() : Distant(); }
                catch (Exception e) { wrong = "wyjątek: " + e; }
                if (wrong == null) continue;
                Console.WriteLine("ziarno " + seed + ", próba " + i + ": " + wrong);
                return 1;
            }
            foreach (KeyValuePair<string, int> s in seen) Console.WriteLine(s.Key + "=" + s.Value);
            return 0;
        }

        bool Chance(int of) { return random.Next(of) == 0; }
        byte[] Bytes(int n) { byte[] b = new byte[n]; random.NextBytes(b); return b; }

        MadeData Content()
        {
            MadeData d = new MadeData { Sparse = Chance(4), Compressed = Chance(5) };
            d.Bytes = Chance(5) ? new byte[0] : Bytes(random.Next(Chance(12) ? 20000 : 300));
            if (d.Sparse) for (int at = 0; at < d.Bytes.Length; at += 64) if (Chance(2)) Array.Clear(d.Bytes, at, Math.Min(64, d.Bytes.Length - at));
            return d;
        }

        Made Tree(World w, int depth, List<Made> files)
        {
            bool folder = depth == 0 ? !Chance(4) : depth < 4 && Chance(3);
            Made m = new Made { Folder = folder, Id = ++w.NextId, Links = 1, Created = random.Next(1, 900), Written = random.Next(1, 900), Accessed = random.Next(1, 900), Changed = random.Next(1, 900), Usn = random.Next(1, 900) };
            m.Attributes = (folder ? ItemFacts.Directory : 0) | (Chance(3) ? ItemFacts.ReadOnly : 0) | (Chance(4) ? ItemFacts.Hidden : 0) | (Chance(2) ? ItemFacts.Archive : 0);
            if (Chance(4)) m.Rights = Bytes(random.Next(1, 4));
            if (Chance(6)) m.Extra = Bytes(5);
            if (!folder) m.Data[""] = Content();
            for (int i = 0; Chance(3) && i < 3; i++) m.Data["strumień " + i] = Content();
            if (!folder) { files.Add(m); return m; }
            m.LetterCase = Chance(5);
            for (int i = random.Next(depth == 0 ? 6 : 4); i > 0; i--)
            {
                string name = "abcdefghij"[random.Next(10)] + (Chance(2) ? "x" : "");
                if (m.Inside.ContainsKey(name)) continue;
                if (files.Count > 0 && Chance(5)) { Made f = files[random.Next(files.Count)]; f.Links++; m.Inside[name] = f; }
                else m.Inside[name] = Tree(w, depth + 1, files);
            }
            return m;
        }

        /// <summary>Everything that has to be the same, in one text; `exact` also what only the original keeps.</summary>
        public static string Picture(Made m, bool exact)
        {
            StringBuilder sb = new StringBuilder();
            Dictionary<Made, int> numbers = new Dictionary<Made, int>();
            Draw(m, exact, "", sb, numbers);
            return sb.ToString();
        }

        static void Draw(Made m, bool exact, string path, StringBuilder sb, Dictionary<Made, int> numbers)
        {
            int same;
            if (numbers.TryGetValue(m, out same)) { sb.Append(path).Append(" = ").Append(same).Append('\n'); return; }
            numbers[m] = numbers.Count;
            sb.Append(path).Append(' ').Append(m.Folder).Append(' ').Append(m.Attributes).Append(' ').Append(m.Created).Append(' ').Append(m.Written).Append(' ').Append(m.Accessed).Append(' ').Append(m.LetterCase).Append(' ')
                .Append(m.Unfinished ? "niedokończone" : m.Rights == null ? "-" : Convert.ToBase64String(m.Rights)).Append(' ').Append(m.Extra == null ? "-" : Convert.ToBase64String(m.Extra));
            if (exact) sb.Append(' ').Append(m.Id).Append(' ').Append(m.Changed).Append(' ').Append(m.Usn).Append(' ').Append(m.Links);
            foreach (KeyValuePair<string, MadeData> d in m.Data) sb.Append(" [").Append(d.Key).Append(' ').Append(d.Value.Sparse).Append(' ').Append(d.Value.Compressed).Append(' ').Append(Convert.ToBase64String(d.Value.Bytes)).Append(']');
            sb.Append('\n');
            foreach (KeyValuePair<string, Made> c in m.Inside) Draw(c.Value, exact, path + "\\" + c.Key, sb, numbers);
        }

        public static List<Made> All(Made m, List<Made> into)
        {
            into.Add(m);
            foreach (Made c in m.Inside.Values) All(c, into);
            return into;
        }

        /// <summary>A file is written to, and a moment later, when it may be just being copied again, the new disk fails or somebody calls it off.</summary>
        void Disrupt(World w, Made top, bool fails, Action cancel)
        {
            List<Made> files = All(top, new List<Made>()).Where(m => !m.Folder && m != top && m.Links == 1).ToList();
            if (files.Count > 0)
            {
                Made m = files[random.Next(files.Count)];
                m.Data[""].Bytes = Bytes(random.Next(400));
                w.Touch(m, true);
            }
            int moment = w.Operations + random.Next(40 + 12 * All(top, new List<Made>()).Count);
            if (fails) w.FailAt = moment;
            else { w.ActAt = moment; w.Act = cancel; }
        }

        static bool Early(string changedAt) { return changedAt == "" || changedAt == "checked" || changedAt == "copied"; }

        /// <summary>One change somebody makes to the original while it is being moved.</summary>
        void Disturb(World w, Made top)
        {
            List<Made> all = All(top, new List<Made>());
            Made m = all[random.Next(all.Count)];
            int what = random.Next(5);
            if (what == 0 && m.Folder) { m.Inside["nowy"] = new Made { Id = ++w.NextId, Links = 1, Created = w.Now, Accessed = w.Now, Written = w.Now, Data = { { "", new MadeData { Bytes = Bytes(9) } } } }; w.Touch(m, true); return; }
            if (what == 1 && m.Folder && m.Inside.Count > 0) { string n = m.Inside.Keys.First(); Made gone = m.Inside[n]; m.Inside.Remove(n); gone.Links--; w.Touch(m, true); return; }
            if (what == 2 && !m.Folder) { m.Data[""].Bytes = Bytes(m.Data[""].Bytes.Length + random.Next(2)); w.Touch(m, true); return; }
            // Same length, same date, as some programs do on purpose; the journal of the disk still knows.
            if (what == 3 && !m.Folder && m.Data[""].Bytes.Length > 0) { m.Data[""].Bytes[0] ^= 1; m.Usn = ++w.Now; return; }
            m.Attributes ^= ItemFacts.Hidden;
            w.Touch(m, false);
        }

        string One()
        {
            World w = new World();
            List<Made> files = new List<Made>();
            Made top = Tree(w, 0, files);
            w.NextId = 5000;
            MadeTarget target = new MadeTarget(w);
            const string temporary = "~temp", name = "Cel";
            Made other = new Made { Id = 9, Links = 1 };
            target.Root.Inside["sąsiad"] = other;

            MadeSource source = new MadeSource(top, w);
            Mover mover = Crew(w, new Mover(source, target, new PlainMemory(), new Listed { Name = "Cel", Folder = top.Folder, Attributes = top.Attributes }, temporary, name));
            // How many operations a whole move of this tree has, from a trial run on another disk.
            World dry = new World { NextId = 5000 };
            new Mover(new MadeSource(top, dry), new MadeTarget(dry), new PlainMemory(), new Listed { Name = "Cel", Folder = top.Folder, Attributes = top.Attributes }, temporary, name).Run();
            int whole = dry.Operations, moment = random.Next(whole);

            string before = Picture(top, true), expected = Picture(top, false);
            string fault = new[] { "nic", "zabicie", "błąd dysku", "dysk zniknął", "brak miejsca", "zmiana oryginału", "uszkodzona kopia", "anulowanie", "zajęta nazwa", "otwarty plik", "obcy plik w kopii", "zmieniony plik w kopii", "ciasny dysk", "bez kompresji", "brak daty", "anulowanie przy opornym dysku", "kopia otwarta przez chwilę", "kopia otwarta", "plik maszyny", "zabrany oryginał", "oryginał bez odpowiedzi", "anulowanie tuż przed nazwą", "zmiana i błąd dysku", "zmiana i anulowanie" }[random.Next(24)];
            string at = "";
            // What of the copy is not this program's to remove, or cannot be removed.
            Made stays = null;
            bool cancel = false;
            string late = Chance(2) ? "copied" : "compared";
            mover.At = delegate(string point)
            {
                at = point;
                if (point == "ready" && fault == "anulowanie tuż przed nazwą") cancel = true;
                if (point == late && fault.StartsWith("zmiana i ")) Disrupt(w, top, fault == "zmiana i błąd dysku", delegate { cancel = true; });
                if (point != "copied") return;
                Made half = target.Root.Inside[temporary];
                if (fault == "uszkodzona kopia") Damage(half);
                if (fault == "obcy plik w kopii") stays = Intrude(half);
                if (fault == "zmieniony plik w kopii") stays = Rewrite(w, half);
            };
            // A copy may go only while its original is there; the change at this very moment is one nobody can see.
            string only = null;
            target.Removing = delegate(string path) { if (w.Operations - 1 != w.ActAt && !There(source, top, path)) only = only ?? path; };
            int pauses = 0;
            mover.Pause = delegate { pauses++; };
            string changedAt = null, counted = null;
            mover.Recount = delegate { counted = Picture(top, true); };
            mover.Cancelled = delegate { return cancel; };
            switch (fault)
            {
                case "zabicie": w.KillAt = moment; break;
                case "błąd dysku": w.FailAt = moment; break;
                case "dysk zniknął": w.FailAt = moment; w.FailRemoving = true; w.FailWith = 433; break;
                case "brak miejsca": w.FailAt = moment; w.FailWith = 112; break;
                case "zmiana oryginału": w.ActAt = moment; w.Act = delegate { changedAt = at; Disturb(w, top); }; break;
                case "zabrany oryginał": w.ActAt = moment; w.Act = delegate { changedAt = at; source.Taken = true; w.Touch(top, false); }; break;
                case "oryginał bez odpowiedzi": w.ActAt = moment; w.Act = delegate { cancel = true; source.Silent = true; }; break;
                case "anulowanie": w.ActAt = moment; w.Act = delegate { cancel = true; }; break;
                case "anulowanie przy opornym dysku": w.ActAt = moment; w.Act = delegate { cancel = true; Made half; if (target.Root.Inside.TryGetValue(temporary, out half)) { List<Made> made = All(half, new List<Made>()); stays = made[random.Next(made.Count)]; stays.Stuck = true; } }; break;
                case "brak daty": List<Made> dated = All(top, new List<Made>()); Made bare = dated[random.Next(dated.Count)]; if (Chance(2)) bare.Written = 0; else bare.Created = 0; before = Picture(top, true); break;
                case "kopia otwarta przez chwilę": target.Busy = 1 + random.Next(200); break;
                case "kopia otwarta": target.Busy = int.MaxValue; break;
                case "plik maszyny":
                    List<Made> places = All(top, new List<Made>()).Where(m => m.Folder).ToList();
                    if (places.Count > 0) places[random.Next(places.Count)].Inside["dysk.vhdx"] = new Made { Id = ++w.NextId, Links = 1, Created = 5, Accessed = 5, Written = 5, Data = { { "", new MadeData() } } };
                    w.NextId = 5000;
                    before = Picture(top, true);
                    expected = Picture(top, false);
                    break;
                case "ciasny dysk": target.FreeBytes = 100L << 20; break;
                case "bez kompresji": target.Compresses = false; break;
                case "zajęta nazwa": w.ActAt = moment; w.Act = delegate { if (!target.Root.Inside.ContainsKey(name)) target.Root.Inside[name] = new Made { Id = 77, Links = 1 }; }; break;
                case "otwarty plik": List<Made> any = All(top, new List<Made>()).Where(m => !m.Folder).ToList(); if (any.Count > 0) any[random.Next(any.Count)].OpenElsewhere = true; break;
            }

            string code = "przeniesione", said = "";
            MoveResult result = null;
            try { result = mover.Run(); }
            catch (Refusal e) { code = e.Code; said = e.Message; if (e.Message.Contains("  ") || !e.Message.TrimEnd(')').EndsWith(".") && !e.Message.EndsWith(")")) return "zdanie: " + e.Message; }
            catch (MoveCancelled) { code = "anulowane"; }
            catch (Killed) { code = "zabite"; }
            Saw(fault + " → " + code);

            if (only != null) return fault + ": skasowana jedyna kopia „" + only + "” (" + code + ")";
            bool changed = fault == "zmiana oryginału" || fault == "zabrany oryginał" || fault.StartsWith("zmiana i ");
            if (!changed && Picture(top, true) != before) return fault + ": oryginał się zmienił";
            Made moved, left;
            target.Root.Inside.TryGetValue(name, out moved);
            target.Root.Inside.TryGetValue(temporary, out left);
            if (moved != null && moved.Id == 77) moved = null;

            if (code == "przeniesione")
            {
                if (moved == null || left != null) return fault + ": nie ma kopii pod nową nazwą";
                if (w.Unsaved) return fault + ": kopia nie jest cała na dysku";
                // One that grew meanwhile could not be reckoned with.
                if (w.Crowded && !changed) return fault + ": za dużo naraz";
                if (Picture(top, true) != before)
                {
                    // Whatever comes before the last look is in the copy; in the middle of it, or in neither, and after it nobody can see it.
                    if (fault.StartsWith("zmiana i ")) changedAt = "copied";
                    if (Early(changedAt) || counted != null) expected = Picture(top, false);
                    if (counted == null ? changedAt == "checked" || changedAt == "copied" : counted != Picture(top, true)) return "zmiana w chwili „" + changedAt + "”: liczby sprzed niej";
                }
                if (Picture(moved, false) != expected) return fault + ": kopia różni się\n" + expected + "---\n" + Picture(moved, false);
                if (changedAt == null && (result.Reference != top.Id || result.Files != All(top, new List<Made>()).Where(m => !m.Folder).Distinct().Count())) return "liczby w wyniku";
                if (fault == "bez kompresji" && All(moved, new List<Made>()).Any(m => m.Data.Values.Any(d => d.Compressed))) return "skompresowany plik na dysku bez kompresji";
                if (fault == "uszkodzona kopia" && damaged) return "uszkodzenie niewykryte";
                if (fault == "plik maszyny" && top.Folder) return "przeniesiony dysk maszyny";
                if (fault == "obcy plik w kopii" && top.Folder) return "obcy plik niewykryty";
                if (fault == "anulowanie tuż przed nazwą") return "kopia dostała nazwę mimo anulowania";
                return mover.Left != null ? "wynik i resztka naraz" : null;
            }
            if ((fault == "ciasny dysk" || fault == "bez kompresji" || fault == "brak daty" || fault == "plik maszyny") && w.NextId != 5000) return "odmowa dopiero po zapisie";
            if (fault == "nic") return "odmowa bez powodu: " + code;
            if (fault == "plik maszyny" && !said.EndsWith("\\dysk.vhdx)")) return "nie wiadomo, o który plik chodzi: " + said;
            if (code == "zabite")
            {
                // The name is given last, so whatever has it is whole; the mark of a file as archived may still be missing.
                if (moved != null && Picture(moved, false).Replace(" 32 ", " 0 ").Length == 0) return "pusto";
                if (moved != null && !SameButTop(moved, top)) return "po zabiciu pod nową nazwą jest coś innego niż oryginał";
                return target.Root.Inside["sąsiad"] == other ? null : "zniknął cudzy plik";
            }
            else if (fault == "kopia otwarta")
            {
                // An hour of work is not thrown away because somebody looks at it.
                if (left == null || Picture(left, false) != expected || mover.Left != temporary || !mover.Ready) return "gotowa kopia przepadła";
                return pauses * Mover.PauseMs >= 60000 ? null : "czekanie krótsze niż minuta";
            }
            else if (stays != null)
            {
                // Only that one thing and the folders on the way to it.
                if (left == null || !All(left, new List<Made>()).Contains(stays)) return fault + ": zniknęło to, co miało zostać (" + code + ")";
                if (All(left, new List<Made>()).Any(m => !All(m, new List<Made>()).Contains(stays))) return fault + ": zostało coś jeszcze\n" + Picture(left, false);
                return At(target.Root, mover.Left) == stays ? null : fault + ": zła ścieżka „" + mover.Left + "”";
            }
            else if (fault == "dysk zniknął")
            {
                if ((left != null || moved != null) != (mover.Left != null)) return "resztka bez wiadomości o niej";
                return null;
            }
            else if (changed && left != null)
            {
                // Only what has no original any more, and the folders on the way to it.
                foreach (string path in Ends(left, temporary)) if (There(source, top, path)) return fault + ": została resztka kopii „" + path + "”";
                return At(target.Root, mover.Left) != null && !There(source, top, mover.Left) && mover.Left == temporary + mover.Missing && !mover.Unsure ? null : fault + ": zła ścieżka „" + mover.Left + "”";
            }
            else if (fault == "oryginał bez odpowiedzi" && left != null) return mover.Unsure && mover.Missing == null && mover.Left == temporary ? null : fault + ": zła ścieżka „" + mover.Left + "”";
            else if (mover.Missing != null || mover.Unsure) return fault + ": oryginał uznany za brakujący";
            else if (moved != null || left != null || mover.Left != null) return fault + ": została resztka kopii (" + code + ")";
            if (target.Root.Inside.ContainsKey(temporary)) return "resztka po sprzątaniu";
            return target.Root.Inside["sąsiad"] == other ? null : "zniknął cudzy plik";
        }

        // ------------------------------------------------------------ a server on one side or on both

        MoveLimits Server()
        {
            MoveLimits l = new MoveLimits { Remote = true, Unpacks = true, Rights = false, LetterCase = false };
            l.Streams = Chance(2);
            l.Extra = Chance(2);
            l.Links = Chance(2);
            l.Sparse = Chance(2);
            l.HidesDots = Chance(3);
            const uint never = ItemFacts.Compressed | ItemFacts.Sparse;
            l.Attributes = ItemFacts.Kept & ~never & ~(Chance(2) ? ItemFacts.Hidden : 0) & ~(Chance(2) ? ItemFacts.Archive : 0);
            l.OfFolders = ItemFacts.Kept & ~never & ~(Chance(2) ? ItemFacts.ReadOnly : 0);
            l.Created = Step();
            l.Written = Step();
            l.Accessed = Step();
            return l;
        }

        long Step() { return new[] { 0, 7, MoveLimits.Own }[random.Next(3)]; }

        string Distant()
        {
            World w = new World();
            List<Made> files = new List<Made>();
            Made top = Tree(w, 0, files);
            w.NextId = 5000;
            bool remote = Chance(2);
            List<Made> all = All(top, new List<Made>()).Distinct().ToList();
            foreach (Made m in all)
            {
                // What a real disk of the source gives: no rights from a server, and most streams are only the mark of a download.
                if (remote) m.Rights = null;
                if (m.Data.ContainsKey("strumień 0") && Chance(2)) { m.Data["Zone.Identifier"] = m.Data["strumień 0"]; m.Data.Remove("strumień 0"); }
                if (Chance(2)) foreach (string n in m.Data.Keys.Where(k => k != "" && k != "Zone.Identifier").ToList()) m.Data.Remove(n);
                if (Chance(2)) m.Extra = null;
                if (m.Folder && Chance(4)) { Made dot = new Made { Id = ++w.NextId, Links = 1, Created = 50, Written = 60, Accessed = 70, Data = { { "", Content() } } }; m.Inside[".ukryty"] = dot; }
            }
            w.NextId = 5000;
            all = All(top, new List<Made>()).Distinct().ToList();
            MoveLimits l = !remote || Chance(2) ? Server() : new MoveLimits();
            const string temporary = "~temp", name = "Cel";
            Func<World, MadeTarget> disk = v => new MadeTarget(v, l) { Compresses = !l.Remote };
            Func<World, IMoveTarget, Mover> make = (v, t) => new Mover(new MadeSource(top, v) { Remote = remote }, t, new PlainMemory(), new Listed { Name = "Cel", Folder = top.Folder, Attributes = top.Attributes }, temporary, name);

            bool stream = !l.Streams && all.Any(m => m.Data.Any(d => d.Key != "" && d.Key != "Zone.Identifier" && d.Value.Bytes.Length > 0)), extra = !l.Extra && all.Any(m => m.Extra != null);
            string fault = new[] { "nic", "zerwane", "zerwane źródło", "cisza przy nazwie", "cisza przy tworzeniu", "przerwane w ciszy", "zła nazwa", "to samo miejsce", "dwie wielkości liter", "fałszywa druga nazwa",
                "uszkodzona kopia", "zmiana oryginału", "obcy plik w kopii", "zmyślone dziury", "kopia tylko tutaj", "stara kopia oryginału", "za długi plik", "za długi plik bez zapowiedzi", "serwer zmienia numery", "nowy numer na dokładnym dysku" }[random.Next(20)];
            // A tree the server cannot take is a trial of that alone.
            if (stream || extra) fault = stream ? "strumienie" : "atrybuty rozszerzone";
            World dry = new World { NextId = 5000 };
            int whole = 0;
            if (!stream && !extra) { make(dry, disk(dry)).Run(); whole = dry.Operations; }
            int moment = whole == 0 ? 0 : random.Next(whole);

            MadeTarget target = disk(w);
            MadeSource source = new MadeSource(top, w) { Remote = remote };
            Mover mover = Crew(w, new Mover(source, target, new PlainMemory(), new Listed { Name = "Cel", Folder = top.Folder, Attributes = top.Attributes }, temporary, name));
            bool cancel = false, twins = false;
            mover.Cancelled = delegate { return cancel; };
            mover.Pause = delegate { };
            List<Made> folders = all.Where(m => m.Folder).ToList();
            Made wanted = folders.Count == 0 ? null : folders[random.Next(folders.Count)], stays = null;
            string at = "", changedAt = null, only = null, counted = null;
            mover.Recount = delegate { counted = Picture(top, true); };
            damaged = false;
            mover.At = delegate(string point)
            {
                at = point;
                // The original has been read for the last time.
                if (point == "ready" && w.Operations < w.AsideFromAt) w.AsideFromAt = -1;
                if (point != "copied") return;
                Made half = target.Root.Inside[temporary];
                if (fault == "uszkodzona kopia") Damage(half);
                if (fault == "obcy plik w kopii") stays = Intrude(half);
            };
            // Only the copy whose original is still there may go.
            target.Removing = delegate(string path) { if (w.Operations - 1 != w.ActAt && !There(source, top, path)) only = only ?? path; };
            switch (fault)
            {
                case "zerwane": w.FailAt = moment; w.FailWith = 59; w.FailRemoving = true; break;
                case "zerwane źródło": w.GoneAt = moment; break;
                case "przerwane w ciszy": w.ActAt = moment; w.Act = delegate { cancel = true; }; w.FailAt = moment; w.FailWith = 1460; w.FailRemoving = true; break;
                case "cisza przy nazwie": if (l.Remote) { target.NamesInSilence = Chance(2); target.StaysSilent = Chance(2); } break;
                case "cisza przy tworzeniu": if (l.Remote) target.MakesInSilence = Chance(2); break;
                case "zmiana oryginału": w.ActAt = moment; w.Act = delegate { changedAt = at; Disturb(w, top); }; break;
                case "zmyślone dziury": w.FalseHoles = remote; foreach (Made m in all) foreach (MadeData d in m.Data.Values) d.Sparse = true; break;
                // Such a disk knows no second names.
                case "serwer zmienia numery": case "nowy numer na dokładnym dysku":
                    w.Renumbers = remote && all.All(m => m.Links == 1);
                    if (fault == "serwer zmienia numery") Round(all);
                    break;
                case "kopia tylko tutaj": if (l.Remote) w.AsideAt = random.Next(2) == 0 ? 0 : moment; break;
                case "stara kopia oryginału": if (remote) w.AsideFromAt = random.Next(2) == 0 ? 0 : moment; break;
                case "za długi plik": case "za długi plik bez zapowiedzi": if (l.Remote) { target.Longest = 60; target.TellsLongest = fault == "za długi plik"; } break;
                case "zła nazwa": target.Refused = wanted != null && wanted.Inside.Count > 0 ? wanted.Inside.Keys.First() : name; break;
                case "to samo miejsce": mover.Itself = (item, facts, inside) => wanted != null && facts.Reference == wanted.Id; break;
                case "dwie wielkości liter": if (wanted != null) { wanted.LetterCase = !remote; foreach (string n in new[] { "ab", "AB" }) wanted.Inside[n] = new Made { Id = ++w.NextId, Links = 1, Created = 50, Written = 60, Accessed = 70, Data = { { "", Content() } } }; w.NextId = 5000; } break;
                case "fałszywa druga nazwa":
                    // Two files, one number: some servers make their numbers up.
                    if (wanted == null || !remote) break;
                    twins = true;
                    foreach (string n in new[] { "bliźniak 1", "bliźniak 2" }) wanted.Inside[n] = new Made { Id = 4000, Links = 2, Created = 50, Written = 60, Accessed = 70, Data = { { "", new MadeData { Bytes = Bytes(100) } } } };
                    break;
            }
            string before = Picture(top, true), code = "przeniesione", said = "";
            MoveResult result = null;
            try { result = mover.Run(); }
            catch (Refusal e) { code = e.Code; said = e.Message; if (e.Message.Contains("  ")) return "zdanie: " + e.Message; }
            catch (MoveCancelled) { code = "anulowane"; }
            Saw(fault + " → " + code);

            Func<string, string> bad = what => fault + " (" + code + ", " + said + "): " + what;
            if (only != null) return bad("skasowana jedyna kopia „" + only + "”");
            bool changed = Picture(top, true) != before;
            if (changed && fault != "zmiana oryginału") return bad("oryginał się zmienił");
            Made moved, left;
            target.Root.Inside.TryGetValue(name, out moved);
            target.Root.Inside.TryGetValue(temporary, out left);
            if (code == "odmowa" && w.NextId != 5000 && fault != "kopia tylko tutaj" && fault != "stara kopia oryginału") return bad("odmowa dopiero po zapisie");
            if (changed && code == "przeniesione" && (counted == null ? changedAt == "checked" || changedAt == "copied" : counted != Picture(top, true))) return bad("zmiana w chwili „" + changedAt + "”: liczby sprzed niej");
            // Whatever comes before the last look is in the copy; after it nobody can see it.
            if (moved != null && (!changed || changedAt == "" || (code == "przeniesione" && (Early(changedAt) || counted != null))))
            {
                // The new name marks a file as not archived, and a silence right after it leaves the mark there.
                uint kept = l.Attributes;
                if (code != "przeniesione") l.Attributes &= ~ItemFacts.Archive;
                string differs = Differs(top, moved, name, l, new Dictionary<Made, Made>());
                l.Attributes = kept;
                if (differs != null) return bad("pod nową nazwą: " + differs);
            }
            if (code == "przeniesione")
            {
                if (w.Unsaved) return bad("kopia nie jest cała na dysku");
                if (w.Crowded && !changed) return bad("za dużo naraz");
                if (moved == null || left != null || mover.Left != null) return bad("nie ma kopii pod nową nazwą");
                if (remote && result.Reference != 0) return bad("numer z serwera podany jako dowód");
                // The space comes back when every name of a file goes with it, whatever the copy could keep of them.
                bool elsewhere = Names(top).GroupBy(m => m.Id).Any(g => g.First().Links > g.Count());
                if (result.Shared != elsewhere) return bad("inne nazwy plików: " + result.Shared);
                Saw(l.Links ? "drugie nazwy" : "drugie nazwy jako osobne pliki");
            }
            // Whatever stayed, the user is told where it is.
            else if (stays == null && fault != "zmiana oryginału" && (moved ?? left) != null && mover.Left != (moved != null && mover.OrNamed != name ? name : temporary)) return bad("zła ścieżka „" + mover.Left + "”");
            switch (fault)
            {
                case "nic": return code == "przeniesione" ? null : bad("bez powodu");
                case "uszkodzona kopia": return code == (damaged ? "blad" : "przeniesione") ? null : bad("uszkodzenie niewykryte");
                case "zmyślone dziury": case "serwer zmienia numery": return code == "przeniesione" ? null : bad("bez powodu");
                case "nowy numer na dokładnym dysku": return code == (w.Renumbers ? "zmienione" : "przeniesione") ? null : bad("inny plik wzięty za oryginał");
                case "obcy plik w kopii":
                    if (stays == null) return null;
                    if (code == "przeniesione") return bad("obcy plik niewykryty");
                    if (left == null || !All(left, new List<Made>()).Contains(stays)) return bad("zniknęło to, co cudze");
                    return At(target.Root, mover.Left) == stays ? null : bad("zła ścieżka „" + mover.Left + "”");
                case "zmiana oryginału":
                    if (left == null) return null;
                    return !There(source, top, mover.Left) && mover.Left == temporary + mover.Missing && !mover.Unsure ? null : bad("zła ścieżka „" + mover.Left + "”");
                case "kopia tylko tutaj":
                    if (!l.Remote) return null;
                    if (code == "przeniesione") return bad("nikt nie zauważył, że kopia nie trafia na serwer");
                    if (code != "odmowa") return bad("inny powód");
                    // What is removed now is removed only here.
                    if (w.AsideAt == 0 && w.NextId != 5000) return bad("odmowa dopiero po zapisie");
                    return w.NextId == 5000 || mover.Left != null ? null : bad("resztka bez wiadomości o niej");
                case "stara kopia oryginału":
                    if (w.AsideFromAt < 0) return code == "przeniesione" ? null : bad("bez powodu");
                    if (code == "przeniesione") return bad("nikt nie zauważył, że oryginał jest ze starej kopii");
                    return left == null || mover.Unsure ? null : bad("nie mówi, że nie wie o oryginale");
                case "za długi plik": case "za długi plik bez zapowiedzi":
                    if (!l.Remote || all.All(m => m.Data.Where(d => l.Streams || d.Key == "").All(d => d.Value.Bytes.Length <= target.Longest))) return code == "przeniesione" ? null : bad("bez powodu");
                    if (code == "przeniesione") return bad("za długi plik przyjęty");
                    if (target.TellsLongest) return code == "odmowa" ? null : bad("dopiero przy kopiowaniu");
                    return code == "blad" && (said.Contains("choć podaje") || said.Contains("(strumień")) ? left == null ? null : bad("resztka") : bad("zdanie nie mówi, że miejsca jest dość");
                case "strumienie": case "atrybuty rozszerzone": return code == "odmowa" ? null : bad("treść zginęłaby bez słowa");
                case "zła nazwa": return code == "odmowa" ? null : bad("nazwa nie do przyjęcia");
                case "to samo miejsce": return code == "odmowa" || wanted == null ? null : bad("kopia w samej sobie");
                case "dwie wielkości liter": return code == "odmowa" || wanted == null || (!l.Remote && !remote) ? null : bad("dwie nazwy w jedną");
                case "fałszywa druga nazwa": return !twins || code == (l.Links ? "blad" : "przeniesione") ? null : bad("dwa pliki wzięte za jeden");
                case "cisza przy nazwie":
                    if (!l.Remote) return null;
                    if (code != "blad" || !mover.Ready || (moved ?? left) == null) return bad("gotowa kopia przepadła");
                    if (left != null) { string differs = Differs(top, left, temporary, l, new Dictionary<Made, Made>()); if (differs != null) return bad(differs); }
                    return (mover.OrNamed != null) == target.StaysSilent ? null : bad("nazwa: " + mover.OrNamed);
                case "cisza przy tworzeniu": return !l.Remote || (code == "blad" && mover.Perhaps && mover.Left == temporary) ? null : bad("nie mówi, że kopia mogła powstać");
                case "zerwane źródło": return code == "przeniesione" || (moved ?? left) == null || mover.Unsure ? null : bad("nie mówi, że nie wie o oryginale");
                case "przerwane w ciszy": return code == "anulowane" || code == "przeniesione" ? null : bad("miało być przerwane");
            }
            return null;
        }

        /// <summary>As a disk without numbers of files keeps them (exFAT).</summary>
        static void Round(List<Made> all) { foreach (Made m in all) { m.Created *= 100000; m.Written *= 100000; m.Changed *= 100000; } }

        /// <summary>A long file with little in it comes from a server: the copy may take no more room than what is really there.</summary>
        string Holes()
        {
            const int unit = 65536;
            World w = new World();
            Made top = new Made { Id = ++w.NextId, Links = 1, Created = 5, Written = 6, Accessed = 7, Changed = 8, Data = { { "", new MadeData { Sparse = true, Bytes = new byte[random.Next(1, 10 << 20)] } } } };
            byte[] bytes = top.Data[""].Bytes;
            HashSet<int> full = new HashSet<int>();
            for (int i = random.Next(6); i > 0; i--)
            {
                int at = random.Next(bytes.Length);
                bytes[at] = 1;
                full.Add(at / unit);
            }
            MadeTarget target = new MadeTarget(w);
            new Mover(new MadeSource(top, w) { Remote = true }, target, new PlainMemory(), new Listed { Name = "Rzadki", Attributes = top.Attributes }, "~temp", "Cel").Run();
            MadeData copy = target.Root.Inside["Cel"].Data[""];
            Saw("dziury → przeniesione");
            if (!copy.Bytes.SequenceEqual(bytes)) return "dziury: inna treść";
            long most = full.Sum(u => (long)Math.Min(unit, bytes.Length - u * unit));
            return copy.Put == most ? null : "dziury: zapisane " + copy.Put + " zamiast " + most;
        }

        /// <summary>A server that follows its own links: one of the folders of the thing is really somewhere else, or the thing itself.</summary>
        string Shortcuts()
        {
            World w = new World();
            Made top = Tree(w, 0, new List<Made>());
            if (!top.Folder) return null;
            Func<string, Made> folder = n => new Made { Folder = true, Id = ++w.NextId, Links = 1, Created = ++w.Now, Written = ++w.Now, Accessed = 5, Changed = 5, Attributes = ItemFacts.Directory };
            foreach (Made m in All(top, new List<Made>())) { m.Rights = null; if (m.Folder) { m.Created = ++w.Now; m.Written = ++w.Now; } }
            // Beside it lies a folder with a folder in it: there the server can be seen to tell the truth.
            Made root = folder(""), beside = folder(""), deep = folder("");
            beside.Inside["w środku"] = deep;
            deep.Inside["plik"] = new Made { Id = ++w.NextId, Links = 1, Created = 5, Written = 5, Accessed = 5, Data = { { "", Content() } } };
            root.Inside["obok"] = beside;
            root.Inside["Rzecz"] = top;
            MadeShare share = new MadeShare(root, (Numbers)random.Next(4), random.Next());
            w.NoNumbers = share.Kind == Numbers.None;
            w.Renumbers = share.Kind == Numbers.Changing && All(top, new List<Made>()).All(m => m.Links == 1);
            if (w.Renumbers) Round(All(root, new List<Made>()).Distinct().ToList());
            List<Made> folders = All(top, new List<Made>()).Where(m => m.Folder).ToList();
            Made at = folders[random.Next(folders.Count)];
            string what = new[] { "nic", "w górę", "obok siebie", "gdzie indziej", "sama rzecz" }[random.Next(5)];
            Made there = at.Inside.Values.FirstOrDefault(m => m.Folder);
            if (what == "obok siebie" && there == null) what = "nic";
            if (what == "obok siebie") at.Inside["skrót"] = there;
            if (what == "w górę") at.Inside["skrót"] = top;
            if (what == "gdzie indziej") at.Inside["skrót"] = Chance(2) ? beside : deep;
            // The folder it leads to, taken for the thing.
            if (what == "sama rzecz") root.Inside["Rzecz"] = top = deep;
            w.NextId = 5000;
            MadeTarget target = new MadeTarget(w);
            Mover mover = new Mover(new MadeSource(top, w) { Remote = true, Share = share, Under = "Rzecz" }, target, new PlainMemory(), new Listed { Name = "Rzecz", Folder = true, Attributes = top.Attributes }, "~temp", "Cel");
            const int endless = 200000;
            w.ActAt = endless;
            w.Act = delegate { throw new InvalidOperationException("w głąb bez końca"); };
            string code = "przeniesione", said = "";
            try { mover.Run(); }
            catch (Refusal e) { code = e.Code; said = e.Message; }
            string kind = share.Kind == Numbers.True ? "prawdziwe numery" : share.Kind == Numbers.MadeUp ? "zmyślone numery" : share.Kind == Numbers.Changing ? "zmienne numery" : "bez numerów";
            Saw("skrót serwera, " + what + ", " + kind + " → " + code);
            string where = "skrót serwera, " + what + ", " + kind + " (" + code + ", " + said + "): ";
            // A way that leads back is seen on any server; the others only where the numbers are true.
            bool seen = what == "w górę" || (what != "nic" && share.Kind == Numbers.True);
            // It may forget them just when it is asked, so a link may pass; nothing else may be taken for one.
            if (share.Kind == Numbers.Changing && what != "nic") seen |= code == "odmowa";
            if (code != (seen ? "odmowa" : "przeniesione")) return where + "miało być inaczej";
            if (!seen) return null;
            if (!said.Contains("dowiązanie") || (what != "sama rzecz" && !said.Contains("skrót") && what != "obok siebie")) return where + "nie mówi, gdzie";
            return target.Root.Inside.Count == 0 ? null : where + "odmowa dopiero po zapisie";
        }

        /// <summary>Every name of every file in it: one with two names is there twice.</summary>
        static IEnumerable<Made> Names(Made m) { return m.Folder ? m.Inside.Values.SelectMany(Names) : new[] { m }; }

        /// <summary>null = the copy is as true as this server lets it be.</summary>
        static string Differs(Made was, Made now, string name, MoveLimits l, Dictionary<Made, Made> known)
        {
            Made seen;
            if (known.TryGetValue(was, out seen)) { if (l.Links) return seen == now ? null : name + ": druga nazwa to inny plik"; }
            else known[was] = now;
            uint kept = (was.Folder ? l.OfFolders : l.Attributes) & ~(l.HidesDots && name[0] == '.' ? ItemFacts.Hidden : 0);
            if (was.Folder != now.Folder || (was.Attributes & kept) != (now.Attributes & kept)) return name + ": atrybuty";
            if (!MoveLimits.Near(now.Created, was.Created, l.Created) || !MoveLimits.Near(now.Written, was.Written, l.Written) || !MoveLimits.Near(now.Accessed, was.Accessed, l.Accessed)) return name + ": daty " + string.Join(" ", new[] { was.Created, now.Created, l.Created, was.Written, now.Written, l.Written, was.Accessed, now.Accessed, l.Accessed }) + (was.Folder ? " folder" : " plik, nazw " + was.Links) + " zdalny cel: " + l.Remote;
            if (now.Unfinished || (l.Rights && Text(was.Rights) != Text(now.Rights)) || (l.Extra && Text(was.Extra) != Text(now.Extra))) return name + ": prawa albo atrybuty rozszerzone";
            foreach (KeyValuePair<string, MadeData> d in was.Data)
            {
                MadeData copy;
                if (!now.Data.TryGetValue(d.Key, out copy)) { if (l.Streams || d.Key == "") return name + ": nie ma strumienia " + d.Key; continue; }
                if (!copy.Bytes.SequenceEqual(d.Value.Bytes)) return name + ": inna treść";
            }
            if (!was.Inside.Keys.SequenceEqual(now.Inside.Keys)) return name + ": inne nazwy w środku";
            return was.Inside.Select(c => Differs(c.Value, now.Inside[c.Key], c.Key, l, known)).FirstOrDefault(d => d != null);
        }

        static string Text(byte[] b) { return b == null ? "" : Convert.ToBase64String(b); }

        /// <summary>The original of what is at this path of the chosen folder is at its place.</summary>
        static bool There(MadeSource source, Made top, string path)
        {
            if (source.Taken) return false;
            int cut = path.IndexOf('\\');
            Made copy = cut < 0 ? top : At(top, path.Substring(cut + 1));
            return copy != null;
        }

        static IEnumerable<string> Ends(Made m, string path) { return m.Inside.Count == 0 ? new[] { path } : m.Inside.SelectMany(c => Ends(c.Value, path + "\\" + c.Key)); }

        static bool SameButTop(Made copy, Made original)
        {
            uint attributes = copy.Attributes;
            copy.Attributes = original.Attributes;
            bool same = Picture(copy, false) == Picture(original, false);
            copy.Attributes = attributes;
            return same;
        }

        bool damaged;

        /// <summary>One bit of what is already written, as a failing disk would do.</summary>
        void Damage(Made copy)
        {
            damaged = false;
            foreach (MadeData d in All(copy, new List<Made>()).SelectMany(m => m.Data.Values).OrderBy(d => random.Next()))
            {
                if (d.Bytes.Length == 0) continue;
                d.Bytes[random.Next(d.Bytes.Length)] ^= (byte)(1 << random.Next(8));
                damaged = true;
                return;
            }
        }

        Made Intrude(Made copy)
        {
            List<Made> folders = All(copy, new List<Made>()).Where(m => m.Folder).ToList();
            if (folders.Count == 0) return null;
            return folders[random.Next(folders.Count)].Inside["obcy"] = new Made { Id = 78, Links = 1, Data = { { "", new MadeData() } } };
        }

        /// <summary>Somebody works on a file of the copy.</summary>
        Made Rewrite(World w, Made copy)
        {
            List<Made> files = All(copy, new List<Made>()).Where(f => !f.Folder).ToList();
            if (files.Count == 0) return null;
            Made m = files[random.Next(files.Count)];
            m.Data[""].Bytes = Bytes(m.Data[""].Bytes.Length + 1);
            w.Touch(m, true);
            return m;
        }

        /// <summary>What is under this path; null = nothing.</summary>
        static Made At(Made folder, string path)
        {
            foreach (string name in (path ?? "?").Split('\\')) if (folder == null || !folder.Inside.TryGetValue(name, out folder)) return null;
            return folder;
        }
    }
}
