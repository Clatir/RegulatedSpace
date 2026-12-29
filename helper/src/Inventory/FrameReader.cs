// The frames of the game for a recording (D55): asks the service for them while the recording lasts, and keeps those of the
// program in front. A thread and a connection of its own: whatever goes wrong here, the recording goes on and says why there
// are no frames.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class FrameReader
    {
        const int StepMs = 250, TakeEvery = 2, KeepMs = 122000, ConnectMs = 30000, AgainMs = 3000, Attempts = 5, LateMs = 2500;

        delegate bool WindowVisitor(IntPtr window, IntPtr data);

        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, WindowVisitor visit, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);

        /// <summary>Whether frames are recorded now, and why not or not all.</summary>
        public static Action<bool, string> Changed;

        readonly object gate = new object();
        readonly FrameTrack track = new FrameTrack(KeepMs);
        readonly long startedAt;
        readonly long ownWindow = ParentOf();
        readonly ManualResetEvent stop = new ManualResetEvent(false);
        readonly Thread thread;
        Stream pipe;
        /// <summary>`missing`: why some frames are not here; it stays true whatever comes after.</summary>
        string why, missing;
        bool on;
        long front;
        /// <summary>ms of the newest frame of any program; how far the reading has come.</summary>
        double reached = -1;

        /// <summary>`startedAt`: the performance counter at the zero of the recording's time.</summary>
        public FrameReader(long startedAt)
        {
            this.startedAt = startedAt;
            thread = new Thread(Run);
            thread.IsBackground = true;
            thread.Start();
        }

        public string Why { get { lock (gate) return why; } }
        /// <summary>The process in front, 0 = none that counts.</summary>
        public long Front { get { return Interlocked.Read(ref front); } }

        public List<object> Rows(double from, double to, Dictionary<long, bool> used) { lock (gate) return track.Rows(from, to, used); }

        /// <summary>Waits a moment for the frames up to this time, if any come at all.</summary>
        public void CatchUp(double t)
        {
            Stopwatch time = Stopwatch.StartNew();
            while (time.ElapsedMilliseconds < LateMs)
            {
                lock (gate) if (!on || reached < 0 || reached >= t) return;
                Thread.Sleep(50);
            }
        }

        public void Stop()
        {
            stop.Set();
            if (thread.Join(AgainMs)) return;
            // The service does not answer: closing the connection says the same to it.
            Stream p;
            lock (gate) p = pipe;
            try { if (p != null) p.Dispose(); }
            catch (IOException) { }
        }

        void Say(bool now, string reason)
        {
            lock (gate)
            {
                if (on == now && why == reason) return;
                on = now;
                why = reason;
            }
            if (Changed != null && !stop.WaitOne(0)) Changed(now, reason);
        }

        void Run()
        {
            for (int i = 1; ; i++)
            {
                try
                {
                    if (!Session() || i == Attempts) return;
                }
                catch (Refusal e)
                {
                    bool old = e.Code == Codes.Unknown;
                    Say(false, old ? "Klatek gier nie ma w nagraniu, bo zainstalowany pomocnik jest starszy niż program. Zaktualizuj go w Ustawieniach." : "Klatek gier nie ma w nagraniu. " + e.Message);
                    // Another run of the program is only just ending.
                    if (e.Code != Codes.Busy || i == Attempts) return;
                }
                catch (Exception e)
                {
                    // Also when the connection was closed here.
                    if (stop.WaitOne(0)) return;
                    bool broken = e is IOException || e is InvalidOperationException || e is OperationCanceledException;
                    missing = "Nagrywanie klatek gier przerwało się na chwilę, więc części brakuje.";
                    Say(false, "Nagrywanie klatek gier przerwało się. " + (broken ? "Usługa pomocnika przerwała połączenie." : e.Message));
                    if (!broken || i == Attempts) return;
                }
                if (stop.WaitOne(AgainMs)) return;
            }
        }

        /// <summary>One connection from beginning to end; false = it ended for good.</summary>
        bool Session()
        {
            using (Stream p = PipeLink.Connect(ConnectMs))
            {
                lock (gate) pipe = p;
                try
                {
                    LineReader answers = new LineReader(p);
                    long id = 0, from = 0;
                    Ask(p, answers, ++id, new JObj().Set("cmd", "frames.start"));
                    Say(true, missing);
                    for (int step = 0; !stop.WaitOne(StepMs); step++)
                    {
                        Look();
                        if (step % TakeEvery != 0) continue;
                        Dictionary<string, object> r = Ask(p, answers, ++id, new JObj().Set("cmd", "frames.take").Set("from", from));
                        from = Json.Long(r, "next", from);
                        object rows;
                        if (r.TryGetValue("rows", out rows)) Keep(rows as List<object>);
                        bool ended = Json.Bool(r, "ended", false);
                        missing = Json.Str(r, "why") ?? missing;
                        Say(!ended, missing);
                        if (ended) break;
                    }
                    Ask(p, answers, ++id, new JObj().Set("cmd", "frames.stop"));
                    return false;
                }
                finally { lock (gate) pipe = null; }
            }
        }

        static Dictionary<string, object> Ask(Stream p, LineReader answers, long id, JObj call)
        {
            byte[] b = Lines.Bytes(Json.Write(call.Set("id", id)));
            p.Write(b, 0, b.Length);
            string line;
            while ((line = answers.Read()) != null)
            {
                Dictionary<string, object> r = Json.ParseObject(line);
                if (Json.Long(r, "re", -1) != id) continue;
                if (!Json.Bool(r, "ok", false)) throw new Refusal(Json.Str(r, "code") ?? Codes.Failed, Json.Str(r, "error") ?? "");
                return r;
            }
            throw new IOException();
        }

        double Ms(double counter) { return (counter - startedAt) * 1000.0 / Stopwatch.Frequency; }

        void Keep(List<object> rows)
        {
            if (rows == null) return;
            lock (gate)
                foreach (object row in rows)
                {
                    List<object> x = row as List<object>;
                    if (x == null || x.Count != 4) continue;
                    double t = Ms((double)x[0]);
                    track.Add(t, (long)(double)x[1], (double)x[2], (double)x[3]);
                    reached = Math.Max(reached, t);
                }
        }

        void Look()
        {
            long pid = InFront();
            Interlocked.Exchange(ref front, pid);
            lock (gate) track.InFront(Ms(Stopwatch.GetTimestamp()), pid);
        }

        /// <summary>The desktop, the taskbar and this program's own window are not what a recording is about.</summary>
        long InFront()
        {
            IntPtr w = GetForegroundWindow();
            uint pid, shell;
            if (w == IntPtr.Zero || GetWindowThreadProcessId(w, out pid) == 0) return 0;
            GetWindowThreadProcessId(GetShellWindow(), out shell);
            if (pid == shell || pid == ownWindow) return 0;
            StringBuilder name = new StringBuilder(64);
            GetClassName(w, name, name.Capacity);
            if (name.ToString() != "ApplicationFrameWindow") return pid;
            // A game from the Store: the frame of its window belongs to Windows, what is inside to the game.
            uint inside = 0;
            EnumChildWindows(w, delegate(IntPtr child, IntPtr data)
            {
                uint of;
                if (GetWindowThreadProcessId(child, out of) != 0 && of != pid) inside = of;
                return inside == 0;
            }, IntPtr.Zero);
            return inside;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct PROCESS_BASIC_INFORMATION
        {
            public IntPtr ExitStatus, Peb, Affinity, Priority, Pid, Parent;
        }

        [DllImport("ntdll.dll")]
        static extern int NtQueryInformationProcess(IntPtr process, int what, out PROCESS_BASIC_INFORMATION info, int size, out int returned);

        /// <summary>The window that started this agent.</summary>
        static long ParentOf()
        {
            PROCESS_BASIC_INFORMATION b;
            int got;
            return NtQueryInformationProcess(Native.GetCurrentProcess(), 0, out b, Marshal.SizeOf(typeof(PROCESS_BASIC_INFORMATION)), out got) == 0 ? b.Parent.ToInt64() : 0;
        }
    }
}
