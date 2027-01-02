// The log Windows keeps of every change on a disk (the USN journal). The number of its last change lies with each file and no
// program can put it back, unlike the dates; without the log a content of the same length under the old dates leaves no trace.
using System;
using System.ComponentModel;
using System.Globalization;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class DiskLog
    {
        const uint FSCTL_QUERY_USN_JOURNAL = 0x900F4, FSCTL_READ_FILE_USN_DATA = 0x900EB, FSCTL_WRITE_USN_CLOSE_RECORD = 0x900EF, FSCTL_READ_USN_JOURNAL = 0x900BB;
        const int BeingDeleted = 1178, NotActive = 1179;

        /// <summary>Asks and returns the number at `at` of the answer; null = Windows keeps no log of this disk, or is just removing it.</summary>
        static long? Ask(SafeFileHandle h, uint what, int at)
        {
            byte[] b = new byte[1024];
            int got;
            if (Native.DeviceIoControl(h, what, null, 0, b, b.Length, out got, IntPtr.Zero)) return BitConverter.ToInt64(b, at);
            int e = Marshal.GetLastWin32Error();
            if (e != BeingDeleted && e != NotActive) throw new Win32Exception(e);
            return null;
        }

        /// <summary>Which log it is: one that was removed and begun anew has another number. null = there is none.</summary>
        public static string Of(SafeFileHandle volume)
        {
            long? id = Ask(volume, FSCTL_QUERY_USN_JOURNAL, 0);
            return id == null ? null : id.Value.ToString("x16", CultureInfo.InvariantCulture);
        }

        /// <summary>The number the next change on this disk will get.</summary>
        public static long Next(SafeFileHandle volume)
        {
            // USN_JOURNAL_DATA.NextUsn
            return Ask(volume, FSCTL_QUERY_USN_JOURNAL, 16) ?? 0;
        }

        /// <summary>
        /// Tells of every change from `from` to `to`, and returns where to go on the next time. null = nobody can say what happened: it is
        /// another log, or its beginning was dropped to make room.
        /// </summary>
        public static long? Since(SafeFileHandle volume, string log, long from, long to, Action<long, long> touched)
        {
            const int entryDeleted = 1181, invalidParameter = 87, most = 1 << 20, least = 1 << 16;
            if (from > to) return null;
            // READ_USN_JOURNAL_DATA_V0: where to begin, which reasons (all), …, which log.
            byte[] ask = new byte[40], b = new byte[(int)Math.Min(most, Math.Max(least, to - from + 4096))];
            BitConverter.GetBytes(uint.MaxValue).CopyTo(ask, 8);
            BitConverter.GetBytes(long.Parse(log, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture)).CopyTo(ask, 32);
            long begin = from;
            while (from < to)
            {
                int got;
                BitConverter.GetBytes(from).CopyTo(ask, 0);
                if (!Native.DeviceIoControl(volume, FSCTL_READ_USN_JOURNAL, ask, ask.Length, b, b.Length, out got, IntPtr.Zero))
                {
                    int e = Marshal.GetLastWin32Error();
                    if (e == BeingDeleted || e == NotActive || e == entryDeleted || e == invalidParameter) return null;
                    throw new Win32Exception(e);
                }
                long next = DiskChanges.Read(b, got, touched);
                if (next <= from) return null;
                from = next;
            }
            // Asked from 0, where a new log begins, Windows starts with the oldest change it still has and says nothing of those before.
            // USN_JOURNAL_DATA.FirstUsn
            if (begin == 0 && (Ask(volume, FSCTL_QUERY_USN_JOURNAL, 8) ?? 1) > 0) return null;
            return from;
        }

        /// <summary>The number of the last change of an open file or folder; 0 = none was noted.</summary>
        public static long Last(SafeFileHandle h)
        {
            // USN_RECORD_V2.Usn
            return Ask(h, FSCTL_READ_FILE_USN_DATA, 24) ?? 0;
        }

        /// <summary>
        /// Ends the note about what was done with it so far and returns its number. Windows would do that only when the last one
        /// who has it open lets it go, an antivirus too, and the number would change once more.
        /// </summary>
        public static long End(SafeFileHandle h)
        {
            return Ask(h, FSCTL_WRITE_USN_CLOSE_RECORD, 0) ?? 0;
        }
    }
}
