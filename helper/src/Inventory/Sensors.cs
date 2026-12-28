// sensors.read: temperatures from the places that need no driver of ours (spec. 6): the card's library, the disks' own
// answer. Where nobody says, the row stays and says why.
using System;
using System.Collections.Generic;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class Sensors
    {
        const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x2D1400;
        const int DeviceProperty = 0, TemperatureProperty = 52, MaxDisks = 32;
        const short NotReported = short.MinValue;

        public static void Fill(JObj r)
        {
            List<object> rows = new List<object>();
            Cards(rows);
            for (int i = 0; i < MaxDisks; i++) Disk(i, rows);
            rows.Add(Row("procesor", "procesor", ProcessorName(), null, "Brak danych. Windows nie podaje tej temperatury bez dodatkowego sterownika, a RegulatedSpace żadnego nie instaluje."));
            r.Set("rows", rows);
        }

        static JObj Row(string id, string kind, string name, int? celsius, string detail)
        {
            return new JObj().Set("id", id).Set("kind", kind).Set("name", name).Set("celsius", celsius == null ? null : (object)(long)celsius.Value).Set("health", null).Set("detail", detail);
        }

        static void Cards(List<object> rows)
        {
            Nvml nvml = Nvml.Open();
            if (nvml == null)
            {
                rows.Add(Row("karta", "karta", "Karta graficzna", null, "Brak danych. Odczyt działa tylko z kartą NVIDIA i jej sterownikiem."));
                return;
            }
            using (nvml)
            {
                for (int i = 0; i < nvml.Count; i++)
                {
                    int? c = nvml.Celsius(i);
                    rows.Add(Row("karta:" + i, "karta", nvml.Name(i) ?? "Karta graficzna", c, c == null ? "Karta nie podała temperatury." : ""));
                }
            }
        }

        static string ProcessorName()
        {
            using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0"))
            {
                string name = k == null ? null : k.GetValue("ProcessorNameString") as string;
                return string.IsNullOrWhiteSpace(name) ? "Procesor" : name.Trim();
            }
        }

        static byte[] Ask(SafeFileHandle h, int property, out int got)
        {
            byte[] query = new byte[12], answer = new byte[4096];
            BitConverter.GetBytes(property).CopyTo(query, 0);
            return Native.DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, answer, answer.Length, out got, IntPtr.Zero) ? answer : null;
        }

        public static string DiskName(SafeFileHandle disk, int number)
        {
            int got;
            byte[] about = Ask(disk, DeviceProperty, out got);
            string name = about == null ? "" : (Text(about, 12, got) + " " + Text(about, 16, got)).Trim();
            return name.Length == 0 ? "Dysk " + (number + 1) : name;
        }

        static void Disk(int number, List<object> rows)
        {
            // No access asked for: enough for these questions, and an ordinary account may ask them.
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + number, 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) return;
                int got;
                byte[] t = Ask(h, TemperatureProperty, out got);
                int? celsius = null;
                // STORAGE_TEMPERATURE_DATA_DESCRIPTOR: a header of 24 bytes, then 16 for each sensor. The first is the whole disk.
                if (t != null && got >= 40 && BitConverter.ToUInt16(t, 12) > 0)
                {
                    short c = BitConverter.ToInt16(t, 26);
                    // Zero comes from disks that answer the question without having a sensor.
                    if (c != NotReported && c != 0) celsius = c;
                }
                rows.Add(Row("dysk:" + number, "dysk", DiskName(h, number), celsius, celsius == null ? "Brak danych. Dysk nie podał temperatury." : ""));
            }
        }

        /// <summary>A text of the descriptor, ending with zero, at the place written at `at`.</summary>
        static string Text(byte[] b, int at, int length)
        {
            int from = BitConverter.ToInt32(b, at);
            if (from <= 0 || from >= length) return "";
            int end = Array.IndexOf(b, (byte)0, from);
            return Encoding.ASCII.GetString(b, from, (end < 0 ? length : end) - from).Trim();
        }
    }
}
