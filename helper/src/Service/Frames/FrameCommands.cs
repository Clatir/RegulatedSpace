// frames.start, frames.take, frames.stop (docs/kontrakty.md 10): PresentMon runs only while somebody records and asks for the
// frames. One at a time. The client gets the frames of its own session of Windows, never those of another person's programs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class FrameCommands : IDisposable
    {
        /// <summary>Nobody asked for the frames this long: whoever wanted them is gone.</summary>
        const int SilentMs = 10000;
        const int EndMs = 3000, LookMs = 1000, SessionMs = 2000;
        /// <summary>Some 30 s of a fast game; in one answer far less than a line of the protocol may have.</summary>
        const int Kept = 30000, MostRows = 4000;
        const string LostSome = "Windows zgubił część zdarzeń o klatkach, więc niektórych może brakować.";
        const string TooLate = "Komputer był tak zajęty, że część klatek przepadła.";

        sealed class Run
        {
            public Client Owner;
            public uint Session;
            public Work Work;
            public readonly ScreenProbe Probe = new ScreenProbe();
            public readonly FrameRing Ring = new FrameRing(Kept);
            public string Why;
            /// <summary>No more frames will come.</summary>
            public bool Ended;
            public Stopwatch SinceTake = Stopwatch.StartNew(), SinceLook = Stopwatch.StartNew();
            /// <summary>The session of Windows each process belongs to, asked anew every now and then: a number may pass to another process.</summary>
            public readonly Dictionary<long, bool> Mine = new Dictionary<long, bool>();
            public Stopwatch SinceSessions = Stopwatch.StartNew();
        }

        /// <summary>PresentMon from one start to its end; a run may need more than one (ScreenProbe).</summary>
        sealed class Work
        {
            public MeasuringProgram Program;
            public Thread Reader;
            public readonly Stopwatch Since = Stopwatch.StartNew();
            /// <summary>It has written a frame, of whatever process.</summary>
            public bool Frames;
            /// <summary>Its end is our own doing.</summary>
            public bool Asked;
        }

        /// <summary>Starting and ending, one after another; held for as long as the program takes to end.</summary>
        readonly object turn = new object();
        /// <summary>What the reading thread and the clients share.</summary>
        readonly object gate = new object();
        readonly FramesAccount account;
        readonly Timer look;
        Run run;

        public FrameCommands()
        {
            // What the service that crashed has left: Windows started this one for it.
            if (TraceSession.Close(Names.FramesSession)) Log.Warn("sesja śledzenia klatek została po poprzednim biegu – zamknięta");
            AfterCrash.Start(false);
            account = FramesAccount.Take();
            look = new Timer(delegate { Look(); }, null, LookMs, LookMs);
        }

        public void Start(Client client, Dictionary<string, object> args, JObj r)
        {
            lock (turn)
            {
                if (run != null)
                {
                    bool ended;
                    lock (gate) ended = run.Ended;
                    if (run.Owner != client && !ended && !run.Owner.Closed) throw new Refusal(Codes.Busy, "Klatki gier nagrywa już inne uruchomienie programu.");
                    End();
                }
                uint? session = client.Session;
                if (session == null) throw new Refusal(Codes.Refused, "Windows nie potwierdził, z której sesji jest program, więc klatki nie są nagrywane.");
                if (account == null) throw new Refusal(Codes.Failed, "Windows nie udostępnił konta, na którym działa program mierzący klatki, więc klatki nie są nagrywane.");
                Run next = new Run();
                next.Owner = client;
                next.Session = session.Value;
                AfterCrash.Start(true);
                try { Launch(next); }
                catch
                {
                    AfterCrash.Start(false);
                    throw;
                }
                run = next;
            }
        }

        /// <summary>Under `turn`. Throws a Refusal with a sentence.</summary>
        void Launch(Run r)
        {
            TraceSession.Close(Names.FramesSession);
            Work w = new Work();
            try
            {
                // Checked and started under one handle: the file cannot change in between.
                using (FileStream file = PresentMonFile.Hold(Places.PresentMon)) w.Program = Programs.Frames(account.Token, Names.FramesSession, r.Probe.Screen);
            }
            catch (IOException e)
            {
                Log.Error("PresentMon: " + e.Message);
                throw new Refusal(Codes.Refused, "Programu mierzącego klatki (PresentMon) nie ma albo został zmieniony, więc nie został uruchomiony. Zainstaluj pomocnika jeszcze raz w Ustawieniach.");
            }
            catch (System.ComponentModel.Win32Exception e)
            {
                Log.Error("PresentMon: " + e.Message);
                throw new Refusal(Codes.Failed, "Windows nie uruchomił programu mierzącego klatki (PresentMon), więc klatki nie są nagrywane.");
            }
            r.Work = w;
            w.Reader = new Thread(delegate() { Read(r, w); });
            w.Reader.IsBackground = true;
            w.Reader.Start();
            Log.Info("klatki: start, proces " + w.Program.Pid + (r.Probe.Screen ? "" : ", bez śledzenia ekranu"));
        }

        public void Take(Client client, Dictionary<string, object> args, JObj r)
        {
            Run now = run;
            if (now == null || now.Owner != client) throw new Refusal(Codes.Missing, "Klatki gier nie są teraz nagrywane.");
            long lost = 0;
            if (now.SinceLook.ElapsedMilliseconds > SessionMs)
            {
                now.SinceLook = Stopwatch.StartNew();
                lost = TraceSession.Lost(Names.FramesSession) ?? 0;
            }
            lock (gate)
            {
                now.SinceTake = Stopwatch.StartNew();
                long next, late;
                List<object> rows = now.Ring.From(Json.Long(args, "from", 0), MostRows, out next, out late);
                if (now.Why == null && (lost > 0 || late > 0)) now.Why = lost > 0 ? LostSome : TooLate;
                r.Set("rows", rows).Set("next", next).Set("why", now.Why).Set("ended", now.Ended);
            }
        }

        public void Stop(Client client, Dictionary<string, object> args, JObj r)
        {
            lock (turn) if (run != null && run.Owner == client) End();
        }

        public void ClientGone(Client client)
        {
            lock (turn) if (run != null && run.Owner == client) End();
        }

        void Look()
        {
            // The next look comes in a second anyway.
            if (!Monitor.TryEnter(turn)) return;
            try
            {
                if (run == null) return;
                bool silent, frames;
                lock (gate)
                {
                    silent = run.SinceTake.ElapsedMilliseconds > SilentMs;
                    frames = run.Work.Frames;
                    if (!silent && run.Ended) return;
                }
                if (silent)
                {
                    Log.Info("klatki: nikt o nie nie pyta");
                    End();
                }
                else if (run.Probe.Turn(run.Work.Since.ElapsedMilliseconds, frames))
                {
                    Finish(run.Work);
                    try { Launch(run); }
                    catch (Refusal e) { lock (gate) { run.Ended = true; run.Why = e.Message; } }
                }
            }
            catch (Exception e) { Log.Error("klatki: " + e); }
            finally { Monitor.Exit(turn); }
        }

        /// <summary>Under `turn`.</summary>
        void End()
        {
            Run old = run;
            run = null;
            Finish(old.Work);
            AfterCrash.Start(false);
            Log.Info("klatki: koniec");
        }

        /// <summary>
        /// First the session: PresentMon ends by itself once it is closed. When it does not, it is ended, and the session it may
        /// have opened meanwhile is closed too.
        /// </summary>
        void Finish(Work w)
        {
            lock (gate) w.Asked = true;
            TraceSession.Close(Names.FramesSession);
            if (!w.Program.Wait(EndMs)) w.Program.Kill();
            w.Program.Wait(EndMs);
            TraceSession.Close(Names.FramesSession);
            w.Reader.Join(EndMs);
            w.Program.Dispose();
        }

        void Read(Run r, Work w)
        {
            FrameTable table = new FrameTable();
            FrameText text = new FrameText();
            byte[] chunk = new byte[64 * 1024];
            try
            {
                int n;
                while (table.Missing == null && (n = w.Program.Output.Read(chunk, 0, chunk.Length)) > 0)
                    foreach (string line in text.Take(chunk, n))
                    {
                        Frame f;
                        if (!table.Read(line, out f)) continue;
                        bool mine = Mine(r, f.Pid);
                        lock (gate)
                        {
                            w.Frames = true;
                            if (mine) r.Ring.Add(f);
                        }
                    }
            }
            catch (IOException) { }
            catch (ObjectDisposedException) { }
            catch (Exception e) { Log.Error("klatki: " + e); }
            lock (gate)
            {
                if (w.Asked) return;
                r.Ended = true;
                r.Why = table.Missing != null
                    ? "Program mierzący klatki (PresentMon) zapisuje je w nieznany sposób, więc klatki nie są nagrywane."
                    : "Program mierzący klatki (PresentMon) przerwał pracę, więc od tej chwili klatek nie ma.";
            }
            Log.Error("PresentMon: " + (table.Missing ?? "koniec bez polecenia, kod " + w.Program.Code) + (table.Said.Count > 0 ? "\r\n" + string.Join("\r\n", table.Said.ToArray()) : ""));
            // Nothing measures any more, also when nobody comes to say that he has read the last ones.
            w.Program.Kill();
            TraceSession.Close(Names.FramesSession);
        }

        static bool Mine(Run r, long pid)
        {
            if (r.SinceSessions.ElapsedMilliseconds > SessionMs)
            {
                r.Mine.Clear();
                r.SinceSessions = Stopwatch.StartNew();
            }
            bool mine;
            if (r.Mine.TryGetValue(pid, out mine)) return mine;
            uint session;
            mine = Native.ProcessIdToSessionId((uint)pid, out session) && session == r.Session;
            r.Mine[pid] = mine;
            return mine;
        }

        public void Dispose()
        {
            look.Dispose();
            lock (turn) if (run != null) End();
            if (account != null) account.Dispose();
        }
    }
}
