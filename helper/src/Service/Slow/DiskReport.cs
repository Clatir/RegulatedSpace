// What a disk says about its own health, from raw answers to a sentence. Pure (helper/tests/slow-cli). Only values with one
// meaning for every maker are judged; for the rest there is no opinion.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace RegulatedSpace
{
    public sealed class DiskReport
    {
        public const string Good = "dobry", Watch = "uwaga", Bad = "zly";

        /// <summary>null = not known.</summary>
        public string Health;
        public int? Celsius;
        public string Detail;
        /// <summary>
        /// The same disk on another day: its number in Windows may change, its serial number does not. Only a sum of it leaves
        /// the service. null = nobody can tell this disk from another one.
        /// </summary>
        public string Key;
        /// <summary>false = the disk has no serial number; null = it did not answer.</summary>
        public bool? Serial;
        /// <summary>The disk's own counters, for a comparison with an earlier day; null = this disk has none like it.</summary>
        public long? Used, Spare, Errors, Written, Moved, Waiting, Lost;

        public const int NvmeLog = 512, SmartData = 512;
        const string Copy = " Zrób kopię ważnych plików.";

        public static DiskReport Unknown(string why)
        {
            DiskReport r = new DiskReport();
            r.Detail = why;
            return r;
        }

        /// <summary>`about`: STORAGE_DEVICE_DESCRIPTOR, null = no answer.</summary>
        public void Name(byte[] about)
        {
            if (about == null) return;
            string serial = Text(about, 24);
            Serial = serial.Trim('0', '_', '.', ' ').Length > 0;
            if (Serial == false) return;
            using (SHA256 sum = SHA256.Create())
                Key = BitConverter.ToString(sum.ComputeHash(Encoding.UTF8.GetBytes(Text(about, 12) + "|" + Text(about, 16) + "|" + serial)), 0, 8).Replace("-", "").ToLowerInvariant();
        }

        static string Text(byte[] b, int at)
        {
            int from = BitConverter.ToInt32(b, at);
            if (from <= 0 || from >= b.Length) return "";
            int end = Array.IndexOf(b, (byte)0, from);
            return Encoding.ASCII.GetString(b, from, (end < 0 ? b.Length : end) - from).Trim();
        }

        static string N(ulong n) { return n.ToString(CultureInfo.InvariantCulture); }

        /// <summary>One data unit of NVMe is a thousand blocks of 512 bytes.</summary>
        const ulong DataUnit = 512000;

        static long? Whole(ulong n) { return n > long.MaxValue ? null : (long?)n; }

        /// <summary>The first eight of sixteen bytes; more than that no disk will count to.</summary>
        static ulong Count(byte[] b, int at) { return BitConverter.ToUInt64(b, at + 8) != 0 ? ulong.MaxValue : BitConverter.ToUInt64(b, at); }

        /// <summary>The SMART / Health Information log of NVMe (log page 02h).</summary>
        public static DiskReport Nvme(byte[] log)
        {
            bool empty = true;
            foreach (byte x in log) if (x != 0) empty = false;
            if (log.Length < NvmeLog || empty) return Unknown("Dysk nie podał danych o swoim stanie.");
            DiskReport r = new DiskReport();
            int warning = log[0], kelvin = BitConverter.ToUInt16(log, 1), spare = log[3], least = log[4], used = log[5];
            if (kelvin > 273 && kelvin < 273 + 150) r.Celsius = kelvin - 273;
            ulong errors = Count(log, 160), units = Count(log, 48);
            r.Used = used;
            r.Spare = spare;
            r.Errors = Whole(errors);
            r.Written = units > long.MaxValue / DataUnit ? null : Whole(units * DataUnit);
            string wear = "Zużycie według producenta: " + used + "%, zapas: " + spare + "%.";
            if ((warning & 0x08) != 0) r.Set(Bad, "Dysk przeszedł w tryb tylko do odczytu." + Copy);
            else if ((warning & 0x04) != 0) r.Set(Bad, "Dysk sam zgłasza, że przestał być niezawodny." + Copy);
            else if ((warning & 0x01) != 0) r.Set(Bad, "Dyskowi kończy się zapas na zużyte komórki (zostało " + spare + "%, najmniej powinno być " + least + "%)." + Copy);
            else if ((warning & 0x10) != 0) r.Set(Watch, "Dysk zgłasza, że nie zabezpiecza danych przed nagłym brakiem prądu.");
            else if (errors > 0) r.Set(Watch, "Dysk zapisał błędy odczytu lub zapisu (" + (errors == ulong.MaxValue ? "bardzo dużo" : N(errors)) + "). " + wear);
            else if (used >= 100) r.Set(Watch, "Dysk przekroczył zużycie przewidziane przez producenta. " + wear);
            else if (used >= 90) r.Set(Watch, "Dysk zbliża się do zużycia przewidzianego przez producenta. " + wear);
            else if ((warning & 0x02) != 0) r.Set(Watch, "Dysk zgłasza temperaturę poza dozwolonym zakresem. " + wear);
            else r.Set(Good, wear);
            return r;
        }

        /// <summary>`failing`: the disk's own forecast of a failure. `data`: the 512 bytes of SMART attributes, or null.</summary>
        public static DiskReport Smart(bool failing, byte[] data)
        {
            DiskReport r = new DiskReport();
            Dictionary<int, byte[]> a = Attributes(data);
            byte[] t;
            // 194 is the temperature of the disk, 190 that of the air in it; the lowest byte is the number of degrees.
            if (a.TryGetValue(194, out t) || a.TryGetValue(190, out t)) if (t[0] > 0 && t[0] < 100) r.Celsius = t[0];
            ulong moved = Raw(a, 5), waiting = Raw(a, 197), lost = Raw(a, 198);
            if (a.ContainsKey(5)) r.Moved = (long)moved;
            if (a.ContainsKey(197)) r.Waiting = (long)waiting;
            if (a.ContainsKey(198)) r.Lost = (long)lost;
            if (failing) r.Set(Bad, "Dysk sam przewiduje swoją awarię." + Copy);
            else if (waiting > 0 || lost > 0) r.Set(Watch, "Dysk ma miejsca, których nie może odczytać (" + N(Math.Max(waiting, lost)) + ")." + Copy);
            else if (moved > 0) r.Set(Watch, "Dysk zastąpił już uszkodzone miejsca zapasowymi (" + N(moved) + "). Sprawdzaj, czy ta liczba nie rośnie.");
            else if (a.ContainsKey(5) || a.ContainsKey(197)) r.Set(Good, "Dysk nie zgłasza uszkodzonych miejsc ani zbliżającej się awarii.");
            else r.Set(Good, "Dysk nie zgłasza zbliżającej się awarii. Szczegółów nie podał.");
            return r;
        }

        void Set(string health, string detail)
        {
            Health = health;
            Detail = detail;
        }

        static ulong Raw(Dictionary<int, byte[]> a, int id)
        {
            byte[] b;
            // Four bytes: in the upper two some makers keep something else.
            return a.TryGetValue(id, out b) ? BitConverter.ToUInt32(b, 0) : 0;
        }

        /// <summary>Number → the six raw bytes. Empty when the sum of the bytes does not agree: then it is not the table.</summary>
        static Dictionary<int, byte[]> Attributes(byte[] b)
        {
            Dictionary<int, byte[]> all = new Dictionary<int, byte[]>();
            if (b == null || b.Length < SmartData) return all;
            byte sum = 0;
            for (int i = 0; i < SmartData; i++) sum += b[i];
            if (sum != 0) return all;
            for (int i = 0; i < 30; i++)
            {
                int at = 2 + 12 * i;
                if (b[at] == 0) continue;
                byte[] raw = new byte[6];
                Array.Copy(b, at + 5, raw, 0, 6);
                all[b[at]] = raw;
            }
            return all;
        }
    }
}
