// processes.sample: what uses the processor, memory and disk right now (D16): the difference of two readings of the table of
// processes (ProcessTable.cs).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Threading;

namespace RegulatedSpace
{
    public static partial class ProcessTable
    {
        static string Shown(ProcessState p, KnownProcess k)
        {
            return p.Pid != 4 && k.Title != null ? k.Title : ShownName(p);
        }

        /// <summary>null = Windows does not say; the sample is worth showing without it.</summary>
        static Dictionary<long, List<string>> Services()
        {
            try { return ServiceList.ByProcess(); }
            catch (Win32Exception e)
            {
                Log.Warn("usługi procesów: " + e.Message);
                return null;
            }
        }

        public static void Sample(JObj r, int ms)
        {
            ms = Math.Max(500, Math.Min(5000, ms));
            CpuTimes cpuBefore = CpuTimes.Read();
            Dictionary<long, ProcessState> before = Read();
            System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
            Thread.Sleep(ms);
            Dictionary<long, ProcessState> after = Read();
            double seconds = clock.Elapsed.TotalSeconds;
            CpuTimes cpuAfter = CpuTimes.Read();
            Dictionary<long, List<string>> services = Services();
            Dictionary<long, KnownProcess> known = KnownProcesses.Of(after);
            Dictionary<long, List<IntPtr>> windows = ProgramWindows.All();
            List<object> rows = new List<object>();
            foreach (ProcessState p in after.Values)
            {
                ProcessState b;
                // A process born in between has used what it shows; one with a used-again number is another process.
                if (!before.TryGetValue(p.Pid, out b) || b.Created != p.Created) b = new ProcessState();
                KnownProcess k = known[p.Pid];
                List<IntPtr> own;
                List<string> inside = null;
                bool host = string.Equals(p.Name, "svchost.exe", StringComparison.OrdinalIgnoreCase);
                if (host && services != null) services.TryGetValue(p.Pid, out inside);
                rows.Add(new JObj().Set("pid", p.Pid).Set("born", HeldProcess.Text(p.Created)).Set("name", Shown(p, k)).Set("program", k.Program)
                    .Set("publisher", k.Maker.Name).Set("protected", k.Guard == null ? null : k.Guard.ToJson()).Set("unread", k.Unread).Set("windows", windows.TryGetValue(p.Pid, out own) ? own.Count : 0)
                    .Set("endable", k.Answer.Endable).Set("why", k.Answer.Why).Set("service", k.Service).Set("services", host ? (object)inside : new List<string>())
                    .Set("cpuPercent", Math.Round(Math.Min(100, Math.Max(0, (p.CpuTicks - b.CpuTicks) / 1e5 / seconds / Environment.ProcessorCount)), 2))
                    .Set("memoryBytes", p.PrivateBytes)
                    .Set("readBytesPerSec", (long)(Math.Max(0, p.ReadBytes - b.ReadBytes) / seconds))
                    .Set("writeBytesPerSec", (long)(Math.Max(0, p.WriteBytes - b.WriteBytes) / seconds)));
            }
            long total, used;
            Memory(out total, out used);
            r.Set("at", (DateTime.UtcNow.Ticks - 621355968000000000) / 10000).Set("ms", (long)(seconds * 1000))
                .Set("cpuPercent", Math.Round(CpuTimes.Busy(cpuBefore, cpuAfter), 2)).Set("memoryUsed", used).Set("memoryTotal", total).Set("rows", rows);
        }
    }
}
