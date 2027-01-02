// Whether a disk has a head that moves. Several files read at once from such a disk take longer than one after another; from
// any other kind they take a fraction of the time. Asking changes nothing and does not wake a disk that sleeps.
using System;
using System.Collections.Generic;
using System.Globalization;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class SpinningDisk
    {
        const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x2D1400;
        const int SeekPenaltyProperty = 7;

        /// <summary>null = it cannot be opened.</summary>
        public static SafeFileHandle Open(int number)
        {
            SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + number.ToString(CultureInfo.InvariantCulture), 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero);
            if (!h.IsInvalid) return h;
            h.Dispose();
            return null;
        }

        /// <summary>null = the disk does not say.</summary>
        public static bool? Is(SafeFileHandle disk)
        {
            byte[] query = new byte[12], answer = new byte[12];
            BitConverter.GetBytes(SeekPenaltyProperty).CopyTo(query, 0);
            int got;
            // DEVICE_SEEK_PENALTY_DESCRIPTOR.
            bool said = Native.DeviceIoControl(disk, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, answer, answer.Length, out got, IntPtr.Zero) && got >= 9;
            return said ? answer[8] != 0 : (bool?)null;
        }

        /// <summary>Every disk under this letter says that it has no such head. A network letter has no disk to ask, and neither has one that does not answer.</summary>
        public static bool Never(string letter)
        {
            List<int> disks = Volumes.Drives(letter);
            foreach (int n in disks)
                using (SafeFileHandle h = Open(n))
                    if (h == null || Is(h) != false) return false;
            return disks.Count > 0;
        }
    }
}
