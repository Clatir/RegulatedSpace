// The NVIDIA card through the library its driver puts in System32. No NVIDIA card or no library: Open answers null.
using System;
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

        [StructLayout(LayoutKind.Sequential)] struct Rates { public uint Gpu, Memory; }
        [StructLayout(LayoutKind.Sequential)] struct Memory { public ulong Total, Free, Used; }

        readonly IntPtr[] cards;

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

        public long? MemoryUsed(int i)
        {
            Memory m;
            return cards[i] != IntPtr.Zero && nvmlDeviceGetMemoryInfo(cards[i], out m) == 0 ? (long?)m.Used : null;
        }

        public void Dispose() { nvmlShutdown(); }
    }
}
