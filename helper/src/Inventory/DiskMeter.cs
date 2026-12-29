// How busy each disk of the computer is, from the counters Windows keeps anyway: for the recording (Recorder.cs) and for the
// measurement of a start (BootRun.cs).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class DiskMeter
    {
        const int MaxDisks = 32;
        const uint IOCTL_DISK_PERFORMANCE = 0x70020;
        const int NotReady = 21, NoMedia = 1112;

        public sealed class Drive : IDisposable
        {
            public int Number;
            public string Name;
            public SafeFileHandle Handle;
            public byte[] Before;
            public void Dispose() { Handle.Dispose(); }
        }

        /// <summary>The answer: how many disks are there and do not say how busy they are; a card reader without a card is not one.</summary>
        public static int Open(List<Drive> drives)
        {
            int silent = 0;
            for (int i = 0; i < MaxDisks; i++)
            {
                SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + i, 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero);
                if (h.IsInvalid) { h.Dispose(); continue; }
                if (Performance(h) == null)
                {
                    int why = Marshal.GetLastWin32Error();
                    if (why != NotReady && why != NoMedia) silent++;
                    h.Dispose();
                    continue;
                }
                Drive d = new Drive();
                d.Handle = h;
                d.Number = i;
                drives.Add(d);
            }
            return silent;
        }

        /// <summary>DISK_PERFORMANCE; null = the disk does not say.</summary>
        public static byte[] Performance(SafeFileHandle h)
        {
            byte[] b = new byte[96];
            int got;
            return Native.DeviceIoControl(h, IOCTL_DISK_PERFORMANCE, null, 0, b, b.Length, out got, IntPtr.Zero) ? b : null;
        }

        /// <summary>0–100 between two readings of one disk.</summary>
        public static double Busy(byte[] a, byte[] b)
        {
            long query = BitConverter.ToInt64(b, 56) - BitConverter.ToInt64(a, 56), idle = BitConverter.ToInt64(b, 32) - BitConverter.ToInt64(a, 32);
            return query <= 0 ? 0 : 100 - CpuTimes.Share(idle, query);
        }
    }
}
