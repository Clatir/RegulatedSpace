using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace.NtfsCli
{
    /// <summary>An image file. Refuses what a raw volume in Windows would refuse: a read that does not match its sectors.</summary>
    internal sealed class FileSource : IVolumeSource, IDisposable
    {
        private readonly FileStream file;
        private readonly int sector;
        internal long FailFrom = -1;
        internal long FailTo = -1;

        internal FileSource(string path, int sector)
        {
            file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1);
            this.sector = sector;
        }

        public long Length
        {
            get { return file.Length; }
        }

        public int SectorBytes
        {
            get { return sector; }
        }

        internal static void CheckRange(long offset, int count, int sector, long length)
        {
            if (offset < 0 || count <= 0 || offset % sector != 0 || count % sector != 0 || offset + count > length)
            {
                throw new InvalidOperationException("Odczyt niewyrównany albo poza dyskiem: " + offset + " + " + count);
            }
        }

        public void Read(long offset, byte[] buffer, int index, int count)
        {
            CheckRange(offset, count, sector, file.Length);
            if (offset < FailTo && offset + count > FailFrom) throw new IOException("Błąd odczytu z testu");
            file.Position = offset;
            while (count > 0)
            {
                int read = file.Read(buffer, index, count);
                if (read <= 0) throw new IOException("Koniec obrazu");
                index += read;
                count -= read;
            }
        }

        public void Dispose()
        {
            file.Dispose();
        }
    }

    /// <summary>Times each phase from the engine's own reports and checks that they make sense.</summary>
    internal sealed class Watch : IScanProgress
    {
        private readonly Stopwatch clock = Stopwatch.StartNew();
        private readonly List<string> phases = new List<string>();
        private readonly List<long> starts = new List<long>();
        internal long LimitMs = long.MaxValue;

        public void Report(string phase, long done, long total)
        {
            if (done < 0 || done > total) throw new InvalidOperationException("Postęp poza zakresem: " + phase + " " + done + "/" + total);
            if (phases.Count > 0 && phases[phases.Count - 1] == phase) return;
            phases.Add(phase);
            starts.Add(clock.ElapsedMilliseconds);
        }

        public bool Cancelled
        {
            get { return clock.ElapsedMilliseconds > LimitMs; }
        }

        internal long ElapsedMs
        {
            get { return clock.ElapsedMilliseconds; }
        }

        internal void Finish()
        {
            starts.Add(clock.ElapsedMilliseconds);
        }

        internal string Summary()
        {
            string text = "";
            for (int i = 0; i < phases.Count; i++) text += phases[i] + " " + (starts[i + 1] - starts[i]) + " ms, ";
            using (Process me = Process.GetCurrentProcess()) return text + "razem " + starts[phases.Count] + " ms, pamięć " + (me.PeakWorkingSet64 >> 20) + " MB";
        }
    }
}
