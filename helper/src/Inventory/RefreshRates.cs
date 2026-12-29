// The numbers of refresh rates, without Windows. The rates of television are 59.94 and 23.976 Hz: of the same picture Windows
// may say 59 once and 60 another time.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class RefreshRates
    {
        public static bool Near(long a, long b) { return Math.Abs(a - b) <= 1; }

        /// <summary>The rate is still `meant`, and not `other`, when both are on the list and next to each other.</summary>
        public static bool Still(long now, long meant, long other) { return now == meant || (Near(now, meant) && now != other); }

        /// <summary>What `hz` is called on the list now; `hz` itself when nothing there is near it.</summary>
        public static long Of(List<long> listed, long hz)
        {
            if (listed.Contains(hz)) return hz;
            foreach (long x in listed) if (Near(x, hz)) return x;
            return hz;
        }
    }
}
