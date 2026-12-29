// Tymczasowy pomiar: usunąć przed końcem prac.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;

namespace RegulatedSpace
{
    public static class Times
    {
        static readonly Dictionary<string, long> all = new Dictionary<string, long>();
        static readonly Dictionary<string, int> count = new Dictionary<string, int>();
        static readonly List<string> order = new List<string>();
        static long last;
        public static void Begin() { all.Clear(); count.Clear(); order.Clear(); last = Stopwatch.GetTimestamp(); }
        public static void Lap(string what)
        {
            long now = Stopwatch.GetTimestamp();
            Add(what, now - last);
            last = now;
        }
        public static void Add(string what, long ticks)
        {
            long before; int n;
            if (!all.TryGetValue(what, out before)) order.Add(what);
            count.TryGetValue(what, out n);
            all[what] = before + ticks;
            count[what] = n + 1;
        }
        public static string Told()
        {
            StringBuilder s = new StringBuilder();
            foreach (string o in order) s.Append(o).Append(' ').Append((all[o] * 1000.0 / Stopwatch.Frequency).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)).Append("ms/").Append(count[o]).Append("; ");
            return s.ToString();
        }
    }
}
