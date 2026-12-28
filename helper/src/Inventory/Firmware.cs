// The memory modules and the date of the BIOS from the table the firmware leaves for Windows (SMBIOS, DSP0134). The table is
// asked for directly: no WMI, and an ordinary account may ask. Reading the bytes is pure (helper/tests/slow-cli).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public sealed class MemoryModule
    {
        public long Bytes;
        /// <summary>Millions of transfers per second; null = the firmware does not say.</summary>
        public int? Declared, Running;
        public string Place;
    }

    public sealed class FirmwareFacts
    {
        public readonly List<MemoryModule> Modules = new List<MemoryModule>();
        /// <summary>null = the firmware does not say.</summary>
        public int? Slots;
        /// <summary>„2023-05-14”</summary>
        public string BiosDate;
        public string BiosVersion;

        const int Bios = 0, MemoryArray = 16, MemoryDevice = 17, End = 127;
        const int SystemMemory = 3;

        /// <summary>`b`: the structures alone, without the eight bytes Windows puts before them.</summary>
        public static FirmwareFacts Read(byte[] b)
        {
            FirmwareFacts f = new FirmwareFacts();
            int slots = 0;
            for (int at = 0; at + 4 <= b.Length; )
            {
                int type = b[at], length = b[at + 1];
                if (length < 4 || at + length > b.Length) break;
                // The texts lie behind the structure and end with an empty one.
                int texts = at + length, end = texts;
                while (end + 1 < b.Length && (b[end] != 0 || b[end + 1] != 0)) end++;
                if (type == Bios && f.BiosDate == null)
                {
                    f.BiosVersion = Text(b, texts, end, Byte(b, at, length, 5));
                    f.BiosDate = Date(Text(b, texts, end, Byte(b, at, length, 8)));
                }
                else if (type == MemoryArray && Byte(b, at, length, 5) == SystemMemory) slots += Word(b, at, length, 0x0D);
                else if (type == MemoryDevice) Module(f, b, at, length, texts, end);
                else if (type == End) break;
                at = end + 2;
            }
            if (slots > 0) f.Slots = slots;
            return f;
        }

        static void Module(FirmwareFacts f, byte[] b, int at, int length, int texts, int end)
        {
            int size = Word(b, at, length, 0x0C);
            long bytes = size == 0x7FFF ? (long)(Long(b, at, length, 0x1C) & 0x7FFFFFFF) << 20 : (size & 0x8000) != 0 ? (long)(size & 0x7FFF) << 10 : (long)size << 20;
            // An empty place, or one whose size nobody knows.
            if (bytes == 0 || size == 0xFFFF) return;
            // The memory of a card and the chip that keeps the BIOS (ROM, flash and their kin) are not what programs run in.
            int kind = Byte(b, at, length, 0x12);
            if (kind == 0x05 || kind >= 0x08 && kind <= 0x0C) return;
            MemoryModule m = new MemoryModule();
            m.Bytes = bytes;
            m.Declared = Speed(b, at, length, 0x15, 0x54);
            m.Running = Speed(b, at, length, 0x20, 0x58);
            m.Place = Text(b, texts, end, Byte(b, at, length, 0x10));
            f.Modules.Add(m);
        }

        /// <summary>0 = not known; 0xFFFF = the number is too large for here and stands in the second place.</summary>
        static int? Speed(byte[] b, int at, int length, int place, int large)
        {
            long n = Word(b, at, length, place);
            if (n == 0xFFFF) n = Long(b, at, length, large) & 0x7FFFFFFF;
            return n == 0 || n > 1000000 ? null : (int?)n;
        }

        static int Byte(byte[] b, int at, int length, int place) { return place < length ? b[at + place] : 0; }
        static int Word(byte[] b, int at, int length, int place) { return place + 2 <= length ? BitConverter.ToUInt16(b, at + place) : 0; }
        static uint Long(byte[] b, int at, int length, int place) { return place + 4 <= length ? BitConverter.ToUInt32(b, at + place) : 0; }

        static string Text(byte[] b, int from, int end, int number)
        {
            if (number == 0) return null;
            for (int at = from; at < end; number--)
            {
                int stop = Array.IndexOf(b, (byte)0, at);
                if (stop < 0 || stop > end) stop = end;
                if (number == 1)
                {
                    string s = Encoding.ASCII.GetString(b, at, stop - at).Trim();
                    return s.Length == 0 ? null : s;
                }
                at = stop + 1;
            }
            return null;
        }

        /// <summary>„05/14/2023”, in old tables „05/14/23”.</summary>
        static string Date(string s)
        {
            DateTime t;
            return s != null && DateTime.TryParseExact(s, new[] { "MM/dd/yyyy", "MM/dd/yy" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out t) ? t.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;
        }
    }

    public static class Firmware
    {
        const uint RSMB = 0x52534D42;

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern uint GetSystemFirmwareTable(uint provider, uint table, byte[] buffer, uint size);

        /// <summary>null = the firmware left no table.</summary>
        public static FirmwareFacts Read()
        {
            uint size = GetSystemFirmwareTable(RSMB, 0, null, 0);
            if (size <= 8 || size > 4 * 1024 * 1024) return null;
            byte[] b = new byte[size];
            if (GetSystemFirmwareTable(RSMB, 0, b, size) != size) return null;
            byte[] table = new byte[Math.Min(size - 8, BitConverter.ToUInt32(b, 4))];
            Array.Copy(b, 8, table, 0, table.Length);
            return FirmwareFacts.Read(table);
        }
    }
}
