// Is the processor or the card held back right now by heat or by the power it may take: Windows' own counter of the thermal
// zones and the reasons the driver of an NVIDIA card gives. Many computers have no zone or one that never says anything.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace RegulatedSpace
{
    public static class Throttle
    {
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQuery(string source, IntPtr user, out IntPtr query);
        /// <summary>The English name works in every language of Windows.</summary>
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);
        [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr query);
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhGetFormattedCounterArray(IntPtr counter, uint format, ref uint size, out uint count, IntPtr items);
        [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr query);

        const uint Large = 0x400, MoreData = 0x800007D2;
        const string Object = "\\Thermal Zone Information(*)\\";
        /// <summary>PDH_FMT_COUNTERVALUE_ITEM: the name, then the status and the value, each on its own eight bytes.</summary>
        const int Item = 24;

        /// <summary>Zone → value; null = this computer has no such counter.</summary>
        static Dictionary<string, long> Values(IntPtr counter)
        {
            uint size = 0, count;
            if (PdhGetFormattedCounterArray(counter, Large, ref size, out count, IntPtr.Zero) != MoreData || size > 1024 * 1024) return null;
            IntPtr b = Marshal.AllocHGlobal((int)size);
            try
            {
                if (PdhGetFormattedCounterArray(counter, Large, ref size, out count, b) != 0) return null;
                Dictionary<string, long> r = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
                for (int i = 0; i < count; i++)
                {
                    IntPtr at = new IntPtr(b.ToInt64() + (long)i * Item);
                    // PDH_CSTATUS_VALID_DATA and PDH_CSTATUS_NEW_DATA
                    if ((uint)Marshal.ReadInt32(at, 8) > 1) continue;
                    r[Marshal.PtrToStringUni(Marshal.ReadIntPtr(at))] = Marshal.ReadInt64(at, 16);
                }
                return r;
            }
            finally { Marshal.FreeHGlobal(b); }
        }

        /// <summary>null = Windows has no counter of thermal zones here.</summary>
        public static List<object> Zones()
        {
            if (IntPtr.Size != 8) return null;
            IntPtr query;
            if (PdhOpenQuery(null, IntPtr.Zero, out query) != 0) return null;
            try
            {
                IntPtr limit, reasons;
                if (PdhAddEnglishCounter(query, Object + "% Passive Limit", IntPtr.Zero, out limit) != 0 || PdhAddEnglishCounter(query, Object + "Throttle Reasons", IntPtr.Zero, out reasons) != 0) return null;
                if (PdhCollectQueryData(query) != 0) return null;
                Dictionary<string, long> limits = Values(limit), why = Values(reasons);
                if (limits == null || why == null) return null;
                List<object> rows = new List<object>();
                foreach (KeyValuePair<string, long> z in limits)
                {
                    long w;
                    // A zone that answers one question only says too little.
                    if (!why.TryGetValue(z.Key, out w)) continue;
                    rows.Add(new JObj().Set("name", z.Key).Set("percent", z.Value).Set("heat", (w & 1) != 0).Set("power", (w & 2) != 0));
                }
                return rows;
            }
            finally { PdhCloseQuery(query); }
        }

        /// <summary>null = no NVIDIA card, or its driver does not say.</summary>
        public static List<object> Cards()
        {
            Nvml nvml = Nvml.Open();
            if (nvml == null) return null;
            using (nvml)
            {
                List<object> rows = new List<object>();
                for (int i = 0; i < nvml.Count; i++)
                {
                    ulong? why = nvml.HeldBack(i);
                    if (why == null) continue;
                    rows.Add(new JObj().Set("name", nvml.Name(i) ?? "Karta graficzna").Set("heat", (why.Value & Nvml.Heat) != 0).Set("power", (why.Value & Nvml.Power) != 0).Set("idle", (why.Value & Nvml.Idle) != 0));
                }
                return rows.Count == 0 ? null : rows;
            }
        }
    }
}
