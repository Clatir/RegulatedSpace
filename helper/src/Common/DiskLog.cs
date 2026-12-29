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
        const uint FSCTL_QUERY_USN_JOURNAL = 0x900F4, FSCTL_READ_FILE_USN_DATA = 0x900EB, FSCTL_WRITE_USN_CLOSE_RECORD = 0x900EF;

        /// <summary>Asks and returns the number at `at` of the answer; null = Windows keeps no log of this disk, or is just removing it.</summary>
        static long? Ask(SafeFileHandle h, uint what, int at)
        {
            const int beingDeleted = 1178, notActive = 1179;
            byte[] b = new byte[1024];
            int got;
            if (Native.DeviceIoControl(h, what, null, 0, b, b.Length, out got, IntPtr.Zero)) return BitConverter.ToInt64(b, at);
            int e = Marshal.GetLastWin32Error();
            if (e != beingDeleted && e != notActive) throw new Win32Exception(e);
            return null;
        }

        /// <summary>Which log it is: one that was removed and begun anew has another number. null = there is none.</summary>
        public static string Of(SafeFileHandle volume)
        {
            long? id = Ask(volume, FSCTL_QUERY_USN_JOURNAL, 0);
            return id == null ? null : id.Value.ToString("x16", CultureInfo.InvariantCulture);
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
