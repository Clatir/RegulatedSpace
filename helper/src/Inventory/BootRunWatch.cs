// The measurement of one start of Windows, from the readings to the result (docs/kontrakty.md 10, D51). Pure
// (helper/tests/slow-cli); BootRun.cs asks Windows. Times here: ms after the first reading, by a clock nobody can set; the
// result counts them from the sign-in, unless nobody knows when that was.
using System;
using System.Collections.Generic;
using System.Globalization;

namespace RegulatedSpace
{
    /// <summary>One process of the measurement; it stays here after its end.</summary>
    public sealed class BootProcess
    {
        public ProcessState Last, Before;
        /// <summary>As the first reading had it; null = it came later.</summary>
        public ProcessState AtFirst;
        public long Memory, SeenMs;
        /// <summary>How long after the sign-in Windows made it; only of one from the first reading, null = before the sign-in.</summary>
        public long? BornMs;
        public bool Ended;
        /// <summary>null = nobody knows which file it is.</summary>
        public string Program;

        public long CpuMs { get { return Math.Max(0, Last.CpuTicks - Before.CpuTicks) / 10000; } }
        public long Read { get { return Math.Max(0, Last.ReadBytes - Before.ReadBytes); } }
        public long Written { get { return Math.Max(0, Last.WriteBytes - Before.WriteBytes); } }
    }

    public sealed class BootRunWatch
    {
        /// <summary>
        /// The computer is calm when the processor and the disks stay below this for so long. Looked at in blocks of a few
        /// seconds: one busy second in a quiet minute is not work somebody waits for.
        /// </summary>
        double quiet = 10;
        int calmFor = 30000;
        const int BlockMs = 5000, MostByCpu = 200, MostByDisk = 100;
        /// <summary>A disk silent at so many readings in a row is gone or will not say: nobody waits for it to calm down.</summary>
        const int GiveUp = 5;
        /// <summary>A computer that slept says nothing about its start; some kinds of sleep Windows counts as being awake.</summary>
        const int SleptMs = 1000, PausedMs = 10000;
        const int ClockMs = 2000;
        const string FromFirst = "więc nie wiadomo, kiedy było zalogowanie. Czas liczy się od pierwszego odczytu.";
        public const string SetMeanwhile = "W trakcie pomiaru przestawiono zegar Windowsa, " + FromFirst;
        public const string SetBack = "Po zalogowaniu cofnięto zegar Windowsa, " + FromFirst;
        const string SetSince = "Od startu Windowsa przestawiono zegar, " + FromFirst;
        const string NobodyKnows = "Nie da się sprawdzić, czy po zalogowaniu nie przestawiono zegara Windowsa, " + FromFirst;
        /// <summary>Every setting of the clock, and the starts of Windows, before which none of them matters.</summary>
        const string ClockQuery = "*[System[(Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1) or (Provider[@Name='Microsoft-Windows-Kernel-Boot'] and EventID=27)]]";
        const int MostEvents = 200;

        /// <summary>The sign-in, 100 ns UTC as Windows counts the birth of a process; 0 = nobody knows.</summary>
        long signIn;
        readonly long firstMs;
        /// <summary>Of each disk: at how many readings in a row it was silent.</summary>
        readonly int[] silent;
        readonly Dictionary<long, BootProcess> alive = new Dictionary<long, BootProcess>();
        readonly List<BootProcess> all = new List<BootProcess>();
        readonly List<object[]> points = new List<object[]>();
        bool first = true, hole, holes, givenUp;
        long last, blockFrom;
        long? quietFrom;
        double cpuSum, diskSum;

        /// <summary>When the computer had nothing more to do; null = not yet.</summary>
        public long? Calm;

        /// <summary>`signIn`, `now` (the first reading): 100 ns UTC; 0 = nobody knows. `disks`: how many said how busy they are.</summary>
        public BootRunWatch(long signIn, long now, int disks)
        {
            this.signIn = signIn > 0 && signIn <= now ? signIn : 0;
            firstMs = (now - this.signIn) / 10000;
            silent = new int[disks];
        }

#if RS_TEST
        /// <summary>A machine of the tests is never calm, and how a measurement ends when a computer is has to be seen.</summary>
        public void AllIsQuiet() { quiet = 101; calmFor = 10000; }
#endif

        public bool KnowsSignIn { get { return signIn != 0; } }

        /// <summary>
        /// The clock was set while it measured, so what was counted from the sign-in by it means nothing: from now on everything
        /// counts from the first reading.
        /// </summary>
        public void ForgetSignIn()
        {
            signIn = 0;
            foreach (BootProcess p in all) if (p.AtFirst != null) { p.Before = p.AtFirst; p.BornMs = null; }
        }

        /// <summary>Whether the clock went another way than the time that passed. `from`, `to`: 100 ns UTC.</summary>
        public static bool ClockSet(long from, long to, long passedMs) { return Math.Abs((to - from) / 10000 - passedMs) > ClockMs; }

        /// <summary>
        /// Why the time since the sign-in cannot be trusted; null = it can. The sign-in was written down by the clock of that
        /// moment, and another system on the same computer, which keeps the time in its own way, has Windows set it right by hours
        /// a moment later: „calm two hours after the sign-in”. `awakeMs`: how long Windows works at the first reading, by a clock
        /// nobody can set; with fast startup that goes back days, so the log is asked too.
        /// </summary>
        public string Doubt(long awakeMs, LogQuestion ask)
        {
            if (firstMs > awakeMs + ClockMs) return SetSince;
            bool start = false, set = false, unread = false;
            LogRead r = ask("System", ClockQuery, MostEvents, delegate(LogEvent e)
            {
                if (start) return;
                if (e.Id == 27)
                {
                    long? kind = e.Number("BootType");
                    start = kind == 0 || kind == 1;
                    return;
                }
                long? from = e.Time("OldTime"), to = e.Time("NewTime");
                if (from == null || to == null) unread = true;
                // A clock set back shows the same hours twice, and nobody knows in which of them the sign-in was.
                else if (Math.Abs(to.Value - from.Value) > ClockMs && At <= Math.Max(from.Value, to.Value)) set = true;
            });
            if (set) return SetSince;
            return unread || r.Failed || r.Broken > 0 || (!start && !r.All) ? NobodyKnows : null;
        }

        /// <summary>Why a measurement ends that was not watching for so long; null = it goes on. `awakeMs`: of this time, by Windows.</summary>
        public static string Broken(long passedMs, long awakeMs)
        {
            if (passedMs - awakeMs > SleptMs) return "Komputer zasnął w trakcie pomiaru, więc pomiar skończył się wcześniej.";
            if (passedMs > PausedMs) return "Między dwoma odczytami minęło " + passedMs / 1000 + " s, na przykład przez uśpienie komputera, więc pomiar skończył się wcześniej.";
            return null;
        }

        /// <summary>
        /// The whole table of processes. One born since the sign-in is counted from its birth, so also what it used before the
        /// first reading. One that ran before is counted from the first reading: with fast startup, and after signing out,
        /// its counters go back days. One that came later is new, whatever the clock says. The answer: the ones not seen before.
        /// </summary>
        public List<BootProcess> Processes(Dictionary<long, ProcessState> now, long t)
        {
            List<BootProcess> fresh = new List<BootProcess>();
            List<long> gone = new List<long>();
            foreach (KeyValuePair<long, BootProcess> a in alive)
            {
                ProcessState p;
                // The same number with another birth is another process.
                if (now.TryGetValue(a.Key, out p) && p.Created == a.Value.Last.Created) continue;
                a.Value.Ended = true;
                gone.Add(a.Key);
            }
            foreach (long pid in gone) alive.Remove(pid);
            foreach (ProcessState p in now.Values)
            {
                BootProcess b;
                if (!alive.TryGetValue(p.Pid, out b))
                {
                    b = new BootProcess();
                    b.SeenMs = t;
                    if (first) b.AtFirst = p;
                    if (first && KnowsSignIn && p.Created >= signIn) b.BornMs = Math.Min(firstMs, (p.Created - signIn) / 10000);
                    b.Before = first && b.BornMs == null ? p : new ProcessState();
                    alive[p.Pid] = b;
                    all.Add(b);
                    fresh.Add(b);
                }
                b.Last = p;
                b.Memory = Math.Max(b.Memory, p.PrivateBytes);
            }
            first = false;
            return fresh;
        }

        /// <summary>
        /// How busy the computer was since the previous reading, 0–100; `disks`: each of them, null = it did not say. A silent disk
        /// may be busy, so a block with one is not calm.
        /// </summary>
        public void Load(long t, double cpu, double?[] disks)
        {
            if (t <= last) return;
            double? most = null;
            bool all = true;
            for (int i = 0; i < silent.Length; i++)
            {
                if (disks[i] != null)
                {
                    if (silent[i] < GiveUp) silent[i] = 0;
                    most = Math.Max(most ?? 0, disks[i].Value);
                }
                else if (silent[i] < GiveUp)
                {
                    all = false;
                    if (++silent[i] == GiveUp) givenUp = true;
                }
            }
            if (!all) { hole = holes = true; most = null; }
            points.Add(new object[] { t, Math.Round(cpu, 1), most == null ? null : (object)Math.Round(most.Value, 1) });
            cpuSum += cpu * (t - last);
            diskSum += (most ?? 0) * (t - last);
            last = t;
            if (t - blockFrom < BlockMs) return;
            bool still = !hole && cpuSum / (t - blockFrom) < quiet && diskSum / (t - blockFrom) < quiet;
            if (!still) quietFrom = null;
            else if (quietFrom == null) quietFrom = blockFrom;
            if (quietFrom != null && t - quietFrom.Value >= calmFor && Calm == null) Calm = quietFrom;
            blockFrom = t;
            cpuSum = diskSum = 0;
            hole = false;
        }

        /// <summary>What nobody said about the disks. `dumb`: how many of them were silent from the beginning.</summary>
        public void DiskGaps(List<object> gaps, int dumb)
        {
            if (silent.Length == 0) gaps.Add("Windows nie podał, jak zajęte były dyski, więc spokój oznacza tu tylko spokojny procesor.");
            else if (givenUp || dumb > 0) gaps.Add("Jeden z dysków nie podawał, jak bardzo jest zajęty, więc nie wiadomo, czy też był spokojny.");
            else if (holes) gaps.Add("Przez chwilę Windows nie podawał, jak zajęte są dyski. Ten czas nie liczy się jako spokojny.");
        }

        /// <summary>The ones that used the most of the processor or of the disk, by the processor.</summary>
        public List<BootProcess> Most()
        {
            Dictionary<BootProcess, bool> picked = new Dictionary<BootProcess, bool>();
            Pick(picked, MostByDisk, delegate(BootProcess p) { return p.Read + p.Written; });
            Pick(picked, MostByCpu, delegate(BootProcess p) { return p.CpuMs; });
            List<BootProcess> most = new List<BootProcess>(picked.Keys);
            most.Sort(delegate(BootProcess a, BootProcess b)
            {
                int c = b.CpuMs.CompareTo(a.CpuMs);
                return c != 0 ? c : (b.Read + b.Written).CompareTo(a.Read + a.Written);
            });
            return most;
        }

        void Pick(Dictionary<BootProcess, bool> picked, int count, Func<BootProcess, long> by)
        {
            List<BootProcess> order = all.FindAll(delegate(BootProcess p) { return by(p) > 0; });
            order.Sort(delegate(BootProcess a, BootProcess b) { return by(b).CompareTo(by(a)); });
            for (int i = 0; i < Math.Min(count, order.Count); i++) picked[order[i]] = true;
        }

        public JObj Row(BootProcess p, string name, List<string> services)
        {
            long? started = p.AtFirst != null ? p.BornMs : p.SeenMs + Offset;
            return new JObj().Set("pid", p.Last.Pid).Set("born", p.Last.Created.ToString(CultureInfo.InvariantCulture)).Set("name", name).Set("program", p.Program)
                .Set("cpuMs", p.CpuMs).Set("readBytes", p.Read).Set("writtenBytes", p.Written).Set("memory", p.Memory)
                .Set("startedMs", started).Set("ended", p.Ended).Set("services", services);
        }

        long Offset { get { return KnowsSignIn ? firstMs : 0; } }

        /// <summary>`savedAt`: ms UTC. What nobody knows is null.</summary>
        public JObj Result(long savedAt, BootStart start, int cores, List<object> rows, List<object> gaps)
        {
            List<object> shown = new List<object>();
            foreach (object[] p in points) shown.Add(new JObj().Set("t", (long)p[0] + Offset).Set("cpu", p[1]).Set("disk", p[2]));
            return new JObj().Set("format", 1).Set("savedAt", savedAt).Set("at", KnowsSignIn ? (object)At : null)
                .Set("startedAt", start == null ? null : (object)start.At).Set("startKind", start == null ? null : start.Kind)
                .Set("firstMs", KnowsSignIn ? (object)firstMs : null).Set("calmMs", Calm + Offset).Set("lengthMs", last + Offset)
                .Set("cores", cores).Set("points", shown).Set("rows", rows).Set("gaps", gaps);
        }

        /// <summary>The sign-in, ms UTC.</summary>
        public long At { get { return (signIn - 116444736000000000L) / 10000; } }

        /// <summary>
        /// The start of Windows this sign-in came after, as its log says: with fast startup the time Windows woke its core.
        /// Coming back from hibernation is no start. null = the log does not say, or nobody knows when the sign-in was.
        /// </summary>
        public BootStart Start(LogQuestion ask)
        {
            BootStart found = null;
            if (!KnowsSignIn) return null;
            ask("System", "*[System[Provider[@Name='Microsoft-Windows-Kernel-Boot'] and EventID=27]]", 20, delegate(LogEvent e)
            {
                long? kind = e.Number("BootType");
                if (found == null && (kind == 0 || kind == 1) && e.At <= At) found = new BootStart { At = e.At, Kind = kind == 0 ? "pelny" : "szybki" };
            });
            return found;
        }
    }

    public sealed class BootStart
    {
        /// <summary>ms UTC.</summary>
        public long At;
        /// <summary>As in boot.history (BootStarts.cs).</summary>
        public string Kind;
    }
}
