// tests/ntfs/przenoszenie.test.ts: `random <seed> <count>` moves made-up trees while something goes wrong; `rules` and
// `journal` answer line by line.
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
                case "random": return new Trial().Run(int.Parse(args[1]), int.Parse(args[2]));
                case "rules": return Rules();
                case "journal": return Journal(args[1]);
                default: return 2;
            }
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
        readonly SortedDictionary<string, int> seen = new SortedDictionary<string, int>();

        void Saw(string what) { int n; seen.TryGetValue(what, out n); seen[what] = n + 1; }

        public int Run(int seed, int count)
        {
            for (int i = 0; i < count; i++)
            {
                random = new Random(unchecked(seed * 1000003 + i));
                string wrong;
                try { wrong = One(); }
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
        static string Picture(Made m, bool exact)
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

        static List<Made> All(Made m, List<Made> into)
        {
            into.Add(m);
            foreach (Made c in m.Inside.Values) All(c, into);
            return into;
        }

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
            Mover mover = new Mover(source, target, new PlainMemory(), new Listed { Name = "Cel", Folder = top.Folder, Attributes = top.Attributes }, temporary, name);
            // How many operations a whole move of this tree has, from a trial run on another disk.
            World dry = new World { NextId = 5000 };
            new Mover(new MadeSource(top, dry), new MadeTarget(dry), new PlainMemory(), new Listed { Name = "Cel", Folder = top.Folder, Attributes = top.Attributes }, temporary, name).Run();
            int whole = dry.Operations, moment = random.Next(whole);

            string before = Picture(top, true), expected = Picture(top, false);
            string fault = new[] { "nic", "zabicie", "błąd dysku", "dysk zniknął", "brak miejsca", "zmiana oryginału", "uszkodzona kopia", "anulowanie", "zajęta nazwa", "otwarty plik", "obcy plik w kopii", "zmieniony plik w kopii", "ciasny dysk", "bez kompresji", "brak daty", "anulowanie przy opornym dysku", "kopia otwarta przez chwilę", "kopia otwarta", "plik maszyny", "zabrany oryginał", "oryginał bez odpowiedzi" }[random.Next(21)];
            string at = "";
            // What of the copy is not this program's to remove, or cannot be removed.
            Made stays = null;
            mover.At = delegate(string point)
            {
                at = point;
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
            string changedAt = null;
            bool cancel = false;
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
            bool changed = fault == "zmiana oryginału" || fault == "zabrany oryginał";
            if (!changed && Picture(top, true) != before) return fault + ": oryginał się zmienił";
            Made moved, left;
            target.Root.Inside.TryGetValue(name, out moved);
            target.Root.Inside.TryGetValue(temporary, out left);
            if (moved != null && moved.Id == 77) moved = null;

            if (code == "przeniesione")
            {
                if (moved == null || left != null) return fault + ": nie ma kopii pod nową nazwą";
                if (Picture(top, true) != before)
                {
                    // During the first look the change may still come in time to be copied; after the last one nobody can see it.
                    if (changedAt == "") expected = Picture(top, false);
                    else if (changedAt == "checked" || changedAt == "copied") return "zmiana w chwili „" + changedAt + "” przeszła niezauważona";
                }
                if (Picture(moved, false) != expected) return fault + ": kopia różni się\n" + expected + "---\n" + Picture(moved, false);
                if (changedAt == null && (result.Reference != top.Id || result.Files != All(top, new List<Made>()).Where(m => !m.Folder).Distinct().Count())) return "liczby w wyniku";
                if (fault == "bez kompresji" && All(moved, new List<Made>()).Any(m => m.Data.Values.Any(d => d.Compressed))) return "skompresowany plik na dysku bez kompresji";
                if (fault == "uszkodzona kopia" && damaged) return "uszkodzenie niewykryte";
                if (fault == "plik maszyny" && top.Folder) return "przeniesiony dysk maszyny";
                if (fault == "obcy plik w kopii" && top.Folder) return "obcy plik niewykryty";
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
