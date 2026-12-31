// The pure parts of the frames of games, asked line by line (JSON in, JSON out): tests/unit/presentmon.test.ts.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;

namespace RegulatedSpace.FramesCli
{
    static class Program
    {
        static void Main()
        {
            string line;
            while ((line = Console.In.ReadLine()) != null)
            {
                JObj r = new JObj();
                Answer(Json.ParseObject(line), r);
                Console.Out.WriteLine(Json.Write(r));
            }
        }

        /// <summary>Waits for the reader to say it from this place on, and gives the place after it.</summary>
        static int Until(List<object> said, bool on, int from)
        {
            for (Stopwatch time = Stopwatch.StartNew(); time.ElapsedMilliseconds < 20000; Thread.Sleep(20))
                lock (said)
                    for (int i = from; i < said.Count; i++)
                        if ((bool)((object[])said[i])[0] == on) return i + 1;
            return from;
        }

        static double[] Numbers(object row) { return ((List<object>)row).ConvertAll(delegate(object x) { return (double)x; }).ToArray(); }

        static void Answer(Dictionary<string, object> q, JObj r)
        {
            switch (Json.Str(q, "of"))
            {
                case "table":
                {
                    // The bytes of the pipe in chunks of this size, as they may come.
                    byte[] all = Convert.FromBase64String(Json.Str(q, "bytes"));
                    int size = (int)Json.Long(q, "chunk", all.Length);
                    FrameText text = new FrameText();
                    FrameTable table = new FrameTable();
                    List<object> rows = new List<object>();
                    for (int at = 0; at < all.Length; at += size)
                    {
                        byte[] part = new byte[Math.Min(size, all.Length - at)];
                        Array.Copy(all, at, part, 0, part.Length);
                        foreach (string line in text.Take(part, part.Length))
                        {
                            Frame f;
                            if (table.Read(line, out f)) rows.Add(new object[] { f.At, f.Pid, f.Between, f.Shown, f.Place });
                        }
                    }
                    r.Set("rows", rows).Set("missing", table.Missing).Set("said", table.Said);
                    break;
                }
                case "ring":
                {
                    FrameRing ring = new FrameRing((int)Json.Long(q, "size", 4));
                    long next = 0;
                    List<object> answers = new List<object>();
                    int number = 0;
                    // A step is how many frames come before the next question.
                    foreach (double come in Numbers(q["steps"]))
                    {
                        for (int i = 0; i < come; i++)
                        {
                            Frame f = new Frame();
                            f.At = ++number;
                            ring.Add(f);
                        }
                        long[] lost;
                        List<object> ats = new List<object>();
                        foreach (object row in ring.From(next, (int)Json.Long(q, "most", 100), out next, out lost)) ats.Add(((object[])row)[0]);
                        answers.Add(new JObj().Set("rows", ats).Set("next", next).Set("lost", lost));
                    }
                    r.Set("answers", answers);
                    break;
                }
                case "probe":
                {
                    // Second by second: does PresentMon write in the way it works now, with the screen and without it.
                    bool withScreen = Json.Bool(q, "screen", false), without = Json.Bool(q, "plain", false);
                    double from = Json.Long(q, "from", 0);
                    ScreenProbe p = new ScreenProbe();
                    List<object> turns = new List<object>();
                    double since = 0;
                    for (int s = 0; s < Json.Long(q, "seconds", 60); s++)
                        if (p.Turn((long)((s - since) * 1000), s >= from && s > since && (p.Screen ? withScreen : without)))
                        {
                            since = s;
                            turns.Add(new object[] { s, p.Screen });
                        }
                    r.Set("turns", turns).Set("screen", p.Screen).Set("settled", p.Settled);
                    break;
                }
                case "lost":
                {
                    // [when, how many Windows has lost since the session began]
                    LostEvents l = new LostEvents(0, 1000);
                    List<object> spans = new List<object>();
                    foreach (object look in (List<object>)q["looks"])
                    {
                        List<object> x = (List<object>)look;
                        spans.Add(l.Look((long)(double)x[0], x[1] == null ? (long?)null : (long)(double)x[1]));
                    }
                    r.Set("spans", spans);
                    break;
                }
                case "stall":
                {
                    // The two that talk to each other, with a service that gives up after a second of silence.
                    PipeLink.Service = new FrameCommands(100);
                    List<object> said = new List<object>();
                    FrameReader.Changed = delegate(bool on, string why) { lock (said) said.Add(new object[] { on, why }); };
                    long zero = Stopwatch.GetTimestamp();
                    FrameReader f = new FrameReader(zero);
                    // Each step waits for what it needs, since a busy computer takes its time also to begin.
                    Until(said, true, 0);
                    Thread.Sleep(1000);
                    Slow.StallMs = (int)Json.Long(q, "ms", 0);
                    Until(said, true, Until(said, false, 0));
                    Thread.Sleep(1000);
                    double now = (Stopwatch.GetTimestamp() - zero) * 1000.0 / Stopwatch.Frequency;
                    f.CatchUp(now);
                    r.Set("now", now).Set("report", f.Report(0, now, new Dictionary<long, bool>())).Set("started", Programs.Started);
                    lock (said) r.Set("said", said.ToArray());
                    f.Stop();
                    break;
                }
                case "track":
                {
                    FrameTrack track = new FrameTrack(Json.Long(q, "keep", 120000));
                    foreach (object step in (List<object>)q["steps"])
                    {
                        // A word first, or numbers alone: two = who came to the front, more = a frame.
                        List<object> all = (List<object>)step;
                        string word = all[0] as string;
                        if (word == "broke") track.Broke((double)all[1], all[2] as string);
                        else if (word == "works") track.Works((double)all[1]);
                        else if (word == "heard") track.Heard((double)all[1]);
                        else if (word == "lost") track.Lost((double)all[1], (double)all[2]);
                        else
                        {
                            double[] x = Numbers(step);
                            if (x.Length == 2) track.InFront(x[0], (long)x[1]);
                            else track.Add(x[0], (long)x[1], x[2], x[3], x.Length > 4 ? (int)x[4] : 0);
                        }
                    }
                    Dictionary<long, bool> used = new Dictionary<long, bool>();
                    double to = Json.Long(q, "to", 1000000);
                    r.Set("report", track.Report(Json.Long(q, "from", 0), to, used)).Set("waits", track.Waits(to));
                    r.Set("used", new List<object>(new List<long>(used.Keys).ConvertAll(delegate(long k) { return (object)k; })));
                    break;
                }
            }
        }
    }
}
