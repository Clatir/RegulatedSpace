// The frames of the game for a recording (D55): asks the service for them while the recording lasts, and keeps those of the
// program in front. A thread and a connection of its own: whatever goes wrong here, the recording goes on and says why there
// are no frames.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class FrameReader
    {
        const int StepMs = 250, TakeEvery = 2, KeepMs = 122000, ConnectMs = 30000, AgainMs = 3000, StopMs = 3000;
        /// <summary>So many tries one after another; what broke after a good while begins the count anew.</summary>
        const int Attempts = 5, GoodWhileMs = 60000;

        /// <summary>Whether frames are recorded now, and why not or not all.</summary>
        public static Action<bool, string> Changed;

        readonly object gate = new object();
        readonly FrameTrack track = new FrameTrack(KeepMs);
        readonly long startedAt;
        readonly ManualResetEvent stop = new ManualResetEvent(false);
        readonly Thread thread;
        Stream pipe;
        string why;
        bool on;
        long front;

        /// <summary>`startedAt`: the performance counter at the zero of the recording's time.</summary>
        public FrameReader(long startedAt)
        {
            this.startedAt = startedAt;
            track.Broke(0, null);
            thread = new Thread(Run);
            thread.IsBackground = true;
            thread.Start();
        }

        /// <summary>The process in front, 0 = none that counts.</summary>
        public long Front { get { return Interlocked.Read(ref front); } }

        /// <summary>Recording.frames.</summary>
        public JObj Report(double from, double to, Dictionary<long, bool> used) { lock (gate) return track.Report(from, to, used); }

        /// <summary>
        /// Waits a moment for the frames up to this time: those of a game that runs come within a second, and when none does, the
        /// picture stands still.
        /// </summary>
        public void CatchUp(double t)
        {
            Look();
            Stopwatch time = Stopwatch.StartNew();
            while (time.ElapsedMilliseconds < FrameTrack.LateMs + 1000)
            {
                lock (gate) if (!on || !track.Waits(t)) return;
                Thread.Sleep(50);
            }
        }

        public void Stop()
        {
            stop.Set();
            if (thread.Join(StopMs)) return;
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

        void Broke(string reason)
        {
            lock (gate) track.Broke(Now(), reason);
            Say(false, "Klatki gier nie są teraz nagrywane. " + reason);
        }

        void Run()
        {
            for (int i = 1; ; i++)
            {
                Stopwatch time = Stopwatch.StartNew();
                bool again, atOnce = false;
                try
                {
                    string ended = Session();
                    if (ended == null) return;
                    Broke(ended);
                    again = true;
                }
                catch (Refusal e)
                {
                    // Nobody asked for so long, because the computer stood still, that the service took this recording for gone.
                    atOnce = e.Code == Codes.Missing;
                    // Or another run of the program is only just ending.
                    again = atOnce || e.Code == Codes.Busy;
                    Broke(atOnce ? "Program przez dłuższą chwilę ich nie odbierał, więc usługa pomocnika przerwała pomiar." : e.Code == Codes.Unknown ? "Zainstalowany pomocnik jest starszy niż program. Zaktualizuj go w Ustawieniach." : e.Message);
                }
                catch (Exception e)
                {
                    // Also when the connection was closed here.
                    if (stop.WaitOne(0)) return;
                    again = e is IOException || e is InvalidOperationException || e is OperationCanceledException;
                    Broke(again ? "Usługa pomocnika przerwała połączenie." : e.Message);
                }
                if (time.ElapsedMilliseconds > GoodWhileMs) i = 1;
                if (!again || i == Attempts) return;
                for (int waited = 0; !atOnce && waited < AgainMs; waited += StepMs)
                {
                    if (stop.WaitOne(StepMs)) return;
                    Look();
                }
            }
        }

        /// <summary>One connection from beginning to end; null = the recording ended, otherwise why the frames did.</summary>
        string Session()
        {
            using (Stream p = PipeLink.Connect(ConnectMs))
            {
                lock (gate) pipe = p;
                try
                {
                    LineReader answers = new LineReader(p);
                    long id = 0, from = 0;
                    string ended = null;
                    Ask(p, answers, ++id, new JObj().Set("cmd", "frames.start"));
                    lock (gate) track.Works(Now());
                    for (int step = 0; ended == null && !stop.WaitOne(StepMs); step++)
                    {
                        Look();
                        if (step % TakeEvery != 0) continue;
                        double asked = Now();
                        Dictionary<string, object> r = Ask(p, answers, ++id, new JObj().Set("cmd", "frames.take").Set("from", from));
                        from = Json.Long(r, "next", from);
                        Keep(r, asked);
                        if (Json.Bool(r, "ended", false)) ended = Json.Str(r, "why") ?? "";
                        else Say(true, Missing());
                    }
                    Ask(p, answers, ++id, new JObj().Set("cmd", "frames.stop"));
                    return ended;
                }
                finally { lock (gate) pipe = null; }
            }
        }

        /// <summary>What a recording saved now would say.</summary>
        string Missing()
        {
            double now = Now();
            lock (gate) return track.Why(now - KeepMs, now, true);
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

        double Now() { return Ms(Stopwatch.GetTimestamp()); }
        double Ms(double counter) { return (counter - startedAt) * 1000.0 / Stopwatch.Frequency; }

        static IEnumerable<List<object>> Lists(Dictionary<string, object> r, string name, int least)
        {
            object all;
            List<object> list = r.TryGetValue(name, out all) ? all as List<object> : null;
            if (list == null) yield break;
            foreach (object one in list)
            {
                List<object> x = one as List<object>;
                if (x != null && x.Count >= least) yield return x;
            }
        }

        void Keep(Dictionary<string, object> r, double asked)
        {
            lock (gate)
            {
                foreach (List<object> x in Lists(r, "rows", 5)) track.Add(Ms((double)x[0]), (long)(double)x[1], (double)x[2], (double)x[3], (int)(double)x[4]);
                foreach (List<object> x in Lists(r, "lost", 2)) track.Lost(Ms((double)x[0]), Ms((double)x[1]));
                // More wait for the next question.
                if (!Json.Bool(r, "more", false)) track.Heard(asked);
            }
        }

        void Look()
        {
            long pid = FrontWindow.Process();
            if (pid != FrameTrack.Same) Interlocked.Exchange(ref front, pid);
            lock (gate) track.InFront(Now(), pid);
        }
    }
}
