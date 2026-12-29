// The frames of whatever program was in front, on the time axis of the recording, and what is known about them: who was in
// front and when, up to when all of them have come, when nothing was measured and when some were lost. The service gives the
// frames of every program of the session a moment after they were shown, so who was in front then is remembered.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class FrameTrack
    {
        /// <summary>
        /// The front belongs to whoever had it: Windows puts a picture of its own over a program that does not answer, and the
        /// person still looks at the frozen game.
        /// </summary>
        public const long Same = -1;
        /// <summary>A frame that was handed over comes no later than this. PresentMon waits until it has left the screen.</summary>
        public const int LateMs = 2500;
        /// <summary>Two minutes of 1000 frames a second.</summary>
        const int Most = 120000;

        sealed class Front
        {
            public double Since, Seen;
            public long Pid;
        }

        sealed class Gap
        {
            public double From, To;
            public string Why;
        }

        struct Row
        {
            public double At, Between, Shown;
            public long Pid;
            public int Place;
        }

        readonly double keepMs;
        readonly List<Front> fronts = new List<Front>();
        readonly Queue<Row> rows = new Queue<Row>();
        readonly List<Gap> unmeasured = new List<Gap>(), lost = new List<Gap>();
        /// <summary>The newest frame of each program, kept or not.</summary>
        readonly Dictionary<long, double> newest = new Dictionary<long, double>();
        /// <summary>When everything the service had was last asked for, and the newest frame of all.</summary>
        double heard = double.NegativeInfinity, reached = double.NegativeInfinity;

        public FrameTrack(double keepMs) { this.keepMs = keepMs; }

        /// <summary>At `t` this process was in front; 0 = none that counts, Same = no change.</summary>
        public void InFront(double t, long pid)
        {
            Front last = fronts.Count == 0 ? null : fronts[fronts.Count - 1];
            if (last != null && (pid == Same || pid == last.Pid))
            {
                last.Seen = Math.Max(last.Seen, t);
                return;
            }
            if (pid == Same) return;
            Front f = new Front();
            f.Since = f.Seen = t;
            f.Pid = pid;
            fronts.Add(f);
            while (fronts.Count > 1 && t - fronts[1].Since > keepMs) fronts.RemoveAt(0);
        }

        /// <summary>
        /// A frame handed over at `t`. The time since the one before is counted from when its program came to the front: a game
        /// that stood minimized showed nothing because nobody looked, and that is no stutter.
        /// </summary>
        public void Add(double t, long pid, double between, double shown, int place)
        {
            if (newest.Count > 1000) newest.Clear();
            newest[pid] = t;
            reached = Math.Max(reached, t);
            int i = fronts.Count - 1;
            while (i >= 0 && fronts[i].Since > t) i--;
            if (i < 0 || fronts[i].Pid != pid || pid == 0) return;
            Row r = new Row();
            r.At = Math.Round(t, 1);
            r.Pid = pid;
            r.Between = Math.Round(Math.Min(between, t - fronts[i].Since), 2);
            r.Shown = shown;
            r.Place = place;
            rows.Enqueue(r);
            while (rows.Count > Most || rows.Count > 0 && t - rows.Peek().At > keepMs) rows.Dequeue();
        }

        /// <summary>The service answered what was asked at `t` with everything it had.</summary>
        public void Heard(double t) { heard = Math.Max(heard, t); }

        /// <summary>
        /// At `t` it came out that nothing is measured any more; `why` = a sentence, null = it only has not begun yet. What was
        /// measured and not given out is gone too, so nothing is known from the last frame on.
        /// </summary>
        public void Broke(double t, string why)
        {
            Gap g = unmeasured.Count == 0 ? null : unmeasured[unmeasured.Count - 1];
            if (g == null || !double.IsInfinity(g.To)) Mark(unmeasured, Math.Min(t, Math.Max(reached, heard - LateMs)), double.PositiveInfinity, why);
            else g.Why = why ?? g.Why;
        }

        public void Works(double t)
        {
            if (unmeasured.Count > 0) unmeasured[unmeasured.Count - 1].To = Math.Min(unmeasured[unmeasured.Count - 1].To, t);
        }

        public void Lost(double from, double to) { Mark(lost, from, to, "Część danych o klatkach przepadła po drodze."); }

        void Mark(List<Gap> gaps, double from, double to, string why)
        {
            Gap g = new Gap();
            g.From = from;
            g.To = to;
            g.Why = why;
            gaps.Add(g);
            while (gaps.Count > 1 && from - gaps[0].To > keepMs) gaps.RemoveAt(0);
        }

        /// <summary>The program the recording saved at `t` is about had frames, and those up to when it was last in front may still come.</summary>
        public bool Waits(double t)
        {
            double last;
            Front f = About(t);
            if (f == null || f.Pid == 0 || !newest.TryGetValue(f.Pid, out last)) return false;
            // The one in front now is there up to `t`, though the last look may have been a moment earlier.
            double end = At(t) == f ? t : f.Seen;
            return heard < end + LateMs && last < end && end - last < keepMs;
        }

        Front At(double t)
        {
            int i = fronts.Count - 1;
            while (i > 0 && fronts[i].Since > t) i--;
            return i < 0 ? null : fronts[i];
        }

        /// <summary>The one in front at `t`, or the last one before the desktop.</summary>
        Front About(double t)
        {
            Front f = At(t);
            int i = fronts.IndexOf(f);
            return f != null && f.Pid == 0 && i > 0 ? fronts[i - 1] : f;
        }

        /// <summary>Why frames between the two times are missing, in full sentences; null = nothing is known to be. `some`: others are there.</summary>
        public string Why(double from, double to, bool some)
        {
            List<string> said = new List<string>();
            foreach (List<Gap> gaps in new[] { unmeasured, lost })
                foreach (Gap g in gaps)
                    if (g.Why != null && g.From < to && g.To > from && !said.Contains(g.Why)) said.Add(g.Why);
            return said.Count == 0 ? null : (some ? "Części klatek gier brakuje w nagraniu. " : "Klatek gier nie ma w nagraniu. ") + string.Join(" ", said.ToArray());
        }

        static double Short(double ms) { return Math.Round(ms, 1); }

        static List<object> Spans(List<Gap> gaps, double from, double to)
        {
            List<object> r = new List<object>();
            // What had not begun yet has no reason, and nothing before it could be missing.
            foreach (Gap g in gaps)
                if (g.Why != null && g.From < to && g.To > from) r.Add(new object[] { Short(Math.Max(g.From, from)), Short(Math.Min(g.To, to)) });
            return r;
        }

        /// <summary>
        /// Recording.frames between the two times; `used` gets the processes. A frame that began by the end is here with its
        /// whole length, though it ended later: it is the one the person pressed the shortcut for.
        /// </summary>
        public JObj Report(double from, double to, Dictionary<long, bool> used)
        {
            List<object> shown = new List<object>(), front = new List<object>();
            foreach (Row x in rows)
            {
                if (x.At < from || x.At - x.Between > to) continue;
                used[x.Pid] = true;
                shown.Add(new object[] { x.At, x.Pid, x.Between, x.Shown, x.Place });
            }
            foreach (Front f in fronts)
                if (f.Since <= to && f.Seen >= from) front.Add(new object[] { Short(Math.Max(f.Since, from)), Short(Math.Min(f.Seen, to)), f.Pid });
            // Its frames come in their order, so up to its newest one all are here.
            double last, until = heard - LateMs;
            Front about = About(to);
            if (about != null && newest.TryGetValue(about.Pid, out last)) until = Math.Max(until, last);
            return new JObj().Set("rows", shown).Set("why", Why(from, to, shown.Count > 0)).Set("front", front).Set("until", Short(Math.Max(from, Math.Min(until, to))))
                .Set("unmeasured", Spans(unmeasured, from, to)).Set("lost", Spans(lost, from, to));
        }
    }
}
