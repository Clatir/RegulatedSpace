// The battery of a laptop: how much it held when new, how much it holds today and how many times it was charged, as the
// battery itself says. Asking changes nothing. A computer without one has no rows.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class Battery
    {
        static readonly Guid Class = new Guid("72631e54-78a4-11d0-bcf7-00aa00b7b32a");
        const uint QUERY_TAG = 0x294040, QUERY_INFORMATION = 0x294044;
        const uint Present = 2, Interfaces = 0x10;
        const int Information = 0, Name = 4, Maker = 6;
        const uint SystemBattery = 0x80000000, Relative = 0x40000000, ShortTerm = 0x20000000;
        const int NoMore = 259, MaxBatteries = 16;

        [StructLayout(LayoutKind.Sequential)]
        struct INTERFACE { public int Size; public Guid Class; public uint Flags; public IntPtr Reserved; }

        [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid of, string enumerator, IntPtr window, uint flags);
        [DllImport("setupapi.dll", SetLastError = true)] static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr device, ref Guid of, int number, ref INTERFACE found);
        [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref INTERFACE of, byte[] detail, int size, out int needed, IntPtr device);
        [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);

        static List<string> Devices()
        {
            List<string> all = new List<string>();
            Guid of = Class;
            IntPtr set = SetupDiGetClassDevs(ref of, null, IntPtr.Zero, Present | Interfaces);
            if (set == new IntPtr(-1)) throw new Win32Exception();
            try
            {
                for (int i = 0; i < MaxBatteries; i++)
                {
                    INTERFACE found = new INTERFACE();
                    found.Size = Marshal.SizeOf(typeof(INTERFACE));
                    if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref of, i, ref found))
                    {
                        if (Marshal.GetLastWin32Error() != NoMore) throw new Win32Exception();
                        break;
                    }
                    int needed;
                    SetupDiGetDeviceInterfaceDetail(set, ref found, null, 0, out needed, IntPtr.Zero);
                    if (needed < 8 || needed > 64 * 1024) continue;
                    byte[] detail = new byte[needed];
                    // SP_DEVICE_INTERFACE_DETAIL_DATA: its size without the path, as this Windows aligns it, then the path.
                    BitConverter.GetBytes(IntPtr.Size == 8 ? 8 : 6).CopyTo(detail, 0);
                    if (SetupDiGetDeviceInterfaceDetail(set, ref found, detail, needed, out needed, IntPtr.Zero)) all.Add(Encoding.Unicode.GetString(detail, 4, detail.Length - 4).TrimEnd('\0'));
                }
            }
            finally { SetupDiDestroyDeviceInfoList(set); }
            return all;
        }

        public static List<object> Read()
        {
            List<object> rows = new List<object>();
            foreach (string device in Devices())
            {
                using (SafeFileHandle h = Native.CreateFile(device, Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
                {
                    if (h.IsInvalid) throw new Win32Exception();
                    byte[] tag = new byte[4], b = new byte[36];
                    int got;
                    // The empty place of a second battery has no tag.
                    if (!Native.DeviceIoControl(h, QUERY_TAG, new byte[4], 4, tag, 4, out got, IntPtr.Zero) || BitConverter.ToUInt32(tag, 0) == 0) continue;
                    if (!Ask(h, tag, Information, b, out got) || got < 36) continue;
                    uint can = BitConverter.ToUInt32(b, 0), designed = BitConverter.ToUInt32(b, 12), full = BitConverter.ToUInt32(b, 16), cycles = BitConverter.ToUInt32(b, 32);
                    // A UPS on the desk or the battery of a mouse is not the battery of this computer.
                    if ((can & SystemBattery) == 0 || (can & ShortTerm) != 0) continue;
                    bool units = (can & Relative) == 0;
                    rows.Add(new JObj().Set("name", Text(h, tag, Name)).Set("maker", Text(h, tag, Maker))
                        .Set("designed", Known(designed)).Set("full", Known(full)).Set("milliwattHours", units)
                        // Zero is what a battery says that does not count.
                        .Set("cycles", cycles == 0 || cycles == uint.MaxValue ? null : (object)(long)cycles));
                }
            }
            return rows;
        }

        static object Known(uint n) { return n == 0 || n == uint.MaxValue ? null : (object)(long)n; }

        /// <summary>BATTERY_QUERY_INFORMATION: the tag, what is asked, the rate.</summary>
        static bool Ask(SafeFileHandle h, byte[] tag, int what, byte[] answer, out int got)
        {
            byte[] q = new byte[12];
            tag.CopyTo(q, 0);
            BitConverter.GetBytes(what).CopyTo(q, 4);
            return Native.DeviceIoControl(h, QUERY_INFORMATION, q, q.Length, answer, answer.Length, out got, IntPtr.Zero);
        }

        static string Text(SafeFileHandle h, byte[] tag, int what)
        {
            byte[] b = new byte[512];
            int got;
            if (!Ask(h, tag, what, b, out got)) return null;
            string s = Encoding.Unicode.GetString(b, 0, got / 2 * 2).TrimEnd('\0').Trim();
            return s.Length == 0 ? null : s;
        }
    }
}
