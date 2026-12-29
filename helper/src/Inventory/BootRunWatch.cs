// The measurement of one start of Windows, from the readings to the result (docs/kontrakty.md 10, D51). Pure
// (helper/tests/slow-cli); BootRun.cs asks Windows. Times: ms after the sign-in.
using System;
using System.Collections.Generic;
using System.Globalization;

namespace RegulatedSpace
{
    /// <summary>One process of the measurement; it stays here after its end.</summary>
    public sealed class BootProcess
    {
        public ProcessState Last, Before;
        public long Memory;
        public long? StartedMs;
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
        const double Quiet = 10;
        const int CalmMs = 30000, BlockMs = 5000;
        const int MostByCpu = 200, MostByDisk = 100;

        /// <summary>The sign-in, 100 ns UTC as Windows counts the birth of a process.</summary>
        readonly long signIn;
        readonly Dictionary<long, BootProcess> alive = new Dictionary<long, BootProcess>();
        readonly List<BootProcess> all = new List<BootProcess>();
        readonly List<object> points = new List<object>();
        bool first = true;
        long last, blockFrom;
        long? quietFrom;
        double cpuSum, diskSum;

        /// <summary>When the computer had nothing more to do; null = not yet.</summary>
        public long? Calm;
        /// <summary>A disk said how busy it was at least once.</summary>
        public bool SawDisk;

        public BootRunWatch(long signIn, long firstMs)
        {
            this.signIn = signIn;
            last = blockFrom = firstMs;
        }

        /// <summary>
        /// The whole table of processes. One born since the sign-in is counted from its birth, so also what it used before the
        /// first reading. One that ran before is counted from the first reading: with fast startup, and after signing out,
        /// its counters go back days. The answer: the ones not seen before.
        /// </summary>
        public List<BootProcess> Processes(Dictionary<long, ProcessState> now)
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
                    bool older = p.Created < signIn;
                    b.Before = older && first ? p : new ProcessState();
                    if (!older) b.StartedMs = (p.Created - signIn) / 10000;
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

        /// <summary>How busy the computer was since the previous reading, 0–100; `disk`: the busiest one, null = none answered.</summary>
        public void Load(long t, double cpu, double? disk)
        {
            if (t <= last) return;
            points.Add(new JObj().Set("t", t).Set("cpu", Math.Round(cpu, 1)).Set("disk", disk == null ? null : (object)Math.Round(disk.Value, 1)));
            if (disk != null) SawDisk = true;
            cpuSum += cpu * (t - last);
            diskSum += (disk ?? 0) * (t - last);
            last = t;
            if (t - blockFrom < BlockMs) return;
            bool quiet = cpuSum / (t - blockFrom) < Quiet && diskSum / (t - blockFrom) < Quiet;
            if (!quiet) quietFrom = null;
            else if (quietFrom == null) quietFrom = blockFrom;
            if (quietFrom != null && t - quietFrom.Value >= CalmMs && Calm == null) Calm = quietFrom;
            blockFrom = t;
            cpuSum = diskSum = 0;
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

        public static JObj Row(BootProcess p, string name, List<string> services)
        {
            return new JObj().Set("pid", p.Last.Pid).Set("born", p.Last.Created.ToString(CultureInfo.InvariantCulture)).Set("name", name).Set("program", p.Program)
                .Set("cpuMs", p.CpuMs).Set("readBytes", p.Read).Set("writtenBytes", p.Written).Set("memory", p.Memory)
                .Set("startedMs", p.StartedMs).Set("ended", p.Ended).Set("services", services);
        }

        public JObj Result(long at, long? startedAt, long firstMs, int cores, List<object> rows, List<object> gaps)
        {
            return new JObj().Set("format", 1).Set("at", at).Set("startedAt", startedAt).Set("firstMs", firstMs).Set("calmMs", Calm).Set("lengthMs", last)
                .Set("cores", cores).Set("points", points).Set("rows", rows).Set("gaps", gaps);
        }

        /// <summary>
        /// The start of Windows this sign-in came after, ms UTC, as its log says: with fast startup the time Windows woke its
        /// core. Coming back from hibernation is no start. null = the log does not say.
        /// </summary>
        public static long? StartBefore(long signIn, LogQuestion ask)
        {
            long? at = null;
            ask("System", "*[System[Provider[@Name='Microsoft-Windows-Kernel-Boot'] and EventID=27]]", 20, delegate(LogEvent e)
            {
                long? kind = e.Number("BootType");
                if (at == null && kind != null && kind != 2 && e.At <= signIn) at = e.At;
            });
            return at;
        }
    }
}
