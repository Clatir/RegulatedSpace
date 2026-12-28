// The NVIDIA card through the library its driver puts in System32. No NVIDIA card or no library: Open answers null.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public sealed class Nvml : IDisposable
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr LoadLibraryEx(string name, IntPtr reserved, uint flags);
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlInit_v2();
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlShutdown();
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetCount_v2(out uint count);
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetHandleByIndex_v2(uint index, out IntPtr device);
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)] static extern int nvmlDeviceGetName(IntPtr device, StringBuilder name, uint length);
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetTemperature(IntPtr device, int sensor, out uint celsius);
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetUtilizationRates(IntPtr device, out Rates rates);
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetMemoryInfo(IntPtr device, out Memory memory);

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetProcessUtilization(IntPtr device, [Out] Usage[] rows, ref uint count, ulong since);

        /// <summary>The newer name of this call (…EventReasons) is missing in the drivers of older cards; both answer the same.</summary>
        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)] static extern int nvmlDeviceGetCurrentClocksThrottleReasons(IntPtr device, out ulong reasons);

        /// <summary>Of nvml.h: nothing runs; the limit of power and the brake of the power supply; the two slowdowns for heat.</summary>
        public const ulong Idle = 0x1, Power = 0x4 | 0x80, Heat = 0x20 | 0x40;

        /// <summary>One process in one of the driver's own readings.</summary>
        [StructLayout(LayoutKind.Sequential)] struct Usage { public uint Pid; public ulong At; public uint Busy, Memory, Encoder, Decoder; }
        [StructLayout(LayoutKind.Sequential)] struct Rates { public uint Gpu, Memory; }
        [StructLayout(LayoutKind.Sequential)] struct Memory { public ulong Total, Free, Used; }

        const int NotFound = 6;
        readonly IntPtr[] cards;
        readonly Usage[] rows = new Usage[1024];
        ulong since;

        Nvml(IntPtr[] cards) { this.cards = cards; }

        public static Nvml Open()
        {
            // 0x800 = only System32; a file of this name lying elsewhere is not the driver's.
            if (LoadLibraryEx("nvml.dll", IntPtr.Zero, 0x800) == IntPtr.Zero) return null;
            try
            {
                if (nvmlInit_v2() != 0) return null;
                uint count;
                if (nvmlDeviceGetCount_v2(out count) != 0 || count == 0) { nvmlShutdown(); return null; }
                IntPtr[] cards = new IntPtr[count];
                for (uint i = 0; i < count; i++) if (nvmlDeviceGetHandleByIndex_v2(i, out cards[i]) != 0) cards[i] = IntPtr.Zero;
                return new Nvml(cards);
            }
            catch (EntryPointNotFoundException) { return null; }
        }

        public int Count { get { return cards.Length; } }

        public string Name(int i)
        {
            StringBuilder sb = new StringBuilder(96);
            return cards[i] != IntPtr.Zero && nvmlDeviceGetName(cards[i], sb, (uint)sb.Capacity) == 0 ? sb.ToString() : null;
        }

        public int? Celsius(int i)
        {
            uint c;
            return cards[i] != IntPtr.Zero && nvmlDeviceGetTemperature(cards[i], 0, out c) == 0 ? (int?)c : null;
        }

        public int? Busy(int i)
        {
            Rates r;
            return cards[i] != IntPtr.Zero && nvmlDeviceGetUtilizationRates(cards[i], out r) == 0 ? (int?)r.Gpu : null;
        }

        /// <summary>Why the card does not run at its highest clock right now, a set of bits; null = the driver does not say.</summary>
        public ulong? HeldBack(int i)
        {
            ulong why;
            try { return cards[i] != IntPtr.Zero && nvmlDeviceGetCurrentClocksThrottleReasons(cards[i], out why) == 0 ? (ulong?)why : null; }
            catch (EntryPointNotFoundException) { return null; }
        }

        public long? MemoryUsed(int i)
        {
            Memory m;
            return cards[i] != IntPtr.Zero && nvmlDeviceGetMemoryInfo(cards[i], out m) == 0 ? (long?)m.Used : null;
        }

        /// <summary>How busy each process keeps the card, from the readings since the last call; null = the driver does not say.</summary>
        public Dictionary<long, int> Processes(int i)
        {
            uint count = (uint)rows.Length;
            if (cards[i] == IntPtr.Zero) return null;
            int code = nvmlDeviceGetProcessUtilization(cards[i], rows, ref count, since);
            Dictionary<long, int> r = new Dictionary<long, int>();
            // No reading since then: nobody used the card.
            if (code == NotFound) return r;
            if (code != 0) return null;
            Dictionary<long, ulong> newest = new Dictionary<long, ulong>();
            for (int n = 0; n < Math.Min(count, rows.Length); n++)
            {
                ulong at;
                if (rows[n].Pid == 0 || newest.TryGetValue(rows[n].Pid, out at) && at >= rows[n].At) continue;
                newest[rows[n].Pid] = rows[n].At;
                r[rows[n].Pid] = (int)rows[n].Busy;
                if (rows[n].At > since) since = rows[n].At;
            }
            return r;
        }

        public void Dispose() { nvmlShutdown(); }
    }
}
