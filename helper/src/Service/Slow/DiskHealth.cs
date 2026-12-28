// disks.health: asks every disk about its health through Windows' own driver (no driver of ours). Questions only: nothing is
// switched on or tested in the disk.
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class DiskHealth
    {
        const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x2D1400, IOCTL_STORAGE_PREDICT_FAILURE = 0x2D1100;
        const int DeviceProperty = 0, ProtocolSpecificProperty = 50, ProtocolNvme = 3, LogPage = 2, HealthLog = 2;
        const int BusRaid = 8, BusNvme = 17, MaxDisks = 32;
        /// <summary>The question and the head of STORAGE_PROTOCOL_DATA_DESCRIPTOR, then STORAGE_PROTOCOL_SPECIFIC_DATA.</summary>
        const int Head = 8, Specific = 40;

        public static void Fill(JObj r)
        {
            List<object> rows = new List<object>();
            for (int i = 0; i < MaxDisks; i++)
            {
                using (SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + i, 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
                {
                    if (h.IsInvalid) continue;
                    DiskReport d = Ask(i, h);
                    rows.Add(new JObj().Set("id", "dysk:" + i).Set("celsius", d.Celsius).Set("health", d.Health).Set("detail", d.Detail)
                        .Set("key", Key(h)).Set("numbers", new JObj().Set("used", d.Used).Set("spare", d.Spare).Set("errors", d.Errors).Set("written", d.Written).Set("moved", d.Moved).Set("waiting", d.Waiting).Set("lost", d.Lost)));
                }
            }
            r.Set("rows", rows);
        }

        static DiskReport Ask(int number, SafeFileHandle looked)
        {
            int bus = Bus(looked);
            // The health is told only to who may read the disk.
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + number, Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) return DiskReport.Unknown("Windows nie pozwolił zapytać dysku o jego stan.");
                if (bus == BusNvme || bus == BusRaid)
                {
                    byte[] log = NvmeLog(h);
                    if (log != null) return DiskReport.Nvme(log);
                }
                // STORAGE_PREDICT_FAILURE: the forecast and 512 bytes, for ATA disks the table of SMART.
                byte[] b = new byte[4 + DiskReport.SmartData];
                int got;
                if (bus == BusNvme || !Native.DeviceIoControl(h, IOCTL_STORAGE_PREDICT_FAILURE, null, 0, b, b.Length, out got, IntPtr.Zero) || got < 4)
                    return DiskReport.Unknown("Dysk nie podał danych o swoim stanie.");
                byte[] data = new byte[DiskReport.SmartData];
                Array.Copy(b, 4, data, 0, data.Length);
                return DiskReport.Smart(BitConverter.ToInt32(b, 0) != 0, got >= b.Length ? data : null);
            }
        }

        /// <summary>STORAGE_DEVICE_DESCRIPTOR, cut to what was answered; null = no answer.</summary>
        static byte[] About(SafeFileHandle h)
        {
            byte[] query = new byte[12], answer = new byte[4096];
            BitConverter.GetBytes(DeviceProperty).CopyTo(query, 0);
            int got;
            if (!Native.DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, answer, answer.Length, out got, IntPtr.Zero) || got < 32) return null;
            Array.Resize(ref answer, got);
            return answer;
        }

        static int Bus(SafeFileHandle h)
        {
            byte[] about = About(h);
            return about == null ? -1 : BitConverter.ToInt32(about, 28);
        }

        /// <summary>
        /// The same disk on another day: its number in Windows may change, its serial number does not. Only a sum of it leaves
        /// the service. null = the disk has no serial number, so nobody can tell it from another one.
        /// </summary>
        static string Key(SafeFileHandle h)
        {
            byte[] about = About(h);
            string serial = about == null ? "" : Text(about, 24);
            if (serial.Trim('0', '_', '.', ' ').Length == 0) return null;
            using (SHA256 sum = SHA256.Create())
                return BitConverter.ToString(sum.ComputeHash(Encoding.UTF8.GetBytes(Text(about, 12) + "|" + Text(about, 16) + "|" + serial)), 0, 8).Replace("-", "").ToLowerInvariant();
        }

        static string Text(byte[] b, int at)
        {
            int from = BitConverter.ToInt32(b, at);
            if (from <= 0 || from >= b.Length) return "";
            int end = Array.IndexOf(b, (byte)0, from);
            return Encoding.ASCII.GetString(b, from, (end < 0 ? b.Length : end) - from).Trim();
        }

        static byte[] NvmeLog(SafeFileHandle h)
        {
            byte[] b = new byte[Head + Specific + DiskReport.NvmeLog];
            int[] question = { ProtocolSpecificProperty, 0, ProtocolNvme, LogPage, HealthLog, 0, Specific, DiskReport.NvmeLog };
            for (int i = 0; i < question.Length; i++) BitConverter.GetBytes(question[i]).CopyTo(b, 4 * i);
            int got;
            if (!Native.DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, b, b.Length, b, b.Length, out got, IntPtr.Zero)) return null;
            int from = BitConverter.ToInt32(b, Head + 16), length = BitConverter.ToInt32(b, Head + 20);
            if (from < Specific || length < DiskReport.NvmeLog || Head + from + DiskReport.NvmeLog > Math.Min(got, b.Length)) return null;
            byte[] log = new byte[DiskReport.NvmeLog];
            Array.Copy(b, Head + from, log, 0, log.Length);
            return log;
        }
    }
}
