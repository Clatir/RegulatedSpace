// diagnosis.read: what may hold this computer back, each fact as it was measured. Nothing is judged and nothing is changed;
// what one part cannot read does not hide the others.
using System;
using System.Collections.Generic;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class Diagnosis
    {
        const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x2D1400;
        const int SeekPenaltyProperty = 7;

        public static void Fill(JObj r)
        {
            List<object> gaps = new List<object>();
            FirmwareFacts f = Part(Firmware.Read, "Nie udało się odczytać danych o pamięci i BIOS-ie.", gaps);
            r.Set("displays", Part(Displays.Read, "Nie udało się odczytać ustawień monitora.", gaps))
                .Set("memory", f == null || f.Modules.Count == 0 ? null : Memory(f))
                .Set("systemDisk", Part(SystemDisk, "Nie udało się sprawdzić, na jakim dysku jest Windows.", gaps))
                .Set("powerMode", Part(PowerMode.Read, "Nie udało się odczytać trybu zasilania.", gaps))
                .Set("savingPlan", PowerMode.SavingPlan())
                .Set("onBattery", PowerSettings.OnBattery())
                .Set("bios", f == null || f.BiosDate == null ? null : new JObj().Set("date", f.BiosDate).Set("version", f.BiosVersion))
                .Set("batteries", Part(Battery.Read, "Nie udało się zapytać baterii o jej stan.", gaps))
                .Set("zones", Part(Throttle.Zones, "Nie udało się sprawdzić, czy temperatura spowalnia procesor.", gaps))
                .Set("cards", Part(Throttle.Cards, "Nie udało się sprawdzić, czy coś spowalnia kartę graficzną.", gaps))
                .Set("gaps", gaps);
        }

        static T Part<T>(Func<T> read, string otherwise, List<object> gaps) where T : class
        {
            try { return read(); }
            catch (Exception e)
            {
                Log.Warn(otherwise + " " + e);
                gaps.Add(otherwise);
                return null;
            }
        }

        static JObj Memory(FirmwareFacts f)
        {
            List<object> modules = new List<object>();
            foreach (MemoryModule m in f.Modules) modules.Add(new JObj().Set("bytes", m.Bytes).Set("declared", m.Declared).Set("running", m.Running).Set("place", m.Place));
            return new JObj().Set("modules", modules).Set("slots", f.Slots);
        }

        /// <summary>The disk Windows lies on. It is awake, because Windows runs from it; no other disk is asked.</summary>
        static JObj SystemDisk()
        {
            List<int> disks = Volumes.Drives(Places.SystemDrive.Substring(0, 1));
            // On more than one disk at once (a mirror, a stripe) no single answer is true.
            if (disks.Count != 1) return null;
            int number = disks[0];
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + number.ToString(System.Globalization.CultureInfo.InvariantCulture), 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) return null;
                byte[] query = new byte[12], answer = new byte[12];
                BitConverter.GetBytes(SeekPenaltyProperty).CopyTo(query, 0);
                int got;
                // DEVICE_SEEK_PENALTY_DESCRIPTOR: a head that has to move is a spinning disk.
                bool said = Native.DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, answer, answer.Length, out got, IntPtr.Zero) && got >= 9;
                return new JObj().Set("id", "dysk:" + number).Set("name", Sensors.DiskName(h, number)).Set("spins", said ? (object)(answer[8] != 0) : null);
            }
        }
    }
}
