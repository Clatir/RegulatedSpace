// rs-agent.exe as the scheduler starts it once, at the first sign-in after „Zmierz następny start” (docs/kontrakty.md 10, D51):
// without a window and without anybody to talk to. It watches until the computer is calm, five minutes at most, writes the
// result where the window reads it, and tells the service that the task may go.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class BootRun
    {
        /// <summary>A reading a second costs a fraction of a percent of the processor.</summary>
        const int StepMs = 1000;
        const int ConnectMs = 30000, AnswerMs = 15000;
#if RS_TEST
        static bool allIsQuiet;
        /// <summary>When what happened, for the test of the clock: ms of the stopwatch of Windows, and of its clock.</summary>
        static readonly List<string> Trace = new List<string>();
        static void Mark(string what)
        {
            Trace.Add(what + " " + Stopwatch.GetTimestamp() * 1000 / Stopwatch.Frequency + " " + DateTime.UtcNow.ToString("o"));
        }
#endif

        [StructLayout(LayoutKind.Sequential)]
        struct LSA_UNICODE_STRING
        {
            public ushort Length, Room;
            public IntPtr Text;
        }

        /// <summary>SECURITY_LOGON_SESSION_DATA as far as the time of the sign-in.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct LOGON_SESSION
        {
            public uint Size, IdLow;
            public int IdHigh;
            public LSA_UNICODE_STRING User, Domain, Package;
            public uint Type, Session;
            public IntPtr Sid;
            public long LogonTime;
        }

        [DllImport("secur32.dll")]
        static extern uint LsaGetLogonSessionData(ref long id, out IntPtr data);
        [DllImport("secur32.dll")]
        static extern uint LsaFreeReturnBuffer(IntPtr buffer);
        [DllImport("advapi32.dll", SetLastError = true)]
        static extern bool GetTokenInformation(IntPtr token, int what, byte[] info, int size, out int needed);

        /// <summary>The number of the measurement is all it is told; everything else it finds itself.</summary>
        public static int Run(string[] args)
        {
            if (args.Length != 2 || !Tickets.ValidId(args[1])) return BootRunTask.CodeBroken;
            string outcome;
            try { outcome = Measure(args[1]); }
            catch (Exception) { outcome = BootRunTask.Broken; }
            // Without an answer the service finds the exit code of this task at its next start.
            try { Tell(args[1], outcome); }
            catch (Refusal) { }
            catch (IOException) { }
            catch (Win32Exception) { }
            return BootRunTask.CodeOf(outcome);
        }

        static string Measure(string id)
        {
            string file, part;
            FileStream to;
            try
            {
                string folder = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.Create);
                if (folder.Length == 0) return BootRunTask.NoPlace;
                folder += "\\" + Names.Folder + "\\boot-run";
                Directory.CreateDirectory(folder);
#if RS_TEST
                allIsQuiet = File.Exists(folder + "\\cisza");
#endif
                file = folder + "\\" + id + ".json";
                part = file + ".part";
                if (File.Exists(file)) return BootRunTask.Saved;
                if (File.Exists(part)) return BootRunTask.Second;
                // From now on this measurement has begun, and nothing begins it again.
                to = new FileStream(part, FileMode.CreateNew, FileAccess.Write, FileShare.Read);
#if RS_TEST
                Mark("part");
#endif
            }
            catch (IOException) { return BootRunTask.NoPlace; }
            catch (UnauthorizedAccessException) { return BootRunTask.NoPlace; }
            using (to)
            {
                string error = null;
                byte[] b;
                try { b = Lines.Bytes(Json.Write(Watch())); }
                catch (Exception e)
                {
                    // Nobody is there to hear it: the window writes it down in its log when it finds the file.
                    error = e.ToString();
                    b = Lines.Bytes(error);
                }
                try
                {
                    to.Write(b, 0, b.Length);
                    to.Flush(true);
                }
                catch (IOException) { return BootRunTask.NoPlace; }
                if (error != null) return BootRunTask.Broken;
            }
#if RS_TEST
            File.WriteAllLines(Path.GetDirectoryName(file) + "\\slad.txt", Trace.ToArray());
#endif
            try { File.Move(part, file); }
            catch (IOException) { return BootRunTask.NoPlace; }
            catch (UnauthorizedAccessException) { return BootRunTask.NoPlace; }
            return BootRunTask.Saved;
        }

        static JObj Watch()
        {
            List<object> gaps = new List<object>();
            List<DiskMeter.Drive> drives = new List<DiskMeter.Drive>();
            try
            {
                int dumb = DiskMeter.Open(drives);
                long signIn = SignIn() ?? 0, began = DateTime.UtcNow.ToFileTimeUtc(), working = CpuTimes.Awake();
                Stopwatch clock = Stopwatch.StartNew();
#if RS_TEST
                Mark("poczatek");
#endif
                BootRunWatch w = new BootRunWatch(signIn, began, drives.Count);
#if RS_TEST
                if (allIsQuiet) w.AllIsQuiet();
#endif
                if (!w.KnowsSignIn) gaps.Add(signIn > 0 ? BootRunWatch.SetBack : "Windows nie podał, kiedy było zalogowanie, więc czas liczy się od pierwszego odczytu.");
                CpuTimes cpu = CpuTimes.Read();
                foreach (DiskMeter.Drive d in drives) d.Before = DiskMeter.Performance(d.Handle);
                See(w, ProcessTable.Read(), 0);
                long last = 0, awake = CpuTimes.Awake() - clock.ElapsedMilliseconds;
                while (w.Calm == null && last < BootRunTask.MostMs)
                {
                    Thread.Sleep(StepMs);
                    long now = clock.ElapsedMilliseconds, awakeNow = CpuTimes.Awake();
                    string broken = BootRunWatch.Broken(now - last, awakeNow - awake);
                    if (broken != null) { gaps.Add(broken); break; }
                    CpuTimes cpuNow = CpuTimes.Read();
                    double?[] busy = new double?[drives.Count];
                    for (int i = 0; i < busy.Length; i++)
                    {
                        byte[] before = drives[i].Before, after = DiskMeter.Performance(drives[i].Handle);
                        if (after == null) continue;
                        // After a silent reading the next one tells of the whole time since the last answer.
                        drives[i].Before = after;
                        if (before != null) busy[i] = DiskMeter.Busy(before, after);
                    }
                    See(w, ProcessTable.Read(), now);
                    w.Load(now, CpuTimes.Busy(cpu, cpuNow), busy);
                    cpu = cpuNow;
                    last = now;
                    awake = awakeNow;
                }
                LogQuestion log = EventLogs.Questions();
                // Windows often sets its clock right in the first minutes, and nobody knows then by which one the sign-in was written down.
                string doubt = !w.KnowsSignIn ? null : BootRunWatch.ClockSet(began, DateTime.UtcNow.ToFileTimeUtc(), clock.ElapsedMilliseconds) ? BootRunWatch.SetMeanwhile : w.Doubt(working, log);
#if RS_TEST
                Mark("powod=" + (doubt == null ? "brak" : doubt == BootRunWatch.SetMeanwhile ? "stoper" : "dziennik-albo-licznik"));
#endif
                if (doubt != null)
                {
                    w.ForgetSignIn();
                    gaps.Add(doubt);
                }
                w.DiskGaps(gaps, dumb);
                List<object> rows = Rows(w);
                return w.Result(Tickets.NowMs(), w.Start(log), Environment.ProcessorCount, rows, gaps);
            }
            finally { foreach (DiskMeter.Drive d in drives) d.Dispose(); }
        }

        /// <summary>The file of a process is asked for at once: after its end nobody knows it.</summary>
        static void See(BootRunWatch w, Dictionary<long, ProcessState> now, long t)
        {
            foreach (BootProcess p in w.Processes(now, t)) if (p.Last.Pid != 4) p.Program = KnownProcesses.ImageName(p.Last.Pid);
        }

        /// <summary>Names, and what the hosts of services were running: only after the measurement, as it reads the files of the programs.</summary>
        static List<object> Rows(BootRunWatch w)
        {
            Dictionary<long, List<string>> services = null;
            try { services = ServiceList.ByProcess(); }
            catch (Win32Exception) { }
            List<object> rows = new List<object>();
            foreach (BootProcess p in w.Most())
            {
                List<string> own = null;
                bool host = string.Equals(p.Last.Name, "svchost.exe", StringComparison.OrdinalIgnoreCase);
                if (!host) own = new List<string>();
                else if (services != null && !p.Ended) services.TryGetValue(p.Last.Pid, out own);
                rows.Add(w.Row(p, p.Last.Pid == 4 ? "System" : ProgramFile.Title(p.Program) ?? ProcessTable.ShownName(p.Last), own));
            }
            return rows;
        }

        /// <summary>When this account signed in, 100 ns UTC; the unlocking of the screen does not count. null = Windows does not say.</summary>
        static long? SignIn()
        {
            const int TokenStatistics = 10;
            byte[] b = new byte[64];
            int needed;
            using (System.Security.Principal.WindowsIdentity me = System.Security.Principal.WindowsIdentity.GetCurrent())
                if (!GetTokenInformation(me.Token, TokenStatistics, b, b.Length, out needed)) return null;
            // TOKEN_STATISTICS: the token's own number at 0, that of the sign-in at 8.
            long id = BitConverter.ToInt64(b, 8);
            IntPtr data;
            if (LsaGetLogonSessionData(ref id, out data) != 0 || data == IntPtr.Zero) return null;
            try { return ((LOGON_SESSION)Marshal.PtrToStructure(data, typeof(LOGON_SESSION))).LogonTime; }
            finally { LsaFreeReturnBuffer(data); }
        }

        static void Tell(string id, string outcome)
        {
            using (NamedPipeClientStream s = PipeLink.Connect(ConnectMs))
            {
                byte[] b = Lines.Bytes(Json.Write(new JObj().Set("id", 1).Set("cmd", "bootrun.done").Set("run", id).Set("outcome", outcome)));
                s.Write(b, 0, b.Length);
                s.Flush();
                // The service acts as the client while the client is there, so the answer is waited for.
                Thread t = new Thread(delegate() { try { new LineReader(s).Read(); } catch (Exception) { } });
                t.IsBackground = true;
                t.Start();
                t.Join(AnswerMs);
            }
        }
    }
}
