// The starts of Windows from two of its logs: what kind each was (Kernel-Boot 27) and how long it took
// (Diagnostics-Performance 100), which Windows writes only for some of them. Pure (helper/tests/slow-cli).
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    /// <summary>Times in ms UTC.</summary>
    public struct StartKind
    {
        public long At;
        public int Type;
    }

    public struct StartTime
    {
        public long At, Ms, MainMs;
    }

    public struct WindowsStart
    {
        public long At;
        public long? Ms, MainMs;
        /// <summary>null = not known.</summary>
        public string Kind;
    }

    public static class BootStarts
    {
        /// <summary>
        /// The two logs take the time of one start at different moments, and early in a start the clock may still be set
        /// right. Two starts are never this close to each other with a measurement in between: that one takes minutes.
        /// </summary>
        const long NearMs = 3 * 60 * 1000;

        static string KindOf(int type) { return type == 0 ? "pelny" : type == 1 ? "szybki" : type == 2 ? "hibernacja" : null; }

        /// <summary>The newest first. The closest pairs belong together; a measurement left alone is a start of an unknown kind.</summary>
        public static List<WindowsStart> Join(List<StartKind> kinds, List<StartTime> times)
        {
            // Coming back from hibernation is not a start, so a measurement never belongs to it.
            int[] of = new int[kinds.Count];
            bool[] used = new bool[times.Count];
            for (int i = 0; i < of.Length; i++) of[i] = -1;
            while (true)
            {
                int kind = -1, time = -1;
                long near = NearMs + 1;
                for (int k = 0; k < kinds.Count; k++)
                {
                    if (of[k] >= 0 || kinds[k].Type == 2) continue;
                    for (int t = 0; t < times.Count; t++)
                    {
                        long gap = Math.Abs(times[t].At - kinds[k].At);
                        if (used[t] || gap >= near) continue;
                        near = gap;
                        kind = k;
                        time = t;
                    }
                }
                if (kind < 0) break;
                of[kind] = time;
                used[time] = true;
            }
            List<WindowsStart> all = new List<WindowsStart>();
            for (int k = 0; k < kinds.Count; k++) all.Add(Start(kinds[k].At, KindOf(kinds[k].Type), of[k] < 0 ? new StartTime() : times[of[k]]));
            for (int t = 0; t < times.Count; t++) if (!used[t]) all.Add(Start(times[t].At, null, times[t]));
            all.Sort(delegate(WindowsStart a, WindowsStart b) { return b.At.CompareTo(a.At); });
            return all;
        }

        static WindowsStart Start(long at, string kind, StartTime t)
        {
            WindowsStart s = new WindowsStart();
            s.At = at;
            s.Kind = kind;
            if (t.Ms > 0) s.Ms = t.Ms;
            if (t.MainMs > 0) s.MainMs = t.MainMs;
            return s;
        }
    }
}
