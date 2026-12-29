// The frames of whatever program was in front, on the time axis of the recording. The service gives the frames of every
// program of the session a moment after they were shown, so who was in front then is remembered for a while.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class FrameTrack
    {
        const int HistoryMs = 30000;
        /// <summary>Two minutes of 1000 frames a second.</summary>
        const int Most = 120000;

        struct Front
        {
            public double Since;
            public long Pid;
        }

        struct Row
        {
            public double At, Between, Shown;
            public long Pid;
        }

        readonly double keepMs;
        readonly List<Front> fronts = new List<Front>();
        readonly Queue<Row> rows = new Queue<Row>();

        public FrameTrack(double keepMs) { this.keepMs = keepMs; }

        /// <summary>At `t` this process was in front; 0 = none that counts.</summary>
        public void InFront(double t, long pid)
        {
            if (fronts.Count > 0 && fronts[fronts.Count - 1].Pid == pid) return;
            Front f = new Front();
            f.Since = t;
            f.Pid = pid;
            fronts.Add(f);
            while (fronts.Count > 1 && t - fronts[1].Since > HistoryMs) fronts.RemoveAt(0);
        }

        /// <summary>
        /// A frame handed over at `t`. The time since the one before is counted from when its program came to the front: a game
        /// that stood minimized showed nothing because nobody looked, and that is no stutter.
        /// </summary>
        public void Add(double t, long pid, double between, double shown)
        {
            int i = fronts.Count - 1;
            while (i >= 0 && fronts[i].Since > t) i--;
            if (i < 0 || fronts[i].Pid != pid || pid == 0) return;
            Row r = new Row();
            r.At = Math.Round(t, 1);
            r.Pid = pid;
            r.Between = Math.Round(Math.Min(between, t - fronts[i].Since), 2);
            r.Shown = shown;
            rows.Enqueue(r);
            while (rows.Count > Most || rows.Count > 0 && t - rows.Peek().At > keepMs) rows.Dequeue();
        }

        /// <summary>[ms, process, ms since the one before, ms on the screen] between the two times; `used` gets the processes.</summary>
        public List<object> Rows(double from, double to, Dictionary<long, bool> used)
        {
            List<object> r = new List<object>();
            foreach (Row x in rows)
            {
                if (x.At < from || x.At > to) continue;
                used[x.Pid] = true;
                r.Add(new object[] { x.At, x.Pid, x.Between, x.Shown });
            }
            return r;
        }
    }
}
