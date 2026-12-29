// A process held by its handle: as long as it is held, its number belongs to nobody else, so what was checked is what ends.
using System;
using System.ComponentModel;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public sealed class HeldProcess : IDisposable
    {
        const uint PROCESS_TERMINATE = 1, PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        const int ProcessProtectionLevelInfo = 7, ERROR_ACCESS_DENIED = 5;
        const uint PROTECTION_LEVEL_NONE = 0xFFFFFFFE, STILL_ACTIVE = 259;

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern uint GetProcessId(IntPtr process);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool TerminateProcess(IntPtr process, uint code);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetProcessTimes(IntPtr process, out long created, out long ended, out long kernel, out long user);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref int size);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern int GetPackageFullName(IntPtr process, ref int length, StringBuilder name);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool IsProcessCritical(IntPtr process, out bool critical);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetProcessInformation(IntPtr process, int what, out uint value, int size);

        readonly IntPtr handle;
        public readonly long Pid;

        HeldProcess(long pid, IntPtr handle)
        {
            Pid = pid;
            this.handle = handle;
        }

        public void Dispose() { Native.CloseHandle(handle); }

        /// <summary>null = there is none or this account may not; `denied` tells which.</summary>
        static HeldProcess Open(long pid, uint access, out bool denied)
        {
            denied = false;
            if (pid <= 0 || pid > uint.MaxValue) return null;
            IntPtr h = Native.OpenProcess(access, false, (uint)pid);
            if (h != IntPtr.Zero)
            {
                // Windows leaves out the two lowest bits: 4567 opens the process 4564, which nobody has then looked up by that number.
                if (GetProcessId(h) == pid) return new HeldProcess(pid, h);
                Native.CloseHandle(h);
                return null;
            }
            denied = Marshal.GetLastWin32Error() == ERROR_ACCESS_DENIED;
            return null;
        }

        /// <summary>The smallest right there is: Windows gives it also for most processes of other accounts.</summary>
        public static HeldProcess ToLook(long pid, out bool denied) { return Open(pid, PROCESS_QUERY_LIMITED_INFORMATION, out denied); }

        public static HeldProcess ToEnd(long pid, out bool denied) { return Open(pid, PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION | Native.SYNCHRONIZE, out denied); }

        /// <summary>When it was made, in 100 ns; 0 = Windows did not tell. The same number the table of processes has.</summary>
        public long Born
        {
            get
            {
                long created, a, b, c;
                return GetProcessTimes(handle, out created, out a, out b, out c) ? created : 0;
            }
        }

        /// <summary>null = Windows did not tell.</summary>
        public string Program
        {
            get
            {
                StringBuilder sb = new StringBuilder(32768);
                int size = sb.Capacity;
                return QueryFullProcessImageName(handle, 0, sb, ref size) && sb.Length > 0 ? ProgramFile.Long(sb.ToString()) : null;
            }
        }

        /// <summary>„Name_version_…” of the package it was started from (the Store, Game Pass); null = from none.</summary>
        public string Package
        {
            get
            {
                StringBuilder sb = new StringBuilder(1024);
                int length = sb.Capacity;
                return GetPackageFullName(handle, ref length, sb) == 0 && sb.Length > 0 ? sb.ToString() : null;
            }
        }

        public bool Critical
        {
            get
            {
                bool critical;
                return IsProcessCritical(handle, out critical) && critical;
            }
        }

        /// <summary>Ended by nobody but Windows itself (PPL).</summary>
        public bool Shielded
        {
            get
            {
                uint level;
                return GetProcessInformation(handle, ProcessProtectionLevelInfo, out level, 4) && level != PROTECTION_LEVEL_NONE;
            }
        }

        public bool Ended
        {
            get
            {
                uint code;
                return Native.GetExitCodeProcess(handle, out code) && code != STILL_ACTIVE;
            }
        }

        /// <summary>false = it is still there after that time. Throws when Windows refuses.</summary>
        public bool End(int waitMs)
        {
            if (!TerminateProcess(handle, 1))
            {
                int e = Marshal.GetLastWin32Error();
                if (!Ended) throw new Win32Exception(e);
            }
            return Native.WaitForSingleObject(handle, (uint)waitMs) == 0;
        }

        /// <summary>The time of birth goes to the window as text: a number of this size loses its end there.</summary>
        public static string Text(long born) { return born.ToString(CultureInfo.InvariantCulture); }
    }
}
