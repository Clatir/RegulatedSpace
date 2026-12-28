// disks.health: asks every disk about its health through Windows' own driver (no driver of ours). Questions only: nothing is
// switched on or tested in the disk.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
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

        /// <summary>A disk that wakes up or repeats a failed read can keep a question for minutes, and Windows does not take it back.</summary>
        const int LimitMs = 10000;

        sealed class Question
        {
            public readonly int Disk;
            public readonly Stopwatch Age = Stopwatch.StartNew();
            public bool Done;
            /// <summary>null = there is no such disk.</summary>
            public DiskReport Report;
            public Question(int disk) { Disk = disk; }
        }

        static readonly Question[] Asked = new Question[MaxDisks];

        /// <summary>Every disk on a thread of its own. `silent`: in a test build this one says nothing; −1 = none.</summary>
        public static void Fill(JObj r, int silent)
        {
            List<Question> all = new List<Question>();
            for (int i = 0; i < MaxDisks; i++) all.Add(Put(i, i == silent));
            List<object> rows = new List<object>();
            lock (Asked)
                foreach (Question q in all)
                {
                    for (long left; !q.Done && (left = LimitMs - q.Age.ElapsedMilliseconds) > 0; ) Monitor.Wait(Asked, (int)left);
                    DiskReport d = q.Done ? q.Report : DiskReport.Unknown("Dysk nie odpowiada.");
                    if (d != null) rows.Add(new JObj().Set("id", "dysk:" + q.Disk).Set("celsius", d.Celsius).Set("health", d.Health).Set("detail", d.Detail)
                        .Set("key", d.Key).Set("numbers", new JObj().Set("used", d.Used).Set("spare", d.Spare).Set("errors", d.Errors).Set("written", d.Written).Set("moved", d.Moved).Set("waiting", d.Waiting).Set("lost", d.Lost)));
                }
            r.Set("rows", rows);
        }

        /// <summary>One question at a time for each disk: while the last one waits, a new one would only wait beside it.</summary>
        static Question Put(int disk, bool silent)
        {
            Question q;
            lock (Asked)
            {
                q = Asked[disk];
                if (q != null && !q.Done) return q;
                Asked[disk] = q = new Question(disk);
            }
            Thread t = new Thread(delegate()
            {
                DiskReport d;
#if RS_TEST
                if (silent) Thread.Sleep(LimitMs + 5000);
#endif
                try { d = Ask(disk); }
                catch (Exception e)
                {
                    Log.Error("dysk " + disk + ": " + e);
                    d = DiskReport.Unknown("Nie udało się zapytać dysku o jego stan.");
                }
                lock (Asked)
                {
                    q.Report = d;
                    q.Done = true;
                    Monitor.PulseAll(Asked);
                }
            }, 256 * 1024);
            t.IsBackground = true;
            t.Start();
            return q;
        }

        static DiskReport Ask(int disk)
        {
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\PhysicalDrive" + disk, 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) return null;
                DiskReport d = Ask(disk, h);
                d.Key = Key(h);
                return d;
            }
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
