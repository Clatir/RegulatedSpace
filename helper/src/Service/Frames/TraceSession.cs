// The session of events that PresentMon opens in Windows. It belongs to Windows and not to the program, so it stays after a
// program that was killed, and has to be closed by name.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

namespace RegulatedSpace
{
    public static class TraceSession
    {
        const uint QUERY = 0, STOP = 1;
        const int NOT_FOUND = 4201, MORE_DATA = 234;
        // EVENT_TRACE_PROPERTIES in a 64-bit process: 120 bytes, then room for the name and for the file.
        const int Head = 120, Name = 2048, FlagsAt = 44, LostAt = 88, LostLiveAt = 100, FileNameAt = 112, NameAt = 116;
        const int TracedGuid = 0x20000;

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "ControlTraceW")]
        static extern int ControlTrace(ulong session, string name, byte[] properties, uint what);

        static int Control(string name, uint what, out byte[] b)
        {
            b = new byte[Head + 2 * Name];
            BitConverter.GetBytes(b.Length).CopyTo(b, 0);
            BitConverter.GetBytes(TracedGuid).CopyTo(b, FlagsAt);
            BitConverter.GetBytes(Head).CopyTo(b, NameAt);
            BitConverter.GetBytes(Head + Name).CopyTo(b, FileNameAt);
            return ControlTrace(0, name, b, what);
        }

        /// <summary>true = there was one and it is closed now.</summary>
        public static bool Close(string name)
        {
            byte[] b;
            int e = Control(name, STOP, out b);
            if (e == 0 || e == MORE_DATA) return true;
            if (e != NOT_FOUND) Log.Warn("sesja śledzenia " + name + ": " + new Win32Exception(e).Message);
            return false;
        }

        /// <summary>How many events Windows had no room for since the session began; null = not known.</summary>
        public static long? Lost(string name)
        {
            byte[] b;
            int e = Control(name, QUERY, out b);
            if (e != 0 && e != MORE_DATA) return null;
            return (long)BitConverter.ToUInt32(b, LostAt) + BitConverter.ToUInt32(b, LostLiveAt);
        }
    }
}
