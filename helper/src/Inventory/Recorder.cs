// rec.start, rec.mark, rec.stop: the last two minutes of what the computer was doing, read every 250 ms (D21). Everything
// comes from Windows' own counters: nothing is put into other programs and nothing is drawn over them (spec. 6).
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class Recorder
    {
        const int StepMs = 250, KeepMs = 120000, MaxDisks = 32, SleptMs = 1000;
        const uint IOCTL_DISK_PERFORMANCE = 0x70020;

        sealed class Sample
        {
            public long T, Late, MemoryUsed, GpuMemory = -1;
            public int[] Cpu;
            public double Interrupts, HardFaults;
            public int Gpu = -1;
            public List<object> Disks = new List<object>();
            public List<object> Top = new List<object>();
            public List<long> Pids = new List<long>();
        }

        sealed class Drive : IDisposable
        {
            public string Name;
            public SafeFileHandle Handle;
            public byte[] Before;
            public void Dispose() { Handle.Dispose(); }
        }

        static readonly object Gate = new object();
        static readonly Queue<Sample> Ring = new Queue<Sample>();
        /// <summary>Every process the readings name, as it was last seen.</summary>
        static readonly Dictionary<long, ProcessState> Seen = new Dictionary<long, ProcessState>();
        static Thread thread;
        static volatile bool stop;
        static long startedAt, memoryTotal;
        static System.Diagnostics.Stopwatch clock;
        static string gpuName, broken;
        /// <summary>null = the frames of games are switched off.</summary>
        static FrameReader frames;

        public static void Start(JObj r, bool withFrames)
        {
            lock (Gate)
            {
                if (thread != null) throw new Refusal(Codes.Busy, "Nagrywanie już trwa.");
                Ring.Clear();
                Seen.Clear();
                broken = null;
                stop = false;
                long used;
                ProcessTable.Memory(out memoryTotal, out used);
                startedAt = (DateTime.UtcNow.Ticks - 621355968000000000) / 10000;
                clock = System.Diagnostics.Stopwatch.StartNew();
                frames = withFrames ? new FrameReader(System.Diagnostics.Stopwatch.GetTimestamp()) : null;
                thread = new Thread(Run);
                thread.IsBackground = true;
                // The recorder has to notice a stalled computer, so it goes before the programs it watches.
                thread.Priority = ThreadPriority.Highest;
                thread.Start();
                r.Set("startedAt", startedAt);
            }
        }

        public static void Stop()
        {
            Thread t;
            FrameReader f;
            lock (Gate)
            {
                t = thread;
                f = frames;
                frames = null;
                stop = true;
            }
            if (f != null) f.Stop();
            if (t != null) t.Join(5000);
            lock (Gate)
            {
                thread = null;
                Ring.Clear();
                Seen.Clear();
            }
        }

        /// <summary>Writes what the ring holds and goes on recording.</summary>
        public static void Mark(JObj r, string file)
        {
            if (string.IsNullOrEmpty(file) || !Path.IsPathRooted(file)) throw new Refusal(Codes.Argument, "Brak miejsca na nagranie.");
            JObj recording;
            List<ProcessState> named = new List<ProcessState>();
            FrameReader f;
            long marked;
            lock (Gate)
            {
                f = frames;
                marked = clock == null ? 0 : clock.ElapsedMilliseconds;
            }
            // The frames come a moment after they were shown, and the ones just before the shortcut are those it was pressed for.
            if (f != null) f.CatchUp(marked);
            lock (Gate)
            {
                if (broken != null) throw new Refusal(Codes.Failed, "Nagrywanie przerwał błąd: " + broken);
                if (thread == null) throw new Refusal(Codes.Missing, "Nagrywanie nie trwa.");
                List<object> samples = new List<object>();
                Dictionary<long, bool> used = new Dictionary<long, bool>();
                foreach (Sample s in Ring)
                {
                    if (s.T > marked + StepMs) break;
                    foreach (long pid in s.Pids) used[pid] = true;
                    samples.Add(new JObj().Set("t", s.T).Set("late", s.Late).Set("cpu", s.Cpu).Set("interrupts", s.Interrupts).Set("memoryUsed", s.MemoryUsed)
                        .Set("hardFaults", s.HardFaults).Set("disks", s.Disks).Set("gpuBusy", s.Gpu < 0 ? null : (object)s.Gpu).Set("gpuMemoryUsed", s.GpuMemory < 0 ? null : (object)s.GpuMemory).Set("top", s.Top));
                }
                List<object> shown = f == null || samples.Count == 0 ? new List<object>() : f.Rows(Ring.Peek().T - StepMs, marked + StepMs, used);
                JObj names = new JObj();
                foreach (long pid in used.Keys)
                {
                    if (!Seen.ContainsKey(pid)) continue;
                    named.Add(Seen[pid]);
                    names.Set(Number(pid), ShownName(Seen[pid]));
                }
                recording = new JObj().Set("format", 1).Set("startedAt", startedAt).Set("markedAt", marked).Set("memoryTotal", memoryTotal)
                    .Set("cores", Environment.ProcessorCount).Set("gpu", gpuName).Set("processes", names).Set("samples", samples);
                if (f != null) recording.Set("frames", new JObj().Set("rows", shown).Set("why", f.Why));
            }
            // Outside the lock: the readings do not wait for it.
            recording.Set("origins", Origins(named));
            using (FileStream to = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                byte[] b = new UTF8Encoding(false).GetBytes(Json.Write(recording));
                to.Write(b, 0, b.Length);
            }
            r.Set("file", file);
        }

        static string Number(long pid) { return pid.ToString(System.Globalization.CultureInfo.InvariantCulture); }

        /// <summary>
        /// Which process each number was, so that later the window does not take another one for it: when it was made and,
        /// while it is still there, its file. Asked once, when the recording is saved, never while it measures.
        /// </summary>
        static JObj Origins(List<ProcessState> named)
        {
            JObj r = new JObj();
            foreach (ProcessState p in named)
            {
                JObj one = new JObj().Set("born", HeldProcess.Text(p.Created));
                bool denied;
                using (HeldProcess h = HeldProcess.ToLook(p.Pid, out denied))
                {
                    string program = h == null || h.Born != p.Created ? null : h.Program;
                    if (program != null) one.Set("program", program);
                }
                r.Set(Number(p.Pid), one);
            }
            return r;
        }

        /// <summary>The recording ended by itself; the window would otherwise go on saying that it lasts.</summary>
        public static Action<string> Failed;

        static void Run()
        {
            List<Drive> drives = new List<Drive>();
            Nvml nvml = null;
            try
            {
                nvml = Nvml.Open();
                gpuName = nvml == null ? null : nvml.Name(0);
                for (int i = 0; i < MaxDisks; i++) Open(i, drives);
                CpuTimes cpu = CpuTimes.Read();
                Dictionary<long, ProcessState> before = ProcessTable.Read();
                foreach (Drive d in drives) d.Before = Performance(d.Handle);
                long last = clock.ElapsedMilliseconds, due = last + StepMs, awake = Awake();
                while (!stop)
                {
                    int wait = (int)(due - clock.ElapsedMilliseconds);
                    if (wait > 0) Thread.Sleep(wait);
                    if (stop) return;
                    long now = clock.ElapsedMilliseconds, awakeNow = Awake();
                    if (now - last - (awakeNow - awake) > SleptMs)
                    {
                        // The computer slept: that is no stall, and what was before it says nothing about the time after.
                        lock (Gate) Ring.Clear();
                        cpu = CpuTimes.Read();
                        before = ProcessTable.Read();
                        foreach (Drive d in drives) d.Before = Performance(d.Handle);
                        last = clock.ElapsedMilliseconds;
                        due = last + StepMs;
                        awake = Awake();
                        continue;
                    }
                    awake = awakeNow;
                    Sample s = new Sample();
                    s.T = now;
                    s.Late = Math.Max(0, now - due);
                    double seconds = Math.Max(1, now - last) / 1000.0;
                    CpuTimes cpuNow = CpuTimes.Read();
                    Processor(s, cpu, cpuNow);
                    cpu = cpuNow;
                    long total;
                    ProcessTable.Memory(out total, out s.MemoryUsed);
                    Dictionary<long, ProcessState> after = ProcessTable.Read();
                    Dictionary<long, int> gpu = null;
                    if (nvml != null)
                    {
                        s.Gpu = nvml.Busy(0) ?? -1;
                        s.GpuMemory = nvml.MemoryUsed(0) ?? -1;
                        gpu = nvml.Processes(0);
                    }
                    Processes(s, before, after, gpu, seconds);
                    before = after;
                    foreach (Drive d in drives) Disk(s, d);
                    lock (Gate)
                    {
                        foreach (long pid in s.Pids) Seen[pid] = after[pid];
                        ProcessState front;
                        if (frames != null && after.TryGetValue(frames.Front, out front)) Seen[front.Pid] = front;
                        Ring.Enqueue(s);
                        while (Ring.Count > 0 && now - Ring.Peek().T > KeepMs) Ring.Dequeue();
                    }
                    last = now;
                    // After a stall the readings go on from now, not in a burst that would catch up.
                    due = Math.Max(due + StepMs, clock.ElapsedMilliseconds + StepMs / 2);
                }
            }
            catch (Exception e)
            {
                // The agent itself has to stay alive.
                FrameReader f;
                lock (Gate)
                {
                    broken = e.Message;
                    thread = null;
                    f = frames;
                    frames = null;
                }
                if (f != null) f.Stop();
                if (Failed != null) Failed(e.Message);
            }
            finally
            {
                foreach (Drive d in drives) d.Dispose();
                if (nvml != null) nvml.Dispose();
            }
        }

        static long Awake()
        {
            ulong time;
            Native.QueryUnbiasedInterruptTime(out time);
            return (long)(time / 10000);
        }

        static string ShownName(ProcessState p)
        {
            if (p.Pid == 4) return "System";
            return p.Name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? p.Name.Substring(0, p.Name.Length - 4) : p.Name;
        }

        static void Processor(Sample s, CpuTimes a, CpuTimes b)
        {
            s.Cpu = new int[b.All.Length];
            for (int i = 0; i < s.Cpu.Length; i++)
            {
                long all = b.All[i] - a.All[i];
                s.Cpu[i] = all <= 0 ? 0 : (int)Math.Round(100 - CpuTimes.Share(b.Idle[i] - a.Idle[i], all));
                s.Interrupts = Math.Max(s.Interrupts, Math.Round(CpuTimes.Share(b.Interrupts[i] - a.Interrupts[i], all), 1));
            }
        }

        sealed class Use
        {
            public ProcessState P;
            public double Cpu, Read, Write, Faults;
            public int Gpu = -1;
            public bool Picked;
        }

        static void Processes(Sample s, Dictionary<long, ProcessState> before, Dictionary<long, ProcessState> after, Dictionary<long, int> gpu, double seconds)
        {
            List<Use> uses = new List<Use>();
            foreach (ProcessState p in after.Values)
            {
                ProcessState b;
                bool born = !before.TryGetValue(p.Pid, out b) || b.Created != p.Created;
                if (born) b = new ProcessState();
                Use u = new Use();
                u.P = p;
                u.Cpu = Math.Min(100, Math.Max(0, (p.CpuTicks - b.CpuTicks) / 1e5 / seconds / Environment.ProcessorCount));
                u.Read = Math.Max(0, p.ReadBytes - b.ReadBytes) / seconds;
                u.Write = Math.Max(0, p.WriteBytes - b.WriteBytes) / seconds;
                // The counter is 32-bit and goes round.
                u.Faults = born ? p.HardFaults / seconds : unchecked((uint)(p.HardFaults - b.HardFaults)) / seconds;
                int g;
                if (gpu != null) u.Gpu = gpu.TryGetValue(p.Pid, out g) ? g : 0;
                s.HardFaults += u.Faults;
                uses.Add(u);
            }
            s.HardFaults = Math.Round(s.HardFaults);
            Pick(uses, 8, 0.5, delegate(Use u) { return u.Cpu; });
            Pick(uses, 5, 100000, delegate(Use u) { return u.Read + u.Write; });
            Pick(uses, 4, 5, delegate(Use u) { return u.Faults; });
            Pick(uses, 4, 1, delegate(Use u) { return u.Gpu; });
            // The one that holds the most memory: who fills it is seen only by its size.
            Pick(uses, 3, 1, delegate(Use u) { return u.P.PrivateBytes; });
            foreach (Use u in uses)
            {
                if (!u.Picked) continue;
                s.Pids.Add(u.P.Pid);
                s.Top.Add(new object[] { u.P.Pid, Math.Round(u.Cpu, 1), u.P.PrivateBytes, (long)u.Read, (long)u.Write, (long)u.Faults, u.Gpu });
            }
        }

        static void Pick(List<Use> uses, int count, double least, Func<Use, double> by)
        {
            uses.Sort(delegate(Use a, Use b) { return by(b).CompareTo(by(a)); });
            for (int i = 0; i < Math.Min(count, uses.Count) && by(uses[i]) >= least; i++) uses[i].Picked = true;
        }

        static void Open(int number, List<Drive> drives)
        {
            SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + number, 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero);
            if (h.IsInvalid || Performance(h) == null) { h.Dispose(); return; }
            Drive d = new Drive();
            d.Handle = h;
            d.Name = Sensors.DiskName(h, number);
            drives.Add(d);
        }

        static byte[] Performance(SafeFileHandle h)
        {
            byte[] b = new byte[96];
            int got;
            return Native.DeviceIoControl(h, IOCTL_DISK_PERFORMANCE, null, 0, b, b.Length, out got, IntPtr.Zero) ? b : null;
        }

        /// <summary>DISK_PERFORMANCE: read time at 16, write time 24, idle time 32, reads 40, writes 44, queue 48, the time of the reading 56.</summary>
        static void Disk(Sample s, Drive d)
        {
            byte[] a = d.Before, b = Performance(d.Handle);
            if (b == null) return;
            d.Before = b;
            if (a == null) return;
            long query = BitConverter.ToInt64(b, 56) - BitConverter.ToInt64(a, 56), idle = BitConverter.ToInt64(b, 32) - BitConverter.ToInt64(a, 32);
            long time = BitConverter.ToInt64(b, 16) - BitConverter.ToInt64(a, 16) + BitConverter.ToInt64(b, 24) - BitConverter.ToInt64(a, 24);
            long count = (uint)(BitConverter.ToInt32(b, 40) - BitConverter.ToInt32(a, 40)) + (long)(uint)(BitConverter.ToInt32(b, 44) - BitConverter.ToInt32(a, 44));
            s.Disks.Add(new JObj().Set("name", d.Name).Set("queue", (long)BitConverter.ToUInt32(b, 48)).Set("busy", query <= 0 ? 0 : Math.Round(100 - CpuTimes.Share(idle, query)))
                .Set("msPerIo", count == 0 ? 0 : Math.Round(Math.Max(0, time) / 1e4 / count, 2)));
        }
    }
}
