// Windows' own table of processes and the times of its processors, as Task Manager reads them: for the list „Na żywo”
// (ProcessSample.cs), for the recording (Recorder.cs) and for the measurement of a start (BootRun.cs). It needs no access to
// the processes, so none is missing.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public static partial class ProcessTable
    {
        const int SystemProcessInformation = 5;
        const int ProcessCommandLineInformation = 60;
        const uint LengthMismatch = 0xC0000004, PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        [DllImport("ntdll.dll")]
        static extern uint NtQuerySystemInformation(int what, IntPtr buffer, int size, out int needed);
        [DllImport("ntdll.dll")]
        static extern int NtQueryInformationProcess(IntPtr process, int what, IntPtr buffer, int size, out int needed);

        [StructLayout(LayoutKind.Sequential)]
        struct MEMORYSTATUSEX
        {
            public uint Length, Load;
            public ulong Total, Available, TotalPage, AvailablePage, TotalVirtual, AvailableVirtual, AvailableExtended;
        }
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX status);

        /// <summary>The whole of one kind of information, in a buffer that grows until it fits.</summary>
        public static byte[] Query(int what, int size)
        {
            while (true)
            {
                IntPtr b = Marshal.AllocHGlobal(size);
                try
                {
                    int needed;
                    uint status = NtQuerySystemInformation(what, b, size, out needed);
                    if (status == LengthMismatch)
                    {
                        // Processes are born between the two calls.
                        size = Math.Max(needed, size) + 64 * 1024;
                        continue;
                    }
                    if (status != 0) throw new InvalidOperationException("Windows nie oddał danych o systemie (" + what + ", 0x" + status.ToString("X8") + ").");
                    byte[] r = new byte[needed > 0 && needed <= size ? needed : size];
                    Marshal.Copy(b, r, 0, r.Length);
                    // The names are pointers into the buffer: turned into places in it while its address is known.
                    if (what == SystemProcessInformation) Rebase(r, b.ToInt64());
                    return r;
                }
                finally { Marshal.FreeHGlobal(b); }
            }
        }

        static void Rebase(byte[] r, long from)
        {
            for (int at = 0; ;)
            {
                long name = BitConverter.ToInt64(r, at + 64);
                BitConverter.GetBytes(name == 0 ? -1L : name - from).CopyTo(r, at + 64);
                int next = BitConverter.ToInt32(r, at);
                if (next == 0) return;
                at += next;
            }
        }

        /// <summary>SYSTEM_PROCESS_INFORMATION of 64-bit Windows; the agent runs there as a 64-bit program.</summary>
        public static Dictionary<long, ProcessState> Read()
        {
            if (IntPtr.Size != 8) throw new InvalidOperationException("Program działa tylko na 64-bitowym Windowsie.");
            byte[] b = Query(SystemProcessInformation, 1024 * 1024);
            Dictionary<long, ProcessState> r = new Dictionary<long, ProcessState>();
            for (int at = 0; ;)
            {
                ProcessState p = new ProcessState();
                p.Pid = BitConverter.ToInt64(b, at + 80);
                p.Parent = BitConverter.ToInt64(b, at + 88);
                p.PrivateBytes = BitConverter.ToInt64(b, at + 8);
                p.HardFaults = BitConverter.ToUInt32(b, at + 16);
                p.Created = BitConverter.ToInt64(b, at + 32);
                p.Session = BitConverter.ToUInt32(b, at + 100);
                p.CpuTicks = BitConverter.ToInt64(b, at + 40) + BitConverter.ToInt64(b, at + 48);
                p.ReadBytes = BitConverter.ToInt64(b, at + 232);
                p.WriteBytes = BitConverter.ToInt64(b, at + 240);
                int length = BitConverter.ToUInt16(b, at + 56);
                long name = BitConverter.ToInt64(b, at + 64);
                p.Name = name >= 0 && name + length <= b.Length ? Encoding.Unicode.GetString(b, (int)name, length) : p.Pid == 4 ? "System" : "";
                // Process 0 is the time when nothing runs.
                if (p.Pid != 0) r[p.Pid] = p;
                int next = BitConverter.ToInt32(b, at);
                if (next == 0) return r;
                at += next;
            }
        }

        /// <summary>Of a process of another account Windows may not tell; then the name alone has to do.</summary>
        public static string PathOf(long pid)
        {
            bool denied;
            using (HeldProcess h = HeldProcess.ToLook(pid, out denied)) return h == null ? null : h.Program;
        }

        /// <summary>null = Windows does not tell it of a process of another account, or the process has ended.</summary>
        public static string CommandOf(long pid)
        {
            IntPtr h = Native.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, (uint)pid);
            if (h == IntPtr.Zero) return null;
            // UNICODE_STRING and the text it points at, which is no longer than 64 KB.
            const int Room = 16 + 65536;
            IntPtr b = Marshal.AllocHGlobal(Room);
            try
            {
                int got;
                if (NtQueryInformationProcess(h, ProcessCommandLineInformation, b, Room, out got) != 0) return null;
                IntPtr text = Marshal.ReadIntPtr(b, 8);
                return text == IntPtr.Zero ? "" : Marshal.PtrToStringUni(text, (ushort)Marshal.ReadInt16(b) / 2);
            }
            finally
            {
                Marshal.FreeHGlobal(b);
                Native.CloseHandle(h);
            }
        }

        public static void Memory(out long total, out long used)
        {
            MEMORYSTATUSEX m = new MEMORYSTATUSEX();
            m.Length = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
            if (!GlobalMemoryStatusEx(ref m)) throw new Win32Exception();
            total = (long)m.Total;
            used = (long)(m.Total - m.Available);
        }

        /// <summary>The name of its file, when nobody knows how the program calls itself.</summary>
        public static string ShownName(ProcessState p)
        {
            if (p.Pid == 4) return "System";
            return p.Name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? p.Name.Substring(0, p.Name.Length - 4) : p.Name;
        }
    }

    /// <summary>The time every logical processor spent idle, busy and in the interrupts of drivers, in 100 ns.</summary>
    public sealed class CpuTimes
    {
        const int SystemProcessorPerformanceInformation = 8, Step = 48;
        public long[] Idle, All, Interrupts;

        public static CpuTimes Read()
        {
            byte[] b = ProcessTable.Query(SystemProcessorPerformanceInformation, Step * Environment.ProcessorCount);
            int n = b.Length / Step;
            CpuTimes t = new CpuTimes();
            t.Idle = new long[n];
            t.All = new long[n];
            t.Interrupts = new long[n];
            for (int i = 0; i < n; i++)
            {
                t.Idle[i] = BitConverter.ToInt64(b, i * Step);
                // The kernel's time has the idle one inside.
                t.All[i] = BitConverter.ToInt64(b, i * Step + 8) + BitConverter.ToInt64(b, i * Step + 16);
                t.Interrupts[i] = BitConverter.ToInt64(b, i * Step + 24) + BitConverter.ToInt64(b, i * Step + 32);
            }
            return t;
        }

        public static double Share(long part, long all) { return all <= 0 ? 0 : Math.Min(100, Math.Max(0, 100.0 * part / all)); }

        public static double Busy(CpuTimes a, CpuTimes b)
        {
            long idle = 0, all = 0;
            for (int i = 0; i < Math.Min(a.All.Length, b.All.Length); i++)
            {
                idle += b.Idle[i] - a.Idle[i];
                all += b.All[i] - a.All[i];
            }
            return all <= 0 ? 0 : 100 - Share(idle, all);
        }

        /// <summary>For how long the computer has been awake, ms; the time it slept does not count.</summary>
        public static long Awake()
        {
            ulong time;
            Native.QueryUnbiasedInterruptTime(out time);
            return (long)(time / 10000);
        }
    }
}
