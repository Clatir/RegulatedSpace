// Several threads at one move: `crew <what> <threads>` moves ten folders with twenty files each on disks that take their time,
// and something happens while many files are on their way; `pace <disk>` lets MovePace find the number of threads for a made-up
// disk. Each says in one line how it went.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using RegulatedSpace.Files;

namespace RegulatedSpace.MoveCli
{
    static class Crew
    {
        static Made Folder(World w) { return new Made { Folder = true, Id = ++w.NextId, Links = 1, Created = 5, Written = 6, Accessed = 7, Attributes = ItemFacts.Directory }; }
        static Made File(World w, int fill, int size) { return new Made { Id = ++w.NextId, Links = 1, Created = 5, Written = 6, Accessed = 7, Attributes = ItemFacts.Archive, Data = { { "", new MadeData { Bytes = Enumerable.Repeat((byte)fill, size).ToArray() } } } }; }

        public static int Run(string what, int threads)
        {
            World w = new World();
            Made top = Folder(w);
            for (int i = 0; i < 10; i++)
            {
                Made folder = top.Inside["f" + i] = Folder(w);
                for (int k = 0; k < 20; k++) folder.Inside["p" + k.ToString("00")] = File(w, i * 20 + k, 1000 + k);
            }
            Made chosen = top.Inside["f5"].Inside["p07"];
            if (what == "długie") for (int i = 0; i < 3; i++) top.Inside["f" + i].Inside["długi"] = File(w, 77 + i, (9 << 20) + i);
            if (what == "nazwy")
                for (int i = 0; i < 20; i++)
                {
                    Made one = File(w, 200 + i, 500);
                    foreach (int f in new[] { 0, 4, 9 }) top.Inside["f" + f].Inside["n" + i.ToString("00")] = one;
                    one.Links = 3;
                }
            if (what == "jeden plik")
            {
                Made one = File(w, 200, 500);
                foreach (Made folder in top.Inside.Values.ToList()) for (int i = 0; i < 30; i++) folder.Inside["o" + i.ToString("00")] = one;
                one.Links = 300;
            }
            if (what == "dwa otwarte") top.Inside["f8"].Inside["p00"].OpenElsewhere = top.Inside["f3"].Inside["p19"].OpenElsewhere = true;
            w.Takes = delegate { return 1; };
            w.Begun = new HashSet<int>();
            w.Begin();
            MadeTarget target = new MadeTarget(w);
            Mover mover = new Mover(new MadeSource(top, w), target, new PlainMemory(), new Listed { Name = "Cel", Folder = true, Attributes = top.Attributes }, "~temp", "Cel");
            mover.Starting = w.Begin;
            mover.Pace = delegate { return new MovePace(threads, threads); };
            bool cancel = false;
            long told = 0, all = 0;
            bool back = false;
            string phase = "";
            mover.Report = delegate(string p, long done, long total) { back |= done < told || (p != phase && phase != "" && p == "check"); told = done; all = total; phase = p; };
            mover.Cancelled = delegate { return cancel; };
            Action<Made> damage = m => m.Data[""].Bytes[500] ^= 4;
            mover.At = delegate(string point)
            {
                if (point != "copied") return;
                Func<string, Made> copy = path => path.Split('\\').Aggregate(target.Root.Inside["~temp"], (m, n) => m.Inside[n]);
                if (what == "uszkodzona") damage(copy("f5\\p07"));
                if (what == "dwie uszkodzone") { damage(copy("f5\\p07")); damage(copy("f1\\p02")); }
            };
            int begun = 0;
            w.Each = delegate
            {
                // A hundred files are behind, and others are half done.
                if (w.Reading == chosen && begun++ == 0)
                {
                    if (what == "przerwane") cancel = true;
                    if (what == "zmieniony") { chosen.Data[""].Bytes = Enumerable.Repeat((byte)9, 1500).ToArray(); w.Touch(chosen, true); }
                    if (what == "pełny") target.Longest = 0;
                    if (what == "zniknął") { w.FailAt = w.Operations; w.FailWith = 433; w.FailRemoving = true; }
                    if (what == "zabity") w.KillAt = w.Operations;
                }
                if (what == "błąd odczytu" && w.Reading == chosen) throw new DiskProblem(false, 1, "Awaria.");
            };
            string code = "przeniesione";
            try { mover.Run(); }
            catch (Refusal e) { code = e.Code + ": " + e.Message; }
            catch (MoveCancelled) { code = "anulowane"; }
            catch (Killed) { code = "zabite"; }
            // Nobody is at work after the answer.
            int operations = w.Operations;
            Thread.Sleep(50);
            bool quiet = w.Operations == operations;
            Made moved, left;
            target.Root.Inside.TryGetValue("Cel", out moved);
            target.Root.Inside.TryGetValue("~temp", out left);
            string state = moved == null ? "" : Trial.Picture(moved, false) == Trial.Picture(top, false) ? ", taka sama" : ", inna";
            // Every copy was read from its disk, every original twice.
            if (moved != null)
                state += ", czytane " + string.Join("/", new[] { top, moved }.Select(t => string.Join(" ", Trial.All(t, new List<Made>()).Distinct().SelectMany(m => m.Data.Values).Select(d => d.Got * 1.0 / d.Bytes.Length).Distinct().OrderBy(x => x))));
            Console.WriteLine(code + state + (left != null ? ", została " + mover.Left : "") + (back ? ", postęp się cofnął" : "") + (moved != null && told != all && what != "zmieniony" ? ", postęp niepełny" : "") + (quiet ? "" : ", ktoś jeszcze pracuje") + ", naraz " + (w.Most == 1 ? "1" : w.Most <= threads * 3 ? "więcej" : "za dużo: " + w.Most));
            return 0;
        }

        /// <summary>What a move between two such places begins with.</summary>
        public static int Between(bool server, bool arm)
        {
            Mover mover = new Mover(null, new MadeTarget(new World()), new PlainMemory(), new Listed(), "~temp", "Cel");
            mover.Between(server, arm);
            Console.WriteLine("wątków " + mover.Pace().Threads + ", dużych naraz " + (mover.AtOnce == long.MaxValue ? "ile się da" : (mover.AtOnce >> 20) + " MB"));
            return 0;
        }

        /// <summary>
        /// Sixteen files of 900 KB over one line of so many KB in a second, which all of them share: how much is on its way at once, so how
        /// long the last of it takes when the user calls the move off.
        /// </summary>
        public static int Line(int threads, int rate)
        {
            World w = new World();
            Made top = Folder(w);
            for (int i = 0; i < 16; i++) top.Inside["p" + i.ToString("00")] = File(w, i, 900 << 10);
            // Everybody else waits meanwhile.
            w.Each = delegate { if (w.Reading != null) Thread.Sleep(900 * 1000 / rate); };
            MadeTarget target = new MadeTarget(w);
            Mover mover = new Mover(new MadeSource(top, w), target, new PlainMemory(), new Listed { Name = "Cel", Folder = true, Attributes = top.Attributes }, "~temp", "Cel");
            mover.Between(true, false);
            mover.Pace = delegate { return new MovePace(threads, threads); };
            mover.Run();
            Console.WriteLine((Trial.Picture(target.Root.Inside["Cel"], false) == Trial.Picture(top, false) ? "taka sama" : "inna") + ", naraz KB: " + (w.MostBytes >> 10));
            return 0;
        }

        /// <summary>
        /// Files of very different lengths where only 300 KB may be on their way at once: as many of them as fit in it, and a longer one
        /// alone. `what` happens in the middle of a long one, while the others wait for it.
        /// </summary>
        public static int Together(string what, int threads)
        {
            World w = new World();
            Made top = Folder(w);
            List<Made> large = new List<Made>();
            for (int i = 0; i < 6; i++)
            {
                Made folder = top.Inside["f" + i] = Folder(w);
                for (int k = 0; k < 20; k++) folder.Inside["p" + k.ToString("00")] = File(w, i * 20 + k, 1000 + k);
                for (int k = 0; k < 4; k++) folder.Inside["p" + (3 + k * 5).ToString("00") + "s"] = File(w, 120 + i, 90000 + k);
                // One that fits by itself, one that does not, and one that is read ahead.
                foreach (int size in new[] { 250 << 10, 700 << 10, (9 << 20) + i }) { Made m = File(w, 130 + i, size); large.Add(m); folder.Inside["p" + (4 + large.Count % 3 * 6).ToString("00") + "d"] = m; }
            }
            Made second = top.Inside["f5"].Inside["zz"] = top.Inside["f0"].Inside["p10d"];
            second.Links = 2;
            w.Takes = delegate { return 1; };
            w.Together = 300 << 10;
            MadeTarget target = new MadeTarget(w);
            Mover mover = new Mover(new MadeSource(top, w), target, new PlainMemory(), new Listed { Name = "Cel", Folder = true, Attributes = top.Attributes }, "~temp", "Cel");
            mover.Pace = delegate { return new MovePace(threads, threads); };
            mover.AtOnce = w.Together;
            bool cancel = false;
            mover.Cancelled = delegate { return cancel; };
            w.Each = delegate
            {
                if (w.Reading != large[7]) return;
                if (what == "przerwane") cancel = true;
                if (what == "błąd odczytu") throw new DiskProblem(false, 1, "Awaria.");
            };
            string code = "przeniesione";
            try { mover.Run(); }
            catch (Refusal e) { code = e.Message; }
            catch (MoveCancelled) { code = "anulowane"; }
            Made moved;
            target.Root.Inside.TryGetValue("Cel", out moved);
            Console.WriteLine(code + (moved == null ? "" : Trial.Picture(moved, false) == Trial.Picture(top, false) ? ", taka sama" : ", inna") + (mover.Left != null || target.Root.Inside.ContainsKey("~temp") ? ", resztka" : "")
                + ", " + (w.Crowded ? "za dużo: " + (w.MostBytes >> 10) + " KB naraz" : "mieści się") + ", plików naraz " + w.MostFiles);
            return 0;
        }

        /// <summary>
        /// How many things a disk does in a second with so many at once. Files of all sizes come one after another, so no moment is
        /// quite like another one.
        /// </summary>
        public static int Pace(string disk, int start, int most)
        {
            Dictionary<string, Func<int, double>> disks = new Dictionary<string, Func<int, double>>
            {
                { "chmura", n => Math.Min(4500, 2700.0 * n) },
                { "zimny", n => n == 1 ? 800 : n == 2 ? 1430 : n <= 8 ? 1600 : 1900 },
                { "szybki", n => 5000 * Math.Min(n, 8) },
                { "serwer", n => 120 * Math.Min(n, 32) },
                { "talerzowy", n => n == 1 ? 180 : n == 2 ? 150 : 110 },
                { "talerzowy z dużymi", n => n == 1 ? 180 : n == 2 ? 150 : 110 },
                { "talerzowy z kolejką", n => 100 * (1 + Math.Log(n) / 6) },
                { "zatyka się", n => n <= 4 ? 1000 * n : 4000.0 * 4 / n }
            };
            Random random = new Random(7);
            MovePace pace = new MovePace(start, most);
            double now = 0, at = 0;
            Dictionary<int, double> spent = new Dictionary<int, double>();
            double done = 0, best = Enumerable.Range(1, most).Max(n => disks[disk](n));
            const double whole = 60000;
            while (now < whole)
            {
                int n = pace.Threads;
                // The size of a thing, its work and its time go together.
                double size = random.Next(20) == 0 ? 8 : 0.5 + random.NextDouble();
                double took = size * 1000 / disks[disk](n);
                now += took;
                at += size;
                if (now > whole / 6) { double s; spent.TryGetValue(n, out s); spent[n] = s + took; }
                done += size;
                pace.Tell((long)(size * 65536), (long)now);
                // Another thread has found one that is too long to go beside others.
                if (disk.EndsWith("dużymi") && random.Next(4) == 0 && pace.Threads > 1) pace.Enough((long)now);
            }
            Console.WriteLine(disk + ": najczęściej " + spent.OrderByDescending(s => s.Value).First().Key + ", z najlepszego wyniku " + (int)(100 * done / (best * whole / 1000)) + "%");
            return 0;
        }
    }
}
